export function extractTextFromPayload(payload: unknown): string {
  if (!payload) return "";

  if (typeof payload === "string") {
    return payload;
  }

  if (Array.isArray(payload)) {
    return payload.map(extractTextFromPayload).join("");
  }

  if (typeof payload === "object") {
    const record = payload as Record<string, unknown>;

    if (typeof record.text === "string") {
      return record.text;
    }

    if (Array.isArray(record.parts)) {
      return record.parts.map(extractTextFromPayload).join("");
    }

    if (record.content) {
      return extractTextFromPayload(record.content);
    }

    if (Array.isArray(record.candidates)) {
      return record.candidates.map(extractTextFromPayload).join("");
    }

    if (record.delta) {
      return extractTextFromPayload(record.delta);
    }
  }

  return "";
}

export function extractErrorFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const { error } = payload as Record<string, unknown>;
  return typeof error === "string" && error ? error : null;
}
