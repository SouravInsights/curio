import { CHATGPT_CONNECT, CLAUDE_CONNECT } from "@/data/connectors";

/**
 * The one-click connect buttons for the docs.
 *
 * A web connector installs from its directory, so the button is a single link.
 * Until the listings clear review the links fall back to the setup guide (see
 * `@/lib/connectors`).
 */
export function ConnectButtons() {
  const className =
    "inline-flex h-8 items-center rounded-[var(--radius-control)] border border-fd-border bg-fd-foreground/5 px-4 text-sm font-medium text-fd-foreground no-underline transition-colors hover:bg-fd-foreground/10";
  return (
    <div className="my-6 flex flex-wrap gap-3">
      <a className={className} href={CLAUDE_CONNECT}>
        Connect to Claude
      </a>
      <a className={className} href={CHATGPT_CONNECT}>
        Connect to ChatGPT
      </a>
    </div>
  );
}
