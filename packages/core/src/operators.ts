import type { Literal } from './types/syntax.js';

import type { DecimalNumber } from './types/number-text.js';

/** One vocabulary for runtime parsing, field compatibility, and operand inference. */
const operatorDefinitions = {
  is: { field: 'primitive', operand: 'value' },
  'is not': { field: 'primitive', operand: 'value' },
  contains: { field: 'membership', operand: 'element' },
  'does not contain': { field: 'arrayMembership', operand: 'element' },
  'starts with': { field: 'string', operand: 'string' },
  'ends with': { field: 'string', operand: 'string' },
  'is greater than': { field: 'number', operand: 'number' },
  'is less than': { field: 'number', operand: 'number' },
  'is at least': { field: 'number', operand: 'number' },
  'is at most': { field: 'number', operand: 'number' },
  'is empty': { field: 'array', operand: 'none' },
  'is not empty': { field: 'array', operand: 'none' },
  'is null': { field: 'null', operand: 'none' },
  'is not null': { field: 'null', operand: 'none' },
  'is undefined': { field: 'undefined', operand: 'none' },
  'is not undefined': { field: 'undefined', operand: 'none' },
} as const;

export type RuntimeOperator = keyof typeof operatorDefinitions;
export type PrimitiveValue = string | number | boolean;

type OperatorsFor<Field extends (typeof operatorDefinitions)[RuntimeOperator]['field']> = {
  [Op in RuntimeOperator]: (typeof operatorDefinitions)[Op]['field'] extends Field ? Op : never;
}[RuntimeOperator];

export type OperandFreeOperator = {
  [Op in RuntimeOperator]: (typeof operatorDefinitions)[Op]['operand'] extends 'none' ? Op : never;
}[RuntimeOperator];

/** Longest phrases must be matched before their prefixes, such as is not before is. */
export const operators = (Object.keys(operatorDefinitions) as RuntimeOperator[]).sort((left, right) => right.length - left.length);

/** @param operator - Operator whose operand presence is determined by the shared vocabulary. */
export function hasOperand(operator: RuntimeOperator) {
  return operatorDefinitions[operator].operand !== 'none';
}

/** @param operator - Operator whose operand must be checked for a string or number type. */
export function operandType(operator: RuntimeOperator) {
  const operand = operatorDefinitions[operator].operand;

  return operand === 'number' || operand === 'string' ? operand : undefined;
}

/** @param value - Candidate operand to check for a string, boolean, or finite number. */
export function isPrimitive(value: unknown): value is PrimitiveValue {
  return typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
}

/** All non-nullish value operators have presence semantics, including negative operators. */
/**
 * Compare a field value using a parsed operator.
 * @param left - Field value read from the current item.
 * @param operator - Validated comparison operator.
 * @param right - Resolved operand, or undefined for operand-free operators.
 */
export function compare(left: unknown, operator: RuntimeOperator, right: unknown): boolean {
  if (operator === 'is null') {
    return left === null;
  }

  if (operator === 'is not null') {
    return left !== null;
  }

  if (operator === 'is undefined') {
    return left === undefined;
  }

  if (operator === 'is not undefined') {
    return left !== undefined;
  }

  if (left === null || left === undefined) {
    return false;
  }

  if (operator === 'is empty' || operator === 'is not empty') {
    if (!Array.isArray(left)) {
      throw new TypeError('Emptiness requires an array field.');
    }

    return operator === 'is empty' ? left.length === 0 : left.length !== 0;
  }

  if (right === null || right === undefined) {
    return false;
  }

  if (operator === 'is' || operator === 'is not') {
    if (!isPrimitive(left) || !isPrimitive(right)) {
      throw new TypeError('Equality requires finite primitive values.');
    }

    return operator === 'is' ? left === right : left !== right;
  }

  if (operator === 'contains' || operator === 'does not contain') {
    if (Array.isArray(left)) {
      if (!isPrimitive(right) || left.some((value: unknown) => !isPrimitive(value))) {
        throw new TypeError('Array membership requires finite primitive values.');
      }

      const contains = left.some((value: unknown) => value === right);

      return operator === 'contains' ? contains : !contains;
    }

    if (operator === 'contains' && typeof left === 'string' && typeof right === 'string') {
      return left.includes(right);
    }

    throw new TypeError('Membership requires an array or string field and a compatible value.');
  }

  if (operator === 'starts with' || operator === 'ends with') {
    if (typeof left !== 'string' || typeof right !== 'string') {
      throw new TypeError('String matching requires string operands.');
    }

    return operator === 'starts with' ? left.startsWith(right) : left.endsWith(right);
  }

  if (typeof left !== 'number' || typeof right !== 'number' || !Number.isFinite(left) || !Number.isFinite(right)) {
    throw new TypeError('Ordering requires finite numeric operands.');
  }

  switch (operator) {
    case 'is greater than':
      return left > right;
    case 'is less than':
      return left < right;
    case 'is at least':
      return left >= right;
    case 'is at most':
      return left <= right;
  }
}

type Usable<Value> = 0 extends 1 & Value ? never : unknown extends Value ? never : NonNullable<Value>;

type ValueOperators<Value> = [Usable<Value>] extends [never]
  ? never
  : [Usable<Value>] extends [PrimitiveValue]
    ?
        | OperatorsFor<'primitive'>
        | ([Usable<Value>] extends [string] ? OperatorsFor<'string' | 'membership'> : never)
        | ([Usable<Value>] extends [number] ? OperatorsFor<'number'> : never)
    : [Usable<Value>] extends [readonly unknown[]]
      ?
          | OperatorsFor<'array'>
          | ([Usable<Value>] extends [readonly PrimitiveValue[]]
              ? Usable<Value> extends readonly (infer Item)[]
                ? [Item] extends [never]
                  ? never
                  : OperatorsFor<'membership' | 'arrayMembership'>
                : never
              : never)
      : never;

export type Operator<Value> =
  | ValueOperators<Value>
  | (null extends Value ? (unknown extends Value ? never : OperatorsFor<'null'>) : never)
  | (undefined extends Value ? (unknown extends Value ? never : OperatorsFor<'undefined'>) : never);

type OperandKind<Op extends string> = Op extends RuntimeOperator ? (typeof operatorDefinitions)[Op]['operand'] : never;

export type Operand<Value, Op extends string> = Op extends RuntimeOperator
  ? OperandKind<Op> extends 'value'
    ? Extract<Usable<Value>, PrimitiveValue>
    : OperandKind<Op> extends 'number'
      ? number
      : OperandKind<Op> extends 'string'
        ? string
        : OperandKind<Op> extends 'element'
          ? Usable<Value> extends readonly (infer Item)[]
            ? Item
            : string
          : never
  : never;

type EscapeQuoted<Text extends string> = Text extends `${infer Head}${infer Tail}`
  ? `${Head extends '"' ? '\\"' : Head extends '\\' ? '\\\\' : Head extends '\n' ? '\\n' : Head extends '\r' ? '\\r' : Head extends '\t' ? '\\t' : Head}${EscapeQuoted<Tail>}`
  : '';
type Quoted<Text extends string> = `"${EscapeQuoted<Text>}"`;
type StringSuggestion<Text extends string> = Text extends
  | ''
  | `${string} ${string}`
  | `${string}.${string}`
  | `${string}"${string}`
  | `${string}'${string}`
  ? Quoted<Text>
  : [Literal<Text>] extends [never]
    ? Quoted<Text>
    : Literal<Text> extends Text
      ? Text
      : Quoted<Text>;
export type OperandSuggestions<Value> =
  | '$'
  | (Value extends string ? (string extends Value ? '""' | "''" : StringSuggestion<Value>) : never)
  | (Value extends boolean ? `${Value}` : never)
  | (Value extends number ? DecimalNumber<Value> : never);
