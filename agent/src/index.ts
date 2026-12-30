import { createOpenAI, type OpenAILanguageModelResponsesOptions } from "@ai-sdk/openai";
import { streamText } from "ai";
import { prepareContext } from "./context";
import { buildSystemPrompt } from "./prompt";
import { normalizeMessages, truncateMessages } from "./messages";
import { createAnswerStream, UPSTREAM_UNAVAILABLE, type AnswerStream } from "./stream";

const LOG_TTL_SECONDS = 60 * 60 * 24 * 90; // ~90 days
const LOG_ENABLE_FLAG = "true";
const DEFAULT_MODEL = "gpt-6.1-terra";

export default {
  async fetch(req: Request, env: any, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (req.method === "OPTIONS") return cors(new Response(null, { status: 204 }));
    if (pathname !== "/chat") return cors(new Response("Not found", { status: 404 }));
    if (req.method !== "POST") return cors(new Response("Use POST", { status: 405 }));

    const rateLimiters = [
      env?.IP_LIMITER_BURST,
      env?.IP_LIMITER_MINUTE,
      env?.IP_LIMITER,
    ].filter((l: any) => l?.limit);

    if (rateLimiters.length > 0) {
      const ip = req.headers.get("CF-Connecting-IP") ?? "unknown";
      for (const limiter of rateLimiters) {
        const result = await limiter.limit({ key: ip });
        if (!result.success) {
          const resetMs = Number(result.reset);
          const retryAfterSeconds = Number.isFinite(resetMs)
            ? Math.max(1, Math.ceil((resetMs - Date.now()) / 1000))
            : 60;
          const h = new Headers({ "Content-Type": "application/json" });
          if (Number.isFinite(retryAfterSeconds)) h.set("Retry-After", String(retryAfterSeconds));
          return cors(new Response(JSON.stringify({ error: "rate_limited", retry_after_seconds: retryAfterSeconds }), { status: 429, headers: h }));
        }
      }
    }

    let body: any = {};
    try { body = await req.json(); } catch {}

    const parsed = normalizeMessages(body);
    if (!parsed.ok) {
      return cors(new Response(JSON.stringify({ error: parsed.error }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      }));
    }

    const truncated = truncateMessages(parsed.messages, 20);
    if (truncated.length === 0) {
      return cors(new Response(JSON.stringify({ error: "empty_prompt" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      }));
    }

    const contextKey = env.CONTEXT_KEY ?? "diego-giorgini-y4tfirbg/latest/extraction.json";
    const envSnippetLength = Number(env.CONTEXT_SNIPPET_LENGTH);
    const contextSnippetLength = Number.isFinite(envSnippetLength) && envSnippetLength > 0 ? envSnippetLength : 500000;
    let contextSnippet: string;
    let contextVersion: string | null;
    try {
      const obj = await env.R2.get(contextKey);
      if (!obj) throw new Error("Missing bio");
      contextSnippet = prepareContext(contextKey, await obj.text(), contextSnippetLength);
      contextVersion = obj.version ?? obj.etag ?? null;
    } catch {
      // Parse errors may contain source text. Keep it out of logs and responses.
      console.error("Could not load bio", contextKey);
      return cors(Response.json({ error: UPSTREAM_UNAVAILABLE }, { status: 503 }));
    }
    const personName = env.PERSON_NAME ?? "Diego Giorgini";
    const systemPrompt = buildSystemPrompt(personName, contextSnippet);

    const envMaxTokens = Number(env.MAX_OUTPUT_TOKENS);
    const defaultMaxTokens = Number.isFinite(envMaxTokens) && envMaxTokens > 0 ? envMaxTokens : 4096;
    const requestedMaxTokens = Number(body.max_tokens);
    const maxOutputTokens = Number.isFinite(requestedMaxTokens) && requestedMaxTokens > 0
      ? Math.min(requestedMaxTokens, defaultMaxTokens)
      : defaultMaxTokens;

    const model = env.MODEL ?? DEFAULT_MODEL;
    const latestUserText = truncated[truncated.length - 1].content;
    const shouldLog = String(env.LOG_CHAT_IO ?? "").toLowerCase() === LOG_ENABLE_FLAG && !!env.LOGS_KV;

    const openai = createOpenAI({ apiKey: env.OPENAI_API_KEY });

    let answer: AnswerStream;
    try {
      const result = streamText({
        model: openai(model),
        instructions: systemPrompt,
        messages: truncated,
        maxOutputTokens,
        maxRetries: 1,
        abortSignal: req.signal,
        onError: () => {}, // createAnswerStream surfaces errors; the default handler would log them twice
        providerOptions: {
          openai: {
            reasoningEffort: "low",
            reasoningSummary: null,
            store: false, // don't keep visitors' conversations in OpenAI's response storage
          } satisfies OpenAILanguageModelResponsesOptions,
        },
      });

      answer = await createAnswerStream(result.stream, req.signal);
    } catch (error) {
      console.error("Model request failed", error);
      return cors(new Response(JSON.stringify({ error: UPSTREAM_UNAVAILABLE }), {
        status: 502,
        headers: { "Content-Type": "application/json" },
      }));
    }

    ctx.waitUntil(answer.finished.then(async (assistantText) => {
      if (!shouldLog) return;
      await logChatIo(env.LOGS_KV, {
        userText: latestUserText,
        assistantText,
        model,
        contextVersion,
        messageCount: truncated.length,
      });
    }));

    const h = new Headers();
    h.set("Content-Type", "text/event-stream; charset=utf-8");
    h.set("Cache-Control", "no-cache, no-transform");
    h.set("Connection", "keep-alive");
    return cors(new Response(answer.stream, { status: 200, headers: h }));
  },
};

function cors(res: Response) {
  const h = new Headers(res.headers);
  h.set("Access-Control-Allow-Origin", "*");
  h.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  h.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  return new Response(res.body, { status: res.status, headers: h });
}

async function logChatIo(kv: KVNamespace, data: {
  userText: string;
  assistantText: string;
  model: string;
  contextVersion: string | null;
  messageCount: number;
}) {
  const key = buildLogKey();
  const payload = {
    timestamp: new Date().toISOString(),
    userText: data.userText ?? "",
    assistantText: data.assistantText ?? "",
    model: data.model ?? "",
    contextVersion: data.contextVersion ?? undefined,
    messageCount: data.messageCount,
  };

  try {
    await kv.put(key, JSON.stringify(payload), { expirationTtl: LOG_TTL_SECONDS });
  } catch {
    // best-effort: ignore logging failures
  }
}

function buildLogKey(): string {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const hh = String(now.getUTCHours()).padStart(2, "0");
  const min = String(now.getUTCMinutes()).padStart(2, "0");
  const ss = String(now.getUTCSeconds()).padStart(2, "0");
  const uuid = crypto.randomUUID();
  return `chat:${yyyy}${mm}${dd}T${hh}${min}${ss}:${uuid}`;
}
