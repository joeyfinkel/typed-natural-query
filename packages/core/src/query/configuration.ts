import type { BoundQuery, QueryRegistry } from '../types/bound.js';

import type { CheckedRegistryDefinition, Collection, CollectionItem } from '../types/query.js';

import type { QueryExecutionListener } from './execution.js';

import type { NamedPredicates, PipelineQuery, PipelineRegistry } from '../pipeline/types.js';

/** A named collection and its source-row predicate vocabulary. */
export interface QuerySource<Source extends Collection = Collection> {
  /** Array or synchronous getter, read once per execution. */
  collection: Source;
  /** Plural subject and accessor name. Defaults to the singular source key followed by s. */
  plural?: string;
  /** Named boolean predicates, available in where stages before projection. */
  extras?: Record<string, (item: CollectionItem<Source>) => boolean> | undefined;
}

/** Configuration for one bound collection. */
export interface CollectionConfiguration<Source extends Collection = Collection> {
  /** Array or synchronous getter whose row type supplies the query vocabulary. */
  collection: Source;
  /** Named sources belong in a separate registry configuration. */
  sources?: never;
  /** Named boolean predicates, available in where stages before projection. */
  extras?: Record<string, (item: CollectionItem<Source>) => boolean> | undefined;
  /** Called after each execution with its timing and outcome, for metrics, tracing, or logs. */
  onExecution?: QueryExecutionListener | undefined;
  /**
   * Select legacy natural-language syntax. Omit this property for pipeline strings and fluent methods.
   * @deprecated Set natural only while migrating legacy natural-language queries.
   */
  grammar?: 'natural';
}

/** Configuration for named collections, exposed through subject strings and plural accessors. */
export interface RegistryConfiguration<Sources extends Record<string, Collection> = Record<string, Collection>> {
  /** Sources keyed by singular names. Each value is an array, getter, or configured named source. */
  sources: { [Name in keyof Sources]: Sources[Name] | QuerySource<Sources[Name]> };
  /** A registry selects collections through sources rather than a root collection property. */
  collection?: never;
  /** Configure predicates on individual named sources instead. */
  extras?: never;
  /** Called after each execution with its timing and outcome, for metrics, tracing, or logs. */
  onExecution?: QueryExecutionListener | undefined;
  /**
   * Select legacy natural-language syntax. Omit this property for pipeline strings and fluent methods.
   * @deprecated Set natural only while migrating legacy natural-language queries.
   */
  grammar?: 'natural';
}

/** Supply exactly one of collection or sources. Pipeline strings and fluent methods are enabled by default. */
export type QueryConfiguration<
  Source extends Collection = Collection,
  Sources extends Record<string, Collection> = Record<string, Collection>,
> = CollectionConfiguration<Source> | RegistryConfiguration<Sources>;

/** Check supplied options after inference; inference-only source captures do not select grammar or validate names. */
type UnknownSourceKeys<Definition> = Definition extends Collection ? never : Exclude<keyof Definition, keyof QuerySource>;

export type ValidateQueryConfiguration<Definition> = Record<
  Exclude<keyof Definition, 'collection' | 'sources' | 'extras' | 'onExecution' | 'grammar'>,
  never
> &
  (Definition extends { collection: unknown }
    ? { sources?: never }
    : Definition extends { sources: infer Sources }
      ? {
          collection?: never;
          extras?: never;
          sources: {
            [Name in keyof Sources]: CheckedRegistryDefinition<Sources[Name], Extract<Name, string>> &
              Record<UnknownSourceKeys<Sources[Name]>, never>;
          };
        }
      : QueryConfiguration);

/** Complete factory argument: contextual source inference, the exact definition, and argument-level validation. */
export type CheckedQueryConfiguration<
  Definition,
  Source extends Collection = Definition extends { collection: infer Data extends Collection } ? Data : Collection,
  Sources extends Record<string, Collection> = Record<string, Collection>,
> = QueryConfiguration<Source, Sources> & { [Key in keyof Definition]: Definition[Key] } & ValidateQueryConfiguration<NoInfer<Definition>>;

type Mode<Definition, Natural, Pipeline> = Definition extends { grammar: 'natural' }
  ? Natural
  : Definition extends { grammar?: infer Grammar }
    ? 'natural' extends Grammar
      ? Natural | Pipeline
      : Pipeline
    : Pipeline;
/** Infer the callable API from the validated definition, preserving source rows and literal source names. */
export type ConfiguredQuery<Definition> = Definition extends { collection: infer Source }
  ? Mode<Definition, BoundQuery<Definition>, PipelineQuery<Source, never, NamedPredicates<Definition>>>
  : Definition extends { sources: infer Sources }
    ? Mode<Definition, QueryRegistry<Sources>, PipelineRegistry<Sources>>
    : never;
