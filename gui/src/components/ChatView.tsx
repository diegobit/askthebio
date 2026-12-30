import { useEffect, useRef, useState } from "react";
import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AppBackdrop } from "@/components/AppBackdrop";
import { Composer } from "@/components/Composer";
import { appConfig } from "@/lib/app-config";
import { extractErrorFromPayload, extractTextFromPayload } from "@/lib/sse-text";
import { ChatMessage, truncateMessages } from "@/lib/messages";
import { cn } from "@/lib/utils";

const markdownComponents: Components = {
  p: ({ children }) => <p className="mb-4 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="mb-4 list-disc space-y-2 pl-6">{children}</ul>,
  ol: ({ children }) => <ol className="mb-4 list-decimal space-y-2 pl-6">{children}</ol>,
  li: ({ children }) => <li className="text-base leading-relaxed text-ink">{children}</li>,
  code: ({ inline, children }) =>
    inline ? (
      <code className="rounded bg-ink/10 px-1.5 py-0.5 text-sm font-mono text-ink">
        {children}
      </code>
    ) : (
      <code className="text-sm font-mono text-ink">{children}</code>
    ),
  pre: ({ children }) => (
    <pre className="mb-4 overflow-x-auto rounded-2xl bg-ink/5 p-4 text-sm font-mono text-ink">
      {children}
    </pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="mb-4 border-l-4 border-ink/40 pl-4 italic text-ink/80">
      {children}
    </blockquote>
  ),
  a: ({ children, ...props }) => (
    <a
      className="text-primary underline underline-offset-2"
      target="_blank"
      rel="noopener noreferrer"
      {...props}
    >
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  em: ({ children }) => <em className="italic text-ink">{children}</em>,
};

const UNAVAILABLE_MESSAGE = "I can't answer right now. Please try again in a little while.";

const ChatView = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8787").replace(/\/+$/, "");
  const chatEndpoint = `${apiBaseUrl}/chat`;

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView?.({ behavior: "smooth" });
    }
  }, [messages]);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
    }
    const prompt = message.trim();
    if (!prompt || isLoading) return;

    const history: ChatMessage[] = [...messages, { role: "user", content: prompt }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setIsLoading(true);
    setError(null);
    setMessage("");

    if (controllerRef.current) {
      controllerRef.current.abort();
    }
    const controller = new AbortController();
    controllerRef.current = controller;

    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

    try {
      const outbound = truncateMessages(history, 20);
      const response = await fetch(chatEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "text/event-stream",
        },
        body: JSON.stringify({ messages: outbound }),
        signal: controller.signal,
        cache: "no-store",
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => "");
        console.error(`Chat request failed with status ${response.status}`, errorBody);

        let formattedMessage = UNAVAILABLE_MESSAGE;

        if (errorBody) {
          try {
            const parsedBody = JSON.parse(errorBody) as {
              error?: string;
              retry_after_seconds?: number;
            };

            if (parsedBody.error === "rate_limited") {
              formattedMessage = "Oops! You've hit the rate limit. Please wait a bit... don't make me poor 🥺";
            }
          } catch {
            // Not our JSON: keep the friendly message, the raw body is logged above.
          }
        }

        throw new Error(formattedMessage);
      }

      if (!response.body) {
        throw new Error("Response body is missing.");
      }

      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffered = "";
      let pendingPayload = "";
      let liveText = "";
      let streamError: string | null = null;
      let shouldTerminate = false;

      const emitText = (text: string) => {
        if (!text) return;
        liveText += text;
        const nextText = liveText;
        setMessages((prev) => {
          if (prev.length === 0) return prev;
          const updated = [...prev];
          const lastIndex = updated.length - 1;
          if (updated[lastIndex].role === "assistant") {
            updated[lastIndex] = { ...updated[lastIndex], content: nextText };
          }
          return updated;
        });
      };

      const handlePayload = (parsed: unknown) => {
        streamError ??= extractErrorFromPayload(parsed);
        emitText(extractTextFromPayload(parsed));
      };

      const parseAndEmit = (rawPayload: string): boolean => {
        const payload = pendingPayload ? pendingPayload + rawPayload : rawPayload;
        pendingPayload = "";

        try {
          const parsed = JSON.parse(payload);
          handlePayload(parsed);
          return true;
        } catch (_) {
          // fall through to incremental parsing
        }

        if (payload.includes("\n")) {
          let parsedAny = false;
          for (const line of payload.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const parsed = JSON.parse(trimmed);
              handlePayload(parsed);
              parsedAny = true;
            } catch {
              pendingPayload += trimmed;
            }
          }
          return parsedAny;
        }

        pendingPayload = payload;
        return false;
      };

      const processEvent = (event: string): boolean => {
        let sawDone = false;

        for (const rawLine of event.split(/\r?\n/)) {
          if (!rawLine) continue;
          const line = rawLine.trim();
          if (!line || line.startsWith(":")) continue;
          if (!line.startsWith("data:")) continue;

          const value = rawLine.slice(rawLine.indexOf("data:") + 5).trim();
          if (!value) continue;

          if (value === "[DONE]") {
            sawDone = true;
            continue;
          }

          parseAndEmit(value);
        }

        if (sawDone) {
          shouldTerminate = true;
          return true;
        }

        return false;
      };

      while (!shouldTerminate && reader) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }

        if (value) {
          buffered += decoder.decode(value, { stream: true });
        }

        const events = buffered.split(/\r?\n\r?\n/);
        buffered = events.pop() ?? "";

        for (const event of events) {
          if (processEvent(event)) {
            break;
          }
        }
      }

      if (reader) {
        buffered += decoder.decode();
      }

      if (!shouldTerminate && buffered) {
        const trailingEvents = buffered.split(/\r?\n\r?\n/);
        buffered = trailingEvents.pop() ?? "";

        for (const event of trailingEvents) {
          if (processEvent(event)) {
            break;
          }
        }
      }

      if (!shouldTerminate) {
        const leftover = (pendingPayload || buffered).trim();
        if (leftover) {
          parseAndEmit(leftover);
        }
      }

      if (shouldTerminate && reader) {
        await reader.cancel().catch(() => undefined);
      }

      // An empty bubble left in the history would make the worker reject every later turn.
      if (streamError || !liveText.trim()) {
        console.error("Chat stream failed", streamError ?? "empty answer");
        throw new Error(UNAVAILABLE_MESSAGE);
      }
    } catch (err) {
      if (reader) {
        await reader.cancel().catch(() => undefined);
      }
      if ((err as DOMException).name === "AbortError") {
        return;
      }
      console.error(err);
      setMessages((prev) => {
        if (prev.length > 0 && prev[prev.length - 1].role === "assistant" && !prev[prev.length - 1].content.trim()) {
          return prev.slice(0, -1);
        }
        return prev;
      });
      setError(err instanceof Error ? err.message : "An unexpected error occurred.");
    } finally {
      if (reader) {
        try {
          reader.releaseLock();
        } catch {
          // Ignore release errors.
        }
        reader = null;
      }
      controllerRef.current = null;
      setIsLoading(false);
    }
  };

  return (
    <main className="min-h-screen relative overflow-hidden">
      {/* Background Surface */}
      <AppBackdrop />

      {/* Content */}
      <div className="relative z-10 min-h-screen flex flex-col items-center justify-between px-6 pt-[calc(3rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] transition-all duration-700 ease-out">
        <div
          className={cn(
            "w-full max-w-2xl flex flex-col transition-all duration-700 ease-out",
            messages.length > 0 ? "min-h-[calc(100vh-5rem)] justify-between" : "mt-[22vh] space-y-8"
          )}
        >
          {/* Typography Header */}
          <div
            className={cn(
              "text-center rounded-3xl px-8 py-4 transition-all duration-700 ease-out",
              messages.length > 0 ? "sticky top-4 z-20 space-y-0.5" : "space-y-2"
            )}
          >
            <h1
              className={cn(
                "font-cursive font-semibold text-black/70 dark:text-white/85 tracking-wide transition-all duration-500",
                messages.length > 0 ? "text-3xl md:text-4xl" : "text-5xl md:text-7xl"
              )}
            >
              Ask The Bio
            </h1>
            <p
              className={cn(
                "font-cursive italic text-black/50 dark:text-white/65 font-light transition-all duration-500",
                messages.length > 0 ? "text-lg md:text-xl" : "text-2xl md:text-4xl"
              )}
            >
              of
            </p>
            <h2
              className={cn(
                "font-cursive font-medium text-black/70 dark:text-white/85 tracking-wide transition-all duration-500",
                messages.length > 0 ? "text-2xl md:text-3xl" : "text-4xl md:text-6xl"
              )}
            >
              {appConfig.personaName}
            </h2>
          </div>

          {/* Messages list */}
          {messages.length > 0 && (
            <div className="flex-1 space-y-6 py-6 w-full">
              {messages.map((msg, idx) => (
                <div key={idx} className={cn("flex", msg.role === "user" ? "justify-end" : "justify-start")}>
                  {msg.role === "user" ? (
                    <div
                      data-testid="user-message"
                      className="max-w-[85%] rounded-2xl bg-black/80 text-white dark:bg-white/90 dark:text-black px-5 py-3 text-base leading-relaxed text-left whitespace-pre-wrap shadow-sm"
                    >
                      {msg.content}
                    </div>
                  ) : (
                    <div
                      data-testid="chat-response"
                      className="w-full rounded-3xl bg-white/85 dark:bg-gray-800/75 backdrop-blur-sm border border-border p-6 text-left shadow-sm"
                    >
                      <div className="space-y-4 text-lg leading-relaxed text-black/80 dark:text-white/80 font-sans">
                        {msg.content ? (
                          <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents} skipHtml>
                            {msg.content}
                          </ReactMarkdown>
                        ) : (
                          <div className="flex items-center space-x-2 py-1 text-black/60 dark:text-white/60" aria-label="Thinking...">
                            <div className="w-2 h-2 bg-black/60 dark:bg-white/60 rounded-full animate-pulse" />
                            <div className="w-2 h-2 bg-black/60 dark:bg-white/60 rounded-full animate-pulse" style={{ animationDelay: "0.2s" }} />
                            <div className="w-2 h-2 bg-black/60 dark:bg-white/60 rounded-full animate-pulse" style={{ animationDelay: "0.4s" }} />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
          )}

          {/* Bottom section: Error + Composer */}
          <div className={cn("w-full space-y-4", messages.length > 0 && "sticky bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-20")}>
            {/* Error State */}
            {error && (
              <div data-testid="chat-error" className="p-4 rounded-xl bg-destructive/10 border border-destructive/40 text-destructive text-left font-serif">
                {error}
              </div>
            )}

            {/* Chat Composer */}
            <Composer
              value={message}
              onChange={setMessage}
              onSubmit={handleSubmit}
              isLoading={isLoading}
              placeholder={`Ask me anything about ${appConfig.personaFirstName}.`}
            />
          </div>
        </div>
      </div>
    </main>
  );
};

export default ChatView;
