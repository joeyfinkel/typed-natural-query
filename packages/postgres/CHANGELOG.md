# typed-natural-query-postgres

## 0.1.0

### Minor Changes

- b3570bc: Add `toPostgres(query, source)(options)`, which translates prepared filters, projections, final sorting, and terminals to one parameterized `SELECT` with an inferred result, without reading the collection.
