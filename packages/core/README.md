# typed-natural-query

An experimental typed query language with incremental string checking, registered source vocabulary, and inferred result and parameter types.

```ts
import { createQuery } from 'typed-natural-query';

const parts: { id: number }[] = [{ id: 1 }];
const query = createQuery({ part: parts });

query('parts'); // { id: number }[]
query('first part'); // { id: number } | undefined
query('any parts'); // boolean
query('no parts'); // boolean
```

Register arrays directly, or use a configuration object with `collection`, an optional literal `plural` override, and optional typed `extras` predicates. Collections can also be getter functions, evaluated when the query executes. Plurals default to the singular registry key followed by `s`.

```ts
const query = createQuery({
  person: {
    collection: () => parts,
    plural: 'people',
    extras: {
      identified: (person) => person.id > 0,
    },
  },
});

query('people');
query('first person');
```

Filter with registered extras, `not` before an extra, field comparisons, and `and` conjunctions:

```ts
query('people where identified');
query('first person where identified and id is $id', { id: 1 });
query('any people where id is at least 2');
query('no people where not identified');
```

An extra may share a field name: the bare name selects the extra, while a following operator selects the field comparison. For example, `id` can be an extra and `id is 1` can still compare the field.

Fields determine which operators and operands are accepted. Primitive fields support `is` and `is not`; strings additionally support `contains`, `starts with`, and `ends with`; numbers support `is greater than`, `is less than`, `is at least`, and `is at most`. Primitive arrays support membership with `contains` or `does not contain`; arrays support `is empty` and `is not empty`. Nullable and optional fields expose their corresponding explicit null or undefined checks. Value comparisons, including negative comparisons, do not match null or missing values.

Use `$name` for dynamic values. The parameter object is required only when parameters occur, its values are inferred from the operator, and unreferenced keys are rejected even on objects passed through variables. Without parameters, a second argument is not available. Quoted `$name` text remains a literal.

Both quote styles support spaces and reserved words inside strings, with escaped quotes, backslashes, and `\n`, `\r`, and `\t`. Bare single-word strings, decimal numbers with an optional leading minus, and booleans are supported. Names and keywords are case-sensitive. Spaces, tabs, and line breaks separate tokens; repeated and surrounding whitespace are accepted. Numeric operands must be finite; exponent notation and a leading plus are not numeric syntax. Dotted bare operands are reserved for the later field-reference layer; quote literal values containing dots.

Nested conditions, operator overrides, and `query.builder` remain planned. The project goals and plan at the repository root track that required scope.

Native TypeScript completions follow the current word and retain validated prefixes through subjects, fields, operators, operands, and conjunctions. Broad string operands offer quote and parameter entry points; finite literal fields offer their values. Incomplete queries, widened query strings or plural overrides, unresolved interpolated fragments, and parameter arguments on parameter-free queries are rejected by the public types. Fully literal template expressions retain validation and parameter inference. Narrow expression unions to a single literal before calling so parameter-dependent arity stays unambiguous. Widened or pattern-typed registry and extras keys cannot provide statically checked vocabulary.

Runtime registration, syntax, parameter, and evaluation failures use `QueryRegistrationError`, `QuerySyntaxError`, `QueryParameterError`, and `QueryEvaluationError`, respectively. They share the exported `QueryError` family from `@jfdevelops/create-error`. Source and extra failures retain the original cause. Runtime checks validate syntax, parameter presence and keys, and operator requirements available without type metadata. TypeScript field declarations and literal unions are erased; runtime parsing does not reconstruct them from empty collections or claim to replace input schemas.
