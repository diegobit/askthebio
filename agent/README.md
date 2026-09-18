# askthebio / agent

Cloudflare Worker that exposes a `/chat` endpoint backed by Gemini (`gemini-3.8-flash`). It reads `extraction.md` from Cloudflare R2 (`askthebio-data`), streams SSE responses, rate-limits by IP, and optionally logs Gemini I/O to KV.

## Quick start
- Requirements: Node 20+, `pnpm`, Cloudflare Wrangler.
- Install deps: `pnpm install`
- Cloudflare auth: `wrangler login` (once).
- Set the Gemini API key secret: `wrangler secret put GOOGLE_API_KEY`.
- Verify secrets: `wrangler secret list`.
- Run locally: `pnpm dev`.
- Run tests: `pnpm test`.

## Deployment
Deploy worker to Cloudflare Workers (`askthebio-agent`):
```bash
cd agent && pnpm deploy
```

Deployed configuration (in `wrangler.toml`):
- `GEMINI_MODEL`: `gemini-3.8-flash`
- Production R2 bucket: `askthebio-data` (binding `R2`)
- Preview R2 bucket: `askthebio-data-preview`
- Context key: `diego-giorgini-y4tfirbg/latest/extraction.md`

## API
- `POST /chat` with JSON:
  ```json
  {
    "messages": [
      { "role": "user", "content": "Hello" },
      { "role": "assistant", "content": "Hi! How can I help?" },
      { "role": "user", "content": "Tell me about Diego" }
    ]
  }
  ```
- Single-turn backward compatibility: `{ "prompt": "..." }` is accepted as an alias for a single user message.
- Response is `text/event-stream` with Gemini SSE tokens.

## Storage (Cloudflare R2)
- Production extraction data is read from bucket `askthebio-data`.
- To stage and sync local crawl output to R2:
  ```bash
  bash crawl/scripts/stage_r2.sh
  ```
  See `crawl/README.md` for details on rclone setup and backup structure.
