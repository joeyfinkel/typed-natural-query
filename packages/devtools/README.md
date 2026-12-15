# typed-natural-query-devtools

A React query inspector built with `@jfdevelops/devtools-kit` and `@jfdevelops/devtools-kit-react`. It automatically discovers queries created or executed in the same browser runtime after capture is enabled, including calls outside React components.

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

React and React DOM 18 or newer are peer dependencies. The core `typed-natural-query` package remains framework-independent.

```tsx
import { QueryDevtools } from 'typed-natural-query-devtools';

function App() {
  return (
    <QueryDevtools>
      <YourApplication />
    </QueryDevtools>
  );
}
```

`YourApplication` represents your existing application component. The inspector can also be mounted as a sibling with `<QueryDevtools />`; its scope is the browser runtime, rather than only its React descendants. No list of queries is required.

Importing this inspector enables the shared browser store in development, before the React tree mounts. To customize capture or observe earlier executions, configure discovery in your browser bootstrap and then dynamically import the inspector:

```ts
import { enableQueryDevtools } from 'typed-natural-query/devtools';

const store = enableQueryDevtools({
  maxQueries: 100,
  maxExecutions: 200,
  captureValues: true,
});
const { QueryDevtools } = await import('typed-natural-query-devtools');
```

Mount the returned component with your application. Static inspector imports execute before the bootstrap body and can initialize the store with defaults; use dynamic imports throughout this bootstrap path so custom settings take effect first.

The first call configures the shared store. Later calls reuse it, including across compatible package copies and hot reload. In production, import the inspector conditionally or guard its usage with your bundler's development flag. Automatic capture is disabled in production; importing this package alone is not a guarantee that its UI code disappears from a production bundle.

The Queries tab groups bindings under their reusable definition or registry. Expand an execution to inspect its expression, binding identity, timing, parameters, result, or error. Events and Diagnostics use the kit's built-in tabs. Values are bounded textual previews; accessors are represented without evaluating them, and circular or inaccessible values are summarized. Capture does not retain collection objects, parameters, result objects, or errors by reference.

Use `captureValues: false` for metadata and duration without value previews. Root query identities and execution history are bounded separately. Clear history from the panel or call `store.clear()`. `store.dispose()` clears retained data, removes subscriptions, and stops shared observation. Unmounting a panel only removes its own host and subscriptions; its borrowed store stays active.

## Isolated inspection

Use an isolated store for tests, separate application runtimes, or explicit server inspection. Default shared discovery is never installed on the server.

```ts
import { createQuery } from 'typed-natural-query';
import { createQueryDevtools } from 'typed-natural-query/devtools';

const store = createQueryDevtools();
const query = store.run(() => createQuery({ collection: [{ id: 1 }] }));
query('first');
const snapshot = store.getSnapshot();
store.dispose();
```

`run` scopes synchronous query creation and execution. Queries created there stay associated with that store; asynchronous continuations are outside the scope. Server rendering receives an empty snapshot. Pass the isolated store to `<QueryDevtools store={store} />` to inspect it in React.

Isolated stores also default to development-only capture. For deliberate production inspection, explicitly opt in with `createQueryDevtools({ enabled: true })`, keep the store local to the request or application runtime, and dispose it afterward.

The component also accepts `defaultOpen`, controlled `open`/`onOpenChange`, a portal `container`, and a CSP `nonce`. `enabled` controls the panel; observation is configured separately on the store. The public `store.client` is a devtools-kit external-store client for custom inspector compositions.
