import type { Decode, IsIdentifier, Space } from '../types/syntax.js';

/** Proposed pipeline quoting: double-quoted identifiers with backslash escapes. */
export type Identifier<Text extends string> = Text extends `"${infer Name}"`
  ? Decode<Name>
  : Text extends
        | 'select'
        | 'where'
        | 'order'
        | 'by'
        | 'group'
        | 'as'
        | 'and'
        | 'or'
        | 'nulls'
        | 'first'
        | 'any'
        | 'none'
        | 'all'
        | 'true'
        | 'false'
        | 'null'
        | 'undefined'
    ? never
    : IsIdentifier<Text> extends true
      ? Text
      : never;

type Push<Tokens extends string[], Word extends string> = Word extends '' ? Tokens : [...Tokens, Word];

/** Tokenizes the opt-in pipeline grammar independently of natural queries. */
export type Lex<
  Text extends string,
  Tokens extends string[] = [],
  Word extends string = '',
  Quoted extends '' | '"' | "'" = '',
> = string extends Text
  ? never
  : Text extends `${infer Head}${infer Tail}`
    ? Quoted extends '"' | "'"
      ? Head extends '\\'
        ? Tail extends `${infer Escaped}${infer Rest}`
          ? Lex<Rest, Tokens, `${Word}\\${Escaped}`, Quoted>
          : never
        : Head extends Quoted
          ? Lex<Tail, [...Tokens, `${Word}${Head}`]>
          : Lex<Tail, Tokens, `${Word}${Head}`, Quoted>
      : Head extends Space
        ? Lex<Tail, Push<Tokens, Word>>
        : Head extends ',' | '=' | '>' | '(' | ')'
          ? Lex<Tail, [...Push<Tokens, Word>, Head]>
          : Head extends '"' | "'"
            ? Word extends ''
              ? Lex<Tail, Tokens, Head, Head>
              : never
            : Lex<Tail, Tokens, `${Word}${Head}`>
    : Quoted extends '"' | "'"
      ? never
      : Push<Tokens, Word>;
