import { eq } from "drizzle-orm";
import { db } from "@/db";
import { workspaceSettings } from "@/db/schema";
import { ensureSettings, SETTINGS_ID } from "@/db/workspace";

export async function PATCH(request: Request) {
  try {
    await ensureSettings();
    const body = await request.json() as Record<string, unknown>;
    const updates: Partial<typeof workspaceSettings.$inferInsert> = { updatedAt: new Date() };
    if (typeof body.userName === "string") updates.userName = body.userName.trim().slice(0, 60);
    if (["precise", "balanced", "creative"].includes(String(body.responseStyle))) updates.responseStyle = String(body.responseStyle);
    if (["chat", "code", "imagine"].includes(String(body.activeMode))) updates.activeMode = String(body.activeMode);
    if (typeof body.selectedModelId === "string" && body.selectedModelId.trim()) updates.selectedModelId = body.selectedModelId.trim().slice(0, 180);
    if (typeof body.temperature === "number" && Number.isFinite(body.temperature)) updates.temperature = Math.min(1.5, Math.max(0, body.temperature));
    if (typeof body.maxTokens === "number" && Number.isFinite(body.maxTokens)) updates.maxTokens = Math.round(Math.min(8192, Math.max(256, body.maxTokens)));
    if (typeof body.codeMaxTokens === "number" && Number.isFinite(body.codeMaxTokens)) updates.codeMaxTokens = Math.round(Math.min(100000, Math.max(1000, body.codeMaxTokens)));
    if (["1:1", "16:9", "9:16", "4:3", "3:4"].includes(String(body.aspectRatio))) updates.aspectRatio = String(body.aspectRatio);
    if (typeof body.refineImagePrompt === "boolean") updates.refineImagePrompt = body.refineImagePrompt;
    if (["carbon", "paper"].includes(String(body.theme))) updates.theme = String(body.theme);
    await db.update(workspaceSettings).set(updates).where(eq(workspaceSettings.id, SETTINGS_ID));
    return Response.json({ settings: await ensureSettings() });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not save settings" }, { status: 400 });
  }
}
