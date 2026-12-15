import type { QueryDevtoolsStore } from './store.js';

const runtimeKey = Symbol.for('typed-natural-query.devtools.v1');

interface DevtoolsRuntime {
  scoped: QueryDevtoolsStore | undefined;
  shared: QueryDevtoolsStore | undefined;
}

function getRuntime() {
  const scope: typeof globalThis & { [runtimeKey]?: DevtoolsRuntime } = globalThis;

  return (scope[runtimeKey] ??= { scoped: undefined, shared: undefined });
}

export function getScopedDevtools() {
  return getRuntime().scoped;
}

export function getSharedDevtools() {
  return getRuntime().shared;
}

/** @param store - Browser-default store, or undefined to stop automatic observation. */
export function setSharedDevtools(store: QueryDevtoolsStore | undefined) {
  getRuntime().shared = store;
}

/**
 * Scope synchronous query creation and execution without leaving server request data in global state.
 * @param store - Explicitly isolated store used during the callback.
 * @param callback - Synchronous work; asynchronous continuations run outside this scope.
 */
export function runWithDevtools<Result>(store: QueryDevtoolsStore, callback: () => Result): Result {
  const runtime = getRuntime();
  const previous = runtime.scoped;
  runtime.scoped = store;

  try {
    return callback();
  } finally {
    runtime.scoped = previous;
  }
}
