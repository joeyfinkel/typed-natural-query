# Release notes

Every publishable behavior change needs a changeset. Run `pnpm changeset`, select `typed-natural-query`, choose the version bump, and describe the user-visible change. Documentation-only and CI-only changes do not need a package bump.

After changesets merge into `main`, CI opens or updates a version PR that consumes them, updates package versions, and generates the changelog. Merging that PR publishes the verified package archive automatically. Multiple changesets in one release are combined; minor changes take precedence over patches.
