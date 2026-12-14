import { describe, expect, it } from 'vite-plus/test';

import { createContextQuery as createQuery } from '../helpers/context-query.js';

describe('review regression contracts', () => {
  it('allows a field comparison and an extra with the same name to coexist', () => {
    const items = [{ id: 1 }, { id: 2 }];
    const extras: Record<string, (item: { id: number }) => boolean> = { id: (item) => item.id === 2 };
    const query = createQuery({ item: { collection: items, extras } });

    expect(query('items where id is 1')).toEqual([items[0]]);
    expect(Reflect.apply(query, undefined, ['items where id'])).toEqual([items[1]]);
    expect(Reflect.apply(query, undefined, ['items where not id'])).toEqual([items[0]]);
  });

  it('does not let optional extras shadow field comparisons', () => {
    const definition: { collection: { id: number }[]; extras?: { id: (item: { id: number }) => boolean } } = {
      collection: [{ id: 1 }],
      extras: { id: () => false },
    };
    const query = createQuery({ item: definition });

    expect(query('items where id is 1')).toEqual([{ id: 1 }]);
  });

  it('agrees with numeric literal types on equivalent decimal spellings', () => {
    const query = createQuery({ item: [{ priority: 1 as const }, { priority: 2 as const }] });

    expect(query('items where priority is 1.0')).toEqual([{ priority: 1 }]);
    expect(query('items where priority is 2.000')).toEqual([{ priority: 2 }]);
  });

  it('keeps same-named extras scoped to complete clauses and supports numeric operands from parameters', () => {
    const items = [{ id: 1 }, { id: 2 }];
    const query = createQuery({ item: { collection: items, extras: { id: (item) => item.id === 2 } } });

    expect(query('items where id')).toEqual([items[1]]);
    expect(query('items where not id')).toEqual([items[0]]);
    expect(query('items where id is $id', { id: 1 })).toEqual([items[0]]);
    expect(query('items where id and id is greater than 1')).toEqual([items[1]]);
  });
});
