---

title: Name predicates and pass values
description: Add domain vocabulary with extras and supply checked dynamic operands.
order: 30
---

Use extras for reusable domain rules and `$parameters` for values that change between calls. Start with [your first query](./getting-started.md) if you have not bound a collection yet.

## Register a predicate

An extra receives an inferred collection item and returns a boolean. This complete example also passes a dynamic budget:

```ts twoslash
import { createQuery } from 'typed-natural-query';

const products = [
  { name: 'Studio headphones', price: 129, stock: 12 },
  { name: 'Wireless speaker', price: 189, stock: 8 },
  { name: 'Pocket earbuds', price: 79, stock: 0 },
];
const query = createQuery({ collection: products, extras: { inStock: (product) => product.stock > 0 }, grammar: 'natural' });
const matches = query('where inStock and price is at most $budget', { budget: 150 });
const unavailable = query('where not inStock');
console.log(matches, unavailable);
// Headphones; earbuds
```

Use `not inStock` to negate the predicate. If an extra shares a field name, the bare word selects the extra; a following operator selects the field comparison.

## Supply referenced parameters

The comparison requires `{ budget: number }`. Omitting it, passing a string, or adding an unreferenced key fails static checking. A call without references accepts no parameter argument. Quoting `'$budget'` inside an expression makes it literal text.

Keep the expression literal and put dynamic values in the argument object. Runtime validation checks required keys, rejects extra keys, and validates operands. See [type safety](./type-safety.md) and [error handling](./errors.md).

## Read changing data

Pass a synchronous getter in `collection` to read the latest array on each call:

```ts twoslash
import { createQuery } from 'typed-natural-query';

let products = [{ name: 'Studio headphones', stock: 12 }];
const query = createQuery({ collection: () => products, grammar: 'natural' });
products = [{ name: 'Studio headphones', stock: 0 }];
console.log(query('none where stock is greater than 0')); // true
```

A getter changes when data is read. It does not subscribe to updates or make results reactive. Continue with [multiple collections](./multiple-collections.md) for named sources.
