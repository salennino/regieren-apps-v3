import { eq } from "drizzle-orm";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { getBootstrap, mapSession } from "@/db/workspace";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(await getBootstrap());
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { id?: string; title?: string; mode?: string; modelId?: string };
    const id = body.id?.trim() || crypto.randomUUID();
    const mode = ["chat", "code", "imagine"].includes(String(body.mode)) ? String(body.mode) : "chat";
    const values = {
      id,
      title: body.title?.trim().slice(0, 90) || "Untitled session",
      mode,
      modelId: body.modelId?.slice(0, 180) || "",
      previewSnippet: "New session",
    };
    const [row] = await db.insert(sessions).values(values).onConflictDoNothing().returning();
    if (row) return Response.json({ session: mapSession(row) }, { status: 201 });
    const [existing] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
    if (!existing) return Response.json({ error: "Session could not be recovered after an insert conflict" }, { status: 409 });
    return Response.json({ session: mapSession(existing) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not create session" }, { status: 400 });
  }
}

export async function DELETE() {
  await db.delete(sessions);
  return Response.json({ ok: true });
}
