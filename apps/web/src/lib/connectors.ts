/**
 * Where a reader connects Curio to another agent, in one place so the landing
 * page and the docs cannot drift.
 *
 * Web connectors (Claude, ChatGPT) install in one click from the client's
 * directory. The listing URLs are blank until review clears; until then the
 * button falls back to the setup guide, which has the manual steps. Local
 * agents use `curio mcp install <client>` instead. See `docs/connectors.md`.
 */
export const MCP_URL = "https://mcp.heycurio.app/mcp";
export const SETUP_GUIDE = "/docs";

/**
 * The connector URL each directory entry points at, the Cardboard pattern: one
 * resource per client, so the token is audience-bound to that client. These are
 * what gets submitted to Claude and ChatGPT.
 */
export const CLAUDE_CONNECTOR_URL = "https://mcp.heycurio.app/claude";
export const CHATGPT_CONNECTOR_URL = "https://mcp.heycurio.app/chatgpt";

// A public directory listing, once review clears. Until then the ChatGPT button
// falls back to the setup guide, because the personal plugin URL only opens for
// the account that created it.
const CLAUDE_DIRECTORY = "";
const CHATGPT_PLUGIN = "";

export const CLAUDE_CONNECT = CLAUDE_DIRECTORY || "/docs/connectors/claude";
export const CHATGPT_CONNECT = CHATGPT_PLUGIN || "/docs/connectors/chatgpt";
