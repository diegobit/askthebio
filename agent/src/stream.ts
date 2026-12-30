import type { TextStreamPart, ToolSet } from "ai";

export const UPSTREAM_UNAVAILABLE = "upstream_unavailable";

export interface AnswerStream {
  stream: ReadableStream<Uint8Array>;
  /** Resolves with the text produced so far once the answer completes, fails or loses its client. Never rejects. */
  finished: Promise<string>;
}

/**
 * Turns model output into the provider-neutral SSE the GUI reads:
 * `{"text"}` deltas, an optional `{"error"}`, then `[DONE]`.
 *
 * Resolves only once the first text has arrived and rejects if there is none,
 * so the caller can still answer with a real HTTP error status.
 *
 * Keep `finished` alive with `ctx.waitUntil`: it is what drives the stream.
 */
export async function createAnswerStream(
  parts: AsyncIterable<TextStreamPart<ToolSet>>,
  clientSignal: AbortSignal,
): Promise<AnswerStream> {
  const deltas = readTextDeltas(parts);
  const first = await deltas.next();
  if (first.done) throw new Error("Model returned an empty answer");

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  return { stream: readable, finished: pump(first.value, deltas, writable, clientSignal) };
}

async function pump(
  firstText: string,
  deltas: AsyncGenerator<string, void>,
  writable: WritableStream<Uint8Array>,
  clientSignal: AbortSignal,
): Promise<string> {
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  let clientGone = false;
  const send = async (data: string) => {
    try {
      await writer.write(encoder.encode(`data: ${data}\n\n`));
    } catch {
      clientGone = true;
    }
  };

  let assistantText = firstText;
  await send(JSON.stringify({ text: firstText }));
  try {
    while (!clientGone) {
      const next = await deltas.next();
      if (next.done) break;
      assistantText += next.value;
      await send(JSON.stringify({ text: next.value }));
    }
  } catch (error) {
    if (clientSignal.aborted) return assistantText;
    console.error("Model stream failed mid-answer", error);
    await send(JSON.stringify({ error: UPSTREAM_UNAVAILABLE }));
  }

  if (!clientGone) {
    await send("[DONE]");
    await writer.close().catch(() => {});
  }
  return assistantText;
}

async function* readTextDeltas(parts: AsyncIterable<TextStreamPart<ToolSet>>): AsyncGenerator<string, void> {
  for await (const part of parts) {
    if (part.type === "text-delta" && part.text) yield part.text;
    // The SDK reports provider failures as stream parts instead of throwing.
    if (part.type === "error") throw part.error;
    if (part.type === "abort") throw new Error("Model request aborted");
    if (part.type === "finish" && (part.finishReason === "interrupted" || part.finishReason === "error")) {
      throw new Error(`Model stream ended early: ${part.finishReason}`);
    }
  }
}
