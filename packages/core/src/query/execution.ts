import { QueryRegistrationError } from '../errors.js';

interface ExecutionDetails {
  /** Full query text, including earlier stages and literal values. Parameters appear as placeholders, such as `$minimum`. */
  readonly expression: string;
  /** Key of the named source in `sources`, or undefined outside a registry or when the source is not known. */
  readonly source: string | undefined;
  /** Start time in milliseconds since the Unix epoch. */
  readonly startedAt: number;
  /** Evaluation time in milliseconds, including reading the collection. */
  readonly duration: number;
}

/** One finished execution. Parameter values and results are not included as fields. */
export type QueryExecutionEvent =
  | (ExecutionDetails & { readonly status: 'success'; readonly error: undefined })
  | (ExecutionDetails & {
      readonly status: 'error';
      /** The exact value the query throws to its caller. */
      readonly error: unknown;
    });

/** Receives each finished execution synchronously. Its return value and failures are ignored. */
export type QueryExecutionListener = (event: QueryExecutionEvent) => void;

/** @param configuration - Untrusted query options that may contain an onExecution listener. */
export function readExecutionListener(configuration: object): QueryExecutionListener | undefined {
  const listener: unknown = Reflect.get(configuration, 'onExecution');

  if (listener === undefined) {
    return undefined;
  }

  if (typeof listener !== 'function') {
    throw new QueryRegistrationError({ subject: 'source', reason: 'Expected onExecution to be a function.' });
  }

  return (event) => Reflect.apply(listener, undefined, [event]);
}

/** Observation must never change a query's outcome, so synchronous and asynchronous listener failures are discarded. */
export function notifyExecution(listener: QueryExecutionListener, event: QueryExecutionEvent) {
  try {
    const outcome: unknown = listener(event);

    if (typeof outcome === 'object' && outcome !== null && 'then' in outcome) {
      Promise.resolve(outcome).catch(() => {});
    }
  } catch {
    // The query's own result or error is what the caller receives.
  }
}
