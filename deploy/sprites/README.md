# Sprites deployment

A Sprite is a persistent, hardware-isolated Linux VM. Curio runs there so it can
keep its state and use a connector — the gateway only accepts calls that
originate inside a Sprite.

```bash
sprite create curio
sprite console -s curio
git clone <repo> /srv/curio && cd /srv/curio
cp .env.example .env         # fill DATABASE_URL + BETTER_AUTH_SECRET
bash deploy/sprites/boot.sh
bash deploy/sprites/check.sh
```

After the first boot, a change is one command, run from anywhere with the
`sprite` CLI:

```bash
bash deploy/sprites/deploy.sh        # checkpoint → git pull → boot → check
```

The checkpoint comes first on purpose: the agent's home is one machine, and
`sprite restore <id>` puts back the whole of it — services, checkout, env —
if a deploy goes bad. `boot.sh` and `check.sh` run on the box; only the
operator can checkpoint it.

## The connectors

Four connectors, one rule: the credential lives at the gateway and never enters
the box. Each one below is added in the Fly organization (Connectors), granted
to the Sprite by name prefix or label (deny-by-default), and named in `.env` as
a gateway base URL.

| Connector | Job | Env |
| :--- | :--- | :--- |
| **OpenRouter** (managed or BYOK) | every model call — chat + embeddings | `SPRITES_GATEWAY_URL` |
| **Resend** (BYOK) | the daily briefing, emailed | `SPRITES_EMAIL_URL` |
| **AgentMail** (BYOK) | the agent's own inbox — newsletters and forwards come in | `SPRITES_AGENTMAIL_URL` + `CURIO_INBOX` |
| **Firecrawl** (BYOK) | web search for the `scout_web` tool | `SPRITES_FIRECRAWL_URL` |

Gateway bases look like:

```
SPRITES_GATEWAY_URL=https://api.sprites.dev/v1/gateway/openrouter/<connection_id>/v1
SPRITES_EMAIL_URL=https://api.sprites.dev/v1/gateway/resend/<connection_id>
SPRITES_AGENTMAIL_URL=https://api.sprites.dev/v1/gateway/agentmail/<connection_id>
SPRITES_FIRECRAWL_URL=https://api.sprites.dev/v1/gateway/firecrawl/<connection_id>
CURIO_INBOX=curio@agentmail.to
```

Every one is env-selected, not code-selected: unset, the same code takes a
direct key (`OPENROUTER_API_KEY`, `RESEND_API_KEY`, `AGENTMAIL_API_KEY`,
`FIRECRAWL_API_KEY`), so nothing here is Fly-shaped.
