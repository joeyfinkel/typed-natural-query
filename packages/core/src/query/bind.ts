import { executeQuery } from '../runtime/execute.js';

import { QuerySyntaxError } from '../errors.js';

import { parseQuery, type ParsedQuery } from '../runtime/parse.js';

import type { RegisteredSource } from './registry.js';

import { tokenize } from '../runtime/tokenize.js';

/** Maps the public source-free grammar to the shared parser without rebuilding operands. */
export function bindSource(source: RegisteredSource, cache = new Map<string, Omit<ParsedQuery, 'source'>>()) {
  function query(expression: unknown, ...args: unknown[]): unknown {
    if (typeof expression !== 'string') {
      throw new QuerySyntaxError({ expression, reason: 'Expected a query string.' });
    }

    const cached = cache.get(expression);

    if (cached) {
      return executeQuery({ ...cached, source }, args);
    }

    const first = tokenize(expression)[0];

    if (!first || first.quoted) {
      throw new QuerySyntaxError({ expression, reason: 'Expected where, all, first, any, or none.' });
    }

    const tail = expression.slice(first.position + first.text.length);
    let header = `${source.plural} `;
    let remaining = expression;

    if (first.text === 'all') {
      header = source.plural;
      remaining = tail;
    } else if (first.text === 'first') {
      header = `first ${source.name}`;
      remaining = tail;
    } else if (first.text === 'any' || first.text === 'none') {
      header = `${first.text === 'none' ? 'no' : 'any'} ${source.plural}`;
      remaining = tail;
    } else if (first.text !== 'where') {
      throw new QuerySyntaxError({
        expression,
        reason: 'Select the source outside the query string; start with where or a result operation.',
      });
    }

    const translated = `${header}${remaining}`;

    try {
      const parsed = parseQuery(translated, [source]);

      cache.set(expression, { operation: parsed.operation, clauses: parsed.clauses });

      return executeQuery(parsed, args);
    } catch (error) {
      if (error instanceof QuerySyntaxError) {
        const position = error.context.position;
        const offset = header.length + remaining.length - expression.length;

        throw new QuerySyntaxError(
          {
            expression,
            reason: error.context.reason,
            ...(position === undefined ? {} : { position: Math.max(0, position - offset) }),
          },
          { cause: error },
        );
      }

      throw error;
    }
  }

  return query;
}
