# Project goals

Status: founding conversation incorporated on 2026-12-13. API spelling and grammar details remain proposals until validated.

## Purpose

Build something fun that demonstrates the extent of what TypeScript can do. The experience of discovering what the type system can express is a central part of the project.

Establish goals and a plan in this repository before starting implementation.

## Source of intent

The project owner supplied the founding conversation directly. It began with repeated array predicates, progressed to a string-literal query language, and established that the subject belongs inside the query. A higher-order function registers the data and captures its types before returning the query function. This document captures that direction without requiring access to the original conversation.

## Confirmed goals

- Make the project enjoyable to build and explore.
- Showcase TypeScript's capabilities.
- Express complete queries in English-like string literals, including the collection being queried.
- Register data through a higher-order function so subjects, fields, values, and domain vocabulary are checked against the registered types.
- Validate the entire query incrementally, part by part, with context-specific IntelliSense at each space and while completing the current token. Whole-string validation alone does not satisfy this requirement.
- Include all four result operations in the first milestone: collection, first match, any match, and no matches.
- Spell dynamic parameters as `$paramName`; infer each argument's type from its field and operator.
- Expose a parameter argument only when the query references parameters; require the inferred argument object in that case and reject extra keys.
- Use `@jfdevelops/create-error` for custom runtime error families.
- Support `not open` for negating registered extras. Field operators must depend on the field's type, with incremental completion throughout multiword operators.
- Allow collection-specific operator overrides, separate from named boolean extras, with matching type-level validation, completion, and runtime evaluation.
- Support nested conditions with a current nested scope and correlated references to the current outer item.
- Expose the fluent `query.builder.from(...)` API alongside the callable string API, sharing its registered context, type safety, and execution semantics.
- Accept collections directly or through a configuration object; do not require a `defineSource` helper.
- Register singular subject names. Derive each plural by appending `s` unless its configuration supplies an explicit `plural` override.
- Use natural-English operation prefixes: `first` before a registered singular subject, and `any` or `no` before its plural form. Collection queries begin with the plural form. Empty-input completion offers plural forms and these operation prefixes.
- Keep the project's goals and implementation plan in the repository.

## Intended experience

The proposed registration API below illustrates the intended relationship between data, vocabulary, and queries. Direct collections and configuration objects are required registration forms. The `collection` and `extras` property names are working names; the exact shape remains to be proven for contextual inference.

```ts
const query = createQuery({
  part: {
    collection: parts,
    extras: {
      open: (part) => !part.archived,
      app: (part) => appKinds.includes(part.kind),
    },
  },
  user: users,
  person: {
    collection: people,
    plural: 'people',
  },
});

query('parts where open and kind is web');
query('users where role is admin');
```

Registration supplies both runtime collections and the types used for validation. Each subject owns its vocabulary: `open` registered for parts does not become a valid predicate for users. Predicate callbacks must infer their item types from their sibling collection without a separate helper or explicit callback annotations. Direct collections still expose their fields and field values.

Registry keys are the canonical singular names. Both `part: parts` and `part: { collection: parts }` register `part` for first-match queries and default to `parts` for collection, any-match, and no-match queries. A literal `plural` override replaces that default, so `person: { collection: people, plural: 'people' }` exposes `person` and `people`, not `persons`.

Appending `s` is a predictable naming default, not a general English inflection engine. Irregular or differently suffixed names require explicit overrides, such as `person` → `people` and `category` → `categories`. Invariant nouns can explicitly use the same name, such as `fish` → `fish`; operation context distinguishes singular and plural usage. Preserve override literal types, derive defaults at the type level with `${Name}s`, and use exactly the same names at runtime. Registration validation should check naming ambiguity and reserved-word collisions; it should not claim to verify arbitrary English grammar.

The motivating examples use parts with an `id`, an `archived` flag, and a `kind`. `open` means not archived; `app` represents a domain-specific set of kinds. Those meanings belong in registration rather than in the query engine.

## Incremental typing contract

Incremental checking and completion are core functionality. At every stage, retain and validate the previous tokens, resolve the current grammar state, and offer only the legal next tokens for the selected subject and field. Never fall back to unrestricted strings to make an incomplete expression typecheck. An editable prefix is not a complete executable query.

For an example registry with singular keys `part` and `user`, where part kinds are `web` and `backend`, the intended completion behavior is:

| Input at the cursor            | Expected suggestions or validation                                         |
| ------------------------------ | -------------------------------------------------------------------------- |
| Empty string                   | Registered plural subjects plus `first`, `any`, and `no`                   |
| `first `                       | Registered singular subjects: `part`, `user`                               |
| `any ` or `no `                | Registered plural subjects: `parts`, `users`                               |
| `first part `                  | `where`                                                                    |
| `parts `                       | `where`                                                                    |
| `parts where `                 | Part fields and extras such as `kind`, `id`, `archived`, `open`, and `app` |
| `parts where kind `            | `is`, `contains`, `starts`, or `ends`                                      |
| `parts where kind is `         | `web`, `backend`, or `not`; parameter entry must also remain supported     |
| `parts where kind is not `     | Values compatible with the part kind, without another `not`                |
| `parts where kind is web `     | `and` to begin another clause                                              |
| `parts where kind is web and ` | Part fields and extras again                                               |
| `parts where role `            | Reject the invalid field; do not resume valid suggestions after it         |

Partial tokens should retain useful completions, such as completing `ki` to `kind`. Suggestions for another subject must not leak into the current subject. After `is`, options must come from the chosen field's type; broad string and numeric fields require an explicit completion policy because their values cannot be exhaustively enumerated. Negated equality with `is not` belongs in the first milestone and must work consistently with literals and parameters.

The implementation must follow the incremental segment-checking approach requested from the owner's react-layout package. Inspection found a `CheckedPath<Allowed, Input>` type that recursively narrows allowed suffixes at each separator, preserves valid complete input, and returns current-segment suggestions for invalid or incomplete input. Adapt that mechanism to query grammar states and space-separated tokens rather than enumerating complete query strings. This is an implementation reference, not a dependency requirement.

Verify completion contents and replacement behavior with TypeScript language-service tests at empty input, each space, partial tokens, invalid earlier tokens, and completed expressions. Compiler acceptance tests alone cannot prove IntelliSense behavior. Include return and parameter inference checks so completion support cannot silently weaken complete-query validation.

## First milestone

Build a constrained English-like language with registered subjects, subject-specific predicates, field equality and negation, conjunctions, parameters, and all four result operations. Incremental validation and completion are required throughout. The selected syntax uses natural-English operation prefixes as shown below.

| Query                                                 | Intended result            | Behavior                       |
| ----------------------------------------------------- | -------------------------- | ------------------------------ |
| `parts where open and kind is web`                    | `ProjectPart[]`            | All matching parts             |
| `first part where open and kind is web`               | `ProjectPart \| undefined` | First match in source order    |
| `first part where open and kind is web and id is $id` | `ProjectPart \| undefined` | First match with a supplied ID |
| `any parts where open and app and id is $id`          | `boolean`                  | Whether a match exists         |
| `parts where open`                                    | `ProjectPart[]`            | All non-archived parts         |
| `no parts where kind is backend`                      | `boolean`                  | Whether no match exists        |

Resolve the singular key and its derived or overridden plural to the same collection, item type, fields, and extras. `first` accepts singular keys; collection queries, `any`, and `no` accept plural forms. Reject forms such as `first parts` and `any part` when the subject is registered as `part` with plural `parts`.

TypeScript should reject unknown subjects, fields from another subject, unregistered predicates, incompatible literal values, unsupported operators for the field type, and missing or incorrectly typed parameters. For example, `parts where role is admin` is invalid when only users have a `role`; `kind is weeb` is invalid when `weeb` is outside the declared kind union; `{ id: 123 }` is invalid when `$id` compares a string field. The argument object uses ordinary keys, such as `{ id: partId }`, without the `$` prefix.

See [the operator design](operators.md) for the proposed type-dependent vocabulary, operand inference, runtime semantics, and incremental completion examples. The requirement for type-dependent operators is confirmed; the exact operator inventory and edge-case policies remain proposals.

## Nested conditions and outer references

Support queries such as:

```ts
query('parts where open and kind where id is greater than parts.id');
```

This example uses a different part shape from the earlier string-valued `kind`: here each part has numeric `id`, boolean `archived`, and a nested `kind: { id: number }`. The intended behavior is equivalent to `parts.filter((part) => !part.archived && part.kind.id > part.id)`.

Entering `kind where` changes the current scope to the nested kind object. Unqualified `id` resolves to that object's ID. `parts.id` refers to the current outer part, not the IDs of all items in the registered collection. Validate both operands against the selected operator and retain outer bindings while descending into nested scopes. The query still returns outer parts, an optional outer part, or a boolean according to its operation.

Completion must follow nested fields and dotted outer references one segment at a time. Fields, extras, and operators must remain scoped; outer extras must not silently become predicates on nested objects. An unparenthesized nested condition runs to the end of the query. Use `kind where (...)` when outer conditions follow; closing the parentheses restores the outer scope. A null or undefined nested object makes its nested condition false. Name shadowing and deeper ancestor naming still need explicit grammar rules. Cross-collection quantifiers and joins remain separate features.

## Builder API

The returned query function exposes `query.builder.from(pluralSubject)`. The selected builder design uses `where` for the first condition, `and` for conjunctions, and whole operator phrases as arguments. Negated extras use `whereNot`. These are design commitments to implement and verify, not currently available exports.

```ts
query.builder.from('parts').where('open').and('kind', 'is', 'web').all();

query.builder.from('parts').whereNot('open').all();
```

Terminal methods select the result operation: `.all()` returns the outer item array, `.first()` an outer item or undefined, `.any()` a boolean indicating a match, and `.none()` a boolean indicating no matches. Every terminal uses the same plural subject selected by `from`; singular names are needed for the string API's `first part` phrasing, not for switching builder operations.

Use `query.param(name)` as an explicit operand reference corresponding to `$name` in string queries. Infer the parameter type from every comparison that uses it and supply values at the terminal method:

```ts
query.builder.from('parts').where('id', 'is', query.param('id')).first({ id: partId });
```

Nested conditions use callback scopes. With the nested-object part shape described above, the callback receives a nested condition builder and an outer-item reference handle:

```ts
query.builder
  .from('parts')
  .where('open')
  .and('kind', (kind, parts) => kind.where('id', 'is greater than', parts.field('id')))
  .all();
```

`kind` exposes nested fields; `parts.field('id')` is a typed reference to the outer item's field. These callback parameters are handles, not runtime data items. Returning the nested condition closes that scope; subsequent outer chaining resumes the outer scope. The callback must preserve contextual typing without annotations. Deeper ancestor access and reference lifetime rules still need to be specified.

IntelliSense narrows subject, field or extra, operator, and operand arguments in sequence. Operators remain complete phrases such as `'is greater than'` rather than word-by-word method chains, allowing collection-specific overrides to appear in the same operator argument. Literal operands, parameter references, and field references remain distinguishable.

The builder must use the same source registry, singular/plural resolution, operator definitions and overrides, nested-scope rules, and result semantics as string queries. Each step should preserve field, operand, parameter, and result types rather than falling back to untyped strings or values. Equivalent builder and string queries must produce the same results. Decide whether the builder constructs text, a structured query representation, or both during design; reusing a shared representation is a proposal, not a settled architecture.

Builder chains are immutable. Branching from an existing builder must not modify that builder or another branch. Terminal methods can execute immediately after `.from()` without conditions.

## Agreed execution and language behavior

Accept array sources and getter functions, including getters in the `collection` property. Evaluate getters when executing a query so a reused query or builder sees the current source. Arrays refer to the registered array; replacing a caller's variable does not rebind that source.

Allow unfiltered queries: `parts`, `first part`, `any parts`, and `no parts`. They apply their result operation to the entire source. Incomplete expressions remain eligible for editor completion, but must not be accepted as executable queries.

Support quoted strings, bare single-word strings, numbers, and booleans. Names and keywords are case-sensitive. Quoted values are always literals; dotted operands such as `parts.id` are field references. Define escaping for literal dots in names and exact quote, numeric, and whitespace rules in the grammar rather than guessing from input.

Require every referenced `$parameter` at execution. Repeated uses must have mutually compatible operand requirements; reject incompatible reuse rather than widening the parameter type. Undefined must never silently disable a clause. Where the selected operand contract permits undefined, absence is handled by explicit nullish semantics rather than skipped filtering.

The second argument to `query` exists only for expressions containing actual parameter references. For parameter-free queries, accept exactly the expression argument, not an optional empty parameter object. Apply the same rule to builder terminals: no arguments without `query.param(...)` references, and a required inferred parameter object when references exist. A quoted string containing `$id` is a literal and does not introduce a parameter. Reject unreferenced parameter keys, including when the argument object comes from a variable rather than an inline literal.

```ts
query('parts where open');
query('parts where id is $id', { id: partId });

// Intended compile-time errors:
query('parts where open', {});
query('parts where id is $id');
query('parts where id is $id', { id: partId, unused: true });
```

Value comparisons require present operands: a missing field does not match `kind is not web`. Explicit `is null`, `is not null`, `is undefined`, and `is not undefined` operations handle absence. A null or undefined value fails both positive and negative value comparisons. This policy applies consistently to string and builder queries.

## Custom runtime errors

Use the owner's `@jfdevelops/create-error` library to define custom runtime errors. Local inspection confirmed the package supports configurable typed error families; choose the dependency version and schema integration during implementation rather than adding dependencies in this planning task.

Provide distinguishable failures for invalid registration, malformed queries, invalid parameters, and evaluation failures. The precise exported error names and payload schemas remain to be designed. Include useful structured context, such as the query location, subject, field, operator, or parameter name where applicable. Define how source getters and user-supplied predicates or operators propagate failures, preserving original causes when wrapping them. String queries and builders should use a consistent error contract.

Runtime errors complement compiler diagnostics; create-error does not implement incremental TypeScript error messages or IntelliSense. Verify runtime validation for JavaScript callers and inputs that bypass static checks without claiming type erasure permits validating every TypeScript field constraint at runtime.

The runtime parser must execute the same language that the type-level validator accepts. Types provide editor feedback and inference; runtime functions parse and evaluate queries. The original conversation's small template-literal example only handled single clauses and did not prove the full design.

## Proposed success criteria

- A small set of compelling examples makes the project's central trick obvious.
- Each example explains what TypeScript knows, infers, or rejects, and why that is interesting.
- Compiler checks demonstrate the promised behavior with both accepted and rejected inputs.
- The project explains the techniques and limitations well enough for another developer to experiment with them.
- Any runtime behavior is clearly distinguished from work performed by the type system.
- Subject selection determines the available vocabulary and element type, while the operation determines whether the result is an array, an optional item, or a boolean.
- Type-level validation and runtime execution agree on a shared set of valid and invalid examples.
- Query complexity and compiler performance are measured before expanding the grammar.
- Completion checks prove that the editor offers the correct next part throughout the query, including negation and subject-specific field values.

## Initial boundaries

Use controlled English with a defined grammar. Dynamic values should use parameters. Parse recognized syntax without `eval`. Explore recursive validation of the supplied literal rather than enumerating every possible query string.

Keep ordering outside the first grammar. Source order determines the first match, so callers can register a suitably ordered source when priority matters. The motivating web-first fallback cannot be replaced by an unordered first match; it needs a separate example before claiming equivalent behavior.

Arbitrary natural-language understanding, joins and cross-collection quantifiers, aggregation, disjunctions, automatic singularization, and result narrowing to discriminated-union members are deferred proposals for exploration, not first-milestone promises. Nested conditions, correlated outer-item references, collection-specific operator overrides, and `query.builder` are required project scope; their implementation order and milestone boundaries must be established in the plan. Production-scale completeness is not a prerequisite for a successful TypeScript showcase.

## Decisions still open

- What are the exact whitespace, quote-escaping, numeric-literal, parameter-name, reserved-word, and dotted-name escaping rules?
- How should undefined operands be diagnosed when their declared types permit them?
- What should happen for malformed queries supplied through JavaScript or widened strings, and are dynamic strings supported at all?
- Should compiled queries be cached, and what compiler complexity limits should be documented?
- What ambiguity checks should apply across singular keys, derived or overridden plural names, and reserved words? Explicit invariant pairs such as `fish` → `fish` must remain supported.
- How should completion present parameter syntax and fields with non-enumerable values?
- What registration shape should expose field-path operator overrides, and how should new phrases and nested-scope ownership behave?
- How should outer-reference names and shadowing behave across deeper nesting?
- How should builder composition behave, how are deeper ancestor handles exposed, and how are escaped scope references rejected? In which milestone should the builder ship?
- What public error names, context schemas, schema integration, and wrapping policy should the create-error-based runtime error family expose?

## Current repository

The workspace contains a single package, `packages/core`, named `typed-natural-query` at version `0.0.0`. The source foundation and filter layer implement registration, all four operations, extras, conjunctions, typed built-in operators, parameters, and native completion tests. Collection-specific overrides, correlated nesting, and the fluent builder remain required subsequent layers.

See [the implementation plan](plan.md) for the proposed sequence of work.
