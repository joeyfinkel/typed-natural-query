---
'typed-natural-query': minor
---

Add `toPostgres(query, source)(options)` in the separate `typed-natural-query/postgres` entry point. It translates prepared filters, projections, final sorting, and terminals to one parameterized `SELECT` with an inferred result, without reading the collection. Applications that do not import the entry point do not bundle the compiler.
