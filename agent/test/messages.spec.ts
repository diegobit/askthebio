import { describe, it, expect } from "vitest";
import {
  normalizeMessages,
  truncateMessages,
  toGeminiContents,
  ChatMessage,
} from "../src/messages";

describe("messages module", () => {
  describe("normalizeMessages", () => {
    it("accepts valid messages array ending in user", () => {
      const res = normalizeMessages({
        messages: [
          { role: "user", content: "hello" },
          { role: "assistant", content: "hi there" },
          { role: "user", content: "how are you?" },
        ],
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.messages).toHaveLength(3);
        expect(res.messages[2].content).toBe("how are you?");
      }
    });

    it("falls back to prompt string as a single user message", () => {
      const res = normalizeMessages({ prompt: "Who is Diego?" });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.messages).toEqual([{ role: "user", content: "Who is Diego?" }]);
      }
    });

    it("rejects empty body, empty prompt, or empty messages array with empty_prompt", () => {
      expect(normalizeMessages({})).toEqual({ ok: false, error: "empty_prompt" });
      expect(normalizeMessages({ prompt: "" })).toEqual({ ok: false, error: "empty_prompt" });
      expect(normalizeMessages({ prompt: "   " })).toEqual({ ok: false, error: "empty_prompt" });
      expect(normalizeMessages({ messages: [] })).toEqual({ ok: false, error: "empty_prompt" });
      expect(normalizeMessages(null)).toEqual({ ok: false, error: "empty_prompt" });
    });

    it("rejects array with assistant as last message with invalid_messages", () => {
      const res = normalizeMessages({
        messages: [{ role: "assistant", content: "x" }],
      });
      expect(res).toEqual({ ok: false, error: "invalid_messages" });
    });

    it("rejects array with empty or whitespace message content with invalid_messages", () => {
      expect(
        normalizeMessages({
          messages: [{ role: "user", content: "" }],
        })
      ).toEqual({ ok: false, error: "invalid_messages" });

      expect(
        normalizeMessages({
          messages: [
            { role: "user", content: "hello" },
            { role: "assistant", content: "   " },
            { role: "user", content: "world" },
          ],
        })
      ).toEqual({ ok: false, error: "invalid_messages" });
    });

    it("rejects invalid roles with invalid_messages", () => {
      expect(
        normalizeMessages({
          messages: [{ role: "system", content: "hello" }],
        })
      ).toEqual({ ok: false, error: "invalid_messages" });
    });
  });

  describe("truncateMessages", () => {
    it("drops oldest and trims leading assistant messages when truncating 21 messages", () => {
      const messages: ChatMessage[] = [];
      for (let i = 0; i < 21; i++) {
        messages.push({
          role: i % 2 === 0 ? "user" : "assistant",
          content: `msg-${i}`,
        });
      }
      expect(messages[0].role).toBe("user");
      expect(messages[1].role).toBe("assistant");
      expect(messages[20].role).toBe("user");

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

  describe("toGeminiContents", () => {
    it("maps user to user and assistant to model with parts", () => {
      const contents = toGeminiContents([
        { role: "user", content: "u1" },
        { role: "assistant", content: "a1" },
        { role: "user", content: "u2" },
      ]);
      expect(contents).toEqual([
        { role: "user", parts: [{ text: "u1" }] },
        { role: "model", parts: [{ text: "a1" }] },
        { role: "user", parts: [{ text: "u2" }] },
      ]);
    });
  });
});
