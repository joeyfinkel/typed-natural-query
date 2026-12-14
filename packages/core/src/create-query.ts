import { bindSource } from './bind.js';

import type { BoundQuery, QueryRegistry } from './bound-types.js';

import { QueryRegistrationError } from './errors.js';

import { registerSources } from './registry.js';

import type { CheckedRegistration, CheckedRegistryDefinition, Collection, CollectionItem } from './types.js';

/** Bind a direct array or getter, with optional collection-specific vocabulary. */
export function createQuery<
  const Source extends Collection,
  const Extras extends Record<string, unknown> = {},
  const Options extends { extras?: unknown } = {},
>(
  collection: Source,
  options?: { extras?: { [Name in keyof Extras]: (item: CollectionItem<Source>) => boolean } } & {
    [Key in keyof Options]: Key extends 'extras' ? Options[Key] : never;
  },
): BoundQuery<{ collection: Source } & Options>;

/** Bind one configured collection, inferring extras from the sibling collection. */
export function createQuery<const Source extends Collection, const Definition extends { collection: Collection }>(
  definition: {
    collection: Source;
    extras?: Record<string, (item: CollectionItem<Source>) => boolean>;
  } & { [Key in keyof Definition]: Definition[Key] },
): BoundQuery<Definition>;

/** Register multiple sources and select their plural names before supplying a query string. */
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
  } & {
    [Name in keyof Context]: Context[Name] &
      CheckedRegistration<Context[Name]> &
      CheckedRegistryDefinition<NoInfer<Context[Name]>, Extract<Name, string>>;
  },
): QueryRegistry<Context>;

export function createQuery(input: unknown, options?: unknown): unknown {
  if (Array.isArray(input) || typeof input === 'function') {
    if (options !== undefined && (typeof options !== 'object' || options === null || Array.isArray(options))) {
      throw new QueryRegistrationError({ subject: 'source', reason: 'Expected a source options object.' });
    }

    if (options !== undefined && Reflect.ownKeys(options).some((key) => key !== 'extras')) {
      throw new QueryRegistrationError({ subject: 'source', reason: 'Only extras may be supplied in direct-source options.' });
    }

    const definition = options === undefined ? input : { collection: input, ...options };
    const source = registerSources({ source: definition })[0];

    if (!source) {
      throw new QueryRegistrationError({ subject: 'source', reason: 'Expected one collection.' });
    }

    return bindSource(source);
  }

  if (options !== undefined) {
    throw new QueryRegistrationError({
      subject: '',
      reason: 'A second options argument requires an array or getter as the first argument.',
    });
  }

  if (typeof input === 'object' && input !== null && 'collection' in input) {
    const collection: unknown = Reflect.get(input, 'collection');

    if (Array.isArray(collection) || typeof collection === 'function') {
      const source = registerSources({ source: input })[0];

      if (!source) {
        throw new QueryRegistrationError({ subject: 'source', reason: 'Expected one collection.' });
      }

      return bindSource(source);
    }
  }

  return Object.fromEntries(registerSources(input).map((source) => [source.plural, bindSource(source)]));
}
