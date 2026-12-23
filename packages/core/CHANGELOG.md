# typed-natural-query

## 0.9.0

### Minor Changes

- 83dacf0: Add an optional `onExecution` listener to `createQuery` and `defineQuery` pipelines. It receives each execution's expression, source, start time, duration, and outcome, and leaves out parameter values and results. Listener failures never affect the query.

  Devtools now records the earlier stages of a refined pipeline when it is called through `.on(collection)`.

## 0.8.0

### Minor Changes

- b3570bc: Add the `typed-natural-query/plan` entry point, which lets other packages read a prepared pipeline's stages, validate its parameters, and extend the `QueryError` family. `typed-natural-query-postgres` uses it.

### Patch Changes

- e2952c8: Compile pipeline filters once per prepared query instead of interpreting them for every row, and look up `in` lists by set membership. Results, evaluation order, and errors are unchanged.

## 0.7.0

### Minor Changes

- 492db59: Add `or` to pipeline filters. `and` binds more tightly than `or`, and parentheses select the other grouping. Each `or` branch unions its narrowed rows. An optional branch that may be skipped matches every row. `and` and `or` continue the preceding where stage and cannot follow select, order by, or group by.

## 0.6.0

### Minor Changes

- 0486cfb: Make ordered pipelines the default for collection queries, reusable definitions, and registries. Typed strings, callable refinements, and immutable fluent selection/filter stages share execution, projected output inference, namespaced parameters, quoted identifiers, and prepared `first`, `any`, and `none` terminals. Registry roots and selected-source accessors share operation/subject grammar, including `first user where ...`. Pipeline execution is eager and supports named source predicates before projection. Nested coalesce projections choose the first non-nullish argument, preserve falsy values, and infer fallback results and required parameters. Argument and alias suggestions follow the current projection shape. And continues the immediately preceding filter stage, with left-to-right per-row short-circuiting. Trailing first, any, none, and all close prepared pipelines with execution-only signatures. Prefix queries remain refinable and cannot be mixed with trailing terminals. Order by stages and fluent orderBy sort a copy stably by one or more homogeneous text, number, or boolean keys with asc/desc and nulls first/last, using deterministic locale-independent comparison and completing before terminals. Group by stages and fluent groupBy(...).select(...) group rows by scalar keys with Map-style key equality and first-seen order; the required following select reads grouping keys and the aggregates count(), sum, avg, min, and max. Sum and avg add non-nullish numbers; min and max follow sort ordering and keep the field type; for those four, groups without values yield null. It currently excludes or, custom aggregates, and other functions. The deprecated `grammar: 'natural'` setting preserves legacy natural strings and flat parameters during migration.

  Normalize `createQuery` to one configuration argument: `{ collection, extras?, grammar? }` for a bound collection or `{ sources, grammar? }` for a registry. Move direct arrays/getters into `collection`, wrap registry definitions in `sources`, and move second-argument options into the configuration. This replaces positional source/options calls and explicit source/predicate type arguments; inference comes from the supplied configuration.

  Export documented configuration aliases and validate definitions at the argument boundary while preserving contextual predicate inference. Missing required execution values report an argument error rather than treating a valid source-aware expression as never.

  Add typed field membership with `in $values`, readonly scalar lists, optional filter skipping, and narrowing to supplied element types. Membership arrays are validated and snapshotted before source evaluation.

## 0.5.0

### Minor Changes

- 73b7510: Add opt-in query discovery, bounded execution history, safe value previews, isolated observation stores, and a React inspector built with the jfdevelops devtools kit. Default discovery is browser-only; applications keep their existing query factories and call sites.
- 3fbaa4c: Add `build(expression)` to prepare a fixed result operation and return a reusable query function. Refine it with additional typed strings or execute it with a collection and inferred parameters. Refinements are immutable, preserve subtype results, and keep the existing string grammar across all four operations. Bound and registry-source prepared queries retain their selected collection.
- 3fbaa4c: Add `defineQuery({ input: schema, extras? })` with item and predicate types inferred from any Standard Schema's object output. Keep the existing generic curried form available for compatibility. Schemas provide type inference without parsing or transforming rows during query execution.

## 0.4.0

### Minor Changes

- 4b3ab6f: Add reusable query definitions with subtype-preserving collection bindings, cache parsed expressions, and support optional `$name?` parameters that skip conditions when omitted or undefined.

### Patch Changes

- d03442c: Read inherited parameter getters instead of silently omitting optional filters. Limit definition, standalone binding, and registry parse caches to 256 expressions each, evicting the least recently used expression when full.
- b0b24cf: Document factory arguments, definition bindings, callable query parameters, and internal query execution arguments in JSDoc for editor hovers and generated declarations.
- 494bcc4: Reject queries that reference predicates not guaranteed by optional definition options or optional extras keys. Reject incompatible repeated parameter constraints instead of allowing the required argument to be omitted. Document reusable definitions, optional parameters, and React memoization.
- 049efa0: Move query definitions, collection bindings, and registry execution into internal classes that own their sources and parse caches. Applications continue using the existing factories and callable query API.
- e9ecef2: Organize query binding, runtime evaluation, and compile-time checking into dedicated internal modules without changing public imports.
- 1e624f7: Consolidate runtime and compile-time operators into one module. Derive accepted operator phrases, field compatibility, operand types, and operand presence from a shared vocabulary while preserving query behavior.
- 47af227: Treat explicitly undefined optional predicates as absent during registration, including for consumers without exactOptionalPropertyTypes enabled.

## 0.3.1

### Patch Changes

- Tighten registration and operand contracts, preserve configured collection getter values, validate dense sources, complete decimal numeric literals, and exclude impossible empty-tuple membership operators.

  Implementation: [PR #7](https://github.com/joeyfinkel/typed-natural-query/pull/7).

## 0.3.0

### Minor Changes

- Add direct collection queries and plural bound accessors alongside callable subject-based queries. Both forms share parameter validation and infer results through generic conditional types.

  Implementation: [PR #6](https://github.com/joeyfinkel/typed-natural-query/pull/6).

## 0.2.0

### Minor Changes

- Add incrementally checked filters, type-specific comparison operators, negation, conjunctions, and inferred $parameters with exact argument validation. Complete subjects, fields, operators, and operands through native TypeScript IntelliSense.

  Implementation: [PR #5](https://github.com/joeyfinkel/typed-natural-query/pull/5).

## 0.1.0

### Minor Changes

- Add typed source registration, custom predicate vocabulary, subject-based queries, and inferred collection, first-match, and existence results. Report registration, syntax, parameter, and evaluation failures through the custom QueryError family.

  Implementation: [PR #3](https://github.com/joeyfinkel/typed-natural-query/pull/3).
