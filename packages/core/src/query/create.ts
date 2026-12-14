import { bindSource } from './bind.js';

import type { BoundQuery, QueryRegistry } from '../types/bound.js';

import { QueryRegistrationError } from '../errors.js';

import { registerSources } from './registry.js';

import { QueryContext } from './context.js';

import type { CheckedRegistration, CheckedRegistryDefinition, Collection, CollectionItem } from '../types/query.js';

/**
 * Bind a direct array or getter without registering predicate names.
 * @param collection - Items to query, or a getter read on every execution.
 * @param options - Leave undefined when no extra predicates are needed.
 * @returns A callable query bound to the collection.
 */
export function createQuery<const Source extends Collection>(collection: Source, options?: undefined): BoundQuery<{ collection: Source }>;

/**
 * Bind a collection with named predicate functions.
 * @param collection - Items to query, or a getter read on every execution.
 * @param options - Configuration containing extra predicates, each receiving one collection item.
 * @returns A callable query that recognizes the collection fields and extra predicate names.
 */
export function createQuery<const Source extends Collection, const Extras extends Record<string, unknown>>(
  collection: Source,
  options: { extras: { [Name in keyof Extras]: (item: CollectionItem<Source>) => boolean } },
): BoundQuery<{ collection: Source; extras: Extras }>;

/**
 * Bind a collection with options that may be undefined.
 * @param collection - Items to query, or a getter read on every execution.
 * @param options - Optional extra predicates; undefined creates a field-only query.
 * @returns A callable query with the vocabulary inferred from the supplied options.
 */
export function createQuery<
  const Source extends Collection,
  const Options extends { extras?: Record<string, (item: CollectionItem<Source>) => boolean> } | undefined,
>(collection: Source, options: Options): BoundQuery<{ collection: Source } & (Options extends undefined ? {} : Options)>;

/**
 * Bind one configured collection, inferring extras from the sibling collection.
 * @param definition - A collection or getter and optional named predicates over its items.
 * @returns A callable query bound to the configured collection.
 */
export function createQuery<const Source extends Collection, const Definition extends { collection: Collection }>(
  definition: {
    collection: Source;
    extras?: Record<string, (item: CollectionItem<Source>) => boolean>;
  } & { [Key in keyof Definition]: Definition[Key] },
): BoundQuery<Definition>;

/**
 * Register multiple sources and select their plural names before supplying a query string.
 * @param context - Sources keyed by singular names, with optional plural aliases and extra predicates.
 * @returns A callable registry with a bound query property for each source's plural name.
 */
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
      const definition = { collection, plural: Reflect.get(input, 'plural'), extras: Reflect.get(input, 'extras') };
      const source = registerSources({ source: definition })[0];

      if (!source) {
        throw new QueryRegistrationError({ subject: 'source', reason: 'Expected one collection.' });
      }

      return bindSource(source);
    }
  }

  return new QueryContext(input).bind();
}
