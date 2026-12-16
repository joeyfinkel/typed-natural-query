---

title: Match and project field values
description: Choose comparisons, quote identifiers and literals, sort rows, and fill nullish values with coalesce.
order: 40
---

Use comparisons in `where` and value expressions in `select`. Both read fields from the current stage, including aliases produced by an earlier projection.

## Comparisons

| Operator | Meaning                                              | Example            |
| -------- | ---------------------------------------------------- | ------------------ |
| `=`      | Strict equality without coercion                     | `kind = 'backend'` |
| `>`      | Finite numeric comparison                            | `price > $minimum` |
| `in`     | Strict equality with any element of a parameter list | `kind in $kinds`   |

Equality distinguishes null from undefined. It does not coerce text into numbers or implement three-valued logic. Numeric comparisons require finite numeric operands. Use `and` for another condition in the same filter, or add another `where` stage. Conditions within one filter short-circuit left to right for each row; separate stages finish across the collection in order. An `and` cannot follow a projection. `or`, `is`, inequality, string matching, and array-field containment are not pipeline operators.

## Quoting and aliases

Text literals use single quotes: `'backend'`. Double quotes identify fields and aliases, including reserved names or names containing spaces: `select "where" as "group name"`. Escapes support quotes, backslashes, `\n`, `\r`, and `\t`. Quoting `'$name'` produces text, while `$name` references a parameter.

Keywords are case-sensitive. Whitespace and line breaks separate words; commas separate projection entries. Field names must be available on the incoming row. Aliases require `as`, and duplicate output names are rejected. Parameters and literal constants in a projection also require aliases. Numeric literals use finite decimal syntax with an optional minus; exponent and leading-plus notation are unsupported.

## Match one of several values

```ts twoslash
import { createQuery } from 'typed-natural-query';

interface Part {
  id: number;
  kind: 'web' | 'backend' | 'data';
}
const parts: Part[] = [{ id: 1, kind: 'backend' }];
const query = createQuery({ collection: parts });
const apps = query('where kind in $kinds select id, kind', {
  where: { kinds: ['web', 'backend'] },
});
apps;
//^?
```

`in` checks a scalar field against a supplied array. Elements must fit the field type; readonly arrays are accepted. Results narrow to the supplied element types, including after projection and across discriminated unions. A widened list preserves its possible element types. This does not check whether an array field contains an element.

An empty list matches no rows. Use `$kinds?` to make the filter optional: omitting it or supplying undefined skips the condition, while an empty array still filters out every row. Null and undefined inside a supplied list are compared as values, not skip markers. Matching uses strict equality without coercion; NaN does not equal itself. Duplicate elements do not duplicate output rows.

Membership accepts named parameters, not inline array literals. Runtime validation requires dense arrays of scalar elements and snapshots them before reading the collection. A parameter used as a membership list cannot also supply a scalar comparison value within the same namespace. Projection and filter namespaces remain independent.

## Fill a missing value

```ts twoslash
import { createQuery } from 'typed-natural-query';

interface Product {
  name: string;
  caption: string | null;
  shortName?: string;
}

const products: Product[] = [{ name: 'Headphones', caption: null }];
const query = createQuery({ collection: products });
const rows = query('select name, coalesce(caption, coalesce(shortName, $fallback)) as caption', {
  select: { fallback: 'No description' },
});
rows;
//^?
```

`coalesce` takes at least two arguments and returns the first value that is neither null nor undefined. It reads arguments from left to right and stops after a non-nullish result, so an unused field getter is not evaluated. False, zero, and empty text are retained. If every argument is nullish, the final argument's value is returned.

Arguments can be fields, scalar literals, required parameters, or nested `coalesce` calls. All referenced parameters must be supplied even when a fallback is not evaluated. The inferred result follows the possible fallback paths and supplied parameter types. Completion suggestions include incoming fields, nested calls, and the `as` boundary after a complete expression. Arbitrary functions and arithmetic are not supported.

## Sort rows

```ts twoslash
import { createQuery } from 'typed-natural-query';

interface Task {
  id: number;
  title: string;
  priority: number | null;
}

const tasks: Task[] = [
  { id: 1, title: 'Write docs', priority: null },
  { id: 2, title: 'Fix bug', priority: 1 },
];
const query = createQuery({ collection: tasks });
const queue = query('order by priority desc nulls last, title select id as key, title order by key');
queue;
//^?
const next = query.orderBy('priority desc, id').first().run();
```

`order by` sorts the rows produced by the previous stage. Separate keys with commas; later keys only break ties in earlier keys. Each key defaults to `asc` and accepts `desc`, then optionally `nulls first` or `nulls last`. Keys read the incoming shape, so projected aliases work and removed fields are unavailable. A later `order by` sorts its own input again rather than extending an earlier key list. Sorting keeps the row shape and its inferred type.

A key must be a field whose non-nullish values are all text, all numbers, or all booleans, including literal unions of one kind. TypeScript requires that domain to be known statically, so arrays, objects, mixed primitive types, fields that are only ever nullish, and projected values that depend on parameters are rejected. Execution checks only the values that reach the sort: it throws a `QueryEvaluationError` when a key's non-nullish values mix types or include anything other than text, numbers, or booleans.

Text compares by UTF-16 code unit, not by locale: ascending order puts `A` before `a`, but `z` before `É`. Numbers compare by value; `-0` ties with `0`, and `NaN` sorts after every other number in both directions. Ascending order puts false before true; descending order reverses it. Null and undefined tie with each other and sort last in both directions unless `nulls first` is specified. Rows with equal keys keep their incoming order.

Sorting returns a new array and never mutates the source. It reads all of its incoming rows before later stages and terminals run, so `order by priority desc first` returns the highest priority row. `nulls` is reserved; quote a field with that name. An `and` cannot follow `order by`.

Use [parameters](./parameters-and-predicates.md) for dynamic values and [reusable pipelines](./reusable-queries.md) for shared projections.
