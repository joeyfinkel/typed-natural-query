# typed-natural-query

A fun TypeScript experiment: bind data and domain vocabulary through a higher-order function, then query it with type-checked English-like strings such as `where open and kind is web`.

Start with the [project goals](planning/goals.md) and [project plan](planning/plan.md). Bind one source with `createQuery(parts)` or register named sources and use both `query('parts where ...')` and `query.parts('where ...')` on the same function. Both support filtered queries, type-dependent built-ins, inferred parameters, and all four operations. Nested scopes, overrides, and the builder remain planned work. See the [package README](packages/core/README.md) for supported behavior.

Workspace generated with @jfdevelops/cli.

- `packages/core`: typed-natural-query

Packages build on their own until you link them with workspace dependencies.

CI checks only the packages a change affects and the packages that depend on them.

To release, update `packages/core/package.json` to the intended version, commit the change, and push a matching `v<version>` tag (for example, `v0.1.0`). The release workflow checks, builds, and publishes the package using npm Trusted Publishing. Stable versions use the `latest` dist-tag; prerelease versions use `next`.
