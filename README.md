# typed-natural-query

A TypeScript query experiment: filter and project collections with checked strings such as `where open select id, kind` or immutable fluent stages, with inferred parameters and narrowed result shapes.

[![Watch the typed-natural-query introduction](packages/site/public/media/introduction-poster.jpg)](https://typednaturalquery.dev/#watch)

[▶ Watch the introduction](https://typednaturalquery.dev/#watch) (1:47)

Start with the [project goals](planning/goals.md) and [project plan](planning/plan.md). Bind one source with `createQuery({ collection: parts })` or register named sources and use both `query('parts where ...')` and `query.parts('where ...')` on the same function. Define reusable schema-inferred vocabularies with `defineQuery({ input: schema, extras })`, compose immutable builder filters, and inspect executions through the optional React devtools package. Nested scopes and overrides remain planned work. See the [package README](packages/core/README.md) for supported behavior.

Workspace generated with @jfdevelops/cli.

- `packages/core`: typed-natural-query
- `packages/devtools`: typed-natural-query-devtools, the React inspector
- `packages/postgres`: typed-natural-query-postgres, the Postgres compiler

Packages build on their own until you link them with workspace dependencies.

CI checks the affected packages and their dependents, then packs the npm archive and installs it into a clean consumer to verify its declarations and ESM exports. The verified archive is available as a CI artifact. Run `pnpm build` followed by `npm run check:package` to reproduce the package check locally.

For each publishable change, run `pnpm changeset` and commit its release note with the implementation. After changesets merge into `main`, the release workflow runs CI and opens or updates a `ci(changesets): version packages` PR that consumes the notes, updates versions, and generates the changelog. Merge that PR to publish automatically. Changesets handles npm publication, package-version tags such as `typed-natural-query@0.3.1`, and GitHub releases whose notes come from the package changelog. Already-published versions are skipped, and failed publication is retried up to three times. Manual workflow dispatch can retry the same flow; publishing is not triggered by pushing a tag. See the [release notes guide](.changeset/README.md).

The workflow uses GitHub-hosted runners, Node 24, and the repository's existing `NPM_TOKEN` for npm authentication. OIDC publishing is also enabled when the npm Trusted Publisher names `joeyfinkel/typed-natural-query` and `release.yml`. GitHub's workflow token creates the version PR and releases. Version PRs created with that token may need a manual CI run because GitHub does not trigger other workflows from its automatic pushes.
