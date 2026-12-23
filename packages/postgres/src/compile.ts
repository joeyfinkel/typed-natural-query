import { resolveParameters, type Filter, type Operation, type Stage, type Value } from 'typed-natural-query/plan';

import { PostgresCompilationError, PostgresSourceError } from './errors.js';

import type { PostgresParameter, PostgresType } from './types.js';

interface Expression {
  text: string;
  type: PostgresType | null;
}

type Scalar = string | number | boolean;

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

function isScalar(value: unknown): value is Scalar {
  return typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
}

function scalarType(value: Scalar): PostgresType {
  return typeof value === 'string' ? 'text' : typeof value === 'number' ? 'number' : 'boolean';
}

/** Safe integers bind as bigint because a double precision operand stops Postgres from using an integer column's index. */
function castFor(type: PostgresType, values: readonly Scalar[]) {
  if (type !== 'number') {
    return type;
  }

  return values.every(Number.isSafeInteger) ? 'bigint' : 'double precision';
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
  const params: PostgresParameter[] = [];
  let text = `SELECT ${[...fields.keys()].map(identifier).join(', ')} FROM ${relation}`;
  let ordered = false;
  let order = '';

  function field(name: string): Expression {
    const type = fields.get(name);

    if (type === undefined) {
      rejectSource('The pipeline reads this field, but it is not declared.', name);
    }

    // Postgres types a projected NULL as text, so repeat the untyped literal instead of reading the column.
    return { text: type === null ? 'NULL' : identifier(name), type };
  }

  function sortKey(name: string) {
    field(name);

    return identifier(name);
  }

  function scalar(value: unknown, expected?: PostgresType | null): Scalar | null {
    if (value === undefined) {
      fail('Postgres has no undefined value; use null or omit an optional filter.');
    }

    if (value === null) {
      return null;
    }

    if (!isScalar(value)) {
      fail('Only finite numbers, strings, booleans, and null can be bound.');
    }

    const type = scalarType(value);

    if (expected !== undefined && expected !== null && expected !== type) {
      fail(`Expected a ${expected} operand, received ${type}.`);
    }

    if (expected === null) {
      fail('A null-only expression cannot be compared to a non-null operand.');
    }

    return value;
  }

  function bind(input: unknown, expected?: PostgresType | null): Expression {
    const value = scalar(input, expected);

    if (value === null) {
      return { text: 'NULL', type: null };
    }

    const type = scalarType(value);

    params.push(value);

    // Only filters pass an expected type. In a projection, COALESCE could round a bigint to a real column's precision.
    const cast = expected === undefined && type === 'number' ? 'double precision' : castFor(type, [value]);

    return { text: `$${params.length}::${cast}`, type };
  }

  /** Bind the whole list as one array, because Postgres limits how many parameters a statement can have. */
  function membership(left: Expression, list: readonly unknown[]) {
    const items = list.map((item) => scalar(item, left.type));
    const present = items.filter((item) => item !== null);
    const alternatives: string[] = [];

    if (present.length > 0 && left.type !== null) {
      params.push(Object.freeze(present));
      alternatives.push(`${left.text} = ANY($${params.length}::${castFor(left.type, present)}[])`);
    }

    if (present.length < items.length) {
      alternatives.push(`${left.text} IS NULL`);
    }

    return alternatives.length === 0 ? 'FALSE' : `(${alternatives.join(' OR ')})`;
  }

  function expression(value: Value): Expression {
    if (value.kind === 'field') {
      return field(value.name);
    }

    if (value.kind === 'aggregate') {
      fail('Grouping and aggregates are not supported by this compiler yet.');
    }

    if (value.kind === 'coalesce') {
      const arguments_ = value.values.map(expression).filter((argument) => argument.type !== null);
      const types = new Set(arguments_.map((argument) => argument.type));

      if (types.size > 1) {
        fail('coalesce arguments must have the same Postgres scalar domain.');
      }

      if (arguments_.length === 0) {
        return { text: 'NULL', type: null };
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

      return membership(left, right);
    }

    if (condition.operator === '>' && left.type !== 'number') {
      fail('Numeric comparisons require a number column.');
    }

    const operand = bind(right, left.type);

    // IS NOT DISTINCT FROM would cover both cases, but it cannot use an index on a nullable column.
    if (condition.operator === '=' && operand.type === null) {
      return `${left.text} IS NULL`;
    }

    return `${left.text} ${condition.operator} ${operand.text}`;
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
      // Sort by name: Postgres rejects a constant such as the NULL that field() returns for a null-only column.
      order = ` ORDER BY ${stage.keys.map((key) => `${sortKey(key.field)} ${key.direction.toUpperCase()} NULLS ${key.nulls.toUpperCase()}`).join(', ')}`;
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
