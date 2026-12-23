import type { Operation } from 'typed-natural-query/plan';

/** Scalar domains supported by the Postgres compiler. Safe integers bind as bigint, others as double precision. */
export type PostgresType = 'text' | 'number' | 'boolean';

/** One bound value; a membership list binds as a single array. */
export type PostgresParameter = string | number | boolean | readonly (string | number | boolean)[];

type ColumnType<Value> = undefined extends Value
  ? never
  : [Exclude<Value, null>] extends [string]
    ? 'text'
    : [Exclude<Value, null>] extends [number]
      ? 'number'
      : [Exclude<Value, null>] extends [boolean]
        ? 'boolean'
        : never;

/** Explicit database relation and scalar columns; schema and table are quoted separately. */
export interface PostgresSource<Input> {
  readonly table: string;
  readonly schema?: string;
  readonly columns: { readonly [Key in keyof Input]-?: ColumnType<Input[Key]> };
}

/** A parameterized SELECT. Drivers decode scalar values before passing rows to mapRows. */
export interface PostgresStatement<Result> {
  readonly text: string;
  readonly params: readonly PostgresParameter[];
  readonly operation: Operation;
  /** Shapes the result's cardinality only; filters and projections execute in Postgres. */
  mapRows(rows: readonly Record<string, unknown>[]): Result;
}
