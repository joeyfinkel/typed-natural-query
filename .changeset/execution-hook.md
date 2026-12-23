---
'typed-natural-query': minor
---

Add an optional `onExecution` listener to `createQuery` and `defineQuery` pipelines. It receives each execution's expression, source, start time, duration, and outcome, and leaves out parameter values and results. Listener failures never affect the query.

Devtools now records the earlier stages of a refined pipeline when it is called through `.on(collection)`.
