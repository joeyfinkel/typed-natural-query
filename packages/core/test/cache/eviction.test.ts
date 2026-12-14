import { expect, it, vi } from 'vite-plus/test';

import { createQuery, defineQuery } from '../../src/index.js';

import { ParseCache } from '../../src/query/cache.js';

import * as parser from '../../src/runtime/parse.js';

it.each(['definition', 'bound', 'registry', 'accessor'] as const)(
  'bounds the %s cache and preserves recently used expressions',
  (entry) => {
    const parse = vi.spyOn(parser, 'parseQuery');

    try {
      const items = [{ id: 0 }];
      const definition = defineQuery<{ id: number }>()();
      const registry = createQuery({ item: items });
      const query =
        entry === 'definition'
          ? definition.on(items)
          : entry === 'bound'
            ? createQuery(items)
            : entry === 'registry'
              ? registry
              : registry.items;
      const prefix = entry === 'registry' ? 'items where' : 'where';

      // Runtime strings exercise JavaScript consumers without weakening the checked TypeScript API.
      for (let id = 0; id < ParseCache.capacity; id++) {
        Reflect.apply(query, undefined, [`${prefix} id is ${id}`]);
      }

      expect(parse).toHaveBeenCalledTimes(ParseCache.capacity);
      expect(Reflect.apply(query, undefined, [`${prefix} id is 0`])).toEqual(items);
      Reflect.apply(query, undefined, [`${prefix} id is ${ParseCache.capacity}`]);
      expect(parse).toHaveBeenCalledTimes(ParseCache.capacity + 1);
      expect(Reflect.apply(query, undefined, [`${prefix} id is 0`])).toEqual(items);
      expect(parse).toHaveBeenCalledTimes(ParseCache.capacity + 1);
      Reflect.apply(query, undefined, [`${prefix} id is 1`]);
      expect(parse).toHaveBeenCalledTimes(ParseCache.capacity + 2);

      if (entry === 'definition') {
        expect(definition.on([{ id: 0, label: 'fresh collection' }])('where id is 0')).toEqual([{ id: 0, label: 'fresh collection' }]);
        expect(parse).toHaveBeenCalledTimes(ParseCache.capacity + 2);
      }
    } finally {
      parse.mockRestore();
    }
  },
);
