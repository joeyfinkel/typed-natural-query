---

title: See the type safety
description: Inspect inferred results and parameters and explore mistakes TypeScript catches.
order: 25
---

Hover over variables and function arguments to inspect their types. These blocks are checked while building the site using the actual library declarations.

## The expression determines the result

```ts twoslash
import { createQuery } from 'typed-natural-query';

interface Product {
  name: string;
  category: 'audio' | 'desk';
  price: number;
}

const products: Product[] = [{ name: 'Studio headphones', category: 'audio', price: 129 }];
const query = createQuery({ collection: products, grammar: 'natural' });
const matches = query('where category is audio');
//    ^?
const first = query('first where price is at most 150');
//    ^?
const exists = query('any where category is audio');
//    ^?
const absent = query('none where category is desk');
//    ^?
```

`matches` is `Product[]`, `first` is `Product | undefined`, and the existence checks are booleans. The item type is preserved; the condition does not refine the returned `category` property.

## Words and arguments are checked together

These deliberate errors are verified with `@ts-expect-error`. Compare them with the valid call's hover types.

```ts twoslash
import { createQuery } from 'typed-natural-query';

interface Product {
  category: 'audio' | 'desk';
  price: number;
}

const products: Product[] = [{ category: 'audio', price: 129 }];
const query = createQuery({ collection: products, grammar: 'natural' });
query('where price is at most $budget', { budget: 150 });

// @ts-expect-error — this operator requires a numeric budget.
query('where price is at most $budget', { budget: '150' });

// @ts-expect-error — category only accepts audio or desk.
query('where category is clothing');

// @ts-expect-error — rating is not a Product field.
query('where rating is 5');

// @ts-expect-error — the expression references no parameters.
query('all', { budget: 150 });
```

Keep expressions concrete. Widened strings, unfinished expressions, and unresolved interpolations are rejected. Put changing values into parameters rather than constructing text.

## Carry types into your own APIs

A bound source definition is either the collection type or a configuration containing `collection` and any `extras`.

```ts twoslash
import type {
  BoundQuery,
  CheckedQuery,
  Collection,
  CollectionItem,
  QueryExpression,
  QueryParameters,
  QueryResult,
} from 'typed-natural-query';

interface Product {
  price: number;
}

type Definition = { collection: Product[] };
type Parameters = QueryParameters<Definition, 'where price is at most $budget'>;
//   ^?
type Result = QueryResult<Definition, 'first where price is at most $budget'>;
//   ^?
type Checked = CheckedQuery<Definition, 'where price is at most $budget'>;
type Query = BoundQuery<Definition>;
type Item = CollectionItem<Product[]>;
type Source = Collection;
type OpeningWord = QueryExpression;
```

`QueryParameters` derives the argument object; `QueryResult` derives the return type; `CheckedQuery` checks the bound grammar. `BoundQuery` describes the callable bound API. `Collection` describes an array or synchronous getter, and `CollectionItem` extracts its row type. `QueryExpression` is the union of bound opening words, not the complete grammar.

For a registry, `ContextQuery<Definitions>` describes the subject-based callable and `QueryRegistry<Definitions>` adds bound plural accessors. Prefer inference from `createQuery`. See [registries](./multiple-collections.md) and the [generated reference](./reference.md).
