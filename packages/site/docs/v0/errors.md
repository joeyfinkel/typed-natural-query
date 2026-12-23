---

title: Handle errors and limits
description: Recognize query failures and troubleshoot static and runtime checks.
order: 60
---

Catch exported error classes when a collection getter, predicate, or runtime input can fail. All query errors belong to the exported `QueryError` family.

## Catch an evaluation failure

```ts twoslash
import { createQuery, QueryEvaluationError } from 'typed-natural-query';

const query = createQuery({
  collection: (): { price: number }[] => {
    throw new Error('Collection unavailable');
  },
});

try {
  query('all');
} catch (error) {
  if (error instanceof QueryEvaluationError) {
    console.error(error.code, error.context, error.cause);
  } else {
    throw error;
  }
}
```

Source and predicate failures retain their original cause. Narrow thrown values before reading class-specific properties. To record failures from every execution, see [monitoring](./monitoring.md).

## Identify the stage

| Export                   | Code                  | Failure                                                   |
| ------------------------ | --------------------- | --------------------------------------------------------- |
| `QueryRegistrationError` | `invalidRegistration` | Invalid source configuration or names                     |
| `QuerySyntaxError`       | `invalidQuery`        | Invalid grammar or unknown runtime vocabulary             |
| `QueryParameterError`    | `invalidParameters`   | Missing, extra, or invalid parameter values               |
| `QueryEvaluationError`   | `evaluationFailed`    | Collection reads, row validation, or predicate evaluation |
| `QueryError`             | Shared base           | Catch the family with `instanceof QueryError`             |

Errors expose `code` and structured `context`. Syntax context contains the caller's expression and reason, with an optional position. Registration context contains a subject and reason; parameter context contains a parameter and reason; evaluation context contains a subject and optional field. Constructor declarations are in the [generated reference](./reference.md).

## Resolve static errors

Check spelling, field type, result prefix, and parameter arguments. Keep the expression a complete literal. Editing states such as `where price` offer completions but cannot execute. Narrow expression unions before calling; do not cast a runtime string into the checked API.

An empty runtime collection cannot reveal erased field declarations or literal unions to the parser. Keep expressions checked at the call site. Correlated nesting and custom operators are future layers. Fluent stages and complete strings use the same parameter and evaluation errors. See [the mental model](./concepts.md) for the supported scope.
