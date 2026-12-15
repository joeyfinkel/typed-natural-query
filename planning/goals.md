# Project goals

Status: the public query model supports subject-based strings and bound source-free strings together. Source registration and filters are implemented; schema-derived definitions and callable prepared queries are implemented on the current feature branch; overrides and correlated nesting remain subsequent layers.

## Purpose

Build something fun that demonstrates the extent of what TypeScript can do. Discovering what the type system can express is a central part of the project. Keep goals and plans in the repository and verify the hard typing claims before expanding the implementation.

The founding conversation progressed from repeated array predicates to a registered, English-like query language. The owner subsequently selected source-free query strings and requested both single-source and registry entry points. These notes describe that current direction without depending on the external conversation.

## Public entry points

A single array or getter returns a callable query with its item type and optional extras captured by the higher-order function:

```ts
const query = createQuery(parts, {
  extras: {
    open: (part) => !part.archived,
    app: (part) => appKinds.includes(part.kind),
  },
});

query('where open and kind is web');
query('first where id is $id', { id: partId });
```

A single-source configuration object is also accepted: `createQuery({ collection: parts, extras })`. Predicate callbacks infer their item types from the collection without annotations or a `defineSource` helper.

A registry returns a callable subject-based query with source-specific functions selected by plural property names. Binding adds accessors without replacing the callable; the callable requires an explicit subject:

```ts
const queries = createQuery({
  part: {
    collection: parts,
    extras: {
      open: (part) => !part.archived,
    },
  },
  user: users,
  person: {
    collection: people,
    plural: 'people',
  },
});

queries.parts('where open and kind is web');
queries.users('any where role is admin');
queries.people('first where id is $id', { id: personId });
queries('parts where open and kind is web');
queries('first person where id is $id', { id: personId });
```

Registry keys are canonical singular names. Append `s` to derive the accessor unless the source configuration supplies a literal `plural` override. Irregular and invariant forms use overrides, such as `person` to `people` and `fish` to `fish`. This is a predictable naming rule, not an English inflection engine. The plural names both a bound function property and the collection in subject-based strings.

Both forms share the same grammar, field and extra vocabulary, operator contracts, parameter inference, runtime semantics, and errors. Registration must reject ambiguous accessor names. Widened or pattern-typed names cannot introduce statically unchecked vocabulary.

## Result operations

| Bound query expression             | Intended result     | Behavior                       |
| ---------------------------------- | ------------------- | ------------------------------ |
| `where open and kind is web`       | `Part[]`            | All matching items             |
| `first where open and kind is web` | `Part \| undefined` | First match in source order    |
| `any where open and id is $id`     | `boolean`           | Whether a match exists         |
| `none where kind is backend`       | `boolean`           | Whether no match exists        |
| `all`                              | `Part[]`            | Entire source                  |
| `first`                            | `Part \| undefined` | First item                     |
| `any`                              | `boolean`           | Whether the source is nonempty |
| `none`                             | `boolean`           | Whether the source is empty    |

An explicit `all where ...` expression is also supported. Use `none` rather than the previous `no subjects` phrasing. Empty input and an unfinished `where` clause are editing states, not executable queries. The old `parts where ...` and `first part where ...` forms are not accepted by the public bound functions.

## Incremental typing contract

The entire query must be type-safe part by part. Retain and validate previous tokens and suggest only valid continuations for the selected source, field, and operator. Whole-string validation alone is insufficient. Follow the incremental current-segment checking approach from the owner's react-layout package, adapting it to query grammar states rather than enumerating all complete expressions.

| Input at the cursor                       | Expected suggestions or validation                                 |
| ----------------------------------------- | ------------------------------------------------------------------ |
| Empty string                              | `where`, `all`, `first`, `any`, `none`                             |
| `where `                                  | Selected source fields and extras, plus `not` when extras exist    |
| `where kind `                             | Operators valid for that field type                                |
| `where kind is `                          | Compatible literal options, `$` parameter entry, and `not`         |
| `where priority is greater `              | `than`                                                             |
| `first where kind is `                    | The same field-specific options with the operation prefix retained |
| `where kind is web and `                  | Selected source fields and extras again                            |
| Invalid earlier token followed by a space | Reject; do not resume suggestions from a valid suffix              |

Check actual TypeScript language-service completions and replacement behavior as well as compiler acceptance. Keep broad string and numeric operand entry useful without widening the accepted language. Reject unresolved interpolated fragments; fully literal template expressions retain validation and parameter inference. Narrow expression unions before calling to preserve conditional parameter arity.

## Conditions, parameters, and execution

Support registered boolean extras, `not` before an extra, conjunctions, and field-type-dependent operators. Collection-specific operator overrides are required separately from extras, with the same operand contract used for validation, completion, and evaluation. See [the operator design](operators.md) for implemented built-ins and the planned override mechanism.

An extra may share a field name. Its bare name selects the extra; a following operator selects the field comparison. Keep this disambiguation identical in the type-level and runtime parsers.

Use `$paramName` in query text and ordinary keys in its argument object. The argument exists only when actual parameter references occur, is required in that case, and rejects unreferenced keys even through variables or union object types. Repeated references must have compatible operand requirements. A quoted `$name` remains literal text. Undefined never silently disables a clause.

Value comparisons require present operands, including negative comparisons. Explicit nullish operators handle absence. Supported numeric operands are finite; equivalent decimal spellings retain numeric-literal inference. Type declarations and literal unions are erased and cannot be reconstructed at runtime from empty collections.

Accept arrays and getter functions as sources, including getters in `collection`. Evaluate getters at execution. Replacing a caller's array variable does not rebind a directly registered array. Preserve source order and keep sorting outside the first grammar. The original web-first fallback still requires an ordered source to claim equivalent behavior.

## Nested conditions and outer references

Correlated nested conditions remain required scope. In the registry form, the selected source name provides the outer binding for examples such as:

```ts
queries.parts('where open and kind where id is greater than parts.id');
```

Here `kind` is an object rather than the string-valued kind used in earlier examples. Entering `kind where` changes the current scope; unqualified `id` belongs to that nested object, while `parts.id` refers to the current outer part. The expression means `parts.filter((part) => !part.archived && part.kind.id > part.id)` and returns outer items according to the result operation.

An unparenthesized nested condition runs to query end. Use `kind where (...)` when outer conditions follow; closing the body restores outer scope. A missing nested object fails the nested condition. Retain type-safe outer references and incremental dotted-path completion. Outer extras must not silently become predicates on nested objects.

Define the canonical outer-reference name for a single-source query before implementing nesting, because no variable or collection name is present in its registration. Deeper ancestor names and shadowing also need explicit rules. Cross-collection joins and quantifiers remain separate deferred features.

## Callable builder

Prepare a result operation and conditions with `build`, then refine the returned query function with additional typed strings. The operation remains fixed. A reusable definition receives its collection when executed; a bound query or registry accessor already has its source selected.

```ts
const webApp = partQueries.build('first where open and kind is web');
const selectedWebApp = webApp('and id is $id?');
webApp(parts);
selectedWebApp(parts, { id: partId });

const bound = createQuery(parts).build('first where open');
bound();
bound('and id is $id')({ id: partId });
```

Refinements are immutable and keep the complete accumulated expression checked, including parameter compatibility and completion. Use `and` after existing conditions, or `where` to start conditions on an unfiltered query such as `build('first')`. Parameters are supplied only at execution. The initial implementation supports the flat string grammar and shares parsing, runtime operators, and errors with ordinary queries.

The previous method-chain proposal is superseded by this higher-order callable API. Correlated nested scopes, field references, and operator overrides remain required future work and must eventually compose with prepared strings consistently.

## Runtime errors

Use `@jfdevelops/create-error` for distinguishable registration, syntax, parameter, and evaluation failures. The implemented family exports `QueryError`, `QueryRegistrationError`, `QuerySyntaxError`, `QueryParameterError`, and `QueryEvaluationError`. Preserve original causes from source and predicate failures. Diagnostics should expose the caller's source-free expression rather than an internal parser representation.

Runtime errors complement compiler diagnostics; the error library does not implement IntelliSense or static type messages. Evolve error schemas and override handling consistently across both public entry points and the future builder.

## Remaining design work

- Finalize field-specific override registration, new operator phrases, and nested-field ownership.
- Choose single-source outer-reference naming and deeper scope-shadowing rules.
- Define builder composition, ancestor handles, and reference lifetimes.
- Set practical compiler complexity limits and decide whether compiled queries are cached.
- Define escaping for dotted field names and any separate runtime-only dynamic-string API.

Arbitrary natural-language interpretation, joins, aggregation, disjunctions, automatic singularization, and discriminated-union result narrowing remain deferred. Overrides, correlated nesting, and the builder remain required project scope.

See [the project plan](plan.md) for delivery order and verification.
