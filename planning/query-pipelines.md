# Ordered query pipelines

Status: the core pipeline implementation is delivered in PR #19. This document records implemented decisions and the remaining delivery sequence; only custom aggregates and later grouping follow-ups remain proposals.

## Inference gate progress

`createQuery` now accepts one configuration argument: `{ collection, extras?, grammar? }` or `{ sources, grammar? }`. Collection getters belong inside `collection` or a named source. Positional source/options calls and bare registry inputs are replaced by this explicit configuration; the public factory has one generic call signature.

The tests in `packages/core/test/pipelines/` use the installed TypeScript compiler and language service against the public factories. They check projected parameter dependencies, numeric constraints, original-input validation, repeated filtering/projection, accumulated parameters after fields are dropped, independent `where`/`select` namespaces, incompatible repeated requirements, exact execution keys, optional filters, and execution-only prepared terminals. Complete bound strings execute; `.build(...)`, callable refinements, and fluent methods prepare equivalent state.

The experimental grammar uses case-sensitive keywords, double-quoted identifiers with backslash escapes, and single-quoted text literals. Its tokenizer distinguishes commas/operators and whitespace outside quotes, including keyword collisions and quoted names containing spaces or commas. Duplicate output names, incomplete parameter markers, optional projection parameters, invalid escapes, and unclosed identifiers are rejected.

Pipelines are the default for `createQuery` and `defineQuery`; the deprecated `grammar: 'natural'` setting retains legacy strings and flat parameters during migration. The runtime supports configured arrays/getters, schema/type definitions, registry accessors, plural-subject strings (`parts select id ...`), and shared operation/subject headers (`first part where ...`) at registry roots and source accessors. The core owns an ordered AST, shared immutable prefixes, and bounded collection-free compilation caches. Execution snapshots parameters before reading the collection once, evaluates each entire stage before the next, and applies result operations after all stages finish. Equality and in-list membership use JavaScript strict equality without coercion; null and undefined are distinct supplied values, and an optional filter skips only for undefined. Numeric `>` requires finite numeric operands. Projection constructs own data properties and preserves source rows.

Nested coalesce expressions, balanced expression parentheses, and argument/alias completion suggestions are implemented. `and` and `or` continuations extend only the immediately preceding where stage, in full strings, fluent condition bodies, and callable refinements. `and` binds more tightly than `or`, and parentheses group the other way. Trailing first, any, none, and all terminals now close prepared strings while prefix queries retain their refinable behavior. Pipeline-first guides and initial compiler/completion measurements are now available. Inspector diagnostics now use a reusable filter/projection pipeline with coalesce. Named source predicates work in where stages before projection; selection removes their vocabulary because they receive original source rows. Stable multi-key sorting and grouping resolved through select with count() are implemented. Original-source field types are checked statically; runtime compilation can validate the exact field vocabulary after projection without reading input rows or schema internals.

## Goal

Support immutable, typed string pipelines that can filter, project, filter the projected output, and project again. Applications continue to call factories and higher-order query functions; internal classes own compilation and execution. Projection describes transformations in the query string rather than moving the transformation into a JavaScript callback.

SQL supplies familiar vocabulary for selection, aliases, comparisons, and expressions. Execution follows stage order rather than standard SQL clause ordering. This is a SQL-inspired collection pipeline, not a SQL database engine.

## Intended call site

Field selection, aliases, literal and parameter projection, repeated where/select stages, namespaced options, fluent run, and prepared first/any/none terminals are implemented. Nested coalesce expressions and order by are implemented. Group by with count() is implemented.

Pipeline syntax is a core query capability, not a builder-only feature. Direct bound calls, reusable definitions bound through `on`, registry source accessors, and prepared builders must share stage semantics, parameter checking, output inference, and completions. The builder adds reusable immutable composition; it does not unlock a separate projection language.

Two first-class authoring forms are required: complete typed strings and a fluent method builder with `select`, `where`, `orderBy`, and `groupBy` stages. Existing HOF string composition remains supported; it is not a substitute for the requested fluent builder. All forms compile to the same pipeline representation and share runtime and type semantics.

Clause keywords delimit stages; no pipe operators or other stage separators are required. Parse top-level `select`, `where`, `order by`, and `group by` boundaries while respecting quoted literals, quoted identifiers, and parenthesized expressions. Commas separate projection fields, sort keys, or grouping keys. Reserve clause keywords and support quoted identifiers for colliding field names; settle the exact quoting spelling at the grammar gate. Whitespace and line breaks do not affect stage order.

```ts
const query = createQuery({ collection: parts });
const rows = query('select id, kind, archived as hidden where hidden = false select id, kind');

const sameRows = partQueries.on(parts)('select id, kind, archived as hidden where hidden = false select id, kind');
```

Registry bound accessors support the same expression. Subject-based registry calls must also support pipelines after source selection; retain their existing source-selection rules and settle the exact header syntax at the compatibility gate. New terminal and projection semantics must not depend on which public source-selection form was used.

```ts
const visibleParts = partQueries.build('select id, kind, archived as hidden')('where hidden = false')('select id, kind');

const rows = visibleParts(parts);
// Array<{ id: number; kind: 'web' | 'backend' }>
```

Each clause adds a stage. Another `where` adds another filter; `and` or `or` can continue the immediately preceding filter. `and` binds more tightly than `or`, and parentheses group the other way. An `and` continuation attaches to the last or-branch; an `or` continuation adds a branch. Both refinements produce a new callable without changing the earlier one. A continuation after a projection, sorting, or grouping stage is rejected because it would cross a stage boundary.

A prepared string may contain multiple keyword-delimited stages, using exactly the same parser as a direct call. One HOF refinement can append one or more complete stages. Repeated calls are a convenience for reuse and branching, not a requirement for expressing a pipeline.

```ts
const diagnostics = executionQueries.build('where status = $status')(
  'select $kind as kind, at, expression as title, coalesce(error, $fallback) as detail',
);

const rows = diagnostics(executions, {
  where: { status: 'error' },
  select: { kind: 'query', fallback: 'Value capture disabled' },
});
```

This replaces the diagnostics filter and object mapping in `packages/devtools/src/tabs.tsx`. No mapper callback is required. Projection-only and filter-only pipelines are also supported.

## Fluent builder

Expose fluent methods directly on the factory-returned query object, alongside its existing callable API. No `.pipeline()`, `.builder()`, or `.build()` activation step is required. Reusable definitions, bound queries, definition bindings, and registry source accessors expose source-appropriate methods immediately. A multi-source registry root must select a source before using field-dependent methods; source accessors already provide that selection. The execution-method name remains to be settled; this example uses provisional `run`:

```ts
const visibleParts = partQueries
  .select('id, kind, archived as hidden')
  .where('hidden = false')
  .orderBy('kind asc, id desc')
  .select('id, kind');

visibleParts.run(parts);

const bound = partQueries.on(parts).where('archived = false').select('id, kind');

bound.run();
```

Method names supply clause keywords; their string arguments use the same expression grammar, autocomplete, aliases, and parameter inference as full query strings. Methods return immutable branches and expose only operations valid for their current state. Projections update subsequent method arguments' field vocabulary. Bound builders retain their collection and execute with parameters only; reusable builders require original input data. Keep the same namespaced execution options in both forms.

Include terminal `first`, `any`, `none`, and collection execution, with exact result shapes and parameter requirements. Settle whether terminal methods execute directly or produce execution-only prepared objects before implementation; do not accidentally make reusable queries require data at construction. Prove fluent inference and completion parity, not merely runtime equivalence. Internal classes remain hidden behind factories.

## Type state

A pipeline carries its original input shape, its current output shape, accumulated parameter requirements, and whether it still produces a collection. Execution data is checked against the original input shape. Later strings are checked against the current output shape.

- Before projection, collection subtypes remain intact, as they do today.
- Direct field selection preserves each selected property's value type; aliases expose that value under the new name.
- Dropped properties cannot be referenced by later stages. Aliases are visible only in subsequent stages, not other expressions in the same projection.
- Equality filters narrow literal and supplied parameter values, preserving discriminated-union correlations through projection. Optional filters remain broad when their values may be absent or undefined; numeric ordering does not establish an exact literal.
- Projection expressions containing parameters produce a result type that depends on the values supplied at execution. Later-stage checking must resolve or constrain those parameter types without falling back to `unknown`, unrestricted strings, or broad casts.
- Field suggestions, operators, expression completions, parameter requirements, and execution signatures must follow the same state transitions.

Execution remains available at every complete stage. Reusable pipelines accept a compatible collection or getter followed by their inferred options. Bound pipelines retain their collection and accept only options. No-parameter execution accepts no options object. Refinement and execution arguments cannot be combined in one call.

## Parameters

The proposed pipeline execution options separate filter values under `where` and projection values under `select`. Only referenced sections and keys are accepted. Required values make their section required; a section containing only optional filter values can be omitted. The same name in different sections is independent.

Repeated names within a section share a value across stages. Compatible requirements combine; contradictory requirements are rejected. Stage-local values with the same name require different parameter names in the initial API. Projection values are required initially; optional projection values need explicit semantics before being added.

Optional filter parameters retain the current `$name?` behavior: `undefined` skips that condition, while `null` is a supplied value. Literal text containing a parameter marker stays literal.

The hardest inference case must be proved before finalizing the grammar:

```ts
const projected = partQueries.build('select id, $label as label')('where label = $expected');

projected(parts, {
  select: { label: 'app' },
  where: { expected: 'app' },
});
```

The downstream condition constrains the projected parameter, and the supplied projection value determines the result property type. Prototype compatible and incompatible uses, numeric operators, literal inference, and optionality with the installed TypeScript compiler and language service. If this cannot provide dependable suggestions and checking, revisit parameter declarations before shipping rather than silently weakening the contract.

## Initial projection language

The first useful increment supports comma-separated fields, `as` aliases, literal constants, required external parameters, and `coalesce` expressions. `coalesce` chooses the first non-nullish value and infers the union of possible non-nullish outcomes, preserving a nullable outcome when all inputs can be nullish. It does not treat false, zero, or empty text as absent.

Reject duplicate output names, unresolved fields, incomplete expressions, and unsupported functions with caller-facing positions. Construct own data properties safely, including names such as `__proto__`; do not mutate input rows or evaluate generated JavaScript. Projection expressions use a restricted AST and explicit evaluator, never `eval` or `Function`.

Replacing arbitrary JavaScript `map` calls is the long-term motivation, not an initial parity claim. Follow-up expression capabilities include arithmetic, string composition and formatting, conditional expressions, nested output objects, array/scalar output, and access to a stage's index. Each requires its own runtime, inference, completion, and error contract. Arbitrary method calls, user-defined functions, joins, and correlated scopes are outside this increment. Sorting and grouping are planned as separate phases below.

## Sorting

Support `order by kind asc, id desc` as an ordered collection stage in both direct and prepared queries. Ascending is the default. Sort keys refer to the incoming stage shape, including projected aliases; removed properties are unavailable. Sorting preserves the row shape, is stable for ties, and never mutates the source array. A later sorting stage sorts its current input; it does not merge its key list with an earlier stage.

```ts
query('where archived = false order by kind asc, id desc select id, kind');
```

Initially support field keys with homogeneous orderable primitive types, including literal unions of the same primitive kind. Reject objects, arrays, mixed primitive domains, and unsupported key types. Define deterministic string, numeric, boolean, nullish, and non-finite-number ordering before implementation; proposed defaults are code-unit string comparison, numeric comparison, false before true, and nullish values last in either direction, with explicit `nulls first` and `nulls last` modifiers. Do not depend on host locale or comparator coercion. Dynamic sort fields, comparator callbacks, arbitrary sort expressions, and parameterized directions remain follow-ups.

Sorting is a blocking stage: it must collect and order its incoming rows before a downstream `first` can return the smallest or largest row. Test this explicitly rather than reusing filter-only early-exit behavior.

## Grouping and aggregation

Add grouping after projection and sorting are proven. `group by` establishes a grouped intermediate state; the following `select` resolves it into rows containing selected grouping keys and named aggregate values. Subsequent `where`, `select`, or `order by` operates on that resolved row shape. No special `having` stage is required: an ordinary downstream `where` filters aggregate rows.

Use `select` for grouped output, matching ordinary projection and the fluent `.groupBy(...).select(...)` form:

```ts
query(
  `
  where archived = false
  group by kind
  select kind, count() as total
  where total > $minimum
  order by total desc
  select kind, total
`,
  { where: { minimum: 1 } },
);
```

`select` is the agreed keyword; do not introduce `aggregate`, `summarize`, `with`, or `compute` clauses for this purpose. The grouped intermediate state permits grouping keys and aggregate expressions in its projection; aggregate expressions can read group members, and later stages operate on ordinary projected rows. Decide whether unresolved grouped states can execute and how they appear in devtools; do not expose an accidental internal group representation. Group-state completions must distinguish valid grouped expressions from ordinary per-row expressions.

In this example the resolved group output is `{ kind: 'web' | 'backend'; total: number }[]`. Ungrouped source fields are no longer accessible unless an aggregate explicitly includes them. Support multiple grouping keys and aggregate aliases, reject duplicate output names, and infer each aggregate's result type. Begin with `count()`; add `sum`, `min`, `max`, and `avg` only with explicit numeric/nullish/empty-input contracts. Collecting full member rows, custom reducers, nested grouping, rollups, and grouping sets remain follow-ups.

Define grouping equality independently of string serialization: preserve key types and distinguish values such as the string '1' and number 1. Initially restrict keys to supported primitive fields, specify null versus undefined and NaN/signed-zero behavior, and preserve first-seen group order unless explicitly sorted. Multi-key grouping must not use delimiter-joined keys. Grouping is a blocking stage and must evaluate its entire incoming collection before downstream terminal operations.

Require grouping keys initially. A grouped empty input produces no groups; global aggregation over an empty input is a separate syntax and semantic decision. A later `group by` groups the current aggregate rows, using the same state-transition rules rather than implicitly accessing earlier source rows.

## Result operations

Collection stages can be followed by a terminal `first`, `any`, or `none` stage. `first` returns the current output item or `undefined`; `any` and `none` return booleans. An explicit `all` terminal can return the current collection, although ordinary collection execution already does so.

After a terminal operation, the callable accepts execution arguments only. No further collection stages are allowed. Filter/projection execution may short-circuit for `first` or existence operations, but sorting and grouping are blocking stages that require complete upstream input. Precisely specify eager versus streaming stage evaluation before implementation; do not silently change user-code error behavior through optimizer shortcuts.

This changes the current builder model, where `first` is fixed at preparation but filters can still be appended. Existing `build('first where ...')` calls must retain their behavior until an explicit migration is chosen; do not reinterpret them silently.

## Compatibility decision

Keep existing natural strings and their flat parameter objects working. The proposed namespaced pipeline options and terminal-stage rules cannot silently replace those contracts.

The first implementation gate is to choose an explicit grammar/version option shared by all query entry points or a versioned migration. Any experimental opt-in must apply equally to direct calls and prepared builders; do not introduce a builder-only dialect. The `.build(...)` examples communicate callable composition, not permission to introduce ambiguous dialect detection. Avoid guessing the dialect from `where` or switching parameter shapes based on whether a projection happens to be present.

Existing natural comparisons such as `is` and proposed SQL comparisons such as `=` must map to deliberately documented semantics. Define null and undefined comparison behavior rather than claiming standard SQL's three-valued logic. Decide quoting, escaped identifiers, case sensitivity, and precedence before completing the parser. Preserve current grammar behavior in its existing entry points.

## Internal architecture

Compile each immutable stage against its incoming vocabulary and retain an ordered stage AST. Do not concatenate every refinement into the current filter expression parser. Split original source vocabulary from current stage vocabulary in both runtime compilation and type-level analysis.

Use an internal pipeline class behind callable adapters. Share immutable prefixes between branches. Cache compiled stages or complete pipelines within bounded definition-owned caches, with stage shape and dialect included in the compilation context. Do not cache collections, execution parameters, or results. Read a collection getter once per execution.

Initially execute stages in a simple, predictable order; preserve input order except at explicit sorting or grouping stages and leave input data unchanged. Record one devtools execution for the complete pipeline, including its ordered stage representation and errors. Inspector-owned pipelines must continue to suppress self-observation.

## Delivery status and next increment

- Delivered: inference and completion gate, ordered AST and immutable execution, shared string/fluent APIs, fields and aliases, external projection parameters, namespaced options, prepared terminals, devtools stage recording, concrete result displays, and literal/parameter equality narrowing.
- Hardened after review: correlated union projection, explicit undefined optional options, conditional registry vocabulary, fluent source-alias isolation, callable-row signatures, scalar-only equality parameters, and normalized decimal literal checking.
- Delivered: nested coalesce with a restricted expression AST, balanced parentheses and nested comma handling, dependent output inference, required parameter discovery, and argument/alias completions. Evaluation is lazy within each expression: only null and undefined trigger a fallback; false, zero, and empty text are retained. All referenced parameters remain required even for unreachable fallbacks or empty input.
- Delivered: inspector diagnostics use a reusable filter/projection pipeline with namespaced kind/fallback values and coalesce for missing error previews. Inspector-owned execution remains unobserved, including when value capture is disabled.
- Delivered: pipeline-first tutorial, stage model, parameters/predicates, reusable definitions, expression reference, narrowed types, registry and error guides. Compiler/completion baselines for 2/5/10/20 stages are recorded in query-performance.md; reproduce with pnpm bench:types. These are source-declaration editor measurements, not runtime throughput or a supported maximum length.
- Delivered: and continuations preserve the preceding filter stage and immutable prefixes; conditions short-circuit per row while separate where stages remain eager. Literal/parameter narrowing, exact options, and current-field completions follow the same boundaries.
- Delivered: or filters with and binding more tightly than or. Parentheses seal a group so a later and applies to the whole group; without them, and attaches to the last or-branch and or adds a branch. Each branch narrows from the rows entering the filter, and the result row is their union. An optional branch that may be skipped matches every row, so the or stays wide. Every branch's parameters are required. or is reserved. Continuations still cannot cross select, order by, or group by.
- Delivered: typed scalar-field membership with in-list parameters, optional list skipping, dense scalar-array snapshots, and supplied-element result narrowing.
- Delivered: trailing first/any/none/all string terminals return execution-only prepared callables, preserve eager stage evaluation, and reject further stages or mixed prefix/trailing operations. Prefix operation strings retain refinable behavior.
- Delivered: stable multi-key sorting through order by and fluent orderBy. Keys are fields of the current shape whose non-nullish values share one primitive domain; parameter-dependent projected values are rejected statically and mixed runtime domains throw. Text compares by code unit, numbers by value with signed zeros tied and NaN after all numbers, false before true; nullish values tie and default last in both directions with explicit nulls first/last. Sorting copies its input, reads each key once per row in row order, breaks ties by incoming order, and completes before terminals. nulls is reserved so a trailing nulls first never closes the pipeline.
- Delivered: group by resolved by the immediately following select, in strings, the same refinement, or fluent groupBy(...).select(...). Unresolved grouped states cannot execute, take terminals, filter, or sort, so devtools record only the group key list and the resolving select. Keys are statically known scalar fields; each compares with SameValueZero through nested maps, keeping '1' and 1 and null and undefined apart while NaN and signed zeros group together. Groups keep first-seen order and their first-seen key values; empty input produces no groups. The grouped select reads only keys and count(), which needs an alias and infers number. Later where, order by, select, and repeated group by operate on resolved rows.
- Delivered: sum, avg, min, and max read a single field of the member rows, using the vocabulary before group by. Nullish member values are skipped, and groups without remaining values yield null; nullable fields add null to the inferred result. Sum and avg require number fields and use left-to-right JavaScript arithmetic, so NaN and infinities propagate. Min and max accept sortable fields, keep their domain including literal unions, and return what order by asc or desc would put first, so NaN wins only when it is the only number. Mixed or non-primitive runtime values throw, and aggregates work inside coalesce.
- Next: settle the remaining follow-ups (collecting member rows, custom reducers, rollups, global aggregation without group by) only on demand.
- Prepared terminal methods and trailing string terminals are implemented. Execution is eager; do not add short-circuiting that changes observable callback/error behavior.

## Delivery sequence

1. Prove type state and actual completions for two projections around a filter, projected parameter constraints, original-input validation, bound execution arity, and terminal execution-only calls. Cover both complete direct strings and HOF composition. Choose the compatibility boundary, keyword-delimited grammar, and parameter contract from that evidence.
2. Implement a pipeline AST and immutable execution with field selection and aliases, exposed through both typed strings and fluent methods. Establish error positions, stage order, safe property construction, no mutation, and subtype preservation before and after projection. Keep existing HOF composition on the shared implementation.
3. Add typed external projection values, namespaced options, repeated-variable constraints, and `coalesce`. Verify dependent output inference and incremental expression suggestions.
4. Add terminal operations with short-circuit tests and complete callable signatures. Preserve existing flat-builder behavior and consumer declarations.
5. Replace the inspector diagnostics filter/map with the pipeline as the acceptance example. Extend observability, public documentation, changesets, and packaged-consumer checks for the selected API.
6. Add stable multi-key sorting with current-shape completions, deterministic comparison rules, no input mutation, and blocking-stage execution tests.
7. Prove grouped shape inference using `group by ... select ...`. Implement primitive-key grouping and `count()`, then test downstream filtering, projection, sorting, repeated grouping, and terminal operations. Add other built-in aggregates in later reviewable increments.

Each increment is independently reviewable. Do not add the entire SQL expression surface in the initial projection change.

## Acceptance and verification

- Runtime parity with equivalent `filter`/`map` chains for filter-project, project-filter, and project-filter-project, including empty inputs and immutable branches.
- Equivalent direct calls, definition bindings, registry source accessors, subject-based calls, and prepared pipelines produce the same results, parameter contracts, errors, and output types. Complete-string and HOF forms share the same ordered-stage grammar.
- Fluent method chains and equivalent complete strings have matching inferred row shapes, exact execution options, current-state completions, terminal behavior, errors, and immutable branching. Test bound and reusable forms for each authoring API.
- Type errors and language-service completions follow the current shape: removed fields fail, aliases work, valid operators follow projected value types, and parameters from all stages remain exact.
- Execution accepts original collections and getters with correct required/optional arguments; bound execution rejects another collection. Terminal callables reject strings.
- Projection returns inferred object shapes, handles nullish fallback correctly, and rejects duplicate aliases and unsupported syntax consistently at runtime and compile time.
- Prove dependent projection parameter inference rather than testing only constant field selection. Include incompatible repeated parameters and separate where/select names.
- Verify getters, evaluation order, terminal short-circuiting, thrown errors, no source mutation, safe output keys, bounded caching, and no devtools feedback loop.
- Sorting tests cover multiple keys and directions, stable ties, projected aliases, nullish/non-finite values, deterministic comparison, immutable inputs, and downstream terminal operations.
- Grouping tests cover empty input, primitive and multi-key identity, nullish keys, first-seen ordering, aggregate aliases, rejected ungrouped fields, repeated grouping, inferred aggregate output, and complete upstream evaluation.
- Measure compiler and completion costs for realistic stage chains before choosing supported limits. Run existing grammar tests, generated declaration consumers, package execution, formatting, lint, typechecks, tests, and build.

## Decisions still to settle

The direction is agreed: ordered SQL-inspired stages without pipe separators, typed strings, fluent methods available immediately on query objects, repeated filtering/projection, grouping resolved through `select`, planned sorting and grouping phases, and external values separated by use. Implemented decisions: pipelines are the default with an explicit deprecated natural compatibility option; fluent execution uses run; projection values live under select and filter values under where; identifiers use double quotes and text literals use single quotes; equality follows strict JavaScript semantics; stages execute eagerly. Trailing string terminals include first, any, none, and all. Sorting comparison rules and grouping key equality, unresolved grouped-state execution, and empty input are settled as recorded above. Settle nullish and empty-group behavior for each further aggregate before adding it.
