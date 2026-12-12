import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { messages, sessions } from "@/db/schema";
import { mapMessage } from "@/db/workspace";
import { RESPONSE_STYLES } from "@/lib/prompts";
import type { AssistantMode, ResponseStyle } from "@/lib/types";
import { anthropicHeaders, CHAT_MODEL, CODE_MODEL, LLM_BASE_URL, LLM_KEY_CONFIGURED, LLM_OPENAI_URL, LLM_SETUP_MESSAGE, llmConnectionError, openAiHeaders } from "@/lib/llm";
import { CHAT_TOKEN_LIMIT, CODE_TOKEN_LIMIT } from "@/lib/routing";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

interface ChatRequestBody {
  sessionId?: string;
  userMessageId?: string;
  assistantMessageId?: string;
  prompt?: string;
  mode?: AssistantMode;
  temperature?: number;
  maxTokens?: number;
  codeMaxTokens?: number;
  responseStyle?: ResponseStyle;
  userName?: string;
  attachmentName?: string;
  attachmentData?: string;
}

function extractContent(data: Record<string, unknown>): { content: string; reasoning: string } {
  if (data.type === "content_block_delta" && data.delta && typeof data.delta === "object") {
    const delta = data.delta as Record<string, unknown>;
    return {
      content: typeof delta.text === "string" ? delta.text : "",
      reasoning: typeof delta.thinking === "string" ? delta.thinking : "",
    };
  }
  const choices = Array.isArray(data.choices) ? data.choices : [];
  const choice = choices[0] && typeof choices[0] === "object" ? choices[0] as Record<string, unknown> : {};
  const deltaSource = choice.delta && typeof choice.delta === "object" ? choice.delta : choice.message && typeof choice.message === "object" ? choice.message : choice;
  const delta = deltaSource as Record<string, unknown>;
  const rawContent = delta.content ?? delta.text ?? data.content ?? data.response ?? "";
  const content = typeof rawContent === "string" ? rawContent : Array.isArray(rawContent)
    ? rawContent.map((part) => part && typeof part === "object" && typeof (part as Record<string, unknown>).text === "string" ? (part as Record<string, string>).text : "").join("")
    : "";
  const rawReasoning = delta.reasoning_content ?? delta.reasoning ?? delta.thinking ?? "";
  return { content, reasoning: typeof rawReasoning === "string" ? rawReasoning : "" };
}

function errorText(raw: string, fallback: string): string {
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    const error = data.error;
    if (typeof error === "string") return error;
    if (error && typeof error === "object" && typeof (error as Record<string, unknown>).message === "string") return (error as Record<string, string>).message;
    if (typeof data.message === "string") return data.message;
  } catch {
    if (raw.trim()) return raw.slice(0, 500);
  }
  return fallback;
}

export async function POST(request: Request) {
  let body: ChatRequestBody;
  try {
    body = await request.json() as ChatRequestBody;
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const prompt = body.prompt?.trim() || (body.attachmentData ? "Analyze this attached image." : "");
  const sessionId = body.sessionId?.trim() || crypto.randomUUID();
  const userMessageId = body.userMessageId?.trim() || crypto.randomUUID();
  const assistantMessageId = body.assistantMessageId?.trim() || crypto.randomUUID();
  const mode: AssistantMode = body.mode === "code" ? "code" : "chat";
  const model = mode === "code" ? CODE_MODEL : CHAT_MODEL;
  const outputLimit = mode === "code"
    ? Math.min(CODE_TOKEN_LIMIT, Math.max(1000, Math.round(Number(body.codeMaxTokens ?? CODE_TOKEN_LIMIT))))
    : Math.min(CHAT_TOKEN_LIMIT, Math.max(256, Math.round(Number(body.maxTokens ?? 2048))));
  const style: ResponseStyle = body.responseStyle === "precise" || body.responseStyle === "creative" ? body.responseStyle : "balanced";
  if (!prompt) return Response.json({ error: "Enter a prompt before sending." }, { status: 400 });
  if (body.attachmentData && (!body.attachmentData.startsWith("data:image/") || body.attachmentData.length > 8_000_000)) {
    return Response.json({ error: "Attachments must be images smaller than about 6 MB." }, { status: 400 });
  }

  await db.insert(sessions).values({
    id: sessionId,
    title: prompt.replace(/\s+/g, " ").slice(0, 64),
    mode,
    modelId: model,
    previewSnippet: prompt.slice(0, 180),
  }).onConflictDoUpdate({
    target: sessions.id,
    set: { mode, modelId: model, previewSnippet: prompt.slice(0, 180), updatedAt: new Date() },
  });

  const history = await db.select().from(messages).where(eq(messages.sessionId, sessionId)).orderBy(desc(messages.createdAt)).limit(18);
  await db.insert(messages).values({
    id: userMessageId,
    sessionId,
    role: "user",
    mode,
    content: prompt,
    modelId: model,
    attachmentName: body.attachmentName?.slice(0, 180) || null,
    attachmentData: body.attachmentData || null,
  }).onConflictDoNothing();
  if (!LLM_KEY_CONFIGURED) {
    const [saved] = await db.insert(messages).values({ id: assistantMessageId, sessionId, role: "assistant", mode, content: LLM_SETUP_MESSAGE, modelId: model, isError: true }).onConflictDoNothing().returning();
    return Response.json({ error: LLM_SETUP_MESSAGE, message: saved ? mapMessage(saved) : null }, { status: 503 });
  }

  const systemDirective = mode === "code"
    ? "You are Regieren Code, a senior software engineer working through a Claude Code-compatible gateway. Reason through architecture and edge cases, provide complete runnable implementations, and never invent APIs. For web prototypes, return one complete fenced html artifact that can run without a build step."
    : "You are Regieren, a thoughtful general AI assistant. Use clear Markdown, be direct about uncertainty, and never fabricate sources or capabilities.";
  const systemPrompt = `${systemDirective}\n${RESPONSE_STYLES[style].directive}${body.userName?.trim() ? `\nAddress the user as ${body.userName.trim().slice(0, 60)} when natural.` : ""}`;
  const conversationMessages: Record<string, unknown>[] = history.reverse()
    .filter((message) => !message.isError && message.content)
    .map((message) => ({ role: message.role, content: message.content }));
  let currentContent: unknown = prompt;
  if (body.attachmentData) {
    if (mode === "code") {
      const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/.exec(body.attachmentData);
      if (!match) return Response.json({ error: "Claude Code attachments must be base64 PNG, JPEG, WebP, or GIF images." }, { status: 400 });
      currentContent = [
        { type: "text", text: prompt },
        { type: "image", source: { type: "base64", media_type: match[1], data: match[2] } },
      ];
    } else {
      currentContent = [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: body.attachmentData } },
      ];
    }
  }
  conversationMessages.push({ role: "user", content: currentContent });
  const payloadMessages: Record<string, unknown>[] = mode === "code"
    ? conversationMessages
    : [{ role: "system", content: systemPrompt }, ...conversationMessages];

  let upstream: Response;
  try {
    const headers = mode === "code" ? anthropicHeaders() : openAiHeaders();
    const payload = mode === "code" ? {
      model,
      system: systemPrompt,
      messages: payloadMessages,
      stream: true,
      temperature: Math.min(1, Math.max(0, Number(body.temperature ?? 0.7))),
      max_tokens: outputLimit,
    } : {
      model,
      messages: payloadMessages,
      stream: true,
      temperature: Math.min(1.5, Math.max(0, Number(body.temperature ?? 0.7))),
      max_tokens: outputLimit,
    };
    upstream = await fetch(mode === "code" ? `${LLM_BASE_URL}/v1/messages` : `${LLM_OPENAI_URL}/chat/completions`, {
      method: "POST",
      headers: { ...headers, "X-Session-Id": sessionId },
      body: JSON.stringify(payload),
      signal: request.signal,
      cache: "no-store",
    });
  } catch (error) {
    const detail = llmConnectionError(error);
    const [saved] = await db.insert(messages).values({ id: assistantMessageId, sessionId, role: "assistant", mode, content: detail, modelId: model, isError: true }).onConflictDoNothing().returning();
    return Response.json({ error: detail, message: saved ? mapMessage(saved) : null }, { status: 502 });
  }

  if (!upstream.ok) {
    const detail = errorText(await upstream.text(), `FreeLLMAPI returned HTTP ${upstream.status}. Verify the local gateway, route mapping, and provider quota.`);
    const [saved] = await db.insert(messages).values({ id: assistantMessageId, sessionId, role: "assistant", mode, content: detail, modelId: model, isError: true }).onConflictDoNothing().returning();
    return Response.json({ error: detail, message: saved ? mapMessage(saved) : null }, { status: upstream.status });
  }

  const encoder = new TextEncoder();
  const provider = upstream.headers.get("x-routed-via") || upstream.headers.get("x-provider") || "FreeLLMAPI";
  const resolvedModel = upstream.headers.get("x-model") || model;
  const modelLabel = `${resolvedModel} · ${provider}`;
  let fullContent = "";
  let fullReasoning = "";
  let saved = false;
  let closed = false;

  const persistAssistant = async (isError = false) => {
    if (saved) return null;
    saved = true;
    const content = fullContent || (isError ? "The response ended before any content was returned. Please retry or choose another model." : "");
    if (!content && !fullReasoning) return null;
    const [row] = await db.insert(messages).values({
      id: assistantMessageId,
      sessionId,
      role: "assistant",
      mode,
      content,
      reasoning: fullReasoning,
      modelId: modelLabel,
      isError,
    }).onConflictDoUpdate({ target: messages.id, set: { content, reasoning: fullReasoning, isError, modelId: modelLabel } }).returning();
    if (row) {
      await db.update(sessions).set({ previewSnippet: (content || fullReasoning).replace(/```[\s\S]*?```/g, "[code]").slice(0, 180), updatedAt: new Date(), modelId: resolvedModel }).where(eq(sessions.id, sessionId));
    }
    return row ? mapMessage(row) : null;
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: Record<string, unknown>) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)); } catch { closed = true; }
      };
      send({ type: "meta", sessionId, userMessageId, assistantMessageId, model: modelLabel });
      try {
        const contentType = upstream.headers.get("content-type")?.toLowerCase() || "";
        if (contentType.includes("application/json") && !contentType.includes("text/event-stream")) {
          const raw = await upstream.text();
          const data = JSON.parse(raw) as Record<string, unknown>;
          if (data.error) throw new Error(errorText(raw, "FreeLLMAPI returned an error."));
          const delta = extractContent(data);
          fullContent += delta.content;
          fullReasoning += delta.reasoning;
          if (delta.content || delta.reasoning) send({ type: "delta", ...delta });
        } else {
          if (!upstream.body) throw new Error("FreeLLMAPI returned an empty stream.");
          const reader = upstream.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let reachedDone = false;
          const consumeLine = (line: string) => {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) return;
            const raw = trimmed.slice(5).trim();
            if (!raw || raw.startsWith(":")) return;
            if (raw === "[DONE]") { reachedDone = true; return; }
            try {
              const data = JSON.parse(raw) as Record<string, unknown>;
              if (data.error) throw new Error(errorText(raw, "FreeLLMAPI returned an error."));
              const delta = extractContent(data);
              if (delta.content || delta.reasoning) {
                fullContent += delta.content;
                fullReasoning += delta.reasoning;
                send({ type: "delta", ...delta });
              }
            } catch (error) {
              if (!(error instanceof SyntaxError)) throw error;
            }
          };
          while (!reachedDone) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() || "";
            for (const line of lines) {
              consumeLine(line);
              if (reachedDone) break;
            }
          }
          if (!reachedDone && buffer.trim()) consumeLine(buffer);
        }
        const isError = !fullContent && !fullReasoning;
        const finalMessage = await persistAssistant(isError);
        send({ type: isError ? "error" : "done", error: isError ? "No response content was returned. Please retry or switch models." : undefined, message: finalMessage });
      } catch (error) {
        const aborted = request.signal.aborted || (error instanceof Error && error.name === "AbortError");
        const finalMessage = await persistAssistant(!fullContent);
        send({ type: "error", error: aborted ? "Generation stopped. Partial output was saved." : error instanceof Error ? error.message : "The streaming connection was interrupted.", message: finalMessage, stopped: aborted });
      } finally {
        if (!closed) {
          closed = true;
          try { controller.close(); } catch { /* already closed by the client */ }
        }
      }
    },
    async cancel() {
      closed = true;
      try { await upstream.body?.cancel(); } catch { /* upstream already closed */ }
      if (!saved && (fullContent || fullReasoning)) await persistAssistant(false);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      "X-Session-Id": sessionId,
      "X-Assistant-Message-Id": assistantMessageId,
    },
  });
}
