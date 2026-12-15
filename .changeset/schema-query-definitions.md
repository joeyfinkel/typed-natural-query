---
'typed-natural-query': minor
---

Add `defineQuery({ input: schema, extras? })` with item and predicate types inferred from any Standard Schema's object output. Keep the existing generic curried form available for compatibility. Schemas provide type inference without parsing or transforming rows during query execution.
