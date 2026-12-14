import { createError } from '@jfdevelops/create-error';

import { z } from 'zod';

const createQueryError = createError({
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
  .defineContext(z.object({ expression: z.unknown(), reason: z.string() }))
  .implement(({ expression, reason }) => `Invalid query ${JSON.stringify(expression)}: ${reason}`) {}

export class QueryEvaluationError extends createQueryError({ code: 'evaluationFailed' })
  .defineContext(z.object({ subject: z.string() }))
  .implement(({ subject }) => `Could not read collection for "${subject}".`) {}
