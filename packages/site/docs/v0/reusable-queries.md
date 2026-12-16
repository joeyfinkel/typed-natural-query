---

title: Reuse and branch pipelines
description: Infer a reusable input shape, compose immutable stages, and execute against changing collections.
order: 35
---

Define an input shape once when several helpers need the same filters or projections. A reusable definition prepares stages before you supply data. For a collection already selected by `createQuery`, the same stages execute with options only.

## Infer the input from a schema

The `input` option accepts a Standard Schema whose output is an object. This example uses Zod; install it if you choose that schema package.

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

const schema = z.object({ id: z.number(), archived: z.boolean(), kind: z.enum(['web', 'backend']) });
const parts = [{ id: 1, archived: false, kind: 'web' as const, title: 'Website' }];
const definitions = defineQuery({ input: schema, extras: { open: (part) => !part.archived } });
const open = definitions.where('open');
const first = open.on(parts).first().run();
//    ^?
```

The schema supplies the input type; querying does not validate or transform source rows with it. Collections must already contain output values. Before projection, results preserve additional collection properties such as `title`.

If you already have an interface, use `defineQuery<Shape>()()` instead. Supply predicates in the second call when needed: `defineQuery<Shape>()({ extras: ... })`.

## Branch without changing the base

```ts twoslash
import { defineQuery } from 'typed-natural-query';

interface Part {
  id: number;
  kind: 'web' | 'backend';
  title: string | null;
}
const definitions = defineQuery<Part>()();
const base = definitions.select('id, kind, coalesce(title, $fallback) as title');
const backend = base.where("kind = 'backend'");
const web = base.where("kind = 'web'");
const parts: Part[] = [{ id: 1, kind: 'backend', title: null }];
const rows = backend.run(parts, { select: { fallback: 'Untitled' } });
//    ^?
const first = web.first().run(parts, { select: { fallback: 'Untitled' } });
```

`base`, `backend`, and `web` are independent immutable branches. Selected aliases supply later field vocabulary; dropped fields cannot be referenced. Original input data is still required at execution. The `.first()`, `.any()`, and `.none()` methods prepare execution-only terminals rather than reading data during construction.

## Prepare strings or bind data

```ts twoslash
import { createQuery } from 'typed-natural-query';

const parts = [{ id: 1, kind: 'backend', title: 'API' }];
const query = createQuery({ collection: parts });
const prepared = query.build('select id, title')('where id > 0')('and id = $id');
const rows = prepared.run({ where: { id: 1 } });
const same = query('select id, title where id = $id', { where: { id: 1 } });
const first = query.select('id, title').where('id = $id').first();
const row = first({ where: { id: 1 } });
//    ^?
const trailing = query.build('select id, title where id = $id first');
const sameRow = trailing.run({ where: { id: 1 } });
```

String refinements append complete stages, using the same grammar as direct calls. The method names supply their keywords, so `.where('id = $id')` takes a condition body. `.build('first where ...')` also supports a prefix result operation. Trailing first, any, none, or all closes a pipeline and produces an execution-only prepared callable. Keep result words outside fluent stage bodies, and do not combine trailing terminals with prefix result operations. To extend the immediately preceding filter, use a refinement such as `query.build('where id > 0')('and id = $id')`. `or` adds a branch to that filter; `and` attaches to its last branch unless parentheses group the earlier conditions. Use another where after a projection.

Required options accumulate across stages even after their fields are dropped. Getters are read once per execution, and preparing a branch reads no data. Evaluation is eager across stages, including before result operations; do not use `first` to avoid a failing predicate on a later row.

Continue with [operator and expression syntax](./operators.md), [parameters](./parameters-and-predicates.md), or [query devtools](./devtools.md).
