/**
 * The clients that can hold a Curio library.
 *
 * Marks come from svgl.app. A few ship as a light and a dark cut, because a
 * black mark on a black page is not a logo.
 */
const CLIENTS: { name: string; light: string; dark?: string }[] = [
  { name: "Claude", light: "/logos/claude.svg" },
  { name: "ChatGPT", light: "/logos/chatgpt-light.svg", dark: "/logos/chatgpt-dark.svg" },
  { name: "Cursor", light: "/logos/cursor-light.svg", dark: "/logos/cursor-dark.svg" },
  { name: "Gemini", light: "/logos/gemini.svg" },
  { name: "Grok", light: "/logos/grok-light.svg", dark: "/logos/grok-dark.svg" },
];

export function ClientLogos() {
  return (
    <div className="my-6 flex flex-wrap items-center gap-x-8 gap-y-5">
      {CLIENTS.map((client) => (
        <span key={client.name} className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={client.light}
            alt=""
            className={`h-5 w-5 ${client.dark ? "dark:hidden" : ""}`}
          />
          {client.dark ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={client.dark} alt="" className="hidden h-5 w-5 dark:block" />
          ) : null}
          <span className="type-caption text-fd-muted-foreground">{client.name}</span>
        </span>
      ))}
    </div>
  );
}
