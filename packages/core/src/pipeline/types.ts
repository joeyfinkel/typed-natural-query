import type { ConcreteKeys, Decode, IsIdentifier, IsNumber, Space } from '../types/syntax.js';

import type { CollectionItem } from '../types/query.js';

import type { Identifier, Lex } from './syntax.js';

import type { Operation } from './parse.js';

import type { Planned } from './plan.js';

import type { Show } from '../types/utils.js';

import type { NormalizeNumber } from '../types/number-text.js';

/** State and parameter inference for the experimental pipeline grammar. */
declare const parameter: unique symbol;

type Parameter<Name extends string> = { readonly [parameter]: Name };
declare const grouped: unique symbol;
/** Marks the key row between group by and its select; symbol keys stay out of field vocabulary. */
type GroupMarker<Member = unknown> = { readonly [grouped]: Member };
type FieldAggregate = 'sum' | 'avg' | 'min' | 'max';
/** Execution-value narrowing can leave a member field entirely nullish; aggregates then return null rather than failing. */
type OnlyNullish<Value> = [ExpressionParameters<Value>] extends [never]
  ? [Resolve<Value, object>] extends [never]
    ? false
    : [Resolve<Value, object>] extends [null | undefined]
      ? true
      : false
  : false;
type NullableResult<Value> = [Extract<Resolve<Value, object>, null | undefined>] extends [never] ? never : null;
type NumberField<Row> = {
  [Key in Field<Row>]: Orderable<Row[Key]> extends true ? ([SortDomain<Row[Key]>] extends [number] ? Key : never) : never;
}[Field<Row>];
type AggregateField<Name, Row> =
  Row extends GroupMarker<infer Member> ? (Name extends 'sum' | 'avg' ? NumberField<Member> : OrderableField<Member>) : never;
/** sum and avg infer numbers; min and max keep the member field's domain; nullable fields add null for groups without values. */
type AggregateResult<Name, Row, Key> =
  Row extends GroupMarker<infer Member>
    ? [Key] extends [never]
      ? never
      : Key extends AggregateField<Name, Row>
        ? Key extends keyof Member
          ? (Name extends 'sum' | 'avg' ? number : SortDomain<Member[Key]>) | NullableResult<Member[Key]>
          : never
        : Key extends Field<Member>
          ? OnlyNullish<Member[Key]> extends true
            ? null
            : never
          : never
    : never;
declare const coalesced: unique symbol;
type Coalesced<Values extends unknown[]> = { readonly [coalesced]: Values };
type Fallback<Values extends unknown[], Supplied> = Values extends [infer Head, ...infer Rest]
  ? Rest extends []
    ? Resolve<Head, Supplied>
    :
        | Exclude<Resolve<Head, Supplied>, null | undefined>
        | (Extract<Resolve<Head, Supplied>, null | undefined> extends never ? never : Fallback<Rest, Supplied>)
  : never;
type Scalar = string | number | boolean | null | undefined;
type Resolve<Value, Values> =
  Value extends Parameter<infer Name>
    ? Name extends keyof Values
      ? Values[Name]
      : never
    : Value extends Coalesced<infer Arguments>
      ? Fallback<Arguments, Values>
      : Value extends readonly unknown[]
        ? { [Key in keyof Value]: Resolve<Value[Key], Values> }
        : Value;
type Output<Row, Values> = {
  -readonly [Key in keyof Row]: Resolve<Row[Key], Values>;
};
type Field<Row> = Extract<keyof Row, string>;
type EscapeIdentifier<Text extends string> = Text extends `${infer Head}${infer Rest}`
  ? `${Head extends '"' | '\\' ? `\\${Head}` : Head extends '\n' ? '\\n' : Head extends '\r' ? '\\r' : Head extends '\t' ? '\\t' : Head}${EscapeIdentifier<Rest>}`
  : '';
type Spelling<Key extends string> = Key extends unknown
  ? (Identifier<Key> extends never ? never : Key) | `"${EscapeIdentifier<Key>}"`
  : never;
type NumericValue<Value> = Resolve<Value, Record<string, number>> extends number ? true : false;
type NumericField<Row> = {
  [Key in Field<Row>]: NumericValue<Row[Key]> extends true ? Key : never;
}[Field<Row>];
type MembershipField<Row> = {
  [Key in Field<Row>]: [Extract<Resolve<Row[Key], Record<string, Scalar>>, Scalar>] extends [never] ? never : Key;
}[Field<Row>];

type Literal<Text extends string> = Text extends `'${infer Value}'`
  ? [Decode<Value>] extends [never]
    ? never
    : { value: Decode<Value> }
  : Text extends 'true'
    ? { value: true }
    : Text extends 'false'
      ? { value: false }
      : Text extends 'null'
        ? { value: null }
        : Text extends 'undefined'
          ? { value: undefined }
          : IsNumber<Text> extends true
            ? NormalizeNumber<Text> extends `${infer Value extends number}`
              ? { value: Value }
              : never
            : never;
type Single<Text extends string, Whole = Text> = string extends Text
  ? false
  : Text extends Whole
    ? [Whole] extends [Text]
      ? true
      : false
    : false;
type Operand<Row, Key extends keyof Row, Value extends string, Operator> = [ParameterName<Value>] extends [never]
  ? [Literal<Value>] extends [never]
    ? false
    : Literal<Value> extends { value: infer Given }
      ? Operator extends '>'
        ? Given extends number
          ? true
          : false
        : Given extends Resolve<Row[Key], Record<string, Scalar>>
          ? true
          : false
      : false
  : true;
type ParameterName<Text extends string> = Text extends `$${infer Name}?`
  ? IsIdentifier<Name> extends true
    ? Name
    : never
  : Text extends `$${infer Name}`
    ? IsIdentifier<Name> extends true
      ? Name
      : never
    : never;
type ValidCondition<Row, Text extends string> =
  Single<Text> extends true
    ? [Lex<Text>] extends [never]
      ? false
      : Lex<Text> extends [infer Key extends string, infer Operator, infer Value extends string]
        ? [Identifier<Key>] extends [never]
          ? false
          : Identifier<Key> extends keyof Row
            ? Operand<Row, Identifier<Key>, Value, Operator> extends false
              ? false
              : Operator extends 'in'
                ? [ParameterName<Value>] extends [never]
                  ? false
                  : [Extract<Resolve<Row[Identifier<Key>], Record<string, Scalar>>, Scalar>] extends [never]
                    ? false
                    : true
                : Operator extends '='
                  ? true
                  : Operator extends '>'
                    ? NumericValue<Row[Identifier<Key>]> extends true
                      ? true
                      : false
                    : false
            : false
        : false
    : false;
type ValidConditionText<S extends State<unknown>, Text extends string> = Text extends S['extras'] | `not ${S['extras']}`
  ? true
  : ValidCondition<S['row'], Text>;
type EscapeLiteral<Text extends string> = Text extends `${infer Head}${infer Rest}`
  ? `${Head extends "'" | '\\' ? `\\${Head}` : Head extends '\n' ? '\\n' : Head extends '\r' ? '\\r' : Head extends '\t' ? '\\t' : Head}${EscapeLiteral<Rest>}`
  : '';

type LiteralSpelling<Value> = Value extends string
  ? string extends Value
    ? never
    : `'${EscapeLiteral<Value>}'`
  : Value extends number | boolean
    ? `${Value}`
    : Value extends null
      ? 'null'
      : Value extends undefined
        ? 'undefined'
        : never;

type EqualityHints<Row> = {
  [Key in Field<Row>]: `${Spelling<Key>} = ${LiteralSpelling<Row[Key]> | '$'}`;
}[Field<Row>];

/** Recover unfinished quotes only for suggestions; executable parsing remains strict. */
type HintTokens<Text extends string> = [Lex<Text>] extends [never]
  ? [Lex<`${Text}'`>] extends [never]
    ? Lex<`${Text}"`>
    : Lex<`${Text}'`>
  : Lex<Text>;

type CheckedCondition<S extends State<unknown>, Text extends string> =
  ValidConditionText<S, Text> extends true
    ? Text
    : Exclude<
        | S['extras']
        | `not ${S['extras']}`
        | '('
        | EqualityHints<S['row']>
        | `${Spelling<MembershipField<S['row']>>} in $`
        | `${Spelling<NumericField<S['row']>>} > $`,
        Text
      >;
type Atom<Row, Text extends string> = Text extends `$${string}`
  ? Text extends `${string}?`
    ? never
    : [ParameterName<Text>] extends [never]
      ? never
      : Parameter<ParameterName<Text>>
  : [Literal<Text>] extends [never]
    ? [Identifier<Text>] extends [never]
      ? never
      : Identifier<Text> extends infer Key extends keyof Row
        ? Row[Key]
        : never
    : Literal<Text> extends { value: infer Value }
      ? Value
      : never;

type Expression<Row, Tokens extends string[]> = Tokens extends ['coalesce', '(', ...infer Rest extends string[]]
  ? CoalesceArguments<Row, Rest>
  : Tokens extends ['count', '(', ')', ...infer Rest extends string[]]
    ? [Row] extends [GroupMarker]
      ? { value: number; rest: Rest }
      : never
    : Tokens extends [infer Name extends FieldAggregate, '(', infer Key extends string, ')', ...infer Rest extends string[]]
      ? [AggregateResult<Name, Row, Identifier<Key>>] extends [never]
        ? never
        : { value: AggregateResult<Name, Row, Identifier<Key>>; rest: Rest }
      : Tokens extends [infer Head extends string, ...infer Rest extends string[]]
        ? [Atom<Row, Head>] extends [never]
          ? never
          : { value: Atom<Row, Head>; rest: Rest }
        : never;

type CoalesceArguments<Row, Tokens extends string[], Values extends unknown[] = []> =
  Expression<Row, Tokens> extends infer Parsed
    ? [Parsed] extends [never]
      ? never
      : Parsed extends { value: infer Value; rest: infer Rest extends string[] }
        ? Rest extends [',', ...infer Tail extends string[]]
          ? CoalesceArguments<Row, Tail, [...Values, Value]>
          : Rest extends [')', ...infer Tail extends string[]]
            ? Values extends []
              ? never
              : { value: Coalesced<[...Values, Value]>; rest: Tail }
            : never
        : never
    : never;

type Entry<Row, Tokens extends string[]> = Tokens extends [...infer Body extends string[], 'as', infer Alias extends string]
  ? [Identifier<Alias>] extends [never]
    ? never
    : Expression<Row, Body> extends infer Parsed
      ? [Parsed] extends [never]
        ? never
        : Parsed extends { value: infer Value; rest: [] }
          ? Record<Identifier<Alias>, Value>
          : never
      : never
  : Tokens extends [infer Key extends string]
    ? [Identifier<Key>] extends [never]
      ? never
      : Identifier<Key> extends infer Name extends keyof Row
        ? Record<Name, Row[Name]>
        : never
    : never;

type Project<
  Row,
  Tokens extends string[],
  Current extends string[] = [],
  Accumulated = object,
  Depth extends unknown[] = [],
> = Tokens extends [infer Head extends string, ...infer Tail extends string[]]
  ? Head extends '('
    ? Project<Row, Tail, [...Current, Head], Accumulated, [...Depth, 0]>
    : Head extends ')'
      ? Depth extends [unknown, ...infer Rest]
        ? Project<Row, Tail, [...Current, Head], Accumulated, Rest>
        : never
      : Head extends ','
        ? Depth extends []
          ? MergeEntry<Row, Current, Accumulated> extends infer Next
            ? [Next] extends [never]
              ? never
              : Project<Row, Tail, [], Next>
            : never
          : Project<Row, Tail, [...Current, Head], Accumulated, Depth>
        : Project<Row, Tail, [...Current, Head], Accumulated, Depth>
  : Depth extends []
    ? MergeEntry<Row, Current, Accumulated>
    : never;

type MergeEntry<Row, Tokens extends string[], Accumulated> =
  Entry<Row, Tokens> extends infer Added
    ? [Added] extends [never]
      ? never
      : keyof Added & keyof Accumulated extends never
        ? Accumulated & Added
        : never
    : never;
type ProjectMember<Row, Text extends string> =
  Single<Text> extends true
    ? [Lex<Text>] extends [never]
      ? never
      : Lex<Text> extends infer Tokens extends string[]
        ? Project<Row, Tokens>
        : never
    : never;

/** Keep fields from each union member correlated across projection. */
type Projection<Row, Text extends string> = [UnprojectableMember<Row, Text>] extends [never]
  ? Row extends unknown
    ? ProjectMember<Row, Text>
    : never
  : never;
/** A field present on only some union members would read undefined from the others, so every member must project. */
type UnprojectableMember<Row, Text extends string> = Row extends unknown
  ? [ProjectMember<Row, Text>] extends [never]
    ? Row
    : never
  : never;

type EndsWithCall<Text extends string> = Text extends
  | 'coalesce'
  | 'count'
  | 'sum'
  | 'avg'
  | 'min'
  | 'max'
  | `${string}${' ' | '('}coalesce`
  | `${string}${' ' | '('}count`
  | `${string}${' ' | '('}sum`
  | `${string}${' ' | '('}avg`
  | `${string}${' ' | '('}min`
  | `${string}${' ' | '('}max`
  ? true
  : false;
type Join<Tokens extends string[], Text extends string = ''> = Tokens extends [infer Head extends string, ...infer Rest extends string[]]
  ? Join<
      Rest,
      Head extends '('
        ? Text extends '' | `${string}(`
          ? `${Text}${Head}`
          : EndsWithCall<Text> extends true
            ? `${Text}${Head}`
            : `${Text} ${Head}`
        : Head extends ',' | ')'
          ? `${Text}${Head}`
          : Text extends ''
            ? Head
            : Text extends `${string}(`
              ? `${Text}${Head}`
              : `${Text} ${Head}`
    >
  : Text;

type CloseCalls<Tokens extends string[], Remaining extends string[] = Tokens, Depth extends unknown[] = []> = Remaining extends [
  infer Head,
  ...infer Rest extends string[],
]
  ? Head extends '('
    ? CloseCalls<Tokens, Rest, [...Depth, 0]>
    : Head extends ')'
      ? Depth extends [unknown, ...infer Tail]
        ? CloseCalls<Tokens, Rest, Tail>
        : never
      : CloseCalls<Tokens, Rest, Depth>
  : Depth extends [unknown, ...infer Tail]
    ? CloseCalls<[...Tokens, ')'], [], Tail>
    : Tokens;

type ExpressionHints<Row, Tokens extends string[]> = Tokens extends [
  ...infer Prefix extends string[],
  infer Name extends FieldAggregate,
  '(',
]
  ? `${Join<[...Prefix, Name, '(']>}${Spelling<AggregateField<Name, Row>>})`
  : Tokens extends [...infer Prefix extends string[], infer Name extends FieldAggregate, '(', string]
    ? `${Join<[...Prefix, Name, '(']>}${Spelling<AggregateField<Name, Row>>})`
    : ValueHints<Row, Tokens>;
type ValueHints<Row, Tokens extends string[]> =
  Expression<Row, Tokens> extends infer Parsed
    ? [Parsed] extends [never]
      ? Tokens extends [...infer Prefix extends string[], infer Last extends string]
        ? Last extends '(' | ','
          ? `${Join<Tokens>}${Last extends ',' ? ' ' : ''}${Spelling<Field<Row>> | '$' | 'null' | 'undefined' | 'false' | 'true' | 'coalesce('}`
          :
              | `${Join<Tokens>},`
              | ([Expression<Row, CloseCalls<Tokens>>] extends [never] ? never : `${Join<Tokens>})`)
              | `${Join<Prefix>}${Prefix extends [...string[], '('] ? '' : ' '}${Spelling<Field<Row>>}`
        : never
      : Parsed extends { rest: [] }
        ? `${Join<Tokens>} as`
        : never
    : never;

type Aggregates<Row> = [Row] extends [GroupMarker] ? 'count() as' | `${FieldAggregate}(` : never;
type SelectionEnd<Row, Tokens extends string[], Used> = Tokens extends []
  ? Spelling<Exclude<Field<Row>, keyof Used>> | 'coalesce(' | Aggregates<Row>
  : Tokens extends [infer Value extends string]
    ?
        | Spelling<Exclude<Field<Row>, keyof Used>>
        | 'coalesce('
        | Aggregates<Row>
        | ([Entry<Row, Tokens>] extends [never]
            ? Value extends `$${string}`
              ? [ParameterName<Value>] extends [never]
                ? never
                : `${Value} as`
              : [Literal<Value>] extends [never]
                ? never
                : `${Value} as`
            : `${Value} as` | `${Value},`)
    : [Entry<Row, Tokens>] extends [never]
      ? ExpressionHints<Row, Tokens>
      : `${Join<Tokens>},`;

type SelectionHints<
  Row,
  Tokens extends string[],
  Current extends string[] = [],
  Used = object,
  Prefix extends string = '',
  Depth extends unknown[] = [],
> = Tokens extends [infer Head extends string, ...infer Rest extends string[]]
  ? Head extends '('
    ? SelectionHints<Row, Rest, [...Current, Head], Used, Prefix, [...Depth, 0]>
    : Head extends ')'
      ? Depth extends [unknown, ...infer Tail]
        ? SelectionHints<Row, Rest, [...Current, Head], Used, Prefix, Tail>
        : never
      : Head extends ','
        ? Depth extends []
          ? MergeEntry<Row, Current, Used> extends infer Next
            ? [Next] extends [never]
              ? never
              : SelectionHints<Row, Rest, [], Next, `${Prefix}${Join<Current>}, `>
            : never
          : SelectionHints<Row, Rest, [...Current, Head], Used, Prefix, Depth>
        : SelectionHints<Row, Rest, [...Current, Head], Used, Prefix, Depth>
  : `${Prefix}${SelectionEnd<Row, Current, Used>}`;

type CheckedSelection<Row, Text extends string> =
  Single<Text> extends true
    ? ([Projection<Row, Text>] extends [never] ? never : Text) | Exclude<SelectionHints<Row, Lex<Text>>, Text>
    : never;
type ExpressionParameters<Value> =
  Value extends Parameter<infer Name> ? Name : Value extends Coalesced<infer Arguments> ? ExpressionParameters<Arguments[number]> : never;
type ProjectionParameters<Row> = Record<ExpressionParameters<Row[keyof Row]>, Scalar>;
/** With Reachable, a nonfinal parameter may be nullish only when every later fallback still produces the expected type. */
type Requirement<Value, Expected, Reachable extends boolean = false> =
  Value extends Parameter<infer Name>
    ? Record<Name, Expected>
    : Value extends Coalesced<infer Arguments>
      ? CoalesceRequirements<Arguments, Expected, Reachable>
      : object;
type CoalesceRequirements<Arguments extends unknown[], Expected, Reachable extends boolean> = Arguments extends [infer Head, ...infer Rest]
  ? Requirement<
      Head,
      Rest extends []
        ? Expected
        :
            | Expected
            | (Reachable extends true
                ? Fallback<Rest, Record<string, Expected>> extends Expected
                  ? null | undefined
                  : never
                : null | undefined),
      Reachable
    > &
      CoalesceRequirements<Rest, Expected, Reachable>
  : object;
/** Equality only filters, so when a parameter-free argument can already equal the literal, fallbacks need only share its primitive type. */
type SuppliesLiteral<Arguments extends unknown[], Given> = true extends {
  [Index in keyof Arguments]: [ExpressionParameters<Arguments[Index]>] extends [never]
    ? [Resolve<Arguments[Index], object> & Given] extends [never]
      ? false
      : true
    : false;
}[number]
  ? true
  : false;
type Widen<Value> = Value extends string ? string : Value extends number ? number : Value extends boolean ? boolean : Value;
type EqualityRequirement<Value, Given> =
  Value extends Coalesced<infer Arguments>
    ? SuppliesLiteral<Arguments, Given> extends true
      ? Requirement<Value, Widen<Given>>
      : Requirement<Value, Given>
    : Requirement<Value, Given>;
type Constraints<Row, Text extends string> =
  Lex<Text> extends [infer Key extends string, '>', string]
    ? Identifier<Key> extends keyof Row
      ? Requirement<Row[Identifier<Key>], number, true>
      : object
    : Lex<Text> extends [infer Key extends string, '=', infer Right extends string]
      ? Identifier<Key> extends keyof Row
        ? Literal<Right> extends { value: infer Given }
          ? EqualityRequirement<Row[Identifier<Key>], Given>
          : object
        : object
      : object;
type FilterValue<Value, Operator> = Operator extends '>'
  ? number
  : Operator extends 'in'
    ? readonly (Value & (Scalar | Parameter<string> | Coalesced<unknown[]>))[]
    : Value & (Scalar | Parameter<string> | Coalesced<unknown[]>);
type Filter<Row, Text extends string> =
  Lex<Text> extends [infer Key extends string, infer Operator, infer Name extends string]
    ? Identifier<Key> extends keyof Row
      ? Name extends `${string}?`
        ? {
            [ParameterKey in ParameterName<Name>]?: FilterValue<Row[Identifier<Key>], Operator> | undefined;
          }
        : Record<ParameterName<Name>, FilterValue<Row[Identifier<Key>], Operator>>
      : object
    : object;
export type State<
  Row,
  Select = object,
  Where = object,
  Projected extends boolean = boolean,
  ResultOperation extends Operation = Operation,
  Extras extends string = string,
> = {
  row: Row;
  select: Select;
  where: Where;
  projected: Projected;
  operation: ResultOperation;
  extras: Extras;
};
type History<S extends State<unknown>, Step> = {
  history: S extends { history: infer Steps extends unknown[] } ? [...Steps, Step] : [S['row'], Step];
} & Pick<S, Extract<keyof S, 'prefixed'>>;

type Select<S extends State<unknown>, Text extends string> = State<
  Projection<S['row'], Text>,
  S['select'] & ProjectionParameters<Projection<S['row'], Text>>,
  S['where'],
  true,
  S['operation'],
  never
> &
  History<S, ['select', Text]> & { filtering: false };
type NarrowEquality<Row, Key extends PropertyKey, Value> = Row extends unknown
  ? Key extends keyof Row
    ? Row[Key] extends Parameter<string> | Coalesced<unknown[]>
      ? Row
      : [Row[Key] & Value] extends [never]
        ? never
        : { [Name in keyof Row]: Name extends Key ? Row[Name] & Value : Row[Name] }
    : Row
  : never;

type NarrowWhere<Row, Text extends string> =
  Lex<Text> extends [infer Key extends string, '=', infer Right extends string]
    ? [Literal<Right>] extends [never]
      ? Row
      : Literal<Right> extends { value: infer Value }
        ? NarrowEquality<Row, Identifier<Key>, Value>
        : Row
    : Row;

type WhereOne<S extends State<unknown>, Text extends string> = State<
  NarrowWhere<S['row'], Text>,
  S['select'] & Constraints<S['row'], Text>,
  S['where'] & Filter<S['row'], Text>,
  S['projected'],
  S['operation'],
  S['extras']
> &
  History<S, ['where', Text]> & { filtering: true };
type ShapeState<S extends State<unknown>, Row, Select extends object, Where extends object> = State<
  Row,
  Select,
  Where,
  S['projected'],
  S['operation'],
  S['extras']
>;
type IsOptionalProperty<Value, Key extends PropertyKey> = Key extends keyof Value ? ({} extends Pick<Value, Key> ? true : false) : true;
type PropertyValue<Value, Key extends PropertyKey> = Key extends keyof Value ? Value[Key] : never;
type OrValue<Left, Right> = [Left] extends [never]
  ? Right
  : [Right] extends [never]
    ? Left
    : [Left | Right] extends [readonly unknown[]]
      ? Left | Right
      : [Left] extends [readonly unknown[]]
        ? never
        : [Right] extends [readonly unknown[]]
          ? never
          : [number] extends [Left]
            ? Extract<Left | Right, number>
            : [number] extends [Right]
              ? Extract<Left | Right, number>
              : Left | Right;
type OrProperties<Left, Right> = {
  [Key in keyof Left | keyof Right as IsOptionalProperty<Left, Key> extends true
    ? IsOptionalProperty<Right, Key> extends true
      ? Key
      : never
    : never]?: OrValue<PropertyValue<Left, Key>, PropertyValue<Right, Key>>;
} & {
  [Key in keyof Left | keyof Right as IsOptionalProperty<Left, Key> extends true
    ? IsOptionalProperty<Right, Key> extends true
      ? never
      : Key
    : Key]: OrValue<PropertyValue<Left, Key>, PropertyValue<Right, Key>>;
};
type ReplaceWhereHistory<S extends State<unknown>, Text extends string> = {
  history: S extends { history: [...infer Init, ['where', string]] }
    ? [...Init, ['where', Text]]
    : S extends { history: infer Steps extends unknown[] }
      ? [...Steps, ['where', Text]]
      : [S['row'], ['where', Text]];
} & Pick<S, Extract<keyof S, 'prefixed'>>;
type TakeGroup<Tokens extends string[], Depth extends unknown[] = [], Current extends string[] = []> = Tokens extends [
  infer Head extends string,
  ...infer Rest extends string[],
]
  ? Head extends '('
    ? TakeGroup<Rest, [...Depth, 0], [...Current, Head]>
    : Head extends ')'
      ? Depth extends []
        ? { inner: Current; rest: Rest }
        : Depth extends [unknown, ...infer Tail extends unknown[]]
          ? TakeGroup<Rest, Tail, [...Current, Head]>
          : never
      : TakeGroup<Rest, Depth, [...Current, Head]>
  : never;
/** and binds tighter than or. Each or branch starts from the same incoming row; parentheses seal a nested filter. */
type ApplyAtom<
  Row,
  Select extends object,
  Where extends object,
  Extras extends string,
  Tokens extends string[],
  Given = never,
> = Tokens extends []
  ? never
  : ValidConditionText<State<Row, Select, Where, false, 'all', Extras>, Join<Tokens>> extends true
    ? {
        row: [Given] extends [never] ? NarrowWhere<Row, Join<Tokens>> : ParameterEquality<Row, Join<Tokens>, Given>;
        select: Select & Constraints<Row, Join<Tokens>>;
        where: Where & Filter<Row, Join<Tokens>>;
      }
    : never;
type ParseConjunction<
  Row,
  Select extends object,
  Where extends object,
  Extras extends string,
  Tokens extends string[],
  Given = never,
  Current extends string[] = [],
> = Tokens extends [infer Head extends string, ...infer Rest extends string[]]
  ? Head extends 'and'
    ? ApplyAtom<Row, Select, Where, Extras, Current, Given> extends infer Applied
      ? [Applied] extends [never]
        ? never
        : Applied extends { row: infer NextRow; select: infer NextSelect extends object; where: infer NextWhere extends object }
          ? ParseConjunction<NextRow, NextSelect, NextWhere, Extras, Rest, Given>
          : never
      : never
    : Head extends 'or' | ')'
      ? ApplyAtom<Row, Select, Where, Extras, Current, Given> extends infer Applied
        ? [Applied] extends [never]
          ? never
          : Applied extends { row: infer NextRow; select: infer NextSelect extends object; where: infer NextWhere extends object }
            ? { row: NextRow; select: NextSelect; where: NextWhere; rest: Tokens }
            : never
        : never
      : Head extends '('
        ? Current extends []
          ? TakeGroup<Rest> extends infer Group
            ? Group extends { inner: infer Inner extends string[]; rest: infer After extends string[] }
              ? ApplyText<Row, Select, Where, Extras, Join<Inner>, Given> extends infer Applied
                ? [Applied] extends [never]
                  ? never
                  : Applied extends { row: infer NextRow; select: infer NextSelect extends object; where: infer NextWhere extends object }
                    ? After extends ['and', ...infer Tail extends string[]]
                      ? ParseConjunction<NextRow, NextSelect, NextWhere, Extras, Tail, Given>
                      : { row: NextRow; select: NextSelect; where: NextWhere; rest: After }
                    : never
                : never
              : never
            : never
          : never
        : ParseConjunction<Row, Select, Where, Extras, Rest, Given, [...Current, Head]>
  : ApplyAtom<Row, Select, Where, Extras, Current, Given> extends infer Applied
    ? [Applied] extends [never]
      ? never
      : Applied extends { row: infer NextRow; select: infer NextSelect extends object; where: infer NextWhere extends object }
        ? { row: NextRow; select: NextSelect; where: NextWhere; rest: [] }
        : never
    : never;
type ParseDisjunction<Row, Select extends object, Where extends object, Extras extends string, Tokens extends string[], Given = never> =
  ParseConjunction<Row, Select, Where, Extras, Tokens, Given> extends infer First
    ? [First] extends [never]
      ? never
      : First extends {
            row: infer BranchRow;
            select: infer BranchSelect extends object;
            where: infer BranchWhere extends object;
            rest: infer Rest extends string[];
          }
        ? Rest extends ['or', ...infer Tail extends string[]]
          ? ParseDisjunction<Row, Select, Where, Extras, Tail, Given> extends infer Next
            ? [Next] extends [never]
              ? never
              : Next extends {
                    row: infer OtherRow;
                    last: infer Last;
                    select: infer OtherSelect extends object;
                    where: infer OtherWhere extends object;
                    rest: infer After extends string[];
                  }
                ? {
                    row: BranchRow | OtherRow;
                    last: Last;
                    select: OrProperties<BranchSelect, OtherSelect>;
                    where: OrProperties<BranchWhere, OtherWhere>;
                    rest: After;
                  }
                : never
            : never
          : { row: BranchRow; last: BranchRow; select: BranchSelect; where: BranchWhere; rest: Rest }
        : never
    : never;
type ApplyText<Row, Select extends object, Where extends object, Extras extends string, Text extends string, Given = never> = [
  Lex<Text>,
] extends [never]
  ? never
  : ParseDisjunction<Row, Select, Where, Extras, Lex<Text>, Given> extends infer Parsed
    ? [Parsed] extends [never]
      ? never
      : Parsed extends {
            row: infer NextRow;
            last: infer Last;
            select: infer NextSelect extends object;
            where: infer NextWhere extends object;
            rest: [];
          }
        ? { row: NextRow; last: Last; select: NextSelect; where: NextWhere }
        : never
    : never;
type FilterFields<Text extends string, Row, Select, Where, Last> = {
  filtering: true;
  filterText: Text;
  filterRow: Row;
  filterSelect: Select;
  filterWhere: Where;
  lastRow: Last;
};
type FreshWhere<S extends State<unknown>, Text extends string> =
  ApplyText<S['row'], S['select'], S['where'], S['extras'], Text> extends infer Applied
    ? [Applied] extends [never]
      ? never
      : Applied extends { row: infer Row; last: infer Last; select: infer Select extends object; where: infer WhereParams extends object }
        ? State<Row, Select, WhereParams, S['projected'], S['operation'], S['extras']> &
            FilterFields<Text, S['row'], S['select'], S['where'], Last> &
            History<S, ['where', Text]>
        : never
    : never;
type ContinuedWhere<S extends State<unknown>, Keyword extends string, Body extends string> = S extends {
  filtering: true;
  filterText: infer Prefix extends string;
  filterRow: infer Row;
  filterSelect: infer Select extends object;
  filterWhere: infer WhereParams extends object;
}
  ? ApplyText<Row, Select, WhereParams, S['extras'], `${Prefix} ${Keyword} ${Body}`> extends infer Applied
    ? [Applied] extends [never]
      ? never
      : Applied extends {
            row: infer NextRow;
            last: infer Last;
            select: infer NextSelect extends object;
            where: infer NextWhere extends object;
          }
        ? State<NextRow, NextSelect, NextWhere, S['projected'], S['operation'], S['extras']> &
            FilterFields<`${Prefix} ${Keyword} ${Body}`, Row, Select, WhereParams, Last> &
            ReplaceWhereHistory<S, `${Prefix} ${Keyword} ${Body}`>
        : never
    : never
  : never;
type Where<S extends State<unknown>, Text extends string> = FreshWhere<S, Text>;
type ValidWhere<S extends State<unknown>, Text extends string> = [Where<S, Text>] extends [never] ? false : true;
type ClosedGroup<
  Source extends State<unknown>,
  Branch extends State<unknown>,
  Inner extends string[],
  Rest extends string[],
  Prefix extends string,
> =
  ApplyText<Branch['row'], Branch['select'], Branch['where'], Branch['extras'], Join<Inner>> extends infer Applied
    ? [Applied] extends [never]
      ? `${Prefix}(${ConditionHints<Branch, Inner>}`
      : Applied extends { row: infer Row; select: infer Select extends object; where: infer WhereParams extends object }
        ? Rest extends ['and', ...infer Tail extends string[]]
          ? ConditionHints<Source, Tail, [], `${Prefix}(${Join<Inner>}) and `, ShapeState<Branch, Row, Select, WhereParams>>
          : Rest extends ['or', ...infer Tail extends string[]]
            ? ConditionHints<Source, Tail, [], `${Prefix}(${Join<Inner>}) or `, Source>
            : Rest extends []
              ? `${Prefix}(${Join<Inner>})`
              : never
        : never
    : never;
type GroupHint<
  Source extends State<unknown>,
  Branch extends State<unknown>,
  Tokens extends string[],
  Prefix extends string,
  Depth extends unknown[] = [],
  Inner extends string[] = [],
> = Tokens extends [infer Head extends string, ...infer Rest extends string[]]
  ? Head extends '('
    ? GroupHint<Source, Branch, Rest, Prefix, [...Depth, 0], [...Inner, Head]>
    : Head extends ')'
      ? Depth extends []
        ? ClosedGroup<Source, Branch, Inner, Rest, Prefix>
        : Depth extends [unknown, ...infer Tail extends unknown[]]
          ? GroupHint<Source, Branch, Rest, Prefix, Tail, [...Inner, Head]>
          : never
      : GroupHint<Source, Branch, Rest, Prefix, Depth, [...Inner, Head]>
  :
      | `${Prefix}(${ConditionHints<Branch, Inner>}`
      | ([ApplyText<Branch['row'], Branch['select'], Branch['where'], Branch['extras'], Join<Inner>>] extends [never]
          ? never
          : `${Prefix}(${Join<Inner>})`);
type ConditionHints<
  Source extends State<unknown>,
  Tokens extends string[],
  Current extends string[] = [],
  Prefix extends string = '',
  Branch extends State<unknown> = Source,
> = Tokens extends [infer Head extends string, ...infer Rest extends string[]]
  ? Head extends 'and'
    ? ValidConditionText<Branch, Join<Current>> extends true
      ? ConditionHints<Source, Rest, [], `${Prefix}${Join<Current>} and `, WhereOne<Branch, Join<Current>>>
      : never
    : Head extends 'or'
      ? ValidConditionText<Branch, Join<Current>> extends true
        ? ConditionHints<Source, Rest, [], `${Prefix}${Join<Current>} or `, Source>
        : never
      : Head extends '('
        ? Current extends []
          ? GroupHint<Source, Branch, Rest, Prefix>
          : never
        : Head extends ')'
          ? never
          : ConditionHints<Source, Rest, [...Current, Head], Prefix, Branch>
  : `${Prefix}${CheckedCondition<Branch, Join<Current>>}`;
type CheckedWhere<S extends State<unknown>, Text extends string> =
  ValidWhere<S, Text> extends true ? Text : Exclude<ConditionHints<S, HintTokens<Text>>, Text>;

/** Sort keys must resolve without execution values to one primitive domain, apart from nullish values. */
type SortDomain<Value> = [ExpressionParameters<Value>] extends [never] ? Exclude<Resolve<Value, object>, null | undefined> : never;
type Orderable<Value> = [SortDomain<Value>] extends [never]
  ? false
  : [SortDomain<Value>] extends [string]
    ? true
    : [SortDomain<Value>] extends [number]
      ? true
      : [SortDomain<Value>] extends [boolean]
        ? true
        : false;
type OrderableField<Row> = {
  [Key in Field<Row>]: Orderable<Row[Key]> extends true ? Key : never;
}[Field<Row>];
type SortModifiers = [] | ['asc' | 'desc'] | ['nulls', 'first' | 'last'] | ['asc' | 'desc', 'nulls', 'first' | 'last'];
type SortKey<Row, Tokens extends string[]> = Tokens extends [infer Key extends string, ...infer Modifiers]
  ? [Identifier<Key>] extends [never]
    ? false
    : Identifier<Key> extends OrderableField<Row>
      ? Modifiers extends SortModifiers
        ? true
        : false
      : false
  : false;
type SortKeys<Row, Tokens extends string[], Current extends string[] = []> = Tokens extends [
  infer Head extends string,
  ...infer Rest extends string[],
]
  ? Head extends ','
    ? SortKey<Row, Current> extends true
      ? SortKeys<Row, Rest>
      : false
    : SortKeys<Row, Rest, [...Current, Head]>
  : SortKey<Row, Current>;
type ValidOrder<Row, Text extends string> =
  Single<Text> extends true ? ([Lex<Text>] extends [never] ? false : SortKeys<Row, Lex<Text>>) : false;
type SortEnd<Row, Tokens extends string[]> = Tokens extends [infer Key extends string, ...string[]]
  ? [Identifier<Key>] extends [never]
    ? Spelling<OrderableField<Row>>
    : Identifier<Key> extends OrderableField<Row>
      ?
          | `${Key}${'' | ' asc' | ' desc'}${'' | ' nulls first' | ' nulls last'}`
          | (SortKey<Row, Tokens> extends true ? `${Join<Tokens>},` : never)
      : Spelling<OrderableField<Row>>
  : Spelling<OrderableField<Row>>;
type OrderHints<Row, Tokens extends string[], Current extends string[] = [], Prefix extends string = ''> = Tokens extends [
  infer Head extends string,
  ...infer Rest extends string[],
]
  ? Head extends ','
    ? SortKey<Row, Current> extends true
      ? OrderHints<Row, Rest, [], `${Prefix}${Join<Current>}, `>
      : never
    : OrderHints<Row, Rest, [...Current, Head], Prefix>
  : `${Prefix}${SortEnd<Row, Current>}`;
type CheckedOrder<Row, Text extends string> =
  Single<Text> extends true
    ? (ValidOrder<Row, Text> extends true ? Text : never) | Exclude<OrderHints<Row, HintTokens<Text>>, Text>
    : never;
type Order<S extends State<unknown>, Text extends string> = State<
  S['row'],
  S['select'],
  S['where'],
  S['projected'],
  S['operation'],
  S['extras']
> &
  History<S, ['order', Text]> & { filtering: false };

/** Grouping keys must be statically known scalar fields; equality is SameValueZero per key. */
type Groupable<Value> = [ExpressionParameters<Value>] extends [never]
  ? [Resolve<Value, object>] extends [never]
    ? false
    : [Resolve<Value, object>] extends [Scalar]
      ? true
      : false
  : false;
type GroupableField<Row> = {
  [Key in Field<Row>]: Groupable<Row[Key]> extends true ? Key : never;
}[Field<Row>];
type GroupKeys<Row, Tokens extends string[], Keys extends string = never> = Tokens extends [
  infer Key extends string,
  ...infer Rest extends string[],
]
  ? [Identifier<Key>] extends [never]
    ? never
    : Identifier<Key> extends GroupableField<Row>
      ? Rest extends []
        ? Keys | Identifier<Key>
        : Rest extends [',', ...infer Tail extends string[]]
          ? GroupKeys<Row, Tail, Keys | Identifier<Key>>
          : never
      : never
  : never;
type GroupKeyRow<Row, Keys extends PropertyKey> = Row extends unknown ? Pick<Row, Extract<Keys, keyof Row>> : never;
/** Every key row carries the whole member union, since one group can contain rows from several union members. */
type GroupRow<Row, Keys extends PropertyKey> = GroupKeyRow<Row, Keys> & GroupMarker<Row>;
type GroupHints<Row, Tokens extends string[], Prefix extends string = ''> = Tokens extends [
  infer Key extends string,
  ...infer Rest extends string[],
]
  ? Rest extends [',', ...infer Tail extends string[]]
    ? [GroupKeys<Row, [Key]>] extends [never]
      ? never
      : GroupHints<Row, Tail, `${Prefix}${Key}, `>
    : Rest extends []
      ? `${Prefix}${Spelling<GroupableField<Row>>}` | ([GroupKeys<Row, [Key]>] extends [never] ? never : `${Prefix}${Key},`)
      : never
  : `${Prefix}${Spelling<GroupableField<Row>>}`;
type Group<S extends State<unknown>, Text extends string> = State<
  GroupRow<S['row'], GroupKeys<S['row'], Lex<Text>>>,
  S['select'],
  S['where'],
  true,
  S['operation'],
  never
> &
  History<S, ['group', Text]> & { filtering: false; grouped: true };
type CheckedGroup<Row, Text extends string> =
  Single<Text> extends true
    ?
        | ([Lex<Text>] extends [never] ? never : [GroupKeys<Row, Lex<Text>>] extends [never] ? never : Text)
        | Exclude<GroupHints<Row, HintTokens<Text>>, Text>
    : never;

type Stage<S extends State<unknown>, Text extends string> = S extends { grouped: true }
  ? Text extends `select ${infer Body}`
    ? [Projection<S['row'], Body>] extends [never]
      ? never
      : Select<S, Body>
    : never
  : UngroupedStage<S, Text>;
type UngroupedStage<S extends State<unknown>, Text extends string> = Text extends `select ${infer Body}`
  ? [Projection<S['row'], Body>] extends [never]
    ? never
    : Select<S, Body>
  : Text extends `where ${infer Body}`
    ? Where<S, Body>
    : Text extends `and ${infer Body}`
      ? ContinuedWhere<S, 'and', Body>
      : Text extends `or ${infer Body}`
        ? ContinuedWhere<S, 'or', Body>
        : Text extends `order by ${infer Body}`
          ? ValidOrder<S['row'], Body> extends true
            ? Order<S, Body>
            : never
          : Text extends `group by ${infer Body}`
            ? Single<Body> extends true
              ? [Lex<Body>] extends [never]
                ? never
                : [GroupKeys<S['row'], Lex<Body>>] extends [never]
                  ? never
                  : Group<S, Body>
              : never
            : never;
type Scan<S extends State<unknown>, Tokens extends string[], Current extends string = '', Depth extends unknown[] = []> = Tokens extends [
  infer Word extends string,
  ...infer Rest extends string[],
]
  ? Word extends '('
    ? Scan<S, Rest, Current extends '' ? Word : `${Current} ${Word}`, [...Depth, 0]>
    : Word extends ')'
      ? Depth extends [unknown, ...infer Tail extends unknown[]]
        ? Scan<S, Rest, `${Current} ${Word}`, Tail>
        : never
      : Word extends 'and' | 'or'
        ? Depth extends []
          ? Current extends ''
            ? Scan<S, Rest, Word>
            : Scan<Stage<S, Current>, Rest, Word>
          : Scan<S, Rest, `${Current} ${Word}`, Depth>
        : Word extends 'select' | 'where' | 'order' | 'group'
          ? Depth extends []
            ? Current extends ''
              ? Scan<S, Rest, Word>
              : Scan<Stage<S, Current>, Rest, Word>
            : never
          : Scan<S, Rest, Current extends '' ? Word : `${Current} ${Word}`, Depth>
  : Depth extends []
    ? Stage<S, Current> extends infer Last extends State<unknown>
      ? Last extends { grouped: true }
        ? never
        : Last
      : never
    : never;
type WithOperation<S extends State<unknown>, ResultOperation extends Operation> = State<
  S['row'],
  S['select'],
  S['where'],
  S['projected'],
  ResultOperation,
  S['extras']
> &
  Pick<S, Extract<keyof S, 'history' | 'prefixed'>>;

type Finish<S extends State<unknown>, ResultOperation extends Operation> = S extends { prefixed: true }
  ? never
  : WithOperation<S, ResultOperation> & { terminal: true };
type ParseTokens<S extends State<unknown>, Tokens extends string[]> = Tokens extends [
  infer Head extends Operation,
  ...infer Body extends string[],
]
  ? Body extends []
    ? S extends { history: unknown[] }
      ? Finish<S, Head>
      : WithOperation<S, Head> & { prefixed: true }
    : Body extends [...string[], Operation]
      ? Body extends [...string[], 'nulls', 'first']
        ? Scan<WithOperation<S, Head> & { prefixed: true }, Body>
        : never
      : Scan<WithOperation<S, Head> & { prefixed: true }, Body>
  : Tokens extends [...string[], 'nulls', 'first']
    ? Scan<S, Tokens>
    : Tokens extends [...infer Body extends string[], infer Last extends Operation]
      ? Scan<S, Body> extends infer Next extends State<unknown>
        ? Finish<Next, Last>
        : never
      : Scan<S, Tokens>;
type Parse<S extends State<unknown>, Text extends string> =
  Single<Text> extends true
    ? [Lex<Text>] extends [never]
      ? never
      : Lex<Text> extends infer Tokens extends string[]
        ? ParseTokens<S, Tokens>
        : never
    : never;
type StageHints<S extends State<unknown>, Tokens extends string[]> = Tokens extends ['select', ...infer Body extends string[]]
  ? `select ${SelectionHints<S['row'], Body>}`
  : Tokens extends ['where', ...infer Body extends string[]]
    ? `where ${CheckedWhere<S, Join<Body>>}`
    : Tokens extends ['and', ...infer Body extends string[]]
      ? S extends {
          filtering: true;
          lastRow: infer Last;
          filterRow: infer SourceRow;
          filterSelect: infer SourceSelect extends object;
          filterWhere: infer SourceWhere extends object;
        }
        ? `and ${ConditionHints<ShapeState<S, SourceRow, SourceSelect, SourceWhere>, HintTokens<Join<Body>>, [], '', ShapeState<S, Last, S['select'], S['where']>>}`
        : never
      : Tokens extends ['or', ...infer Body extends string[]]
        ? S extends {
            filtering: true;
            filterRow: infer SourceRow;
            filterSelect: infer SourceSelect extends object;
            filterWhere: infer SourceWhere extends object;
          }
          ? `or ${CheckedWhere<ShapeState<S, SourceRow, SourceSelect, SourceWhere>, Join<Body>>}`
          : never
        : Tokens extends ['order', 'by', ...infer Body extends string[]]
          ? `order by ${OrderHints<S['row'], Body>}`
          : Tokens extends ['group', 'by', ...infer Body extends string[]]
            ? `group by ${GroupHints<S['row'], Body>}`
            : S extends { grouped: true }
              ? 'select'
              : 'select' | 'where' | 'order by' | 'group by' | (S extends { filtering: true } ? 'and' | 'or' : never);

type TerminalHints<S extends State<unknown>, Tokens extends string[]> = S extends { prefixed: true }
  ? never
  : Tokens extends [...infer Previous extends string[], infer Last extends string]
    ? [Stage<S, Join<Previous>>] extends [never]
      ? never
      : Stage<S, Join<Previous>> extends { grouped: true }
        ? never
        : `${Join<Previous>} ${Extract<Operation, `${Last}${string}`>}`
    : never;

/** Walk completed stages before offering suggestions against the vocabulary at the cursor. */
type PipelineHints<
  S extends State<unknown>,
  Tokens extends string[],
  Current extends string[] = [],
  Prefix extends string = '',
  Depth extends unknown[] = [],
> = Tokens extends [infer Head extends string, ...infer Rest extends string[]]
  ? Head extends '('
    ? PipelineHints<S, Rest, [...Current, Head], Prefix, [...Depth, 0]>
    : Head extends ')'
      ? Depth extends [unknown, ...infer Tail extends unknown[]]
        ? PipelineHints<S, Rest, [...Current, Head], Prefix, Tail>
        : never
      : Head extends 'and' | 'or'
        ? Depth extends []
          ? Current extends []
            ? PipelineHints<S, Rest, [Head], Prefix>
            : [Stage<S, Join<Current>>] extends [never]
              ? never
              : PipelineHints<Stage<S, Join<Current>>, Rest, [Head], `${Prefix}${Join<Current>} `>
          : PipelineHints<S, Rest, [...Current, Head], Prefix, Depth>
        : Head extends 'select' | 'where' | 'order' | 'group'
          ? Depth extends []
            ? Current extends []
              ? PipelineHints<S, Rest, [Head], Prefix>
              : [Stage<S, Join<Current>>] extends [never]
                ? never
                : PipelineHints<Stage<S, Join<Current>>, Rest, [Head], `${Prefix}${Join<Current>} `>
            : never
          : PipelineHints<S, Rest, [...Current, Head], Prefix, Depth>
  :
      | `${Prefix}${StageHints<S, Current>}`
      | `${Prefix}${TerminalHints<S, Current>}`
      | ([Stage<S, Join<Current>>] extends [never]
          ? never
          : Stage<S, Join<Current>> extends { grouped: true }
            ? `${Prefix}${Join<Current>} select`
            : `${Prefix}${Join<Current>} ${'select' | 'where' | 'order by' | 'group by' | (Stage<S, Join<Current>> extends { filtering: true } ? 'and' | 'or' : never) | (S extends { prefixed: true } ? never : Operation)}`);

interface Subject {
  name: string;
  plural: string;
}
type SubjectName<Named extends Subject, ResultOperation extends Operation> = ResultOperation extends 'first'
  ? Named['name']
  : Named['plural'];
type Unscope<Tokens extends string[], Named extends Subject> = Tokens extends [
  infer Head extends Operation,
  infer Name extends string,
  ...infer Rest extends string[],
]
  ? Name extends SubjectName<Named, Head>
    ? [Head, ...Rest]
    : Tokens
  : Tokens extends [infer Name extends string, ...infer Rest extends string[]]
    ? Name extends Named['plural']
      ? Rest extends []
        ? ['all']
        : Rest
      : Tokens
    : Tokens;
type Scoped<S extends State<unknown>, Text extends string, Named extends Subject> = Parse<S, Join<Unscope<Lex<Text>, Named>>>;
type SourceHints<S extends State<unknown>, Tokens extends string[], Named extends Subject> = Tokens extends [
  infer Head extends Operation,
  ...infer Rest extends string[],
]
  ? Rest extends [infer Name extends string, ...infer Body extends string[]]
    ? Name extends SubjectName<Named, Head>
      ? `${Head} ${Name} ${PipelineHints<S & { prefixed: true }, Body>}`
      : `${Head} ${PipelineHints<S & { prefixed: true }, Rest>}`
    : `${Head} ${PipelineHints<S & { prefixed: true }, Rest>}`
  : Tokens extends [infer Name extends string, ...infer Rest extends string[]]
    ? Name extends Named['plural']
      ? `${Name} ${PipelineHints<S, Rest>}`
      : PipelineHints<S, Tokens> | (Tokens extends [infer Word extends string] ? Extract<Operation, `${Word}${string}`> : never)
    : PipelineHints<S, Tokens> | Operation;
type CheckedSourceText<S extends State<unknown>, Text extends string, Named extends Subject> =
  Single<Text> extends true
    ? ([Scoped<S, Text, Named>] extends [never] ? never : Text) | Exclude<SourceHints<S, HintTokens<Text>, Named>, Text>
    : never;
type CheckedText<S extends State<unknown>, Text extends string> = CheckedSourceText<S, Text, never>;
/** Incomplete text must keep its suggestions even though it has no execution parameter state yet. */
type WithoutOptions<S extends State<unknown>, Text extends string> = [Parse<S, Text>] extends [never]
  ? unknown
  : object extends Options<Parse<S, Text>, object>
    ? unknown
    : never;
type Exact<Given, Expected> = Given & Record<Exclude<keyof Given, keyof Expected>, never>;
type WhereOptions<Where> = keyof Where extends never ? object : object extends Where ? { where?: Where } : { where: Where };
export type Options<S extends State<unknown>, Values> = (keyof S['select'] extends never
  ? object
  : { select: Exact<Values, S['select']> & S['select'] }) &
  WhereOptions<Output<S['where'], Values>>;
type CheckedOptions<Given, S extends State<unknown>, Values> = Exact<Given, Options<S, Values>> &
  Options<S, Values> &
  (Given extends { where: infer Where } ? { where: Exact<Where, Output<S['where'], Values>> } : object);
export type Arguments<S extends State<unknown>, Bound extends boolean, Source, Values, Given> = [
  ...source: Bound extends true ? [] : [source: Source],
  ...options: keyof S['select'] | keyof S['where'] extends never
    ? []
    : object extends Options<S, Values>
      ? [options?: CheckedOptions<Given, S, Values>]
      : [options: CheckedOptions<Given, S, Values>],
];
type ParameterEquality<Row, Text extends string, Given> =
  Lex<Text> extends [infer Key extends string, infer Operator extends '=' | 'in', infer Right extends string]
    ? ParameterName<Right> extends infer Name extends string
      ? [Name] extends [never]
        ? NarrowWhere<Row, Text>
        : Given extends { where: infer Where }
          ? Name extends keyof Where
            ? {} extends Pick<Where, Name>
              ? Row
              : Right extends `${string}?`
                ? undefined extends Where[Name]
                  ? Row
                  : NarrowEquality<Row, Identifier<Key>, MembershipValue<Where[Name], Operator>>
                : NarrowEquality<Row, Identifier<Key>, MembershipValue<Where[Name], Operator>>
            : Row
          : Row
      : Row
    : Row;

type MembershipValue<Value, Operator> = Operator extends 'in' ? (Value extends readonly (infer Item)[] ? Item : never) : Value;

/** Replay type transformations with execution values, preserving stage order and projected aliases. */
type ExecutionRow<Row, Steps extends unknown[], Values, Given> = Steps extends [infer Step, ...infer Rest]
  ? Step extends ['select', infer Text extends string]
    ? ExecutionRow<Output<Projection<Row, Text>, Values>, Rest, Values, Given>
    : Step extends ['where', infer Text extends string]
      ? ApplyText<Row, object, object, string, Text, Given> extends infer Applied
        ? [Applied] extends [never]
          ? never
          : Applied extends { row: infer Next }
            ? ExecutionRow<Next, Rest, Values, Given>
            : never
        : never
      : Step extends ['order', string]
        ? ExecutionRow<Row, Rest, Values, Given>
        : Step extends ['group', infer Text extends string]
          ? ExecutionRow<GroupRow<Row, GroupKeys<Row, Lex<Text>>>, Rest, Values, Given>
          : never
  : Row;

type ResolvedRow<S extends State<unknown>, Values, Given> = S extends { history: [infer Row, ...infer Steps] }
  ? ExecutionRow<Row, Steps, Values, Given>
  : S['row'];

type Rows<S extends State<unknown>, Source, Values, Given> = S['projected'] extends true
  ? Show<Output<ResolvedRow<S, Values, Given>, Values>>[]
  : Show<CollectionItem<Source> & ResolvedRow<S, Values, Given>>[];
export type Result<Operation, S extends State<unknown>, Source, Values, Given = object> = Operation extends 'any' | 'none'
  ? boolean
  : Operation extends 'first'
    ? Rows<S, Source, Values, Given> extends readonly (infer Row)[]
      ? Row | undefined
      : never
    : Rows<S, Source, Values, Given>;
interface Execute<Input, S extends State<unknown>, Bound extends boolean, Operation, BoundSource> {
  <
    const Source extends readonly Input[] | (() => readonly Input[]),
    const Values extends S['select'],
    const Given extends Options<S, Values>,
  >(
    ...args: Arguments<S, Bound, Source, Values, Given>
  ): Result<Operation, S, Bound extends true ? BoundSource : Source, Values, Given>;
}
interface Runner<Input, S extends State<unknown>, Bound extends boolean, Operation = 'all', BoundSource = readonly Input[]> {
  run: Execute<Input, S, Bound, Operation, BoundSource>;
}
type Terminal<Input, S extends State<unknown>, Bound extends boolean, Operation, BoundSource> = Execute<
  Input,
  S,
  Bound,
  Operation,
  BoundSource
> &
  Runner<Input, S, Bound, Operation, BoundSource> &
  Planned<Input, S, Operation>;

type Prepared<Input, S extends State<unknown>, Bound extends boolean, Source> = S extends { terminal: true }
  ? Terminal<Input, S, Bound, S['operation'], Source>
  : Pipeline<Input, S, Bound, Source>;

export interface Pipeline<
  Input,
  S extends State<unknown> = State<Input, object, object, false, 'all', never>,
  Bound extends boolean = false,
  BoundSource = readonly Input[],
> extends Runner<Input, S, Bound, S['operation'], BoundSource>,
    Planned<Input, S, S['operation']>,
    Execute<Input, S, Bound, S['operation'], BoundSource> {
  <const Text extends string>(text: CheckedText<S, Text>): Prepared<Input, Parse<S, Text>, Bound, BoundSource>;
  build<const Text extends string>(text: CheckedText<S, Text>): Prepared<Input, Parse<S, Text>, Bound, BoundSource>;
  select<const Text extends string>(text: CheckedSelection<S['row'], Text>): Pipeline<Input, Select<S, Text>, Bound, BoundSource>;
  where<const Text extends string>(text: CheckedWhere<S, Text>): Pipeline<Input, Where<S, Text>, Bound, BoundSource>;
  orderBy<const Text extends string>(text: CheckedOrder<S['row'], Text>): Pipeline<Input, Order<S, Text>, Bound, BoundSource>;
  groupBy<const Text extends string>(text: CheckedGroup<S['row'], Text>): GroupedPipeline<Input, Group<S, Text>, Bound, BoundSource>;
  on<const Source extends readonly Input[] | (() => readonly Input[])>(source: Source): BoundPipeline<Input, S, Source>;
  first(): Terminal<Input, S, Bound, 'first', BoundSource>;
  any(): Terminal<Input, S, Bound, 'any', BoundSource>;
  none(): Terminal<Input, S, Bound, 'none', BoundSource>;
}

/** A grouped state cannot execute; its select resolves groups into ordinary rows. */
export interface GroupedPipeline<Input, S extends State<unknown>, Bound extends boolean, BoundSource> {
  select<const Text extends string>(text: CheckedSelection<S['row'], Text>): Pipeline<Input, Select<S, Text>, Bound, BoundSource>;
}

/** Bound strings use the same operation and subject grammar as the registry that selected this source. */
export interface BoundPipeline<
  Input,
  S extends State<unknown> = State<Input, object, object, false, 'all', never>,
  BoundSource = readonly Input[],
  Named extends Subject = never,
> extends Omit<Pipeline<Input, S, true, BoundSource>, 'build'> {
  <const Text extends string, const Given extends object>(
    text: CheckedSourceText<S, Text, Named>,
    options: Given &
      ([Scoped<S, NoInfer<Text>, Named>] extends [never]
        ? unknown
        : keyof Scoped<S, NoInfer<Text>, Named>['select'] | keyof Scoped<S, NoInfer<Text>, Named>['where'] extends never
          ? never
          : CheckedOptions<NoInfer<Given>, Scoped<S, NoInfer<Text>, Named>, SuppliedValues<Given>>),
  ): Result<Scoped<S, Text, Named>['operation'], Scoped<S, Text, Named>, BoundSource, SuppliedValues<Given>, Given>;
  <const Text extends string>(
    text: CheckedSourceText<S, Text, Named>,
    ...options: MissingOptions<Scoped<S, Text, Named>>
  ): Result<Scoped<S, Text, Named>['operation'], Scoped<S, Text, Named>, BoundSource, object>;
  build<const Text extends string>(text: CheckedSourceText<S, Text, Named>): Prepared<Input, Scoped<S, Text, Named>, true, BoundSource>;
}
type MissingOptions<S extends State<unknown>> = [S] extends [never] ? [] : object extends Options<S, object> ? [] : [options: never];

type SuppliedValues<Given> = Given extends { select: infer Values } ? Values : object;
export type NamedPredicates<Definition> = [Definition] extends [
  {
    extras: infer Extras;
  },
]
  ? {
      [Name in ConcreteKeys<Extract<keyof Extras, string>>]: {} extends Pick<Extras, Name> ? never : Name;
    }[ConcreteKeys<Extract<keyof Extras, string>>]
  : never;
export type PipelineDefinition<Input, Extras> = Pipeline<
  Input,
  State<Input, object, object, false, 'all', NamedPredicates<{ extras: Extras }>>
>;
export type PipelineQuery<Source, Named extends Subject = never, Extras extends string = never> = BoundPipeline<
  CollectionItem<Source>,
  State<CollectionItem<Source>, object, object, false, 'all', Extras>,
  Source,
  Named
>;
type SourceOf<Definition> = Definition extends { collection: infer Source } ? Source : Definition;
type Plural<Definition, Name extends string> = Definition extends {
  plural: infer Alias extends string;
}
  ? Alias
  : `${Name}s`;
type RegistrySources<Definitions> = {
  [Name in Extract<keyof Definitions, string> as Plural<Definitions[Name], Name>]: SourceOf<Definitions[Name]>;
};
type RegistrySubject<Definitions, Name extends string> = {
  [Key in Extract<keyof Definitions, string>]: Plural<Definitions[Key], Key> extends Name ? { name: Key; plural: Name } : never;
}[Extract<keyof Definitions, string>];
type FindHeader<
  Definitions,
  Name extends string,
  Body extends string[],
  ResultOperation extends Operation,
  Prefixed extends boolean = true,
> = {
  [Key in Extract<keyof Definitions, string>]: Name extends (ResultOperation extends 'first' ? Key : Plural<Definitions[Key], Key>)
    ? {
        source: SourceOf<Definitions[Key]>;
        body: Join<Prefixed extends true ? [ResultOperation, ...Body] : Body extends [] ? ['all'] : Body>;
        extras: NamedPredicates<Definitions[Key]>;
      }
    : never;
}[Extract<keyof Definitions, string>];
type Header<Definitions, Text extends string> =
  Lex<Text> extends [infer Head extends Operation, infer Name extends string, ...infer Body extends string[]]
    ? FindHeader<Definitions, Name, Body, Head>
    : Lex<Text> extends [infer Name extends string, ...infer Body extends string[]]
      ? FindHeader<Definitions, Name, Body, 'all', false>
      : never;
type RegistryState<Definitions, Text extends string> =
  Header<Definitions, Text> extends infer Found extends {
    source: unknown;
    body: string;
    extras: string;
  }
    ? Parse<State<CollectionItem<Found['source']>, object, object, false, 'all', Found['extras']>, Found['body']>
    : never;
type RegistryHintsFor<Definitions, Tokens extends string[], ResultOperation extends Operation, Prefix extends string> = {
  [Key in Extract<keyof Definitions, string>]: (
    ResultOperation extends 'first'
      ? Key
      : Plural<Definitions[Key], Key>
  ) extends infer Name extends string
    ? Tokens extends [Name, ...infer Body extends string[]]
      ? `${Prefix}${Name} ${PipelineHints<State<CollectionItem<SourceOf<Definitions[Key]>>, object, object, false, 'all', NamedPredicates<Definitions[Key]>> & (Prefix extends '' ? object : { prefixed: true }), Body>}`
      : `${Prefix}${Name}`
    : never;
}[Extract<keyof Definitions, string>];
type RegistryHints<Definitions, Text extends string> =
  HintTokens<Text> extends [infer Head extends Operation, ...infer Rest extends string[]]
    ? RegistryHintsFor<Definitions, Rest, Head, `${Head} `>
    :
        | RegistryHintsFor<Definitions, HintTokens<Text>, 'all', ''>
        | {
            [ResultOperation in Operation]: RegistryHintsFor<Definitions, [], ResultOperation, `${ResultOperation} `>;
          }[Operation];
type CheckedRegistry<Definitions, Text extends string> =
  Single<Text> extends true
    ? ([RegistryState<Definitions, Text>] extends [never] ? never : Text) | Exclude<RegistryHints<Definitions, Text>, Text>
    : never;
type RegistryInput<Definitions, Text extends string> =
  CheckedRegistry<Definitions, Text> | (Text & ([RegistryState<Definitions, Text>] extends [never] ? never : unknown));
interface PipelineContext<Definitions> {
  <const Text extends string, const Given extends object>(
    text: RegistryInput<Definitions, Text>,
    options: Given &
      ([RegistryState<Definitions, NoInfer<Text>>] extends [never]
        ? unknown
        : keyof RegistryState<Definitions, NoInfer<Text>>['select'] | keyof RegistryState<Definitions, NoInfer<Text>>['where'] extends never
          ? never
          : CheckedOptions<NoInfer<Given>, RegistryState<Definitions, NoInfer<Text>>, SuppliedValues<Given>>),
  ): Result<
    RegistryState<Definitions, Text>['operation'],
    RegistryState<Definitions, Text>,
    Header<Definitions, Text>['source'],
    SuppliedValues<Given>,
    Given
  >;
  <const Text extends string>(
    text: RegistryInput<Definitions, Text>,
    ...options: MissingOptions<RegistryState<Definitions, Text>>
  ): Show<
    Result<RegistryState<Definitions, Text>['operation'], RegistryState<Definitions, Text>, Header<Definitions, Text>['source'], object>
  >;
}
export type PipelineRegistry<Definitions> = PipelineContext<Definitions> & {
  [Name in keyof RegistrySources<Definitions>]: PipelineQuery<
    RegistrySources<Definitions>[Name],
    RegistrySubject<Definitions, Extract<Name, string>>,
    {
      [Key in Extract<keyof Definitions, string>]: Plural<Definitions[Key], Key> extends Name ? NamedPredicates<Definitions[Key]> : never;
    }[Extract<keyof Definitions, string>]
  >;
};
