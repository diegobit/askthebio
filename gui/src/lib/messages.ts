export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export function truncateMessages(messages: ChatMessage[], max = 20): ChatMessage[] {
  const slice = messages.slice(-max);
  while (slice.length > 0 && slice[0].role === "assistant") {
    slice.shift();
  }
  return slice;
}
