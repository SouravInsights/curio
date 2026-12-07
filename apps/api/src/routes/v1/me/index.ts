import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { useLogger } from "evlog/fastify";
import { getProfileForLibrary, updatePublicProfile } from "@curio/core/lists/profile";
import { getShareHighlights, setShareHighlights } from "@curio/core/annotations/reader-highlights";
import { exportLibrary } from "@curio/core/documents/export";
import { authOf } from "../../../plugins/auth";
import { commonErrors } from "../../../schemas/response";

/**
 * The signed-in user, and the public half of their identity.
 *
 * The handle, the bio and the avatar look live on the library row, not the auth
 * table — better-auth owns `user`, and a reading profile is not a credential.
 * The display name does live on `user`; `updatePublicProfile` writes both in one
 * place so the route stays thin.
 */
const me: FastifyPluginAsyncTypebox = async (fastify) => {
  fastify.get(
    "/me",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["account"],
        summary: "The signed-in user",
        security: [{ bearerAuth: [] }],
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { user: identity, scope } = authOf(request);
      const [profile, shareHighlights] = await Promise.all([
        getProfileForLibrary(scope),
        getShareHighlights(scope),
      ]);
      useLogger().set({
        user: {
          id: identity.id,
          hasName: Boolean(identity.name),
          hasHandle: Boolean(profile?.handle),
        },
      });
      return {
        data: {
          id: identity.id,
          email: identity.email,
          name: identity.name,
          handle: profile?.handle ?? null,
          bio: profile?.bio ?? null,
          look: profile?.look ?? null,
          shareHighlights,
        },
      };
    },
  );

  fastify.patch(
    "/me",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["account"],
        summary: "Change the display name, the handle, the bio or the avatar",
        description:
          "The handle is unique and asked for once, at the first publish; this is " +
          "where it is changed afterwards. Unset fields are left alone. " +
          "`shareHighlights` is the other switch: it takes this reader's marks out " +
          "of every public count.",
        security: [{ bearerAuth: [] }],
        body: Type.Object({
          name: Type.Optional(Type.String({ minLength: 1, maxLength: 120 })),
          handle: Type.Optional(Type.String({ minLength: 2, maxLength: 32 })),
          bio: Type.Optional(Type.Union([Type.String({ maxLength: 280 }), Type.Null()])),
          look: Type.Optional(Type.Union([Type.Any(), Type.Null()])),
          shareHighlights: Type.Optional(Type.Boolean()),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { user: identity, scope } = authOf(request);
      const { shareHighlights: share, ...profilePatch } = request.body;
      if (share !== undefined) await setShareHighlights(scope, share);
      const result = await updatePublicProfile(
        scope,
        profilePatch as Parameters<typeof updatePublicProfile>[1],
      );
      if (!result.ok) {
        useLogger().set({ profile: { updated: false, reason: result.reason } });
        return { data: { ok: false, reason: result.reason } };
      }
      useLogger().set({ profile: { handle: result.profile.handle, updated: true } });
      return {
        data: {
          ok: true,
          id: identity.id,
          email: identity.email,
          ...result.profile,
          shareHighlights: share ?? (await getShareHighlights(scope)),
        },
      };
    },
  );

  /**
   * Everything the reader owns, as one JSON document.
   *
   * The documents carry their full markdown, so the file stands alone without
   * the server. Deleting the account is a separate call (better-auth's), and a
   * reader should be able to take their library before they take that step.
   */
  fastify.get(
    "/me/export",
    {
      preHandler: fastify.requireAuth,
      schema: {
        tags: ["account"],
        summary: "Download the library",
        security: [{ bearerAuth: [] }],
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { scope } = authOf(request);
      const data = await exportLibrary(scope);
      useLogger().set({
        export: { documents: data.documents.length, annotations: data.annotations.length },
      });
      return { data };
    },
  );
};

export default me;
