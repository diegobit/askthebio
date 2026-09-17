# 11: R2 upload

**Outcome:** New `extraction.md` is on Cloudflare R2 at `diego-giorgini-y4tfirbg/latest/extraction.md`, previous latest is under `backup/YYYYMMDD/`, worker `CONTEXT_KEY` still points at latest. Confirmed: this **is** Cloudflare R2.

**Blocked by:** 10 Recrawl Diego Giorgini.

## Scope

Allowed: a small staging directory (gitignored), rclone commands, optional `crawl/scripts/stage_r2.sh` if it stays <40 lines. README one-block update in `agent/README.md` if the copy command is wrong.

Must not upload `logs/`, `history.json`, `.DS_Store`, or Chrome profiles. Must not change bucket names in `agent/wrangler.toml` (`askthebio-data` / `askthebio-data-preview`).

## Facts (re-check on the day)

- rclone remote `askthebio:` — `provider = Cloudflare`, S3 endpoint `*.r2.cloudflarestorage.com`.
- List with `rclone lsd askthebio:askthebio-data` (root `askthebio:` ListBuckets 403s; the **bucket name is required**).
- Existing keys: `diego-giorgini-y4tfirbg/latest/extraction.md` and `.../backup/20251130/...`.
- Worker: `CONTEXT_KEY = "diego-giorgini-y4tfirbg/latest/extraction.md"`.

## Implementation outline

1. Stage:

```text
/tmp/askthebio-r2/diego-giorgini-y4tfirbg/latest/extraction.md
/tmp/askthebio-r2/diego-giorgini-y4tfirbg/latest/extraction.json   # optional but useful
```

Copy from `crawl/out/` (whatever unit 06 named the canonical files).

2. Backup current latest:

```bash
rclone copy askthebio:askthebio-data/diego-giorgini-y4tfirbg/latest \
  askthebio:askthebio-data/diego-giorgini-y4tfirbg/backup/YYYYMMDD \
  --exclude "logs/**" --exclude ".DS_Store" --exclude "history.json"
```

Use today's UTC date. If latest already matches the new files, still backup (cheap).

3. Upload new latest (`rclone copy` the staged `latest/` to `.../latest/`). Prefer replacing extraction.md/json only, not deleting unknown keys unless they are `.DS_Store`.

4. `rclone cat askthebio:askthebio-data/diego-giorgini-y4tfirbg/latest/extraction.md | head` — starts with `# Diego Giorgini`.

5. `tg 'askthebio R2 latest updated'`.

If rclone auth fails: write the exact commands into `agent/README.md` and stop with STATUS blocked on credentials. Do not print secret keys.

## Acceptance

- [ ] Remote `latest/extraction.md` is the new crawl (spot-check a LinkedIn/GitHub string from unit 10).
- [ ] A backup prefix exists for the previous latest.
- [ ] No conversation log files added to `latest/`.

## Verification

- `rclone ls askthebio:askthebio-data/diego-giorgini-y4tfirbg/latest`
- `rclone ls askthebio:askthebio-data/diego-giorgini-y4tfirbg/backup/` — new date folder.

## Worktree safety

- Staging lives in `/tmp` or gitignored `crawl/out/r2/`. Not `agent/diego-giorgini-y4tfirbg/` inside git.

## Review

[Cursor review loop](20260917-askthebio-refresh-delegate.md) for any script/README; the upload itself is verified by rclone listing.
