import type { Literal } from './syntax.js';

import type { DecimalNumber } from './number-text.js';

export type Primitive = string | number | boolean;
type Usable<Value> = 0 extends 1 & Value ? never : unknown extends Value ? never : NonNullable<Value>;
type ValueOperators<Value> = [Usable<Value>] extends [never]
  ? never
  : [Usable<Value>] extends [Primitive]
    ?
        | 'is'
        | 'is not'
        | ([Usable<Value>] extends [string] ? 'contains' | 'starts with' | 'ends with' : never)
        | ([Usable<Value>] extends [number] ? 'is greater than' | 'is less than' | 'is at least' | 'is at most' : never)
    : [Usable<Value>] extends [readonly unknown[]]
      ?
          | 'is empty'
          | 'is not empty'
          | ([Usable<Value>] extends [readonly Primitive[]]
              ? Usable<Value> extends readonly (infer Item)[]
                ? [Item] extends [never]
                  ? never
                  : 'contains' | 'does not contain'
                : never
              : never)
      : never;

export type Operator<Value> =
  | ValueOperators<Value>
  | (null extends Value ? (unknown extends Value ? never : 'is null' | 'is not null') : never)
  | (undefined extends Value ? (unknown extends Value ? never : 'is undefined' | 'is not undefined') : never);

export type Operand<Value, Op extends string> = Op extends 'is' | 'is not'
  ? Extract<Usable<Value>, Primitive>
  : Op extends 'is greater than' | 'is less than' | 'is at least' | 'is at most'
    ? number
    : Op extends 'starts with' | 'ends with'
      ? string
      : Op extends 'contains' | 'does not contain'
        ? Usable<Value> extends readonly (infer Item)[]
          ? Item
          : string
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
