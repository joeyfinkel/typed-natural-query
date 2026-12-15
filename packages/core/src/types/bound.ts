import type { IsConcrete, Space } from './syntax.js';

import type { CheckedQuery, CheckedRegistryDefinition, Collection, QueryArguments, QueryParameters, QueryResult } from './query.js';

import type { PreparedQuery, BoundPreparedSource } from '../builder/types.js';

export type QueryStart = 'where' | 'all' | 'first' | 'any' | 'none';
type TrimStart<Text extends string> = Text extends `${Space}${infer Rest}` ? TrimStart<Rest> : Text;
type SourceOf<Definition> = Definition extends { collection: infer Source } ? Source : Definition;
type Context<Definition> = {
  source: {
    collection: SourceOf<Definition>;
    extras: Definition extends { extras: infer Extras } ? Extras : {};
  };
};

type Named<Input extends string> =
  TrimStart<Input> extends infer Text extends string
    ? Text extends 'all'
      ? 'sources'
      : Text extends `all${Space}${infer Tail}`
        ? `sources ${Tail}`
        : Text extends 'first'
          ? 'first source'
          : Text extends `first${Space}${infer Tail}`
            ? `first source ${Tail}`
            : Text extends 'any'
              ? 'any sources'
              : Text extends `any${Space}${infer Tail}`
                ? `any sources ${Tail}`
                : Text extends 'none'
                  ? 'no sources'
                  : Text extends `none${Space}${infer Tail}`
                    ? `no sources ${Tail}`
                    : `sources ${Text}`
    : never;

type WithoutSubject<Input extends string, Text extends string> = Text extends `first source${infer Tail}`
  ? `first${Tail}`
  : Text extends `any sources${infer Tail}`
    ? `any${Tail}`
    : Text extends `no sources${infer Tail}`
      ? `none${Tail}`
      : Text extends `sources ${infer Tail}`
        ? TrimStart<Input> extends `all${Space}${string}`
          ? `all ${Tail}`
          : Tail
        : Text extends 'sources'
          ? 'all'
          : never;
type IsUnion<Input, Whole = Input> = Input extends Whole ? ([Whole] extends [Input] ? false : true) : never;

/** Retains incremental grammar checking after selecting a source outside the string. */
export type CheckedBoundQuery<Definition, Input extends string> =
  true extends IsUnion<Input>
    ? never
    : IsConcrete<Input> extends true
      ? TrimStart<Input> extends `${string}${Space}${string}` | QueryStart
        ?
            | (Named<Input> extends CheckedQuery<Context<Definition>, Named<Input>> ? Input : never)
            | Exclude<WithoutSubject<Input, CheckedQuery<Context<Definition>, Named<Input>>>, Input>
        : QueryStart
      : never;

export type BoundParameters<Definition, Input extends string> = QueryParameters<Context<Definition>, Named<Input>>;
export type BoundResult<Definition, Input extends string> = Input extends unknown ? QueryResult<Context<Definition>, Named<Input>> : never;

export interface BoundQuery<Definition, ResultDefinition = Definition> {
  /**
   * Prepare a fixed result operation with reusable conditions for this selected source.
   * @param expression - Complete source-free query to refine or execute later.
   */
  build<const Input extends string>(
    expression: CheckedBoundQuery<Definition, Input>,
  ): PreparedQuery<Definition, Input, BoundPreparedSource<ResultDefinition>>;
  /**
   * Evaluate a source-free query against the bound collection.
   * @param expression - A checked query starting with where, all, first, any, or none.
   * @param args - The parameter object referenced by the expression; omit it when all parameters are optional or absent.
   * @returns Matching items, the first match or undefined, or a boolean according to the operation.
   */
  <const Input extends string, const Given extends object>(
    expression: CheckedBoundQuery<Definition, Input>,
    ...args: QueryArguments<Context<Definition>, Named<NoInfer<Input>>, Given>
  ): BoundResult<ResultDefinition, Input>;
}

/** The registered query remains callable with an explicit subject. */
export interface ContextQuery<Definitions> {
  /**
   * Evaluate a query naming a registered source.
   * @param expression - A checked query with a registered subject and optional conditions.
   * @param args - The parameter object referenced by the expression; omit it when all parameters are optional or absent.
   * @returns Matching items, the first match or undefined, or a boolean according to the operation.
   */
  <const Input extends string, const Given extends object>(
    expression: CheckedQuery<Definitions, Input>,
    ...args: QueryArguments<Definitions, NoInfer<Input>, Given>
  ): QueryResult<Definitions, Input>;
}

type Plural<Definition, Name extends string> = Definition extends Collection
  ? `${Name}s`
  : Definition extends { plural: infer Plural extends string }
    ? Plural
    : `${Name}s`;
type ConfiguredCollection<Definitions> = Definitions extends unknown
  ? 'collection' extends keyof Definitions
    ? Extract<Definitions['collection'], Collection>
    : never
  : never;

export type QueryRegistry<Definitions> = [ConfiguredCollection<Definitions>] extends [never]
  ? ContextQuery<Definitions> & {
      [Name in Extract<keyof Definitions, string> as IsConcrete<Name> extends true
        ? [CheckedRegistryDefinition<Definitions[Name], Name>] extends [never]
          ? never
          : Plural<Definitions[Name], Name>
        : never]: BoundQuery<Definitions[Name]>;
    }
  : unknown;
