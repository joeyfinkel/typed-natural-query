---

title: Name predicates and pass values
description: Filter with domain predicates and supply exact where and select parameters.
order: 30
---

Use predicates for reusable domain rules and parameters for values that change between executions. Start with [your first query](./getting-started.md) if you have not bound a collection yet.

## Filter with a source predicate

```ts twoslash
import { createQuery } from 'typed-natural-query';

const products = [
  { name: 'Studio headphones', price: 129, stock: 12 },
  { name: 'Pocket earbuds', price: 79, stock: 0 },
];
const query = createQuery({ collection: products, extras: { inStock: (product) => product.stock > 0 } });
const matches = query('where inStock where price > $minimum select name', { where: { minimum: 100 } });
matches;
//^?
const unavailable = query('where not inStock select name');
console.log(matches, unavailable);
```

The callback receives the inferred source row. Each `where` adds a filter. `not inStock` negates the predicate. Predicates must precede `select`, because their callbacks need the original row. Field comparisons after projection use the projected fields instead.

## Separate filter and projection parameters

```ts twoslash
import { createQuery } from 'typed-natural-query';

const query = createQuery({ collection: [{ name: 'Headphones', price: 129 }] });
const rows = query('where price > $value select name, $value as label', {
  where: { value: 100 },
  select: { value: 'Premium' },
});
rows;
//^?
```

The same name in different namespaces is independent. Within one namespace, repeated names share one value across stages. Only referenced namespaces and keys are accepted. Required parameters make their namespace required; parameter-free execution accepts no options object. Projection parameters are always required, including inside fallbacks and on empty input.

Changing values belong in options, not interpolated query text. Equality parameters must be compatible scalar values: string, number, boolean, null, or undefined. Membership parameters use arrays of compatible scalar elements; see [membership syntax](./operators.md#match-one-of-several-values). Numeric comparisons require finite numbers. Missing required values, extra keys, and incompatible types fail checking; runtime validation also checks option structure and scalar values.

## Skip an optional filter

```ts twoslash
import { createQuery } from 'typed-natural-query';

const query = createQuery({ collection: [{ name: 'Headphones', price: 129 }] });
const search = query.where('price > $minimum?').select('name');
const all = search.run();
const filtered = search.run({ where: { minimum: 100 } });
const skipped = search.run(undefined);
```

Omitting an optional value or supplying undefined skips that condition. Null is a supplied value, not a skip marker; it must fit the field and operator. Only optional filter parameters use `?`; optional projection parameters are rejected. Equality results narrow when a supplied value guarantees filtering, and stay broad when an optional condition may be skipped. Inside `or`, skipping an optional condition makes that condition match every row. Conditions joined to it with `and` still apply; see [combining conditions](./operators.md#combine-conditions).

## Read changing data

```ts twoslash
import { createQuery } from 'typed-natural-query';

let products = [{ name: 'Headphones', stock: 12 }];
const query = createQuery({ collection: () => products });
products = [{ name: 'Headphones', stock: 0 }];
console.log(query('none where stock > 0')); // true
```

A synchronous getter is read once per execution. It does not subscribe to updates or make results reactive. Continue with [reusable pipelines](./reusable-queries.md) or [named sources](./multiple-collections.md).
