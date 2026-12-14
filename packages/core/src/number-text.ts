type Count<Digits extends string, Output extends unknown[] = []> = `${Output['length']}` extends Digits
  ? Output
  : Count<Digits, [...Output, unknown]>;
type Zeroes<Length extends unknown[], Output extends string = ''> = Length extends [unknown, ...infer Rest]
  ? Zeroes<Rest, `${Output}0`>
  : Output;
type Parts<Coefficient extends string> = Coefficient extends `${infer Whole}.${infer Fraction}` ? [Whole, Fraction] : [Coefficient, ''];
type Right<Whole extends string, Fraction extends string, Steps extends unknown[]> = Steps extends [unknown, ...infer Rest]
  ? Fraction extends `${infer Head}${infer Tail}`
    ? Right<`${Whole}${Head}`, Tail, Rest>
    : Right<`${Whole}0`, '', Rest>
  : Fraction extends ''
    ? Whole
    : `${Whole}.${Fraction}`;

type Positive<Text extends string> = Text extends `${infer Coefficient}e-${infer Exponent}`
  ? Parts<Coefficient> extends [infer Whole extends string, infer Fraction extends string]
    ? Count<Exponent> extends [unknown, ...infer Rest]
      ? `0.${Zeroes<Rest>}${Whole}${Fraction}`
      : Coefficient
    : never
  : Text extends `${infer Coefficient}e+${infer Exponent}`
    ? Parts<Coefficient> extends [infer Whole extends string, infer Fraction extends string]
      ? Right<Whole, Fraction, Count<Exponent>>
      : never
    : Text;

/** Emits the decimal grammar even when TypeScript formats the literal using scientific notation. */
export type DecimalNumber<Value extends number> = Value extends unknown
  ? number extends Value
    ? `${number}`
    : `${Value}` extends `-${infer PositiveText}`
      ? `-${Positive<PositiveText>}`
      : Positive<`${Value}`>
  : never;

type TrimZeroes<Text extends string> = Text extends `${infer Rest}0` ? TrimZeroes<Rest> : Text;
type NormalizeDecimal<Text extends string> = Text extends `${infer Whole}.${infer Fraction}`
  ? TrimZeroes<Fraction> extends infer Digits extends string
    ? Digits extends ''
      ? Whole
      : `${Whole}.${Digits}`
    : never
  : Text;
export type NormalizeNumber<Text extends string> = NormalizeDecimal<Text> extends '-0' ? '0' : NormalizeDecimal<Text>;
