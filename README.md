<!-- LOGO -->
<h1>
<p align="center">
  <img src="https://askthebio.diegobit.com/favicon.ico" alt="Logo" width="128">
  <br>Ask The Bio
</h1>
</p>

This repo holds the code of a proof of concept for the AI Biographer!

Read the [accompanying article!](https://diegobit.com/post/ask-the-bio)

[Try it out](https://askthebio.diegobit.com) asking stuff about me 🙈.

### crawl/

Extract information from your socials/personal blogs into a JSON or markdown file.

### agent/

The agent service which receives the user question and routes the request to OpenAI (`gpt-6.1-terra`) through the Vercel AI SDK. Deployed as Cloudflare Worker `askthebio-agent`.

### gui/

The static website with multi-turn chat and privacy disclosure. Deployed as Cloudflare Pages `askthebio-gui` (`https://askthebio.diegobit.com`).

## Deployment

| Component | Target | Canonical command |
|---|---|---|
| **agent** | Cloudflare Worker (`askthebio-agent`) | `cd agent && pnpm deploy` |
| **gui** | Cloudflare Pages (`askthebio-gui`) | `cd gui && VITE_API_BASE_URL=https://askthebio-agent.diegobit.com pnpm build && wrangler pages deploy dist` |
| **data** | Cloudflare R2 (`askthebio-data`) | `bash crawl/scripts/stage_r2.sh` (see `agent/README.md`) |
