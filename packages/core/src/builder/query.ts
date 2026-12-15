import { QuerySyntaxError } from '../errors.js';

import type { ParsedQuery } from '../runtime/parse.js';

import { parseBoundQuery } from '../runtime/bound.js';

import type { RegisteredSource } from '../query/registry.js';

import type { AppendExpression, CheckedExtension, PreparedCollection, PreparedQuery, PreparedRunner } from './types.js';

import type { BoundParameters, BoundResult } from '../types/bound.js';

import type { ParameterArguments } from '../types/query.js';

import { ParseCache } from '../query/cache.js';

/** Owns one immutable prepared expression; callers receive a function rather than a class. */
class QueryBuilder {
  readonly #source: RegisteredSource;
  readonly #runner: PreparedRunner;
  readonly #parsed: Omit<ParsedQuery, 'source'>;
  readonly #cache: ParseCache<Omit<ParsedQuery, 'source'>>;
  readonly expression: string;

  /**
   * @param source - Vocabulary used to parse without reading collection data.
   * @param expression - Complete source-free query, including its fixed result operation.
   * @param runner - Evaluation supplied by a reusable definition or existing binding.
   * @param cache - Shared bounded parse cache belonging to that vocabulary.
   */
  constructor(source: RegisteredSource, expression: string, runner: PreparedRunner, cache: ParseCache<Omit<ParsedQuery, 'source'>>) {
    if (typeof expression !== 'string') {
      throw new QuerySyntaxError({ expression, reason: 'Expected a query string.' });
    }

    this.#source = source;
    this.#runner = runner;
    this.#cache = cache;
    this.expression = expression;
    this.#parsed = this.parse();
  }

  /** @param extension - Conditions appended without modifying this prepared query. */
  extend(extension: string) {
    const first = /^[ \t\r\n]*([^ \t\r\n]+)/.exec(extension)?.[1];
    const expected = this.#parsed.clauses.length === 0 ? 'where' : 'and';

    if (first !== expected) {
      throw new QuerySyntaxError({ expression: extension, reason: `Expected ${expected} followed by additional conditions.` });
    }

    return new QueryBuilder(
      this.#source,
      `${this.expression.replace(/[ \t\r\n]+$/, '')} ${extension.replace(/^[ \t\r\n]+/, '')}`,
      this.#runner,
      this.#cache,
    );
  }

  /** @param args - Collection and parameters, or only parameters for a source-selected query. */
  execute(args: unknown[]) {
    return this.#runner(this.#parsed, this.expression, args);
  }

  private parse() {
    const cached = this.#cache.get(this.expression);

    if (cached) {
      return cached;
    }

    const parsed = parseBoundQuery(this.expression, this.#source);
    const result = { operation: parsed.operation, clauses: parsed.clauses };
    this.#cache.set(this.expression, result);

    return result;
  }
}

function bindPrepared<Definition, Expression extends string, BoundSource>(
  builder: QueryBuilder,
): PreparedQuery<Definition, Expression, BoundSource> {
  function query<const Extension extends string>(
    extension: CheckedExtension<Definition, Expression, Extension>,
  ): PreparedQuery<Definition, AppendExpression<Expression, Extension>, BoundSource>;
  function query<const Source extends PreparedCollection<Definition>, const Given extends object>(
    ...args: [BoundSource] extends [never]
      ? [collection: Source, ...parameters: ParameterArguments<BoundParameters<Definition, Expression>, Given>]
      : ParameterArguments<BoundParameters<Definition, Expression>, Given>
  ): BoundResult<{ collection: [BoundSource] extends [never] ? Source : BoundSource }, Expression>;

  function query(...args: unknown[]): unknown {
    if (typeof args[0] === 'string') {
      if (args.length !== 1) {
        throw new QuerySyntaxError({ expression: args[0], reason: 'A refinement accepts only its additional conditions.' });
      }

      return bindPrepared(builder.extend(args[0]));
    }

    return builder.execute(args);
  }

  return query;
}

/**
 * Prepare a query once and return an immutable callable that can be refined or executed.
 * @param source - Registered vocabulary, without reading its collection.
 * @param expression - Complete source-free expression to prepare.
 * @param runner - Execution callback owned by a definition or binding.
 * @param cache - Optional shared bounded cache for this definition or binding.
 */
export function createPreparedQuery<Definition, Expression extends string, BoundSource = never>(
  source: RegisteredSource,
  expression: string,
  runner: PreparedRunner,
  cache = new ParseCache<Omit<ParsedQuery, 'source'>>(),
) {
  return bindPrepared<Definition, Expression, BoundSource>(new QueryBuilder(source, expression, runner, cache));
}
