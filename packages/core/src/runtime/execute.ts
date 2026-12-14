import { QueryEvaluationError, QueryParameterError } from '../errors.js';

import { compare, isPrimitive, operandType } from '../operators.js';

import type { Clause, ParsedQuery } from './parse.js';

function parameterNames(query: ParsedQuery) {
  return new Set(
    query.clauses.flatMap((clause) => (clause.kind === 'comparison' && clause.operand?.kind === 'parameter' ? [clause.operand.name] : [])),
  );
}

function parametersFor(query: ParsedQuery, args: unknown[]): ReadonlyMap<string, unknown> {
  const names = parameterNames(query);

  if (names.size === 0) {
    if (args.length !== 0) {
      throw new QueryParameterError({ parameter: '', reason: 'This query does not accept a parameter argument.' });
    }

    return new Map();
  }

  const hasRequired = query.clauses.some(
    (clause) => clause.kind === 'comparison' && clause.operand?.kind === 'parameter' && !clause.operand.optional,
  );
  const input = !hasRequired && args[0] === undefined ? {} : args[0];

  if ((hasRequired && args.length !== 1) || args.length > 1 || typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new QueryParameterError({ parameter: '', reason: 'Expected exactly one parameter object.' });
  }

  const values = new Map<string, unknown>();

  for (const name of names) {
    const required = query.clauses.some(
      (clause) =>
        clause.kind === 'comparison' && clause.operand?.kind === 'parameter' && clause.operand.name === name && !clause.operand.optional,
    );

    if (!Object.hasOwn(input, name) && required) {
      throw new QueryParameterError({ parameter: name, reason: 'Required parameter is missing.' });
    }

    const value: unknown = Object.hasOwn(input, name) ? Reflect.get(input, name) : undefined;

    if (!(value === undefined && !required) && !isPrimitive(value)) {
      throw new QueryParameterError({ parameter: name, reason: 'Value operators require a present, finite primitive operand.' });
    }

    values.set(name, value);
  }

  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string' || !names.has(key)) {
      throw new QueryParameterError({ parameter: String(key), reason: 'Parameter is not referenced by this query.' });
    }
  }

  for (const clause of query.clauses) {
    if (clause.kind === 'comparison' && clause.operand?.kind === 'parameter') {
      const expected = operandType(clause.operator);
      const name = clause.operand.name;

      if (clause.operand.optional && values.get(name) === undefined) {
        continue;
      }

      if (expected && typeof values.get(name) !== expected) {
        throw new QueryParameterError({ parameter: name, reason: `Operator "${clause.operator}" requires a ${expected} operand.` });
      }
    }
  }

  return values;
}

function matches(item: object, clause: Clause, query: ParsedQuery, parameters: ReadonlyMap<string, unknown>): boolean {
  try {
    if (clause.kind === 'extra') {
      const predicate = query.source.extras.get(clause.name);

      if (!predicate) {
        throw new TypeError('Registered extra is unavailable.');
      }

      const result = predicate(item);

      return clause.negate ? !result : result;
    }

    const operand = clause.operand;
    const right = operand?.kind === 'parameter' ? parameters.get(operand.name) : operand?.value;

    if (operand?.kind === 'parameter' && operand.optional && right === undefined) {
      return true;
    }

    const left: unknown = Reflect.get(item, clause.field);

    return compare(left, clause.operator, right);
  } catch (cause) {
    throw new QueryEvaluationError(
      { subject: query.source.name, field: clause.kind === 'comparison' ? clause.field : clause.name },
      { cause },
    );
  }
}

/**
 * Validate parameters, read the current collection, and evaluate a parsed query.
 * @param query - Parsed operation, conditions, and registered source.
 * @param args - Parameter arguments supplied by the caller.
 */
export function executeQuery(query: ParsedQuery, args: unknown[]) {
  const parameters = parametersFor(query, args);
  const items = query.source.read();
  const predicate = (item: object) => query.clauses.every((clause) => matches(item, clause, query, parameters));

  switch (query.operation) {
    case 'all':
      return items.filter(predicate);
    case 'first':
      return items.find(predicate);
    case 'any':
      return items.some(predicate);
    case 'no':
      return !items.some(predicate);
  }
}
