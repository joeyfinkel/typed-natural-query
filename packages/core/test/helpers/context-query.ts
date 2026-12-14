import { QuerySyntaxError } from '../../src/errors.js';

import { registerSources } from '../../src/query/registry.js';

import { executeQuery } from '../../src/runtime/execute.js';

import { parseQuery } from '../../src/runtime/parse.js';

import type { CheckedQuery, CheckedRegistration, Collection, CollectionItem, QueryArguments, QueryResult } from '../../src/types/query.js';

/** Named protocol fixture for regression-testing the shared parser and type engine. Not a public API. */
export function createContextQuery<
  const Sources extends Record<string, Collection>,
  const Context extends Record<string, Collection | { collection: Collection; plural?: string }>,
>(
  context: {
    [Name in keyof Sources]:
      | Sources[Name]
      | {
          collection: Sources[Name];
          plural?: string;
          extras?: Record<string, (item: CollectionItem<Sources[Name]>) => boolean>;
        };
  } & { [Name in keyof Context]: Context[Name] & CheckedRegistration<Context[Name]> },
) {
  const sources = registerSources(context);

  function query<const Expression extends string, const Given extends object>(
    expression: CheckedQuery<Context, Expression>,
    ...args: QueryArguments<Context, NoInfer<Expression>, Given>
  ): QueryResult<Context, Expression>;

  function query(expression: unknown, ...args: unknown[]): unknown {
    if (typeof expression !== 'string') {
      throw new QuerySyntaxError({ expression, reason: 'Expected a query string.' });
    }

    return executeQuery(parseQuery(expression, sources), args);
  }

  return query;
}
