# Type-dependent operators

Status: design proposal. Dollar-prefixed parameters, negated extras, and type-dependent operator selection are confirmed requirements. The inventory and detailed semantics below are recommendations to settle before implementation.

This design extends [the goals](goals.md) and [the plan](plan.md). It describes intended behavior, not currently implemented APIs.

## Parameters and extras

Use `$paramName` in query strings and ordinary property names in the argument object:

```ts
query('first part where id is $id', { id: partId });
query('parts where not open');
query('parts where kind is not web');
```

Extras are registered boolean predicates. `not open` negates the result of `open`; it is distinct from the `no parts` operation, which checks whether the entire filtered result is empty. Negation binds to the immediately following extra or comparison, not to the rest of the conjunction. General `not` before arbitrary expressions is outside this proposal.

## Proposed first-milestone vocabulary

| Field type                                           | Operators                                                      | Operand                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------- |
| String, number, or boolean, including literal unions | `is`, `is not`                                                 | A value assignable to the field type                            |
| String                                               | `contains`, `starts with`, `ends with`                         | Any string, including a substring not in a literal union        |
| Number                                               | `is greater than`, `is less than`, `is at least`, `is at most` | Any number, including a threshold not in a literal union        |
| Readonly or mutable array of supported primitives    | `contains`, `does not contain`                                 | A value assignable to the array element type                    |
| Readonly or mutable array                            | `is empty`, `is not empty`                                     | None                                                            |
| Nullable or optional supported field                 | `is null`, `is not null`, `is undefined`, `is not undefined`   | None; offer each pair only when that nullish member is declared |

String pattern negations such as `does not contain`, `does not start with`, and `does not end with` are natural extensions, but their inclusion in the first milestone remains open. Built-in comparisons on arbitrary objects, functions, symbols, dates, regular expressions, collection quantifiers, and ranges are deferred until their semantics and type support are designed. Nested objects are supported through scoped conditions rather than built-in whole-object comparison. Array equality is not proposed because reference versus structural equality would need a separate decision.

## Collection-specific operator overrides

Collection-specific operator overriding is required project scope. Keep it separate from `extras`: extras are named boolean predicates on an item, while operators accept field values and potentially typed operands. An `operators` property on the collection configuration is a candidate registration shape, not a finalized API.

Each override must define or capture the supported field types or paths, operand requirements, and runtime evaluator. Completion and validation must derive from the same definition as runtime behavior. Overriding an operator must not leave the original type contract active when its operand requirements change. Operator overrides for one collection must not leak into other collections.

Target explicit field paths first. A field-specific override replaces that operator's built-in validation, completion, and evaluation contract for that field within the collection. Design decisions still needed include whether new operator phrases are also supported, nested-field applicability and ownership, and phrase conflicts with built-ins. Type-wide or collection-wide fallback hierarchies are not required by this initial targeting policy. Collection-specific overrides must participate in string queries and `query.builder` consistently.

For correlated field comparisons, validate the referenced field's type against the effective operator's operand type. Evaluate both sides using the same outer item and current nested scope. Literals, `$parameters`, and field references need distinguishable grammar so bare string values cannot accidentally resolve as field references. Dotted outer references such as `parts.id` are required by the motivating nested example; the complete reference syntax remains to be finalized.

## Operator-specific inference

```ts
query('parts where kind is $kind', { kind: 'web' });
query('parts where name starts with $prefix', { prefix: 'web-' });
query('parts where priority is at least $minimum', { minimum: 3 });
query('parts where tags contains $tag', { tag: 'featured' });
query('parts where tags is not empty');
```

These examples assume matching fields exist in the registered part type. Equality against `kind: 'web' | 'backend'` accepts only that union. A prefix comparison against the same field accepts any string. A threshold comparison against `priority: 1 | 2 | 3` accepts any number. Array membership against `tags: readonly ('featured' | 'internal')[]` accepts only the element union. Unsupported operators must be rejected, such as `archived is greater than 3` for a boolean field.

Infer parameters from the operator's operand type, not always from the field type. Require repeated uses of a parameter to satisfy every use. A conflicting reuse fails rather than widening the parameter to a permissive union. Require every referenced parameter at execution and reject extra keys, including keys on objects supplied through variables. Expose the argument only when references exist, both on the string API and builder terminals. Never silently skip clauses for undefined. Quoted dollar-prefixed text is not a parameter reference. Parameter-name characters and diagnostics for undefined arguments still need to be finalized. Runtime parameter failures use the create-error-based error contract described in the goals.

## Runtime semantics proposal

Use strict primitive equality for `is` and its complement for `is not`, without coercion. String matching is case-sensitive. Numeric operators use numeric ordering. Array membership uses strict primitive equality; array emptiness means a length of zero. This proposal does not support object membership or deep equality.

For nullable fields, value operators require present operands: a missing or null value fails both positive and negative value comparisons. Explicit null and undefined operators handle absence. Thus `kind is not web` does not implicitly select missing kinds, and `tags does not contain featured` does not implicitly select missing arrays. This confirmed policy differs from the complement of equality across all JavaScript values. Empty arrays satisfy `is empty` and `does not contain`, and fail `contains`.

Recommend exposing specialized operators only when every non-nullish member of the declared field type supports them. A `string | number` field can use equality but not string matching or numeric ordering. Determine support from the whole type rather than accidentally distributing a conditional type over each union member. Fields typed `any`, `unknown`, or `never` need an explicit policy; do not silently expose every operator. Non-finite numbers also require a runtime policy before numeric semantics are considered complete.

## Incremental completion proposal

Completion must follow the operator's grammar state as well as the field type:

| Input at the cursor                 | Intended continuation                                    |
| ----------------------------------- | -------------------------------------------------------- |
| `parts where `                      | Fields, extras, and `not` when extras exist              |
| `parts where not `                  | Registered extras such as `open`                         |
| `parts where priority `             | `is`                                                     |
| `parts where priority is `          | Numeric operand entry, `not`, `greater`, `less`, or `at` |
| `parts where priority is greater `  | `than`                                                   |
| `parts where priority is at `       | `least` or `most`                                        |
| `parts where priority is at least ` | Numeric operand or `$parameter` entry                    |
| `parts where name `                 | `is`, `contains`, `starts`, or `ends`                    |
| `parts where name starts `          | `with`                                                   |
| `parts where tags does `            | `not`                                                    |
| `parts where tags does not `        | `contain`                                                |

These are next-token descriptions; the language-service prototype must verify actual completion entries and replacement spans. Literal suggestions, parameter entry, nullish branches, partial tokens, and multiword operators must coexist without accepting invalid complete expressions. A completed operand or no-operand operator allows a conjunction; `and` inside a quoted value must remain part of the value.

The existing equality-only completion examples in the goals document establish the minimum behavior, not an exhaustive list of suggestions after this proposal is adopted. A string field such as `kind` would also expose its supported string operators.
