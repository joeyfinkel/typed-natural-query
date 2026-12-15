import type { QueryDevtoolsStore } from './store.js';

import type { ExecutionStart, QueryKind } from './types.js';

import { getScopedDevtools, getSharedDevtools } from './runtime.js';

/** Identity and observation are separate from the collection and its parser. */
export class QueryObserver {
  readonly kind: QueryKind | 'binding';
  readonly label: string;
  readonly parent: QueryObserver | undefined;
  private readonly store: QueryDevtoolsStore | undefined;

  /**
   * @param kind - Root query kind or a binding of a reusable root.
   * @param label - Source name for inspection, without reading its data.
   * @param parent - Reusable definition or registry shared by collection bindings.
   */
  constructor(kind: QueryKind | 'binding', label: string, parent?: QueryObserver) {
    this.kind = kind;
    this.label = label;
    this.parent = parent;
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
