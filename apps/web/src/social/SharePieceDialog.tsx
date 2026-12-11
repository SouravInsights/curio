"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowSquareOut, Check, Copy } from "@phosphor-icons/react";
import { Button } from "@curio/ui/components/button";
import { toast } from "@curio/ui/components/toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@curio/ui/components/ui/dialog";
import { usePublishList, useShareList } from "@/data/queries";
import { ShareRecipients } from "./ShareRecipients";

/**
 * Share one piece, privately.
 *
 * A book or an article, on its own, without building a list first. The data
 * model still makes it a list, so this makes a one-item private list behind the
 * scenes the moment the reader first acts, reuses it for the rest of the
 * dialog, and mints its link. The reader sees a link and a list of names; the
 * one-item list underneath is an implementation detail, not a step.
 *
 * The public address exists too (every list has one), but it is never published:
 * `published: false` keeps it out of Discover and every profile.
 */
export interface ShareablePiece {
  documentId: number;
  externalId: string;
  kind: string;
  title: string;
  url: string | null;
  site?: string;
  author?: string;
}

export function SharePieceDialog({
  open,
  onOpenChange,
  piece,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  piece: ShareablePiece | null;
}) {
  const publish = usePublishList();
  const share = useShareList();
  const [made, setMade] = useState<{ listId: number; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  // A ref, not state: two actions can fire in the same tick and both would
  // create a list before the first setState could land.
  const creating = useRef<Promise<{ listId: number; url: string } | null> | null>(null);

  useEffect(() => {
    if (!open) return;
    setMade(null);
    setCopied(false);
    creating.current = null;
  }, [open, piece?.documentId]);

  const busy = publish.isPending || share.isPending;

  /** Create the one-item private list and its link, once. */
  function ensure(): Promise<{ listId: number; url: string } | null> {
    if (made) return Promise.resolve(made);
    if (creating.current) return creating.current;
    if (!piece) return Promise.resolve(null);

    const run = (async () => {
      try {
        const saved = await publish.mutateAsync({
          title: piece.title || "Shared piece",
          items: [
            {
              documentId: piece.documentId,
              externalId: piece.externalId,
              kind: piece.kind,
              title: piece.title || piece.url || "Untitled",
              url: piece.url,
              site: piece.site,
              author: piece.author,
            },
          ],
          published: false,
        });
        const link = await share.mutateAsync({ id: saved.list.id });
        const result = { listId: saved.list.id, url: `${window.location.origin}${link.url}` };
        setMade(result);
        return result;
      } catch {
        creating.current = null;
        toast.error("Could not create a share link. Try again.");
        return null;
      }
    })();

    creating.current = run;
    return run;
  }

  async function copyLink() {
    const link = await ensure();
    if (!link) return;
    void navigator.clipboard.writeText(link.url).then(
      () => {
        setCopied(true);
        toast.success("Private link copied.");
      },
      () => toast.error("Could not copy the link."),
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[440px] gap-0 overflow-hidden p-0">
        <DialogHeader className="px-5 pb-3 pt-4">
          <DialogTitle className="type-heading">Share this piece</DialogTitle>
          <DialogDescription className="type-caption">
            Send it to a reader, or copy a link. Only people with it can open the piece.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 px-5 pb-5">
          <p className="type-body line-clamp-2 text-foreground">
            {piece?.title || piece?.url || "Untitled"}
          </p>

          <div className="flex items-center gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void copyLink()}>
              {copied ? (
                <Check className="h-4 w-4" weight="bold" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copied ? "Link copied" : "Copy private link"}
            </Button>
            {made ? (
              <Button asChild variant="ghost">
                <a href={made.url} target="_blank" rel="noreferrer">
                  Open
                  <ArrowSquareOut className="h-3.5 w-3.5" />
                </a>
              </Button>
            ) : null}
          </div>

          <ShareRecipients
            listId={made?.listId}
            ensure={async () => (await ensure())?.listId ?? null}
          />

          <p className="type-meta text-faint-foreground">
            A shared book arrives whole, chapters and cover. Nothing enters the other library until
            they accept it.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
