import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import type { PublicList } from "@curio/api-client";
import { ReaderAvatar } from "@/social/ReaderAvatar";

/**
 * A list as its reader sees it when the link is opened.
 *
 * One renderer for the public page and the private one: the same snapshot, the
 * same pieces, the same action. Only the address differs, and the address is
 * `saveHref`. Neither route can reach into the owner's library, because the
 * snapshot it renders has no path to one.
 */
export function ListPage({
  list,
  /** Where the action goes: the app, which asks to sign in when it must. */
  saveHref,
  /** A quiet line above the title, when the list arrived by a private link. */
  kicker,
}: {
  list: PublicList;
  saveHref: string;
  kicker?: string;
}) {
  const count = list.items.length;

  return (
    <main className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto w-full max-w-[680px] px-6 py-14 sm:py-20">
        <a
          href="/"
          className="type-label transition-colors hover:text-foreground"
          aria-label="Curio"
        >
          Curio
        </a>

        {kicker ? <p className="type-label mt-10 text-faint-foreground">{kicker}</p> : null}

        <h1 className={`type-display text-balance ${kicker ? "mt-2" : "mt-10"}`}>{list.title}</h1>

        <div className="mt-5 flex items-center gap-3">
          <a href={`/readers/${list.author.handle}`} className="shrink-0">
            <ReaderAvatar name={list.author.handle} look={list.author.look} size={40} />
          </a>
          <div className="min-w-0">
            <a
              href={`/readers/${list.author.handle}`}
              className="type-body block truncate text-foreground underline-offset-4 hover:underline"
            >
              @{list.author.handle}
            </a>
            <p className="type-meta text-faint-foreground">
              {count} {count === 1 ? "piece" : "pieces"}
            </p>
          </div>
        </div>

        {list.description ? (
          <p className="type-body mt-6 text-muted-foreground">{list.description}</p>
        ) : null}

        <ol className="mt-10 flex flex-col gap-7">
          {list.items.map((item, index) => (
            <li key={`${item.title}-${index}`} className="flex gap-4">
              <span className="type-meta w-5 flex-none pt-1 text-right tabular-nums text-faint-foreground">
                {index + 1}
              </span>
              <div className="min-w-0">
                {item.url ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="type-body text-foreground underline-offset-4 hover:underline"
                  >
                    {item.title}
                  </a>
                ) : (
                  <span className="type-body text-foreground">{item.title}</span>
                )}
                <p className="type-meta mt-0.5 text-faint-foreground">
                  {item.site || item.author || item.kind}
                </p>
                {item.note ? (
                  <p className="type-caption mt-2 border-l-2 border-border pl-3 text-muted-foreground">
                    {item.note}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-12 border-t border-border pt-8">
          <a
            href={saveHref}
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] bg-foreground px-4 text-[13.5px] font-medium text-background transition-opacity hover:opacity-90"
          >
            Add all {count} to my library
            <ArrowRight className="h-4 w-4" weight="bold" />
          </a>
          <p className="type-meta mt-3 text-faint-foreground">
            They arrive through the normal pipeline, marked as from @{list.author.handle}.
            {list.author.handle ? " Nothing else from the author's library is shared." : ""}
          </p>
        </div>
      </div>
    </main>
  );
}
