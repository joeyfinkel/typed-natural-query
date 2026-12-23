import { readPlan, type Planned } from '../pipeline/plan.js';

import type { Arguments, Options, Result, State } from '../pipeline/types.js';

import { compilePostgres } from './compile.js';

import type { PostgresSource, PostgresStatement } from './types.js';

export type { PostgresSource, PostgresStatement, PostgresType } from './types.js';

/** Binds the same namespaced values the pipeline requires in memory, and returns the statement for them. */
export interface PostgresCompiler<Input, S extends State<unknown>, Operation> {
  <const Values extends S['select'], const Given extends Options<S, Values>>(
    ...options: Arguments<S, true, never, Values, Given>
  ): PostgresStatement<Result<Operation, S, readonly Input[], Values, Given>>;
}

/**
 * Translate a prepared pipeline to parameterized SELECT statements without reading its collection or running predicates.
 * @param query - Prepared pipeline or terminal from createQuery or defineQuery. It alone determines rows and options.
 * @param source - Table and scalar column types backing the pipeline's original rows.
 * @returns A reusable function that accepts the pipeline's execution values and returns one statement.
 */
export function toPostgres<Input, S extends State<unknown>, Operation>(
  query: Planned<Input, S, Operation>,
  source: PostgresSource<NoInfer<Input>>,
): PostgresCompiler<Input, S, Operation>;

export function toPostgres(query: unknown, source: unknown): unknown {
  const plan = readPlan(query);

  if (!plan) {
    throw new TypeError('Cannot compile pipeline to Postgres: Expected a prepared pipeline.');
  }

  return (...options: unknown[]) => compilePostgres(plan.stages, plan.operation, source, options);
}
