# Using queries inside applications

Status: changes 1–4 shipped in 0.4.0, and schema-inferred definitions, core observation stores, and the React inspector followed. The default grammar is now the ordered pipeline language from [query-pipelines.md](./query-pipelines.md) (PR #19), so the examples below use it: `=` comparisons, single-quoted text, and namespaced options such as `{ where: { id } }`. The deprecated `grammar: 'natural'` setting keeps the earlier `is` syntax and flat options during migration. Texivora Studio's adoption remains pending.

## Purpose

`typed-natural-query` should be usable in ordinary application code: helpers that receive their data as arguments, generic functions that work on any type with a known shape, optional filters, and UI code that runs on every render. Everything here stays generic. No change is tied to one application.

Texivora Studio's `parts.ts` is the first adopter and the test case. Its helpers find and match a project's parts, for example its open web app, the selected app and whether it has a backend. Checked against 0.3.1, the library already handles the non-generic helpers well, and its typed suggestions catch typos. Four gaps stop a full switch. They are described below with the general case first and Studio as the example.

## Limits that motivated this plan

Checked against 0.3.1 in a scratch project and in the source. Changes 1–4 resolve all four:

- **A query is bound to one collection.** `createQuery` captures an array or a getter. Code that receives its data as an argument has to call `createQuery` again on every call, which rebuilds the registry and parses the string again.
- **Generic item types don't typecheck.** Inside `function f<T extends Shape>(items: T[])`, even `'where open'` fails with TS2345, because the checks on `T`'s fields stay unresolved until `T` is known.
- **Conditions can't be optional.** `$id` must have a value. "Match this id if one is given" needs two queries and a branch.
- **Nothing is cached.** Each call tokenizes and parses the expression again (`bind.ts`, `create-query.ts`). That's fine in a script, but costly in UI code that runs on every render.

Already suitable for applications: plain ESM with no Node-only imports, so it runs in browsers and Workers; dependencies are only `zod` and `@jfdevelops/create-error`; and `QueryError` keeps the original causes.

## Changes

### 1. Define a query once, run it on any collection

Separate the vocabulary (the item shape and its extras) from the data. A definition is created once, at module level, and receives a collection when it runs:

```ts
const parts = defineQuery<ProjectPart>()({
  extras: {
    open: (part) => !part.archived,
  },
});

parts.on(list)("first where open and kind = 'web'");
```

The preferred API now uses `defineQuery({ input: schema, extras }).on(collection)` and infers the shape from a Standard Schema's output type. The earlier `defineQuery<Shape>()(options)` form remains supported. The schema provides inference without revalidating or transforming rows during filtering. Existing `createQuery` forms stay. Registries could later accept definitions as sources.

Acceptance:

- A definition is created once and run against any number of collections.
- Extras infer their item type from the definition's shape without annotations.
- All the type checks, suggestions and result inference that bound queries have today apply unchanged.

### 2. Check against a known shape, return the caller's type

A definition's shape is concrete, so checking against it always works. Running it on a collection of a subtype returns that subtype:

```ts
function selectedApp<TPart extends ProjectPart>(list: TPart[], partId: string) {
  // Checked against ProjectPart; returns TPart | undefined.
  return parts.on(list)('first where open and app and id = $id', { where: { id: partId } });
}
```

The checking type and the result type are separate type parameters, so an unresolved `TPart` never reaches the query checks.

Acceptance:

- Queries inside functions generic over `T extends Shape` typecheck.
- Results are `T[]`, `T | undefined` or `boolean`, as for concrete types.
- Collections that don't match the shape are rejected at `on`.

### 3. Optional parameters

A trailing `?` makes a parameter optional: `id = $id?`. When the value is `undefined`, the condition matches every item. The parameter's type becomes `Value | undefined`, and the key may be left out.

```ts
parts.on(list)('first where open and id = $id?', { where: { id: partId } }); // partId: string | undefined
```

Acceptance:

- Optional and required parameters can be mixed in one query.
- `null` keeps its current meaning. Only `undefined` skips the condition.
- A single-quoted `'$id?'` stays literal text, as `'$id'` does.
- Suggestions offer `$` and `$name?` where an operand is expected.

### 4. Cache parsed queries

Cache parsed expressions per definition, keyed by the expression string. Repeated calls skip tokenizing and parsing while still validating current parameters and reading the current collection. Each cache retains at most 256 expressions and evicts the least recently used entry when full, bounding retention even for dynamic expressions supplied by JavaScript callers. Standalone bindings and registries use the same cache policy.

Acceptance:

- Running the same expression twice parses it once, with a test that counts parses.
- Errors stay the same, including the expression shown in syntax errors.

### Implemented follow-up: membership against a list

`where kind in $kinds` is implemented in the default pipeline grammar, with values under `{ where: { kinds } }`. Lists accept compatible scalar elements, including readonly arrays. Supplied elements narrow the output; empty lists match nothing, and optional `$kinds?` filters skip only when omitted or undefined. This can replace an app predicate that checks a fixed collection of kinds. It is separate from membership within an array-valued row field.

### Sorting: value order implemented, custom ranking stays in the app

Pipelines now sort with `order by kind, id desc` and `.orderBy(...)`: stable, by text code unit, number, or boolean, with explicit nullish placement. Studio's `sortParts` ranks kinds in a fixed product order rather than by value, so it stays app logic unless a rank field is added to each part; `order by rank` would then replace it.

### Internal architecture: classes behind factories

Use classes internally to own query state and behavior while keeping the public factory and callable query APIs. Applications call `createQuery` or `defineQuery`; they never construct a query class.

`QueryDefinition` owns a reusable vocabulary and its collection-independent parse cache. `QueryBinding` owns a collection binding and evaluates source-free expressions. `QueryContext` owns registered sources and caches expressions with explicit subjects. A definition shares parsed expressions across bindings without retaining their collections in its cache. Class constructors are internal implementation details and are not exported from the package entry point; `QueryDefinition` is available there only as a type.

Keep binding identity, definition identity, and individual executions separate when adding observability. The current classes provide ownership boundaries; automatic discovery still requires the instrumentation and shared store described below.

### Follow-up: devtools with automatic query discovery

The initial implementation uses the jfdevelops devtools kit's external-store adapter and React primitives. Importing the inspector opts into development capture in the browser; `enableQueryDevtools` can enable earlier bootstrap capture. Observations before capture is enabled cannot be reconstructed. Root identities and execution previews are bounded, values are captured as text rather than retained references, and synchronous isolated scopes support tests and explicit server inspection. Correlated descendant scoping remains separate work.

Build this after changes 1–4 and the initial application adoption. Developers should be able to mount a React devtools wrapper around their app and inspect queries without passing query definitions or instances to it. Discovery initially covers the client runtime, including calls outside React components; scoping discovery to descendants of a wrapper is separate work.

Add framework-independent instrumentation at query creation and execution, shared by `createQuery` and `defineQuery(...).on(collection)`. An optional devtools store collects query identities, expressions, parameters, results, errors, and execution duration. Keep definition identity separate from collection bindings and individual executions so repeated `on(collection)` calls during renders do not produce an unmanageable list of unrelated queries. Optional names can make entries easier to identify.

Implement the store as an internal class that owns registration, snapshots, subscriptions, and bounded execution history. A class alone does not enable discovery: the core query paths must report to the same store that the devtools subscribes to. Keep the existing callable query API; using a class internally does not require applications to construct query objects. Decide how the default store is shared across package copies and hot reload, and allow isolated stores for tests or separate app runtimes. Do not retain request data in a process-wide store during SSR.

Ship the React inspector separately from core, with React as an optional peer dependency. It subscribes to the store and displays observed queries. Queries created or executed before the inspector mounts should remain inspectable within retention limits. Unloaded code and definitions that have never been created cannot be discovered. Instrumentation must preserve query results and thrown errors, avoid evaluating collection getters merely for inspection, and avoid retaining collection data indefinitely. Keep data capture and execution history opt-in for development, with minimal overhead while disabled.

Acceptance:

- Mounting the devtools requires no list of queries, and calls through both public query creation APIs appear automatically.
- The inspector shows expressions, parameters, results, errors, and duration, with stable identities for definitions and distinct executions.
- Queries outside React components and observations made before inspector mount are visible within configured retention limits.
- Repeated renders, unmount/remount, and hot reload do not accumulate duplicate subscriptions or unbounded history.
- Disabled instrumentation preserves behavior with minimal overhead; observer failures cannot change query results or errors.
- SSR requests and explicitly isolated stores do not expose data to each other.
- Tests cover discovery, lifecycle cleanup, retention, isolation, and successful and failing executions.

## Frameworks

The core stays framework-agnostic. A React query adapter isn't needed for changes 1–4: a query is a pure function call, and `useMemo(() => query.on(list)('where open'), [list])` covers re-renders. A React devtools inspector is planned as the follow-up above. Data libraries such as TanStack Query (`select`) or Zustand selectors take a plain function, so a query plugs straight in.

An adapter is worth shipping only if it does something the core can't:

- **Live sources:** re-running when an external store changes, through `useSyncExternalStore`.
- **Stable results:** returning the previous array when the matches haven't changed. This could also be an opt-in in the core.
- **A query input component:** autocomplete from the vocabulary. That's a separate product, not an adapter.

If one ships, make it a subpath (`typed-natural-query/react`) or a separate package, with React as an optional peer dependency. Until then, add a short "Using with React" section to the README showing the `useMemo` pattern.

## Reusable builder call sites

The first builder increment uses higher-order functions and the existing typed string grammar. `build` prepares a fixed result operation and returns a callable query. Passing another string refines the previous conditions without modifying the base; passing a collection executes it. Existing bound queries retain their selected collection and accept only parameters when executing a prepared query.

```ts
const webApp = partQueries.build("first where open and kind = 'web'");
const selectedWebApp = webApp('and id = $id?');
webApp(parts);
selectedWebApp(parts, { where: { id: partId } });
```

Use `and` to extend the last branch of the immediately preceding `where` stage, `or` to add a branch, and another `where` to add a separate filter stage. `and` binds more tightly than `or` unless parentheses group the conditions. Parameters from the complete accumulated pipeline are supplied only when executing. A prefix result operation such as `first` cannot change during refinement; a trailing terminal such as `select id first` closes the pipeline instead. The fluent methods (`where`, `select`, `orderBy`, `groupBy(...).select(...)`, `first`, `run`) share the same state and types. Correlated scopes, field references, and operator overrides remain later increments.

## Adopting in Texivora Studio

After a release with changes 1–4 and the pipeline grammar:

1. Add the package to `apps/studio`. `zod` 4.6.7 and `@jfdevelops/create-error` are already in its lockfile.
2. In `apps/studio/src/routes/_studio/projects/-utils/parts.ts`, replace `createPartPredicate`, `isOpen`, `isApp`, `isKind` and `withId` with one module-level definition over `ProjectPart`, with `open` and `app` extras.
3. Rewrite `webApp`, `selectedWebApp`, `selectedApp`, `isOpenApp`, `openParts` and the backend check in `addableKinds` as pipeline queries; `kind in $kinds` can replace multi-kind checks. `sortParts`, `projectIcon`, `projectSummary`, `projectTools` and `showsParts` stay as they are.
4. Run Studio's typecheck, unit tests, and the browser tests for parts and navigation.

## Order of work

1. Definitions and `on` (change 1), with the shape and result types separate from the start (change 2).
2. The parse cache (change 4), since definitions give it a natural home.
3. Optional parameters (change 3).
4. A release, then Studio's adoption.
5. Core observability and the shared devtools store, then the React inspector with automatic discovery.
6. Membership against a list (done, in the pipeline grammar).

Each step comes with type tests (valid queries, rejected queries, inferred results and suggestions) and runtime tests, as the existing suites do.
