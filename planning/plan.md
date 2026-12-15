# Project plan

Status: the public query model supports subject-based strings and bound source-free strings on the same registered callable. Single-source calls remain supported. Source registration, filters, typed built-in operators, parameters, and incremental completion are implemented; schema-derived definitions, flat callable builders, and devtools are implemented on the current feature branch; overrides and nested scopes remain subsequent layers.

This plan supports [the project goals](goals.md). The purpose remains a fun, understandable demonstration of TypeScript's capabilities.

## Agreed public contract

- [x] Support `createQuery(collection, options?)` and `createQuery({ collection, extras? })` for one bound callable.
- [x] Support `createQuery({ part: ..., user: ... })` returning bound accessors such as `queries.parts(...)` and `queries.users(...)`.
- [x] Derive accessor plurals by appending `s` to singular registry keys; allow literal `plural` overrides.
- [x] Support bound expressions (`where ...`, `first where ...`, `any where ...`, and `none where ...`) alongside subject-based calls on the registered query function. Infer each result with a generic conditional type rather than operation-specific return overloads.
- [x] Support unfiltered `all`, `first`, `any`, and `none` expressions; reject execution of empty or incomplete input.
- [x] Share type-level and runtime semantics across both source-selection forms.
- [x] Require incremental IntelliSense through every part, including multiword operators.
- [x] Infer `$parameters`, require their object only when referenced, and reject extra keys and incompatible repeated uses.
- [x] Use `@jfdevelops/create-error` for typed runtime errors and preserve user-code failure causes.
- [x] Keep collection-specific operator overrides separate from boolean extras.
- [x] Retain correlated nested conditions and immutable callable query composition as required scope.

Completed boxes record selected requirements, not delivery of features explicitly marked as future work below.

## Delivery layers

1. Planning and formatting: repository goals, operator design, and implementation plan; normalize the inherited workflow and enforce LF checkouts.
2. Source foundation: direct arrays, configurations, getters, naming, result operations, native completion tests, and runtime error families.
3. Filters: extras, negation, conjunctions, type-dependent built-in operators, quoted values, exact inferred parameters, and matching execution. Review regressions cover widened fragments, patterned names, union parameter keys, field/extra collisions, empty tuples, numeric spelling, and result unions.
4. Source-bound public API: both entry points, source-free strings, operation/where initial suggestions, contextual extras, exact parameter arity, and caller-facing diagnostics. The named grammar remains an internal shared-parser protocol, not a public compatibility API. Update consumer examples and test the public declarations.
5. Operator overrides: explicit field-path targeting with shared runtime and type contracts, collection isolation, and completion coverage.
6. Correlated nesting: scope boundaries, outer-item references, compatible field comparisons, and missing nested-object behavior. Settle the outer binding for unnamed single sources before implementation.
7. Callable builder: fixed operation and typed conditions prepared with build, immutable string refinements, and collection/parameter execution. The flat increment is implemented on the current branch; correlated scopes and overrides remain later work. Verify parity with equivalent string queries.

Keep these layers in native GitHub stacked PRs. Do not merge or publish without authorization. Earlier layers demonstrate their own scope; later design changes should be reviewed as dependent layers rather than rewriting the historical public examples in every earlier PR.

## Type-system and grammar gates

- [ ] Finalize field-path operator configuration, targeting, precedence, and nested applicability.
- [ ] Settle single-source root references, ancestor names, shadowing, and escaped scope references.
- [ ] Design reusable builder fragments and composition while preserving immutable branching.
- [ ] Define remaining dotted-name escaping and any dynamic-string boundary.
- [ ] Measure compiler costs before assigning supported query-depth or size limits.

Before expanding a layer, prove its hardest inference and completion behavior with the installed TypeScript compiler and language service. Do not replace static guarantees with unrestricted strings, broad casts, or runtime-only checks.

## Verification

- Compile accepted and rejected public calls for both entry points, including callback item types, result shapes, exact parameters, and fully literal versus widened template expressions.
- Check actual completion contents and replacement spans from empty input through fields, operators, values, and conjunctions. Preserve the selected source's vocabulary and the typed prefix.
- Run matching runtime cases across all four operations, including empty sources, getter updates, nullish values, quoted tokens, errors, and field/extra collisions.
- Compile a consumer against generated declarations and execute the built ESM package.
- Run formatting, linting, typechecking, tests, and build with the repository toolchain. Keep any unrelated user edits outside commits.

The owner has authorized implementation and native GitHub stacked PR delivery. Required future scope remains explicit; internal representation and caching can follow evidence from each layer.
