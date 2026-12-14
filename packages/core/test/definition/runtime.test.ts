import { describe, expect, expectTypeOf, it } from 'vite-plus/test';

import { defineQuery, QueryEvaluationError, QueryParameterError, QueryRegistrationError, QuerySyntaxError } from '../../src/index.js';

interface Part {
  id: number;
  archived: boolean;
  kind: 'web' | 'backend';
}

const definition = defineQuery<Part>()({
  extras: {
    open: (part) => {
      expectTypeOf(part).toEqualTypeOf<Part>();

      return !part.archived;
    },
  },
});

describe('reusable query definitions', () => {
  it('reuses a vocabulary across independent collections and getters', () => {
    const part = { id: 1, archived: false, kind: 'web' as const, label: 'App' };
    let current = [part];
    const query = definition.on(() => current);

    expect(definition.on([part])('first where open and id is $id', { id: 1 })).toBe(part);
    expect(definition.on([])('all')).toEqual([]);
    expect(query('where open')).toEqual([part]);
    current = [];
    expect(query('first')).toBeUndefined();
  });

  it('checks the concrete shape while preserving a generic callers item type', () => {
    function select<T extends Part>(items: readonly T[]) {
      const query = definition.on(items);
      const all = query('where open and kind is web');
      const first = query('first where id is $id', { id: 1 });

      expectTypeOf(all).toEqualTypeOf<T[]>();
      const selected: T | undefined = first;
      const inferred: typeof first = selected;
      expectTypeOf(query('any where open')).toEqualTypeOf<boolean>();
      expectTypeOf(query('none where open')).toEqualTypeOf<boolean>();

      return inferred;
    }

    const part = { id: 1, archived: false, kind: 'web' as const, label: 'App' };

    expectTypeOf(select([part])).toEqualTypeOf<typeof part | undefined>();
    expect(select([part])).toBe(part);
  });

  it('supports definitions without extras', () => {
    const query = defineQuery<Part>()().on([{ id: 1, archived: false, kind: 'web' }]);

    expect(query('first where kind is web')?.id).toBe(1);
  });

  it('treats explicitly undefined optional predicates as absent', () => {
    const extras: { open?: (part: Part) => boolean } = {};

    // Simulate consumers without exactOptionalPropertyTypes, where optional keys may contain undefined.
    Reflect.set(extras, 'open', undefined);

    const query = defineQuery<Part>()({ extras }).on([{ id: 1, archived: false, kind: 'web' }]);

    expect(query('all')).toHaveLength(1);
    // @ts-expect-error Optional predicates are never guaranteed vocabulary.
    expect(() => query('where open')).toThrow(QuerySyntaxError);
  });

  it('preserves grammar, parameters, and collection validation', () => {
    const query = definition.on([]);

    // @ts-expect-error Unknown predicates retain checked suggestions.
    expect(() => query('where opne')).toThrow(QuerySyntaxError);
    // @ts-expect-error Parameters are checked against the definition shape.
    expect(() => query('where id is greater than $id', { id: 'wrong' })).toThrow(QueryParameterError);
  });

  it('rejects invalid collections at the public boundary', () => {
    // @ts-expect-error Collections must satisfy the definition shape.
    definition.on([{ id: 1 }]);
    // @ts-expect-error on requires an array or getter.
    expect(() => definition.on(null)).toThrow(QueryRegistrationError);
    // @ts-expect-error Getter results must satisfy the shape.
    expect(() => definition.on(() => [null])('all')).toThrow(QueryEvaluationError);
  });
});
