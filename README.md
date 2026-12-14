# typed-natural-query

A fun TypeScript experiment: bind data and domain vocabulary through a higher-order function, then query it with type-checked English-like strings such as `where open and kind is web`.

Start with the [project goals](planning/goals.md) and [project plan](planning/plan.md). Bind one source with `createQuery(parts)` or register named sources and use both `query('parts where ...')` and `query.parts('where ...')` on the same function. Both support filtered queries, type-dependent built-ins, inferred parameters, and all four operations. Nested scopes, overrides, and the builder remain planned work. See the [package README](packages/core/README.md) for supported behavior.

Workspace generated with @jfdevelops/cli.

- `packages/core`: typed-natural-query

Packages build on their own until you link them with workspace dependencies.

CI checks the affected packages and their dependents, then packs the npm archive and installs it into a clean consumer to verify its declarations and ESM exports. The verified archive is available as a CI artifact. Run `pnpm build` followed by `npm run check:package` to reproduce the package check locally.

For each publishable change, run `pnpm changeset` and commit its release note with the implementation. After changesets merge into `main`, the version workflow opens or updates a version PR that consumes those notes, updates package versions, and generates the changelog. Merge that PR to publish automatically: the release workflow detects the version change, runs checks, verifies the packed consumer, and publishes that exact archive using npm Trusted Publishing. Stable versions use `latest`; prereleases use `next`. Unchanged or already-published versions are skipped. Matching `v<version>` tag releases remain supported. See the [release notes guide](.changeset/README.md).

The npm package's Trusted Publisher must name `joeyfinkel/typed-natural-query` and the workflow filename `release.yml`. The workflow uses GitHub-hosted runners, Node 24, npm with OIDC support, and `id-token: write`; no npm token is stored in the repository. A fresh branch push does not auto-publish until a subsequent version-changing merge or an explicit matching tag.
