import { describe, expect, it } from 'vite-plus/test';

import { createQuery, QueryEvaluationError, QuerySyntaxError } from '../../src/index.js';

describe('remaining Pullfrog contracts', () => {
  it('binds inherited collection getters as configured single sources', () => {
    class Config {
      get collection() {
        return [{ id: 1 }];
      }
    }

    const query = createQuery(new Config());

    expect(query('all')).toEqual([{ id: 1 }]);
  });

  it('uses the dispatch read of a computed collection getter exactly once', () => {
    let reads = 0;
    const rows = [{ id: 1 }];

    class Config {
      get collection() {
        reads++;

        return reads === 1 ? rows : [{ id: 2 }];
      }
    }

    const query = createQuery(new Config());

    expect(reads).toBe(1);
    expect(query('all')).toEqual([{ id: 1 }]);
    expect(reads).toBe(1);
  });

  it('supports all TypeScript object rows, including arrays and callable objects', () => {
    const arrays = createQuery([[1, 2]]);
    const callable = Object.assign(() => true, { id: 1 });
    const functions = createQuery([callable]);

    expect(arrays('all')).toEqual([[1, 2]]);
    expect(arrays('where length is 2')).toHaveLength(1);
    expect(functions('where id is 1')).toEqual([callable]);
  });

  it('rejects sparse source arrays consistently across all operations', () => {
    const query = createQuery(new Array<{ id: number }>(1));

    for (const operation of ['all', 'first', 'any', 'none']) {
      expect(() => Reflect.apply(query, undefined, [operation])).toThrow(QueryEvaluationError);
    }
  });

  it('keeps arbitrary malformed inputs inside the syntax error family', () => {
    const query = createQuery([{ id: 1 }]);
    const circular: { self?: unknown } = {};

    circular.self = circular;

    for (const value of [1n, circular]) {
      try {
        Reflect.apply(query, undefined, [value]);
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(QuerySyntaxError);
        expect(error).toHaveProperty('context.expression', value);
      }
    }
  });

  it('executes the same decimal spellings offered by completions', () => {
    const query = createQuery([{ value: 1e-7 as const, large: 1e21 as const }]);

    expect(query('where value is 0.0000001')).toHaveLength(1);
    expect(query('where large is 1000000000000000000000')).toHaveLength(1);
  });
});
