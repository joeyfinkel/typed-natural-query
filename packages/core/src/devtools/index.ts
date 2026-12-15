import { QueryDevtoolsStore } from './store.js';

import { getSharedDevtools, setSharedDevtools } from './runtime.js';

import type { QueryDevtoolsOptions } from './types.js';

export type { QueryDevtoolsStore } from './store.js';
export type { ObservedQuery, QueryExecution, QueryDevtoolsOptions, QueryDevtoolsSnapshot } from './types.js';

/**
 * Create an isolated inspection store without installing a process-wide observer.
 * @param options - Development opt-in, retention limits, and preview-capture settings.
 * @returns A store with a devtools-kit client and synchronous run scope.
 */
export function createQueryDevtools(options: QueryDevtoolsOptions = {}) {
  return new QueryDevtoolsStore(options);
}

/**
 * Enable automatic discovery in the browser before mounting the inspector.
 * @param options - Settings used when the shared browser store is first created; reused across package copies and hot reload.
 * @returns The shared browser store, or an inactive isolated store during server rendering.
 */
export function enableQueryDevtools(options: QueryDevtoolsOptions = {}) {
  if (typeof window === 'undefined') {
    return createQueryDevtools({ ...options, enabled: false });
  }

  const existing = getSharedDevtools();

  if (existing && !existing.isDisposed) {
    return existing;
  }

  const store = createQueryDevtools(options);

  if (store.isEnabled) {
    setSharedDevtools(store);
  }

  return store;
}
