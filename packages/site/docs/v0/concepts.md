---

title: How the words get their types
description: Understand collections, checked expressions, inferred results, and runtime evaluation.
order: 20
---

How can a string know the shape of your data? `createQuery` carries a collection's item type into a function whose argument is checked against the query grammar. The string stays readable while the type system constrains its words.

## Collection → vocabulary → result

A collection is a readonly or mutable array of objects, or a synchronous getter returning one. A bound query selects that collection before you write the expression. A registry selects from multiple named collections.

The item type supplies field names, compatible operators, and literal values. An **extra** is a named boolean predicate that adds domain vocabulary. For example, `inStock` can stand for `product.stock > 0`. Extras do not change the item type.

| Bound expression             | Result                              |
| ---------------------------- | ----------------------------------- |
| `all` or `where ...`         | Array of matching items             |
| `first` or `first where ...` | First matching item, or `undefined` |
| `any` or `any where ...`     | Whether a match exists              |
| `none` or `none where ...`   | Whether no matches exist            |

Filtering preserves the collection's item type. It does not narrow a union of item types into a new return type based on the condition.

## Editing time and execution time

TypeScript checks literal expressions incrementally and infers `$parameter` arguments. It rejects unknown words and incompatible argument types before execution. Narrow expression unions before calling; broad strings and unresolved interpolation cannot be checked as complete queries.

At execution, the library parses the expression, validates parameters, reads the collection, and evaluates matches. A getter runs at query execution time, so later calls can see updated data. Calls are synchronous. Rows must be objects and arrays must be dense; primitive rows and sparse arrays fail evaluation.

Runtime checks cannot recover erased TypeScript declarations or literal unions from an empty collection. This language is for querying collections, not validating arbitrary external data.

## What the language covers

The current language combines extras, their `not` form, field comparisons, and `and`. Immutable builders compose the same flat conditions. It does not implement `or`, sorting, projection, nested field traversal, joins, asynchronous sources, or custom operator overrides. Use it for synchronous in-memory selection where this vocabulary fits.

See [type inference examples](./type-safety.md), [field operators](./operators.md), and [registries](./multiple-collections.md). The [generated reference](./reference.md) records public declarations.

To share filters across helpers and collections, use [reusable definitions and builders](./reusable-queries.md). To inspect queries in a React application, enable [query devtools](./devtools.md).
