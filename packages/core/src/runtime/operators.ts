export const operators = [
  'is not undefined',
  'is not null',
  'is not empty',
  'is greater than',
  'is less than',
  'is at least',
  'is at most',
  'does not contain',
  'starts with',
  'ends with',
  'is undefined',
  'is null',
  'is empty',
  'is not',
  'contains',
  'is',
] as const;

export type RuntimeOperator = (typeof operators)[number];
export type PrimitiveValue = string | number | boolean;

/** @param operator - Operator whose operand must be checked for a string or number type. */
export function operandType(operator: RuntimeOperator) {
  if (operator === 'is greater than' || operator === 'is less than' || operator === 'is at least' || operator === 'is at most') {
    return 'number';
  }

  if (operator === 'starts with' || operator === 'ends with') {
    return 'string';
  }

  return undefined;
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
