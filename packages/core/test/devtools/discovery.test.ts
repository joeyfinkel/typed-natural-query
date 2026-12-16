import { afterEach, expect, it, vi } from 'vite-plus/test';

import { z } from 'zod';

import { createQuery, defineQuery } from '../../src/index.js';

import { createQueryDevtools, enableQueryDevtools } from '../../src/devtools/index.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('discovers direct, registry, and schema queries without reading getters for inspection', () => {
  const store = createQueryDevtools();
  const getter = vi.fn(() => [{ id: 1 }]);
  const query = store.run(() => createQuery({ collection: getter }));
  const registry = store.run(() => createQuery({ sources: { item: getter } }));
  const definition = store.run(() => defineQuery({ input: z.object({ id: z.number() }) }));

  expect(getter).not.toHaveBeenCalled();
  expect(store.getSnapshot().queries).toHaveLength(3);
  expect(query('first')).toEqual({ id: 1 });
  expect(registry('items')).toEqual([{ id: 1 }]);
  expect(registry.items('any')).toBe(true);
  expect(definition.on(getter)('none')).toBe(false);
  expect(definition.build('first where id = 1').run(getter)).toEqual({ id: 1 });
  expect(getter).toHaveBeenCalledTimes(5);
  expect(store.getSnapshot().queries).toHaveLength(3);
  expect(store.getSnapshot().executions).toHaveLength(5);
  store.dispose();
});

it('groups repeated bindings under one definition and retains observations before subscriptions', () => {
  const store = createQueryDevtools({ maxExecutions: 3 });
  const definition = store.run(() => defineQuery({ input: z.object({ id: z.number() }) }));

  for (let id = 0; id < 10; id++) {
    definition.on([{ id }])('first where id = $id', { where: { id } });
  }

  const snapshot = store.getSnapshot();

  expect(snapshot.queries).toHaveLength(1);
  expect(snapshot.queries[0]?.executions).toBe(10);
  expect(snapshot.executions).toHaveLength(3);
  expect(new Set(snapshot.executions.map((entry) => entry.bindingId)).size).toBe(3);
  expect(snapshot.executions.every((entry) => entry.duration >= 0)).toBe(true);
  expect(snapshot.executions.at(-1)?.parameters).toContain('9');
  expect(store.client.getViewModel()).toBe(snapshot);
  store.dispose();
});

it('shares browser discovery across repeated enable calls and observes existing queries on execution', () => {
  vi.stubGlobal('window', {});
  const query = createQuery({ collection: [{ id: 1 }] });
  const store = enableQueryDevtools();

  expect(enableQueryDevtools()).toBe(store);
  query('all');
  expect(store.getSnapshot().queries).toHaveLength(1);
  expect(store.getSnapshot().executions).toHaveLength(1);
  store.dispose();
  query('all');
  expect(store.getSnapshot().queries).toEqual([]);
});
