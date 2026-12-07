# Curio — AGENT.md

- Do not use the `read` tool on image or binary files (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.ico`, `.svg`).
- Write for a human: fewest words that carry the meaning. No superlatives. Cold truth. No em dashes.
- Commit messages explain themselves. Say what changed and what it now does, in plain words someone who was not here can follow. Name the user-visible outcome, not a mechanism or a metaphor. Write `signing up shows progress while it moves your guest reading, and names what it could not move`, not `the guest move reports progress and what it could not carry`.
- Use mermaid for systems. Examples over prose.
- No over-engineering. Every abstraction is justified by a requirement that exists now.
- Code and spec never disagree: when the build deviates from a spec, say so in chat and update the spec in the same change.
- `bun run typecheck` + `bun run lint` is the check for a logic change. Build when a change touches routes, config, schema or emitted output.

Layout: `packages/core/src` is a directory per domain (`documents/`, `ingest/`,
`sources/`, `lists/`, `plan/`, `agent/`), with `adapters/` for outside services,
`platform/` for config and logging, and `db/` for the schema. `apps/` are the
runtimes. `ARCHITECTURE.md` is the map; `docs/` is the detail.
