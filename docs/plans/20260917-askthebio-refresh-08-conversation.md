# 08: Multi-turn conversation

**Outcome:** A visitor can ask a follow-up and the model sees the prior turns. The page looks like a chat thread, not one answer under a search box. Worker stays stateless.

**Blocked by:** 02 Agent regression tests, 07 Round send button.

## Scope

Allowed: `agent/src/**`, `agent/test/**`, `gui/src/**`, `gui/src/pages/Privacy.tsx` (one sentence: follow-ups send prior messages to Gemini), tests.

Must not add KV/session IDs/localStorage. Must not change `GEMINI_MODEL` (unit 09). Must not add Stop, conversation sidebar, or auth.

## Design (locked in the masterplan; implement this)

### Data

```ts
type ChatMessage = { role: "user" | "assistant"; content: string };
```

Same shape on both sides. Duplicate the type; do not make a shared package.

### Worker

1. Parse body. `normalizeMessages(body)`:
   - If `messages` is a non-empty array, use it.
   - Else if `prompt` is a non-empty string, `[{ role: "user", content: prompt }]`.
   - Else 400 `{ error: "empty_prompt" }`.
2. Validate: every item has `role` `user|assistant` and string `content`; last role is `user`; no empty trim. Else 400 `{ error: "invalid_messages" }`.
3. `truncateMessages(messages, 20)` — take the last 20; **while** the first item is `assistant`, drop it. If the result is empty, treat as `empty_prompt`. Never POST `[]`.
4. Gemini `contents`: `user` → `user`, `assistant` → `model`, `parts: [{ text: content }]`.
5. `systemInstruction` unchanged (`buildSystemPrompt`).
6. Logging: log the **latest** user text plus assistant stream as today; add `messageCount`. Do not store the full history blob.
7. Export `normalizeMessages`, `truncateMessages`, `toGeminiContents` from a small module (e.g. `agent/src/messages.ts`) so tests do not boot Gemini.

### GUI

**Empty:** current centered title (“Ask The Bio / of / {name}”) + composer.

**After first send:** title shrinks/stays sticky at top (already in `ChatView`). Message list between title and composer. Composer sticky at the bottom of the viewport.

Bubbles:

- User: right-aligned, darker/ink chip, plain text.
- Assistant: left-aligned, existing frosted card + `ReactMarkdown` + current `markdownComponents`.
- In-flight assistant: last bubble grows as SSE arrives; keep the three-dot indicator **or** a pulsing last bubble, not both forever. One loading affordance.

State:

```ts
messages: ChatMessage[]
draft: string  // composer
```

On submit:
1. Let `history = [...messages, { role: "user", content: trimmed }]`.
2. Set React state to `[...history, { role: "assistant", content: "" }]`.
3. POST `{ messages: truncateMessages(history) }` — **history only**, last element is the new user message. Do not send the empty assistant.
4. Stream SSE into the last assistant bubble.

On error: keep the user bubble; **remove** the empty assistant bubble; show the existing destructive error box.

Abort: new submit while loading is disabled (composer already disables). Unmount aborts.

No “new chat” control required. Refresh is a new chat. A tiny text button “New chat” that resets `messages` is allowed if it is under ~15 lines.

Scroll: follow the latest message unless that needs a library; `scrollIntoView` on the last bubble is enough.

SSE: reuse `gui/src/lib/sse-text.ts` from unit 03. POST body is `{ messages }` not `{ prompt }`. Keep parsing.

Privacy: one sentence under “What data is processed” that follow-up turns include earlier messages in this browser tab.

### Out of scope

Streaming token-by-token identity beyond existing SSE helper. Multi-conversation. Editing old messages. Regeneration.

## Implementation outline

1. Design-review the types above with the Cursor loop **if** you need to deviate. If you implement as written, one review after the code is enough.
2. Agent module + `/chat` wiring + tests (normalize, truncate, gemini map, 400s, two-turn POST stub).
3. GUI state + bubbles + Composer at bottom when `messages.length > 0`.
4. Update GUI tests: first send `{ messages: [{ role: "user", content }] }` with no assistant; second send is `[user, assistant, user]` (completed assistant text, not `""`).
5. Browser: two turns against local `pnpm dev` in `agent` if a key exists; otherwise mock fetch in the browser is not possible — then rely on tests plus a UI pass with a mocked worker or failing-network error path.

## Acceptance

- [ ] Two-turn worker test: stub Gemini; assert `contents` is `user, model, user` with the three texts.
- [ ] `prompt` alias still works (unit 02 happy-path kept).
- [ ] Unit 02 “malformed JSON still calls Gemini” is **replaced**: empty body, `{}`, and `{ prompt: "" }` → 400 `{ error: "empty_prompt" }` and no Gemini fetch. `{ messages: [{ role: "assistant", content: "x" }] }` and `{ messages: [{ role: "user", content: "" }] }` → 400 `{ error: "invalid_messages" }`.
- [ ] GUI fetch body on send is `{ messages }` ending in the new `{ role: "user", content }` with no trailing empty assistant.
- [ ] Truncate 21 messages drops the oldest; while the slice starts on `assistant`, drop until it starts on `user` or is empty (empty → 400).
- [ ] GUI shows user + assistant bubbles; follow-up does not replace the first answer.
- [ ] Empty composer still does not send.
- [ ] Privacy sentence present.
- [ ] `pnpm test` in `agent` and `gui`.

## Verification

- `cd /Users/diego/code/dg/askthebio/agent && pnpm test`
- `cd /Users/diego/code/dg/askthebio/gui && pnpm test && pnpm lint`
- Browser: empty state; send one question (stream); send “what did I just ask?” and see both turns. Desktop and ~390px width. Privacy route still renders.

## Worktree safety

- Do not rewrite `CornerBadge`.
- Do not introduce Zustand/Redux.

## Review

[Cursor review loop](20260917-askthebio-refresh-delegate.md). This is the main design unit: if the reviewer asks for a simpler GUI, shrink bubbles, do not add features.
