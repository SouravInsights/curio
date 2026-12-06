# @curioapp/cli

Curio from the terminal: search, ask and save in your reading library, and
connect local agents over MCP.

```bash
npx @curioapp/cli login
npx @curioapp/cli search "minimalism"
npx @curioapp/cli ask "what did I highlight about pricing?"
```

Or install it once, and the command is just `curio`:

```bash
npm install -g @curioapp/cli
curio search "minimalism"
```

## Commands

| Command | What it does |
| :--- | :--- |
| `curio login` | Save an API key from **Settings → Agents**. |
| `curio whoami` | The signed-in reader. |
| `curio search <query>` | Search everything you have read, with line spans. |
| `curio ask <question>` | Ask the agent; the answer cites the lines it used. |
| `curio read <id>` | Print a saved piece as rendered markdown. |
| `curio save <url>` | Save a link; Curio fetches, reads and embeds it. |
| `curio library` | Recent reading. |
| `curio mcp install <client>` | Write the MCP config for a local agent. |
| `curio mcp list` | The clients the installer knows. |

## Configuration

- `CURIO_TOKEN` — an API key, so CI needs no `login`.
- `CURIO_API_URL` — point at another API origin. Defaults to
  `https://api.heycurio.app`.

The token is stored at `~/.config/curio/config.json`, mode `0600`.

## MCP

The same server the web connectors use is at `https://mcp.heycurio.app/mcp`.
`curio mcp install cursor` (or `claude`, `cline`, `vscode`, `pi`, `claude-code`,
`codex`) writes the config for a local client, and `--print` shows it without
writing. Auth is OAuth, so there is no key to paste; pass `--token` to use one.

## License

MIT
