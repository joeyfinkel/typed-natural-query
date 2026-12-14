import { bindSource } from './bind.js';

import type { BoundQuery } from '../types/bound.js';

import { QueryRegistrationError } from '../errors.js';

import { readCollection, registerSources } from './registry.js';

import type { ParsedQuery } from '../runtime/parse.js';

/** A reusable vocabulary checked against Shape, with results inferred from each collection. */
export interface QueryDefinition<Shape extends object, Extras> {
  on<const Source extends readonly Shape[] | (() => readonly Shape[])>(
    collection: Source,
  ): BoundQuery<{ collection: readonly Shape[]; extras: Extras }, { collection: Source; extras: Extras }>;
}

/** Define the item shape and predicates once, then select data with on. */
export function defineQuery<Shape extends object>() {
  function define<const Extras extends Record<string, unknown> = {}>(options?: {
    extras: { [Name in keyof Extras]: (item: Shape) => boolean };
  }): QueryDefinition<Shape, Extras> {
    const source = registerSources({ source: { collection: [], extras: options?.extras } })[0];

    if (!source) {
      throw new QueryRegistrationError({ subject: 'source', reason: 'Expected one query definition.' });
    }

    const cache = new Map<string, Omit<ParsedQuery, 'source'>>();

    return {
      on(collection) {
        if (!Array.isArray(collection) && typeof collection !== 'function') {
          throw new QueryRegistrationError({ subject: 'source', reason: 'Expected an array or a collection getter.' });
        }

        return bindSource({ ...source, read: () => readCollection(collection, source.name) }, cache) as ReturnType<
          QueryDefinition<Shape, Extras>['on']
        >;
      },
    };
  }

  return define;
}
