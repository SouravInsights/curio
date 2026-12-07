import multipart from "@fastify/multipart";
import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";

/**
 * File uploads, one file per request.
 *
 * A book is the only thing posted as a file, and a whole book is bigger than a
 * JSON body: 50MB covers an illustrated EPUB and stays well inside a Cloud Run
 * instance. This sets the ceiling only; the route names the field it reads.
 */
export default fp(
  async (fastify: FastifyInstance) => {
    await fastify.register(multipart, {
      limits: { files: 1, fileSize: 50 * 1024 * 1024 },
    });
  },
  { name: "multipart" },
);
