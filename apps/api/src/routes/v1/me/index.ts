import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";
import { useLogger } from "evlog/fastify";
import { getProfileForLibrary, updatePublicProfile } from "@curio/core/services/lists";
import { exportLibrary } from "@curio/core/services/library";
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
      const profile = await getProfileForLibrary(scope);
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
          "where it is changed afterwards. Unset fields are left alone.",
        security: [{ bearerAuth: [] }],
        body: Type.Object({
          name: Type.Optional(Type.String({ minLength: 1, maxLength: 120 })),
          handle: Type.Optional(Type.String({ minLength: 2, maxLength: 32 })),
          bio: Type.Optional(Type.Union([Type.String({ maxLength: 280 }), Type.Null()])),
          look: Type.Optional(Type.Union([Type.Any(), Type.Null()])),
        }),
        response: { ...commonErrors, 200: Type.Any() },
      },
    },
    async (request) => {
      const { user: identity, scope } = authOf(request);
      const result = await updatePublicProfile(
        scope,
        request.body as Parameters<typeof updatePublicProfile>[1],
      );
      if (!result.ok) {
        useLogger().set({ profile: { updated: false, reason: result.reason } });
        return { data: { ok: false, reason: result.reason } };
      }
      useLogger().set({ profile: { handle: result.profile.handle, updated: true } });
      return {
        data: { ok: true, id: identity.id, email: identity.email, ...result.profile },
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
