---

title: Your first query
description: Turn a product collection into a checked query and get your first result.
order: 10
---

Build a product search whose expression reads like a sentence. You need a TypeScript project with strict checking enabled and a JavaScript runtime to execute it.

## 1. Install the library

::: code-group

```npm
npm i typed-natural-query
```

```pnpm
pnpm add typed-natural-query
```

```yarn
yarn add typed-natural-query
```

```bun
bun add typed-natural-query
```

:::

The library is experimental. It supports ordered filter/projection strings and immutable fluent builders. Pipelines are the default; correlated nesting and custom operator overrides are not implemented.

## 2. Bind your collection

Copy this complete example into a TypeScript file. A bound query is a function that already knows which collection to search. Hover variables in the code to inspect their inferred types.

```ts twoslash
import { createQuery } from 'typed-natural-query';

interface Product {
  name: string;
  category: 'audio' | 'desk';
  price: number;
  stock: number;
}

const products: Product[] = [
  { name: 'Studio headphones', category: 'audio', price: 129, stock: 12 },
  { name: 'Wireless speaker', category: 'audio', price: 189, stock: 8 },
  { name: 'Desk lamp', category: 'desk', price: 49, stock: 5 },
];
const query = createQuery({ collection: products });
const available = query("where category = 'audio' where stock > 10 select name, price");
//    ^?
console.log(available);
```

Run the file using your project's TypeScript runner or compile it and run the JavaScript output. The result contains the headphones' name and price. Each `where` stage filters the preceding rows, and `select` produces the requested fields.

## 3. Try the vocabulary in your editor

Edit the expression. Start with `where` or `select`, then request completion after a space. Fields come from `Product`; numeric operators depend on the field type. After a projection, completions use its selected fields and aliases. Use single quotes for literal text and double quotes for identifiers that require quoting.

Keep expressions literal so TypeScript can inspect their words. An arbitrary `string` or unfinished expression is not an executable typed query.

## 4. Choose a result

In the same file, try `query("first where category = 'audio'")` for a product with category narrowed to audio, or undefined, `query('any where stock > 0')` for `boolean`, or `query('all')` for `Product[]`. The same result operations apply after projection to its current output shape.

Continue with [the mental model](./concepts.md), [inspect the type safety](./type-safety.md), then [add predicates and parameters](./parameters-and-predicates.md).
