# AskTheBio refresh — masterplan

Index for the orchestrator. Implementers receive a Task packet from [implementer.md](20260917-askthebio-refresh-implementer.md).

## Plan-0

The original request is [Plan-0: source request](20260917-askthebio-refresh-00-prompt.md). That file is the authority for *what* to do. This masterplan is the authority for *how it is sliced*.

## Destination

AskTheBio is a multi-turn chat (GUI + Cloudflare Worker) on `gemini-3.8-flash`, with a round send button, regression tests in `gui` / `agent` / `crawl`, crawl on current `browser-use` with better Diego Giorgini extractions uploaded to Cloudflare R2, and deploys prepared for the worker and Pages app.

## Notes

- **90/10.** Prefer one extra function over a new package, framework, or session store.
- **Comments.** None unless a non-obvious invariant would be invisible in the code.
- **Review.** The implementer runs [Cursor review loop](20260917-askthebio-refresh-delegate.md) until STATUS is `complete`.
- **Vocabulary.** `agent` is the Cloudflare Worker. `gui` is the Vite/React site. `crawl` is the Python crawler. Storage is **Cloudflare R2** (rclone remote `askthebio:` → bucket `askthebio-data`), not a generic S3 product. Chat history is **client-owned**; the worker is **stateless**.
- **Commits.** Each code unit commits its own work when verification and review pass, using the repo's `module: imperative subject` style (`agent: …`, `gui: …`, `crawl: …`). Do not commit crawl output, R2 payloads, secrets, or Pixelmator sources.
- **Ledger.** Only the orchestrator updates `docs/plans/TODO.md` (`wip` / `done`). Implementers do not touch it. Unit 01 commits the initial ledger with the rest of `docs/plans/`.
- **Dirty tree.** Re-read git status before editing. Preserve stash contents from unit 01. Do not pop the stash unless a later unit names those paths.
- **Live gates.** Recrawl, R2 upload, and production deploy are paid/live. Units 10–12 may run them; they must not be “skipped as out of scope” if credentials work. Notify with `tg '<text>'` after those long runs.
- **GUI.** Any user-visible GUI change is verified in the browser, not by screenshot alone.
- **browser-use.** Stay on the **open-source Python library**, not Browser Use Cloud. Do not add `browser-use-sdk`.
- **fcrf send button.** Visual reference only (`/Users/diego/code/fcrf/frontend/src/components/Composer.tsx` and `.button-send` in `frontend/src/styles.css`). Do not port fcrf's Stop button, 8000-char cap, or Italian copy.

## Locked decisions

These are already decided. Units must not reopen them.

1. **Conversation is stateless on the worker.** The GUI holds `messages` in React state and sends the full truncated history on every POST. No conversation id, no KV transcript, no localStorage persistence. Refresh starts a new chat.
2. **API.** `POST /chat` JSON `{ messages: { role: "user" | "assistant", content: string }[] }`. Last message must be `user` with non-empty trimmed content. Worker maps `assistant` → Gemini `model`. Keep `prompt` as a one-turn alias: if `messages` is absent and `prompt` is a non-empty string, treat as `[{ role: "user", content: prompt }]`. Empty/malformed body → 400 `{ error: "empty_prompt" }`. Invalid roles/empty items/last-not-user → 400 `{ error: "invalid_messages" }`.
3. **POST body vs on-screen bubbles.** React may show an empty in-flight assistant bubble. The JSON sent to `/chat` must **not** include that bubble: it ends on the new user message. Stream the reply into the local empty assistant.
4. **Truncation.** Keep the last 20 messages. While the slice starts with `assistant`, drop the first item. If that would leave `[]`, 400 `empty_prompt`. Empty item content is rejected.
5. **Send button.** Round `ArrowUp` from `lucide-react`, ~2.75rem circle, inset on the right of the existing pill composer. `data-testid="send"`, `aria-label="Send"`. Disabled when empty or in-flight. Enter submits; Shift+Enter newline once the field is a textarea.
6. **Model.** Worker `GEMINI_MODEL=gemini-3.8-flash` in `agent/wrangler.toml`. Recrawl keeps using crawl's `MODEL` env unless it is unset; do not silently change crawl's model as part of unit 09.
7. **R2 layout.** `diego-giorgini-y4tfirbg/latest/extraction.md` is `CONTEXT_KEY`. Previous latest goes to `diego-giorgini-y4tfirbg/backup/YYYYMMDD/`. Do not upload `logs/` or `.DS_Store`.
8. **Production GUI API host.** Vite inlines `VITE_API_BASE_URL` at **build** time. Production build is `VITE_API_BASE_URL=https://askthebio-agent.diegobit.com pnpm build` with **no** `/chat` suffix (`ChatView` already appends `/chat`). Canonical GUI ship path is that env + `wrangler pages deploy dist` from `gui/` (dashboard-git is optional, not required).

## Units

| # | Name | Blocked by | Parallel with |
|---|---|---|---|
| 01 | [Git hygiene](20260917-askthebio-refresh-01-git-hygiene.md) | none | — |
| 02 | [Agent regression tests](20260917-askthebio-refresh-02-agent-tests.md) | 01 | 03, 04 |
| 03 | [GUI regression tests](20260917-askthebio-refresh-03-gui-tests.md) | 01 | 02, 04 |
| 04 | [Crawl regression tests](20260917-askthebio-refresh-04-crawl-tests.md) | 01 | 02, 03 |
| 05 | [browser-use upgrade](20260917-askthebio-refresh-05-browser-use.md) | 04 | 07 after 03 |
| 06 | [Crawl quality](20260917-askthebio-refresh-06-crawl-quality.md) | 05 | — |
| 07 | [Round send button](20260917-askthebio-refresh-07-send-button.md) | 03 | 05 |
| 08 | [Multi-turn conversation](20260917-askthebio-refresh-08-conversation.md) | 02, 07 | — |
| 09 | [gemini-3.8-flash](20260917-askthebio-refresh-09-gemini-38.md) | 08 | 10 |
| 10 | [Recrawl Diego Giorgini](20260917-askthebio-refresh-10-recrawl.md) | 06 | 08, 09 |
| 11 | [R2 upload](20260917-askthebio-refresh-11-r2-upload.md) | 10 | — |
| 12 | [Prepare deploy](20260917-askthebio-refresh-12-deploy.md) | 08, 09, 11 | — |

Frontier after 01: 02, 03, 04. Unit 09 waits on 08 so it cannot overlap `agent/src` / `agent/test` with conversation.

## Orchestrator

Do not implement. Do not edit `gui/`, `agent/`, or `crawl/`. Spawn implementers with the Task tool (`generalPurpose`, inherit). Packet: [implementer.md](20260917-askthebio-refresh-implementer.md).

1. Read this file and [TODO.md](TODO.md).
2. Pick the lowest ready unit (blockers `done`, not `wip`).
3. Mark it `wip` in the ledger.
4. Spawn one Task for that unit. Wait. If STATUS is not complete, spawn a follow-up Task with the correction checklist — still do not fix it yourself.
5. Mark `done` only when the implementer’s review STATUS is complete and the unit acceptance holds.
6. Repeat until 01–12 are done.

Parallel Tasks only when the table says so and allowed paths are disjoint. Never overlap 08 and 09. After 01, 02/03/04 may run together.
