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

  it("renders round send button with data-testid send and aria-label Send", () => {
    render(<ChatView />);
    const sendButton = screen.getByTestId("send");
    expect(sendButton).toBeInTheDocument();
    expect(sendButton).toHaveAttribute("aria-label", "Send");
    expect(sendButton).toHaveAttribute("type", "submit");
  });

  it("disables send button when input is empty or whitespace", () => {
    render(<ChatView />);
    const sendButton = screen.getByTestId("send");
    const input = screen.getByTestId("prompt-input");

    expect(sendButton).toBeDisabled();

    fireEvent.change(input, { target: { value: "   " } });
    expect(sendButton).toBeDisabled();

    fireEvent.change(input, { target: { value: "Hello" } });
    expect(sendButton).not.toBeDisabled();

    fireEvent.change(input, { target: { value: "" } });
    expect(sendButton).toBeDisabled();
  });

  it("submits prompt on Enter and calls fetch with POST and messages JSON", async () => {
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
      messages: [{ role: "user", content: "Tell me about your background" }],
    });

    await waitFor(() => {
      expect(input).not.toBeDisabled();
    });
  });

  it("submits prompt on clicking send button and calls fetch with POST and messages JSON", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      sseResponse(["data: [DONE]\n\n"])
    );

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");
    const sendButton = screen.getByTestId("send");

    fireEvent.change(input, { target: { value: "  Tell me about your career  " } });
    expect(sendButton).not.toBeDisabled();

    fireEvent.click(sendButton);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(1);
    });
    const [calledUrl, calledInit] = vi.mocked(fetch).mock.calls[0];

    expect(String(calledUrl)).toMatch(/\/chat$/);
    expect(calledInit?.method).toBe("POST");
    expect(JSON.parse(String(calledInit?.body))).toEqual({
      messages: [{ role: "user", content: "Tell me about your career" }],
    });

    await waitFor(() => {
      expect(input).not.toBeDisabled();
      expect(sendButton).toBeDisabled();
    });
  });

  it("handles multi-turn conversation and sends previous turns without empty assistant", async () => {
    const chunk1 = JSON.stringify({ text: "Diego is an engineer." });
    const chunk2 = JSON.stringify({ text: "He lives in Italy." });

    vi.mocked(fetch)
      .mockResolvedValueOnce(sseResponse([`data: ${chunk1}\n\n`, "data: [DONE]\n\n"]))
      .mockResolvedValueOnce(sseResponse([`data: ${chunk2}\n\n`, "data: [DONE]\n\n"]));

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "Who is Diego?" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      const responses = screen.getAllByTestId("chat-response");
      expect(responses).toHaveLength(1);
      expect(responses[0]).toHaveTextContent("Diego is an engineer.");
    });

    const userMessages1 = screen.getAllByTestId("user-message");
    expect(userMessages1).toHaveLength(1);
    expect(userMessages1[0]).toHaveTextContent("Who is Diego?");

    fireEvent.change(input, { target: { value: "Where does he live?" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    const [, secondInit] = vi.mocked(fetch).mock.calls[1];
    expect(JSON.parse(String(secondInit?.body))).toEqual({
      messages: [
        { role: "user", content: "Who is Diego?" },
        { role: "assistant", content: "Diego is an engineer." },
        { role: "user", content: "Where does he live?" },
      ],
    });

    await waitFor(() => {
      const responses = screen.getAllByTestId("chat-response");
      expect(responses).toHaveLength(2);
      expect(responses[0]).toHaveTextContent("Diego is an engineer.");
      expect(responses[1]).toHaveTextContent("He lives in Italy.");
    });

    const userMessages2 = screen.getAllByTestId("user-message");
    expect(userMessages2).toHaveLength(2);
    expect(userMessages2[0]).toHaveTextContent("Who is Diego?");
    expect(userMessages2[1]).toHaveTextContent("Where does he live?");
  });

  it("removes empty assistant bubble on error but preserves user message", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response("Server error", { status: 500, headers: { "Content-Type": "text/plain" } })
    );

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "Hello" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(screen.getByTestId("chat-error")).toHaveTextContent("I can't answer right now");
    });

    expect(screen.queryByTestId("chat-response")).not.toBeInTheDocument();
    const userMessages = screen.getAllByTestId("user-message");
    expect(userMessages).toHaveLength(1);
    expect(userMessages[0]).toHaveTextContent("Hello");
  });

  it("disables send button and input while request is loading", async () => {
    let resolveFetch: ((res: Response) => void) | undefined;
    const fetchPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    vi.mocked(fetch).mockReturnValueOnce(fetchPromise);

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");
    const sendButton = screen.getByTestId("send");

    fireEvent.change(input, { target: { value: "Tell me about Diego" } });
    fireEvent.click(sendButton);

    expect(input).toBeDisabled();
    expect(sendButton).toBeDisabled();

    resolveFetch!(sseResponse(["data: [DONE]\n\n"]));

    await waitFor(() => {
      expect(input).not.toBeDisabled();
    });
  });

  it("does not submit on Shift+Enter", () => {
    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "First line" } });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });

    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not call fetch on empty or whitespace submit", () => {
    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps repeated words and letters when they arrive as separate chunks", async () => {
    const answer = ["The", " cat", " and", " the", " dog", " and", " the", " bird", " fall", "l", "ed"];

    vi.mocked(fetch).mockResolvedValueOnce(
      sseResponse([...answer.map((text) => `data: ${JSON.stringify({ text })}\n\n`), "data: [DONE]\n\n"])
    );

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "Hi" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(screen.getByTestId("chat-response")).toHaveTextContent(/^The cat and the dog and the bird fallled$/);
    });
  });

  it("keeps the partial answer and shows an error when the stream fails midway", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      sseResponse(['data: {"text":"Diego is"}\n\n', 'data: {"error":"upstream_unavailable"}\n\n', "data: [DONE]\n\n"])
    );

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "Hi" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(screen.getByTestId("chat-error")).toHaveTextContent("I can't answer right now");
    });
    expect(screen.getByTestId("chat-response")).toHaveTextContent(/^Diego is$/);
  });

  it.each([
    ["empty", []],
    ["whitespace-only", ['data: {"text":" \\n"}\n\n']],
  ])("does not send an %s assistant message on the next turn", async (_, events) => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(sseResponse([...events, "data: [DONE]\n\n"]))
      .mockResolvedValueOnce(sseResponse(['data: {"text":"Hello"}\n\n', "data: [DONE]\n\n"]));

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");

    fireEvent.change(input, { target: { value: "First" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getByTestId("chat-error")).toBeInTheDocument());

    fireEvent.change(input, { target: { value: "Second" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getByTestId("chat-response")).toHaveTextContent(/^Hello$/));

    const body = JSON.parse(vi.mocked(fetch).mock.calls[1][1]?.body as string);
    expect(body.messages).toEqual([
      { role: "user", content: "First" },
      { role: "user", content: "Second" },
    ]);
  });

  it("renders delta chunks He + llo as Hello", async () => {
    const chunk1 = JSON.stringify({ text: "He" });
    const chunk2 = JSON.stringify({ text: "llo" });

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
    const chunk1 = JSON.stringify({ text: "Hello" });
    const chunkAfterDone = JSON.stringify({ text: " should not appear" });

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

  it("shows a friendly message, not the raw body, on a generic non-OK response", async () => {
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
      expect(screen.getByTestId("chat-error")).toHaveTextContent("I can't answer right now");
      expect(screen.getByTestId("chat-error")).not.toHaveTextContent("Internal Server Error");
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

  const sentMessages = (call: number) =>
    JSON.parse(vi.mocked(fetch).mock.calls[call][1]?.body as string).messages;

  it("sends a starter question in one tap", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(sseResponse(['data: {"text":"Hello"}\n\n', "data: [DONE]\n\n"]));

    render(<ChatView />);
    const question = `How did ${appConfig.personaFirstName} get into AI?`;
    fireEvent.click(screen.getByRole("button", { name: question }));

    await waitFor(() => expect(screen.getByTestId("chat-response")).toHaveTextContent(/^Hello$/));
    expect(sentMessages(0)).toEqual([{ role: "user", content: question }]);
    expect(screen.queryByRole("button", { name: question })).not.toBeInTheDocument();
  });

  it("asks again with Try again, without the partial answer", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        sseResponse(['data: {"text":"Diego is"}\n\n', 'data: {"error":"upstream_unavailable"}\n\n', "data: [DONE]\n\n"])
      )
      .mockResolvedValueOnce(sseResponse(['data: {"text":"Diego is here"}\n\n', "data: [DONE]\n\n"]));

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");
    fireEvent.change(input, { target: { value: "Hi" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getByTestId("chat-error")).toBeInTheDocument());

    fireEvent.change(input, { target: { value: "A draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(screen.getByTestId("chat-response")).toHaveTextContent(/^Diego is here$/));
    expect(sentMessages(1)).toEqual([{ role: "user", content: "Hi" }]);
    expect(screen.getAllByTestId("user-message")).toHaveLength(1);
    expect(screen.queryByTestId("chat-error")).not.toBeInTheDocument();
    expect(input).toHaveValue("A draft");
  });

  it("starts a new conversation while an answer is still coming", async () => {
    vi.mocked(fetch)
      .mockImplementationOnce(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
          })
      )
      .mockResolvedValueOnce(sseResponse(['data: {"text":"Fresh"}\n\n', "data: [DONE]\n\n"]));

    render(<ChatView />);
    const input = screen.getByTestId("prompt-input");
    fireEvent.change(input, { target: { value: "Old" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByRole("status")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New conversation" }));
    expect(screen.queryByTestId("user-message")).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: "New" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getByTestId("chat-response")).toHaveTextContent(/^Fresh$/));
    expect(sentMessages(1)).toEqual([{ role: "user", content: "New" }]);
    expect(screen.queryByTestId("chat-error")).not.toBeInTheDocument();
  });
});
