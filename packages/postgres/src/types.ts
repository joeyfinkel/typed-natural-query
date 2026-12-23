import type { Operation } from 'typed-natural-query/plan';

/** Scalar domains supported by the Postgres compiler. Numbers bind as double precision. */
export type PostgresType = 'text' | 'number' | 'boolean';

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
  readonly params: readonly (string | number | boolean | null)[];
  readonly operation: Operation;
  /** Shapes the result's cardinality only; filters and projections execute in Postgres. */
  mapRows(rows: readonly Record<string, unknown>[]): Result;
}
