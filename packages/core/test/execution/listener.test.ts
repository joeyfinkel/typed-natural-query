import { runInNewContext } from 'node:vm';

import { expect, it, vi } from 'vite-plus/test';

import { z } from 'zod';

import { createQueryDevtools } from '../../src/devtools/index.js';

import {
  createQuery,
  defineQuery,
  QueryEvaluationError,
  type QueryExecutionEvent,
  QueryParameterError,
  QueryRegistrationError,
  QuerySyntaxError,
} from '../../src/index.js';

interface Product {
  id: number;
  price: number;
}

const products: Product[] = [
  { id: 1, price: 50 },
  { id: 2, price: 150 },
];

function record() {
  const events: QueryExecutionEvent[] = [];

  return { events, onExecution: (event: QueryExecutionEvent) => void events.push(event) };
}

it('reports direct, refined, and terminal executions without parameters or results', () => {
  const { events, onExecution } = record();
  const query = createQuery({ collection: products, onExecution });

  query('where price > $minimum', { where: { minimum: 98765 } });
  query
    .where('price > $minimum')
    .select('id')
    .run({ where: { minimum: 98765 } });
  query.where('id = 1').first().run();

  expect(events.map(({ expression }) => expression)).toEqual([
    'where price > $minimum',
    'where price > $minimum select id',
    'where id = 1 first',
  ]);
  expect(Object.keys(events[0] ?? {}).sort()).toEqual(['duration', 'error', 'expression', 'source', 'startedAt', 'status']);
  expect(events[0]).toMatchObject({ status: 'success', error: undefined, source: undefined });
  expect(JSON.stringify(events)).not.toContain('98765');
});

it('does not report building a pipeline', () => {
  const { events, onExecution } = record();
  const query = createQuery({ collection: products, onExecution });

  query.where('price > 100').select('id');
  expect(() => Reflect.apply(query.where, undefined, ['price is'])).toThrow(QuerySyntaxError);
  expect(events).toEqual([]);
});

it('reports the exact error the caller receives', () => {
  const { events, onExecution } = record();
  const query = createQuery({ collection: products, onExecution });
  const unavailable = createQuery({
    collection: (): Product[] => {
      throw new Error('Unavailable');
    },
    onExecution,
  });
  const failures = [
    { run: () => Reflect.apply(query, undefined, ['where price is']), type: QuerySyntaxError },
    { run: () => Reflect.apply(query, undefined, [42]), type: QuerySyntaxError },
    { run: () => Reflect.apply(query, undefined, ['where price > $minimum']), type: QueryParameterError },
    { run: () => unavailable('all'), type: QueryEvaluationError },
  ];

  for (const [index, { run, type }] of failures.entries()) {
    let thrown: unknown;

    try {
      run();
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(type);
    expect(events[index]?.status).toBe('error');
    expect(events[index]?.error).toBe(thrown);
  }

  expect(events[1]?.expression).toBe('<non-string>');
});

it('names the registry source for strings and accessors', () => {
  const { events, onExecution } = record();
  const registry = createQuery({ sources: { product: products, part: { collection: products, plural: 'inventory' } }, onExecution });

  registry('products select id');
  registry.inventory('all');
  registry.inventory.select('id').run();
  expect(() => Reflect.apply(registry, undefined, ['orders select id'])).toThrow(QuerySyntaxError);
  expect(events.map(({ source, status }) => [source, status])).toEqual([
    ['product', 'success'],
    ['part', 'success'],
    ['part', 'success'],
    [undefined, 'error'],
  ]);
});

it('follows a reusable definition to every collection it runs on', () => {
  const { events, onExecution } = record();
  const plain = defineQuery<Product>()({ onExecution });
  const extended = defineQuery<Product>()({ extras: { premium: (product) => product.price > 100 }, onExecution });
  const schema = defineQuery({ input: z.object({ id: z.number(), price: z.number() }), onExecution });

  plain.select('id').run(products);
  plain.on(products)('first');
  extended.where('premium').run(products);
  schema.where('id = 1').run(products);
  expect(events.map(({ expression }) => expression)).toEqual(['select id', 'first', 'where premium', 'where id = 1']);
});

it('keeps earlier stages and the registry source when a refined pipeline is bound', () => {
  const { events, onExecution } = record();
  const registry = createQuery({ sources: { product: products }, onExecution });

  expect(defineQuery<Product>()({ onExecution }).where('price > 100').on(products)('first')).toBe(products[1]);
  registry.products.on(products)('all');
  expect(events.map(({ expression, source }) => [expression, source])).toEqual([
    ['where price > 100 first', undefined],
    ['all', 'product'],
  ]);
});

it('supports the deprecated natural grammar in createQuery', () => {
  const { events, onExecution } = record();

  createQuery({ collection: products, grammar: 'natural', onExecution })('first');
  createQuery({ sources: { product: products }, grammar: 'natural', onExecution }).products('all');
  expect(events.map(({ expression, source }) => [expression, source])).toEqual([
    ['first', undefined],
    ['all', 'product'],
  ]);
});

it('preserves results and errors when the listener throws or rejects', async () => {
  const unhandled = vi.fn();
  process.on('unhandledRejection', unhandled);

  try {
    const throwing = createQuery({
      collection: products,
      onExecution: () => {
        throw new Error('Listener failed');
      },
    });
    const rejecting = createQuery({
      collection: products,
      onExecution: async () => {
        throw new Error('Listener failed');
      },
    });

    expect(throwing('first')).toBe(products[0]);
    expect(() => Reflect.apply(throwing, undefined, ['where price is'])).toThrow(QuerySyntaxError);
    const foreign: unknown = runInNewContext("Promise.reject(new Error('Listener failed'))");
    const rejectingElsewhere = createQuery({ collection: products, onExecution: () => foreign });

    expect(rejecting('first')).toBe(products[0]);
    expect(rejectingElsewhere('first')).toBe(products[0]);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(unhandled).not.toHaveBeenCalled();
  } finally {
    process.off('unhandledRejection', unhandled);
  }
});

it('times evaluation only and works beside devtools', () => {
  let now = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  const { events, onExecution } = record();
  const store = createQueryDevtools({ enabled: true });

  try {
    const query = store.run(() =>
      createQuery({
        collection: () => {
          now += 5;

          return products;
        },
        onExecution: (event) => {
          now += 100;
          onExecution(event);
        },
      }),
    );

    query('all');
    expect(events[0]?.duration).toBe(5);
    expect(store.getSnapshot().executions[0]?.duration).toBe(5);
  } finally {
    clock.mockRestore();
    store.dispose();
  }
});

it('rejects listeners that are not functions and accepts undefined', () => {
  for (const onExecution of [null, 'log', {}]) {
    expect(() => Reflect.apply(createQuery, undefined, [{ collection: products, onExecution }])).toThrow(QueryRegistrationError);
    expect(() => Reflect.apply(defineQuery(), undefined, [{ onExecution }])).toThrow(QueryRegistrationError);
  }

  expect(createQuery({ collection: products, onExecution: undefined })('first')).toBe(products[0]);
});

it('infers the event and keeps query inference', () => {
  const query = createQuery({
    collection: products,
    extras: { premium: (product) => product.price > 100 },
    onExecution: (event) => {
      const duration: number = event.duration;
      // @ts-expect-error The error is unknown until status is checked.
      const message: string = event.error;

      if (event.status === 'success') {
        const none: undefined = event.error;
        void none;
      }

      void [duration, message];
    },
  });
  const rows: { id: number }[] = query('where premium select id');

  expect(rows).toEqual([{ id: 2 }]);
  // @ts-expect-error Unknown configuration properties are still rejected.
  expect(() => createQuery({ collection: products, onExecute: () => {} })).toThrow(QueryRegistrationError);
  // @ts-expect-error A listener belongs to the registry, not to one source.
  expect(() => createQuery({ sources: { product: { collection: products, onExecution: () => {} } } })).toThrow(QueryRegistrationError);
});
