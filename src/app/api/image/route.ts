import { eq } from "drizzle-orm";
import { db } from "@/db";
import { messages, sessions } from "@/db/schema";
import { mapMessage } from "@/db/workspace";
import { IMAGE_MODEL, LLM_KEY_CONFIGURED, LLM_OPENAI_URL, LLM_SETUP_MESSAGE, llmConnectionError, openAiHeaders } from "@/lib/llm";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function gatewayError(raw: string, fallback: string) {
  try {
    const data = JSON.parse(raw) as { error?: string | { message?: string }; message?: string };
    if (typeof data.error === "string") return data.error;
    if (typeof data.error === "object" && data.error?.message) return data.error.message;
    return data.message || fallback;
  } catch {
    return raw.slice(0, 400) || fallback;
  }
}

function mimeFromBytes(bytes: Buffer): string {
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes.length > 12 && bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (bytes.length > 6 && bytes.subarray(0, 3).toString() === "GIF") return "image/gif";
  return "image/png";
}

const sizeForRatio: Record<string, string> = {
  "1:1": "1024x1024",
  "16:9": "1536x1024",
  "9:16": "1024x1536",
  "4:3": "1152x864",
  "3:4": "864x1152",
};

export async function POST(request: Request) {
  try {
    const body = await request.json() as {
      prompt?: string; sessionId?: string; userMessageId?: string; assistantMessageId?: string;
      aspectRatio?: string; refine?: boolean;
    };
    const prompt = body.prompt?.trim();
    if (!prompt) return Response.json({ error: "Describe the image you want to generate." }, { status: 400 });
    const sessionId = body.sessionId || crypto.randomUUID();
    const userMessageId = body.userMessageId || crypto.randomUUID();
    const assistantMessageId = body.assistantMessageId || crypto.randomUUID();
    const aspectRatio = Object.hasOwn(sizeForRatio, String(body.aspectRatio)) ? String(body.aspectRatio) : "1:1";
    const refine = body.refine !== false;
    await db.insert(sessions).values({ id: sessionId, title: prompt.slice(0, 64), mode: "imagine", modelId: `FreeLLMAPI · ${aspectRatio}`, previewSnippet: prompt.slice(0, 180) })
      .onConflictDoUpdate({ target: sessions.id, set: { mode: "imagine", modelId: `FreeLLMAPI · ${aspectRatio}`, previewSnippet: prompt.slice(0, 180), updatedAt: new Date() } });
    await db.insert(messages).values({ id: userMessageId, sessionId, role: "user", mode: "imagine", content: prompt, modelId: `${aspectRatio} · ${refine ? "Refined" : "Direct"}` }).onConflictDoNothing();

    const saveError = async (detail: string, status = 502) => {
      const [row] = await db.insert(messages).values({ id: assistantMessageId, sessionId, role: "assistant", mode: "imagine", content: detail, modelId: "FreeLLMAPI Image Studio", isError: true }).onConflictDoNothing().returning();
      return Response.json({ error: detail, message: row ? mapMessage(row) : null }, { status });
    };

    if (!LLM_KEY_CONFIGURED) return saveError(LLM_SETUP_MESSAGE, 503);

    let renderedPrompt = prompt;
    try {
      if (refine) {
        const refinement = await fetch(`${LLM_OPENAI_URL}/chat/completions`, {
          method: "POST",
          headers: { ...openAiHeaders(), "X-Session-Id": sessionId },
          body: JSON.stringify({
            model: "auto",
            stream: false,
            temperature: 0.7,
            max_tokens: 500,
            messages: [
              { role: "system", content: "You are an image art director. Rewrite the user's idea as one detailed generation prompt covering subject, composition, lighting, materials, lens or medium, color palette, and exclusions. Return only the prompt, without Markdown or commentary. Never add text or logos unless explicitly requested." },
              { role: "user", content: prompt },
            ],
          }),
          signal: request.signal,
          cache: "no-store",
        });
        if (!refinement.ok) return saveError(gatewayError(await refinement.text(), `Prompt refinement returned HTTP ${refinement.status}. Disable refinement to send the prompt directly.`), refinement.status);
        const result = await refinement.json() as { choices?: Array<{ message?: { content?: string } }> };
        const refined = result.choices?.[0]?.message?.content?.trim();
        if (!refined) return saveError("Prompt refinement returned no prompt. Disable refinement or try again.");
        renderedPrompt = refined.slice(0, 8000);
      }

      const response = await fetch(`${LLM_OPENAI_URL}/images/generations`, {
        method: "POST",
        headers: { ...openAiHeaders(), "X-Session-Id": sessionId },
        body: JSON.stringify({ model: IMAGE_MODEL, prompt: renderedPrompt, n: 1, size: sizeForRatio[aspectRatio], response_format: "b64_json" }),
        signal: request.signal,
        cache: "no-store",
      });
      if (!response.ok) return saveError(gatewayError(await response.text(), `FreeLLMAPI image generation returned HTTP ${response.status}. Enable an image model in the local gateway.`), response.status);
      const result = await response.json() as { data?: Array<{ b64_json?: string; url?: string }> };
      const item = result.data?.[0];
      let image = "";
      if (item?.b64_json) {
        const bytes = Buffer.from(item.b64_json, "base64");
        if (bytes.length > 20_000_000) return saveError("The generated image is too large to save in this workspace.");
        image = `data:${mimeFromBytes(bytes)};base64,${bytes.toString("base64")}`;
      } else if (item?.url?.startsWith("data:image/")) {
        image = item.url;
      } else if (item?.url?.startsWith("https://")) {
        const download = await fetch(item.url, { signal: request.signal, cache: "no-store" });
        if (!download.ok) return saveError("The image was generated but its provider URL could not be downloaded.");
        const bytes = Buffer.from(await download.arrayBuffer());
        if (bytes.length > 20_000_000) return saveError("The generated image is too large to save in this workspace.");
        image = `data:${mimeFromBytes(bytes)};base64,${bytes.toString("base64")}`;
      }
      if (!image) return saveError("FreeLLMAPI returned no image data. Enable an image-capable model and try again.");
      const routed = response.headers.get("x-routed-via") || IMAGE_MODEL;
      const modelLabel = `FreeLLMAPI · ${routed}`;
      const content = `Generated · ${aspectRatio} · ${sizeForRatio[aspectRatio]}${refine ? `\n\nRefined prompt: ${renderedPrompt}` : ""}`;
      const [row] = await db.insert(messages).values({
        id: assistantMessageId,
        sessionId,
        role: "assistant",
        mode: "imagine",
        content,
        modelId: modelLabel,
        generatedImage: image,
      }).returning();
      await db.update(sessions).set({ modelId: modelLabel, previewSnippet: `Generated ${aspectRatio} image`, updatedAt: new Date() }).where(eq(sessions.id, sessionId));
      return Response.json({ message: mapMessage(row), sessionId, userMessageId });
    } catch (error) {
      return saveError(llmConnectionError(error));
    }
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Image generation failed" }, { status: 500 });
  }
}
