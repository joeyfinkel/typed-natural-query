import { QuerySyntaxError } from '../errors.js';

import { operators, operandType, type PrimitiveValue, type RuntimeOperator } from './operators.js';

import type { RegisteredSource } from '../query/registry.js';

import { tokenize, type Token } from './tokenize.js';

export type OperandValue = { kind: 'literal'; value: PrimitiveValue } | { kind: 'parameter'; name: string; optional: boolean };
export type Clause =
  | { kind: 'extra'; name: string; negate: boolean }
  | { kind: 'comparison'; field: string; operator: RuntimeOperator; operand?: OperandValue };

export interface ParsedQuery {
  source: RegisteredSource;
  operation: 'all' | 'first' | 'any' | 'no';
  clauses: Clause[];
}

const reservedValues = new Set([
  'where',
  'and',
  'not',
  'is',
  'contains',
  'starts',
  'ends',
  'with',
  'does',
  'contain',
  'greater',
  'less',
  'than',
  'at',
  'least',
  'most',
  'empty',
  'null',
  'undefined',
  'first',
  'any',
  'no',
]);

function readOperand(token: Token | undefined, expression: string): OperandValue {
  if (!token) {
    throw new QuerySyntaxError({ expression, reason: 'Expected a comparison value or $parameter.' });
  }

  if (token.quoted) {
    return { kind: 'literal', value: token.text };
  }

  if (token.text.startsWith('$')) {
    const optional = token.text.endsWith('?');
    const name = token.text.slice(1, optional ? -1 : undefined);

    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
      throw new QuerySyntaxError({ expression, position: token.position, reason: 'Invalid parameter name.' });
    }

    return { kind: 'parameter', name, optional };
  }

  if (token.text === 'true' || token.text === 'false') {
    return { kind: 'literal', value: token.text === 'true' };
  }

  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(token.text) && Number.isFinite(Number(token.text))) {
    return { kind: 'literal', value: Number(token.text) };
  }

  if (reservedValues.has(token.text) || token.text.includes('.') || /^-?\d/.test(token.text)) {
    throw new QuerySyntaxError({
      expression,
      position: token.position,
      reason: 'Quote reserved words, numeric-looking strings, and values containing dots.',
    });
  }

  return { kind: 'literal', value: token.text };
}

/**
 * Parse an expression against a registered vocabulary without reading collection data.
 * @param expression - Query text including its subject and optional conditions.
 * @param sources - Registered sources available to the expression.
 */
export function parseQuery(expression: string, sources: RegisteredSource[]): ParsedQuery {
  const tokens = tokenize(expression);
  let index = 0;
  let operation: ParsedQuery['operation'] = 'all';
  const first = tokens[index];

  if (first && !first.quoted && (first.text === 'first' || first.text === 'any' || first.text === 'no')) {
    operation = first.text;
    index++;
  }

  const name = tokens[index++];
  const source =
    name && !name.quoted ? sources.find((entry) => (operation === 'first' ? entry.name : entry.plural) === name.text) : undefined;

  if (!source) {
    throw new QuerySyntaxError({ expression, reason: 'Expected a registered subject with the correct singular or plural form.' });
  }

  const clauses: Clause[] = [];

  if (index === tokens.length) {
    return { source, operation, clauses };
  }

  if (tokens[index]?.quoted || tokens[index++]?.text !== 'where' || index === tokens.length) {
    throw new QuerySyntaxError({ expression, reason: 'Expected where followed by a condition.' });
  }

  while (index < tokens.length) {
    const field = tokens[index++];

    if (!field || field.quoted) {
      throw new QuerySyntaxError({ expression, reason: 'Expected a field or registered extra.' });
    }

    const next = tokens[index];
    const endsExtra = !next || (!next.quoted && next.text === 'and');

    if (field.text === 'not' || (source.extras.has(field.text) && endsExtra)) {
      const name = field.text === 'not' ? tokens[index++] : field;

      if (!name || name.quoted || !source.extras.has(name.text)) {
        throw new QuerySyntaxError({ expression, reason: 'Expected a registered extra after not.' });
      }

      clauses.push({ kind: 'extra', name: name.text, negate: field.text === 'not' });
    } else {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(field.text) || reservedValues.has(field.text)) {
        throw new QuerySyntaxError({ expression, position: field.position, reason: 'Expected an unquoted field identifier.' });
      }

      const operator = operators.find((phrase) =>
        phrase.split(' ').every((word, offset) => {
          const token = tokens[index + offset];

          return token && !token.quoted && token.text === word;
        }),
      );

      if (!operator) {
        throw new QuerySyntaxError({ expression, reason: `Expected a supported operator after "${field.text}".` });
      }

      index += operator.split(' ').length;

      if (/ (?:null|undefined|empty)$/.test(operator)) {
        clauses.push({ kind: 'comparison', field: field.text, operator });
      } else {
        const operand = readOperand(tokens[index++], expression);
        const expected = operandType(operator);

        if (operand.kind === 'literal' && expected && typeof operand.value !== expected) {
          throw new QuerySyntaxError({ expression, reason: `Operator "${operator}" requires a ${expected} operand.` });
        }

        clauses.push({ kind: 'comparison', field: field.text, operator, operand });
      }
    }

    if (index < tokens.length && (tokens[index]?.quoted || tokens[index++]?.text !== 'and' || index === tokens.length)) {
      throw new QuerySyntaxError({ expression, reason: 'Expected and followed by another condition.' });
    }
  }

  return { source, operation, clauses };
}
