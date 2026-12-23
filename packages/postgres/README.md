# typed-natural-query-postgres

Translate a prepared [typed-natural-query](https://www.npmjs.com/package/typed-natural-query) pipeline to one parameterized Postgres `SELECT`, with its result type inferred from the pipeline.

```npm
npm i typed-natural-query typed-natural-query-postgres
```

```pnpm
pnpm add typed-natural-query typed-natural-query-postgres
```

```yarn
yarn add typed-natural-query typed-natural-query-postgres
```

```bun
bun add typed-natural-query typed-natural-query-postgres
```

`typed-natural-query` is a peer dependency, and its version must satisfy `>=0.8.0 <1.0.0`.

The package produces SQL text and values. It does not include a database driver or open a connection.

```ts
import { defineQuery } from 'typed-natural-query';
import { toPostgres } from 'typed-natural-query-postgres';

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

Each `in` filter binds at most one array holding the list's non-null values, so the driver must accept JavaScript arrays as Postgres arrays. PGlite and node-postgres both do.

The compiled function takes the same options as running the pipeline. `mapRows` infers its result from the declared row, the stages, and those options. It returns the rows, the first row (or `undefined` when none match), or a boolean to match the terminal; the driver decodes the values. `statement.operation` names that terminal: `all`, `first`, `any`, or `none`. Compiling never reads a collection.

List every field of the original row in `columns` as `text`, `number`, or `boolean`. Nullable fields are allowed, but optional or `undefined` fields are not. Numeric results are cast to `double precision`, so larger `bigint` and high-precision `numeric` values can be rounded; use `number` only where JavaScript number precision is enough. Put the schema in a separate `schema` property, because `table` is quoted as one identifier.

## Differences from in-memory queries

Some valid in-memory pipelines throw when compiled:

- Grouping, aggregates, and named predicates have no SQL translation yet.
- `order by` must be the last stage.
- `coalesce` arguments other than `null` must share one type.
- Bound numbers must be finite, and `undefined` can only skip an optional filter.

Row order can also differ. Postgres sorts text by the column's collation, while in-memory queries compare code units, and only in-memory sorting keeps tied rows in their original order. End the sort with a unique key when `first` must always return the same row.

## Handle errors

Both error classes belong to the `QueryError` family from `typed-natural-query` and expose `code` and a structured `context`.

| Export                     | Code                        | Failure                                                                                          |
| -------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------ |
| `PostgresSourceError`      | `invalidPostgresSource`     | Invalid table, schema, or column mapping; `context.column` names the column when one is at fault |
| `PostgresCompilationError` | `postgresCompilationFailed` | A stage or value that has no Postgres equivalent                                                 |

The table, schema, and column types are validated first. The execution options come next, so missing required parameters or unrecognized options throw the core package's `QueryParameterError`. Only then are the stages compiled, which is when a field missing from `columns` throws `PostgresSourceError`. Values that pass option validation but cannot be bound, such as `NaN` in an equality filter, throw `PostgresCompilationError`.
