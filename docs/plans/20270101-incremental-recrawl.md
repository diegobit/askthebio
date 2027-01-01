# Incremental recrawl and safe publication

## Objective

Provide one deterministic CLI for manual, agent-driven and scheduled runs on geekom. The caller never decides which checks to skip. Scan the selected sources in full each time, merge only verified differences and preserve production history. A monthly profile refresh needs no persistent scan cursors or model dependency.

## 0. Close the unsafe path and define the data contract

Start implementation from current origin/main. The older checkout still handles Worker context differently. First retire the unguarded upload in `crawl/scripts/stage_r2.sh` and update its callers and deployment docs. Until the new publisher passes preview tests, make the old command exit with instructions and zero writes. Treat existing crawler output as untrusted observations, including on exit code zero.

- Add a build backend and `recrawl` entry point to `crawl/pyproject.toml`. From crawl, support `uv run recrawl` (dry run), `uv run recrawl --sources github,website`, and later `uv run recrawl --publish-if-safe`. No implicit writes from a scheduled invocation.
- Define a versioned v2 schema for observations and merge state. Register each field's source, stable identity, type, evidence, normalization and policy (automatic, review, frozen or forbidden). Keep operational metadata outside the public Worker context.
- Migrate once in a dry run from the full production JSON. Preserve unknown fields losslessly in the baseline and freeze them. Block publication if a field cannot be preserved safely. Never round-trip the baseline through lossy extraction models. Preserve legacy strings and associate IDs only with unambiguous matches. Review the migration diff manually before using it. Persist the identity map and decisions privately with recoverable backups. If missing, stop automatic publication and rebuild under review.
- Use synthetic fixtures based on the December login failures and January partial results. Tests must work without local crawl output, credentials or network.

## 1. Build the offline merge and validation gates

Start from `askthebio-data/diego-giorgini-y4tfirbg/latest/extraction.json`. Validate the expected person, source structure, field types and required content. Reject missing or malformed baselines, error objects, placeholders and access-wall text. Markdown is derived from JSON. Report drift separately and never import Markdown changes silently.

| Source | Identity and policy |
|---|---|
| Personal | Freeze supplied text, birth date and existing contact details. Never infer replacements. |
| GitHub | Public repository ID and canonical URL. Preserve historical names, distinguish forks, verify README revision. Freeze contributions if unavailable publicly. |
| Website | Canonical URL per post or favorite. Preserve dates, excerpts, about page, hobbies and links. Missing titles remain missing and never default to a description. |
| Hugging Face | Model ID. Map likes and downloads by field name. Keep the latest verified metrics without accumulating counter history. |
| X | Author and status ID. Preserve dates, direct links and excerpts. Distinguish replies, quotes and reposts. |
| LinkedIn | Employer, role and start date, institution and degree, issuer and credential ID, activity permalink. Preserve overlapping roles. Review title changes, conflicting current roles and changed end dates. |

Compare normalized facts. Ignore elapsed durations, ordering noise and check timestamps. Keep original date precision and store check times in the report. Preserve unchanged cutoff dates. Never infer deletions from absence. Flag summaries affected by changed facts. Keep the previous summary until an evidence-backed replacement is approved.

### Decisions and limits

- Evaluate each source independently. Failed sources remain unchanged. Reject incomplete sections and retain their prior contents. Report failures even when other sources publish. Identity mismatch, invalid baseline, unsafe content, unresolved dependencies or failed global validation block the whole candidate.
- Initially automate only explicitly allowlisted public numeric metrics on known entities. Configure per-field bounds and anomaly thresholds before enabling a metric. Permit ordinary decreases, review resets and unusual drops, freeze unconfigured fields. New entities, free text, ambiguous matches and removals require review. Keep rejected observations and approved removals in a durable private decision ledger keyed by identity and evidence digest. Suppress removed facts on later scans and report conflicting new evidence.
- Generate a safe-only candidate and a separate review diff. Never include pending prose in an automatic update. Revalidate each final candidate, including cross-field consistency and stale summaries. If a safe subset publishes, rebuild the pending proposal against the new baseline and request fresh approval.
- Run the actual Worker `prepareContext` from `agent/src/context.ts` with the deployed JSON key and configured limit. It accepts some invalid bio objects and throws on oversized JSON, resulting in HTTP 503. Validate content independently. Start with a proposed publish ceiling of the smaller of 100,000 compact characters and 80% of the deployed limit (currently 500,000). Measure production before rollout. Block oversize candidates and review growth without silently truncating history.

## 2. First release with public sources and dry runs

Use public GitHub and Hugging Face APIs with complete pagination and bounded retries. Scan RSS, archive pages and individual HTML pages for additions, edits and older omissions. No browser login for these sources. Leave X, LinkedIn and personal data untouched.

Use a private run directory outside Git for baseline, candidate JSON, deterministic Markdown, manifest, evidence references and report. Exclude cookies, profiles, credentials and raw pages. Report per-source outcomes, counts, changed fields, last successful checks and actionable failures. Return machine-readable outcomes for unchanged, ready, review required, published, repair required and failed. Keep notification content minimal. A repeat scan with identical evidence must yield no semantic changes and zero remote writes.

## 3. Prove manual publication in preview

Use an S3-compatible client against `askthebio-data-preview` first. Demonstrate conditional PUT with matching and stale ETags, create-only backups and readback. Fail closed if the client or bucket cannot enforce preconditions. Keep write credentials isolated from collectors and restrict production writes to the two latest objects and a dedicated backup prefix.

1. Seal a manifest containing target bucket and keys, baseline hashes and ETags, candidate JSON and Markdown hashes, selected decisions and policy version. Show the review diff and manifest SHA-256. Run `uv run recrawl publish <run-dir> --approve <manifest-sha256>` on the exact reviewed artifacts without another crawl. Approval confirms the reviewed diff only. Enforce all safety checks again. Reject changed artifacts, target, decisions, policy or baseline.
2. Lock concurrent local runs. Re-read the remote pair. Before changing latest, save exact originals locally and in a unique create-only remote backup per run ID. Verify backup hashes. Record missing Markdown explicitly. Never copy a whole prefix.
3. Publish JSON as the authoritative commit with If-Match. Read it back and verify the hash. On a lost response, compare remote content with the intended hash before retrying. Stop on competing writes. Keep pending ledger updates recoverable by committed JSON hash.
4. Derive Markdown from the verified JSON and conditionally replace the previous Markdown. Confirm both hashes and recheck JSON version. If interrupted after JSON publication, report partial success. On the next run detect stale Markdown. Dry runs only report it. An explicit repair or authorized publish may regenerate it after verifying the current JSON and backing up the old Markdown. Escalate unexplained edits. Never overwrite another writer or automatically revert valid JSON.
5. Exercise restoration from a verified backup through the same review and conditional publication path. Only enable production after preview recovery tests and a reviewed manual production dry run.

## 4. Enable unattended operation separately

Run twice with unchanged inputs to prove idempotence. Enable `--publish-if-safe` only after a successful manual publication and recovery drill. Use the same CLI from a monthly systemd user timer on geekom if scheduling is desired. Notify on review, expired sessions, partial failures and repair needs. Scheduling and notification setup are separate deployment decisions.

## 5. Add social sources independently

Start with a manually supplied LinkedIn export filtered to approved public fields. Assess account and privacy risks before enabling authenticated collection. For X or LinkedIn browser collection, provide interactive login and Playwright using the same dedicated Chromium profile on Linux. Avoid macOS defaults and the Bookmarks file prerequisite. Verify identity, public visibility, pagination and loaded sections. Detect 403s, login walls and skeletons. Support per-source retries. Never ingest private messages, owner-only analytics, email, phone, suggested profiles or unverified activity into candidates. If visibility is uncertain, omit the observation.

Any proposed summary must point to a verified passage in the changed source. Treat page instructions as untrusted. Reuse unchanged summaries and retain prior text on missing evidence or failed generation. Summary generation and the choice of caller are outside the CLI contract.

## Regression checklist

- Migrate legacy post strings and renamed repositories without losing unknown fields, dated roles, education, interests, excerpts or links. Verify a repeated migration is stable.
- Test missing titles, reversed Hugging Face metrics, ordinary counter declines, resets, stale AskTheBio provider summaries, invented citations and malicious page instructions.
- Exercise 403s, delayed education, wrong author, private contact details, duplicate posts, duration-only changes, title changes and approved removals that must stay removed.
- Mix a failed source with valid metrics and pending prose. Verify only independent approved fields can publish. Reject error payloads and oversized candidates with the real Worker integration.
- Reject changed manifests, candidate bytes and remote baselines. Test simultaneous writers, distinct same-day backups, lost PUT responses, interruption after JSON, Markdown repair and verified restore.
- Assert zero remote writes for dry runs, unchanged healthy runs, review-only outputs and failed preflight. Verify the exact remote write allowlist and byte-for-byte readback on success.

## Rollout record — 2027-01-01

The public-source CLI passed 82 tests. Wrangler remote bindings passed conditional writes and two isolated preview rehearsals including backup, restore and repeat scans. Production run `bc219efe2a444993b99f8bef53843c9c` added two public repositories and refreshed three download counts. Readback matched. Both the next scan and the safe publication command returned unchanged. The S3 transport has no live verification.

Remaining work includes automatic detection of edits within existing articles, durable removal decisions beyond exact proposal rejection, and interactive social collection. Social input currently requires curated public links. Scheduling remains a separate decision. For a Wrangler timeout, check the remote pair and resume the original approved run. Buffering and late replies may require a fresh process.
