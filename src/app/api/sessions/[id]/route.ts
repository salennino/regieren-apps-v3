import { eq } from "drizzle-orm";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { getSessionMessages, mapSession } from "@/db/workspace";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const rows = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
  if (!rows[0]) return Response.json({ error: "Session not found" }, { status: 404 });
  return Response.json({ session: mapSession(rows[0]), messages: await getSessionMessages(id) });
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await request.json() as { title?: string; pinned?: boolean; mode?: string };
    const updates: Partial<typeof sessions.$inferInsert> = { updatedAt: new Date() };
    if (typeof body.title === "string" && body.title.trim()) updates.title = body.title.trim().slice(0, 90);
    if (typeof body.pinned === "boolean") updates.pinned = body.pinned;
    if (["chat", "code", "imagine"].includes(String(body.mode))) updates.mode = String(body.mode);
    const [row] = await db.update(sessions).set(updates).where(eq(sessions.id, id)).returning();
    if (!row) return Response.json({ error: "Session not found" }, { status: 404 });
    return Response.json({ session: mapSession(row) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not update session" }, { status: 400 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  await db.delete(sessions).where(eq(sessions.id, id));
  return Response.json({ ok: true });
}
