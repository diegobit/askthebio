export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export type GeminiRole = "user" | "model";

export interface GeminiContent {
  role: GeminiRole;
  parts: [{ text: string }];
}

export type NormalizeResult =
  | { ok: true; messages: ChatMessage[] }
  | { ok: false; error: "empty_prompt" | "invalid_messages" };

export function normalizeMessages(body: any): NormalizeResult {
  let rawList: any = null;
  if (Array.isArray(body?.messages) && body.messages.length > 0) {
    rawList = body.messages;
  } else if (typeof body?.prompt === "string" && body.prompt.trim().length > 0) {
    return { ok: true, messages: [{ role: "user", content: body.prompt.trim() }] };
  } else {
    return { ok: false, error: "empty_prompt" };
  }

  const messages: ChatMessage[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") {
      return { ok: false, error: "invalid_messages" };
    }
    if (item.role !== "user" && item.role !== "assistant") {
      return { ok: false, error: "invalid_messages" };
    }
    if (typeof item.content !== "string" || item.content.trim().length === 0) {
      return { ok: false, error: "invalid_messages" };
    }
    messages.push({ role: item.role, content: item.content });
  }

  if (messages[messages.length - 1].role !== "user") {
    return { ok: false, error: "invalid_messages" };
  }

  return { ok: true, messages };
}

export function truncateMessages(messages: ChatMessage[], max = 20): ChatMessage[] {
  const slice = messages.slice(-max);
  while (slice.length > 0 && slice[0].role === "assistant") {
    slice.shift();
  }
  return slice;
}

export function toGeminiContents(messages: ChatMessage[]): GeminiContent[] {
  return messages.map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.content }],
  }));
}
