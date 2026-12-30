import { useEffect, useRef, useState } from "react";
import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CloudOff, SquarePen } from "lucide-react";
import { AppBackdrop } from "@/components/AppBackdrop";
import { Composer } from "@/components/Composer";
import { appConfig } from "@/lib/app-config";
import { extractErrorFromPayload, extractTextFromPayload } from "@/lib/sse-text";
import { ChatMessage, truncateMessages } from "@/lib/messages";
import { cn } from "@/lib/utils";

const markdownComponents: Components = {
  p: ({ children }) => <p className="mb-4 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="mb-4 list-disc space-y-1.5 pl-5 marker:text-ink/40">{children}</ul>,
  ol: ({ children }) => <ol className="mb-4 list-decimal space-y-2 pl-6">{children}</ol>,
  li: ({ children }) => <li>{children}</li>,
  code: ({ children }) => (
    <code className="rounded-[6px] bg-night/10 px-1.5 py-0.5 font-mono text-[0.8em] text-ink">{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="mb-4 last:mb-0 overflow-x-auto rounded-2xl bg-night/[0.08] p-4 font-mono text-[15px] leading-relaxed text-ink [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-[13.5px]">
      {children}
    </pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="mb-4 last:mb-0 border-l-2 border-primary/50 pl-4 italic text-ink/85">
      {children}
    </blockquote>
  ),
  a: ({ children, ...props }) => (
    <a
      className="text-primary underline decoration-primary/40 underline-offset-[3px] hover:decoration-primary"
      target="_blank"
      rel="noopener noreferrer"
      {...props}
    >
      {children}
    </a>
  ),
  h1: ({ children }) => <h3 className="mb-3 mt-6 text-[1.35em] font-semibold leading-snug first:mt-0">{children}</h3>,
  h2: ({ children }) => <h3 className="mb-3 mt-6 text-[1.2em] font-semibold leading-snug first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mb-2 mt-5 text-[1.08em] font-semibold leading-snug first:mt-0">{children}</h4>,
  hr: () => <hr className="my-5 border-ink/15" />,
  table: ({ children }) => (
    <div className="mb-4 overflow-x-auto last:mb-0">
      <table className="w-full text-left text-[0.9em] [&_td]:border-t [&_td]:border-ink/15 [&_td]:py-2 [&_td]:pr-5 [&_td]:align-top [&_th]:py-2 [&_th]:pr-5 [&_th]:font-semibold">
        {children}
      </table>
    </div>
  ),
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  em: ({ children }) => <em className="italic text-ink">{children}</em>,
};

const firstName = appConfig.personaFirstName;

/** Sent exactly as written, so each one must be something the bio answers well. */
const STARTERS = [
  `What is ${firstName} working on?`,
  "Best blog post",
  "What is Rivolo?",
  "Tell me something unexpected",
];

/** Within this many px of the end, the reader is following the answer as it comes in. */
const FOLLOW_PX = 80;

/** The reading column. What scrolls is as wide as the page, so the cards' shadows are never cut. */
const COLUMN = "mx-auto w-full max-w-[44rem] px-4 sm:px-6";

const UNAVAILABLE_MESSAGE = "I can't answer right now. Please try again in a little while.";

const ChatView = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const followRef = useRef(true);

  const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8787").replace(/\/+$/, "");
  const chatEndpoint = `${apiBaseUrl}/chat`;

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const list = listRef.current;
    // Whoever scrolled up to reread is left alone.
    if (list && followRef.current) list.scrollTop = list.scrollHeight;
  }, [messages, error]);

  const send = async (text: string, previous: ChatMessage[]) => {
    const prompt = text.trim();
    if (!prompt || isLoading) return;

    const history: ChatMessage[] = [...previous, { role: "user", content: prompt }];
    followRef.current = true;
    setMessages([...history, { role: "assistant", content: "" }]);
    setIsLoading(true);
    setError(null);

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
      if (controller.signal.aborted || (err as DOMException).name === "AbortError") {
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
      // A new conversation may have started while this request was being aborted.
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setIsLoading(false);
      }
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!message.trim() || isLoading) return;
    setMessage("");
    void send(message, messages);
  };

  /** Asks the last question again, dropping whatever part of the answer had arrived. */
  const retry = () => {
    const last = messages.map((msg) => msg.role).lastIndexOf("user");
    if (last >= 0) void send(messages[last].content, messages.slice(0, last));
  };

  const startOver = () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setIsLoading(false);
    setMessages([]);
    setError(null);
  };

  const talking = messages.length > 0;

  return (
    // Not overflow-hidden: on iOS the page ends above Safari's toolbar while the sky goes on
    // behind it, and the message box's shadow has to go on with it.
    <main className="relative h-[100dvh]">
      <AppBackdrop />

      <div
        className={cn(
          "relative z-10 flex h-full flex-col pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]",
          !talking && "scrollbar-none overflow-y-auto"
        )}
      >
        {talking ? (
          <header className="flex h-16 shrink-0 items-center justify-center animate-in fade-in duration-500 motion-reduce:animate-none">
            {/* Mirrors the menu button in the other corner. */}
            <button
              type="button"
              aria-label="New conversation"
              title="New conversation"
              onClick={startOver}
              className="fixed left-3 top-3 z-50 flex h-10 w-10 items-center justify-center rounded-full text-ink transition-colors hover:bg-night/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-night/45"
            >
              <SquarePen className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex items-baseline gap-[0.3em] font-cursive text-[1.65rem] leading-none text-ink sm:text-3xl">
              <h1 className="font-semibold">Ask The Bio</h1>
              <span className="hidden opacity-70 sm:inline">of</span>
              <h2 className="hidden font-medium sm:block">{appConfig.personaName}</h2>
            </div>
          </header>
        ) : (
          <div className="shrink-0 space-y-2 pt-[min(22vh,12rem)] text-center text-ink">
            <h1 className="font-cursive text-[3.4rem] font-semibold leading-tight tracking-wide md:text-7xl">Ask The Bio</h1>
            <p className="font-cursive text-2xl font-light italic opacity-80 md:text-4xl">of</p>
            <h2 className="font-cursive text-[2.6rem] font-medium leading-tight tracking-wide md:text-6xl">{appConfig.personaName}</h2>
          </div>
        )}

        {talking && (
          <div
            ref={listRef}
            data-testid="messages"
            onScroll={({ currentTarget: list }) => {
              followRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < FOLLOW_PX;
            }}
            className="fade-scroll scrollbar-none min-h-0 flex-1 overflow-y-auto overscroll-contain"
          >
            <div className={cn(COLUMN, "space-y-5 py-7")}>
              {messages.map((msg, idx) =>
                msg.role === "user" ? (
                  <div key={idx} className="flex justify-end pt-2">
                    <div
                      data-testid="user-message"
                      className="max-w-[82%] whitespace-pre-wrap break-words rounded-[1.4rem] rounded-br-[6px] bg-night px-5 py-2.5 text-base leading-relaxed text-on-night"
                    >
                      {msg.content}
                    </div>
                  </div>
                ) : msg.content ? (
                  <div
                    key={idx}
                    data-testid="chat-response"
                    className="glass break-words rounded-[1.6rem] rounded-tl-[6px] px-6 py-5 font-serif text-[1.1875rem] leading-[1.6] text-ink"
                  >
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents} skipHtml>
                      {msg.content}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <div key={idx} role="status" className="flex items-center gap-4 px-2 py-2 font-serif text-lg italic text-ink">
                    <span className="thinking-sun" aria-hidden="true" />
                    Looking through {firstName}&rsquo;s story&hellip;
                  </div>
                )
              )}

              {error && (
                <div
                  data-testid="chat-error"
                  role="alert"
                  className="glass flex items-center gap-4 rounded-[1.6rem] rounded-tl-[6px] py-3 pl-5 pr-3 text-ink"
                >
                  <CloudOff className="h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
                  <p className="flex-1 text-[15px] leading-snug">{error}</p>
                  <button
                    type="button"
                    onClick={retry}
                    className="h-11 shrink-0 rounded-full bg-night/10 px-5 text-[15px] font-medium text-ink transition-colors hover:bg-night/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-night/45"
                  >
                    Try again
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        <div className={cn(COLUMN, "shrink-0", talking ? "pt-2" : "pt-9")}>
          <Composer
            value={message}
            onChange={setMessage}
            onSubmit={handleSubmit}
            isLoading={isLoading}
            placeholder={talking ? "Ask a follow-up" : `Ask me anything about ${firstName}`}
          />
          {!talking && (
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              {STARTERS.map((text) => (
                <button
                  key={text}
                  type="button"
                  onClick={() => void send(text, [])}
                  className="glass h-11 rounded-full px-5 text-[15px] text-ink transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-night/45 motion-reduce:transition-none"
                >
                  {text}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
};

export default ChatView;
