---

title: See the type safety
description: Inspect projected and narrowed result shapes and the errors TypeScript catches.
order: 25
---

Hover variables in these examples to see types inferred from the collection, stages, and supplied values. The site checks each block against the public package declarations.

## Projection and equality change results

```ts twoslash
import { createQuery } from 'typed-natural-query';

interface Product {
  name: string;
  category: 'audio' | 'desk';
  price: number;
}
const products: Product[] = [{ name: 'Headphones', category: 'audio', price: 129 }];
const query = createQuery({ collection: products });
const rows = query("select name, category where category = 'audio'");
//    ^?
const first = query('first where category = $category', { where: { category: 'audio' } });
//    ^?
const exists = query('any where price > 100');
```

`rows` contains only `name` and `category`, with `category` narrowed to `'audio'`. `first` preserves source properties and may be undefined. Literal and parameter equality also narrow discriminated unions without losing correlations between fields. Numeric ordering preserves the field's numeric type. A widened parameter keeps the possibilities of its declared type; optional filters do not narrow when their value might be skipped.

## Words and options are checked together

```ts twoslash
import { createQuery } from 'typed-natural-query';

interface Product {
  category: 'audio' | 'desk';
  price: number;
}
const products: Product[] = [];
const query = createQuery({ collection: products });
query('where price > $minimum', { where: { minimum: 100 } });
// @ts-expect-error Numeric comparisons require numbers.
query('where price > $minimum', { where: { minimum: '100' } });
// @ts-expect-error Category has a finite vocabulary.
query("where category = 'clothing'");
// @ts-expect-error Projection dropped category.
query.select('price').where("category = 'audio'");
// @ts-expect-error Parameter-free execution accepts no options.
query('all', { where: { minimum: 100 } });
```

Keep expressions complete and literal. Incomplete text can offer suggestions while editing, but it cannot execute. Arbitrary strings, expression unions that have not been narrowed, and unresolved interpolation are rejected. Original field types cannot be reconstructed at runtime from empty collections.

## Let factories carry the contract

Prefer inferred factory results for application helpers. Export a prepared pipeline, or use `ReturnType<typeof yourFactory>` when a helper needs its exact type. `QueryConfiguration`, `CollectionConfiguration`, `RegistryConfiguration`, and `QuerySource` describe configuration; `Pipeline`, `PipelineQuery`, `PipelineDefinition`, and `PipelineRegistry` describe the pipeline surface. Exact signatures are in the [generated reference](./reference.md).

The older `BoundQuery`, `QueryParameters`, `QueryResult`, and related natural-query helpers describe the compatibility grammar. They are not aliases for the default pipeline types. Use [reusable definitions](./reusable-queries.md) to capture a shape before selecting data, and [parameters](./parameters-and-predicates.md) for dependent projection values.
