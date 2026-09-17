import { describe, it, expect } from "vitest";
import { ChatMessage, truncateMessages } from "@/lib/messages";

describe("gui messages helper", () => {
  it("drops oldest and trims leading assistant messages when truncating 21 messages", () => {
    const messages: ChatMessage[] = [];
    for (let i = 0; i < 21; i++) {
      messages.push({
        role: i % 2 === 0 ? "user" : "assistant",
        content: `msg-${i}`,
      });
    }

    const truncated = truncateMessages(messages, 20);
    expect(truncated).toHaveLength(19);
    expect(truncated[0]).toEqual({ role: "user", content: "msg-2" });
    expect(truncated[truncated.length - 1]).toEqual({ role: "user", content: "msg-20" });
  });

  it("returns empty array if all remaining messages are assistant", () => {
    const messages: ChatMessage[] = [
      { role: "user", content: "first" },
      { role: "assistant", content: "a1" },
      { role: "assistant", content: "a2" },
    ];
    const truncated = truncateMessages(messages, 2);
    expect(truncated).toHaveLength(0);
  });
});
