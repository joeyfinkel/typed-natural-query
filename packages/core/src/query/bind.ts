import { executeQuery } from '../runtime/execute.js';

import { QuerySyntaxError } from '../errors.js';

import type { ParsedQuery } from '../runtime/parse.js';

import type { RegisteredSource } from './registry.js';

import { parseBoundQuery } from '../runtime/bound.js';

import { ParseCache } from './cache.js';

import { QueryObserver } from '../devtools/observer.js';

import { createPreparedQuery } from '../builder/query.js';

/** Owns a collection binding and evaluates source-free query expressions. */
class QueryBinding {
  readonly #source: RegisteredSource;
  readonly #cache: ParseCache<Omit<ParsedQuery, 'source'>>;
  readonly #observer: QueryObserver;

  /**
   * @param source - Registered collection and predicates for this binding.
   * @param cache - Parsed expressions shared by bindings of the same vocabulary.
   * @param observer - Collection-free identity used for optional query inspection.
   */
  constructor(source: RegisteredSource, cache: ParseCache<Omit<ParsedQuery, 'source'>>, observer: QueryObserver) {
    this.#source = source;
    this.#cache = cache;
    this.#observer = observer;
  }

  /**
   * @param expression - Source-free expression to validate and evaluate.
   * @param args - Parameter arguments forwarded from the callable query.
   */
  execute(expression: unknown, ...args: unknown[]): unknown {
    return this.#observer.execute(expression, args, () => this.evaluate(expression, args));
  }

  /**
   * @param parsed - Immutable prepared operation and conditions.
   * @param expression - Source-free text used in diagnostics and observations.
   * @param args - Terminal parameter arguments.
   */
  executePrepared(parsed: Omit<ParsedQuery, 'source'>, expression: string, args: unknown[]) {
    return this.#observer.execute(expression, args, () => executeQuery({ source: this.#source, ...parsed }, args));
  }

  private evaluate(expression: unknown, args: unknown[]): unknown {
    const source = this.#source;
    const cache = this.#cache;

    if (typeof expression !== 'string') {
      throw new QuerySyntaxError({ expression, reason: 'Expected a query string.' });
    }

    const cached = cache.get(expression);

    if (cached) {
      return executeQuery({ ...cached, source }, args);
    }

    const parsed = parseBoundQuery(expression, source);
    cache.set(expression, { operation: parsed.operation, clauses: parsed.clauses });

    return executeQuery(parsed, args);
  }
}

/**
 * Maps the public source-free grammar to the shared parser without rebuilding operands.
 * @param source - Registered collection and extra predicates to bind.
 * @param cache - Optional shared parse cache for bindings with the same vocabulary.
 * @param observer - Optional reusable identity for a definition or registry binding.
 */
export function bindSource(
  source: RegisteredSource,
  cache = new ParseCache<Omit<ParsedQuery, 'source'>>(),
  observer = new QueryObserver('query', source.name),
) {
  const binding = new QueryBinding(source, cache, observer);
  const query = binding.execute.bind(binding);

  Object.defineProperty(query, 'build', {
    value: (expression: string) =>
      createPreparedQuery(source, expression, (parsed, text, args) => binding.executePrepared(parsed, text, args), cache),
  });

  return query;
}
