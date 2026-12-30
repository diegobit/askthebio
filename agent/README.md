# askthebio / agent

Cloudflare Worker that exposes a `/chat` endpoint backed by OpenAI (`gpt-6.1-terra`) through the [Vercel AI SDK](https://ai-sdk.dev). It reads `extraction.json` from Cloudflare R2 (`askthebio-data`), streams SSE responses, rate-limits by IP, and optionally logs chat I/O to KV.

## Quick start
- Requirements: Node 22+, `pnpm`, Cloudflare Wrangler.
- Install deps: `pnpm install`
- Cloudflare auth: `wrangler login` (once).
- Set the OpenAI API key secret: `wrangler secret put OPENAI_API_KEY` (for `pnpm dev`, put `OPENAI_API_KEY=...` in `agent/.env`).
- Verify secrets: `wrangler secret list`.
- Run locally: `pnpm dev`.
- Run tests: `pnpm test`.

## Answer regression checks
The normal test suite mocks OpenAI. To compare answers with real inference, export
`OPENAI_API_KEY` and run `pnpm eval:answers` from this directory. This makes 16 paid
requests through the local Worker, eight per format. It uses a fixed public fixture
and synthetic questions, with no production storage or visitor logs. Both formats
use the same facts, including an updated project summary. Review the printed
answers as well as the assertions, since wording can vary.

## Deployment
Deploy worker to Cloudflare Workers (`askthebio-agent`):
```bash
cd agent && pnpm deploy
```

Deployed configuration (in `wrangler.toml`):
- `MODEL`: `gpt-6.1-terra`
- Production R2 bucket: `askthebio-data` (binding `R2`)
- Preview R2 bucket: `askthebio-data-preview`
- Context key: `diego-giorgini-y4tfirbg/latest/extraction.json`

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
- Response is `text/event-stream`, independent of the model provider: `data: {"text":"..."}` deltas to append in order, then `data: [DONE]`.
- If the model fails before the first token, the response is `502 {"error":"upstream_unavailable"}`. If it fails mid-answer, the stream carries `data: {"error":"upstream_unavailable"}` before `[DONE]`. The underlying error is only in the worker logs (`wrangler tail`).

## Switching model or provider
- Another OpenAI model: change `MODEL` in `wrangler.toml`.
- Another provider: add its AI SDK package (e.g. `@ai-sdk/google`), then swap `createOpenAI`, the API key and `providerOptions` in `src/index.ts`. The GUI needs no change.

## Storage (Cloudflare R2)
- The Worker reads the JSON object on every request. It drops nulls, empty strings
  and empty containers recursively and serializes without indentation. It preserves
  populated values including zero, false, post excerpts and links.
- A missing, invalid, empty or oversized JSON bio returns HTTP 503 before inference.
  The character limit applies after compaction. To switch back to Markdown, set
  `CONTEXT_KEY` to the corresponding `extraction.md` path and redeploy.
- To stage and sync local crawl output to R2:
  ```bash
  bash crawl/scripts/stage_r2.sh
  ```
  See `crawl/README.md` for details on rclone setup and backup structure.
