import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { createError } from "evlog";
import { useLogger } from "evlog/fastify";
import {
  getPublicList,
  getPublicProfile,
  getSharedList,
  myListWithItems,
  myLists,
  publishList,
  saveList,
  unpublishList,
} from "@curio/core/lists/lists";
import {
  acceptReceivedShare,
  acceptSharedList,
  dismissReceivedShare,
  receivedShares,
  shareList,
  unshareList,
} from "@curio/core/lists/shares";
import { discoverLists, discoverReaders, followingLists, setFollow } from "@curio/core/lists/discover";
import { suggestListCopy } from "@curio/core/lists/copy";
import { withIdentity } from "@curio/core/platform/observability";
import { authOf } from "../../../plugins/auth";
import { commonErrors } from "../../../schemas/response";

/**
 * Reading lists.
 *
 * Two audiences, one resource. A published list is **public** — `/lists/:slug`
 * and `/lists/discover` take no credential, because the link is the thing people
 * share. Everything that touches a library is behind `requireAuth`. The public
 * responses are built from the list's own snapshot rows, so a reader's
 * highlights, notes, reading state and persona are not reachable from here.
 */

const SlugParams = Type.Object({ slug: Type.String({ minLength: 1, maxLength: 80 }) });
const IdParams = Type.Object({ id: Type.Integer({ minimum: 1 }) });
const TokenParams = Type.Object({ token: Type.String({ minLength: 1, maxLength: 64 }) });

const ListItemBody = Type.Object({
  documentId: Type.Optional(Type.Union([Type.Integer({ minimum: 1 }), Type.Null()])),
  externalId: Type.Optional(Type.String({ maxLength: 500 })),
  kind: Type.Optional(Type.String({ maxLength: 32 })),
  title: Type.String({ maxLength: 500 }),
  url: Type.Optional(Type.Union([Type.String({ maxLength: 2000 }), Type.Null()])),
  site: Type.Optional(Type.String({ maxLength: 200 })),
  author: Type.Optional(Type.String({ maxLength: 200 })),
  note: Type.Optional(Type.String({ maxLength: 1000 })),
});

const ListBody = Type.Object({
  title: Type.String({ minLength: 1, maxLength: 200 }),
  description: Type.Optional(Type.String({ maxLength: 600 })),
  items: Type.Array(ListItemBody, { minItems: 1, maxItems: 200 }),
  /** Defaults to true. A share saves the same list private instead. */
  published: Type.Optional(Type.Boolean()),
});

const lists: FastifyPluginAsyncTypebox = async (fastify) => {
  // ── public ────────────────────────────────────────────────────────────────

  fastify.get(
    "/lists/discover",
    {
      schema: {
        tags: ["lists"],
        summary: "Published reading lists, newest first",
        description:
          "What other readers chose. No ranking and no feed: a list is a finished " +
          "thing somebody made, ordered by when it was published. Public.",
        querystring: Type.Object({
          limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 30 })),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { limit } = request.query as { limit?: number };
      const data = await discoverLists(limit ?? 30);
      useLogger().set({ discover: { lists: data.length } });
      return { data };
    },
  );

  fastify.get(
    "/lists/mine",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["lists"],
        summary: "The reader's own lists",
        security: [{ bearerAuth: [] }],
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const data = await myLists(scope);
      useLogger().set({ lists: { own: data.length } });
      return { data };
    },
  );

  fastify.get(
    "/lists/following",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["lists"],
        summary: "Published lists by the readers you follow",
        description:
          "The same feed, filtered to the readers this reader chose to follow. " +
          "Following is a subscription and nothing more: it never exposes a " +
          "reader's library, and nothing is pushed.",
        security: [{ bearerAuth: [] }],
        querystring: Type.Object({
          limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 30 })),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const { limit } = request.query as { limit?: number };
      const data = await followingLists(scope, limit ?? 30);
      useLogger().set({ following: { lists: data.length } });
      return { data };
    },
  );

  fastify.post(
    "/lists/suggest",
    {
      preHandler: fastify.requireAuth,
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: {
        tags: ["lists"],
        summary: "Suggest a title and a description for a list",
        description:
          "The quiet model call behind the composer: it reads the picked pieces and " +
          "returns a title and a one-line description, written from what those pieces " +
          "already say. Null when there is nothing to write from or no model is wired — " +
          "the composer has its own fallback and never shows a failure.",
        security: [{ bearerAuth: [] }],
        body: Type.Object({
          documentIds: Type.Array(Type.Integer({ minimum: 1 }), { minItems: 1, maxItems: 40 }),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope, user } = authOf(request);
      const data = await withIdentity(
        {
          endUserId: user.id,
          sessionFeatureName: "list-copy",
          sessionEntryPoint: "POST /api/v1/lists/suggest",
          endUserMetadata: { libraryId: scope.libraryId },
        },
        () => suggestListCopy(scope, request.body.documentIds),
      );
      useLogger().set({
        list_copy: {
          pieces: request.body.documentIds.length,
          suggested: Boolean(data),
          // `fallback` means the model was unavailable or shrugged; the fields
          // still fill, so a null here is the only real failure.
          source: data?.source ?? null,
        },
      });
      return { data };
    },
  );

  fastify.get(
    "/lists/mine/:id",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["lists"],
        summary: "One of the reader's own lists, with its pieces",
        description: "For the edit screen. Works for an unpublished list.",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const data = await myListWithItems(scope, request.params.id);
      if (!data) {
        throw createError({
          status: 404,
          message: "not found",
          why: "No list with that id in this library",
          fix: "List your own lists and use one of their ids.",
        });
      }
      return { data };
    },
  );

  fastify.get(
    "/lists/:slug",
    {
      schema: {
        tags: ["lists"],
        summary: "One published list",
        description:
          "The public page. Title, description, author, and the pieces in reading " +
          "order with the author's notes. No sign-in, and no path from here into " +
          "anyone's library. Public.",
        params: SlugParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { slug } = request.params;
      const data = await getPublicList(slug);
      if (!data) {
        useLogger().set({ list: { slug, found: false } });
        throw createError({
          status: 404,
          message: "not found",
          why: "No published list with that slug",
          fix: "Check the link, or browse Discover for lists that are up.",
        });
      }
      useLogger().set({ list: { slug, pieces: data.items.length } });
      return { data };
    },
  );

  fastify.get(
    "/lists/shared/:token",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        tags: ["lists"],
        summary: "One privately shared list",
        description:
          "The private page. The token is the capability: whoever holds it may " +
          "read, whether or not they are signed in. Same snapshot as the public " +
          "page, so it carries no path into the owner's library.",
        params: TokenParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { token } = request.params;
      const data = await getSharedList(token);
      if (!data) {
        useLogger().set({ share: { found: false } });
        throw createError({
          status: 404,
          message: "not found",
          why: "No list behind that link, or the link was revoked",
          fix: "Ask the sender for a fresh link.",
        });
      }
      useLogger().set({ share: { pieces: data.items.length, handle: data.author.handle } });
      return { data };
    },
  );

  fastify.get(
    "/profiles",
    {
      schema: {
        tags: ["lists"],
        summary: "Readers to follow",
        description:
          "Everyone who has published at least one list, most recent first. When a " +
          "session is present, each row carries whether the viewer follows them. Public.",
        querystring: Type.Object({
          limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 50 })),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { limit } = request.query as { limit?: number };
      const data = await discoverReaders(request.auth?.scope ?? null, limit ?? 50);
      useLogger().set({ readers: { count: data.length } });
      return { data };
    },
  );

  fastify.get(
    "/profiles/:handle",
    {
      schema: {
        tags: ["lists"],
        summary: "A reader's public profile",
        description:
          "The handle, the display name, the bio, the avatar look, the follower " +
          "counts, and the published lists. When a session is present, whether the " +
          "viewer follows them. Public.",
        params: Type.Object({ handle: Type.String({ minLength: 1, maxLength: 32 }) }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { handle } = request.params;
      const data = await getPublicProfile(handle, request.auth?.scope ?? null);
      if (!data) {
        throw createError({
          status: 404,
          message: "not found",
          why: "No reader with that handle",
          fix: "Handles are chosen when a reader first publishes a list.",
        });
      }
      useLogger().set({
        profile: { handle: data.handle, lists: data.lists.length, following: data.following },
      });
      return { data };
    },
  );

  fastify.post(
    "/profiles/:handle/follow",
    {
      preHandler: fastify.requireAuth,
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: {
        tags: ["lists"],
        summary: "Follow a reader",
        description:
          "Their published lists show up under Following in Discover. Idempotent, " +
          "and you cannot follow yourself.",
        security: [{ bearerAuth: [] }],
        params: Type.Object({ handle: Type.String({ minLength: 1, maxLength: 32 }) }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope, user } = authOf(request);
      const result = await setFollow(scope, request.params.handle, true);
      if (!result.ok) {
        throw createError({
          status: 400,
          message: result.reason,
          why: "The follow could not be recorded",
          fix: "Check the handle, and that it is not your own.",
        });
      }
      useLogger().set({ user: { id: user.id }, follow: { handle: request.params.handle } });
      return { data: result };
    },
  );

  fastify.delete(
    "/profiles/:handle/follow",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["lists"],
        summary: "Stop following a reader",
        description: "Removes the edge. Their lists leave Following; nothing else changes.",
        security: [{ bearerAuth: [] }],
        params: Type.Object({ handle: Type.String({ minLength: 1, maxLength: 32 }) }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope, user } = authOf(request);
      const result = await setFollow(scope, request.params.handle, false);
      if (!result.ok) {
        throw createError({
          status: 400,
          message: result.reason,
          why: "The follow could not be removed",
          fix: "Check the handle.",
        });
      }
      useLogger().set({ user: { id: user.id }, unfollow: { handle: request.params.handle } });
      return { data: result };
    },
  );

  // ── the reader's own ───────────────────────────────────────────────────────

  fastify.post(
    "/lists",
    {
      preHandler: fastify.requireAuth,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        tags: ["lists"],
        summary: "Make a list",
        description:
          "One screen: title, description, and the pieces in reading order. The " +
          "handle is derived from the display name on the first save and can be " +
          "changed later in Settings. `published` defaults to true; a share saves " +
          "the same list private. Neither is a commitment — the list can be " +
          "edited, unshared or taken down and the public link keeps working.",
        security: [{ bearerAuth: [] }],
        body: ListBody,
        response: { ...commonErrors, 201: Type.Any() },
      },
    },
    async (request, reply) => {
      const { scope, user } = authOf(request);
      const result = await publishList(scope, request.body);
      if (!result.ok) {
        useLogger().set({ list: { published: false, reason: result.reason } });
        throw createError({
          status: 400,
          message: result.reason,
          why: "The list could not be published as sent",
          fix: "Give the list a title and at least one piece.",
        });
      }
      useLogger().set({
        user: { id: user.id },
        list: { id: result.list.id, slug: result.list.slug, pieces: result.list.itemCount },
      });
      reply.code(201);
      return {
        data: { list: result.list, url: `/lists/${result.list.slug}`, handle: result.handle },
      };
    },
  );

  fastify.patch(
    "/lists/:id",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["lists"],
        summary: "Edit a list",
        description:
          "Title, description, the pieces and their order, and the notes. The slug never moves.",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        body: ListBody,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const result = await publishList(scope, { ...request.body, id: request.params.id });
      if (!result.ok) {
        throw createError({
          status: 400,
          message: result.reason,
          why: "The list could not be saved as sent",
          fix: "Check the title, the pieces, and that you own this list.",
        });
      }
      useLogger().set({
        list: { id: result.list.id, edited: true, pieces: result.list.itemCount },
      });
      return {
        data: { list: result.list, url: `/lists/${result.list.slug}`, handle: result.handle },
      };
    },
  );

  fastify.delete(
    "/lists/:id",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["lists"],
        summary: "Unpublish a list",
        description:
          "Takes the public page down. The row, the slug and the pieces stay, and " +
          "the pieces stay in the reader's library — publishing is not a commitment.",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const result = await unpublishList(scope, request.params.id);
      useLogger().set({ list: { id: request.params.id, unpublished: result.ok } });
      return { data: result };
    },
  );

  fastify.post(
    "/lists/:id/share",
    {
      preHandler: fastify.requireAuth,
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: {
        tags: ["lists"],
        summary: "Share a list privately",
        description:
          "Mints the list's private link, or returns the one it already has, and " +
          "adds the named readers to their tray. Sharing twice does not move a " +
          "link already sent. The list is not published: this is for one reader " +
          "or a few, not the open web.",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        body: Type.Object({
          handles: Type.Optional(
            Type.Array(Type.String({ minLength: 1, maxLength: 32 }), { maxItems: 100 }),
          ),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const result = await shareList(scope, request.params.id, request.body.handles ?? []);
      if (!result.ok) {
        throw createError({
          status: 404,
          message: result.reason,
          why: "The list could not be shared",
          fix: "Check that you own this list.",
        });
      }
      useLogger().set({ list: { id: request.params.id, shared: true } });
      return { data: result };
    },
  );

  fastify.delete(
    "/lists/:id/share",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["lists"],
        summary: "Revoke a list's private link",
        description:
          "Clears the token. The link stops working; the list, its pieces and " +
          "its public address all stay.",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const result = await unshareList(scope, request.params.id);
      useLogger().set({ list: { id: request.params.id, unshared: result.ok } });
      return { data: result };
    },
  );

  fastify.get(
    "/shares",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["lists"],
        summary: "Lists other readers shared with me",
        description:
          "The tray. Only shares addressed to this reader by name, and only the " +
          "ones not yet accepted or dismissed. A place, not a feed.",
        security: [{ bearerAuth: [] }],
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const data = await receivedShares(scope);
      useLogger().set({ shares: { count: data.length } });
      return { data };
    },
  );

  fastify.post(
    "/shares/:id/accept",
    {
      preHandler: fastify.requireAuth,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        tags: ["lists"],
        summary: "Accept a list shared with me",
        description:
          "Adds every piece to the library, the same work a public save runs, and " +
          "closes the tray entry. A shared book is cloned whole.",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope, user } = authOf(request);
      const result = await acceptReceivedShare(scope, request.params.id);
      if (!result.ok) {
        throw createError({
          status: 404,
          message: result.reason,
          why: "That list was not shared with you",
          fix: "Check the tray for the lists you can accept.",
        });
      }
      useLogger().set({
        user: { id: user.id },
        accepted_share: { listId: request.params.id, added: result.outcome.added },
      });
      return { data: result.outcome };
    },
  );

  fastify.post(
    "/shares/:id/dismiss",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["lists"],
        summary: "Dismiss a list shared with me",
        description: "It leaves the tray. The list itself is untouched.",
        security: [{ bearerAuth: [] }],
        params: IdParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const result = await dismissReceivedShare(scope, request.params.id);
      useLogger().set({ share: { listId: request.params.id, dismissed: result.ok } });
      return { data: result };
    },
  );

  fastify.post(
    "/lists/shared/:token/save",
    {
      preHandler: fastify.requireAuth,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        tags: ["lists"],
        summary: "Accept a privately shared list",
        description:
          "Adds every piece to the reader's library, through the same work a " +
          "public save runs. Idempotent by identity, and a shared book is cloned " +
          "whole rather than re-fetched.",
        security: [{ bearerAuth: [] }],
        params: TokenParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope, user } = authOf(request);
      const result = await acceptSharedList(scope, request.params.token);
      if (!result.ok) {
        throw createError({
          status: 404,
          message: result.reason,
          why: "The link is not live",
          fix: "Ask the sender for a fresh link.",
        });
      }
      useLogger().set({
        user: { id: user.id },
        saved_share: {
          handle: result.outcome.handle,
          added: result.outcome.added,
          skipped: result.outcome.skipped,
        },
      });
      return { data: result.outcome };
    },
  );

  fastify.post(
    "/lists/:slug/save",
    {
      preHandler: fastify.requireAuth,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        tags: ["lists"],
        summary: "Add every piece in a list to my library",
        description:
          "Runs each piece through the normal pipeline and records where it came " +
          "from. Idempotent by identity: a piece already in the library is a no-op.",
        security: [{ bearerAuth: [] }],
        params: SlugParams,
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope, user } = authOf(request);
      const result = await saveList(scope, request.params.slug);
      if (!result.ok) {
        throw createError({
          status: 404,
          message: result.reason,
          why: "The list is not published",
          fix: "Check the link, or browse Discover for lists that are up.",
        });
      }
      useLogger().set({
        user: { id: user.id },
        saved_list: { slug: request.params.slug, added: result.added, skipped: result.skipped },
      });
      return { data: result };
    },
  );
};

export default lists;
