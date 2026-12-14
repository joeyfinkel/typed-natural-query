import { expect, expectTypeOf, it } from 'vite-plus/test';

import { createQuery, defineQuery, QueryParameterError } from '../src/index.js';

const items = [
  { id: 1, name: '$name?', active: true },
  { id: 2, name: 'other', active: false },
];
const definition = defineQuery<(typeof items)[number]>()();

it('omits optional conditions while retaining required conditions', () => {
  const query = definition.on(items);

  expect(query('where id is $id?')).toEqual(items);
  expect(query('where id is $id?', {})).toEqual(items);
  expect(query('where id is $id?', undefined)).toEqual(items);
  expect(query('where id is $id?', { id: undefined })).toEqual(items);
  expect(query('where id is $id?', { id: 2 })).toEqual([items[1]]);
  expect(query('where id is $id? and active is $active', { active: true })).toEqual([items[0]]);
  expect(query('where id is not $id?', {})).toEqual(items);
  expect(query('where name is "$name?"')).toEqual([items[0]]);
  expectTypeOf(query('first where id is $id?')).toEqualTypeOf<(typeof items)[number] | undefined>();
});

it('supports bound and registry entry points', () => {
  const query = createQuery(items);
  const registry = createQuery({ item: items });

  expect(query('where id is $id?')).toEqual(items);
  expect(registry('items where id is $id?', { id: 1 })).toEqual([items[0]]);
  expect(registry.items('where id is $id?')).toEqual(items);
});

it('reads inherited parameter getters once per execution for optional and required filters', () => {
  let reads = 0;
  let selected = 2;

  class Filters {
    get id() {
      reads++;

      return selected;
    }
  }

  const filters = new Filters();
  const query = definition.on(items);
  const registry = createQuery({ item: items });

  expect(query('where id is $id?', filters)).toEqual([items[1]]);
  expect(reads).toBe(1);
  selected = 1;
  expect(query('where id is $id?', filters)).toEqual([items[0]]);
  expect(query('where id is $id', filters)).toEqual([items[0]]);
  expect(registry('items where id is $id?', filters)).toEqual([items[0]]);
  expect(reads).toBe(4);
});

it('preserves required parameters, repeated names, and value validation', () => {
  const query = definition.on(items);

  // @ts-expect-error Required parameters cannot be omitted.
  expect(() => query('where id is $id')).toThrow(QueryParameterError);
  // @ts-expect-error Required use of a repeated name makes the parameter required.
  expect(() => query('where id is $id? and id is $id', {})).toThrow(QueryParameterError);
  expect(query('where id is $id? and id is $id', { id: 1 })).toEqual([items[0]]);
  // @ts-expect-error Only undefined skips an optional condition.
  expect(() => query('where id is $id?', { id: null })).toThrow(QueryParameterError);
  // @ts-expect-error Operator operand types remain checked.
  expect(() => query('where id is greater than $id?', { id: 'wrong' })).toThrow(QueryParameterError);
  // @ts-expect-error Unreferenced keys remain rejected.
  expect(() => query('where id is $id?', { other: 1 })).toThrow(QueryParameterError);
});

it('skips property access for an absent optional operand', () => {
  const query = definition.on([
    {
      get id(): number {
        throw new Error('Unexpected access');
      },
      name: '',
      active: true,
    },
  ]);

  expect(query('any where id is greater than $id?')).toBe(true);
});
