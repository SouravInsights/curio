# Changesets

Every change to a published package needs one. Run:

```bash
bun run changeset
```

Pick the package (`@curioapp/cli`), pick the bump, and write one line about what
changed. Commit the file with the change.

On `main`, the Release workflow opens or updates a **Version Packages** pull
request that applies every pending change: it bumps versions and writes the
changelog. Merging that PR publishes to npm with provenance. Nothing is
published until that PR is merged.

The private packages (`@curio/core`, `@curio/api`, `@curio/web`, `@curio/ui`,
`@curio/api-client`) are ignored, so only the CLI is versioned and published.
