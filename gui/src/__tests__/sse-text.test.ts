import { describe, expect, it } from "vitest";
import { extractErrorFromPayload, extractTextFromPayload } from "@/lib/sse-text";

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

describe("extractErrorFromPayload", () => {
  it("returns the error code of an error event", () => {
    expect(extractErrorFromPayload({ error: "upstream_unavailable" })).toBe("upstream_unavailable");
  });

  it("returns null for text events and non-objects", () => {
    expect(extractErrorFromPayload({ text: "Hello" })).toBeNull();
    expect(extractErrorFromPayload("error")).toBeNull();
    expect(extractErrorFromPayload(null)).toBeNull();
  });
});
