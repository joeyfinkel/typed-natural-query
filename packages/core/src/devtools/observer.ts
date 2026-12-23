import type { QueryDevtoolsStore } from './store.js';

import type { ExecutionStart, QueryKind } from './types.js';

import { getScopedDevtools, getSharedDevtools } from './runtime.js';

import { notifyExecution, type QueryExecutionListener } from '../query/execution.js';

/** Identity and observation are separate from the collection and its parser. */
export class QueryObserver {
  readonly kind: QueryKind | 'binding';
  readonly label: string;
  readonly parent: QueryObserver | undefined;
  readonly onExecution: QueryExecutionListener | undefined;
  /** Registry key of the observed source, kept when a source is bound to another collection. */
  readonly source: string | undefined;
  private readonly store: QueryDevtoolsStore | undefined;

  /**
   * @param kind - Root query kind or a binding of a reusable root.
   * @param label - Source name for inspection, without reading its data.
   * @param parent - Reusable definition or registry shared by collection bindings.
   * @param onExecution - Caller's execution listener. Bindings inherit their parent's.
   */
  constructor(kind: QueryKind | 'binding', label: string, parent?: QueryObserver, onExecution = parent?.onExecution) {
    this.kind = kind;
    this.label = label;
    this.parent = parent;
    this.onExecution = onExecution;
    this.source = parent?.kind === 'registry' ? label : parent?.source;
    this.store = getScopedDevtools() ?? parent?.store;

    try {
      (this.store ?? getSharedDevtools())?.register(this);
    } catch {
      // Inspection must never affect registration.
    }
  }

  /**
   * @param expression - Caller-facing expression, including invalid expressions for failure inspection.
   * @param args - Arguments inspected only after execution, without invoking their getters.
   * @param evaluate - Original query execution whose result or error is preserved exactly.
   */
  execute<Result>(expression: unknown, args: unknown[], evaluate: () => Result, describePipeline?: () => readonly string[]): Result {
    const listener = this.onExecution;

    if (!listener) {
      return this.inspect(expression, args, evaluate, describePipeline);
    }

    const startedAt = Date.now();
    let duration = 0;
    let result: Result;

    // Only evaluation is timed, so the listener and devtools previews never inflate each other's durations.
    const timed = () => {
      const started = performance.now();

      try {
        return evaluate();
      } finally {
        duration = Math.max(0, performance.now() - started);
      }
    };

    const describe = () => ({
      expression: typeof expression === 'string' ? expression : '<non-string>',
      source: this.source,
      startedAt,
      duration,
    });

    try {
      result = this.inspect(expression, args, timed, describePipeline);
    } catch (error) {
      notifyExecution(listener, { ...describe(), status: 'error', error });

      throw error;
    }

    notifyExecution(listener, { ...describe(), status: 'success', error: undefined });

    return result;
  }

  private inspect<Result>(
    expression: unknown,
    args: unknown[],
    evaluate: () => Result,
    describePipeline?: () => readonly string[],
  ): Result {
    const store = getScopedDevtools() ?? this.store ?? getSharedDevtools();

    if (!store?.isEnabled) {
      return evaluate();
    }

    let start: ExecutionStart | undefined;

    try {
      start = store.begin(this, expression);
    } catch {
      // Observer failures cannot prevent evaluation.
    }

    try {
      const result = evaluate();

      try {
        if (start) {
          store.finish(describePipeline ? { ...start, pipeline: describePipeline() } : start, args, { status: 'success', result });
        }
      } catch {
        // Preserve the original result when inspection fails.
      }

      return result;
    } catch (error) {
      try {
        if (start) {
          store.finish(describePipeline ? { ...start, pipeline: describePipeline() } : start, args, { status: 'error', error });
        }
      } catch {
        // Preserve the original error when inspection fails.
      }

      throw error;
    }
  }
}
