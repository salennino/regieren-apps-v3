import type { WorkerHealth } from "@/lib/types";
import { CHAT_MODEL, CODE_MODEL, LLM_BASE_URL, LLM_KEY_CONFIGURED, LLM_OPENAI_URL, LLM_SETUP_MESSAGE, llmConnectionError, openAiHeaders } from "@/lib/llm";

export const dynamic = "force-dynamic";

function baseHealth(): WorkerHealth {
  return {
    isOnline: false,
    keyConfigured: LLM_KEY_CONFIGURED,
    providerName: "FreeLLMAPI",
    baseUrl: LLM_BASE_URL,
    codeModel: CODE_MODEL,
    chatModel: CHAT_MODEL,
    imageModels: [],
    statusText: LLM_KEY_CONFIGURED ? "Checking" : "Key required",
    latencyMs: 0,
    checkedAt: Date.now(),
  };
}

export async function GET() {
  const startedAt = Date.now();
  const health = baseHealth();
  if (!LLM_KEY_CONFIGURED) return Response.json({ ...health, errorDetail: LLM_SETUP_MESSAGE });
  try {
    const response = await fetch(`${LLM_OPENAI_URL}/models?available=true`, {
      headers: openAiHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const raw = await response.text();
    if (!response.ok) {
      return Response.json({ ...health, statusText: response.status === 401 || response.status === 403 ? "Key rejected" : `HTTP ${response.status}`, latencyMs, errorDetail: raw.slice(0, 400) || "FreeLLMAPI rejected the connection check." });
    }
    const data = JSON.parse(raw) as { data?: Array<{ id?: string; type?: string; modality?: string }> };
    const ids = (data.data ?? []).map((model) => model.id).filter((id): id is string => Boolean(id));
    return Response.json({
      ...health,
      isOnline: true,
      statusText: "Operational",
      latencyMs,
      imageModels: ids.filter((id) => /image|flux|imagen|banana|dall/i.test(id)),
      checkedAt: Date.now(),
    } satisfies WorkerHealth, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ ...health, statusText: "Unreachable", latencyMs: Math.max(1, Date.now() - startedAt), errorDetail: llmConnectionError(error) });
  }
}
