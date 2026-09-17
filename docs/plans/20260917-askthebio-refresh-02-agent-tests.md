# 02: Agent regression tests

**Outcome:** `cd agent && pnpm test` is a real Worker test suite for `/chat`. The Hello World stubs are gone. Later units that change the worker must keep these cases green (and extend them).

**Blocked by:** 01 Git hygiene.

## Scope

Allowed: `agent/test/**`, `agent/vitest.config.mts`, `agent/package.json` only if a test script/helper requires it, `agent/wrangler.toml` only if the test runner cannot see bindings otherwise.

Must not change production chat behavior in `agent/src/**` except tiny test-only exports if a pure helper already exists. Prefer HTTP-level tests of `worker.fetch` / `SELF.fetch`.

Do not implement conversation history here. Test the current single-turn contract.

## Current contract (re-resolve symbols before editing)

- Worker: `agent/src/index.ts` default export `fetch`.
- `POST /chat` body `{ prompt, max_tokens?, temperature? }`.
- Gemini URL: `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent` with `alt=sse`.
- Model: `env.GEMINI_MODEL ?? env.MODEL ?? "gemini-3.1-flash-lite-preview"`.
- R2 key: `env.CONTEXT_KEY ?? "diego-giorgini-y4tfirbg/latest/extraction.md"`.
- System prompt: `buildSystemPrompt` in `agent/src/prompt.ts`.
- 429 JSON `{ error: "rate_limited", retry_after_seconds }` when a bound limiter fails.
- CORS on every response: `Access-Control-Allow-Origin: *`, methods `POST, OPTIONS`.
- OPTIONS → 204. Non-`/chat` → 404. Non-POST `/chat` → 405.

## Broken setup to fix first

- `agent/vitest.config.mts` points at `./wrangler.jsonc` which does not exist. Point it at `./wrangler.toml`.
- `agent/test/index.spec.ts` still expects `"Hello World!"`. Replace it.

## Implementation outline

1. Fix Vitest wrangler config path.
2. In tests, put a short markdown object into `env.R2` at `CONTEXT_KEY` before `/chat` cases.
3. Intercept **only** outbound calls whose URL host is `generativelanguage.googleapis.com`. Do not replace global `fetch` in a way that breaks `SELF.fetch` / the Worker runtime. Return an SSE body Gemini-shaped: `data: {"candidates":[{"content":{"parts":[{"text":"Hello"}]}}]}\n\n`.
4. Cover the cases in Acceptance. Keep the suite fast and hermetic.
5. Do not assert the full generated `worker-configuration.d.ts`.

## Acceptance

- [ ] OPTIONS `/chat` → 204 with CORS headers.
- [ ] GET `/chat` → 405.
- [ ] GET `/nope` → 404.
- [ ] POST `/chat` with `{ prompt: "Who is Diego?" }` → 200 `text/event-stream`, body contains the stubbed assistant text, and the outbound Gemini JSON has `contents[0].role === "user"` and that prompt.
- [ ] Outbound Gemini request uses `env.GEMINI_MODEL` and includes `systemInstruction` whose text contains the R2 snippet and `AskTheBio`.
- [ ] `buildSystemPrompt("Ada", "ctx")` contains Ada, AskTheBio, and `ctx` (unit test, no Worker).
- [ ] Malformed JSON body does not throw out of `fetch` (today it becomes `prompt=""` and still calls Gemini; **keep that** in this unit). Unit 08 changes it to 400 `empty_prompt` and must update this test.
- [ ] Rate limit: if you can drive a failing limiter through `env`, assert 429 + `error: "rate_limited"`. If the pool cannot mock `IP_LIMITER_*`, skip that case with a comment in the test file naming the gap; do not fake a passing test.

## Verification

- `cd /Users/diego/code/dg/askthebio/agent && pnpm test`
  Expected: all tests pass.
- Do not call Google. If a test hits the network, it is a bug.

## Worktree safety

- Leave `GEMINI_MODEL` as-is. Unit 09 changes it.
- Do not expand `agent/src/index.ts` into a framework.

## Review

[Cursor review loop](20260917-askthebio-refresh-delegate.md).
