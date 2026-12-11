"use client";

import { useState } from "react";
import { Plus } from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import { Input } from "@curio/ui/components/input";
import { toast } from "@curio/ui/components/toast";
import { useReaders, useShareList } from "@/data/queries";
import { ReaderAvatar } from "./ReaderAvatar";

/**
 * Send a private list to a reader by name.
 *
 * The link above is one way to share; this is the other. A named share lands in
 * the reader's tray, "Shared with you", where it waits to be accepted. Nothing
 * enters their library until they tap accept, which is the rule every share
 * keeps.
 *
 * The quick-add row is the readers this one already follows, so sharing is a
 * tap rather than a handle typed from memory. Any handle works too, for a
 * reader who has not been followed yet.
 */
export function ShareRecipients({
  listId,
  ensure,
}: {
  /** The list to add readers to. Absent when it has not been created yet. */
  listId?: number;
  /** Creates the share and returns its list id, when it does not exist yet. */
  ensure?: () => Promise<number | null>;
}) {
  const readers = useReaders(true);
  const share = useShareList();
  const [handle, setHandle] = useState("");

  const following = (readers.data ?? []).filter((reader) => reader.following);

  async function send(raw: string) {
    const handle = raw.trim().replace(/^@+/, "");
    if (!handle) return;
    let id: number | null = listId ?? null;
    if (id === null) {
      id = (await ensure?.()) ?? null;
    }
    if (id === null) return;
    share.mutate(
      { id, handles: [handle] },
      {
        onSuccess: (link) => {
          setHandle("");
          toast.success(
            link.shared > 0
              ? `Shared with @${handle}.`
              : `No reader @${handle} to share with.`,
          );
        },
        onError: () => toast.error("Could not share with that reader."),
      },
    );
  }

  return (
    <div className="rounded-[var(--radius-card)] border border-border bg-card p-3">
      <p className="type-label">Send to a reader</p>
      <p className="type-meta mt-1 text-faint-foreground">
        It waits in their Shared with you. Nothing enters their library until they accept.
      </p>

      {following.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {following.slice(0, 12).map((reader) => (
            <button
              key={reader.handle}
              type="button"
              disabled={share.isPending}
              onClick={() => void send(reader.handle)}
              className="flex items-center gap-1.5 rounded-full border border-border py-1 pl-1 pr-2.5 text-[12.5px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
            >
              <ReaderAvatar name={reader.handle} look={reader.look} size={18} />
              @{reader.handle}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-3 flex items-center gap-2">
        <Input
          value={handle}
          onChange={(event) => setHandle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void send(handle);
            }
          }}
          placeholder="@handle"
          aria-label="Share with a reader by handle"
          className="h-8"
        />
        <Button
          variant="outline"
          size="sm"
          disabled={share.isPending || !handle.trim()}
          onClick={() => void send(handle)}
        >
          <Plus className="h-3.5 w-3.5" weight="bold" />
          Send
        </Button>
      </div>
    </div>
  );
}
