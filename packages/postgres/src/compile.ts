import { resolveParameters, type Filter, type Operation, type Stage, type Value } from 'typed-natural-query/plan';

import { PostgresCompilationError, PostgresSourceError } from './errors.js';

import type { PostgresType } from './types.js';

interface Expression {
  text: string;
  type: PostgresType | null;
}

const casts = { text: 'text', number: 'double precision', boolean: 'boolean' } as const;

function fail(reason: string): never {
  throw new PostgresCompilationError({ reason });
}

function rejectSource(reason: string, column?: string): never {
  throw new PostgresSourceError(column === undefined ? { reason } : { reason, column });
}

function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !value.includes('\0');
}

function identifier(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Compile the existing parsed plan without reading a collection or evaluating any predicate. */
export function compilePostgres(stages: readonly Stage[], operation: Operation, source: unknown, args: unknown[]) {
  if (
    !record(source) ||
    !record(source.columns) ||
    Reflect.ownKeys(source).some((key) => !['table', 'schema', 'columns'].includes(String(key)))
  ) {
    rejectSource('Provide table, optional schema, and explicit scalar columns.');
  }

  const { schema, table } = source;

  if (!isIdentifier(table) || (schema !== undefined && !isIdentifier(schema))) {
    rejectSource('Table and schema names must be nonempty strings without NUL.');
  }

  const relation = schema === undefined ? identifier(table) : `${identifier(schema)}.${identifier(table)}`;
  let fields = new Map<string, PostgresType | null>();

  for (const [name, type] of Object.entries(source.columns)) {
    if (!isIdentifier(name)) {
      rejectSource('Column names must be nonempty strings without NUL.', name);
    }

    if (type !== 'text' && type !== 'number' && type !== 'boolean') {
      rejectSource('Declare text, number, or boolean.', name);
    }

    fields.set(name, type);
  }

  if (fields.size === 0) {
    rejectSource('Declare at least one column.');
  }

  const values = resolveParameters(stages, args);
  const params: (string | number | boolean | null)[] = [];
  let text = `SELECT ${[...fields.keys()].map(identifier).join(', ')} FROM ${relation}`;
  let ordered = false;
  let order = '';

  function field(name: string): Expression {
    const type = fields.get(name);

    if (type === undefined) {
      rejectSource('The pipeline reads this field, but it is not declared.', name);
    }

    return { text: identifier(name), type };
  }

  function bind(value: unknown, expected?: PostgresType | null): Expression {
    if (value === undefined) {
      fail('Postgres has no undefined value; use null or omit an optional filter.');
    }

    if (value === null) {
      return { text: 'NULL', type: null };
    }

    const type =
      typeof value === 'string' ? 'text' : typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : undefined;

    if (!type || (typeof value === 'number' && !Number.isFinite(value))) {
      fail('Only finite numbers, strings, booleans, and null can be bound.');
    }

    if (expected !== undefined && expected !== null && expected !== type) {
      fail(`Expected a ${expected} operand, received ${type}.`);
    }

    if (expected === null) {
      fail('A null-only expression cannot be compared to a non-null operand.');
    }

    // Narrow again at the boundary so unsupported objects can never enter driver parameters.
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
      fail('Unsupported parameter value.');
    }

    params.push(value);

    return { text: `$${params.length}::${casts[type]}`, type };
  }

  function expression(value: Value): Expression {
    if (value.kind === 'field') {
      return field(value.name);
    }

    if (value.kind === 'aggregate') {
      fail('Grouping and aggregates are not supported by this compiler yet.');
    }

    if (value.kind === 'coalesce') {
      const arguments_ = value.values.map(expression);
      const types = new Set(arguments_.map((argument) => argument.type).filter((type) => type !== null));

      if (types.size > 1) {
        fail('coalesce arguments must have the same Postgres scalar domain.');
      }

      return { text: `COALESCE(${arguments_.map((argument) => argument.text).join(', ')})`, type: [...types][0] ?? null };
    }

    return bind(value.kind === 'literal' ? value.value : values.select.get(value.name));
  }

  function filter(condition: Filter): string {
    if (condition.kind === 'predicate') {
      fail(`JavaScript predicate "${condition.name}" cannot execute in Postgres.`);
    }

    if (condition.kind === 'parentheses') {
      return `(${filter(condition.condition)})`;
    }

    if (condition.kind === 'conjunction' || condition.kind === 'disjunction') {
      return `(${condition.conditions.map(filter).join(condition.kind === 'conjunction' ? ' AND ' : ' OR ')})`;
    }

    const left = field(condition.field);
    const right = condition.value.kind === 'literal' ? condition.value.value : values.where.get(condition.value.name);

    if (condition.value.kind === 'parameter' && condition.value.optional && right === undefined) {
      return 'TRUE';
    }

    if (condition.operator === 'in') {
      if (!Array.isArray(right)) {
        fail('Membership requires a list parameter.');
      }

      return right.length === 0
        ? 'FALSE'
        : `(${right.map((item: unknown) => `${left.text} IS NOT DISTINCT FROM ${bind(item, left.type).text}`).join(' OR ')})`;
    }

    if (condition.operator === '>' && left.type !== 'number') {
      fail('Numeric comparisons require a number column.');
    }

    const operand = bind(right, left.type);

    return `${left.text} ${condition.operator === '=' ? 'IS NOT DISTINCT FROM' : '>'} ${operand.text}`;
  }

  for (const stage of stages) {
    if (ordered) {
      fail('order by must be the final stage; SQL does not preserve inner query order.');
    }

    if (stage.kind === 'group') {
      fail('Grouping and aggregates are not supported by this compiler yet.');
    }

    if (stage.kind === 'select') {
      if (!stage.fields.every((selected) => isIdentifier(selected.name))) {
        fail('Output names must be nonempty strings without NUL.');
      }

      const selections = stage.fields.map((selected) => ({ name: selected.name, value: expression(selected.value) }));
      text = `SELECT ${selections.map((selected) => `${selected.value.text} AS ${identifier(selected.name)}`).join(', ')} FROM (${text}) AS q`;
      fields = new Map(selections.map((selected) => [selected.name, selected.value.type]));
    } else if (stage.kind === 'order') {
      order = ` ORDER BY ${stage.keys.map((key) => `${field(key.field).text} ${key.direction.toUpperCase()} NULLS ${key.nulls.toUpperCase()}`).join(', ')}`;
      ordered = true;
    } else {
      text = `SELECT * FROM (${text}) AS q WHERE ${filter(stage)}`;
    }
  }

  // A numeric SQL column (including int8/numeric) must reach a default driver as a JS number.
  const output = [...fields].map(([name, type]) =>
    type === 'number' ? `${identifier(name)}::double precision AS ${identifier(name)}` : identifier(name),
  );
  text = `SELECT ${output.join(', ')} FROM (${text}) AS q${order}`;

  if (operation === 'first') {
    text += ' LIMIT 1';
  } else if (operation === 'any' || operation === 'none') {
    text = `SELECT ${operation === 'none' ? 'NOT ' : ''}EXISTS (${text}) AS "value"`;
  }

  return Object.freeze({
    text,
    params: Object.freeze(params),
    operation,
    mapRows(rows: readonly Record<string, unknown>[]) {
      return operation === 'first' ? rows[0] : operation === 'any' || operation === 'none' ? rows[0]?.value : rows;
    },
  });
}
