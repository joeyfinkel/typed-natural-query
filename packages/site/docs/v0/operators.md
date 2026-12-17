---

title: Match and project field values
description: Choose comparisons, quote identifiers and literals, sort and group rows, and fill nullish values with coalesce.
order: 40
---

Use comparisons in `where` and value expressions in `select`. Both read fields from the current stage, including aliases produced by an earlier projection.

## Comparisons

| Operator | Meaning                                              | Example            |
| -------- | ---------------------------------------------------- | ------------------ |
| `=`      | Strict equality without coercion                     | `kind = 'backend'` |
| `>`      | Finite numeric comparison                            | `price > $minimum` |
| `in`     | Strict equality with any element of a parameter list | `kind in $kinds`   |

Equality distinguishes null from undefined. It does not coerce text into numbers or implement three-valued logic. Numeric comparisons require finite numeric operands. Combine conditions in the same filter with [`and` and `or`](#combine-conditions), or add another `where` stage. `is`, inequality, string matching, and array-field containment are not pipeline operators.

## Combine conditions

```ts twoslash
import { createQuery } from 'typed-natural-query';

interface Part {
  id: number;
  kind: 'web' | 'backend';
  archived: boolean;
}
const parts: Part[] = [
  { id: 1, kind: 'web', archived: false },
  { id: 2, kind: 'backend', archived: true },
];
const query = createQuery({ collection: parts });
const rows = query("where (kind = 'web' or kind = 'backend') and id = 1");
rows;
//^?
```

`and` binds more tightly than `or`. `archived = true or kind = 'web' and id = 1` means archived rows, plus web rows whose id is 1. Parentheses apply the `and` to both branches, as in the example. `not` still applies only to the next predicate: `not open or archived = true` is `(not open) or archived = true`. `not` before a parenthesized group is rejected.

Each `or` branch is checked from the rows entering the filter, then the branch results are unioned. `kind = 'web' or kind = 'backend'` keeps both variants, so a field that exists on only one of them stays on that variant. A named predicate such as `open or kind = 'web'` leaves the original rows in the union, so `kind` is not narrowed. An optional parameter that may be omitted or undefined makes that one condition match every row. An `and` joined to it still applies, so `kind = $kind? and id = 1 or id = 2` does not keep rows whose id is neither 1 nor 2.

`and` and `or` can also continue the immediately preceding where stage. `where kind = 'web' or kind = 'backend'` followed by `and id = 1` attaches to the last branch. The same `and` after `where (kind = 'web' or kind = 'backend')` applies to both, because the parentheses stay grouped. A leading `or` adds a new branch. A continuation has to follow a where stage, so it cannot follow `select`, `order by`, or `group by`.

Within one filter, `and` stops at the first false condition and `or` stops at the first true condition, left to right for each row. A later `where` still runs only after the whole preceding filter has finished. Parameters from every branch are required, including a branch that short-circuiting does not evaluate. `or` is reserved; quote a field with that name.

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

Arguments can be fields, scalar literals, required parameters, nested `coalesce` calls, or aggregates in the select that resolves a group. All referenced parameters must be supplied even when a fallback is not evaluated. The inferred result follows the possible fallback paths and supplied parameter types. Completion suggestions include incoming fields, nested calls, and the `as` boundary after a complete expression. Arbitrary functions and arithmetic are not supported.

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

Sorting returns a new array and never mutates the source. It reads all of its incoming rows before later stages and terminals run, so `order by priority desc first` returns the highest priority row. `nulls` is reserved; quote a field with that name. `and` and `or` have to continue a where stage, so they cannot follow `order by`.

## Group and count rows

```ts twoslash
import { createQuery } from 'typed-natural-query';

interface Order {
  id: number;
  region: 'eu' | 'us';
  archived: boolean;
}

const orders: Order[] = [
  { id: 1, region: 'eu', archived: false },
  { id: 2, region: 'eu', archived: false },
  { id: 3, region: 'us', archived: false },
];
const query = createQuery({ collection: orders });
const busy = query('where archived = false group by region select region, count() as total where total > $minimum order by total desc', {
  where: { minimum: 1 },
});
busy;
//^?
const perRegion = query.groupBy('region').select('region, count() as total').run();
```

`group by` collects the incoming rows into one group per distinct combination of its comma-separated keys. The `select` that immediately follows resolves each group into a new row. On its own, a field in that `select` must be a grouping key, though aggregate arguments can read any field from before `group by`. It also accepts aliases, scalar literals, parameters, `coalesce`, and aggregates. Selected directly, an aggregate needs an alias; inside `coalesce`, only the outer expression does. Later stages, including another `group by`, work on those resolved rows; filter on a count with an ordinary `where`.

Every `group by` must be followed by its `select` in the same string, or through `.groupBy(...).select(...)`. A pipeline cannot end, take a terminal, filter, or sort between the two. Aggregates are unavailable anywhere else.

Keys must be fields whose values are text, numbers, booleans, null, or undefined; TypeScript rejects arrays, objects, and projected values that depend on parameters, and execution throws a `QueryEvaluationError` for other values. Each key compares like a JavaScript `Map` key: `'1'` and `1` are different groups, null and undefined are different groups, `NaN` groups with `NaN`, and `-0` groups with `0`. Multiple keys are compared individually rather than joined into text.

Groups appear in the order their first row was seen; add `order by` to sort them. An empty input produces no groups. Grouping reads all of its incoming rows before later stages and terminals run, and it does not mutate the source.

### Aggregates

| Aggregate    | Result                                          | Argument                                                 |
| ------------ | ----------------------------------------------- | -------------------------------------------------------- |
| `count()`    | Number of rows in the group                     | None                                                     |
| `sum(field)` | Total of the non-nullish values                 | A number field                                           |
| `avg(field)` | Mean of the non-nullish values                  | A number field                                           |
| `min(field)` | The value `order by field asc` would put first  | A field that `order by` accepts: text, numbers, booleans |
| `max(field)` | The value `order by field desc` would put first | A field that `order by` accepts: text, numbers, booleans |

Aggregate arguments name fields of the rows being grouped, not only the grouping keys, including aliases projected before `group by`. Null and undefined values are skipped. When a group has no other values, `sum`, `avg`, `min`, and `max` return null, so a nullable field adds `| null` to the inferred result; use `coalesce(sum(amount), 0) as total` for a different fallback. `count()` always returns the full row count.

`sum` and `avg` add values from left to right with JavaScript arithmetic, so `NaN` and infinities propagate. `min` and `max` keep the field's type, including literal unions, and follow the [sorting rules](#sort-rows): text compares by code unit, false sorts before true, and `NaN` is chosen only when a group has no other numbers. Execution throws a `QueryEvaluationError` if `sum` or `avg` meet a non-number. For `min` and `max`, the values left after skipping null and undefined must all be strings, all numbers, or all booleans; anything else throws.

Use [parameters](./parameters-and-predicates.md) for dynamic values and [reusable pipelines](./reusable-queries.md) for shared projections.
