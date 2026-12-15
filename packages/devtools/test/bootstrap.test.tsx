// @vitest-environment jsdom
import { expect, it } from 'vite-plus/test';

import { createQuery } from 'typed-natural-query';

import { enableQueryDevtools } from 'typed-natural-query/devtools';

it('preserves explicit capture settings when the inspector is imported after bootstrap', async () => {
  const store = enableQueryDevtools({ enabled: true, captureValues: false, maxExecutions: 0 });

  try {
    await import('../src/index.js');
    createQuery([{ secret: 'private value' }])('first');

    expect(enableQueryDevtools()).toBe(store);
    expect(store.getSnapshot().queries).toHaveLength(1);
    expect(store.getSnapshot().queries[0]?.executions).toBe(1);
    expect(store.getSnapshot().executions).toEqual([]);
  } finally {
    store.dispose();
  }
});

it('omits value previews with custom bootstrap capture settings', async () => {
  const store = enableQueryDevtools({ enabled: true, captureValues: false });

  try {
    const { QueryDevtools } = await import('../src/index.js');
    QueryDevtools({ enabled: false });
    createQuery([{ secret: 'private value' }])('first');
    const execution = store.getSnapshot().executions[0];

    expect(execution?.status).toBe('success');
    expect(execution?.result).toBeUndefined();
    expect(execution?.parameters).toBeUndefined();
  } finally {
    store.dispose();
  }
});
