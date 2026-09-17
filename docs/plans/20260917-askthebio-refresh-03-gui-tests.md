# 03: GUI regression tests

**Outcome:** `cd gui && pnpm test` covers the chat box: submit, send affordance (once present), SSE text, rate-limit copy, and “empty does not send”. Later GUI units extend this file rather than rewriting the harness.

**Blocked by:** 01 Git hygiene.

## Scope

Allowed: `gui/package.json`, lockfile for the package manager already in use (`pnpm` per `gui/README.md`; `pnpm-lock.yaml` exists alongside `package-lock.json` — use **pnpm**, do not add a third manager), `gui/vite.config.ts` / Vitest config, `gui/tsconfig*.json` if the test runner needs `types`/`include`, `gui/src/**` only to (a) extract a pure SSE text helper and (b) add `data-testid`s needed to click/type without depending on copy that will change.

Must not restyle the page, add a send button (unit 07), or add conversation history (unit 08).

## Current behavior (re-resolve before editing)

- `gui/src/components/ChatView.tsx` is the whole chat. `Index` renders it.
- POST `${VITE_API_BASE_URL ?? "http://127.0.0.1:8787"}/chat` with `{ prompt }`, `Accept: text/event-stream`.
- SSE payloads may be Gemini JSON; `extractTextFromPayload` walks `text` / `parts` / `candidates` / `delta`.
- There is a duplicate-token heuristic (`emitText`) that must not regress into duplicated answers.
- 429 with `{ error: "rate_limited" }` → `Oops! You've hit the rate limit. Please wait a bit... don't make me poor 🥺`
- Enter submits. Empty or whitespace does not fetch. In-flight: input disabled, previous AbortController aborted.

## Prefactor (do this; it is the test seam)

Move payload-text extraction + the append/dedup function out of the component into something like `gui/src/lib/sse-text.ts` (name can vary). `ChatView` calls it. Tests cover the helper **and** the component.

Do not extract a data-fetching library or React Query layer.

## Harness

- Vitest + jsdom + React Testing Library.
- `gui/AGENTS.md` says specs in `src/__tests__/ComponentName.test.tsx`. Follow that, or colocate `ChatView.test.tsx` next to the component if that is less config fighting — pick one and use it for all GUI tests in this effort.
- Stub `fetch`. Never hit the worker.

## Acceptance

- [ ] `pnpm test` script exists and passes.
- [ ] Typing a question and submitting (Enter) calls `fetch` once with method POST, URL ending in `/chat`, JSON `{ prompt: "<trimmed text>" }`.
- [ ] Empty / whitespace submit does not call `fetch`.
- [ ] Stubbed SSE with two `data:` chunks `{candidates:[{content:{parts:[{text:"Hel"}]}}]}` then `{... "Hello"}` renders **Hello** once, not HelHello, if the second payload is a full snapshot; also a case where chunks are deltas `Hel` + `lo` renders Hello.
- [ ] `[DONE]` stops reading.
- [ ] 429 rate_limited shows the existing friendly string.
- [ ] Non-OK generic error shows a failure, not a blank page.
- [ ] Abort on unmount does not set an error.
- [ ] Persona name from `appConfig` appears in the heading (Diego Giorgini by default).

Do not add a send-button assertion that would fail before unit 07. After 07, that unit adds `data-testid="send"`.

## Verification

- `cd /Users/diego/code/dg/askthebio/gui && pnpm test`
  Expected: pass.
- `pnpm lint` on touched files, or full `pnpm lint` if cheap.
- No browser pass required (no visual change). If you added only `data-testid`, still open the app only if you changed layout.

## Worktree safety

- Do not “clean up” unused shadcn components.
- Do not switch the app from Vite to Next or add Cypress.

## Review

[Cursor review loop](20260917-askthebio-refresh-delegate.md).
