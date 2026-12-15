# typed-natural-query

An experimental query language with incremental TypeScript checking, source-specific vocabulary, and inferred result and parameter types. Select the source in the string or through a bound accessor.

```ts
import { createQuery } from 'typed-natural-query';

const parts: { id: number; archived: boolean; kind: 'web' | 'backend' }[] = [{ id: 1, archived: false, kind: 'web' }];
const query = createQuery({
  collection: parts,
  grammar: 'natural',
  extras: {
    open: (part) => !part.archived,
  },
});

query('where open and kind is web'); // Part-shaped array
query('first where id is $id', { id: 1 }); // Item or undefined
query('any where open'); // boolean
query('none where kind is backend'); // boolean
```

Pass one configuration object. Use `collection` for an array or execution-time getter, with optional `extras`:

```ts
const query = createQuery({
  collection: () => parts,
  grammar: 'natural',
  extras: {
    open: (part) => !part.archived,
  },
});

query('where open');
```

Register multiple sources to select a bound function by its plural accessor:

```ts
const queries = createQuery({
  grammar: 'natural',
  sources: {
    part: {
      collection: parts,
      extras: {
        open: (part) => !part.archived,
      },
    },
    person: {
      collection: parts,
      plural: 'people',
    },
  },
});

queries.parts('where open and kind is web');
queries.people('first where id is $id', { id: 1 });
queries('parts where open and kind is web');
queries('first person where id is $id', { id: 1 });
queries('any parts where open');
queries('no parts where open');
```

Keys inside `sources` are singular. Accessors default to the key followed by `s`; literal `plural` overrides handle irregular or invariant names. Source configurations infer predicate item types from their sibling collection. The returned function accepts subject-based strings and exposes bound accessors at the same time. Both forms share registration, parsing, execution, and parameter validation. Provide exactly one of `collection` or `sources`; put `grammar` and collection-level `extras` in the same configuration object.

Only guaranteed names are exposed: optional direct-source extras do not add predicate vocabulary, and a conditional source definition with different effective plurals must be narrowed before selecting its accessor. Configured sources can use inherited collection getters. Sources are dense arrays of TypeScript objects, including array or callable rows; sparse arrays and primitive rows fail evaluation consistently.

Bound unfiltered expressions are `all`, `first`, `any`, and `none`. An explicit `all where ...` is also accepted. Subject-based expressions start with the plural name, `first` followed by the singular name, or `any` / `no` followed by the plural name. Each supports an optional `where` clause. Empty input and unfinished conditions are editing states, not executable queries. A single generic call signature infers arrays, an item or undefined, or a boolean from the expression in each form.

Use registered extras, `not` before an extra, field comparisons, and `and` conjunctions. An extra can share a field name: its bare name selects the extra, while a following operator selects the field comparison.

Primitive fields support `is` and `is not`. Strings add `contains`, `starts with`, and `ends with`; numbers add `is greater than`, `is less than`, `is at least`, and `is at most`. Primitive arrays support membership with `contains` or `does not contain`; arrays support `is empty` and `is not empty`. Optional or nullable fields expose explicit absence checks. Value comparisons, including negative comparisons, do not match null or missing values.

Use `$name` for required dynamic operands and `$name?` for optional operands. An omitted or undefined optional operand skips its condition; null does not skip validation. The parameter object can be omitted when every operand is optional. Parameter values have operator-inferred types, and unreferenced keys are rejected even through variables or union object types. Quoted `$name` and `$name?` are literal text. All query entry points use the same parameter rules.

Both quote styles allow spaces and reserved words in strings, with escaped quotes, backslashes, and `\n`, `\r`, and `\t`. Bare strings, booleans, and finite decimal numbers with an optional minus are supported. Equivalent decimal spellings preserve numeric-literal inference. Names and keywords are case-sensitive; repeated and surrounding whitespace is accepted. Exponents and a leading plus are not numeric syntax. Quote literal values containing dots; field references belong to the later nesting layer.

IntelliSense starts with `where`, `all`, `first`, `any`, and `none`, then follows the selected source's fields, extras, operators, values, and conjunctions. Incomplete queries, unresolved interpolation, widened names, and wrong parameter arguments fail statically. Fully literal templates retain inference. Narrow expression unions before calling. Broad or pattern-typed vocabulary cannot introduce unchecked names.

Runtime registration, syntax, parameter, and evaluation failures use the exported `QueryError` family from `@jfdevelops/create-error`. Original source and predicate failure causes are retained. Syntax errors refer to the caller's source-free expression. Runtime parsing cannot reconstruct erased TypeScript fields or literal unions from empty collections.

Collection-specific operator overrides and correlated nested scopes remain future layers. The builder currently supports the same flat conditions as string queries.

## Default pipelines

Pipelines are the default and expose ordered `select` and `where` stages and fluent methods without a grammar option. They use `=` and numeric `>`. Parameter values go under `where` or `select` according to their use. The earlier natural grammar is available through the deprecated `grammar: 'natural'` setting, used by the compatibility examples above.

```ts
const query = createQuery({ collection: parts });
const rows = query('select id, archived as hidden where hidden = false select id');
const sameRows = query.select('id, archived as hidden').where('hidden = false').select('id').run();
const constants = query("select 'something' as label");
```

Use double quotes for field names that need quoting, such as `select "id"`. Single quotes create literal text, which requires an `as` alias. In a default registry, select a source before using fluent methods, for example `queries.parts.select('id').run()`. Subject-based strings and source accessors share operation grammar: `queries('first part where id > $id', { where: { id: 0 } })` and `queries.parts('first part where id > $id', { where: { id: 0 } })` select the same row.

## Reusable definitions

Define a vocabulary once, then bind collections with `on`. Queries are checked against the concrete shape while results preserve the caller's item subtype, including inside generic functions. Parsed expressions are cached per definition; collections and parameter values are read on each execution.

```ts
import { defineQuery } from 'typed-natural-query';
import { z } from 'zod';

const partSchema = z.object({ id: z.number(), archived: z.boolean(), kind: z.enum(['web', 'backend']) });
type Part = z.output<typeof partSchema>;

const partQueries = defineQuery({ input: partSchema, extras: { open: (part) => !part.archived }, grammar: 'natural' });

function selectedPart<T extends Part>(parts: readonly T[], id?: number): T | undefined {
  return partQueries.on(parts)('first where open and id is $id?', { id });
}
```

`input` accepts any Standard Schema with an object output. Its output type supplies the item shape, extras, field operators, and parameters without an explicit generic. Collections must already contain output values: filtering does not validate or transform them with the schema. The earlier `defineQuery<Part>()(options)` form remains supported.

## Reusable builders

Prepare the result operation and conditions once, then execute the returned function with a collection. Calling it with an additional typed string returns an immutable refinement of the previous query.

```ts
const webApp = partQueries.build('first where open and kind is web');
const selectedWebApp = webApp('and id is $id?');

webApp(parts);
selectedWebApp(parts, { id: 1 });
```

The base query remains unchanged. Conditions continue with `and`; an unfiltered prepared query starts its conditions with `where`. The result operation stays fixed, and all accumulated parameters are checked when you execute:

```ts
const firstPart = partQueries.build('first');
const firstWebApp = firstPart('where open and kind is web');
firstWebApp([]);
```

Prepare any existing operation: `all` or `where ...` returns an array, `first` returns an item or undefined, and `any`/`none` return booleans. Existing bound queries and registry accessors also expose `build`; their returned functions already have data selected, for example `createQuery({ collection: parts, grammar: 'natural' }).build('first where kind is web')()`. Put dynamic values in `$parameters`, not interpolated strings. Extra keys and incompatible repeated parameter uses remain errors. Correlated scopes and operator overrides are not implemented yet.

## Query inspection

Enable framework-independent discovery from `typed-natural-query/devtools`, then mount the optional `typed-natural-query-devtools` React inspector. It uses the jfdevelops devtools kit. Core queries do not depend on React.

```ts
import { enableQueryDevtools } from 'typed-natural-query/devtools';

// Run in the browser's development bootstrap, before queries execute.
const inspection = enableQueryDevtools({ maxQueries: 100, maxExecutions: 200 });
```

Capture is opt-in and disabled by default in production. Shared discovery is browser-only; server code can use `createQueryDevtools()` and its synchronous `run` scope for explicitly isolated inspection. History contains bounded textual previews rather than live application objects. Accessors are not evaluated for previews. `captureValues: false` records metadata and timing only. `clear()` releases history; `dispose()` also stops observation and removes subscriptions. Observations begin when capture is enabled; earlier executions cannot be reconstructed.

Isolated stores use the same development default. Use `createQueryDevtools({ enabled: true })` only when intentionally inspecting a production runtime; server stores should remain local to a request and be disposed afterward.

## Using with React

Keep the definition at module scope and memoize filtering with `useMemo` when useful. Replace the collection when its contents change so React can invalidate the memoized result.

```tsx
import { useMemo } from 'react';

function OpenParts({ parts }: { parts: readonly Part[] }) {
  const open = useMemo(() => partQueries.on(parts)('where open'), [parts]);

  return (
    <ul>
      {open.map((part) => (
        <li key={part.id}>{part.kind}</li>
      ))}
    </ul>
  );
}
```

This example uses `Part` and `partQueries` from the preceding section. Core queries require no React adapter.
