import { QuerySyntaxError } from './errors.js';

import { registerSources } from './registry.js';

import type { CheckedQuery, CheckedRegistration, Collection, CollectionItem, QueryResult } from './types.js';

/** Captures source types and returns a context-specific query function. This foundation supports unfiltered operations. */
export function createQuery<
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

  function query<const Expression extends string>(expression: CheckedQuery<Context, Expression>): QueryResult<Context, Expression>;

  function query(expression: unknown, ...args: unknown[]): unknown {
    if (typeof expression !== 'string' || args.length !== 0) {
      throw new QuerySyntaxError({ expression, reason: 'Expected one query string without a parameter argument.' });
    }

    for (const source of sources) {
      if (expression === source.plural) {
        return [...source.read()];
      }

      if (expression === `first ${source.name}`) {
        return source.read()[0];
      }

      if (expression === `any ${source.plural}`) {
        return source.read().length > 0;
      }

      if (expression === `no ${source.plural}`) {
        return source.read().length === 0;
      }
    }

    throw new QuerySyntaxError({ expression, reason: 'Expected a registered plural subject or first/any/no followed by its subject.' });
  }

  return query;
}
