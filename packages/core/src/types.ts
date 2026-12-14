export type Collection = readonly object[] | (() => readonly object[]);

export type CollectionItem<Source> = Source extends () => readonly (infer Item)[]
  ? Item
  : Source extends readonly (infer Item)[]
    ? Item
    : never;

type SourceOf<Definition> = Definition extends { collection: infer Source } ? Source : Definition;
type Subject<Context> = string extends keyof Context ? never : Extract<keyof Context, string>;
type Plural<Context, Name extends Subject<Context>> = Context[Name] extends { plural: infer Name extends string } ? Name : `${Name}s`;

export type CheckedRegistration<Definition> = Definition extends { plural: infer Name extends string }
  ? string extends Name
    ? never
    : unknown
  : unknown;

export type QueryExpression<Context> = {
  [Name in Subject<Context>]: Plural<Context, Name> | `first ${Name}` | `any ${Plural<Context, Name>}` | `no ${Plural<Context, Name>}`;
}[Subject<Context>];

type FirstWord<Value extends string> = Value extends `${infer Head} ${string}` ? Head : Value;
type Suggestions<Allowed extends string, Input extends string> = Input extends `${infer Head} ${infer Rest}`
  ? `${Head} ${Suggestions<Allowed extends `${Head} ${infer Tail}` ? Tail : never, Rest>}`
  : FirstWord<Allowed>;

/** Completes the current word while checking every previous word. Incomplete queries remain invalid calls. */
export type CheckedQuery<Context, Input extends string> = string extends Input
  ? never
  : Input extends QueryExpression<Context>
    ? Input
    : Input extends Suggestions<QueryExpression<Context>, Input>
      ? never
      : Suggestions<QueryExpression<Context>, Input>;

export type QueryResult<Context, Expression extends string> = {
  [Name in Subject<Context>]: Expression extends `first ${Name}`
    ? CollectionItem<SourceOf<Context[Name]>> | undefined
    : Expression extends `any ${Plural<Context, Name>}` | `no ${Plural<Context, Name>}`
      ? boolean
      : Expression extends Plural<Context, Name>
        ? CollectionItem<SourceOf<Context[Name]>>[]
        : never;
}[Subject<Context>];
