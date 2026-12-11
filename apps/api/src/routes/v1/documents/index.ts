import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { createError } from "evlog";
import { useLogger } from "evlog/fastify";
import { getDocument, listLibrary } from "@curio/core/documents/library";
import { getDocumentForReader, getDocumentMarkdown } from "@curio/core/documents/reader";
import { listSections } from "@curio/core/books/sections";
import { loadCover } from "@curio/core/books/covers";
import { applyDocumentPatch } from "@curio/core/documents/sync";
import { upsertAnnotation, type AnnotationInput } from "@curio/core/annotations/marks";
import { connectionsFor } from "@curio/core/annotations/connections";
import { readerHighlights } from "@curio/core/annotations/reader-highlights";
import { addLink } from "@curio/core/ingest/add";
import { authOf } from "../../../plugins/auth";
import { commonErrors } from "../../../schemas/response";

const IdParams = Type.Object({ id: Type.Integer({ minimum: 1 }) });

/** Documents: the list, one document with its marks, and writing a mark. */
const documents: FastifyPluginAsyncTypebox = async (fastify) => {
  // The on-site intake: paste a URL, and the pipeline reads it right away.
  fastify.post(
    "/documents",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["documents"],
        summary: "Add a link and read it",
        description:
          "Fetches the page, extracts its markdown (defuddle, with a headless fallback), " +
          "then classifies, summarises and embeds it. A missing model key costs the summary, " +
          "not the article — the markdown is stored and readable either way.",
        security: [{ bearerAuth: [] }],
        body: Type.Object({
          url: Type.String({ minLength: 4 }),
          kind: Type.Optional(Type.String()),
        }),
        response: { ...commonErrors, 201: Type.Any() },
      },
    },
    async (request, reply) => {
      const { scope, user } = authOf(request);
      const { url, kind } = request.body;
      useLogger().set({ user: { id: user.id }, import: { url, kind: kind ?? "article" } });
      const result = await addLink(scope.libraryId, url, { kind: kind as never, origin: "web" });
      useLogger().set({ import_result: result });
      reply.code(201);
      return { data: result };
    },
  );

  fastify.get(
    "/documents",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["documents"],
        summary: "List documents",
        security: [{ bearerAuth: [] }],
        querystring: Type.Object({
          kind: Type.Optional(Type.String()),
          state: Type.Optional(Type.String()),
          limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 30 })),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const { kind, state, limit } = request.query;
      const rows = await listLibrary(scope, { kind, readState: state, limit });
      useLogger().set({ library: { id: scope.libraryId, documents: rows.length } });
      return { data: rows };
    },
  );

  fastify.get(
    "/documents/:id",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["documents"],
        summary: "One document, its stored markdown and its marks",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope, user } = authOf(request);
      const { id } = request.params;
      const document = await getDocumentForReader(scope, id);
      if (!document) {
        useLogger().set({ document: { id, found: false } });
        throw createError({
          status: 404,
          message: "not found",
          why: "No document with that id in this library",
          fix: "List the library and use one of its ids.",
        });
      }
      useLogger().set({
        user: { id: user.id },
        document: { id, words: document.wordCount, marks: document.annotations.length },
      });
      return { data: document };
    },
  );

  fastify.patch(
    "/documents/:id",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["documents"],
        summary: "Change a document's reading state or its star",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        body: Type.Object({
          readState: Type.Optional(
            Type.Union([
              Type.Literal("unread"),
              Type.Literal("reading"),
              Type.Literal("read"),
              Type.Literal("archived"),
            ]),
          ),
          favorite: Type.Optional(Type.Boolean()),
          readProgress: Type.Optional(Type.Integer({ minimum: 0, maximum: 100 })),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request, reply) => {
      const { scope } = authOf(request);
      const { id } = request.params;
      const matched = await applyDocumentPatch(scope, id, request.body);
      if (!matched) {
        reply.code(404);
        return { error: { code: "not_found", message: "That document is not in your library." } };
      }
      useLogger().set({
        document: {
          id,
          readState: request.body.readState ?? null,
          favorite: request.body.favorite ?? null,
          readProgress: request.body.readProgress ?? null,
        },
      });
      return { data: { ok: true } };
    },
  );

  fastify.get(
    "/documents/:id/connections",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["documents"],
        summary: "Documents this one connects to",
        description:
          "Edges the agent drew with the `connect` tool, in both directions. Empty until " +
          "something asks it to compare this document with another.",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const { id } = request.params;
      const data = await connectionsFor(scope, id);
      useLogger().set({ document: { id, connections: data.edges.length } });
      return { data };
    },
  );

  fastify.get(
    "/documents/:id/body",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["documents"],
        summary: "Just the stored markdown",
        description:
          "The reader's content cache fetches this on a miss and keeps it in " +
          "IndexedDB, so an article you have opened reads offline and reopens " +
          "without a request.",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const { id } = request.params;
      const row = await getDocumentMarkdown(scope, id);
      if (!row) {
        throw createError({
          status: 404,
          message: "not found",
          why: "No document with that id in this library",
          fix: "List the library and use one of its ids.",
        });
      }
      useLogger().set({ document: { id, cached: false } });
      return { data: { markdown: row.markdown } };
    },
  );

  fastify.get(
    "/documents/:id/cover",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["documents"],
        summary: "A book's cover image",
        description:
          "The cover the book's own file carried, served as an image. The library " +
          "list names this route on a row that has one; a book without a cover " +
          "answers 404 and the row draws one from its title.",
        security: [{ bearerAuth: [] }],
        params: IdParams,
      },
    },
    async (request, reply) => {
      const { scope } = authOf(request);
      const { id } = request.params;
      const cover = await loadCover(scope.libraryId, id);
      if (!cover) {
        reply.code(404);
        return { error: { message: "no cover" } };
      }
      // The cover is a property of the file, and a book's identity is its file,
      // so this image does not change under a reader. Let the browser keep it.
      reply.header("Cache-Control", "private, max-age=604800, immutable");
      return reply.type(cover.mediaType).send(Buffer.from(cover.data));
    },
  );

  fastify.get(
    "/documents/:id/sections",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["documents"],
        summary: "A book's chapters",
        description:
          "A book is read chapter by chapter. Each chapter carries its title and " +
          "the lines it covers in the book's markdown, and the reader shows one " +
          "at a time. Empty for anything that is not a book.",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const { id } = request.params;
      const doc = await getDocument(scope, id);
      if (!doc) {
        throw createError({
          status: 404,
          message: "not found",
          why: "No document with that id in this library",
          fix: "List the library and use one of its ids.",
        });
      }
      const data = await listSections(id);
      useLogger().set({ document: { id, sections: data.length } });
      return { data };
    },
  );

  // Other readers' marks on the same text. The viewer's own marks are not here:
  // they are already drawn, in their own colours.
  fastify.get(
    "/documents/:id/highlights",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["documents"],
        summary: "What other readers highlighted in this document",
        description:
          "Every span another reader marked on the same article and the same " +
          "extraction, with how many marked it. No notes, and no names until a " +
          "reader has published a handle. Empty when nobody else has read it.",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const { id } = request.params;
      const data = await readerHighlights(scope, id);
      useLogger().set({ reader_highlights: { documentId: id, spans: data.length } });
      return { data };
    },
  );

  fastify.post(
    "/documents/:id/annotations",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["documents"],
        summary: "Save a highlight or note",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        body: Type.Object({
          // The app mints this and retries with it; the agent omits it and the
          // server mints one. Either way the mark is idempotent on its identity.
          clientId: Type.Optional(Type.String({ minLength: 8 })),
          quote: Type.Optional(Type.String({ maxLength: 2000 })),
          prefix: Type.Optional(Type.String({ maxLength: 200 })),
          suffix: Type.Optional(Type.String({ maxLength: 200 })),
          occurrence: Type.Optional(Type.Integer({ minimum: 0 })),
          hue: Type.Optional(Type.Integer({ minimum: 0, maximum: 7 })),
          startLine: Type.Optional(Type.Integer({ minimum: 0 })),
          endLine: Type.Optional(Type.Integer({ minimum: 0 })),
          body: Type.Optional(Type.String({ maxLength: 5000 })),
          kind: Type.Optional(Type.Union([Type.Literal("highlight"), Type.Literal("note")])),
        }),
        response: { ...commonErrors, 201: Type.Any() },
      },
    },
    async (request, reply) => {
      const { scope, user } = authOf(request);
      const { id } = request.params;
      const body = request.body;
      if (!body.quote && !body.body) {
        throw createError({
          status: 400,
          message: "quote or body is required",
          why: "An annotation needs a quote or a body",
          fix: "Send at least one of { quote, body }.",
        });
      }
      const saved = await upsertAnnotation(scope, {
        ...body,
        clientId: body.clientId ?? crypto.randomUUID(),
        documentId: id,
      } as AnnotationInput);
      useLogger().set({
        user: { id: user.id },
        annotation: { clientId: saved?.clientId, documentId: id, kind: body.kind ?? "highlight" },
      });
      reply.code(201);
      return { data: saved };
    },
  );
};

export default documents;
