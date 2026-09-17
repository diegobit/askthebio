# 12: Prepare deploy

**Outcome:** Agent Worker and GUI Pages are ready to ship: commands work, env/secrets named, tests green. If Wrangler is logged in, deploy both. If not, leave a short runbook that has already been dry-run as far as login allows.

**Blocked by:** 08 Multi-turn conversation, 09 gemini-3.8-flash, 11 R2 upload.

## Scope

Allowed: `agent/README.md`, `gui/README.md`, root `README.md` only if deploy commands are wrong, `gui/wrangler.toml` (do not rely on `[env.production.vars]` to bake Vite — see below), `gui/.env.example` (must be origin without `/chat`), `gui/package.json` scripts if a `pages:deploy` helper is missing, actual `wrangler deploy` / `wrangler pages deploy`.

Must not change product behavior. Must not rotate secrets or print them. Must not `--force` git push.

## What “the things” are

| Piece | Host | Canonical command |
|---|---|---|
| agent | Cloudflare **Worker** `askthebio-agent` | `cd agent && pnpm deploy` |
| gui | Cloudflare **Pages** `askthebio-gui` | `cd gui && VITE_API_BASE_URL=https://askthebio-agent.diegobit.com pnpm build && wrangler pages deploy dist` |
| data | Cloudflare **R2** `askthebio-data` | unit 11 |
| crawl | local only | not deployed |

`VITE_*` is inlined by Vite at **build** time. `wrangler pages deploy dist` does **not** apply `[env.production.vars]` from `gui/wrangler.toml`. Do not use dashboard-git as the required path (it is optional). `gui/.env.example` currently has `http://127.0.0.1:8787/chat`; ChatView already appends `/chat`, so the var must be the **origin only** (`http://127.0.0.1:8787` locally, `https://askthebio-agent.diegobit.com` in production).

## Implementation outline

1. `cd agent && pnpm test` and `cd gui && pnpm test`.
2. Production GUI build: `cd gui && VITE_API_BASE_URL=https://askthebio-agent.diegobit.com pnpm build`. Grep `dist/` for `127.0.0.1:8787` — must be absent; `askthebio-agent.diegobit.com` must be present; no `/chat/chat`.
3. `wrangler whoami`. If logged out, document `wrangler login` and stop deploys (still fill the runbook).
4. Confirm secret `GOOGLE_API_KEY` is set on the worker (`wrangler secret list` in `agent/`). Do not dump values. If missing, `wrangler secret put GOOGLE_API_KEY` only with the operator present — otherwise blocked.
5. Confirm `GEMINI_MODEL` is `gemini-3.8-flash` in deployed vars after deploy. Preview R2 bucket stays `askthebio-data-preview`; production reads `askthebio-data`.
6. CORS is `*` today; leave it.
7. Deploy worker (`cd agent && pnpm deploy`), then GUI (`wrangler pages deploy dist` from `gui/` after the production build). Smoke: https://askthebio.diegobit.com two turns.
8. Fix `gui/.env.example` and READMEs to the origin-only var + the commands above.
9. `tg 'askthebio deployed'` or `tg 'askthebio deploy blocked: …'`.

## Acceptance

- [ ] Tests pass. Production GUI `dist/` contains `askthebio-agent.diegobit.com` and not `127.0.0.1:8787`.
- [ ] README(s) list Worker deploy, the `VITE_API_BASE_URL=… pnpm build` + `wrangler pages deploy dist` path, and R2 pointer.
- [ ] `gui/.env.example` origin has no `/chat` suffix.
- [ ] Either both production deploys succeeded, or the blocker is credentials/login written in the unit’s notes — not a missing command.
- [ ] Smoke two-turn chat on the live GUI if deploy happened.

## Verification

- `pnpm test` in agent and gui; `pnpm build` in gui.
- `wrangler whoami`
- After deploy: browser two-turn smoke on the production host.
- Privacy page still loads.

## Worktree safety

- Do not commit `.dev.vars` or `.env`.
- Do not point production `VITE_API_BASE_URL` at localhost.

## Review

[Cursor review loop](20260917-askthebio-refresh-delegate.md) before flipping production. If the reviewer is satisfied on the runbook but Wrangler is logged out, unit can be `done` with deploy **blocked** only if the runbook is complete; record that in the ledger line.
