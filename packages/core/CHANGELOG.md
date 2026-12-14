# typed-natural-query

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
