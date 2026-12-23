---
'typed-natural-query': minor
---

Add the `typed-natural-query/plan` entry point, which lets other packages read a prepared pipeline's stages, validate its parameters, and extend the `QueryError` family. `typed-natural-query-postgres` uses it.
