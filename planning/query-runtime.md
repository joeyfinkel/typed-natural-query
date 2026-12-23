# Query runtime and bundle measurements

These complement the [type and completion measurements](query-performance.md), which run no queries.

## Runtime

Run `pnpm build` followed by `pnpm bench:runtime`. Options:

- `--samples=40` and `--rows=10000` set the sample count and collection size.
- `--baseline=<path>` times another built `index.mjs` in the same process, alternating samples with the current build.
- `--entry=<path>` replaces the current build, and `--output=<path>` writes the JSON report.

The run fails if a scenario returns the wrong result. Latency is not a CI threshold.

The recorded run compares `main` at `e23b2b8`, which interpreted filters for every row, with filters compiled once per prepared query. It used Node v26.13.1, win32 x64, and an AMD Ryzen 5 3600 6-Core Processor, with 10,000 rows unless the scenario says otherwise. Values are median microseconds per execution over 40 samples. Raw results are in [query-runtime.json](query-runtime.json).

| Scenario                                   | Baseline (µs) | Compiled (µs) | Speedup |
| ------------------------------------------ | ------------- | ------------- | ------- |
| membership, 10 values                      | 5313.4        | 394.26        | 13.48x  |
| membership, 500 values                     | 219256.4      | 485.84        | 451.29x |
| conjunction                                | 1663          | 529.37        | 3.14x   |
| disjunction                                | 2423.95       | 860.57        | 2.82x   |
| named predicate                            | 521.23        | 204.39        | 2.55x   |
| projection                                 | 4058.1        | 4243.8        | 0.96x   |
| sort then first                            | 8076.5        | 8574.7        | 0.94x   |
| five stages over 3 rows                    | 3.48          | 3.26          | 1.07x   |
| parse and run a new expression over 3 rows | 8.11          | 9.64          | 0.84x   |

Membership previously scanned the whole list for every row, so its gain grows with the list. Projection and sorting were not changed; differences there show the noise in this measurement. An expression seen for the first time also pays to prepare its filters, a microsecond or two, before the result is cached.

## Bundle size

Run `pnpm build` followed by `pnpm bench:size`. It bundles and minifies what an application imports, including dependencies.

| Imports                           | Minified (bytes) | Gzipped (bytes) |
| --------------------------------- | ---------------- | --------------- |
| createQuery and defineQuery       | 128370           | 36420           |
| with typed-natural-query-postgres | 133551           | 38192           |

Zod, used only to define error contexts, accounts for most of the core bundle. Replacing it is a separate change.
