import type { ConcreteKeys, Decode, IsIdentifier, IsNumber, Space } from '../types/syntax.js';

import type { CollectionItem } from '../types/query.js';

import type { Identifier, Lex } from './syntax.js';

import type { Operation } from './parse.js';

import type { Show } from '../types/utils.js';

/** State and parameter inference for the experimental pipeline grammar. */
declare const parameter: unique symbol;

type Parameter<Name extends string> = { readonly [parameter]: Name };
type Scalar = string | number | boolean | null | undefined;
type Resolve<Value, Values> = Value extends Parameter<infer Name> ? (Name extends keyof Values ? Values[Name] : never) : Value;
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
type NumericField<Row> = {
  [Key in Field<Row>]: Row[Key] extends number | Parameter<string> ? Key : never;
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
            ? Text extends `${infer Value extends number}`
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
        : Given extends Row[Key] | (Row[Key] extends Parameter<string> ? Scalar : never)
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
              : Operator extends '='
                ? true
                : Operator extends '>'
                  ? Row[Identifier<Key>] extends number | Parameter<string>
                    ? true
                    : false
                  : false
            : false
        : false
    : false;
type ValidWhere<S extends State<unknown>, Text extends string> = Text extends S['extras'] | `not ${S['extras']}`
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

type CheckedWhere<S extends State<unknown>, Text extends string> =
  ValidWhere<S, Text> extends true
    ? Text
    : Exclude<S['extras'] | `not ${S['extras']}` | EqualityHints<S['row']> | `${Spelling<NumericField<S['row']>>} > $`, Text>;
type Entry<Row, Tokens extends string[]> = Tokens extends [infer Value extends string, 'as', infer Alias extends string]
  ? [Identifier<Alias>] extends [never]
    ? never
    : Value extends `$${string}`
      ? Value extends `${string}?`
        ? never
        : [ParameterName<Value>] extends [never]
          ? never
          : Record<Identifier<Alias>, Parameter<ParameterName<Value>>>
      : [Literal<Value>] extends [never]
        ? [Identifier<Value>] extends [never]
          ? never
          : Identifier<Value> extends infer Key extends keyof Row
            ? Record<Identifier<Alias>, Row[Key]>
            : never
        : Literal<Value> extends { value: infer Given }
          ? Record<Identifier<Alias>, Given>
          : never
  : Tokens extends [infer Key extends string]
    ? [Identifier<Key>] extends [never]
      ? never
      : Identifier<Key> extends infer Name extends keyof Row
        ? Record<Name, Row[Name]>
        : never
    : never;
type Project<Row, Tokens extends string[], Current extends string[] = [], Accumulated = object> = Tokens extends [
  infer Head extends string,
  ...infer Tail extends string[],
]
  ? Head extends ','
    ? MergeEntry<Row, Current, Accumulated> extends infer Next
      ? [Next] extends [never]
        ? never
        : Project<Row, Tail, [], Next>
      : never
    : Project<Row, Tail, [...Current, Head], Accumulated>
  : MergeEntry<Row, Current, Accumulated>;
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
type Projection<Row, Text extends string> = Row extends unknown ? ProjectMember<Row, Text> : never;

type Join<Tokens extends string[], Text extends string = ''> = Tokens extends [infer Head extends string, ...infer Rest extends string[]]
  ? Join<Rest, Head extends ',' ? `${Text},` : Text extends '' ? Head : `${Text} ${Head}`>
  : Text;

type SelectionEnd<Row, Tokens extends string[], Used> = Tokens extends []
  ? Spelling<Exclude<Field<Row>, keyof Used>>
  : Tokens extends [infer Value extends string]
    ?
        | Spelling<Exclude<Field<Row>, keyof Used>>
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
      ? never
      : `${Join<Tokens>},`;

type SelectionHints<
  Row,
  Tokens extends string[],
  Current extends string[] = [],
  Used = object,
  Prefix extends string = '',
> = Tokens extends [infer Head extends string, ...infer Rest extends string[]]
  ? Head extends ','
    ? MergeEntry<Row, Current, Used> extends infer Next
      ? [Next] extends [never]
        ? never
        : SelectionHints<Row, Rest, [], Next, `${Prefix}${Join<Current>}, `>
      : never
    : SelectionHints<Row, Rest, [...Current, Head], Used, Prefix>
  : `${Prefix}${SelectionEnd<Row, Current, Used>}`;

type CheckedSelection<Row, Text extends string> =
  Single<Text> extends true
    ? ([Projection<Row, Text>] extends [never] ? never : Text) | Exclude<SelectionHints<Row, Lex<Text>>, Text>
    : never;
type ProjectionParameters<Row> = {
  [Key in keyof Row as Row[Key] extends Parameter<infer Name> ? Name : never]: Scalar;
};
type Requirement<Value, Expected> = Value extends Parameter<infer Name> ? Record<Name, Expected> : object;
type Constraints<Row, Text extends string> =
  Lex<Text> extends [infer Key extends string, '>', string]
    ? Identifier<Key> extends keyof Row
      ? Requirement<Row[Identifier<Key>], number>
      : object
    : Lex<Text> extends [infer Key extends string, '=', infer Right extends string]
      ? Identifier<Key> extends keyof Row
        ? Literal<Right> extends { value: infer Given }
          ? Requirement<Row[Identifier<Key>], Given>
          : object
        : object
      : object;
type Filter<Row, Text extends string> =
  Lex<Text> extends [infer Key extends string, infer Operator, infer Name extends string]
    ? Identifier<Key> extends keyof Row
      ? Name extends `${string}?`
        ? {
            [ParameterKey in ParameterName<Name>]?: (Operator extends '>' ? number : Row[Identifier<Key>]) | undefined;
          }
        : Record<ParameterName<Name>, Operator extends '>' ? number : Row[Identifier<Key>]>
      : object
    : object;
type State<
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
};

type Select<S extends State<unknown>, Text extends string> = State<
  Projection<S['row'], Text>,
  S['select'] & ProjectionParameters<Projection<S['row'], Text>>,
  S['where'],
  true,
  S['operation'],
  never
> &
  History<S, ['select', Text]>;
type NarrowEquality<Row, Key extends PropertyKey, Value> = Row extends unknown
  ? Key extends keyof Row
    ? Row[Key] extends Parameter<string>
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

type Where<S extends State<unknown>, Text extends string> = State<
  NarrowWhere<S['row'], Text>,
  S['select'] & Constraints<S['row'], Text>,
  S['where'] & Filter<S['row'], Text>,
  S['projected'],
  S['operation'],
  S['extras']
> &
  History<S, ['where', Text]>;
type Stage<S extends State<unknown>, Text extends string> = Text extends `select ${infer Body}`
  ? [Projection<S['row'], Body>] extends [never]
    ? never
    : Select<S, Body>
  : Text extends `where ${infer Body}`
    ? ValidWhere<S, Body> extends true
      ? Where<S, Body>
      : never
    : never;
type Scan<S extends State<unknown>, Tokens extends string[], Current extends string = ''> = Tokens extends [
  infer Word extends string,
  ...infer Rest extends string[],
]
  ? Word extends 'select' | 'where'
    ? Current extends ''
      ? Scan<S, Rest, Word>
      : Scan<Stage<S, Current>, Rest, Word>
    : Scan<S, Rest, `${Current} ${Word}`>
  : Stage<S, Current>;
type WithOperation<S extends State<unknown>, ResultOperation extends Operation> = State<
  S['row'],
  S['select'],
  S['where'],
  S['projected'],
  ResultOperation,
  S['extras']
> &
  Pick<S, Extract<keyof S, 'history'>>;
type ParseTokens<S extends State<unknown>, Tokens extends string[]> = Tokens extends [
  infer Head extends Operation,
  ...infer Body extends string[],
]
  ? Body extends []
    ? WithOperation<S, Head>
    : Scan<WithOperation<S, Head>, Body>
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
    : 'select' | 'where';

/** Walk completed stages before offering suggestions against the vocabulary at the cursor. */
type PipelineHints<
  S extends State<unknown>,
  Tokens extends string[],
  Current extends string[] = [],
  Prefix extends string = '',
> = Tokens extends [infer Head extends string, ...infer Rest extends string[]]
  ? Head extends 'select' | 'where'
    ? Current extends []
      ? PipelineHints<S, Rest, [Head], Prefix>
      : [Stage<S, Join<Current>>] extends [never]
        ? never
        : PipelineHints<Stage<S, Join<Current>>, Rest, [Head], `${Prefix}${Join<Current>} `>
    : PipelineHints<S, Rest, [...Current, Head], Prefix>
  :
      | `${Prefix}${StageHints<S, Current>}`
      | ([Stage<S, Join<Current>>] extends [never] ? never : `${Prefix}${Join<Current>} ${'select' | 'where'}`);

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
      ? `${Head} ${Name} ${PipelineHints<S, Body>}`
      : `${Head} ${PipelineHints<S, Rest>}`
    : `${Head} ${PipelineHints<S, Rest>}`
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
type Options<S extends State<unknown>, Values> = (keyof S['select'] extends never
  ? object
  : { select: Exact<Values, S['select']> & S['select'] }) &
  WhereOptions<Output<S['where'], Values>>;
type CheckedOptions<Given, S extends State<unknown>, Values> = Exact<Given, Options<S, Values>> &
  Options<S, Values> &
  (Given extends { where: infer Where } ? { where: Exact<Where, Output<S['where'], Values>> } : object);
type Arguments<S extends State<unknown>, Bound extends boolean, Source, Values, Given> = [
  ...source: Bound extends true ? [] : [source: Source],
  ...options: keyof S['select'] | keyof S['where'] extends never
    ? []
    : object extends Options<S, Values>
      ? [options?: CheckedOptions<Given, S, Values>]
      : [options: CheckedOptions<Given, S, Values>],
];
type ParameterEquality<Row, Text extends string, Given> =
  Lex<Text> extends [infer Key extends string, '=', infer Right extends string]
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
                  : NarrowEquality<Row, Identifier<Key>, Where[Name]>
                : NarrowEquality<Row, Identifier<Key>, Where[Name]>
            : Row
          : Row
      : Row
    : Row;

/** Replay type transformations with execution values, preserving stage order and projected aliases. */
type ExecutionRow<Row, Steps extends unknown[], Values, Given> = Steps extends [infer Step, ...infer Rest]
  ? Step extends ['select', infer Text extends string]
    ? ExecutionRow<Output<Projection<Row, Text>, Values>, Rest, Values, Given>
    : Step extends ['where', infer Text extends string]
      ? ExecutionRow<ParameterEquality<Row, Text, Given>, Rest, Values, Given>
      : never
  : Row;

type ResolvedRow<S extends State<unknown>, Values, Given> = S extends { history: [infer Row, ...infer Steps] }
  ? ExecutionRow<Row, Steps, Values, Given>
  : S['row'];

type Rows<S extends State<unknown>, Source, Values, Given> = S['projected'] extends true
  ? Show<Output<ResolvedRow<S, Values, Given>, Values>>[]
  : Show<CollectionItem<Source> & ResolvedRow<S, Values, Given>>[];
type Result<Operation, S extends State<unknown>, Source, Values, Given = object> = Operation extends 'any' | 'none'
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
  Runner<Input, S, Bound, Operation, BoundSource>;

export interface Pipeline<
  Input,
  S extends State<unknown> = State<Input, object, object, false, 'all', never>,
  Bound extends boolean = false,
  BoundSource = readonly Input[],
> extends Runner<Input, S, Bound, S['operation'], BoundSource>,
    Execute<Input, S, Bound, S['operation'], BoundSource> {
  <const Text extends string>(text: CheckedText<S, Text>): Pipeline<Input, Parse<S, Text>, Bound, BoundSource>;
  build<const Text extends string>(text: CheckedText<S, Text>): Pipeline<Input, Parse<S, Text>, Bound, BoundSource>;
  select<const Text extends string>(text: CheckedSelection<S['row'], Text>): Pipeline<Input, Select<S, Text>, Bound, BoundSource>;
  where<const Text extends string>(text: CheckedWhere<S, Text>): Pipeline<Input, Where<S, Text>, Bound, BoundSource>;
  on<const Source extends readonly Input[] | (() => readonly Input[])>(source: Source): BoundPipeline<Input, S, Source>;
  first(): Terminal<Input, S, Bound, 'first', BoundSource>;
  any(): Terminal<Input, S, Bound, 'any', BoundSource>;
  none(): Terminal<Input, S, Bound, 'none', BoundSource>;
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
  build<const Text extends string>(text: CheckedSourceText<S, Text, Named>): Pipeline<Input, Scoped<S, Text, Named>, true, BoundSource>;
}
type MissingOptions<S extends State<unknown>> = [S] extends [never] ? [] : object extends Options<S, object> ? [] : [options: never];

type SuppliedValues<Given> = Given extends { select: infer Values } ? Values : object;
export type NamedPredicates<Definition> = Definition extends {
  extras: infer Extras;
}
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
type FindHeader<Definitions, Name extends string, Body extends string[], ResultOperation extends Operation> = {
  [Key in Extract<keyof Definitions, string>]: Name extends (ResultOperation extends 'first' ? Key : Plural<Definitions[Key], Key>)
    ? {
        source: SourceOf<Definitions[Key]>;
        body: Join<[ResultOperation, ...Body]>;
        extras: NamedPredicates<Definitions[Key]>;
      }
    : never;
}[Extract<keyof Definitions, string>];
type Header<Definitions, Text extends string> =
  Lex<Text> extends [infer Head extends Operation, infer Name extends string, ...infer Body extends string[]]
    ? FindHeader<Definitions, Name, Body, Head>
    : Lex<Text> extends [infer Name extends string, ...infer Body extends string[]]
      ? FindHeader<Definitions, Name, Body, 'all'>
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
      ? `${Prefix}${Name} ${PipelineHints<State<CollectionItem<SourceOf<Definitions[Key]>>, object, object, false, 'all', NamedPredicates<Definitions[Key]>>, Body>}`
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
