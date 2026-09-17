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

export function mergeSseText(currentText: string, incomingText: string): string {
  if (!incomingText) return currentText;
  if (!currentText) return incomingText;
  if (incomingText.startsWith(currentText)) return incomingText;
  if (currentText.includes(incomingText)) return currentText;

  let overlap = 0;
  const maxOverlap = Math.min(currentText.length, incomingText.length);
  for (let i = maxOverlap; i > 1; i--) {
    if (incomingText.startsWith(currentText.slice(-i))) {
      overlap = i;
      break;
    }
  }
  return `${currentText}${incomingText.slice(overlap)}`;
}
