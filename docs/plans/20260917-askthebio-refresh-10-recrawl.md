# 10: Recrawl Diego Giorgini

**Outcome:** A new local crawl of Diego Giorgini exists under `crawl/out/`, materially better than the 2025-09 / 2025-11 artifacts on LinkedIn (experience filled, interests not ads), with GitHub/X/HF/website still present. Long run notified via `tg`.

**Blocked by:** 06 Crawl quality.

## Scope

Allowed: running `crawl/main.py`, reading `crawl/out/**` (gitignored). Code fixes **only** if the run hits a blocker that is a one-line regression from 05/06 (import crash, missing env). Quality issues that need another prompt pass: fix, re-run the failing site if you can isolate it; do not start a new architecture.

Must not `git add` `crawl/out`. Must not upload (unit 11). Must not commit API keys.

## Inputs

`crawl/main.py` already lists:

- LinkedIn `https://www.linkedin.com/in/diego-giorgini`
- GitHub `https://www.github.com/diegobit/`
- X `https://www.x.com/diegobit10`
- Hugging Face `https://www.huggingface.co/diegobit`
- Website `https://diegobit.com`

Keep that set. `verbose=False` unless you are debugging one site.

Env: `MODEL`, `GOOGLE_API_KEY` as `crawl/README.md`. Use whatever MODEL is already in the shell/dotenv; do not switch it to 3.8-flash unless crawl cannot run otherwise.

Chrome must be logged into LinkedIn/X/GitHub/HF in the profile `detect_profile_name` selects. If a site is blocked on login, record it and still keep other sites.

## Compare against current data before/after

Read `crawl/out/extraction.md` if present (Nov 2025) as the baseline. Goals:

| Site | Baseline problem | Pass if |
|---|---|---|
| LinkedIn | empty experience; ad “interests” | ≥1 real job (AI Technologies / Head of AI or equivalent); interests not a jobs-ad paragraph |
| GitHub | diegobit profile; askthebio repo | username `diegobit`; at least a few repos; cutoff is a string |
| X | handle diegobit10 | handle present; posts or repost summary |
| HF | 3 Italian Llama/Phi models | models list non-empty or honest zeros |
| Website | diegobit.com about/posts | La Spezia / AI / University of Pisa still recoverable |

Also merge **facts that only exist in the older R2 backup** if the new crawl drops them (Sep 2025 `latest` had a `## personal` birthdate block). After unit 01 that copy is **not** in the tree (`agent/diego-giorgini-y4tfirbg/` was stashed). Read it with:

```bash
rclone cat askthebio:askthebio-data/diego-giorgini-y4tfirbg/backup/20251130/extraction.md | head -20
# and/or the Sep-era latest if still present:
rclone cat askthebio:askthebio-data/diego-giorgini-y4tfirbg/latest/extraction.md | head -20
```

or `git stash show -p stash@{0} -- agent/diego-giorgini-y4tfirbg/latest/extraction.md` if rclone is down. Birthdate is optional — do not scrape it from nowhere; only carry it if that local/R2 source already has it, via `UserInput.texts`.

## Implementation outline

1. Confirm Chrome profile login (open LinkedIn once if needed). Do not revive `manual_logins.py` unless crawl cannot see cookies; if you must, keep it local/untracked.
2. `cd crawl && uv run main.py` (long). On failure, capture logs, fix only blockers, rerun.
3. Diff new `extraction.md` against the baseline table.
4. `tg 'askthebio recrawl finished'` (or failure).

## Acceptance

- [ ] `crawl/out/extraction.md` and `extraction.json` (or slug files plus extraction aliases from unit 06) exist and are newer than this unit's start.
- [ ] LinkedIn is not the ad-feed stub.
- [ ] Cutoff fields are strings.
- [ ] Telegram ping sent.

## Verification

- File mtimes and a short `rg` for `AI Technologies`, `diegobit`, `linkedin` in the new markdown.
- This unit is **live/paid**. If `GOOGLE_API_KEY` is missing, STATUS blocked with that gap — do not fake output.

## Worktree safety

- Ignore `out*`. Do not copy extraction into `agent/` in git.

## Review

[Cursor review loop](20260917-askthebio-refresh-delegate.md) on any code hotfix. The markdown artifact is reviewed by the table above, not by Cursor rewriting it.
