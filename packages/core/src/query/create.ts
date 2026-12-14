import { bindSource } from './bind.js';

import type { BoundQuery, QueryRegistry } from '../types/bound.js';

import { QueryRegistrationError } from '../errors.js';

import { registerSources } from './registry.js';

import { executeQuery } from '../runtime/execute.js';

import { parseQuery, type ParsedQuery } from '../runtime/parse.js';

import { QuerySyntaxError } from '../errors.js';

import type { CheckedRegistration, CheckedRegistryDefinition, Collection, CollectionItem } from '../types/query.js';

/** Bind a direct array or getter without registering predicate names. */
export function createQuery<const Source extends Collection>(collection: Source, options?: undefined): BoundQuery<{ collection: Source }>;

/** Definitely present options preserve contextual and explicit two-argument generic inference. */
export function createQuery<const Source extends Collection, const Extras extends Record<string, unknown>>(
  collection: Source,
  options: { extras: { [Name in keyof Extras]: (item: CollectionItem<Source>) => boolean } },
): BoundQuery<{ collection: Source; extras: Extras }>;

/** Capture the complete options argument, including an undefined branch. */
export function createQuery<
  const Source extends Collection,
  const Options extends { extras?: Record<string, (item: CollectionItem<Source>) => boolean> } | undefined,
>(collection: Source, options: Options): BoundQuery<{ collection: Source } & (Options extends undefined ? {} : Options)>;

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
      const definition = { collection, plural: Reflect.get(input, 'plural'), extras: Reflect.get(input, 'extras') };
      const source = registerSources({ source: definition })[0];

      if (!source) {
        throw new QueryRegistrationError({ subject: 'source', reason: 'Expected one collection.' });
      }

      return bindSource(source);
    }
  }

  const sources = registerSources(input);
  const cache = new Map<string, ParsedQuery>();

  function query(expression: unknown, ...args: unknown[]) {
    if (typeof expression !== 'string') {
      throw new QuerySyntaxError({ expression, reason: 'Expected a query string.' });
    }

    let parsed = cache.get(expression);

    if (!parsed) {
      parsed = parseQuery(expression, sources);
      cache.set(expression, parsed);
    }

    return executeQuery(parsed, args);
  }

  for (const source of sources) {
    Object.defineProperty(query, source.plural, { value: bindSource(source), enumerable: true });
  }

  return query;
}
