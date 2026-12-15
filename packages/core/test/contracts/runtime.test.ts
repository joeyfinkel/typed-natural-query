import { describe, expect, it } from 'vite-plus/test';

import { createQuery, QueryEvaluationError, QueryRegistrationError, QuerySyntaxError } from '../../src/index.js';

describe('remaining Pullfrog contracts', () => {
  it('requires one explicit configuration and rejects positional source overloads', () => {
    const items = [{ id: 1 }];

    for (const args of [
      [items],
      [() => items],
      [{ item: items }],
      [items, { grammar: 'pipeline' }],
      [{ collection: items }, {}],
      [{ collection: items, sources: { item: items } }],
      [{ collection: items, surprise: true }],
    ]) {
      expect(() => Reflect.apply(createQuery, undefined, args)).toThrow(QueryRegistrationError);
    }
  });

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
    const arrays = createQuery({ collection: [[1, 2]] });
    const callable = Object.assign(() => true, { id: 1 });
    const functions = createQuery({ collection: [callable] });

    expect(arrays('all')).toEqual([[1, 2]]);
    expect(arrays('where length = 2')).toHaveLength(1);
    expect(functions('where id = 1')).toEqual([callable]);
  });

  it('rejects sparse source arrays consistently across all operations', () => {
    const query = createQuery({ collection: new Array<{ id: number }>(1) });

    for (const operation of ['all', 'first', 'any', 'none']) {
      expect(() => Reflect.apply(query, undefined, [operation])).toThrow(QueryEvaluationError);
    }
  });

  it('keeps arbitrary malformed inputs inside the syntax error family', () => {
    const query = createQuery({ collection: [{ id: 1 }] });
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

  it('executes decimal literal spellings', () => {
    const query = createQuery({ collection: [{ value: 1e-7 as const, large: 1e21 as const }] });

    expect(Reflect.apply(query, undefined, ['where value = 0.0000001'])).toHaveLength(1);
    expect(Reflect.apply(query, undefined, ['where large = 1000000000000000000000'])).toHaveLength(1);
  });
});
