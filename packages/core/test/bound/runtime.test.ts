import { describe, expect, expectTypeOf, it } from 'vite-plus/test';

import { createQuery, QueryParameterError, QueryRegistrationError, QuerySyntaxError } from '../../src/index.js';

interface Part {
  id: number;
  archived: boolean;
  kind: 'web' | 'backend';
}

const parts: readonly Part[] = [
  { id: 1, archived: false, kind: 'web' },
  { id: 2, archived: true, kind: 'backend' },
];

describe('source-bound public queries', () => {
  it('binds a direct collection and infers all four result shapes without a subject in the string', () => {
    const query = createQuery(parts);

    expectTypeOf(query('where kind is web')).toEqualTypeOf<Part[]>();
    expectTypeOf(query('first where kind is web')).toEqualTypeOf<Part | undefined>();
    expectTypeOf(query('any where kind is web')).toEqualTypeOf<boolean>();
    expectTypeOf(query('none where kind is web')).toEqualTypeOf<boolean>();
    expect(query('where kind is web')).toEqual([parts[0]]);
    expect(query('first where kind is backend')).toBe(parts[1]);
    expect(query('any where kind is backend')).toBe(true);
    expect(query('none where kind is web')).toBe(false);
    expect(query('all')).toEqual(parts);
    expect(query('first')).toBe(parts[0]);
    expect(query('any')).toBe(true);
    expect(query('none')).toBe(false);
    expect(query('all where id is 1')).toEqual([parts[0]]);
  });

  it('infers extras for both direct-source options and single-source configuration', () => {
    const direct = createQuery(parts, {
      extras: {
        open: (part) => {
          expectTypeOf(part).toEqualTypeOf<Part>();

          return !part.archived;
        },
      },
    });
    const configured = createQuery({
      collection: parts,
      extras: {
        open: (part) => {
          expectTypeOf(part).toEqualTypeOf<Part>();

          return !part.archived;
        },
      },
    });

    expect(direct('where open')).toEqual([parts[0]]);
    expect(configured('where not open')).toEqual([parts[1]]);
    expect(configured('first where id is $id', { id: 2 })).toBe(parts[1]);
  });

  it('returns registry functions by default or overridden plural names with isolated vocabularies', () => {
    const queries = createQuery({
      part: {
        collection: parts,
        extras: {
          open: (part) => {
            expectTypeOf(part).toEqualTypeOf<Part>();

            return !part.archived;
          },
        },
      },
      user: [{ role: 'admin' as const }],
      person: { collection: parts, plural: 'people' },
      fish: { collection: parts, plural: 'fish' },
    });

    expect(queries.parts('where open and kind is web')).toEqual([parts[0]]);
    expect(queries.people('first where id is $id', { id: 2 })).toBe(parts[1]);
    expect(queries.users('any where role is admin')).toBe(true);
    expect(queries.fish('none where id is 3')).toBe(true);
    expectTypeOf(queries.users('all')).toEqualTypeOf<{ readonly role: 'admin' }[]>();
    expect(typeof queries).toBe('function');
  });

  it('evaluates getter sources at execution for both entry points', () => {
    let current: readonly Part[] = [];
    const query = createQuery(() => current);
    const queries = createQuery({ part: { collection: () => current } });

    expect(query('first')).toBeUndefined();
    expect(queries.parts('none')).toBe(true);
    current = parts;
    expect(query('first where id is $id', { id: 1 })).toBe(parts[0]);
    expect(queries.parts('all')).toEqual(parts);
  });

  it('shares exact parameter binding and retains original expressions in syntax errors', () => {
    const query = createQuery(parts);

    expect(() => Reflect.apply(query, undefined, ['where id is $id'])).toThrow(QueryParameterError);
    expect(() => Reflect.apply(query, undefined, ['where id is $id', { id: 1, other: true }])).toThrow(QueryParameterError);
    expect(() => Reflect.apply(query, undefined, ['all', {}])).toThrow(QueryParameterError);
    expect(() => Reflect.apply(query, undefined, ['parts where id is 1'])).toThrow(QuerySyntaxError);

    try {
      Reflect.apply(query, undefined, ['first where id is']);
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({
        context: { expression: 'first where id is' },
      });
    }
  });

  it('rejects direct-source options that replace the collection or malformed source configuration', () => {
    expect(() => Reflect.apply(createQuery, undefined, [parts, { collection: [] }])).toThrow(QueryRegistrationError);
    expect(() => Reflect.apply(createQuery, undefined, [parts, null])).toThrow(QueryRegistrationError);
    expect(() => Reflect.apply(createQuery, undefined, [{ collection: 3 }])).toThrow(QueryRegistrationError);
  });
});
