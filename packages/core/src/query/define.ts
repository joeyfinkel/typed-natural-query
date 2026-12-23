import { bindSource } from './bind.js';

import type { BoundQuery, CheckedBoundQuery } from '../types/bound.js';

import { QueryRegistrationError } from '../errors.js';

import { readCollection, registerSources, type RegisteredSource } from './registry.js';

import type { ParsedQuery } from '../runtime/parse.js';

import { ParseCache } from './cache.js';

import type { StandardSchemaV1 } from '@standard-schema/spec';

import { readExecutionListener, type QueryExecutionListener } from './execution.js';

import { QueryObserver } from '../devtools/observer.js';

import { createPreparedQuery } from '../builder/query.js';

import { executeQuery } from '../runtime/execute.js';

import { createPipeline } from '../pipeline/query.js';

import type { Pipeline, PipelineDefinition } from '../pipeline/types.js';

/** Owns a reusable vocabulary and its collection-independent parse cache. */
export class QueryDefinition<Shape extends object, Extras> {
  readonly #source: RegisteredSource;
  readonly #cache = new ParseCache<Omit<ParsedQuery, 'source'>>();
  readonly #observer: QueryObserver;

  /** @param extras - Named predicates to validate and register for this vocabulary. */
  constructor(extras: unknown) {
    const source = registerSources({ source: { collection: [], extras } })[0];

    if (!source) {
      throw new QueryRegistrationError({ subject: 'source', reason: 'Expected one query definition.' });
    }

    this.#source = source;
    this.#observer = new QueryObserver('definition', source.name);
  }

  /**
   * Prepare the result operation and conditions once, then refine or execute the returned function.
   * @param expression - Complete checked expression, such as first where open.
   * @returns An immutable callable accepting additional conditions or a collection and parameters.
   */
  build<const Input extends string>(expression: CheckedBoundQuery<{ collection: readonly Shape[]; extras: Extras }, Input>) {
    const source = this.#source;

    return createPreparedQuery<{ collection: readonly Shape[]; extras: Extras }, Input>(
      source,
      expression,
      (parsed, text, args) => {
        const [collection, ...parameters] = args;
        const observer = new QueryObserver('binding', source.name, this.#observer);

        return observer.execute(text, parameters, () => {
          this.validateCollection(collection);

          return executeQuery({ source: { ...source, read: () => readCollection(collection, source.name) }, ...parsed }, parameters);
        });
      },
      this.#cache,
    );
  }

  /**
   * Bind the vocabulary to a collection without rebuilding its predicates or parse cache.
   * @param collection - Items matching the definition's shape, or a getter read on every execution.
   * @returns A callable query whose results preserve the supplied collection's item subtype.
   */
  on<const Source extends readonly Shape[] | (() => readonly Shape[])>(collection: Source) {
    this.validateCollection(collection);

    const source = this.#source;

    const observer = new QueryObserver('binding', source.name, this.#observer);

    return bindSource({ ...source, read: () => readCollection(collection, source.name) }, this.#cache, observer) as BoundQuery<
      { collection: readonly Shape[]; extras: Extras },
      { collection: Source; extras: Extras }
    >;
  }

  private validateCollection(collection: unknown) {
    if (!Array.isArray(collection) && typeof collection !== 'function') {
      throw new QueryRegistrationError({ subject: 'source', reason: 'Expected an array or a collection getter.' });
    }
  }
}

/**
 * Define the item shape once, then configure predicates and select data with on.
 * @typeParam Shape - The concrete item shape used to check fields, operators, and parameters.
 * @returns A factory accepting optional extra predicates and returning a reusable query definition.
 */
function createDefinitionFactory<Shape extends object>() {
  /** Create a reusable ordered pipeline definition. */
  function define(options?: {
    extras?: undefined;
    /** Called after each execution with its timing and outcome, for metrics, tracing, or logs. */
    onExecution?: QueryExecutionListener | undefined;
    grammar?: never;
  }): Pipeline<Shape>;

  /** Define original-row predicates for where stages before projection. */
  function define<const Extras extends Record<string, unknown>>(options: {
    extras: { [Name in keyof Extras]: (item: Shape) => boolean };
    /** Called after each execution with its timing and outcome, for metrics, tracing, or logs. */
    onExecution?: QueryExecutionListener | undefined;
    grammar?: never;
  }): PipelineDefinition<Shape, Extras>;

  /**
   * Create a reusable vocabulary with its own parse cache.
   * @param options - Optional named predicates, each receiving an item of the definition's shape.
   * @returns A definition that can be bound to any collection matching the shape.
   */
  function define<const Extras extends Record<string, unknown>>(options: {
    grammar: 'natural';
    extras: { [Name in keyof Extras]: (item: Shape) => boolean };
  }): QueryDefinition<Shape, Extras>;

  /**
   * Create a vocabulary from options that may be absent.
   * @param options - Optional configuration; only predicates guaranteed to be present are available in queries.
   * @returns A definition with the vocabulary shared by every possible options value.
   */
  function define<const Options extends { grammar: 'natural'; extras?: Record<string, (item: Shape) => boolean> | undefined } | undefined>(
    options: Options,
  ): Options extends undefined ? Pipeline<Shape> : QueryDefinition<Shape, Options extends { extras: infer Extras } ? Extras : {}>;

  function define(options?: {
    extras?: Record<string, (item: Shape) => boolean> | undefined;
    onExecution?: QueryExecutionListener | undefined;
    grammar?: 'natural';
  }): unknown {
    if (options?.grammar === 'natural') {
      return new QueryDefinition<Shape, {}>(options.extras);
    }

    if (options !== undefined && Reflect.ownKeys(options).some((key) => key !== 'extras' && key !== 'onExecution')) {
      throw new QueryRegistrationError({
        subject: 'source',
        reason: 'Pipelines are the default; natural is the only legacy grammar option.',
      });
    }

    return createPipeline({ extras: options?.extras, onExecution: options && readExecutionListener(options) });
  }

  return define;
}

/**
 * Infer a reusable pipeline vocabulary from an item schema.
 * @param options - An item schema. Collections already contain output values; querying does not run schema validation.
 * @returns Immutable fluent and callable pipelines with inferred fields, parameters and projected results.
 */
export function defineQuery<const Input extends StandardSchemaV1<unknown, object>, const Extras extends Record<string, unknown>>(options: {
  /** Standard Schema whose output object supplies the original row vocabulary. */
  input: Input;
  /** Original-row predicates, available to where stages before projection. */
  extras: { [Name in keyof Extras]: (item: StandardSchemaV1.InferOutput<Input>) => boolean };
  /** Called after each execution with its timing and outcome, for metrics, tracing, or logs. */
  onExecution?: QueryExecutionListener | undefined;
  grammar?: never;
}): PipelineDefinition<StandardSchemaV1.InferOutput<Input>, Extras>;

export function defineQuery<const Input extends StandardSchemaV1<unknown, object>>(options: {
  /** Standard Schema whose output object supplies the original row vocabulary. */
  input: Input;
  /** Called after each execution with its timing and outcome, for metrics, tracing, or logs. */
  onExecution?: QueryExecutionListener | undefined;
  /** Pipelines are the default and require no grammar option. */
  grammar?: never;
}): Pipeline<StandardSchemaV1.InferOutput<Input>>;

export function defineQuery<const Input extends StandardSchemaV1<unknown, object>, const Extras extends Record<string, unknown>>(options: {
  input: Input;
  grammar: 'natural';
  extras: { [Name in keyof Extras]: (item: StandardSchemaV1.InferOutput<Input>) => boolean };
}): QueryDefinition<StandardSchemaV1.InferOutput<Input>, Extras>;

/**
 * Infer a field-only vocabulary from an item schema.
 * @param options - An item schema; collections must contain values of its output type.
 * @returns A reusable definition without extra predicates.
 */
export function defineQuery<const Input extends StandardSchemaV1<unknown, object>>(options: {
  input: Input;
  grammar: 'natural';
  extras?: undefined;
}): QueryDefinition<StandardSchemaV1.InferOutput<Input>, {}>;

/**
 * Infer the predicates guaranteed by a schema configuration with optional extras.
 * @param options - An item schema and optional named predicates over its output type.
 * @returns A definition whose vocabulary includes only guaranteed predicate names.
 */
export function defineQuery<
  const Input extends StandardSchemaV1<unknown, object>,
  const Options extends { grammar: 'natural'; extras?: Record<string, (item: StandardSchemaV1.InferOutput<Input>) => boolean> },
>(
  options: { input: Input } & Options,
): QueryDefinition<StandardSchemaV1.InferOutput<Input>, Options extends { extras: infer Extras } ? Extras : {}>;

/**
 * Configure a definition with an explicitly supplied item shape.
 * @typeParam Shape - The concrete shape used to check queries.
 * @returns A factory accepting optional named predicates. Prefer the schema-based single-call form for inferred types.
 */
export function defineQuery<Shape extends object>(): ReturnType<typeof createDefinitionFactory<Shape>>;

export function defineQuery(options?: unknown): unknown {
  if (options === undefined) {
    return createDefinitionFactory();
  }

  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new QueryRegistrationError({ subject: 'source', reason: 'Expected an item schema configuration.' });
  }

  const input: unknown = Reflect.get(options, 'input');
  const standard: unknown =
    (typeof input === 'object' && input !== null) || typeof input === 'function' ? Reflect.get(input, '~standard') : undefined;

  if (
    typeof standard !== 'object' ||
    standard === null ||
    Reflect.get(standard, 'version') !== 1 ||
    typeof Reflect.get(standard, 'vendor') !== 'string' ||
    typeof Reflect.get(standard, 'validate') !== 'function'
  ) {
    throw new QueryRegistrationError({ subject: 'source', reason: 'Expected a Standard Schema item schema.' });
  }

  if (Reflect.get(options, 'grammar') === 'natural') {
    return new QueryDefinition(Reflect.get(options, 'extras'));
  }

  if (Reflect.ownKeys(options).some((key) => key !== 'input' && key !== 'extras' && key !== 'onExecution')) {
    throw new QueryRegistrationError({
      subject: 'source',
      reason: 'Pipelines are the default; natural is the only legacy grammar option.',
    });
  }

  return createPipeline({ extras: Reflect.get(options, 'extras'), onExecution: readExecutionListener(options) });
}
