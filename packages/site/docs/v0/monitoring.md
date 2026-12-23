---

title: Monitor queries in production
description: Record query durations and failures for metrics, tracing, or logs without exposing parameter values.
order: 70
---

Pass an `onExecution` listener to record how long each query takes and whether it fails. It works on the client and the server, including in production, and you attach it where you create the query.

In this guide you will:

- record durations and failures
- identify sources and reusable definitions
- report only slow or failed executions
- keep private values out of your records
- inspect recent executions on a server

## Record durations and failures

The listener receives one event after each execution. `recordTiming` stands in for your own metrics, tracing, or logging call.

```ts twoslash
import { createQuery, QueryError } from 'typed-natural-query';

function recordTiming(name: string, milliseconds: number, outcome: string) {
  console.log(name, milliseconds, outcome);
}

const products = [
  { name: 'Studio headphones', price: 129 },
  { name: 'Desk lamp', price: 49 },
];
const query = createQuery({
  collection: products,
  onExecution: (event) => {
    let outcome = 'ok';

    if (event.status === 'error') {
      outcome = event.error instanceof QueryError ? event.error.code : 'unknown';
    }

    recordTiming(event.expression, event.duration, outcome);
  },
});

query('where price > $minimum', { where: { minimum: 100 } });
query
  .where('name = $name')
  .select('price')
  .run({ where: { name: 'Desk lamp' } });
```

Each event has these fields:

| Field        | Value                                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------------------- |
| `expression` | The query text. Fluent stages are joined into one string, and parameters stay as placeholders such as `$minimum` |
| `source`     | The source's key in `sources`, such as `product`; otherwise `undefined`                                          |
| `startedAt`  | Start time in milliseconds since the Unix epoch                                                                  |
| `duration`   | Evaluation time in milliseconds, including reading the collection. Building a pipeline beforehand isn't included |
| `status`     | `'success'` or `'error'`                                                                                         |
| `error`      | `undefined` on success, or the exact value thrown to your caller                                                 |

Check `status` before using `error`, which is `unknown` on failure. The exported `QueryExecutionEvent` and `QueryExecutionListener` types let you declare a listener separately from the query.

The listener runs synchronously, before the caller gets the result or error. Keep it cheap and queue slow work such as network requests. Don't run a query that uses the same listener from inside it, because that execution calls the listener again.

> **Warning:** Exceptions thrown by the listener, and rejections of a promise it returns, are discarded without a report. Catch and record failures inside the listener if you need to know about them.

Only executions are reported. Building or refining a pipeline, for example with `.where()` or `.build()`, reads no data and calls no listener, so a syntax error thrown there is not reported.

## Name sources in a registry

A registry takes one listener next to `sources`, not one per source. Use `event.source` to tell the sources apart. It holds the singular key, even when the query used the plural name.

```ts twoslash
import { createQuery } from 'typed-natural-query';

const registry = createQuery({
  sources: {
    product: [{ name: 'Studio headphones' }],
    person: { collection: [{ name: 'Sam' }], plural: 'people' },
  },
  onExecution: (event) => {
    console.log(event.source, event.duration);
  },
});

registry.products('all'); // source is 'product'
registry('first person'); // source is 'person'
```

If an expression fails before a source can be identified, such as one naming an unregistered source, `source` is `undefined`.

## Monitor a reusable definition

Give the listener to the definition. It follows every `.run(collection)` and every query bound with `.on(collection)`.

```ts twoslash
import { defineQuery, type QueryExecutionListener } from 'typed-natural-query';

interface Product {
  name: string;
  price: number;
}

const onExecution: QueryExecutionListener = (event) => {
  console.log(event.expression, event.duration);
};
const definitions = defineQuery<Product>()({ onExecution });
const products: Product[] = [{ name: 'Desk lamp', price: 49 }];

definitions.where('price > 20').run(products);
definitions.on(products)('first');
```

The schema form accepts it too, as `defineQuery({ input: schema, onExecution })`. In both forms you can combine it with `extras`. Definitions that use the deprecated `grammar: 'natural'` option don't support listeners.

## Report only slow or failed queries

Return early for the executions you don't care about. Choose a threshold that fits your collection sizes.

```ts twoslash
import { createQuery, type QueryExecutionListener } from 'typed-natural-query';

const slowAfter = 50;
const reports: { name: string; duration: number; failed: boolean }[] = [];
const onExecution: QueryExecutionListener = ({ source, expression, duration, status }) => {
  if (status === 'success' && duration < slowAfter) {
    return;
  }

  reports.push({ name: `${source ?? 'query'}: ${expression}`, duration, failed: status === 'error' });
};
const query = createQuery({ collection: [{ id: 1 }], onExecution });
```

Send the queued `reports` to your logging service outside the listener.

## Keep private values out of events

Events have no fields for parameter values or results. Two fields can still contain private data:

- `expression` includes any literal you write in the query, such as an email address in `where email = '...'`.
- `error` can carry the expression or application data in its `context` or `cause`.

Pass values through [parameters](./parameters-and-predicates.md) instead of writing them into the expression. The text then stays the same from call to call, so you can also use it as a metric name without creating a new series for every value.

For errors, record the `code` of a `QueryError` as in the first example, instead of logging the whole value.

## Inspect recent executions on a server

For a temporary investigation, an isolated devtools store keeps a bounded history that you can read on demand. Create one per request, and create the queries inside its `run` scope. That scope is synchronous: a query created after an `await` inside it isn't recorded, but a query created there can run at any time before `dispose()`.

```ts twoslash
import { createQuery } from 'typed-natural-query';
import { createQueryDevtools } from 'typed-natural-query/devtools';

function handleRequest() {
  const inspection = createQueryDevtools({ enabled: true, captureValues: false });

  try {
    const query = inspection.run(() => createQuery({ collection: [{ id: 1 }] }));

    return query('where id = $id', { where: { id: 1 } });
  } finally {
    for (const { expression, duration, status } of inspection.getSnapshot().executions) {
      console.log(expression, duration, status);
    }

    inspection.dispose();
  }
}
```

`enabled: true` is required outside development. `captureValues: false` leaves out the previews of parameters, results, and errors, so a failed execution shows its status without any error text. Literals in the expression are still recorded. The `finally` block logs failed queries too. It reads the snapshot before calling `dispose()`, which clears it.

A store keeps at most 200 executions by default and drops the oldest, so don't use it for metrics. Use `onExecution` to count or time every execution.

## Next steps

- [Handle errors and limits](./errors.md) to tell failures apart.
- [Inspect query executions](./devtools.md) in the browser during development.
- [Generated reference](./reference.md) for the event types.

> **Note:** `toPostgres` from `typed-natural-query-postgres` only builds SQL and does not call `onExecution`. Time the database call where you run it.
