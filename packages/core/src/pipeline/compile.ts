import { QueryEvaluationError } from '../errors.js';

import type { Condition, Filter, Stage } from './parse.js';

type Matcher = (row: object) => boolean;
/** Fixes one execution's parameters so matching a row repeats no plan or parameter lookups. */
type BindFilter = (values: ReadonlyMap<string, unknown>) => Matcher;
export type Predicates = ReadonlyMap<string, (row: object) => boolean>;
export type CompiledStage = Exclude<Stage, Filter> | CompiledFilter;
interface CompiledFilter {
  readonly kind: 'filter';
  readonly bind: BindFilter;
  /** Names a single-condition stage when the collection itself fails while being filtered. */
  readonly context: { readonly field?: string };
}

function matchEvery() {
  return true;
}

/** Set membership matches strict equality except for NaN, which strict equality never matches. */
function createMembership(list: unknown) {
  return new Set<unknown>(Array.isArray(list) ? list.filter((value) => !Number.isNaN(value)) : []);
}

function compilePredicate(condition: Extract<Condition, { kind: 'predicate' }>, extras: Predicates, subject: string): BindFilter {
  const { name, negate } = condition;
  const predicate = extras.get(name);

  function match(row: object) {
    try {
      if (!predicate) {
        throw new TypeError('Registered predicate is unavailable.');
      }

      return negate ? !predicate(row) : predicate(row);
    } catch (cause) {
      throw new QueryEvaluationError({ subject, field: name }, { cause });
    }
  }

  return () => match;
}

function compileComparison(condition: Extract<Condition, { kind: 'where' }>, subject: string): BindFilter {
  const { field, operator, value } = condition;

  function read(row: object): unknown {
    try {
      return Reflect.get(row, field);
    } catch (cause) {
      throw new QueryEvaluationError({ subject, field }, { cause });
    }
  }

  return (values) => {
    const right = value.kind === 'parameter' ? values.get(value.name) : value.value;

    if (value.kind === 'parameter' && value.optional && right === undefined) {
      return matchEvery;
    }

    if (operator === 'in') {
      const membership = createMembership(right);

      return (row) => membership.has(read(row));
    }

    if (operator === '=') {
      return (row) => read(row) === right;
    }

    return (row) => {
      const left = read(row);

      if (typeof left !== 'number' || !Number.isFinite(left) || typeof right !== 'number') {
        throw new QueryEvaluationError({ subject, field }, { cause: new TypeError('Numeric comparisons require finite numbers.') });
      }

      return left > right;
    };
  };
}

/** Conditions keep their written order and short-circuit per row, because predicates and getters can observe both. */
function compileFilter(filter: Filter, extras: Predicates, subject: string): BindFilter {
  if (filter.kind === 'predicate') {
    return compilePredicate(filter, extras, subject);
  }

  if (filter.kind === 'where') {
    return compileComparison(filter, subject);
  }

  if (filter.kind === 'parentheses') {
    return compileFilter(filter.condition, extras, subject);
  }

  const conditions = filter.conditions.map((condition) => compileFilter(condition, extras, subject));
  const decisive = filter.kind === 'disjunction';

  return (values) => {
    const matchers = conditions.map((bind) => bind(values));

    return (row) => {
      for (const matches of matchers) {
        if (matches(row) === decisive) {
          return decisive;
        }
      }

      return !decisive;
    };
  };
}

function filterContext(filter: Filter) {
  if (filter.kind === 'where') {
    return { field: filter.field };
  }

  return filter.kind === 'predicate' ? { field: filter.name } : {};
}

/** Prepare a plan's filters once; the result holds no collection or execution values, so executions can share it. */
export function compileStages(stages: readonly Stage[], extras: Predicates, subject: string): readonly CompiledStage[] {
  return stages.map((stage) =>
    stage.kind === 'select' || stage.kind === 'order' || stage.kind === 'group'
      ? stage
      : { kind: 'filter', bind: compileFilter(stage, extras, subject), context: filterContext(stage) },
  );
}
