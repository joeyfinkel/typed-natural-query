# Query type and completion measurements

Run `pnpm bench:types --samples=3 --output=planning/query-performance.json` from the repository root. Use `--stages=2,5,10,20` to choose chain sizes. The command exits unsuccessfully if semantic diagnostics occur or the current-row `id` completion disappears; latency itself is not a CI threshold.

The recorded baseline uses the source at `5fdfb39`, TypeScript 6.0.3, Node v26.13.1, Windows x64, and an AMD Ryzen 5 3600. CI uses a different Node version and platform; these measurements do not predict its timings or an editor extension's overhead. Raw results, environment, and measurement time are in [query-performance.json](query-performance.json); [the interactive chart](query-performance.html) shows this recorded baseline.

Each scenario creates a fresh language service and checks a complete query, then edits its last call to request a new projection and measures the first completion and a repeated completion. Each value is the median of three samples. Cold semantic time includes creating the service and loading compiler libraries; OS file caches are not cleared. Styles run sequentially, so cross-style differences include cache/order effects. These are absolute baselines, not evidence of an optimization or a statistically controlled comparison.

Chains alternate projections and numeric filters. Their first projection contains `coalesce(note, $fallback) as label`; filters reuse a namespaced numeric parameter. Both forms execute in the fixture so result and option types are instantiated. The completion request appends one additional incomplete selection after the stated number of complete stages. All eight cases checked successfully and returned seven string completion candidates, including the current-row `id` field. No query runtime execution is measured.

| Style  | Complete stages | Cold semantic check (ms) | First completion after edit (ms) | Repeated completion (ms) |
| ------ | --------------- | ------------------------ | -------------------------------- | ------------------------ |
| String | 2               | 473.18                   | 302.54                           | 1.11                     |
| String | 5               | 421.90                   | 287.19                           | 0.88                     |
| String | 10              | 429.69                   | 357.94                           | 1.18                     |
| String | 20              | 439.78                   | 330.52                           | 1.10                     |
| Fluent | 2               | 344.81                   | 164.41                           | 0.37                     |
| Fluent | 5               | 380.21                   | 177.33                           | 0.47                     |
| Fluent | 10              | 375.71                   | 180.09                           | 0.42                     |
| Fluent | 20              | 352.38                   | 196.57                           | 0.42                     |

Within this measured range, increasing stages did not cause diagnostic failures or a sharp rise in latency. First completion after an edit remains a few hundred milliseconds, so editor responsiveness warrants further profiling. Repeated unchanged requests are substantially cheaper and must not be used as a substitute for edit latency. No supported maximum chain length is established: larger row vocabularies, deeper expressions, more union members, registries, schema definitions, and bundled declaration consumers need separate measurements before setting limits.
