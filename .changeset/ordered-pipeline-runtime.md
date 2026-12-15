---
'typed-natural-query': minor
---

Make ordered pipelines the default for collection queries, reusable definitions, and registries. Typed strings, callable refinements, and immutable fluent selection/filter stages share execution, projected output inference, namespaced parameters, quoted identifiers, and prepared `first`, `any`, and `none` terminals. Registry roots and selected-source accessors share operation/subject grammar, including `first user where ...`. Pipeline execution is eager and supports named source predicates before projection. Nested coalesce projections choose the first non-nullish argument, preserve falsy values, and infer fallback results and required parameters. Argument and alias suggestions follow the current projection shape. And continues the immediately preceding filter stage, with left-to-right per-row short-circuiting. Trailing first, any, none, and all close prepared pipelines with execution-only signatures. Prefix queries remain refinable and cannot be mixed with trailing terminals. It currently excludes or, sorting, grouping, and other functions. The deprecated `grammar: 'natural'` setting preserves legacy natural strings and flat parameters during migration.

Normalize `createQuery` to one configuration argument: `{ collection, extras?, grammar? }` for a bound collection or `{ sources, grammar? }` for a registry. Move direct arrays/getters into `collection`, wrap registry definitions in `sources`, and move second-argument options into the configuration. This replaces positional source/options calls and explicit source/predicate type arguments; inference comes from the supplied configuration.

Export documented configuration aliases and validate definitions at the argument boundary while preserving contextual predicate inference. Missing required execution values report an argument error rather than treating a valid source-aware expression as never.

Add typed field membership with `in $values`, readonly scalar lists, optional filter skipping, and narrowing to supplied element types. Membership arrays are validated and snapshotted before source evaluation.
