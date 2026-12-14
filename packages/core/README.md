# typed-natural-query

An experimental typed query language. The current foundation supports source registration and unfiltered collection, first-match, any-match, and no-match queries.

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

Extras are contextually typed during registration but are not yet executable query conditions. `where` clauses, parameters, nested conditions, operator overrides, and `query.builder` are not implemented in this layer. The project goals and plan at the repository root track that required scope.

Native TypeScript completions follow the current word and retain validated prefixes. Incomplete queries, widened query strings, widened plural overrides, and parameter arguments on unfiltered queries are rejected by the public types.

Runtime registration, syntax, and source-evaluation failures use `QueryRegistrationError`, `QuerySyntaxError`, and `QueryEvaluationError`, respectively. They share the exported `QueryError` family from `@jfdevelops/create-error`. Source-evaluation errors retain the original cause.
