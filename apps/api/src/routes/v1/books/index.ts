import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { createError } from "evlog";
import { useLogger } from "evlog/fastify";
import { importBook } from "@curio/core/books/import";
import type { ConvertError } from "@curio/core/adapters/convert";
import { authOf } from "../../../plugins/auth";
import { commonErrors } from "../../../schemas/response";

/**
 * Books: a file the reader owns, brought into the library.
 *
 * A book is posted as a file, not a link, because that is what it is: an EPUB on
 * the reader's machine, not a page to fetch. The file becomes markdown, the
 * markdown becomes chapters, and both are stored. No model runs, so a reader
 * needs no key to bring a book in.
 */

/** What each way of failing is told to the reader, in their words. */
const REASONS: Record<ConvertError, string> = {
  unsupported: "That is not a file type Curio can read.",
  encrypted: "That file is locked, either with a password or with DRM.",
  needsOcr: "That file's pages are pictures, not text, so Curio cannot read it yet.",
  malformed: "That file has no readable text in it.",
  resourceLimit: "That file is too complex to open safely.",
  missingPart: "That file is missing a part it needs.",
  io: "That file could not be read.",
  hosted: "The reading service could not open that file.",
  unknown: "That file could not be opened.",
};

const books: FastifyPluginAsyncTypebox = async (fastify) => {
  fastify.post(
    "/books",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["books"],
        summary: "Import a book file",
        description:
          "One file per request. The file becomes markdown, the markdown becomes " +
          "chapters, and the book is stored. No model runs. Importing the same " +
          "file again finds the book it already made.",
        security: [{ bearerAuth: [] }],
        consumes: ["multipart/form-data"],
        response: {
          ...commonErrors,
          200: Type.Object({
            data: Type.Object({
              id: Type.Number(),
              created: Type.Boolean(),
              chapters: Type.Number(),
              words: Type.Number(),
            }),
          }),
        },
      },
    },
    async (request) => {
      const { scope, user } = authOf(request);

      const file = await request.file();
      if (!file) {
        throw createError({
          status: 400,
          message: "no file",
          why: "The upload carried no file.",
          fix: "Post one file in the `file` field.",
        });
      }

      const bytes = new Uint8Array(await file.toBuffer());
      const result = await importBook(scope.libraryId, {
        bytes,
        // A hint only: the book's own title, when it has one, wins.
        title: file.filename?.replace(/\.[^.]+$/, "") || undefined,
      });

      if (!result.ok) {
        useLogger().set({ book: { ok: false, reason: result.reason } });
        throw createError({
          status: 422,
          message: "could not read that file",
          why: REASONS[result.reason],
          fix: "Try another copy of the book, or a different format.",
        });
      }

      useLogger().set({
        user: { id: user.id },
        book: {
          id: result.id,
          created: result.created,
          chapters: result.chapters,
          words: result.words,
        },
      });

      return {
        data: {
          id: result.id,
          created: result.created,
          chapters: result.chapters,
          words: result.words,
        },
      };
    },
  );
};

export default books;
