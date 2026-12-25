// expect: GET /users guarded
// expect: GET /users/:id open
// expect: DELETE /users/:id guarded
// expect: PUT /users/:id/password guarded
export default async function users(fastify) {
  fastify.get("/users", { onRequest: [fastify.authenticate] }, async () => fastify.db.users.all());

  fastify.get("/users/:id", async (request) => fastify.db.users.get(request.params.id));

  fastify.route({
    method: "DELETE",
    url: "/users/:id",
    preHandler: fastify.auth([fastify.verifyJWT, fastify.verifyAdmin]),
    handler: async (request) => fastify.db.users.delete(request.params.id),
  });

  fastify.put("/users/:id/password", { preValidation: [fastify.authenticate] }, changePassword);
}
