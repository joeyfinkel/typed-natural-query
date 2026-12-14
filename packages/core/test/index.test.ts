import { describe, expect, expectTypeOf, it } from 'vite-plus/test';

import { QueryError, QueryEvaluationError, QueryParameterError, QueryRegistrationError, QuerySyntaxError } from '../src/index.js';

import { createContextQuery as createQuery } from './helpers/context-query.js';

interface Part {
  id: number;
  archived: boolean;
}

const parts: Part[] = [{ id: 1, archived: false }];

describe('registered query foundation', () => {
  it('infers items and all four result operations', () => {
    const query = createQuery({ part: parts });

    expectTypeOf(query('parts')).toEqualTypeOf<Part[]>();
    expectTypeOf(query('first part')).toEqualTypeOf<Part | undefined>();
    expectTypeOf(query('any parts')).toEqualTypeOf<boolean>();
    expectTypeOf(query('no parts')).toEqualTypeOf<boolean>();
    expect(query('parts')).toEqual(parts);
    expect(query('parts')).not.toBe(parts);
    expect(query('first part')).toBe(parts[0]);
    expect(query('any parts')).toBe(true);
    expect(query('no parts')).toBe(false);
  });

  it('infers callbacks from sibling collections and preserves plural overrides', () => {
    const query = createQuery({
      person: {
        collection: parts,
        plural: 'people',
        extras: {
          open: (part) => {
            expectTypeOf(part).toEqualTypeOf<Part>();

            return !part.archived;
          },
        },
      },
      fish: { collection: parts, plural: 'fish' },
    });

    expectTypeOf(query('people')).toEqualTypeOf<Part[]>();
    expect(query('first person')).toBe(parts[0]);
    expect(query('any people')).toBe(true);
    expect(query('fish')).toEqual(parts);
    expect(query('first fish')).toBe(parts[0]);
  });

  it('reevaluates getters at execution and handles empty sources', () => {
    let current: Part[] = [];
    const query = createQuery({ part: { collection: () => current }, person: () => current });

    expect(query('first part')).toBeUndefined();
    expect(query('any parts')).toBe(false);
    expect(query('no parts')).toBe(true);
    current = parts;
    expect(query('parts')).toEqual(parts);
    expect(query('persons')).toEqual(parts);
  });

  it('reports malformed runtime queries and surplus arguments through create-error', () => {
    const query = createQuery({ part: parts });

    expect(() => Reflect.apply(query, undefined, ['unknown'])).toThrow(QuerySyntaxError);
    expect(() => Reflect.apply(query, undefined, ['first '])).toThrow(QuerySyntaxError);
    expect(() => Reflect.apply(query, undefined, [null])).toThrow(QuerySyntaxError);
    expect(() => Reflect.apply(query, undefined, ['parts', {}])).toThrow(QueryParameterError);
  });

  it('rejects ambiguous aliases and malformed registrations', () => {
    expect(() => createQuery({ part: parts, person: { collection: parts, plural: 'parts' } })).toThrow(QueryRegistrationError);
    expect(() => createQuery({ first: parts })).toThrow(QueryRegistrationError);
    expect(() => Reflect.apply(createQuery, undefined, [{ part: { collection: 3 } }])).toThrow(QueryRegistrationError);
  });

  it('preserves getter failures as causes in the shared error family', () => {
    const cause = new Error('source unavailable');
    const query = createQuery({
      part: () => {
        throw cause;
      },
    });

    try {
      query('parts');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(QueryError);
      expect(error).toBeInstanceOf(QueryEvaluationError);
      expect(error).toMatchObject({ code: 'evaluationFailed', context: { subject: 'part' }, cause });
    }
  });
});
