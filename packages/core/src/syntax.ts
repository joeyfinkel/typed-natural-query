export type Space = ' ' | '\t' | '\n' | '\r';
/** Index-signature patterns admit an empty record; concrete literal keys require their property. */
export type IsConcrete<Text extends string> = Text extends unknown ? ({} extends Record<Text, unknown> ? false : true) : never;
export type ConcreteKeys<Keys extends string> = Keys extends unknown ? (IsConcrete<Keys> extends true ? Keys : never) : never;
type Letter =
  | 'a'
  | 'b'
  | 'c'
  | 'd'
  | 'e'
  | 'f'
  | 'g'
  | 'h'
  | 'i'
  | 'j'
  | 'k'
  | 'l'
  | 'm'
  | 'n'
  | 'o'
  | 'p'
  | 'q'
  | 'r'
  | 's'
  | 't'
  | 'u'
  | 'v'
  | 'w'
  | 'x'
  | 'y'
  | 'z';
type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
type Initial = Letter | Uppercase<Letter> | '_';
type IdentifierTail<Text extends string> = Text extends ''
  ? true
  : Text extends `${Initial | Digit}${infer Rest}`
    ? IdentifierTail<Rest>
    : false;
export type IsIdentifier<Text extends string> = Text extends `${Initial}${infer Rest}` ? IdentifierTail<Rest> : false;

type Escape<Character extends string> = Character extends 'n'
  ? '\n'
  : Character extends 'r'
    ? '\r'
    : Character extends 't'
      ? '\t'
      : Character;
export type Decode<Text extends string> = Text extends `${infer Head}\\${infer Character}${infer Rest}`
  ? Character extends '\\' | '"' | "'" | 'n' | 'r' | 't'
    ? `${Head}${Escape<Character>}${Decode<Rest>}`
    : never
  : Text;

/** Tokenizes without splitting quoted values; a trailing empty token records the next-word cursor state. */
export type Tokens<Text extends string, Word extends string = '', Output extends string[] = [], Quote extends string = ''> =
  IsConcrete<Text> extends true ? ScanTokens<Text, Word, Output, Quote> : never;

type ScanTokens<
  Text extends string,
  Word extends string,
  Output extends string[],
  Quote extends string,
> = Text extends `${infer Head}${infer Rest}`
  ? Quote extends ''
    ? Head extends Space
      ? ScanTokens<Rest, '', Word extends '' ? Output : [...Output, Word], ''>
      : Head extends '"' | "'"
        ? Word extends ''
          ? ScanTokens<Rest, Head, Output, Head>
          : never
        : ScanTokens<Rest, `${Word}${Head}`, Output, ''>
    : Head extends '\\'
      ? Rest extends `${infer Escaped}${infer Tail}`
        ? ScanTokens<Tail, `${Word}\\${Escaped}`, Output, Quote>
        : never
      : Head extends Quote
        ? Rest extends ''
          ? [...Output, `${Word}${Head}`]
          : Rest extends `${Space}${infer Tail}`
            ? ScanTokens<Tail, '', [...Output, `${Word}${Head}`], ''>
            : never
        : ScanTokens<Rest, `${Word}${Head}`, Output, Quote>
  : Quote extends ''
    ? [...Output, Word]
    : never;

type Digits<Text extends string> = Text extends '' ? true : Text extends `${Digit}${infer Rest}` ? Digits<Rest> : false;
type Integer<Text extends string> = Text extends '0' ? true : Text extends `${Exclude<Digit, '0'>}${infer Rest}` ? Digits<Rest> : false;
type UnsignedNumber<Text extends string> = Text extends `${infer Whole}.${infer Fraction}`
  ? Integer<Whole> extends true
    ? Fraction extends ''
      ? false
      : Digits<Fraction>
    : false
  : Integer<Text>;
export type IsNumber<Text extends string> = Text extends `-${infer Rest}` ? UnsignedNumber<Rest> : UnsignedNumber<Text>;

type TrimZeroes<Text extends string> = Text extends `${infer Rest}0` ? TrimZeroes<Rest> : Text;
type NormalizeDecimal<Text extends string> = Text extends `${infer Whole}.${infer Fraction}`
  ? TrimZeroes<Fraction> extends infer Digits extends string
    ? Digits extends ''
      ? Whole
      : `${Whole}.${Digits}`
    : never
  : Text;
type NormalizeNumber<Text extends string> = NormalizeDecimal<Text> extends '-0' ? '0' : NormalizeDecimal<Text>;

export type Reserved =
  | 'where'
  | 'and'
  | 'not'
  | 'is'
  | 'contains'
  | 'starts'
  | 'ends'
  | 'with'
  | 'does'
  | 'contain'
  | 'greater'
  | 'less'
  | 'than'
  | 'at'
  | 'least'
  | 'most'
  | 'empty'
  | 'null'
  | 'undefined'
  | 'first'
  | 'any'
  | 'no';
export type Literal<Text extends string> = Text extends `"${infer Value}"` | `'${infer Value}'`
  ? Decode<Value>
  : Text extends 'true'
    ? true
    : Text extends 'false'
      ? false
      : IsNumber<Text> extends true
        ? NormalizeNumber<Text> extends `${infer Value extends number}`
          ? Value
          : never
        : Text extends `${Digit}${string}` | `-${Digit}${string}`
          ? never
          : Text extends Reserved | '' | `$${string}` | `${string}.${string}`
            ? never
            : Text extends `${string}${Space}${string}`
              ? never
              : Text;
