import { bindSource } from './bind.js';

import { QueryRegistrationError } from '../errors.js';

import { registerSources } from './registry.js';

import { QueryContext } from './context.js';

import { readExecutionListener } from './execution.js';

import { QueryObserver } from '../devtools/observer.js';

import type { Collection } from '../types/query.js';

import { createPipeline } from '../pipeline/query.js';

import { createPipelineRegistry } from '../pipeline/registry.js';

import type { CheckedQueryConfiguration, ConfiguredQuery } from './configuration.js';

const configurationKeys = new Set(['collection', 'sources', 'grammar', 'extras', 'onExecution']);

/**
 * Create a typed pipeline query from one collection or a registry of named sources.
 * @param configuration - Validated collection or registry configuration. Pipeline grammar is the default.
 * @typeParam Source - Captures a bound source for contextual predicate parameter inference.
 * @typeParam Sources - Captures each registry collection for contextual per-source predicate inference.
 * @typeParam Definition - Retains the exact supplied configuration for validation and return inference.
 */
export function createQuery<const Source extends Collection, const Sources extends Record<string, Collection>, const Definition>(
  configuration: CheckedQueryConfiguration<Definition, Source, Sources>,
): ConfiguredQuery<Definition>;

export function createQuery(configuration: unknown, ...rest: unknown[]): unknown {
  if (rest.length !== 0 || typeof configuration !== 'object' || configuration === null || Array.isArray(configuration)) {
    throw new QueryRegistrationError({ subject: 'source', reason: 'Expected one query configuration object with collection or sources.' });
  }

  if (Reflect.ownKeys(configuration).some((key) => typeof key !== 'string' || !configurationKeys.has(key))) {
    throw new QueryRegistrationError({ subject: 'source', reason: 'Unknown query configuration property.' });
  }

  const bound = 'collection' in configuration;
  const registry = 'sources' in configuration;
  const grammar: unknown = Reflect.get(configuration, 'grammar');

  if (bound === registry) {
    throw new QueryRegistrationError({ subject: 'source', reason: 'Provide exactly one of collection or sources.' });
  }

  if (grammar !== undefined && grammar !== 'natural') {
    throw new QueryRegistrationError({ subject: 'source', reason: 'Unknown query grammar.' });
  }

  if (registry && 'extras' in configuration) {
    throw new QueryRegistrationError({ subject: 'source', reason: 'Extras belong to natural-grammar collection definitions.' });
  }

  const onExecution = readExecutionListener(configuration);

  if (registry) {
    const sources: unknown = Reflect.get(configuration, 'sources');

    return grammar !== 'natural' ? createPipelineRegistry(sources, onExecution) : new QueryContext(sources, onExecution).bind();
  }

  const collection: unknown = Reflect.get(configuration, 'collection');

  if (!Array.isArray(collection) && typeof collection !== 'function') {
    throw new QueryRegistrationError({ subject: 'source', reason: 'Expected an array or collection getter in collection.' });
  }

  if (grammar !== 'natural') {
    return createPipeline({ collection, bound: true, extras: Reflect.get(configuration, 'extras'), onExecution });
  }

  const source = registerSources({ source: { collection, extras: Reflect.get(configuration, 'extras') } })[0];

  if (!source) {
    throw new QueryRegistrationError({ subject: 'source', reason: 'Expected one collection.' });
  }

  return bindSource(source, undefined, new QueryObserver('query', source.name, undefined, onExecution));
}
