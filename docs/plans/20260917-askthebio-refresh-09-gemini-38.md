# 09: gemini-3.8-flash

**Outcome:** Production and default Worker model is `gemini-3.8-flash`. Tests and generated types agree.

**Blocked by:** 08 Multi-turn conversation.

## Scope

Allowed: `agent/wrangler.toml` `[vars] GEMINI_MODEL`, `agent/src/index.ts` fallback string if it still names `gemini-3.1-flash-lite-preview`, `agent/worker-configuration.d.ts` via `pnpm cf-typegen` / `wrangler types`, `agent/test/**`, `agent/README.md` only if it names the old model.

Must not change crawl `MODEL`. Must not change conversation helpers except the model string fallback. Must not change temperature, token limits, or prompts except if the new model requires a documented `generationConfig` field — default to **no extra config**.

## Implementation outline

1. Set `GEMINI_MODEL = "gemini-3.8-flash"` in `wrangler.toml`.
2. Replace the TS fallback in `src/index.ts` with the same string.
3. Regenerated types: `cd agent && pnpm cf-typegen` (script already exists).
4. Tests that snapshot the outbound URL/model must expect `gemini-3.8-flash`.
5. Do not add a UI model picker.

## Acceptance

- [ ] No remaining `gemini-3.1-flash-lite-preview` in `agent/` source/config except git history.
- [ ] `pnpm test` passes.
- [ ] Outbound Gemini URL path contains `models/gemini-3.8-flash`.

## Verification

- `cd /Users/diego/code/dg/askthebio/agent && pnpm test`
- Optional live: `pnpm dev` and one POST. If `GOOGLE_API_KEY` is missing or the model name 404s, stop and record the upstream error in the unit; do not silently revert to 3.1. Ask is not required if the string is exactly what Plan-0 named.

## Worktree safety

- `worker-configuration.d.ts` is huge; commit the regen if Wrangler rewrites the header hash. Do not hand-edit unrelated runtime types.

## Review

[Cursor review loop](20260917-askthebio-refresh-delegate.md).
