import { QueryEvaluationError, QueryParameterError } from '../errors.js';

import type { Condition, Operation, Stage, Value } from './parse.js';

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

  for (const stage of stages.flatMap<Exclude<Stage, { kind: 'conjunction' }>>((stage) =>
    stage.kind === 'conjunction' ? stage.conditions : [stage],
  )) {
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

function projectionParameters(value: Value): string[] {
  return value.kind === 'parameter' ? [value.name] : value.kind === 'coalesce' ? value.values.flatMap(projectionParameters) : [];
}

function evaluate(value: Value, row: object, parameters: ReadonlyMap<string, unknown>): unknown {
  if (value.kind === 'coalesce') {
    let result: unknown;

    for (const argument of value.values) {
      result = evaluate(argument, row, parameters);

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

  for (const stage of stages) {
    try {
      if (stage.kind !== 'select') {
        const conditions = stage.kind === 'conjunction' ? stage.conditions : [stage];
        rows = rows.filter((row) => conditions.every((condition) => matches(condition, row, values.where, extras, subject)));
      } else {
        rows = rows.map((row) => {
          const output: Record<string, unknown> = {};

          for (const field of stage.fields) {
            const value = evaluate(field.value, row, values.select);
            Object.defineProperty(output, field.name, { value, enumerable: true, writable: true, configurable: true });
          }

          return output;
        });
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
