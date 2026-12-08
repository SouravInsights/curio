# Curio — AGENT.md

- Write for a human: fewest words that carry the meaning. No superlatives. Cold truth. No em dashes.
- Write for a reader who was not in this conversation. State decisions; do not argue a point made in chat, explain your own reasoning, or justify a choice. Leaked context reads as noise.
- Commit messages explain themselves. Say what changed and what it now does, in plain words someone who was not here can follow. Name the user-visible outcome, not a mechanism or a metaphor. Write `signing up shows progress while it moves your guest reading, and names what it could not move`, not `the guest move reports progress and what it could not carry`.
- Use mermaid for systems. Examples over prose.
- No over-engineering. Every abstraction is justified by a requirement that exists now.
- Build on tools; do not rebuild them. Before writing a parser, converter, chunker, OCR, or format reader, find the best library or service for that job and use it. Name the choice in the change.
- Never hand-roll what a library does better. Pick the best tool, not the first one that works. A bespoke subsystem is a bug surface and a thing to maintain. Keep the architecture small: if a dependency replaces a subsystem, take the dependency.
- New file formats (EPUB, PDF, DOCX, and the rest) go through one conversion library, not per-format code. See `docs/books.md`.
- Every model call imports from `packages/core/src/platform/observability.ts`, never `"ai"`. Neatlogs wraps the AI SDK there. Label a new capability with `createAITelemetry({ functionId })` and add it to `docs/ai-tracing.md`.
- Keep Curio usable with no paid keys. Importing, reading and searching must work with no model. AI runs only when the reader asks for it, per chapter, and every provider is swappable so a reader can bring their own key.
- Code and spec never disagree: when the build deviates from a spec, say so in chat and update the spec in the same change.
- `bun run typecheck` + `bun run lint` is the check for a logic change. Build when a change touches routes, config, schema or emitted output.

Layout: `packages/core/src` is a directory per domain (`documents/`, `ingest/`,
`sources/`, `lists/`, `plan/`, `agent/`), with `adapters/` for outside services,
`platform/` for config and logging, and `db/` for the schema. `apps/` are the
runtimes. `ARCHITECTURE.md` is the map; `docs/` is the detail.
