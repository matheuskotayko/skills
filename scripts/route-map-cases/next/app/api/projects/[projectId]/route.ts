// expect: GET /api/projects/[projectId] open
// expect: DELETE /api/projects/[projectId] guarded
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function GET(_req: Request, { params }: { params: { projectId: string } }) {
  const project = await db.project.findUnique({ where: { id: params.projectId } });
  return Response.json(project);
}

export async function DELETE(_req: Request, { params }: { params: { projectId: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return new Response("Unauthorized", { status: 401 });
  await db.project.delete({ where: { id: params.projectId, ownerId: session.user.id } });
  return new Response(null, { status: 204 });
}
