import { expect, it, vi } from 'vite-plus/test';

import { createQuery, defineQuery, QuerySyntaxError } from '../../src/index.js';

import * as parser from '../../src/runtime/parse.js';

it('parses once per definition and expression across collections without caching results or parameters', () => {
  const parse = vi.spyOn(parser, 'parseQuery');

  try {
    const definition = defineQuery<{ id: number }>()();
    const first = definition.on([{ id: 1 }]);
    const second = definition.on([{ id: 2 }]);

    expect(first('where id is $id', { id: 1 })).toEqual([{ id: 1 }]);
    expect(second('where id is $id', { id: 2 })).toEqual([{ id: 2 }]);
    expect(first('where id is $id', { id: 2 })).toEqual([]);
    expect(parse).toHaveBeenCalledTimes(1);
    second('first');
    expect(parse).toHaveBeenCalledTimes(2);
    defineQuery<{ id: number }>()().on([])('first');
    expect(parse).toHaveBeenCalledTimes(3);
  } finally {
    parse.mockRestore();
  }
});

it('caches bound and registry queries while reading fresh getter data', () => {
  const parse = vi.spyOn(parser, 'parseQuery');

  try {
    let items = [{ id: 1 }];
    const query = createQuery(() => items);
    const registry = createQuery({ item: () => items });

    expect(query('all')).toEqual([{ id: 1 }]);
    expect(registry('items')).toEqual([{ id: 1 }]);
    items = [{ id: 2 }];
    expect(query('all')).toEqual([{ id: 2 }]);
    expect(registry('items')).toEqual([{ id: 2 }]);
    expect(parse).toHaveBeenCalledTimes(2);
  } finally {
    parse.mockRestore();
  }
});

it('retains the original expression in syntax errors', () => {
  const query = defineQuery<{ id: number }>()().on([]);

  for (let attempt = 0; attempt < 2; attempt++) {
    // @ts-expect-error Exercise syntax validation at runtime.
    expect(() => query('where id is')).toThrow(QuerySyntaxError);
    // @ts-expect-error Exercise syntax validation at runtime.
    expect(() => query('where id is')).toThrow('Invalid query "where id is"');
  }
});
