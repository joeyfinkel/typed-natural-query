---

title: Query multiple collections
description: Register named sources and select them through accessors or subject-based expressions.
order: 50
---

Register multiple sources when your application searches several collections. Use singular registry keys; the returned function gains plural accessors.

## Register singular names

```ts twoslash
import { createQuery } from 'typed-natural-query';

const products = [{ name: 'Studio headphones', price: 129 }];
const people = [{ name: 'Sam', active: true }];
const queries = createQuery({
  sources: {
    product: products,
    person: { collection: people, plural: 'people' },
  },
  grammar: 'natural',
});
const affordable = queries.products('where price is at most 150');
const person = queries.people('first where active is true');
//    ^?
const exists = queries('any products where price is at most 150');
console.log(affordable, person, exists);
```

The default plural is the singular key followed by `s`. Provide a literal `plural` override for irregular or invariant names. Configured sources may also supply `extras`, inferred from their sibling collection, as shown in [the predicate guide](./parameters-and-predicates.md).

## Select the subject in the string

The registry is callable. Start with the plural name for an array (`products where ...`), `first` and the singular name for an item (`first product where ...`), or `any` / `no` and the plural for a boolean (`no products where ...`). Each form also works without a `where` clause.

Bound accessors use `none`; subject-based expressions use `no`. Both forms share parameter validation and execution.

## Keep names known

Only guaranteed literal names are exposed through typed accessors. Narrow conditional definitions with different effective plurals before selecting an accessor. Optional extras do not guarantee predicate vocabulary.

Pass named definitions under `sources`. Provide exactly one of `collection` or `sources` in the configuration. Registry names stay inside `sources`, so a source named `collection` cannot change the binding form. Invalid registrations throw `QueryRegistrationError`; see [errors](./errors.md).
