import { QueryObserver } from '../devtools/observer.js';

import { QueryRegistrationError } from '../errors.js';

import type { QueryExecutionListener } from '../query/execution.js';

import { ParseCache } from '../query/cache.js';

import { readCollection, registerSources } from '../query/registry.js';

import { executePipeline } from './execute.js';

import { compileStages, type CompiledStage, type Predicates } from './compile.js';

import { parsePipeline, type Operation, type ParsedPipeline, type Stage } from './parse.js';

import { planKey } from './plan.js';

import { syntax } from './tokenize.js';

import { pipelineHeader, type PipelineSubject } from './header.js';

interface Prefix {
  readonly parent: Prefix | undefined;
  readonly parsed: ParsedPipeline;
  readonly expression: string;
}

interface Context {
  readonly cache: ParseCache<Prefix>;
  readonly observer: QueryObserver;
  readonly subject: string;
  readonly subjects: readonly PipelineSubject[];
  readonly selected: PipelineSubject | undefined;
  readonly extras: Predicates;
}

function validateCollection(collection: unknown) {
  if (!Array.isArray(collection) && typeof collection !== 'function') {
    throw new QueryRegistrationError({ subject: 'source', reason: 'Expected an array or collection getter.' });
  }
}

/** Compiled stages live as long as the cached prefix they came from, whose context fixes their predicates and subject. */
const compiledPrefixes = new WeakMap<Prefix, readonly CompiledStage[]>();

/** Collection-free immutable prefixes are the only values in this bounded cache. */
class PipelinePlan {
  constructor(
    readonly context: Context,
    readonly prefix?: Prefix,
  ) {}

  append(expression: unknown) {
    if (this.prefix?.parsed.terminal) {
      syntax(expression, 'A terminal pipeline accepts execution arguments only.');
    }

    if (typeof expression !== 'string') {
      syntax(expression, 'Expected a pipeline string.');
    }

    const key = JSON.stringify([this.prefix?.expression ?? '', expression]);
    let prefix = this.context.cache.get(key);

    if (!prefix) {
      let parsed = parsePipeline(expression, this.prefix?.parsed.fields, this.context.extras, this.prefix?.parsed.stages.at(-1));
      let parent = this.prefix;

      if (parsed.terminal) {
        let previous = this.prefix;

        while (previous) {
          if (previous.parsed.operation !== undefined) {
            syntax(expression, 'Choose a prefix result operation or a trailing terminal, not both.');
          }

          previous = previous.parent;
        }
      }

      if (parsed.continuation && this.prefix) {
        parsed = Object.freeze({
          ...parsed,
          operation: parsed.operation ?? this.prefix.parsed.operation,
          stages: Object.freeze([...this.prefix.parsed.stages.slice(0, -1), ...parsed.stages]),
        });
        parent = this.prefix.parent;
      }

      prefix = Object.freeze({ parent, parsed, expression: [this.prefix?.expression, expression].filter(Boolean).join(' ') });
      this.context.cache.set(key, prefix);
    }

    return new PipelinePlan(this.context, prefix);
  }

  stages(): readonly Stage[] {
    const parts: (readonly Stage[])[] = [];
    let prefix = this.prefix;

    while (prefix) {
      parts.unshift(prefix.parsed.stages);
      prefix = prefix.parent;
    }

    return parts.flat();
  }

  compiled(): readonly CompiledStage[] {
    if (!this.prefix) {
      return [];
    }

    let compiled = compiledPrefixes.get(this.prefix);

    if (!compiled) {
      compiled = compileStages(this.stages(), this.context.extras, this.context.subject);
      compiledPrefixes.set(this.prefix, compiled);
    }

    return compiled;
  }

  operation(): Operation {
    let prefix = this.prefix;

    while (prefix) {
      if (prefix.parsed.operation) {
        return prefix.parsed.operation;
      }

      prefix = prefix.parent;
    }

    return 'all';
  }
}

/** Flattens stages only when another compiler asks, because every prepared callable carries one of these. */
class PlanView {
  constructor(
    private readonly plan: PipelinePlan,
    readonly operation: Operation,
  ) {}

  get stages() {
    return this.plan.stages();
  }
}

/** Owns execution and adapts immutable state to the public callable and fluent surfaces. */
class PipelineBinding {
  constructor(
    readonly plan: PipelinePlan,
    readonly source?: unknown,
    readonly bound = false,
    readonly observer = plan.context.observer,
  ) {}

  append(expression: unknown) {
    const context = this.plan.context;
    const normalized = context.selected ? pipelineHeader(expression, context.subjects, context.selected).expression : expression;

    return new PipelineBinding(this.plan.append(normalized), this.source, this.bound, this.observer);
  }

  execute(args: unknown[], operation: Operation = this.plan.operation()) {
    const [collection, ...rest] = args;
    const parameters = this.bound ? args : rest;
    const source = this.bound ? this.source : collection;
    const expression = [this.plan.prefix?.expression, operation === this.plan.operation() ? undefined : operation]
      .filter(Boolean)
      .join(' ');

    return this.observer.execute(
      expression,
      parameters,
      () => {
        validateCollection(source);

        return executePipeline(
          this.plan.stages(),
          this.plan.compiled(),
          operation,
          parameters,
          () => readCollection(source, this.plan.context.subject),
          this.plan.context.subject,
        );
      },
      () => this.describe(),
    );
  }

  direct(expression: unknown, args: unknown[]) {
    const prefix = this.plan.prefix?.expression;
    let next: PipelineBinding | undefined;

    return this.observer.execute(
      prefix && typeof expression === 'string' ? `${prefix} ${expression}` : expression,
      args,
      () => {
        next = this.append(expression);

        return executePipeline(
          next.plan.stages(),
          next.plan.compiled(),
          next.plan.operation(),
          args,
          () => readCollection(this.source, this.plan.context.subject),
          this.plan.context.subject,
        );
      },
      () => next?.describe() ?? [],
    );
  }

  private describe() {
    return this.plan
      .stages()
      .slice(0, 64)
      .map((stage) => JSON.stringify(stage).slice(0, 2000));
  }

  adapt(direct = false): (...args: unknown[]) => unknown {
    if (this.plan.prefix?.parsed.terminal) {
      const execute = (...args: unknown[]) => {
        if (typeof args[0] === 'string') {
          syntax(args[0], 'A terminal pipeline accepts execution arguments only.');
        }

        return this.execute(args);
      };

      Object.defineProperty(execute, 'run', { value: execute });
      this.exposePlan(execute);

      return Object.freeze(execute);
    }

    const callable = (...args: unknown[]) => {
      if (direct) {
        const [expression, ...options] = args;

        return this.direct(expression, options);
      }

      if (typeof args[0] === 'string') {
        if (args.length !== 1) {
          syntax(args[0], 'Refinement and execution cannot be combined.');
        }

        return this.append(args[0]).adapt();
      }

      return this.execute(args);
    };

    Object.defineProperties(callable, {
      build: { value: (expression: unknown) => this.append(expression).adapt() },
      select: { value: (body: unknown) => this.appendClause('select', body) },
      where: { value: (body: unknown) => this.appendClause('where', body) },
      orderBy: { value: (body: unknown) => this.appendClause('order by', body) },
      groupBy: { value: (keys: unknown) => this.groupBy(keys) },
      run: { value: (...args: unknown[]) => this.execute(args) },
      on: {
        value: (source: unknown) => {
          validateCollection(source);

          return new PipelineBinding(
            this.plan,
            source,
            true,
            new QueryObserver('binding', this.plan.context.subject, this.plan.context.observer),
          ).adapt(true);
        },
      },
      first: { value: () => this.terminal('first') },
      any: { value: () => this.terminal('any') },
      none: { value: () => this.terminal('none') },
    });

    this.exposePlan(callable);

    return Object.freeze(callable);
  }

  private exposePlan(callable: object, operation: Operation = this.plan.operation()) {
    Object.defineProperty(callable, planKey, { value: new PlanView(this.plan, operation) });
  }

  private appendClause(keyword: string, body: unknown) {
    if (typeof body !== 'string') {
      syntax(body, 'Expected a stage expression.');
    }

    // A fluent method appends exactly one stage; complete strings belong in build/refinement calls.
    const text = `${keyword} ${body}`;
    const parsed = parsePipeline(text, this.plan.prefix?.parsed.fields, this.plan.context.extras);

    if (parsed.stages.length !== 1 || parsed.terminal) {
      syntax(text, 'A fluent method accepts one stage body.');
    }

    return new PipelineBinding(this.plan.append(text), this.source, this.bound, this.observer).adapt();
  }

  /** A grouped state is not executable, so it exposes only the select that resolves it. */
  private groupBy(keys: unknown) {
    if (typeof keys !== 'string') {
      syntax(keys, 'Expected a stage expression.');
    }

    return Object.freeze({
      select: (body: unknown) => {
        if (typeof body !== 'string') {
          syntax(body, 'Expected a stage expression.');
        }

        const text = `group by ${keys} select ${body}`;
        const parsed = parsePipeline(text, this.plan.prefix?.parsed.fields, this.plan.context.extras);

        if (parsed.stages.length !== 2 || parsed.terminal) {
          syntax(text, 'A fluent method accepts one stage body.');
        }

        return new PipelineBinding(this.plan.append(text), this.source, this.bound, this.observer).adapt();
      },
    });
  }

  private terminal(operation: Operation) {
    const execute = (...args: unknown[]) => this.execute(args, operation);
    Object.defineProperty(execute, 'run', { value: execute });
    this.exposePlan(execute, operation);

    return Object.freeze(execute);
  }
}

interface PipelineConfiguration {
  collection?: unknown;
  bound?: boolean;
  observer?: QueryObserver;
  subject?: string;
  subjects?: readonly PipelineSubject[];
  selected?: PipelineSubject;
  extras?: unknown;
  onExecution?: QueryExecutionListener | undefined;
}

/** The public factory supplies the inferred type; runtime configuration is validated independently. */
export function createPipeline(configuration: PipelineConfiguration = {}) {
  const source = configuration.collection;
  const bound = configuration.bound ?? false;
  const subject = configuration.subject ?? 'source';
  const observer =
    configuration.observer ?? new QueryObserver(bound ? 'query' : 'definition', subject, undefined, configuration.onExecution);
  const subjects = configuration.subjects ?? [];
  const selected = configuration.selected;

  if (bound) {
    validateCollection(source);
  }

  const registered = registerSources({ source: { collection: [], extras: configuration.extras } })[0];
  const context: Context = {
    cache: new ParseCache<Prefix>(),
    observer,
    subject,
    subjects,
    selected,
    extras: registered?.extras ?? new Map(),
  };

  return new PipelineBinding(new PipelinePlan(context), source, bound).adapt(bound);
}
