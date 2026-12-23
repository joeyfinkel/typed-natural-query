# typed-natural-query

Query in-memory collections with checked strings or immutable fluent pipelines. Fields, aliases, parameters, and result shapes follow each stage.

```ts
import { createQuery } from 'typed-natural-query';

interface Part {
  id: number;
  kind: 'web' | 'backend';
  title: string | null;
  archived: boolean;
}

const parts: Part[] = [{ id: 1, kind: 'backend', title: null, archived: false }];
const query = createQuery({ collection: parts, extras: { open: (part) => !part.archived } });
const rows = query('where open select id, kind, coalesce(title, $fallback) as title where kind = $kind', {
  select: { fallback: 'Untitled' },
  where: { kind: 'backend' },
});
// { id: number; kind: 'backend'; title: string }[]

const prepared = query.where('open').select('id, kind, coalesce(title, $fallback) as title');
const first = prepared.first().run({ select: { fallback: 'Untitled' } });
```

Use one configuration object: `{ collection, extras? }` binds an array or synchronous getter; `{ sources }` registers named collections. Registry accessors and strings share the same stages:

```ts
const registry = createQuery({ sources: { part: parts } });
registry('parts select id, kind');
registry.parts.select('id, kind').run();
registry('first part where id = $id', { where: { id: 1 } });
```

Each `select` creates new objects and updates the next stage's field vocabulary. Equality narrows literals and supplied parameters, including discriminated unions. Named predicates receive source rows and must come before projection. `coalesce` chooses the first non-nullish argument and preserves false, zero, and empty text. Projection parameters are required, including inside unused fallbacks.

Use `defineQuery<Shape>()()` or `defineQuery({ input: schema })` for reusable pipelines. Execute them with the original collection through `.run(collection, options)` or bind with `.on(collection)`. Bound pipelines accept options only. Required values accumulate under `where` and `select`; an optional filter such as `$minimum?` skips for omitted or undefined values.

Stages execute eagerly in order. Collection getters are read once per execution; rows and inputs are not mutated. `first`, `any`, and `none` run after all stages. Strings can end with first, any, none, or all; prepared trailing-terminal queries accept execution arguments only. Keep prefix result operations separate from trailing terminals. The current grammar supports `=`, `>`, `in $values`, repeated filtering and projection, aliases, scalar literals, parameters, and nested `coalesce`. Use `and` or `or` to continue the preceding filter. `and` binds tighter than `or`, and parentheses select the other grouping. A continuation has to follow a where stage. `order by kind, id desc nulls first` and `.orderBy(...)` sort a copy stably by text, number, or boolean keys of the current shape, with nullish values last by default. `group by kind select kind, count() as total` and `.groupBy(...).select(...)` group by scalar keys in first-seen order; in the following select, a plain field must be a grouping key while aggregate arguments read any field from before `group by`; it also accepts projection expressions and the aggregates `count()`, `sum`, `avg`, `min`, and `max` over grouped rows. `sum`, `avg`, `min`, and `max` skip nullish values and return null for groups without other values. Custom aggregates and arbitrary functions remain planned.

## Run a pipeline in Postgres

Import `toPostgres` from `typed-natural-query/postgres` to translate a prepared pipeline to one parameterized `SELECT`. Applications that do not import it do not bundle the compiler.

```ts
import { defineQuery } from 'typed-natural-query';
import { toPostgres } from 'typed-natural-query/postgres';

interface Todo {
  id: number;
  title: string | null;
  done: boolean;
}

const recent = defineQuery<Todo>()().where('id > $minimum').select('id, title').orderBy('id desc');
const compile = toPostgres(recent, {
  table: 'todos',
  columns: { id: 'number', title: 'text', done: 'boolean' },
});
const statement = compile({ where: { minimum: 10 } });
```

Pass the statement to your driver, then shape its rows. With a PGlite or node-postgres client named `db`:

```ts
const result = await db.query<Record<string, unknown>>(statement.text, [...statement.params]);
const todos = statement.mapRows(result.rows);
// { id: number; title: string | null }[]
```

The compiled function takes the same options as running the pipeline. `mapRows` infers its result from the declared row, the stages, and those options. It returns the rows, the first row, or a boolean to match the terminal; the driver decodes the values. `statement.operation` names that terminal: `all`, `first`, `any`, or `none`. Compiling never reads a collection.

List every field of the original row in `columns` as `text`, `number`, or `boolean`. Nullable fields are allowed, but optional or `undefined` fields are not. Put the schema in a separate `schema` property, because `table` is quoted as one identifier.

Some valid in-memory pipelines throw when compiled:

- Grouping, aggregates, and named predicates have no SQL translation yet.
- `order by` must be the last stage.
- `coalesce` arguments must share one type.
- Bound numbers must be finite, and `undefined` can only skip an optional filter.

Row order can also differ. Postgres sorts text by the column's collation, while in-memory queries compare code units, and only in-memory sorting keeps tied rows in their original order. End the sort with a unique key when `first` must always return the same row.

## Legacy grammar

The deprecated `grammar: 'natural'` option retains the earlier natural-language grammar and flat parameters for migration. It is a separate compatibility mode; the examples above use default pipelines.

## Learn more

Read the [first-query tutorial](../site/docs/v0/getting-started.md), [stage model](../site/docs/v0/concepts.md), [parameters](../site/docs/v0/parameters-and-predicates.md), [expressions](../site/docs/v0/operators.md), and [reusable pipelines](../site/docs/v0/reusable-queries.md). The optional React inspector is documented in [query devtools](../site/docs/v0/devtools.md).
