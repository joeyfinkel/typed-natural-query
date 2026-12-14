---

title: Match fields and values
description: Choose field operators, quote text, and handle absent values deliberately.
order: 40
---

Choose an operator that fits the field type. This language reference uses example field names; replace them with fields from your own collection.

## Field operators

| Field type              | Operators                                                      | Example condition         |
| ----------------------- | -------------------------------------------------------------- | ------------------------- |
| String, number, boolean | `is`, `is not`                                                 | `stock is not 0`          |
| String                  | `contains`, `starts with`, `ends with`                         | `name starts with Studio` |
| Number                  | `is greater than`, `is less than`, `is at least`, `is at most` | `price is at most 150`    |
| Primitive array         | `contains`, `does not contain`                                 | `tags contains audio`     |
| Array                   | `is empty`, `is not empty`                                     | `tags is not empty`       |
| Nullable field          | `is null`, `is not null`                                       | `discount is null`        |
| Optional field          | `is undefined`, `is not undefined`                             | `discount is undefined`   |

Value comparisons, including negative comparisons, do not match null or missing values. Absence checks distinguish `null` from `undefined`.

## Literal values

Strings may be bare or quoted with either quote style. Quote values with spaces, reserved words, or dots. Quoted text supports escaped quotes, backslashes, and `\n`, `\r`, and `\t`. Booleans are `true` and `false`. Numbers use finite decimal syntax with an optional minus; exponents and a leading plus are unsupported.

Names and keywords are case-sensitive. Repeated and surrounding whitespace is accepted. `$name` references a parameter; quoted `'$name'` is text.

## Conjunctions and predicates

Combine conditions with `and`. Every condition must match. Use an extra by its registered name, or negate it with `not`. For field comparisons, use the corresponding negative operator rather than `not`.

See [parameters and predicates](./parameters-and-predicates.md) for runnable examples and the [generated reference](./reference.md) for query declarations.
