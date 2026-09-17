# 06: Crawl quality

**Outcome:** Same sites, better artifacts: valid ISO cutoff, readable `extraction.md`, LinkedIn prompt that actually hits Experience, domains restricted, fewer silent empty successes. No new sites, no doc parser, no library extract.

**Blocked by:** 05 browser-use upgrade.

## Scope

Allowed: `crawl/src/**`, `crawl/tests/**`, `crawl/README.md` if output filenames change.

Must not run a full Diego recrawl (unit 10). Must not implement `UserInput.docs`. Must not add sites.

## Evidence from current data (why these fruits)

Two generations exist: `crawl/out/extraction.md` (2025-11-30, gitignored) and R2/stashed `diego-giorgini-y4tfirbg/latest/extraction.md` (2025-09-06). After unit 01 the latter is not in the tree; this unit does not need it. Shared failures:

- **LinkedIn** is a stub: empty experience/education/posts; `interests` is LinkedIn ads/feed chrome (“Sales jobs in healthcare”, “LinkedIn puzzle spotlight”).
- **GitHub** `code_overview` is often `"Not available"`; uithub tool may not be used.
- **`knowledge_cutoff_date` is a one-element array** because of a tuple assignment. Tests in 04 may already have fixed `cutoff_now`; production merge must use it.
- **Website** is the richest source; keep that path, but stop wrapping the whole profile as a JSON fence if you add a markdown renderer.
- **X** prompt has “Check the from the most recent”.
- Customization `allowed_domains` is never passed into the browser.
- Failed agents store `{}` with no error string.
- Worker `CONTEXT_KEY` is `extraction.md`; crawl writes `<slug>.md`. Unit 11 needs `extraction.md`. Produce **both**: keep `<slug>.json` / `<slug>.md` and also write `extraction.md` (markdown) + `extraction.json` at `out_path` root so R2 staging is copy, not rename folklore.

## Do these (and only these)

1. **Cutoff** — string ISO timestamp, field name unchanged.
2. **Markdown renderer** — `extraction.md` / `<slug>.md` is headings + bullet facts from the Pydantic dump, not a giant ` ```json ` fence. Keep the raw JSON files for debugging.
3. **LinkedIn prompt** — start at the profile URL; open Experience, Education, About, Activity; copy recent posts by the person; **ignore** the logged-in home feed, ads, and “jobs you might be interested in”. Do not fill `interests` from those. Make `email` / `phone_number` / `website` optional (`str | None` or default `""` already — prefer optional so the model does not invent). Keep `experience` as a list that can be empty but the prompt must insist on scrolling the Experience section.
4. **allowed_domains** — pass into `Browser` and/or `Tools` per current browser-use docs. Website customization stays unrestricted.
5. **Failures** — if `final_result` / `structured_output` is missing, log and record `{ "error": "no_result", "url": ... }` instead of `{}`.
6. **X prompt** — fix the typo; keep 10 recent items.
7. **GitHub** — one prompt line: if README is thin, **call the uithub tool**. No new tools.
8. **Default verbose** — `verbose=False` in `main.py` so recrawl does not upload megabytes of conversation logs by accident. Callers can still pass `verbose=True`.

## Do not do

- Playwright-only LinkedIn scraper.
- Changing Chrome copy semantics beyond 05.
- HuggingFace schema expansion.
- Deduplicating website vs LinkedIn facts with an LLM merge pass.

## Acceptance

- [ ] Tests: cutoff is str; markdown renderer emits `# Name` and `## github` without a required json fence; LinkedIn prompt mentions Experience and forbids feed ads (string contains checks); `allowed_domains` for LinkedIn/X/HF/GitHub reach the Browser/Tools constructor (mock/spy or small helper return value); no-result writes `error`.
- [ ] `uv run pytest` green.
- [ ] `main.py` still lists the five Diego links.

## Verification

- `cd /Users/diego/code/dg/askthebio/crawl && uv run pytest`

## Worktree safety

- Do not delete `crawl/out/` ; it is local evidence for unit 10.

## Review

[Cursor review loop](20260917-askthebio-refresh-delegate.md).
