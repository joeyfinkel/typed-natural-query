import type { Conditions, Suggest, Valid } from './conditions.js';

import type { ConcreteKeys, IsConcrete, Tokens } from './syntax.js';

export type Collection = readonly object[] | (() => readonly object[]);

export type CollectionItem<Source> = Source extends () => readonly (infer Item)[]
  ? Item
  : Source extends readonly (infer Item)[]
    ? Item
    : never;

type SourceOf<Definition> = Definition extends { collection: infer Source } ? Source : Definition;
type Subject<Context> = ConcreteKeys<Extract<keyof Context, string>>;
type Plural<Context, Name extends Subject<Context>> = Context[Name] extends Collection
  ? `${Name}s`
  : Context[Name] extends { plural: infer Plural extends string }
    ? Plural
    : `${Name}s`;
type GuaranteedKeys<Value, Key extends keyof Value = keyof Value> = Key extends unknown
  ? {} extends Pick<Value, Key>
    ? never
    : Key
  : never;
type Extras<Definition> = Definition extends { extras: infer Predicates }
  ? ConcreteKeys<Extract<GuaranteedKeys<Predicates>, string>>
  : never;

type InvalidDefinition<Definition> = Definition extends Collection
  ? never
  : 'plural' extends keyof Definition
    ? Definition extends { plural: infer Name extends string }
      ? true extends IsUnion<Name>
        ? Definition
        : IsConcrete<Name> extends true
          ? never
          : Definition
      : Definition
    : never;

type EffectivePlural<Definition, Name extends string> = Definition extends unknown
  ? Definition extends Collection
    ? `${Name}s`
    : Definition extends { plural: infer Plural extends string }
      ? Plural
      : `${Name}s`
  : never;

export type CheckedRegistration<Definition> = Definition extends Collection
  ? unknown
  : 'plural' extends keyof Definition
    ? Definition extends { plural: infer Name extends string }
      ? true extends IsUnion<Name>
        ? never
        : IsConcrete<Name> extends true
          ? unknown
          : never
      : never
    : unknown;

export type CheckedRegistryDefinition<Definition, Name extends string> = string extends Name
  ? unknown
  : [InvalidDefinition<Definition>] extends [never]
    ? true extends IsUnion<EffectivePlural<Definition, Name>>
      ? never
      : Name extends 'collection'
        ? [Extract<Definition, Collection>] extends [never]
          ? unknown
          : never
        : unknown
    : never;

/** Finite subject/operation headers. CheckedQuery validates the supplied filter expression lazily. */
export type QueryExpression<Context> = {
  [Name in Subject<Context>]: Plural<Context, Name> | `first ${Name}` | `any ${Plural<Context, Name>}` | `no ${Plural<Context, Name>}`;
}[Subject<Context>];

type AfterSubject<Item, Predicates extends string, Rest extends string[], Prefix extends string> = Rest extends []
  ? Valid<{}>
  : Rest extends ['']
    ? Valid<{}> | Suggest<`${Prefix}where`>
    : Rest extends [infer Head extends string, ...infer Tail extends string[]]
      ? Head extends 'where'
        ? Conditions<Item, Predicates, Tail, `${Prefix}where `>
        : Tail extends []
          ? Suggest<`${Prefix}where`>
          : never
      : never;

type Header<
  Item,
  Predicates extends string,
  Expected extends string[],
  Rest extends string[],
  Prefix extends string = '',
> = Expected extends [infer Head extends string, ...infer Tail extends string[]]
  ? Rest extends [infer Given extends string, ...infer Remaining extends string[]]
    ? Given extends Head
      ? Header<Item, Predicates, Tail, Remaining, `${Prefix}${Given} `>
      : Remaining extends []
        ? Suggest<`${Prefix}${Head}`>
        : never
    : Suggest<`${Prefix}${Head}`>
  : AfterSubject<Item, Predicates, Rest, Prefix>;

type Analysis<Context, Input extends string> =
  Tokens<Input> extends infer Words extends string[]
    ? {
        [Name in Subject<Context>]: {
          [Expression in Plural<Context, Name> | `first ${Name}` | `any ${Plural<Context, Name>}` | `no ${Plural<Context, Name>}`]: Header<
            CollectionItem<SourceOf<Context[Name]>>,
            Extras<Context[Name]>,
            Tokens<Expression>,
            Words
          >;
        }[Plural<Context, Name> | `first ${Name}` | `any ${Plural<Context, Name>}` | `no ${Plural<Context, Name>}`];
      }[Subject<Context>]
    : never;

type Suggestions<Result> = Result extends Suggest<infer Text> ? Text : never;
type Accepted<Result> = Extract<Result, Valid<unknown>>;
type IsUnion<Input, Whole = Input> = Input extends Whole ? ([Whole] extends [Input] ? false : true) : never;

/** Completes the current word while checking every previous word. Incomplete queries remain invalid calls. */
export type CheckedQuery<Context, Input extends string> =
  true extends IsUnion<Input>
    ? never
    : Input extends unknown
      ? string extends Input
        ? never
        : ([Accepted<Analysis<Context, Input>>] extends [never] ? never : Input) | Exclude<Suggestions<Analysis<Context, Input>>, Input>
      : never;

export type QueryParameters<Context, Input extends string> = [Accepted<Analysis<Context, Input>>] extends [never]
  ? {}
  : Accepted<Analysis<Context, Input>> extends Valid<infer Parameters>
    ? Parameters
    : {};

type KeysOfUnion<Value> = Value extends unknown ? keyof Value : never;
type RequiredKeys<Value> = { [Key in keyof Value]-?: {} extends Pick<Value, Key> ? never : Key }[keyof Value];

export type QueryArguments<Context, Input extends string, Given extends object> = keyof QueryParameters<Context, Input> extends never
  ? []
  : RequiredKeys<QueryParameters<Context, Input>> extends never
    ? [
        parameters?: Given &
          QueryParameters<Context, Input> &
          Record<Exclude<KeysOfUnion<Given>, keyof QueryParameters<Context, Input>>, never>,
      ]
    : [
        parameters: Given &
          QueryParameters<Context, Input> &
          Record<Exclude<KeysOfUnion<Given>, keyof QueryParameters<Context, Input>>, never>,
      ];

type QueryHead<Words extends string[]> = Words extends [infer Head extends string, ...infer Tail extends string[]]
  ? Head extends 'first' | 'any' | 'no'
    ? Tail extends [infer Name extends string, ...string[]]
      ? `${Head} ${Name}`
      : never
    : Head
  : never;

export type QueryResult<Context, Expression extends string> = Expression extends unknown
  ? [Tokens<Expression>] extends [never]
    ? never
    : {
        [Name in Subject<Context>]: QueryHead<Tokens<Expression>> extends `first ${Name}`
          ? CollectionItem<SourceOf<Context[Name]>> | undefined
          : QueryHead<Tokens<Expression>> extends `any ${Plural<Context, Name>}` | `no ${Plural<Context, Name>}`
            ? boolean
            : QueryHead<Tokens<Expression>> extends Plural<Context, Name>
              ? CollectionItem<SourceOf<Context[Name]>>[]
              : never;
      }[Subject<Context>]
  : never;
