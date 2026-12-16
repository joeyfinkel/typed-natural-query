import { expect, it, vi } from 'vite-plus/test';

import { createQuery, QueryParameterError, QuerySyntaxError } from '../../src/index.js';

import { createQueryDevtools } from '../../src/devtools/index.js';

it('preserves result identity and records syntax and parameter errors', () => {
  const store = createQueryDevtools();
  const item = { id: 1 };
  const query = store.run(() => createQuery({ collection: [item] }));

  expect(query('first')).toBe(item);
  expect(() => Reflect.apply(query, undefined, ['where id is'])).toThrow(QuerySyntaxError);
  expect(() => Reflect.apply(query, undefined, ['where id = $id'])).toThrow(QueryParameterError);
  expect(store.getSnapshot().executions.map((entry) => entry.status)).toEqual(['success', 'error', 'error']);
  expect(store.getSnapshot().executions[1]?.expression).toBe('where id is');
  store.dispose();
});

it('preserves exact results and thrown errors if the observation hooks fail', () => {
  const store = createQueryDevtools();
  const item = { id: 1 };
  const query = store.run(() => createQuery({ collection: [item] }));
  const begin = vi.spyOn(store, 'begin').mockImplementation(() => {
    throw new Error('Observer failed');
  });

  expect(query('first')).toBe(item);
  begin.mockRestore();
  const finish = vi.spyOn(store, 'finish').mockImplementation(() => {
    throw new Error('Observer failed');
  });

  expect(query('first')).toBe(item);
  expect(() => Reflect.apply(query, undefined, ['where id = $id'])).toThrow(QueryParameterError);
  const failure = new Error('Parameter getter failed');
  const parameters = {
    get id(): number {
      throw failure;
    },
  };

  try {
    query('where id = $id', { where: parameters });
    expect.unreachable();
  } catch (error) {
    expect(error).toBe(failure);
  }

  finish.mockRestore();
  store.dispose();
});

it('captures bounded value previews without running accessors or retaining live object references', () => {
  const store = createQueryDevtools();
  const getter = vi.fn(() => 'should not run');
  const item = Object.defineProperty({ id: 1, label: 'original' }, 'secret', { get: getter, enumerable: true });
  const query = store.run(() => createQuery({ collection: [item] }));

  query('first');
  item.label = 'changed';
  expect(getter).not.toHaveBeenCalled();
  expect(store.getSnapshot().executions[0]?.result).toContain('original');
  expect(store.getSnapshot().executions[0]?.result).toContain('[Accessor]');
  store.dispose();
  const metadata = createQueryDevtools({ captureValues: false });

  metadata.run(() => createQuery({ collection: [{ id: 1 }] })('all'));
  expect(metadata.getSnapshot().executions[0]?.result).toBeUndefined();
  metadata.dispose();
});
