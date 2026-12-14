import { bindSource } from './bind.js';

import type { BoundQuery } from '../types/bound.js';

import { QueryRegistrationError } from '../errors.js';

import { readCollection, registerSources, type RegisteredSource } from './registry.js';

import type { ParsedQuery } from '../runtime/parse.js';

/** A reusable vocabulary checked against Shape, with results inferred from each collection. */
export interface QueryDefinition<Shape extends object, Extras> {
  /**
   * Bind the vocabulary to a collection without rebuilding its predicates or parse cache.
   * @param collection - Items matching the definition's shape, or a getter read on every execution.
   * @returns A callable query whose results preserve the supplied collection's item subtype.
   */
  on<const Source extends readonly Shape[] | (() => readonly Shape[])>(
    collection: Source,
  ): BoundQuery<{ collection: readonly Shape[]; extras: Extras }, { collection: Source; extras: Extras }>;
}

/** Owns a reusable vocabulary and its collection-independent parse cache. */
class Definition<Shape extends object, Extras> implements QueryDefinition<Shape, Extras> {
  readonly #source: RegisteredSource;
  readonly #cache = new Map<string, Omit<ParsedQuery, 'source'>>();

  /** @param extras - Named predicates to validate and register for this vocabulary. */
  constructor(extras: unknown) {
    const source = registerSources({ source: { collection: [], extras } })[0];

    if (!source) {
      throw new QueryRegistrationError({ subject: 'source', reason: 'Expected one query definition.' });
    }

    this.#source = source;
  }

  /** @param collection - Array or getter supplying items that match the definition's shape. */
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

/**
 * Define the item shape once, then configure predicates and select data with on.
 * @typeParam Shape - The concrete item shape used to check fields, operators, and parameters.
 * @returns A factory accepting optional extra predicates and returning a reusable query definition.
 */
export function defineQuery<Shape extends object>() {
  /**
   * Create a reusable vocabulary with its own parse cache.
   * @param options - Optional named predicates, each receiving an item of the definition's shape.
   * @returns A definition that can be bound to any collection matching the shape.
   */
  function define<const Extras extends Record<string, unknown> = {}>(options?: {
    extras: { [Name in keyof Extras]: (item: Shape) => boolean };
  }): QueryDefinition<Shape, Extras> {
    return new Definition<Shape, Extras>(options?.extras);
  }

  return define;
}
