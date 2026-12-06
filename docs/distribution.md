# Distribution

How Curio reaches other agents, and what each name means. Read this when the
`@` and `:` start to blur.

## Two things, not one

Curio reaches other agents two ways, and they are easy to mix up:

1. **A connector.** An MCP server with OAuth, listed in Claude's or ChatGPT's
   directory. One click. Nothing is installed on disk.
2. **A plugin.** A folder with a manifest, skills and an MCP config, installed
   into Claude Code, Codex, claude.ai or ChatGPT. Carries the reading skills.

Cardboard's `claude.ai/directory/cardboard` is a connector. Our
`curio@curio-plugins` command is a plugin. Different surfaces.

## The names, decoded

| Name | Format | Meaning |
| :--- | :--- | :--- |
| `curio@curio-plugins` | `<plugin>@<marketplace>` | The install command. `@` means "from". |
| `plugin:curio:curio` | `plugin:<plugin>:<server>` | Claude Code's label for the MCP server a plugin provides. `:` separates fields. |

Both `curio` names come from files:

- Plugin name `curio` — `plugins/claude/.claude-plugin/plugin.json` → `name`.
- Marketplace name `curio-plugins` — `.claude-plugin/marketplace.json` → `name`.
- Server name `curio` — `plugins/claude/.mcp.json` → `mcpServers.curio`.

So the install coordinate is `curio@curio-plugins`, and the running server shows
as `plugin:curio:curio`. They never appear together.

## The files

| File | What it is |
| :--- | :--- |
| `.claude-plugin/marketplace.json` | The Claude Code catalog. Names the marketplace and lists the plugin at `./plugins/claude`. |
| `plugins/claude/` | The Claude plugin: `.claude-plugin/plugin.json`, `.mcp.json`, `skills/`. |
| `plugins/openai/` | The ChatGPT/Codex plugin: `plugin.json`, `mcp.json`, `skills/`, `assets/`. |
| `.agents/plugins/marketplace.json` | The ChatGPT/Codex catalog. |
| `.pi/mcp.json` | pi's project MCP config. pi reads this, not `.mcp.json`. |

The MCP server every one of them uses:

| Client | Resource | Route |
| :--- | :--- | :--- |
| Claude | `https://mcp.heycurio.app/claude` | `POST /claude` |
| ChatGPT | `https://mcp.heycurio.app/chatgpt` | `POST /chatgpt` |
| Everything else | `https://mcp.heycurio.app/mcp` | `POST /mcp` |

Auth is OAuth. No key is bundled anywhere.

## Install commands

```bash
# Claude Code (free, no review)
claude plugin marketplace add SouravInsights/curio
claude plugin install curio@curio-plugins

# Codex (free, no review)
codex plugin marketplace add SouravInsights/curio

# Local agents: add the server URL to the client, sign in with OAuth.
# The repo has `curio mcp install <client>` too, but it is not published yet.
```

## Where each surface stands

| Surface | State |
| :--- | :--- |
| Claude Code plugin | Works. `curio@curio-plugins`, verified installed and enabled. |
| Claude web connector | Works via **Add custom connector** with `https://mcp.heycurio.app/claude`. |
| Anthropic directory (one-click) | Not submitted. Needs a paid claude.ai plan. |
| ChatGPT personal plugin | Created, status DEVELOPMENT, works only in the owner's account. |
| ChatGPT public directory | Blocked on OpenAI identity verification. |
| ChatGPT manual | **Add custom MCP server** with `https://mcp.heycurio.app/chatgpt`. |
| Archive upload | `https://heycurio.app/curio-plugin.zip`. |
| Codex | Repo marketplace at `.agents/plugins/marketplace.json`. |

## The OpenAI challenge

When the ChatGPT submission connects the MCP server, the portal asks us to serve
a token at `https://mcp.heycurio.app/.well-known/openai-apps-challenge`. The API
already serves it from `OPENAI_APPS_CHALLENGE`; unset, it answers 404. Set the
value in `deploy/cloudrun/env.yaml` for the length of the review, then unset it.

See `docs/connectors.md` for the server and the OAuth flow.
