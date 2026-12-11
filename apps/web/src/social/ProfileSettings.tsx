"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { ArrowSquareOut, LinkBreak, LinkSimple, PencilSimple, Trash } from "@phosphor-icons/react";
import { AvatarPicker } from "@blobbies/react";
import type { AvatarOptions } from "@blobbies/react";
import { Button } from "@curio/ui/components/button";
import { Input } from "@curio/ui/components/input";
import { toast } from "@curio/ui/components/toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@curio/ui/components/ui/dialog";
import { useMyLists, useShareList, useUnpublishList, useUnshareList, useUpdateMe } from "@/data/queries";
import { ReaderAvatar } from "./ReaderAvatar";
import { PublishListDialog } from "./PublishListDialog";
import type { AvatarLook, Me, MyList } from "@/data/api";

/**
 * Settings › Profile: the public half of a reader.
 *
 * The handle, the display name, the bio and the avatar. The avatar is a
 * blobbies look — a pure function of the handle — so there is no upload, no
 * object storage, and nothing to moderate. The handle is the seed: a reader who
 * never opens the picker still has a stable face.
 *
 * Your lists live here too, because this is the page that owns "what other
 * people can see". Edit reopens the same publish screen; Share copies a private
 * link; revoke clears it; unpublish takes the page down and leaves the pieces
 * in the library.
 */
export function ProfileSettings({ user }: { user: Me }) {
  const update = useUpdateMe();
  const lists = useMyLists();
  const unpublish = useUnpublishList();
  const share = useShareList();
  const unshare = useUnshareList();

  const [name, setName] = useState(user.name);
  const [handle, setHandle] = useState(user.handle ?? "");
  const [bio, setBio] = useState(user.bio ?? "");
  const [handleError, setHandleError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editing, setEditing] = useState<MyList | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);

  useEffect(() => {
    setName(user.name);
    setHandle(user.handle ?? "");
    setBio(user.bio ?? "");
  }, [user.name, user.handle, user.bio]);

  const seed = user.handle || user.name || user.email;

  function saveHandle() {
    const next = handle.trim().replace(/^@+/, "");
    if (next === (user.handle ?? "")) return;
    setHandleError(null);
    update.mutate(
      { handle: next },
      {
        onSuccess: (result) => {
          if (result.ok === false) setHandleError(result.reason ?? "That handle is not available.");
        },
      },
    );
  }

  return (
    <>
      <section>
        <h2 className="type-label">Profile</h2>
        <div className="mt-1.5 divide-y divide-border">
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0">
              <p className="type-body text-foreground">Avatar</p>
              <p className="type-caption mt-0.5 text-faint-foreground">
                Generated from your handle. Pick a look if you want one.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              aria-label="Change your avatar"
              className="shrink-0 rounded-full transition-transform hover:scale-[1.03] active:scale-95"
            >
              <ReaderAvatar name={seed} look={user.look} size={40} />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0">
              <p className="type-body text-foreground">Display name</p>
              <p className="type-caption mt-0.5 text-faint-foreground">Shown beside your lists.</p>
            </div>
            <Input
              value={name}
              aria-label="Display name"
              onChange={(event) => setName(event.target.value)}
              onBlur={() => {
                const next = name.trim();
                if (next && next !== user.name)
      update.mutate(
        { name: next },
        { onError: () => toast.error("Could not save your name. Try again.") },
      );
              }}
              className="h-7 w-[180px] text-[12.5px]"
            />
          </div>

          <div className="flex items-start justify-between gap-4 py-3.5">
            <div className="min-w-0">
              <p className="type-body text-foreground">Handle</p>
              <p className="type-caption mt-0.5 text-faint-foreground">
                {user.handle
                  ? "Your public address: /readers/" + user.handle
                  : "Defaults to your email when you first publish a list."}
              </p>
              {handleError ? (
                <p role="alert" className="type-caption mt-1 text-destructive">
                  {handleError}
                </p>
              ) : null}
            </div>
            <div className="flex flex-none items-center gap-1.5">
              <span className="type-body text-faint-foreground">@</span>
              <Input
                value={handle}
                aria-label="Handle"
                placeholder="sourav"
                onChange={(event) => setHandle(event.target.value)}
                onBlur={saveHandle}
                className="h-7 w-[150px] text-[12.5px]"
              />
            </div>
          </div>

          <div className="flex items-start justify-between gap-4 py-3.5">
            <div className="min-w-0">
              <p className="type-body text-foreground">Bio</p>
              <p className="type-caption mt-0.5 text-faint-foreground">One line, optional.</p>
            </div>
            <Input
              value={bio}
              aria-label="Bio"
              placeholder="What you read about"
              maxLength={280}
              onChange={(event) => setBio(event.target.value)}
              onBlur={() => {
                const next = bio.trim();
                if (next !== (user.bio ?? ""))
      update.mutate(
        { bio: next || null },
        { onError: () => toast.error("Could not save your bio. Try again.") },
      );
              }}
              className="h-7 w-[220px] text-[12.5px]"
            />
          </div>
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="type-label">Your lists</h2>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-muted-foreground"
            onClick={() => {
              setEditing(null);
              setPublishOpen(true);
            }}
          >
            Publish a list
          </Button>
        </div>
        <div className="mt-1.5 divide-y divide-border">
          {lists.data === undefined ? (
            <p className="type-caption py-3.5 text-faint-foreground">Reading…</p>
          ) : lists.data.length === 0 ? (
            <p className="type-caption py-3.5 text-faint-foreground">
              No lists yet. Publishing one is the fastest way to fill someone else's library.
            </p>
          ) : (
            lists.data.map((list) => (
              <div key={list.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="type-body truncate text-foreground">{list.title}</p>
                  <p className="type-meta text-faint-foreground">
                    {list.itemCount} {list.itemCount === 1 ? "piece" : "pieces"} ·{" "}
                    {[list.published ? "published" : null, list.shared ? "shared" : null]
                      .filter(Boolean)
                      .join(" · ") || "not published"}
                  </p>
                </div>
                <div className="flex flex-none items-center gap-0.5">
                  {list.published ? (
                    <Button asChild variant="ghost" size="icon-sm" aria-label="View the list">
                      <a href={`/lists/${list.slug}`} target="_blank" rel="noreferrer">
                        <ArrowSquareOut className="h-4 w-4" />
                      </a>
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Edit the list"
                    onClick={() => {
                      setEditing(list);
                      setPublishOpen(true);
                    }}
                  >
                    <PencilSimple className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Share the list privately"
                    disabled={share.isPending}
                    onClick={() =>
                      share.mutate(
                        { id: list.id },
                        {
                        onSuccess: (link) => {
                          const url = `${window.location.origin}${link.url}`;
                          void navigator.clipboard.writeText(url);
                          toast.success("Private link copied. Only people with it can open the list.");
                        },
                        onError: () => toast.error("Could not create a share link."),
                      })
                    }
                  >
                    <LinkSimple className="h-4 w-4" />
                  </Button>
                  {list.shared ? (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Revoke the private link"
                      disabled={unshare.isPending}
                      onClick={() =>
                        unshare.mutate(list.id, {
                          onSuccess: () =>
                            toast.success(
                              "Link revoked. Anyone who had it can no longer open the list.",
                            ),
                          onError: () => toast.error("Could not revoke the link."),
                        })
                      }
                      className="text-muted-foreground"
                    >
                      <LinkBreak className="h-4 w-4" />
                    </Button>
                  ) : null}
                  {list.published ? (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Unpublish the list"
                      disabled={unpublish.isPending}
                      onClick={() =>
                        unpublish.mutate(list.id, {
                          onSuccess: () =>
                            toast.success("List unpublished. The pieces stay in your library."),
                          onError: () => toast.error("Could not unpublish the list."),
                        })
                      }
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* The look map. Colours across, moods down, and the eyes never change —
          they come from the handle. The picker is themed with Curio's tokens so
          it does not read as a panel from another product. */}
      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent
          className="max-w-[440px] gap-0 overflow-hidden p-0"
          style={
            {
              "--bb-picker-panel": "var(--background)",
              "--bb-picker-ink": "var(--foreground)",
              "--bb-picker-muted": "var(--muted-foreground)",
              "--bb-picker-line": "var(--border)",
              "--bb-picker-accent": "var(--foreground)",
              "--bb-picker-accent-ink": "var(--background)",
              "--bb-picker-radius": "var(--radius-card)",
            } as CSSProperties
          }
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Choose an avatar</DialogTitle>
            <DialogDescription>Pick a look for your handle.</DialogDescription>
          </DialogHeader>
          <AvatarPicker
            name={seed}
            defaultValue={(user.look ?? undefined) as AvatarOptions | undefined}
            title=""
            description=""
            saveLabel="Keep it"
            onSave={(look) => {
              update.mutate(
                { look: look as AvatarLook },
                {
                  onSuccess: () => toast.success("New look saved."),
                  onError: () => toast.error("Could not save your look. Try again."),
                },
              );
              setPickerOpen(false);
            }}
            onCancel={() => setPickerOpen(false)}
          />
        </DialogContent>
      </Dialog>

      <PublishListDialog
        open={publishOpen}
        onOpenChange={(open) => {
          setPublishOpen(open);
          if (!open) setEditing(null);
        }}
        editing={editing}
      />
    </>
  );
}
