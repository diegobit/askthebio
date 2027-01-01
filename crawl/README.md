# Incremental recrawl

Run from this directory with uv and Node 24, in a checkout containing the Worker.
Use a private local account. Do not share run directories or run untrusted code
as the publishing user.

```bash
uv run recrawl
uv run recrawl --sources github,huggingface
uv run recrawl --sources x --x /private/path/posts.json
```

The default scan reads the production pair with cached Wrangler (offline npx)
or S3, then builds a candidate locally. It never writes to R2. Public scans
cover GitHub repository listings and detailed stars, the AskTheBio README
provider, Hugging Face model counters, posts and favorites. Missing entries
are never deleted. Review notices separately, including possible renames,
model membership changes and outdated summaries. No automated rewriting of
biographical prose. Existing LinkedIn history, X posts and unknown fields survive.

For X and LinkedIn supply a curated array of public posts with `--x` or
`--linkedin` and select the source explicitly. Each object must contain
exactly `url`, ISO `date`, `excerpt` and `public` set to true. Verify authorship,
public visibility and date before import. Never supply an account export.
No automatic social login or browser collection in this command.

Runs live in ~/.local/state/askthebio/<bucket>/<run-id>. Inspect review.diff,
report.json, next-state.json and both candidate files before approving.
Exit 0 means success, 2 means review or partial failure, 1 means a fatal error.
Partial scans preserve failed sources. Review is all-or-nothing for the selected
sources. Use a narrower scan to isolate independent changes.

## Publication

On geekom, use the signed-in Wrangler remote binding with Node 24 and cached
Wrangler 4.177.0. Run the default scan first to populate the account cache
or set R2_ACCOUNT_ID explicitly. Keep the same transport for all steps.

```bash
uv run recrawl probe --preview --binding
uv run recrawl rehearse --preview --binding
uv run recrawl --binding
uv run recrawl publish RUN_DIR --approve MANIFEST_SHA256 --binding
```

The rehearsal publishes a changed synthetic pair under a unique checks/
prefix in preview, verifies a second scan is unchanged, and restores from
the backup. It leaves preview latest untouched. Both checks are required
before production. Use --binding also for --publish-if-safe.

Alternatively configure R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY in the process
environment with scoped permissions. Never put them into run files. Start with
preview credentials. The preview probe writes synthetic data under a unique
checks/ prefix, exercises conditional writes and restoration, and leaves the
test pair for inspection. It never changes latest. Preview scans require a
compatible baseline. Do not replace an unknown legacy bio automatically.

```bash
uv run recrawl probe --preview
uv run recrawl --preview
uv run recrawl publish --preview RUN_DIR --approve MANIFEST_SHA256
```

Production requires a verified preview publication that changes JSON on the same account and policy. The probe alone does not qualify. For production omit --preview and scan again using the verified transport before approval.
Default Wrangler file downloads without --binding have no ETags and cannot be promoted. The first reviewed
publication initializes the private identity map. Use `uv run recrawl reject`
to stage rejection of all pending review items, inspect report.json, then
approve that run to remember exact rejections locally. Back up the private
state directory securely. Loss of state requires review.

Only after testing recovery and reviewing the first production run use
`uv run recrawl --publish-if-safe`. Only modest changes to known numeric
counters qualify. Pending text needs a fresh review scan. No scheduler is
installed. Failed sources can coexist with published independent metrics.

Each changed pair is backed up under backup/<run-id>/ before conditional
publication. JSON is authoritative. After interruption retry the same publish
command with its original digest. If Markdown alone has drifted, inspect it,
stage `uv run recrawl repair` and approve after comparing base.md and
extraction.md. Stop on concurrent changes. Production restore from backups
requires operator review. No automatic rollback or delete.

## Legacy browser extractor

The older extractor below writes local observations only. Never upload its raw output.

# askthebio / crawl

Crawler that spins up multiple Chrome sessions and uses `browser-use` agents to gather structured profile data about a person from GitHub/code hosts, LinkedIn, X, Hugging Face, and generic websites. Results are saved as JSON and Markdown for downstream use.

## Quick start

- Requirements: Python 3.12+, Google Chrome (macOS path `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`), and a Chrome profile that is already signed in to the sites you want to crawl.
- Export env vars in your shell:
  ```bash
  export MODEL=gemini-...
  export GOOGLE_API_KEY=sk-...
  ```
- Configure the person to crawl in `main.py` by editing the `UserInput` block (name, links, texts/docs if you add them).
- Run with `uv`:
  ```bash
  uv run main.py
  ```

## What it does
- Copies your Chrome profile into temp directories, launches Chrome instances managed by `browser-use`, and pools them for parallel crawling (`src/crawl.py`).
- Picks site-specific agent customizations under `src/customizations/` (GitHub, Hugging Face, LinkedIn, X, generic websites) to drive the browser and extract structured data models defined there.
- Writes aggregated outputs to `out/<slugified-name>.json`, `out/<slugified-name>.md`, `out/extraction.json`, and `out/extraction.md`; per-site artifacts (and optional conversation logs when `verbose=True`) land in `out/<site>/`.

## Auth / sessions
- The crawler reuses your local Chrome profile (`~/Library/Application Support/Google/Chrome/<profile>`). Make sure you are logged into the target sites in that profile before running.

## Notes and tweaks
- Adjust concurrency or verbosity via `crawl_user(..., concurrency=5, verbose=True)` in `main.py` (defaults to `verbose=False`).
- Chrome path and profile directory are currently macOS defaults; change them in `src/crawl.py` if your setup differs.
- To add new site behavior, create a new customization class (see `src/customizations/base_customization.py` for the interface) and extend the domain routing logic in `src/crawl.py`.
