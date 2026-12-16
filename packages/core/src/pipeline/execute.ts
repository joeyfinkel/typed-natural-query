import { QueryEvaluationError, QueryParameterError } from '../errors.js';

import type { Condition, Filter, Operation, SortKey, Stage, Value } from './parse.js';

type Namespace = 'select' | 'where';
interface Requirement {
  required: boolean;
  numeric: boolean;
  list: boolean;
  scalar: boolean;
}

function invalid(parameter: string, reason: string): never {
  throw new QueryParameterError({ parameter, reason });
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requirements(stages: readonly Stage[]) {
  const result = { select: new Map<string, Requirement>(), where: new Map<string, Requirement>() };
  let origins = new Map<string, string>();

  const add = (section: Namespace, name: string, required: boolean, numeric = false, list = false) => {
    const previous = result[section].get(name);
    result[section].set(name, {
      required: required || previous?.required === true,
      numeric: numeric || previous?.numeric === true,
      list: list || previous?.list === true,
      scalar: !list || previous?.scalar === true,
    });
  };

  for (const stage of stages.flatMap((stage) => flattenFilter(stage))) {
    if (stage.kind === 'select') {
      const next = new Map<string, string>();

      for (const field of stage.fields) {
        const origin =
          field.value.kind === 'parameter' ? field.value.name : field.value.kind === 'field' ? origins.get(field.value.name) : undefined;

        for (const name of projectionParameters(field.value)) {
          add('select', name, true);
        }

        if (origin !== undefined) {
          next.set(field.name, origin);
        }
      }

      origins = next;
    } else if (stage.kind === 'where') {
      if (stage.value.kind === 'parameter') {
        add('where', stage.value.name, !stage.value.optional, stage.operator === '>', stage.operator === 'in');
      }

      const origin = origins.get(stage.field);

      if (stage.operator === '>' && origin !== undefined) {
        add('select', origin, true, true);
      }
    }
  }

  return result;
}

/** Groups use SameValueZero per key through nested maps: '1' and 1 differ, null and undefined differ, NaN matches NaN, and -0 matches 0. */
interface Group {
  readonly row: Record<string, unknown>;
  readonly members: object[];
}

interface Grouped {
  readonly members: ReadonlyMap<object, readonly object[]>;
  readonly subject: string;
}

interface GroupLevel {
  readonly children: Map<unknown, GroupLevel>;
  group?: Group;
}

function groupRows(rows: readonly object[], keys: readonly string[], subject: string) {
  const root: GroupLevel = { children: new Map() };
  const groups: Group[] = [];

  for (const row of rows) {
    const values = keys.map((key) => {
      let value: unknown;

      try {
        value = Reflect.get(row, key);
      } catch (cause) {
        throw new QueryEvaluationError({ subject, field: key }, { cause });
      }

      if (value !== null && value !== undefined && typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
        throw new QueryEvaluationError(
          { subject, field: key },
          { cause: new TypeError('Grouping keys must be strings, numbers, booleans, null, or undefined.') },
        );
      }

      return value;
    });
    let level = root;

    for (const value of values) {
      let next = level.children.get(value);

      if (!next) {
        next = { children: new Map() };
        level.children.set(value, next);
      }

      level = next;
    }

    let group = level.group;

    if (!group) {
      const output: Record<string, unknown> = {};

      keys.forEach((key, position) => {
        Object.defineProperty(output, key, { value: values[position], enumerable: true, writable: true, configurable: true });
      });
      group = { row: output, members: [] };
      level.group = group;
      groups.push(group);
    }

    group.members.push(row);
  }

  return groups;
}

function projectionParameters(value: Value): string[] {
  return value.kind === 'parameter' ? [value.name] : value.kind === 'coalesce' ? value.values.flatMap(projectionParameters) : [];
}

/**
 * sum and avg add non-nullish numbers with JavaScript arithmetic; min and max return what order by asc or desc would put first.
 * Nullish member values are skipped, and a group without remaining values yields null.
 */
function aggregate(value: Extract<Value, { kind: 'aggregate' }>, members: readonly object[], subject: string) {
  const { field, name } = value;

  if (field === undefined) {
    return members.length;
  }

  function fail(reason: string): never {
    throw new QueryEvaluationError({ subject, field }, { cause: new TypeError(reason) });
  }

  const values: SortValue[] = [];

  for (const member of members) {
    let item: unknown;

    try {
      item = Reflect.get(member, field);
    } catch (cause) {
      throw new QueryEvaluationError({ subject, field }, { cause });
    }

    if (item === null || item === undefined) {
      continue;
    }

    if (name === 'sum' || name === 'avg') {
      if (typeof item !== 'number') {
        fail(`${name}() requires numbers.`);
      }
    } else if (typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean') {
      fail(`${name}() requires strings, numbers, or booleans.`);
    } else if (values.length > 0 && typeof values[0] !== typeof item) {
      fail(`${name}() requires values of one primitive type.`);
    }

    values.push(item);
  }

  if (values.length === 0) {
    return null;
  }

  if (name === 'sum' || name === 'avg') {
    let total = 0;

    for (const item of values) {
      total += Number(item);
    }

    return name === 'sum' ? total : total / values.length;
  }

  const key: SortKey = { field, direction: name === 'min' ? 'asc' : 'desc', nulls: 'last', position: value.position };

  return values.reduce((best, item) => (compareKey(item, best, key) < 0 ? item : best));
}

function evaluate(value: Value, row: object, parameters: ReadonlyMap<string, unknown>, grouped?: Grouped): unknown {
  if (value.kind === 'aggregate') {
    return aggregate(value, grouped?.members.get(row) ?? [], grouped?.subject ?? '');
  }

  if (value.kind === 'coalesce') {
    let result: unknown;

    for (const argument of value.values) {
      result = evaluate(argument, row, parameters, grouped);

      if (result !== null && result !== undefined) {
        return result;
      }
    }

    return result;
  }

  return value.kind === 'parameter' ? parameters.get(value.name) : value.kind === 'literal' ? value.value : Reflect.get(row, value.name);
}

/** Validate and snapshot only referenced own values, once per execution. */
function parameters(stages: readonly Stage[], args: unknown[]) {
  const needed = requirements(stages);
  const count = needed.select.size + needed.where.size;

  if (count === 0 && args.length !== 0) {
    invalid('', 'This pipeline does not accept execution options.');
  }

  if (args.length > 1 || (args.length === 1 && args[0] !== undefined && !record(args[0]))) {
    invalid('', 'Expected one namespaced options object.');
  }

  const options = args[0] ?? {};

  if (!record(options)) {
    invalid('', 'Expected a namespaced options object.');
  }

  for (const key of Reflect.ownKeys(options)) {
    if ((key !== 'select' && key !== 'where') || needed[key].size === 0) {
      invalid(String(key), 'Namespace is not referenced by this pipeline.');
    }
  }

  const result = { select: new Map<string, unknown>(), where: new Map<string, unknown>() };

  for (const section of ['select', 'where'] as const) {
    const given = Object.hasOwn(options, section) ? options[section] : undefined;
    const sectionRequired = [...needed[section].values()].some((requirement) => requirement.required);

    if (given === undefined && sectionRequired) {
      invalid(section, 'Required parameter namespace is missing.');
    }

    if (given !== undefined && !record(given)) {
      invalid(section, 'Expected a parameter object.');
    }

    const values = given ?? {};

    for (const key of Reflect.ownKeys(values)) {
      if (typeof key !== 'string' || !needed[section].has(key)) {
        invalid(`${section}.${String(key)}`, 'Parameter is not referenced by this pipeline.');
      }
    }

    for (const [name, requirement] of needed[section]) {
      if (!Object.hasOwn(values, name) && requirement.required) {
        invalid(`${section}.${name}`, 'Required parameter is missing.');
      }

      let value = Object.hasOwn(values, name) ? Reflect.get(values, name) : undefined;

      if (requirement.list) {
        if (!(value === undefined && !requirement.required)) {
          if (requirement.scalar) {
            invalid(`${section}.${name}`, 'A parameter cannot be both a scalar and a membership list.');
          }

          if (!Array.isArray(value)) {
            invalid(`${section}.${name}`, 'Expected a dense array of scalar values.');
          }

          const snapshot: unknown[] = [];

          for (let index = 0; index < value.length; index++) {
            if (!Object.hasOwn(value, index)) {
              invalid(`${section}.${name}`, 'Membership lists must be dense.');
            }

            const item: unknown = value[index];

            if (item !== null && item !== undefined && !['string', 'number', 'boolean'].includes(typeof item)) {
              invalid(`${section}.${name}`, 'Membership lists must contain scalar values.');
            }

            snapshot.push(item);
          }

          value = Object.freeze(snapshot);
        }
      }

      if (!requirement.list && value !== null && value !== undefined && !['string', 'number', 'boolean'].includes(typeof value)) {
        invalid(`${section}.${name}`, 'Expected a scalar value.');
      }

      if (
        !(value === undefined && !requirement.required) &&
        requirement.numeric &&
        (typeof value !== 'number' || !Number.isFinite(value))
      ) {
        invalid(`${section}.${name}`, 'Numeric comparisons require finite numbers.');
      }

      result[section].set(name, value);
    }
  }

  return result;
}

function flattenFilter(stage: Stage): readonly Stage[] {
  if (stage.kind === 'conjunction' || stage.kind === 'disjunction') {
    return stage.conditions.flatMap((condition) => flattenFilter(condition));
  }

  if (stage.kind === 'parentheses') {
    return flattenFilter(stage.condition);
  }

  return [stage];
}

function matchesFilter(
  filter: Filter,
  row: object,
  values: ReadonlyMap<string, unknown>,
  extras: ReadonlyMap<string, (row: object) => boolean>,
  subject: string,
): boolean {
  if (filter.kind === 'conjunction') {
    return filter.conditions.every((condition) => matchesFilter(condition, row, values, extras, subject));
  }

  if (filter.kind === 'disjunction') {
    return filter.conditions.some((condition) => matchesFilter(condition, row, values, extras, subject));
  }

  if (filter.kind === 'parentheses') {
    return matchesFilter(filter.condition, row, values, extras, subject);
  }

  return matches(filter, row, values, extras, subject);
}

function matches(
  condition: Condition,
  row: object,
  values: ReadonlyMap<string, unknown>,
  extras: ReadonlyMap<string, (row: object) => boolean>,
  subject: string,
) {
  try {
    if (condition.kind === 'predicate') {
      const predicate = extras.get(condition.name);

      if (!predicate) {
        throw new TypeError('Registered predicate is unavailable.');
      }

      return condition.negate ? !predicate(row) : predicate(row);
    }

    const right = condition.value.kind === 'parameter' ? values.get(condition.value.name) : condition.value.value;

    if (condition.value.kind === 'parameter' && condition.value.optional && right === undefined) {
      return true;
    }

    const left: unknown = Reflect.get(row, condition.field);

    if (condition.operator === 'in') {
      return Array.isArray(right) && right.some((value: unknown) => value === left);
    }

    if (condition.operator === '=') {
      return left === right;
    }

    if (typeof left !== 'number' || !Number.isFinite(left) || typeof right !== 'number') {
      throw new TypeError('Numeric comparisons require finite numbers.');
    }

    return left > right;
  } catch (cause) {
    throw new QueryEvaluationError({ subject, field: condition.kind === 'predicate' ? condition.name : condition.field }, { cause });
  }
}

type SortValue = string | number | boolean | null | undefined;

/** Nullish placement and NaN-after-numbers do not flip with direction; everything else compares by code unit, value, or false before true. */
function compareKey(left: SortValue, right: SortValue, key: SortKey) {
  const leftMissing = left === null || left === undefined;
  const rightMissing = right === null || right === undefined;

  if (leftMissing || rightMissing) {
    if (leftMissing && rightMissing) {
      return 0;
    }

    return (leftMissing ? 1 : -1) * (key.nulls === 'first' ? -1 : 1);
  }

  const leftNaN = Number.isNaN(left);
  const rightNaN = Number.isNaN(right);

  if (leftNaN || rightNaN) {
    if (leftNaN && rightNaN) {
      return 0;
    }

    return leftNaN ? 1 : -1;
  }

  let order: number;

  if (typeof left === 'string' && typeof right === 'string') {
    order = left < right ? -1 : left > right ? 1 : 0;
  } else {
    const leftNumber = Number(left);
    const rightNumber = Number(right);
    order = leftNumber < rightNumber ? -1 : leftNumber > rightNumber ? 1 : 0;
  }

  return key.direction === 'desc' ? -order : order;
}

/** Read every key once in row order, reject mixed or non-primitive domains, then sort a copy stably. */
function sortRows(rows: readonly object[], keys: readonly SortKey[], subject: string) {
  const domains: (string | undefined)[] = keys.map(() => undefined);
  const entries = rows.map((row, index) => ({
    row,
    index,
    values: keys.map((key, position): SortValue => {
      let value: unknown;

      try {
        value = Reflect.get(row, key.field);
      } catch (cause) {
        throw new QueryEvaluationError({ subject, field: key.field }, { cause });
      }

      if (value === null || value === undefined) {
        return value;
      }

      if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
        throw new QueryEvaluationError(
          { subject, field: key.field },
          { cause: new TypeError('Sort keys must be strings, numbers, or booleans.') },
        );
      }

      if (domains[position] !== undefined && domains[position] !== typeof value) {
        throw new QueryEvaluationError({ subject, field: key.field }, { cause: new TypeError('Sort keys must share one primitive type.') });
      }

      domains[position] = typeof value;

      return value;
    }),
  }));

  entries.sort((left, right) => {
    for (const [position, key] of keys.entries()) {
      const order = compareKey(left.values[position], right.values[position], key);

      if (order !== 0) {
        return order;
      }
    }

    return left.index - right.index;
  });

  return entries.map((entry) => entry.row);
}

/** Eager stage order is observable: each stage finishes before the next starts, including before terminals. */
export function executePipeline(
  stages: readonly Stage[],
  operation: Operation,
  args: unknown[],
  read: () => readonly object[],
  subject: string,
  extras: ReadonlyMap<string, (row: object) => boolean> = new Map(),
) {
  const values = parameters(stages, args);
  let rows: readonly object[] = read();
  let grouped: Grouped | undefined;

  for (const stage of stages) {
    try {
      if (stage.kind === 'group') {
        const groups = groupRows(rows, stage.keys, subject);
        rows = groups.map((group) => group.row);
        grouped = { members: new Map(groups.map((group) => [group.row, group.members])), subject };
        continue;
      }

      if (stage.kind === 'order') {
        rows = sortRows(rows, stage.keys, subject);
      } else if (stage.kind !== 'select') {
        rows = rows.filter((row) => matchesFilter(stage, row, values.where, extras, subject));
      } else {
        rows = rows.map((row) => {
          const output: Record<string, unknown> = {};

          for (const field of stage.fields) {
            const value = evaluate(field.value, row, values.select, grouped);
            Object.defineProperty(output, field.name, { value, enumerable: true, writable: true, configurable: true });
          }

          return output;
        });
        grouped = undefined;
      }
    } catch (cause) {
      if (cause instanceof QueryEvaluationError) {
        throw cause;
      }

      throw new QueryEvaluationError(
        { subject, ...(stage.kind === 'where' ? { field: stage.field } : stage.kind === 'predicate' ? { field: stage.name } : {}) },
        { cause },
      );
    }
  }

  switch (operation) {
    case 'first':
      return rows[0];
    case 'any':
      return rows.length > 0;
    case 'none':
      return rows.length === 0;
    case 'all':
      return [...rows];
  }
}
