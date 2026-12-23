import { createError } from '@jfdevelops/create-error';

import { z } from 'zod';

/** Shared by packages that extend the query error family, so one instanceof check covers them. */
export const createQueryError = createError({
  definition: z.object({ code: z.string() }),
  data: { property: 'context', resolve: ({ input }) => input },
  message: ({ data, implementation }) => implementation(data),
  properties: ({ definition }) => ({ code: definition.code }),
});

export const QueryError = createQueryError.Error;

export class QueryRegistrationError extends createQueryError({ code: 'invalidRegistration' })
  .defineContext(z.object({ subject: z.string(), reason: z.string() }))
  .implement(({ subject, reason }) => `Invalid query subject "${subject}": ${reason}`) {}

export class QuerySyntaxError extends createQueryError({ code: 'invalidQuery' })
  .defineContext(z.object({ expression: z.unknown(), reason: z.string(), position: z.number().optional() }))
  .implement(
    ({ expression, reason }) => `Invalid query ${typeof expression === 'string' ? JSON.stringify(expression) : '<non-string>'}: ${reason}`,
  ) {}

export class QueryEvaluationError extends createQueryError({ code: 'evaluationFailed' })
  .defineContext(z.object({ subject: z.string(), field: z.string().optional() }))
  .implement(({ subject }) => `Could not evaluate query for "${subject}".`) {}

export class QueryParameterError extends createQueryError({ code: 'invalidParameters' })
  .defineContext(z.object({ parameter: z.string(), reason: z.string() }))
  .implement(({ parameter, reason }) => `Invalid query parameter "${parameter}": ${reason}`) {}
