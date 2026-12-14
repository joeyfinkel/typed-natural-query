import { bindSource } from './bind.js';

import type { BoundQuery } from '../types/bound.js';

import { QueryRegistrationError } from '../errors.js';

import { readCollection, registerSources, type RegisteredSource } from './registry.js';

import type { ParsedQuery } from '../runtime/parse.js';

/** A reusable vocabulary checked against Shape, with results inferred from each collection. */
export interface QueryDefinition<Shape extends object, Extras> {
  on<const Source extends readonly Shape[] | (() => readonly Shape[])>(
    collection: Source,
  ): BoundQuery<{ collection: readonly Shape[]; extras: Extras }, { collection: Source; extras: Extras }>;
}

/** Owns a reusable vocabulary and its collection-independent parse cache. */
class Definition<Shape extends object, Extras> implements QueryDefinition<Shape, Extras> {
  readonly #source: RegisteredSource;
  readonly #cache = new Map<string, Omit<ParsedQuery, 'source'>>();

  constructor(extras: unknown) {
    const source = registerSources({ source: { collection: [], extras } })[0];

    if (!source) {
      throw new QueryRegistrationError({ subject: 'source', reason: 'Expected one query definition.' });
    }

    this.#source = source;
  }

  on<const Source extends readonly Shape[] | (() => readonly Shape[])>(collection: Source) {
    if (!Array.isArray(collection) && typeof collection !== 'function') {
      throw new QueryRegistrationError({ subject: 'source', reason: 'Expected an array or a collection getter.' });
    }

    const source = this.#source;

    return bindSource({ ...source, read: () => readCollection(collection, source.name) }, this.#cache) as BoundQuery<
      { collection: readonly Shape[]; extras: Extras },
      { collection: Source; extras: Extras }
    >;
  }
}

/** Define the item shape and predicates once, then select data with on. */
export function defineQuery<Shape extends object>() {
  function define<const Extras extends Record<string, unknown> = {}>(options?: {
    extras: { [Name in keyof Extras]: (item: Shape) => boolean };
  }): QueryDefinition<Shape, Extras> {
    return new Definition<Shape, Extras>(options?.extras);
  }

  return define;
}
