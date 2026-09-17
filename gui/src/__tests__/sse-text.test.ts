import { describe, expect, it } from "vitest";
import { extractTextFromPayload, mergeSseText } from "@/lib/sse-text";

describe("extractTextFromPayload", () => {
  it("handles string input", () => {
    expect(extractTextFromPayload("hello")).toBe("hello");
  });

  it("handles empty or nullish inputs", () => {
    expect(extractTextFromPayload(null)).toBe("");
    expect(extractTextFromPayload(undefined)).toBe("");
    expect(extractTextFromPayload({})).toBe("");
  });

  it("extracts text from Gemini candidates structure", () => {
    const payload = {
      candidates: [
        {
          content: {
            parts: [{ text: "Hello" }],
          },
        },
      ],
    };
    expect(extractTextFromPayload(payload)).toBe("Hello");
  });

  it("extracts text from delta structure", () => {
    const payload = {
      delta: {
        parts: [{ text: "world" }],
      },
    };
    expect(extractTextFromPayload(payload)).toBe("world");
  });

  it("concatenates array of text parts", () => {
    const payload = {
      parts: [{ text: "foo" }, { text: "bar" }],
    };
    expect(extractTextFromPayload(payload)).toBe("foobar");
  });
});

describe("mergeSseText", () => {
  it("returns incoming when current is empty", () => {
    expect(mergeSseText("", "Hello")).toBe("Hello");
  });

  it("returns current when incoming is empty", () => {
    expect(mergeSseText("Hello", "")).toBe("Hello");
  });

  it("handles snapshot payload starting with current text", () => {
    expect(mergeSseText("Hel", "Hello")).toBe("Hello");
  });

  it("handles delta chunks appending continuous text", () => {
    expect(mergeSseText("He", "llo")).toBe("Hello");
  });

  it("handles duplicate chunk already contained in current text", () => {
    expect(mergeSseText("Hello world", "world")).toBe("Hello world");
  });

  it("deduplicates token overlap of 1 character", () => {
    expect(mergeSseText("Hello", "o world")).toBe("Hello world");
  });

  it("deduplicates token overlap of multiple characters", () => {
    expect(mergeSseText("Hello", "lo world")).toBe("Hello world");
  });
});
