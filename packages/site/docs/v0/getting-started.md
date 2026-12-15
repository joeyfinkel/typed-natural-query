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

The library is experimental. It supports checked strings and flat immutable builders; correlated nesting and custom operator overrides are not implemented.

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
const query = createQuery(products);
const affordable = query('where category is audio and price is at most 150');
//    ^?
console.log(affordable);
```

Run the file using your project's TypeScript runner or compile it and run the JavaScript output. The result contains the headphones. Every condition joined with `and` must match.

## 3. Try the vocabulary in your editor

Edit the expression. Start with `where`, then request completion after a space. Fields come from `Product`; operators depend on the field type. The `category` field offers its literal values, `audio` and `desk`.

Keep expressions literal so TypeScript can inspect their words. An arbitrary `string` or unfinished expression is not an executable typed query.

## 4. Choose a result

In the same file, try `query('first where category is audio')` for `Product | undefined`, `query('any where stock is greater than 0')` for `boolean`, or `query('all')` for `Product[]`.

Continue with [the mental model](./concepts.md), [inspect the type safety](./type-safety.md), then [add predicates and parameters](./parameters-and-predicates.md).
