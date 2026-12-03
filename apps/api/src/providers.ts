/**
 * Upstream LLM calls for the inference relay, written to the official docs (docs/INFERENCE.md §5).
 * One key per provider (the Groq AUP forbids extra accounts to raise limits; Gemini limits are per project).
 * A rate-limit or any other error is thrown with the provider's status and message. Nothing falls back to another model.
 */
import { optionalEnv, type Provider } from "./config.js";

export interface LlmResult {
  provider: Provider;
  model: string;
  text: string;
  inputTokens: number;
  outputTokens: number;
  upstreamRequestId: string;
}

export class UpstreamError extends Error {
  constructor(public provider: Provider, public status: number, message: string) {
    super(`${provider} HTTP ${status}: ${message}`);
  }
}

export function providerKey(p: Provider): string | undefined {
  return optionalEnv(p === "gemini" ? "GEMINI_API_KEY" : "GROQ_API_KEY");
}

function requireKey(p: Provider): string {
  const k = providerKey(p);
  if (!k) throw new UpstreamError(p, 503, `${p === "gemini" ? "GEMINI_API_KEY" : "GROQ_API_KEY"} is not set`);
  return k;
}

async function failIfNotOk(p: Provider, res: Response): Promise<void> {
  if (res.ok) return;
  throw new UpstreamError(p, res.status, (await res.text()).slice(0, 300));
}

export async function callGemini(model: string, system: string, prompt: string, maxOutputTokens: number): Promise<LlmResult> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": requireKey("gemini") },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens, temperature: 0 },
    }),
  });
  await failIfNotOk("gemini", res);
  const j = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
    responseId?: string;
    modelVersion?: string;
  };
  const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (typeof j.usageMetadata?.promptTokenCount !== "number" || !j.responseId) throw new UpstreamError("gemini", 502, "response has no usageMetadata.promptTokenCount or responseId");
  return {
    provider: "gemini",
    model: j.modelVersion ?? model,
    text,
    inputTokens: j.usageMetadata.promptTokenCount,
    outputTokens: (j.usageMetadata.candidatesTokenCount ?? 0) + (j.usageMetadata.thoughtsTokenCount ?? 0),
    upstreamRequestId: j.responseId,
  };
}

export async function callGroq(model: string, system: string, prompt: string, maxOutputTokens: number): Promise<LlmResult> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${requireKey("groq")}` },
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
      max_completion_tokens: maxOutputTokens,
      temperature: 0,
    }),
  });
  await failIfNotOk("groq", res);
  const j = (await res.json()) as {
    id?: string;
    model?: string;
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    x_groq?: { id?: string };
  };
  if (typeof j.usage?.prompt_tokens !== "number" || typeof j.usage.completion_tokens !== "number" || !(j.x_groq?.id ?? j.id)) throw new UpstreamError("groq", 502, "response has no usage token counts or request id");
  return {
    provider: "groq",
    model: j.model ?? model,
    text: j.choices?.[0]?.message?.content ?? "",
    inputTokens: j.usage.prompt_tokens,
    outputTokens: j.usage.completion_tokens,
    upstreamRequestId: (j.x_groq?.id ?? j.id) as string,
  };
}

/** Cheap authenticated call used by /health. Returns the number of models visible to the key. */
export async function checkProvider(p: Provider): Promise<number> {
  const key = requireKey(p);
  const res = p === "gemini"
    ? await fetch("https://generativelanguage.googleapis.com/v1beta/models", { headers: { "x-goog-api-key": key } })
    : await fetch("https://api.groq.com/openai/v1/models", { headers: { authorization: `Bearer ${key}` } });
  await failIfNotOk(p, res);
  const j = (await res.json()) as { models?: unknown[]; data?: unknown[] };
  return (j.models ?? j.data ?? []).length;
}
