---

title: Inspect query executions
description: Discover browser queries and inspect their expressions, timing, and bounded value previews.
order: 65
---

Mount the optional React inspector to see queries without passing it a list of definitions or instances. Discovery covers the browser runtime, including calls outside React components.

## Install and mount the inspector

The inspector requires React and React DOM 18 or newer. Core queries remain framework-independent.

```npm
npm i -D typed-natural-query-devtools
```

```pnpm
pnpm add -D typed-natural-query-devtools
```

```yarn
yarn add -D typed-natural-query-devtools
```

```bun
bun add -D typed-natural-query-devtools
```

```tsx twoslash
// @jsx: react-jsx
import { QueryDevtools } from 'typed-natural-query-devtools';

function App() {
  return (
    <QueryDevtools>
      <main>Your application</main>
    </QueryDevtools>
  );
}
```

It can also be mounted as a sibling with `<QueryDevtools />`. Wrapping children does not limit discovery to those descendants. The Queries tab groups executions under their reusable definition or registry; expand an execution for binding identity, duration, parameters, result, or error. Events and Diagnostics provide timeline and error views.

## Capture before mounting

Importing the inspector opts the browser into capture in development. The first call to `enableQueryDevtools` configures the shared store; later calls reuse those settings. To customize capture or observe queries before mounting, configure it in your browser bootstrap, then dynamically import the inspector:

```ts twoslash
import { enableQueryDevtools } from 'typed-natural-query/devtools';

const inspection = enableQueryDevtools({
  maxQueries: 100,
  maxExecutions: 200,
  captureValues: true,
});
const { QueryDevtools } = await import('typed-natural-query-devtools');
```

Mount the returned `QueryDevtools` component with your application. A static inspector import runs before the bootstrap body and can create the store with default settings, even when the import appears below your configuration call. Keep inspector imports dynamic throughout this bootstrap path when supplying custom settings.

The first call configures the shared store; later calls reuse it across compatible package copies and hot reload. Only observations made after enablement are available. Opening or remounting the inspector reads the retained history rather than re-running queries or collection getters.

Values are bounded textual previews, not retained references to application objects. Preview capture does not evaluate accessors or custom formatting methods. Disable value previews with `captureValues: false` to record expressions, status, and timing only. Root query identities and execution history have separate retention limits; older records are evicted when those limits are reached.

## Isolate observation and clean up

For tests or separate runtimes, create an isolated store and run synchronous query creation or execution inside its `run` scope:

```ts twoslash
import { createQuery } from 'typed-natural-query';
import { createQueryDevtools } from 'typed-natural-query/devtools';

const inspection = createQueryDevtools();
const query = inspection.run(() => createQuery({ collection: [{ id: 1 }] }));
query('first');
const snapshot = inspection.getSnapshot();
//    ^?
inspection.dispose();
```

Queries created in that scope stay associated with it. Asynchronous continuations run outside the scope. Pass the store to `<QueryDevtools store={inspection} />` to view it. Automatic shared capture is never installed on the server, and the client returns an empty server snapshot. Explicit server inspection should use a separate isolated store for each request.

Isolated stores also default to development-only capture. For deliberate production inspection, opt in with `createQueryDevtools({ enabled: true })` and dispose the request-local store afterward.

Clear retained history with the panel control or `inspection.clear()`. Call `dispose()` to stop capture and remove subscriptions. Unmounting a panel removes only its own host and subscriptions; a borrowed store stays active. Component options include `defaultOpen`, controlled `open`/`onOpenChange`, a portal `container`, and a CSP `nonce`. `enabled` controls the panel; capture is configured on the store.

Production capture is disabled by default. Guard the inspector import or usage with your bundler's development flag to exclude its UI where appropriate. A runtime no-op alone does not guarantee that every inspector dependency is removed from the production bundle. To record durations and failures in production, [use an execution listener](./monitoring.md) instead.
