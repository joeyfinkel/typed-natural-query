import { expect, it, vi } from 'vite-plus/test';

import { createQuery } from '../../src/index.js';

import { createQueryDevtools, enableQueryDevtools } from '../../src/devtools/index.js';

it('bounds query and execution retention, including a zero history limit', () => {
  const store = createQueryDevtools({ maxQueries: 2, maxExecutions: 1 });

  for (let id = 0; id < 5; id++) {
    store.run(() => createQuery({ collection: [{ id }] })('all'));
  }

  expect(store.getSnapshot().queries).toHaveLength(2);
  expect(store.getSnapshot().executions).toHaveLength(1);
  const metadata = createQueryDevtools({ maxExecutions: 0 });

  metadata.run(() => createQuery({ collection: [{ id: 1 }] })('all'));
  expect(metadata.getSnapshot().executions).toEqual([]);
  expect(metadata.getSnapshot().queries[0]?.executions).toBe(1);
  store.dispose();
  metadata.dispose();
});

it('notifies asynchronously, tolerates broken subscribers, and cleans subscriptions on disposal', async () => {
  const store = createQueryDevtools();
  const listener = vi.fn();
  const unsubscribe = store.subscribe(listener);
  store.subscribe(() => {
    throw new Error('Broken inspector');
  });
  const query = store.run(() => createQuery({ collection: [{ id: 1 }] }));

  query('all');
  expect(listener).not.toHaveBeenCalled();
  await Promise.resolve();
  expect(listener).toHaveBeenCalledTimes(1);
  unsubscribe();
  query('all');
  await Promise.resolve();
  expect(listener).toHaveBeenCalledTimes(1);
  store.dispose();
  query('all');
  expect(store.getSnapshot().executions).toEqual([]);
});

it('isolates server stores and restores nested synchronous scopes after errors', () => {
  const first = createQueryDevtools();
  const second = createQueryDevtools();
  const automatic = enableQueryDevtools();
  const one = first.run(() => createQuery({ collection: [{ id: 1 }] }));
  const two = second.run(() => createQuery({ collection: [{ id: 2 }] }));

  expect(() =>
    first.run(() =>
      second.run(() => {
        throw new Error('Exit scope');
      }),
    ),
  ).toThrow('Exit scope');
  one('all');
  two('all');
  createQuery({ collection: [{ id: 3 }] })('all');
  expect(first.getSnapshot().executions).toHaveLength(1);
  expect(second.getSnapshot().executions).toHaveLength(1);
  expect(automatic.isEnabled).toBe(false);
  expect(automatic.getSnapshot().executions).toEqual([]);
  expect(first.client.getServerViewModel?.().executions).toEqual([]);
  first.dispose();
  second.dispose();
  automatic.dispose();
});

it('retains no observations when disabled and rejects invalid retention settings', () => {
  const store = createQueryDevtools({ enabled: false });

  store.run(() => createQuery({ collection: [{ id: 1 }] })('all'));
  expect(store.getSnapshot().queries).toEqual([]);
  expect(store.getSnapshot().executions).toEqual([]);
  expect(() => createQueryDevtools({ maxQueries: -1 })).toThrow(RangeError);
  expect(() => createQueryDevtools({ maxExecutions: NaN })).toThrow(RangeError);
});
