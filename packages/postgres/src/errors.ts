import { createQueryError } from 'typed-natural-query/plan';

import { z } from 'zod';

/** The table or column mapping is invalid, whatever the pipeline does. */
export class PostgresSourceError extends createQueryError({ code: 'invalidPostgresSource' })
  .defineContext(z.object({ reason: z.string(), column: z.string().optional() }))
  .implement(({ reason, column }) => `Invalid Postgres source${column === undefined ? '' : ` column "${column}"`}: ${reason}`) {}

/** The pipeline, or a value supplied to it, has no Postgres equivalent. */
export class PostgresCompilationError extends createQueryError({ code: 'postgresCompilationFailed' })
  .defineContext(z.object({ reason: z.string() }))
  .implement(({ reason }) => `Cannot compile pipeline to Postgres: ${reason}`) {}
