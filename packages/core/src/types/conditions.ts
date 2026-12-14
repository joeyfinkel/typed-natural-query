import type { Operand, OperandSuggestions, Operator } from './operators.js';

import type { IsIdentifier, IsNumber, Literal, Reserved, Tokens } from './syntax.js';

import type { DecimalNumber, NormalizeNumber } from './number-text.js';

export type Valid<Parameters> = { valid: true; parameters: Parameters };
export type Suggest<Text extends string> = { suggestion: Text };
type Fields<Item> = string extends keyof Item
  ? never
  : {
      [Key in Extract<keyof Item, string>]-?: IsIdentifier<Key> extends true
        ? Key extends Reserved
          ? never
          : [Operator<Item[Key]>] extends [never]
            ? never
            : Key
        : never;
    }[Extract<keyof Item, string>];
type HasConflict<Parameters> = [Parameters] extends [never]
  ? true
  : true extends {
        [Key in keyof Parameters]: [Parameters[Key]] extends [never] ? true : false;
      }[keyof Parameters]
    ? true
    : false;

type MatchesLiteral<Text extends string, Expected> =
  Literal<Text> extends Expected
    ? true
    : IsNumber<Text> extends true
      ? NormalizeNumber<Text> extends DecimalNumber<Extract<Expected, number>>
        ? true
        : false
      : false;

type Continue<Item, Extras extends string, Rest extends string[], Prefix extends string, Parameters> =
  HasConflict<Parameters> extends true
    ? never
    : Rest extends []
      ? Valid<Parameters>
      : Rest extends ['']
        ? Valid<Parameters> | Suggest<`${Prefix}and`>
        : Rest extends [infer Head extends string, ...infer Tail extends string[]]
          ? Head extends 'and'
            ? Conditions<Item, Extras, Tail, `${Prefix}and `, Parameters>
            : Tail extends []
              ? Suggest<`${Prefix}and`>
              : never
          : never;

type ReadOperand<Item, Extras extends string, Expected, Rest extends string[], Prefix extends string, Parameters> = Rest extends [] | ['']
  ? Suggest<`${Prefix}${OperandSuggestions<Expected>}`>
  : Rest extends [infer Head extends string, ...infer Tail extends string[]]
    ? Head extends `$${infer Name}?`
      ? IsIdentifier<Name> extends true
        ? Continue<Item, Extras, Tail, `${Prefix}${Head} `, Parameters & { [Key in Name]?: Expected | undefined }>
        : Tail extends []
          ? Suggest<`${Prefix}$`>
          : never
      : Head extends `$${infer Name}`
        ? IsIdentifier<Name> extends true
          ?
              | Continue<Item, Extras, Tail, `${Prefix}${Head} `, Parameters & Record<Name, Expected>>
              | (Tail extends [] ? Suggest<`${Prefix}$${Name}?`> : never)
          : Tail extends []
            ? Suggest<`${Prefix}$`>
            : never
        : [Literal<Head>] extends [never]
          ? Tail extends []
            ? Suggest<`${Prefix}${OperandSuggestions<Expected>}`>
            : never
          : MatchesLiteral<Head, Expected> extends true
            ? Continue<Item, Extras, Tail, `${Prefix}${Head} `, Parameters>
            : Tail extends []
              ? Suggest<`${Prefix}${OperandSuggestions<Expected>}`>
              : never
    : never;

type ReadOperator<
  Item,
  Extras extends string,
  Value,
  Op extends string,
  Phrase extends string[],
  Rest extends string[],
  Prefix extends string,
  Parameters,
> = Phrase extends [infer Head extends string, ...infer Tail extends string[]]
  ? Rest extends [infer Given extends string, ...infer Remaining extends string[]]
    ? Given extends Head
      ? ReadOperator<Item, Extras, Value, Op, Tail, Remaining, `${Prefix}${Given} `, Parameters>
      : Remaining extends []
        ? Suggest<`${Prefix}${Head}`>
        : never
    : Suggest<`${Prefix}${Head}`>
  : Op extends 'is null' | 'is not null' | 'is undefined' | 'is not undefined' | 'is empty' | 'is not empty'
    ? Continue<Item, Extras, Rest, Prefix, Parameters>
    : ReadOperand<Item, Extras, Operand<Value, Op>, Rest, Prefix, Parameters>;

type Operators<Item, Extras extends string, Value, Rest extends string[], Prefix extends string, Parameters> = {
  [Op in Operator<Value>]: ReadOperator<Item, Extras, Value, Op, Tokens<Op>, Rest, Prefix, Parameters>;
}[Operator<Value>];

type ReadExtra<Item, Extras extends string, Rest extends string[], Prefix extends string, Parameters> = Rest extends [
  infer Head extends string,
  ...infer Tail extends string[],
]
  ? Head extends Extras
    ? Continue<Item, Extras, Tail, `${Prefix}${Head} `, Parameters>
    : Tail extends []
      ? Suggest<`${Prefix}${Extras}`>
      : never
  : Suggest<`${Prefix}${Extras}`>;

export type Conditions<Item, Extras extends string, Rest extends string[], Prefix extends string, Parameters = {}> = Rest extends [] | ['']
  ? Suggest<`${Prefix}${Fields<Item> | Extras | ([Extras] extends [never] ? never : 'not')}`>
  : Rest extends [infer Head extends string, ...infer Tail extends string[]]
    ? Head extends 'not'
      ? ReadExtra<Item, Extras, Tail, `${Prefix}not `, Parameters>
      :
          | (Head extends Extras ? Continue<Item, Extras, Tail, `${Prefix}${Head} `, Parameters> : never)
          | (Head extends Fields<Item>
              ? Operators<Item, Extras, Item[Head & keyof Item], Tail, `${Prefix}${Head} `, Parameters>
              : Head extends Extras
                ? never
                : Tail extends []
                  ? Suggest<`${Prefix}${Fields<Item> | Extras | ([Extras] extends [never] ? never : 'not')}`>
                  : never)
    : never;
