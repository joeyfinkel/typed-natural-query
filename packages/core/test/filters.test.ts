import { describe, expect, expectTypeOf, it } from 'vite-plus/test';

import { QueryEvaluationError, QueryParameterError, QuerySyntaxError } from '../src/index.js';

import { createContextQuery as createQuery } from './helpers/context-query.js';

interface Part {
  id: string;
  archived: boolean;
  kind: 'web' | 'backend';
  name: string;
  priority: 1 | 2 | 3;
  tags: readonly ('featured' | 'internal')[];
  owner?: string | null;
}

const parts: Part[] = [
  { id: 'one', archived: false, kind: 'web', name: 'web and api', priority: 3, tags: ['featured'], owner: null },
  { id: 'two', archived: false, kind: 'backend', name: 'api', priority: 2, tags: [] },
  { id: 'three', archived: true, kind: 'web', name: '$id', priority: 1, tags: ['internal'], owner: 'Ada' },
];
const query = createQuery({
  part: { collection: parts, extras: { open: (part) => !part.archived } },
  user: [{ role: 'admin' as const }],
});

describe('filtered queries', () => {
  it('combines extras and typed equality for all result operations', () => {
    expect(query('parts where open and kind is web')).toEqual([parts[0]]);
    expect(query('first part where open and kind is backend')).toBe(parts[1]);
    expect(query('any parts where not open')).toBe(true);
    expect(query('no parts where open and kind is not web')).toBe(false);
    expectTypeOf(query('parts where open')).toEqualTypeOf<Part[]>();
    expectTypeOf(query('first part where open')).toEqualTypeOf<Part | undefined>();
  });

  it('infers required parameter objects and repeated compatible uses', () => {
    expect(query('first part where id is $id', { id: 'two' })).toBe(parts[1]);
    expect(query('parts where kind is $kind and priority is at least $minimum', { kind: 'web', minimum: 2 })).toEqual([parts[0]]);
    expect(query('parts where name contains $value and id is not $value', { value: 'api' })).toEqual(parts.slice(0, 2));
    expect(query('parts where kind is $value and name contains $value', { value: 'web' })).toEqual([parts[0]]);
  });

  it('supports numeric thresholds, strings, and primitive array membership', () => {
    expect(query('parts where priority is greater than 2')).toEqual([parts[0]]);
    expect(query('parts where priority is less than 2')).toEqual([parts[2]]);
    expect(query('parts where priority is at most 2')).toEqual(parts.slice(1));
    expect(query('parts where priority is greater than -1.5')).toEqual(parts);
    expect(query('parts where name starts with web')).toEqual([parts[0]]);
    expect(query('parts where name ends with api')).toEqual(parts.slice(0, 2));
    expect(query('parts where tags contains $tag', { tag: 'featured' })).toEqual([parts[0]]);
    expect(query('parts where tags does not contain internal')).toEqual(parts.slice(0, 2));
    expect(query('parts where tags is empty')).toEqual([parts[1]]);
    expect(query('parts where tags is not empty')).toEqual([parts[0], parts[2]]);
  });

  it('preserves quoted values and escaped quotes without treating their words as grammar', () => {
    expect(query('parts where name is "web and api"')).toEqual([parts[0]]);
    expect(query("parts where name is '$id'")).toEqual([parts[2]]);
    expect(query('parts where name contains "and"')).toEqual([parts[0]]);
    expect(query('parts where name is "say \\"hello\\""')).toEqual([]);
    expect(query('parts where name is "line\\nnext"')).toEqual([]);
    expect(query('  parts   where  open  and kind is web  ')).toEqual([parts[0]]);
  });

  it('requires presence for negative value comparisons and supports explicit absence checks', () => {
    expect(query('parts where owner is not Ada')).toEqual([]);
    expect(query('parts where owner is null')).toEqual([parts[0]]);
    expect(query('parts where owner is undefined')).toEqual([parts[1]]);
    expect(query('parts where owner is not null')).toEqual(parts.slice(1));
    expect(query('parts where owner is not undefined')).toEqual([parts[0], parts[2]]);
  });

  it('checks escaped literal-union values and evaluates typed property accessors', () => {
    const escaped = createQuery({ item: [{ label: 'a"b' as const }] });

    expect(escaped('items where label is "a\\"b"')).toHaveLength(1);

    class Item {
      get id() {
        return 3;
      }
    }

    const accessors = createQuery({ item: [new Item()] });

    expect(accessors('items where id is 3')).toHaveLength(1);
  });

  it('validates parameter presence and exact keys even on empty collections', () => {
    const empty = createQuery({ part: [] as Part[] });

    expect(() => Reflect.apply(empty, undefined, ['parts where id is $id'])).toThrow(QueryParameterError);
    expect(() => Reflect.apply(empty, undefined, ['parts where id is $id', { id: undefined }])).toThrow(QueryParameterError);
    expect(() => Reflect.apply(empty, undefined, ['parts where id is $id', { id: 'one', extra: true }])).toThrow(QueryParameterError);
    expect(() => Reflect.apply(empty, undefined, ['parts where name is "$id"', {}])).toThrow(QueryParameterError);
    expect(() => Reflect.apply(empty, undefined, ['parts where id is $id', { id: NaN }])).toThrow(QueryParameterError);
    expect(() => Reflect.apply(empty, undefined, ['parts where priority is at least $minimum', { minimum: 'wrong' }])).toThrow(
      QueryParameterError,
    );
    expect(() => Reflect.apply(empty, undefined, ['parts where name starts with $prefix', { prefix: 1 }])).toThrow(QueryParameterError);
    expect(() => Reflect.apply(empty, undefined, ['parts where priority is at least wrong'])).toThrow(QuerySyntaxError);
  });

  it('rejects malformed clauses without eval and preserves predicate failures', () => {
    for (const expression of [
      'parts where',
      'parts where open and',
      'parts where kind is',
      'parts where name is "unclosed',
      'parts where name is "bad\\q"',
      'parts where id is $',
      'parts where not missing',
    ]) {
      expect(() => Reflect.apply(query, undefined, [expression])).toThrow(QuerySyntaxError);
    }

    const cause = new Error('predicate failed');
    const failing = createQuery({
      part: {
        collection: parts,
        extras: {
          broken: () => {
            throw cause;
          },
        },
      },
    });

    try {
      failing('any parts where broken');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(QueryEvaluationError);
      expect(error).toMatchObject({ cause, context: { subject: 'part', field: 'broken' } });
    }
  });
});
