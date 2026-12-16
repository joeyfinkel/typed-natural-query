---

title: How query stages work
description: Understand source rows, changing output shapes, immutable branches, and execution.
order: 20
---

A query carries two shapes: the original input and the rows produced by its latest stage. Each stage reads the preceding stage's output, so projecting before filtering can change which fields a filter can use.

## Sources and stages

A source is a mutable or readonly array of objects, or a synchronous getter returning one. `createQuery({ collection })` binds one source; `createQuery({ sources })` registers named sources. A definition made with `defineQuery` supplies an input shape without selecting data yet.

`where` filters rows. `select` constructs new objects from fields, aliases, scalar literals, parameters, and `coalesce` expressions. Another `where` sees only that output. Dropped fields are unavailable, and aliases become visible in subsequent stages, not in other entries of the same projection.

For example, `select name as title, price where price > 100 select title` creates `{ title, price }` objects, filters them, then returns `{ title }` objects. The source rows and collection are not mutated.

## Strings and fluent branches

A complete string and a fluent chain describe the same ordered stages. Direct bound calls execute strings; `.build(...)`, `.select(...)`, and `.where(...)` prepare immutable branches. `.run(...)` executes a prepared branch. A reusable definition accepts the original collection when it executes, even after its output shape changes.

Preparing a branch does not read a collection getter or invoke predicates. Execution reads the getter once and evaluates each entire stage before the next. A result operation runs after all stages; `first` and existence checks do not suppress errors from later rows in an upstream stage.

| Result operation            | Result                            |
| --------------------------- | --------------------------------- |
| Ordinary execution or `all` | Current output rows               |
| `first`                     | Current output row or `undefined` |
| `any`                       | Whether any output rows remain    |
| `none`                      | Whether no output rows remain     |

Prefix operations work in strings, such as `first where price > 100 select name`. Prepared terminal methods return execution-only callables: `.select('name').first().run()` executes a bound query. Alternatively, put first, any, none, or all after the final stage, such as select name first. A trailing terminal closes a prepared pipeline: only execution arguments are accepted afterward. Prefix queries remain refinable for compatibility; do not combine a prefix result operation with a trailing terminal.

`and` and `or` continue the immediately preceding where stage. `and` binds more tightly than `or`; parentheses select the other grouping. Within that stage, conditions run left to right for each row: `and` stops at the first false condition and `or` stops at the first true one. Two separate where stages each finish for all surviving rows before the next begins. A continuation before any filter, or after projection, sorting, or grouping, is rejected.

## Types and values

TypeScript checks literal expressions and infers namespaced execution options. Projection changes the inferred object shape. Equality with a literal or supplied parameter narrows property values and preserves discriminated-union correlations. Optional filters stay broad when their parameter might be absent or undefined.

Parameters are validated and snapshotted before the source is read. Results and parameter values are never cached. Runtime parsing cannot recover erased TypeScript declarations from empty input. Validate external data before querying it; keep expressions literal rather than building query text dynamically.

## Supported language

Pipelines support repeated `where`, `select`, `order by`, and `group by` stages with `count`, `sum`, `avg`, `min`, and `max`, strict equality `=`, numeric `>`, membership `in`, `and`/`or` filters, named source predicates and their `not` form, and nested `coalesce` projections. Predicates receive original source rows and are available only before projection. Custom aggregates, joins, asynchronous sources, and arbitrary function calls are not implemented.

The deprecated `grammar: 'natural'` configuration selects the earlier language with flat parameter objects. These guides teach the default pipeline API; its namespaced options and fluent methods should not be mixed with natural expressions.

Continue with [type inference](./type-safety.md), [parameters and predicates](./parameters-and-predicates.md), or [reusable pipelines](./reusable-queries.md).
