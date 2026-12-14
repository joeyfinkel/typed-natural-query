# Project plan

Status: implementation started after the planning PR. The source foundation and filter layer implement all four operations, extras, conjunctions, negation, type-dependent built-in operators, inferred parameters, native incremental completion, and create-error-based runtime failures. Overrides, nested scopes, and the builder remain subsequent required layers. Unsettled grammar and API details remain provisional.

This plan supports [the project goals](goals.md). The initial scope prioritizes a compelling TypeScript demonstration and a small working language.

## 1. Capture the intended experiment

- [x] Record the owner's stated purpose and the current repository baseline.
- [x] Read the founding conversation or a pasted copy of its relevant contents.
- [x] Summarize its concrete examples, intended behavior, and constraints in the repository.
- [ ] Resolve the open scope questions in the goals document.
- [x] Propose the first demonstration: subject-aware queries whose accepted strings, parameters, and result shapes follow from registration.

Completion criteria: the repository contains a self-contained brief with enough detail to evaluate a proposed implementation without relying on the external conversation.

## 2. Specify the demonstration through examples

- [ ] Write a few representative inputs and their expected inferred types or compiler results.
- [ ] Include invalid inputs and describe the expected rejection behavior.
- [ ] Define whether runtime behavior is needed and, if so, its expected results.
- [ ] Set explicit boundaries for the first milestone and record later experiments separately.
- [x] Include collection, first-match, any-match, and no-match operations in the first milestone.
- [x] Use `$paramName` syntax and support negated extras such as `not open`.
- [x] Require field-type-dependent operators and incremental suggestions for every part of multiword operators.
- [x] Require collection-specific operator overrides separately from boolean extras.
- [x] Require correlated nested conditions, including `parts where open and kind where id is greater than parts.id`.
- [x] Require `query.builder` alongside the callable string API.
- [x] Assign implementation milestones for operator overrides, nested scope support, and the builder; do not silently defer required project scope.
- [ ] Design operator registration, targeting, precedence, and nested-scope applicability with shared validation and runtime contracts.
- [ ] Specify nested scope boundaries, dotted references, shadowing, optional objects, and how outer conditions resume.
- [x] Let unparenthesized nested conditions run to query end; use parentheses to return to outer conditions, and treat absent nested objects as a failed condition.
- [x] Treat quoted operands as literals and dotted operands as field references; specify dotted-name escaping in the grammar.
- [x] Target explicit field paths for operator overrides, replacing the built-in contract for that field and collection.
- [x] Accept arrays and getters; evaluate getters at query execution.
- [x] Make builder chains immutable and allow terminals immediately after `from`.
- [x] Allow unfiltered string queries for all four operations and reject execution of incomplete expressions while preserving completions.
- [x] Require referenced parameters, reject incompatible repeated uses, and never skip clauses for undefined.
- [x] Expose the query parameter argument and builder terminal argument only when parameters are referenced; require their inferred object and reject unreferenced keys.
- [x] Use `@jfdevelops/create-error` for custom runtime error families.
- [ ] Define error categories, public names, structured context, schema integration, and cause-preserving propagation of user-code failures.
- [x] Support quoted and bare single-word strings, numbers, and booleans with case-sensitive names and keywords.
- [x] Require present operands for value comparisons, including negative comparisons; use explicit nullish operators for absence.
- [x] Select `query.builder.from(pluralSubject)` with `where`, `and`, `whereNot`, and whole operator phrases as arguments.
- [x] Select terminal execution methods `all`, `first`, `any`, and `none`, with inferred parameter objects supplied at execution.
- [x] Select `query.param(name)` for parameter operands and callback scopes with outer `.field(path)` references for nested conditions.
- [ ] Specify builder reuse, composition, deeper ancestor access, and reference lifetimes with the same type and result contracts as string queries.
- [ ] Finalize the vocabulary and edge-case policies in [the operator design](operators.md), including the first-milestone operator inventory.
- [x] Require incremental validation and context-sensitive completion throughout the entire query.
- [x] Require direct collection registration and object registration without `defineSource`.
- [x] Use natural-English prefixes: `first part`, `any parts`, and `no parts`, with `parts` for collection results.
- [x] Offer plural forms and operation prefixes at empty input, singular registry keys after `first`, and plural forms after `any` or `no`.
- [x] Register singular keys in both direct-array and configuration-object forms; append `s` by default and accept an explicit `plural` override in configuration objects.
- [x] Treat the default as a naming rule rather than automatic English inflection; support irregular and invariant nouns through overrides.
- [ ] Define ambiguity checks across singular keys, plural forms, and reserved words, while permitting explicit invariant pairs.
- [ ] Specify remaining undefined-operand diagnostics and dynamic-string handling.
- [ ] Write the grammar, including token boundaries, quoting, whitespace, and reserved words.
- [ ] Define a shared acceptance matrix covering multiple subjects, conjunctions, each result operation, and parameter reuse.
- [ ] Cover each field type and operator with valid and invalid operands, inferred `$parameters`, nullable and mixed-union fields, and runtime outcomes.
- [ ] Add acceptance cases for collection-isolated overrides, nested current-scope fields, compatible and incompatible outer references, and equivalent builder/string queries across all four operations.
- [ ] Cover getter reevaluation, immutable builder branches, unfiltered operations, nested scope restoration, missing nested values, and negative comparisons on missing fields.
- [ ] Extend the matrix to cover `is not`, empty and partial input, every space boundary, invalid earlier tokens, field-value suggestions, and completion replacement spans.
- [ ] Cover singular/plural selection for every operation, resolution to the same source, default `s` suffixes, irregular and invariant overrides, and naming collisions. Verify that an override replaces the default plural in validation and completion.

Completion criteria: examples define observable success before choosing the public API or implementation architecture.

## 3. Prove the hardest type behavior

- [ ] Identify the most uncertain TypeScript behavior required by the examples.
- [ ] Build the smallest focused experiment that proves or disproves it.
- [ ] Check inference, invalid-input handling, and compiler cost on representative cases.
- [ ] Record limitations and any necessary scope changes before expanding the implementation.
- [ ] Prove source item inference and contextual typing of registered predicate callbacks.
- [ ] Prove contextual callback inference for sibling `collection` and `extras` properties, mixed with direct-array registrations, without requiring a source helper.
- [ ] Prove literal preservation for `plural` overrides and type-level default derivation with `${Name}s`; ensure runtime name resolution uses the same rule.
- [ ] Adapt react-layout's recursive current-segment suggestion pattern to query grammar states; preserve validation of the full prefix.
- [ ] Add TypeScript language-service checks for actual completion entries and replacement behavior. Do not substitute compiler-only tests for editor behavior.
- [ ] Validate supplied literals recursively, resolve their subject vocabulary, infer parameter types, and map operations to result types.
- [ ] Prove operator selection from the whole field type, operator-specific operand inference, and incremental completion across multiword operators without widening accepted strings.
- [ ] Prove override inference without losing source contextual typing or allowing definitions to leak across collections.
- [ ] Prove incremental nested-scope completion and dotted outer-reference completion, preserving both operand types and outer result types.
- [ ] Prototype builder inference through chained and nested steps, including operator overrides and parameter inference.
- [ ] Verify contextual callback handles, distinguish literal and reference operands, reject invalid or out-of-scope references, and check all terminal result types and required parameter arguments.
- [ ] Verify conditional call arity for string queries and every builder terminal, including quoted dollar-prefixed literals and rejection of extra parameter keys from variables.
- [ ] Measure short and longer conjunctions before choosing a supported complexity budget.

Completion criteria: compiler checks prove whole-query safety and inference, language-service checks prove incremental completion, and both registration forms preserve contextual typing. Record compiler cost and known limitations before proceeding.

## 4. Build the smallest complete experience

- [ ] Choose the API and internal structure based on the proven examples.
- [ ] Implement the agreed first milestone in `packages/core`.
- [ ] Add meaningful type checks and runtime tests where runtime behavior exists.
- [ ] Provide a runnable or editor-friendly example that demonstrates the result.
- [ ] Implement runtime parsing and evaluation without `eval`, using the acceptance matrix to check agreement with type-level validation.
- [ ] Add the create-error dependency and implement the agreed runtime error family, with meaningful coverage for parse, registration, parameter, and evaluation failures and preserved causes.
- [ ] Verify first-match order, empty collections, source updates, and the chosen undefined-parameter behavior.
- [ ] Deliver collection-specific overrides and correlated nested conditions in their assigned milestones with matching compiler, language-service, and runtime checks.
- [ ] Implement `query.builder` in its assigned milestone and verify result parity with equivalent string queries, including nested conditions and overrides.

Completion criteria: another developer can reproduce the demonstration and understand the compiler's results.

## 5. Explain and explore

- [ ] Document how the type-level techniques work and where they stop working.
- [ ] Verify examples and the package with the repository's applicable checks.
- [ ] Revisit deferred experiments based on how interesting they are and what the first milestone reveals.

Completion criteria: the project delivers an understandable TypeScript showcase, with further work driven by the experiment's goals.

## Planning discipline

Update these notes as decisions are made. Distinguish confirmed requirements, proposals, and experimentally verified behavior. Avoid adding infrastructure or broadening the feature set unless it helps deliver an agreed demonstration.

The owner has authorized implementation in native GitHub stacked PRs. Keep the planning PR as the bottom layer and make each dependent implementation layer concrete and reviewable. The original planning task did not itself authorize implementation; the subsequent build request does.

## Implementation layers

1. Registered source foundation: direct arrays, configuration objects, getters, singular/plural resolution, all four unfiltered result operations, create-error-based failures, and native language-service completion checks. Implemented locally in the first dependent PR; filters and extras execution are not included.
2. Filter grammar: implemented in the next dependent PR with literal and parameter operands, registered extras, conjunctions and negation, type-dependent built-in operators, conditional parameter arity, and matching runtime behavior. Native language-service checks cover token boundaries and compiler rejections. Expression unions must be narrowed before calling to preserve conditional argument arity.
3. Operator overrides: explicit field-path targeting with shared runtime and type contracts, collection isolation, and completion coverage.
4. Correlated nested conditions: scope boundaries, outer-item references, compatible field comparisons, and optional nested-object behavior.
5. Fluent builder: immutable chains, all four terminals, typed parameters, and scoped callbacks using the same operator and evaluation semantics. Verify parity against string queries.

Prototype type inference as needed before each layer; these boundaries organize delivery and do not remove any required feature. Internal representation, composition details, error schema evolution, and complexity budgets can be refined as each layer supplies evidence.
