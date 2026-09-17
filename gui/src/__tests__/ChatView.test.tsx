import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ChatView from "@/components/ChatView";
import { appConfig } from "@/lib/app-config";

function sseResponse(chunks: string[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

describe("ChatView", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    globalThis.fetch = vi.fn();
  });

  it("renders persona heading by default", () => {
    render(<ChatView />);
    expect(screen.getByRole("heading", { level: 2, name: appConfig.personaName })).toBeInTheDocument();
  });

  it("submits prompt on Enter and calls fetch with POST and trimmed prompt JSON", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      sseResponse(["data: [DONE]\n\n"])
    );

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "  Tell me about your background  " } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(1);
    });
    const [calledUrl, calledInit] = vi.mocked(fetch).mock.calls[0];

    expect(String(calledUrl)).toMatch(/\/chat$/);
    expect(calledInit?.method).toBe("POST");
    expect(JSON.parse(String(calledInit?.body))).toEqual({
      prompt: "Tell me about your background",
    });

    await waitFor(() => {
      expect(input).not.toBeDisabled();
    });
  });

  it("does not call fetch on empty or whitespace submit", () => {
    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(fetch).not.toHaveBeenCalled();
  });

  it("renders snapshot chunks Hel then Hello as single Hello, not HelHello", async () => {
    const chunk1 = JSON.stringify({
      candidates: [{ content: { parts: [{ text: "Hel" }] } }],
    });
    const chunk2 = JSON.stringify({
      candidates: [{ content: { parts: [{ text: "Hello" }] } }],
    });

    vi.mocked(fetch).mockResolvedValueOnce(
      sseResponse([`data: ${chunk1}\n\n`, `data: ${chunk2}\n\n`, "data: [DONE]\n\n"])
    );

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "Hi" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      const response = screen.getByTestId("chat-response");
      expect(response).toHaveTextContent(/^Hello$/);
      expect(response).not.toHaveTextContent("HelHello");
    });
  });

  it("renders delta chunks He + llo as Hello", async () => {
    const chunk1 = JSON.stringify({
      candidates: [{ content: { parts: [{ text: "He" }] } }],
    });
    const chunk2 = JSON.stringify({
      candidates: [{ content: { parts: [{ text: "llo" }] } }],
    });

    vi.mocked(fetch).mockResolvedValueOnce(
      sseResponse([`data: ${chunk1}\n\n`, `data: ${chunk2}\n\n`, "data: [DONE]\n\n"])
    );

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "Hi" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      const response = screen.getByTestId("chat-response");
      expect(response).toHaveTextContent(/^Hello$/);
    });
  });

  it("stops reading when [DONE] is encountered", async () => {
    const chunk1 = JSON.stringify({
      candidates: [{ content: { parts: [{ text: "Hello" }] } }],
    });
    const chunkAfterDone = JSON.stringify({
      candidates: [{ content: { parts: [{ text: " should not appear" }] } }],
    });

    vi.mocked(fetch).mockResolvedValueOnce(
      sseResponse([
        `data: ${chunk1}\n\n`,
        "data: [DONE]\n\n",
        `data: ${chunkAfterDone}\n\n`,
      ])
    );

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "Hi" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      const response = screen.getByTestId("chat-response");
      expect(response).toHaveTextContent(/^Hello$/);
      expect(response).not.toHaveTextContent("should not appear");
    });
  });

  it("shows friendly rate limit message on 429 response", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "rate_limited" }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      })
    );

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "Tell me about Diego" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(screen.getByTestId("chat-error")).toHaveTextContent(
        "Oops! You've hit the rate limit. Please wait a bit... don't make me poor 🥺"
      );
    });
  });

  it("shows failure message without blanking the page on generic non-OK response", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response("Internal Server Error", {
        status: 500,
        headers: { "Content-Type": "text/plain" },
      })
    );

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "Tell me about Diego" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(screen.getByTestId("chat-error")).toHaveTextContent("Internal Server Error");
    });

    expect(screen.getByRole("heading", { level: 2, name: appConfig.personaName })).toBeInTheDocument();
    expect(screen.getByTestId("prompt-input")).toBeInTheDocument();
  });

  it("does not set an error when aborted on unmount", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let rejectFetch: ((err: unknown) => void) | undefined;
    const fetchPromise = new Promise((_resolve, reject) => {
      rejectFetch = reject;
    });

    vi.mocked(fetch).mockImplementationOnce((_url, init) => {
      init?.signal?.addEventListener("abort", () => {
        rejectFetch?.(new DOMException("The user aborted a request.", "AbortError"));
      });
      return fetchPromise as Promise<Response>;
    });

    const { unmount } = render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "Tell me about Diego" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(fetch).toHaveBeenCalledTimes(1);

    unmount();

    await expect(fetchPromise).rejects.toThrow("The user aborted a request.");
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });
});
