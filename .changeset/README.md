# Release notes

Every publishable behavior change needs a changeset. Run `pnpm changeset`, select `typed-natural-query`, choose the version bump, and describe the user-visible change. Documentation-only and CI-only changes do not need a package bump.

After changesets merge into `main`, CI opens or updates a version PR that consumes them, updates package versions, and generates the changelog. Merging that PR publishes the verified package archive automatically. Multiple changesets in one release are combined; minor changes take precedence over patches.

The initial implementation PRs merged before release metadata was added. Their changesets were applied sequentially in the release-history correction: #3 establishes 0.1.0, #5 advances to 0.2.0, #6 advances to 0.3.0, and #7 advances to 0.3.1. The generated changelog links each entry to its implementation PR. These are reconstructed version records, not claims that the earlier versions were published. Those changesets have been consumed and must not be added again as pending notes.
