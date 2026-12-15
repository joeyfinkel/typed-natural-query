import type { BoundParameters, BoundResult, CheckedBoundQuery } from '../types/bound.js';

import type { Collection, CollectionItem, ParameterArguments } from '../types/query.js';

import type { Space } from '../types/syntax.js';

import type { ParsedQuery } from '../runtime/parse.js';

export type DefinitionSource<Definition> = Definition extends { collection: infer Source } ? Source : Definition;
type Item<Definition> = Extract<CollectionItem<DefinitionSource<Definition>>, object>;
export type PreparedCollection<Definition> = readonly Item<Definition>[] | (() => readonly Item<Definition>[]);
export type BoundPreparedSource<Definition> = Extract<DefinitionSource<Definition>, Collection>;

type TrimStart<Text extends string> = Text extends `${Space}${infer Rest}` ? TrimStart<Rest> : Text;
type TrimEnd<Text extends string> = Text extends `${infer Rest}${Space}` ? TrimEnd<Rest> : Text;
export type AppendExpression<Base extends string, Extension extends string> = `${TrimEnd<Base>} ${TrimStart<Extension>}`;
type RefinementPrefix<Base extends string> = TrimStart<TrimEnd<Base>>;

type ExtensionSuggestions<Definition, Base extends string, Input extends string> =
  CheckedBoundQuery<Definition, `${RefinementPrefix<Base>} ${Input}`> extends infer Checked extends string
    ? Checked extends `${RefinementPrefix<Base>} ${infer Tail}`
      ? Tail
      : never
    : never;

/** Checks the complete accumulated query so earlier parameters and conditions remain authoritative. */
export type CheckedExtension<Definition, Base extends string, Input extends string> =
  | ([TrimStart<Input>] extends ['']
      ? never
      : `${RefinementPrefix<Base>} ${Input}` extends CheckedBoundQuery<Definition, `${RefinementPrefix<Base>} ${Input}`>
        ? Input
        : never)
  | Exclude<ExtensionSuggestions<Definition, Base, Input>, Input>;

type ExecuteArguments<
  Definition,
  Expression extends string,
  BoundSource,
  Source extends PreparedCollection<Definition>,
  Given extends object,
> = [BoundSource] extends [never]
  ? [collection: Source, ...parameters: ParameterArguments<BoundParameters<Definition, Expression>, Given>]
  : ParameterArguments<BoundParameters<Definition, Expression>, Given>;

type ExecuteResult<Expression extends string, BoundSource, Source> = BoundResult<
  { collection: [BoundSource] extends [never] ? Source : BoundSource },
  Expression
>;

/** A callable prepared query: refine with a string or execute against data. */
export interface PreparedQuery<Definition, Expression extends string, BoundSource = never> {
  /**
   * Return a new query with additional conditions, preserving this query and its result operation.
   * @param extension - An and clause, or a where clause when the base query has no conditions.
   */
  <const Extension extends string>(
    extension: CheckedExtension<Definition, Expression, Extension>,
  ): PreparedQuery<Definition, AppendExpression<Expression, Extension>, BoundSource>;

  /**
   * Execute the prepared expression without changing it.
   * @param args - Collection and referenced parameters for a reusable definition; bound queries accept only their parameter object.
   */
  <const Source extends PreparedCollection<Definition>, const Given extends object>(
    ...args: ExecuteArguments<Definition, Expression, BoundSource, Source, Given>
  ): ExecuteResult<Expression, BoundSource, Source>;
}

export type PreparedRunner = (query: Omit<ParsedQuery, 'source'>, expression: string, args: unknown[]) => unknown;
