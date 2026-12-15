---

title: Reuse filters across collections
description: Infer a query vocabulary from a schema and share immutable filters between helpers.
order: 35
---

When several helpers repeat the same conditions, define their vocabulary once and prepare a shared query function. This guide assumes you can already [bind a collection](./getting-started.md) and [supply parameters](./parameters-and-predicates.md).

## Infer the vocabulary from a schema

Pass an item schema as `input` and optional boolean predicates as `extras`. This example imports Zod; any Standard Schema with an object output can supply the shape.

If you choose Zod for the example, install it first:

```npm
npm i zod@4
```

```pnpm
pnpm add zod@4
```

```yarn
yarn add zod@4
```

```bun
bun add zod@4
```

```ts twoslash
import { z } from 'zod';
import { defineQuery } from 'typed-natural-query';

const partSchema = z.object({
  id: z.number(),
  archived: z.boolean(),
  kind: z.enum(['web', 'backend']),
});
const partQueries = defineQuery({ input: partSchema, extras: { open: (part) => !part.archived }, grammar: 'natural' });
const parts = [{ id: 1, archived: false, kind: 'web' as const, title: 'Website' }];
const first = partQueries.on(parts)('first where open');
//    ^?
```

The schema's output supplies the checking shape and the extras' item type. Results retain the collection's subtype, including `title` here. Collections must already contain schema output values: defining a query does not validate, coerce, or transform rows. Validate external input before querying it.

The earlier `defineQuery<Shape>()(options)` form remains available when you already have a TypeScript shape and do not use a schema.

## Prepare reusable query functions

Continue the preceding example. Set the result operation in the prepared expression, then pass data when you execute the returned function.

```ts twoslash
import { z } from 'zod';
import { defineQuery } from 'typed-natural-query';
const partSchema = z.object({ id: z.number(), archived: z.boolean(), kind: z.enum(['web', 'backend']) });
const partQueries = defineQuery({ input: partSchema, extras: { open: (part) => !part.archived }, grammar: 'natural' });
// ---cut---
const webApp = partQueries.build('first where open and kind is web');
const selectedWebApp = webApp('and id is $id?');
const parts = [{ id: 1, archived: false, kind: 'web' as const, title: 'Website' }];
const first = webApp(parts);
//    ^?
const selected = selectedWebApp(parts, { id: 1 });
//    ^?
```

Calling a prepared query with a string returns a new refinement. Calling it with a collection executes it. The original query stays unchanged, and the result operation remains fixed across refinements. Results preserve the supplied collection's subtype, including inside functions generic over the definition's shape.

The optional `$id?` condition matches every item when omitted or undefined. Null is not a skip value. Parameters from every refinement accumulate: required keys must be supplied, extra keys are rejected, and incompatible repeated uses are type errors.

## Extend conditions and choose the result shape

Use `and` to extend existing conditions. If the base has no conditions, start with `where`: `partQueries.build('first')('where open')`. Keep strings complete and literal, just as with ordinary queries. Put dynamic values in the parameter object instead of interpolating them into the expression.

Prepare any existing result operation. `all` and `where ...` produce arrays; `first` produces an item or undefined; `any` and `none` produce booleans. Refinements add conditions and cannot replace that operation. Prepare a separate query when you need another result shape.

Bound queries already have a collection selected. For example, `createQuery({ collection: parts, grammar: 'natural' }).build('first where kind is web')()` executes without a collection argument. A parameterized bound query takes its parameter object directly: `createQuery({ collection: parts, grammar: 'natural' }).build('first where id is $id')({ id: 1 })`. Registry accessors support the same calls. Getters run only at execution, and prepared expressions are parsed once rather than on each call.

This increment supports the existing flat string grammar. Correlated callbacks, nested scopes, field references, and operator overrides remain unsupported. See [operators](./operators.md) for field compatibility and [query devtools](./devtools.md) to inspect executions.
