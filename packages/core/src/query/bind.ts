import { executeQuery } from '../runtime/execute.js';

import { QuerySyntaxError } from '../errors.js';

import { parseQuery, type ParsedQuery } from '../runtime/parse.js';

import type { RegisteredSource } from './registry.js';

import { tokenize } from '../runtime/tokenize.js';

import { ParseCache } from './cache.js';

/** Owns a collection binding and evaluates source-free query expressions. */
class QueryBinding {
  readonly #source: RegisteredSource;
  readonly #cache: ParseCache<Omit<ParsedQuery, 'source'>>;

  /**
   * @param source - Registered collection and predicates for this binding.
   * @param cache - Parsed expressions shared by bindings of the same vocabulary.
   */
  constructor(source: RegisteredSource, cache: ParseCache<Omit<ParsedQuery, 'source'>>) {
    this.#source = source;
    this.#cache = cache;
  }

  /**
   * @param expression - Source-free expression to validate and evaluate.
   * @param args - Parameter arguments forwarded from the callable query.
   */
  execute(expression: unknown, ...args: unknown[]): unknown {
    const source = this.#source;
    const cache = this.#cache;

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
}

/**
 * Maps the public source-free grammar to the shared parser without rebuilding operands.
 * @param source - Registered collection and extra predicates to bind.
 * @param cache - Optional shared parse cache for bindings with the same vocabulary.
 */
export function bindSource(source: RegisteredSource, cache = new ParseCache<Omit<ParsedQuery, 'source'>>()) {
  const binding = new QueryBinding(source, cache);

  return binding.execute.bind(binding);
}
