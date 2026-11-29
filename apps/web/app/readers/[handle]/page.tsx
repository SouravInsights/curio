import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { ReaderAvatar } from "@/components/ReaderAvatar";
import { fetchPublic } from "@/lib/public-api";
import type { PublicProfile } from "@curio/api-client";

/**
 * A reader's public profile: `@handle`.
 *
 * Avatar, name, bio, and the lists they published — nothing else. The line is
 * one sentence long and it holds here too: your library is private, and only a
 * published list is public. There is no way to see another reader's library, and
 * no setting that changes that.
 */

export const dynamic = "force-dynamic";

async function getProfile(handle: string): Promise<PublicProfile | null> {
  return fetchPublic<PublicProfile>(`/api/v1/profiles/${encodeURIComponent(handle)}`);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const { handle } = await params;
  const profile = await getProfile(handle);
  if (!profile) return { title: "Reader not found" };
  return {
    title: `@${profile.handle}`,
    description: profile.bio ?? `Reading lists published by ${profile.name}.`,
  };
}

export default async function ProfilePage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const profile = await getProfile(handle);
  if (!profile) notFound();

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

        <div className="mt-10 flex items-center gap-4">
          <ReaderAvatar name={profile.handle} look={profile.look} size={64} />
          <div className="min-w-0">
            <h1 className="type-title truncate">{profile.name}</h1>
            <p className="type-body text-faint-foreground">@{profile.handle}</p>
          </div>
        </div>

        {profile.bio ? <p className="type-body mt-6 text-muted-foreground">{profile.bio}</p> : null}

        <h2 className="type-label mt-12">Lists</h2>
        {profile.lists.length === 0 ? (
          <p className="type-caption mt-3 text-faint-foreground">No published lists yet.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {profile.lists.map((list) => (
              <li key={list.slug}>
                <a
                  href={`/lists/${list.slug}`}
                  className="group flex items-start justify-between gap-4 rounded-[var(--radius-card)] border border-border bg-card p-4 transition-colors hover:border-foreground/20"
                >
                  <span className="min-w-0">
                    <span className="type-heading block truncate">{list.title}</span>
                    {list.description ? (
                      <span className="type-caption mt-0.5 line-clamp-2 block text-muted-foreground">
                        {list.description}
                      </span>
                    ) : null}
                    <span className="type-meta mt-1 block text-faint-foreground">
                      {list.itemCount} {list.itemCount === 1 ? "piece" : "pieces"}
                    </span>
                  </span>
                  <ArrowRight className="mt-1 h-4 w-4 flex-none text-faint-foreground transition-colors group-hover:text-foreground" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
