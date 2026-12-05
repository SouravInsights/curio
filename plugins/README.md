# Curio plugins

Two distribution packages for Curio's MCP server. Both bundle the reading skills
so an agent has the playbooks before it calls a tool.

| Folder | Surface | Manifest |
| :--- | :--- | :--- |
| `claude/` | Claude Code, claude.ai, Cowork | `.claude-plugin/plugin.json` |
| `openai/` | ChatGPT, Codex | `plugin.json` (Agent Plugins) |

Both connect to the same server, each on its own resource:

- Claude: `https://mcp.heycurio.app/claude`
- ChatGPT: `https://mcp.heycurio.app/chatgpt`

Auth is OAuth. The OpenAI manifest declares Dynamic Client Registration; Claude
discovers it the same way. No key is bundled.

## The skills

`skills/` is a copy of the repo's [`../skills`](../skills): the reading playbooks
(`triage`, `quiz`, `recall`, `brief`, `connect`, `book-review`, `build-persona`,
`reader-recap`, `surprise-me`) plus `curio-mcp` and `curio-cli`. The MCP server
also exposes them as prompts, so they work either way.

## Claude

Load it for a session without installing:

```bash
claude --plugin-dir ./plugins/claude
```

Validate before you push:

```bash
claude plugin validate ./plugins/claude --strict
```

Distribute through the marketplace at `../.claude-plugin/marketplace.json`. Users add the repo
once, then install by name:

```bash
claude plugin marketplace add SouravInsights/curio
claude plugin install curio@curio-plugins
```

Or submit to Anthropic's directory at `claude.ai/directory/manage`, which needs a paid
claude.ai plan. A directory listing reaches claude.ai, Cowork and Claude Code at once.

## ChatGPT and Codex

The package is `openai/`. It declares the MCP server in `mcp.json` with
`extensions.com.openai.auth` set to OAuth with DCR, and the directory copy in
`plugin.json` under `extensions.com.openai.interface`. It also carries the review
material (test cases, release notes) so the portal imports it with the ZIP.

There is deliberately no `.app.json`. A ZIP with an app reference cannot be
submitted for public review; the MCP server is declared in `mcp.json` and
connected in the dashboard. A `.app.json` is only for a personal or workspace
plugin made from the **Add custom MCP server** form.

The build artefact is `apps/web/public/curio-plugin.zip`, served at
`https://heycurio.app/curio-plugin.zip`. Rebuild it after changing the package.

Add it to a local marketplace for testing:

```bash
codex plugin marketplace add ./
```

Submit the public plugin through OpenAI's plugin portal. It needs a remote HTTPS
MCP endpoint, which is what `mcp.json` points at.
