# typed-natural-query

A fun TypeScript experiment: register data and domain vocabulary through a higher-order function, then query it with type-checked English-like strings such as `parts where open and kind is web`.

Start with the [project goals](planning/goals.md) and [project plan](planning/plan.md). The current implementation supports registered sources, filtered queries, type-dependent built-in operators, inferred parameters, and all four result operations. Nested scopes, operator overrides, and the builder remain planned work. See the [package README](packages/core/README.md) for supported behavior.

Workspace generated with @jfdevelops/cli.

- `packages/core`: typed-natural-query

Packages build on their own until you link them with workspace dependencies.

CI checks only the packages a change affects and the packages that depend on them.

To release, update `packages/core/package.json` to the intended version, commit the change, and push a matching `v<version>` tag (for example, `v0.1.0`). The release workflow checks, builds, and publishes the package using npm Trusted Publishing. Stable versions use the `latest` dist-tag; prerelease versions use `next`.
