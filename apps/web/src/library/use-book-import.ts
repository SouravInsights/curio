"use client";

import { useCallback, useState } from "react";
import { toast } from "@curio/ui/components/toast";
import { isEpub } from "./book-file";

/** A run of imports, as the surfaces show it. */
export interface ImportRun {
  total: number;
  done: number;
  name: string;
}

/**
 * Bringing book files in, once for the whole app.
 *
 * The window drop, the library's picker and the import surface all end here, so
 * there is one queue, one place that says what an EPUB is, and one answer to
 * "what is happening". The import itself belongs to the caller: it converts and
 * stores a book, and reports its own failure.
 *
 * Files go one at a time, in the order they were dropped or chosen, because
 * each import converts and stores a whole book.
 */
export function useBookImport({
  guest,
  onImport,
  onSignIn,
}: {
  guest: boolean;
  onImport: (file: File) => Promise<void>;
  onSignIn: () => void;
}): { run: ImportRun | null; start: (files: File[]) => Promise<boolean> } {
  const [run, setRun] = useState<ImportRun | null>(null);

  const start = useCallback(
    async (files: File[]): Promise<boolean> => {
      if (guest) {
        onSignIn();
        return false;
      }
      const books = files.filter(isEpub);
      if (!books.length) {
        toast.error("That is not an EPUB.");
        return false;
      }
      if (books.length < files.length) {
        toast.error("Only EPUBs were added.");
      }
      try {
        for (let i = 0; i < books.length; i++) {
          setRun({ total: books.length, done: i, name: books[i]!.name });
          try {
            await onImport(books[i]!);
          } catch {
            // The caller reports its own failure. One book must not stop the rest.
          }
        }
      } finally {
        setRun(null);
      }
      return true;
    },
    [guest, onImport, onSignIn],
  );

  return { run, start };
}
