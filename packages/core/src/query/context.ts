import { QuerySyntaxError } from '../errors.js';

import { executeQuery } from '../runtime/execute.js';

import { parseQuery, type ParsedQuery } from '../runtime/parse.js';

import { bindSource } from './bind.js';

import { registerSources, type RegisteredSource } from './registry.js';

import { ParseCache } from './cache.js';

import type { QueryExecutionListener } from './execution.js';

import { QueryObserver } from '../devtools/observer.js';

/** Owns registered sources and the cache for queries with explicit subjects. */
export class QueryContext {
  readonly #sources: RegisteredSource[];
  readonly #cache = new ParseCache<ParsedQuery>();
  readonly #observer: QueryObserver;

  /**
   * @param context - Source registry to validate and register.
   * @param onExecution - Listener shared by the registry and its source accessors.
   */
  constructor(context: unknown, onExecution?: QueryExecutionListener) {
    this.#sources = registerSources(context);
    this.#observer = new QueryObserver('registry', this.#sources.map((source) => source.plural).join(', '), undefined, onExecution);
  }

  bind() {
    const query = this.execute.bind(this);

    for (const source of this.#sources) {
      Object.defineProperty(query, source.plural, {
        value: bindSource(source, undefined, new QueryObserver('binding', source.name, this.#observer)),
        enumerable: true,
      });
    }

    return query;
  }

  /**
   * @param expression - Query expression containing a registered subject.
   * @param args - Parameter arguments forwarded from the callable registry.
   */
  private execute(expression: unknown, ...args: unknown[]) {
    return this.#observer.execute(expression, args, () => this.evaluate(expression, args));
  }

  private evaluate(expression: unknown, args: unknown[]) {
    if (typeof expression !== 'string') {
      throw new QuerySyntaxError({ expression, reason: 'Expected a query string.' });
    }

    let parsed = this.#cache.get(expression);

    if (!parsed) {
      parsed = parseQuery(expression, this.#sources);
      this.#cache.set(expression, parsed);
    }

    return executeQuery(parsed, args);
  }
}
