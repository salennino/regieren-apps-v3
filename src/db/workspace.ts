import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { messages, sessions, workspaceSettings } from "@/db/schema";
import type { AssistantMode, BootstrapData, ChatMessage, ResponseStyle, SessionSummary, ThemeName, WorkspaceSettings } from "@/lib/types";

const SETTINGS_ID = "default";

function asMode(value: string): AssistantMode {
  return value === "code" || value === "imagine" ? value : "chat";
}

function asStyle(value: string): ResponseStyle {
  return value === "precise" || value === "creative" ? value : "balanced";
}

function asTheme(value: string): ThemeName {
  return value === "paper" ? "paper" : "carbon";
}

export function mapSession(row: typeof sessions.$inferSelect): SessionSummary {
  return {
    id: row.id,
    title: row.title,
    mode: asMode(row.mode),
    modelId: row.modelId,
    previewSnippet: row.previewSnippet,
    pinned: row.pinned,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapMessage(row: typeof messages.$inferSelect): ChatMessage {
  return {
    id: row.id,
    sessionId: row.sessionId,
    role: row.role === "user" ? "user" : "assistant",
    mode: asMode(row.mode),
    content: row.content,
    reasoning: row.reasoning,
    modelId: row.modelId,
    attachmentName: row.attachmentName,
    attachmentData: row.attachmentData,
    generatedImage: row.generatedImage,
    isError: row.isError,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function ensureSettings(): Promise<WorkspaceSettings> {
  const existing = await db.select().from(workspaceSettings).where(eq(workspaceSettings.id, SETTINGS_ID)).limit(1);
  const row = existing[0] ?? (await db.insert(workspaceSettings).values({ id: SETTINGS_ID }).returning())[0];
  return {
    userName: row.userName,
    responseStyle: asStyle(row.responseStyle),
    activeMode: asMode(row.activeMode),
    selectedModelId: row.selectedModelId.startsWith("openrouter/") ? "auto" : row.selectedModelId,
    temperature: row.temperature,
    maxTokens: row.maxTokens,
    codeMaxTokens: row.codeMaxTokens,
    aspectRatio: row.aspectRatio,
    refineImagePrompt: row.refineImagePrompt,
    theme: asTheme(row.theme),
  };
}

export async function getBootstrap(): Promise<BootstrapData> {
  const [settings, sessionRows] = await Promise.all([
    ensureSettings(),
    db.select().from(sessions).orderBy(desc(sessions.pinned), desc(sessions.updatedAt)).limit(100),
  ]);
  return { settings, sessions: sessionRows.map(mapSession) };
}

export async function getSessionMessages(sessionId: string): Promise<ChatMessage[]> {
  const rows = await db.select().from(messages).where(eq(messages.sessionId, sessionId)).orderBy(asc(messages.createdAt));
  return rows.map(mapMessage);
}

export { SETTINGS_ID };
