import { createExternalStoreClient, IS_DEV } from '@jfdevelops/devtools-kit';

import type { QueryObserver } from './observer.js';

import { previewValue } from './preview.js';

import { getSharedDevtools, runWithDevtools, setSharedDevtools } from './runtime.js';

import type {
  ExecutionOutcome,
  ExecutionStart,
  ObservedQuery,
  QueryDevtoolsOptions,
  QueryDevtoolsSnapshot,
  QueryExecution,
} from './types.js';

const emptySnapshot: QueryDevtoolsSnapshot = Object.freeze({ queries: Object.freeze([]), executions: Object.freeze([]) });

function retentionLimit(value: number | undefined, fallback: number) {
  if (value === undefined) {
    return fallback;
  }

  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError('Devtools retention limits must be nonnegative safe integers.');
  }

  return value;
}

/** Owns bounded observations; application objects are represented only by weak identities and textual previews. */
export class QueryDevtoolsStore {
  readonly client = createExternalStoreClient(this);
  readonly #queries = new Map<string, ObservedQuery>();
  readonly #identities = new WeakMap<QueryObserver, string>();
  readonly #listeners = new Set<() => void>();
  readonly #maxQueries: number;
  readonly #maxExecutions: number;
  readonly #captureValues: boolean;
  readonly #enabled: boolean;
  #executions: QueryExecution[] = [];
  #snapshot = emptySnapshot;
  #sequence = 0;
  #scheduled = false;
  #disposed = false;

  /** @param options - Development opt-in, preview capture, and retention limits for this isolated store. */
  constructor(options: QueryDevtoolsOptions) {
    this.#enabled = options.enabled ?? IS_DEV;
    this.#maxQueries = retentionLimit(options.maxQueries, 100);
    this.#maxExecutions = retentionLimit(options.maxExecutions, 200);
    this.#captureValues = options.captureValues ?? true;
  }

  get isEnabled() {
    return this.#enabled && !this.#disposed;
  }

  get isDisposed() {
    return this.#disposed;
  }

  getSnapshot(): QueryDevtoolsSnapshot {
    return this.#snapshot;
  }

  /** Server rendering never exposes a browser or request's captured data. */
  getServerSnapshot(): QueryDevtoolsSnapshot {
    return emptySnapshot;
  }

  /** @param listener - Observer notified asynchronously; its failure cannot affect query execution or other observers. */
  subscribe(listener: () => void) {
    if (this.#disposed) {
      return () => {};
    }

    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  }

  /**
   * Observe synchronous work in this isolated store, including subsequent calls to queries created in the callback.
   * @param callback - Synchronous registration or execution; async continuations run outside the scope.
   */
  run<Result>(callback: () => Result): Result {
    return runWithDevtools(this, callback);
  }

  clear() {
    this.#queries.clear();
    this.#executions = [];
    this.publish();
  }

  dispose() {
    if (this.#disposed) {
      return;
    }

    this.#disposed = true;

    if (getSharedDevtools() === this) {
      setSharedDevtools(undefined);
    }

    this.clear();
    queueMicrotask(() => {
      this.#listeners.clear();
    });
  }

  /** @internal @param observer - Collection-free identity supplied by a core query path. */
  register(observer: QueryObserver): string | undefined {
    if (!this.isEnabled || this.#maxQueries === 0) {
      return undefined;
    }

    if (observer.parent) {
      return this.register(observer.parent);
    }

    const id = this.identity(observer);

    if (!this.#queries.has(id)) {
      if (this.#queries.size >= this.#maxQueries) {
        const oldest = this.#queries.keys().next().value;

        if (oldest !== undefined) {
          this.#queries.delete(oldest);
          this.#executions = this.#executions.filter((execution) => execution.queryId !== oldest);
        }
      }

      this.#queries.set(
        id,
        Object.freeze({
          id,
          kind: observer.kind === 'binding' ? 'query' : observer.kind,
          label: observer.label,
          createdAt: Date.now(),
          executions: 0,
        }),
      );
      this.publish();
    }

    return id;
  }

  /**
   * @internal
   * @param observer - Query or binding being evaluated.
   * @param expression - Caller-facing query text, including malformed input.
   */
  begin(observer: QueryObserver, expression: unknown): ExecutionStart | undefined {
    const queryId = this.register(observer);

    if (!queryId) {
      return undefined;
    }

    return {
      queryId,
      bindingId: observer.parent ? this.identity(observer) : undefined,
      expression: typeof expression === 'string' ? expression.slice(0, 4000) : '<non-string>',
      at: Date.now(),
      started: performance.now(),
    };
  }

  /**
   * @internal
   * @param start - Metadata captured before evaluation.
   * @param args - Original arguments, captured as bounded previews after evaluation.
   * @param outcome - Original result or error, never retained by reference.
   */
  finish(start: ExecutionStart, args: unknown[], outcome: ExecutionOutcome) {
    if (!this.isEnabled) {
      return;
    }

    const query = this.#queries.get(start.queryId);

    if (!query) {
      return;
    }

    this.#queries.delete(query.id);
    this.#queries.set(query.id, Object.freeze({ ...query, executions: query.executions + 1 }));

    if (this.#maxExecutions > 0) {
      const execution: QueryExecution = Object.freeze({
        id: `execution-${++this.#sequence}`,
        queryId: query.id,
        bindingId: start.bindingId,
        expression: start.expression,
        at: start.at,
        duration: Math.max(0, performance.now() - start.started),
        status: outcome.status,
        parameters: this.#captureValues ? previewValue(args[0]) : undefined,
        result: this.#captureValues && outcome.status === 'success' ? previewValue(outcome.result) : undefined,
        error: this.#captureValues && outcome.status === 'error' ? previewValue(outcome.error) : undefined,
        ...(start.pipeline ? { pipeline: Object.freeze(start.pipeline.slice(0, 64).map((stage) => stage.slice(0, 2000))) } : {}),
      });
      this.#executions.push(execution);

      if (this.#executions.length > this.#maxExecutions) {
        this.#executions.splice(0, this.#executions.length - this.#maxExecutions);
      }
    }

    this.publish();
  }

  private identity(observer: QueryObserver) {
    let id = this.#identities.get(observer);

    if (!id) {
      id = `query-${++this.#sequence}`;
      this.#identities.set(observer, id);
    }

    return id;
  }

  private publish() {
    this.#snapshot = Object.freeze({
      queries: Object.freeze([...this.#queries.values()]),
      executions: Object.freeze([...this.#executions]),
    });

    if (this.#scheduled) {
      return;
    }

    this.#scheduled = true;
    queueMicrotask(() => {
      this.#scheduled = false;

      for (const listener of this.#listeners) {
        try {
          listener();
        } catch {
          // One broken inspector cannot affect application queries or other inspectors.
        }
      }
    });
  }
}
