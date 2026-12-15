# Release notes

Every publishable behavior change needs a changeset. Run `pnpm changeset`, select `typed-natural-query`, choose the version bump, and describe the user-visible change. Documentation-only and CI-only changes do not need a package bump.

After changesets merge into `main` and CI passes, the release workflow consumes them, updates package versions and changelogs, builds the packages, and verifies the versioned npm archive. It commits the release metadata directly to `main` and dispatches another release run at that commit; no separate version PR needs merging. The subsequent run checks, builds, and publishes the committed versions so npm provenance and release tags identify the same source snapshot. Multiple changesets in one release are combined; minor changes take precedence over patches.

The release bot needs permission to push version commits to `main` and dispatch workflows; repository rules must allow those writes. The workflow uses a normal push and stops before publishing if the branch has moved or the push is rejected. Re-run the release workflow on `main` after resolving a push, dispatch, or publication failure. Publishing retries skip package versions already present on npm, so a partial publish can resume without another version bump.

Changesets owns publishing, tags, and GitHub release notes. Tags and release titles use `typed-natural-query@<version>`, and release bodies use the corresponding package changelog entry. CI verifies a packed consumer before the publishing job; Changesets then packs and publishes through its standard CLI.

The initial implementation PRs merged before release metadata was added. Their changesets were applied sequentially in the release-history correction: #3 establishes 0.1.0, #5 advances to 0.2.0, #6 advances to 0.3.0, and #7 advances to 0.3.1. The generated changelog links each entry to its implementation PR. These are reconstructed version records, not claims that the earlier versions were published. Those changesets have been consumed and must not be added again as pending notes.
