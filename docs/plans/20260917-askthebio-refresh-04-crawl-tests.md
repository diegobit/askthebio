# 04: Crawl regression tests

**Outcome:** `cd crawl && uv run pytest` covers routing, slugify, customization contracts, GitHub URL rewrite, and result aggregation **without** launching Chrome or calling an LLM.

**Blocked by:** 01 Git hygiene.

## Scope

Allowed: `crawl/tests/**` or `crawl/src/**` tests per existing layout (there are none; create `crawl/tests/`), `crawl/pyproject.toml` to add `pytest` as a dev dependency, tiny prefactors in `crawl/src/crawl.py` and `crawl/src/customizations/code_repo.py` that extract pure functions.

Must not upgrade `browser-use` (unit 05). Must not recrawl. Must not require `MODEL` or `GOOGLE_API_KEY`.

## Prefactors (make the change easy)

Extract and test these; keep names if you prefer slightly different ones, but they must be importable without starting browsers:

1. `slugify` — already in `crawl/src/crawl.py`.
2. `customization_for_link(link: Link) -> BaseCustomization` — today's `netloc` if/elif in `crawl_user` (github.com → `GitHub` with `name="github"`; gitlab/bitbucket → `CodeRepo`; huggingface.co → `HuggingFace`; linkedin.com → `Linkedin`; x.com → `X`; else `Website`).
3. `to_uithub_url(repo_url: str) -> str` — today's replace `github.com` → `uithub.com` plus `?accept=text%2Fplain&maxTokens=10000`.
4. `cutoff_now() -> str` — must return a **string** ISO timestamp. Today's production line assigns a **tuple** because of a trailing comma (`parsed_j["knowledge_cutoff_date"] = datetime.isoformat(datetime.now()),`). The test locks the intended string behavior. If you change production to match, that is in-scope here (it is a one-character bugfix, not a quality project).
5. `append_site_markdown(md: str, name: str, payload: dict) -> str` and JSON merge — enough to lock that a site key is added and markdown contains the name.

Do not instantiate `Agent`, `Browser`, or `subprocess.Popen` in tests. Patch those if a smoke test of `crawl_user` is tempting; a full `crawl_user` test is **not** required in this unit.

## Acceptance

- [ ] `slugify("Diego Giorgini") == "diego-giorgini"`; punctuation/spaces collapse; empty-ish input does not crash.
- [ ] URL routing table: github, www.github.com, gitlab, bitbucket, huggingface.co, linkedin.com, x.com, diegobit.com → expected class/name.
- [ ] Each customization: `prompt("Diego Giorgini")` includes the link URL; `result_class()` is a Pydantic model that can `model_validate` a minimal fixture dict (factory of required fields per model).
- [ ] `to_uithub_url("https://github.com/diegobit/askthebio")` matches current query shape.
- [ ] `cutoff_now()` returns `str`, not `tuple`.
- [ ] pytest is runnable via uv.

LinkedIn/GitHub/X/HF/Website models have many required strings. Build fixtures with empty strings/lists rather than weakening production models here (optional-fields are unit 06).

## Verification

- `cd /Users/diego/code/dg/askthebio/crawl && uv run pytest`
  Expected: pass, no Chrome windows, no network to uithub/github unless a test is explicitly marked and skipped by default. `to_uithub_url` must not call `requests.get`.

## Worktree safety

- Leave `browser-use==0.7.3` pinned until unit 05.
- `crawl/out/` stays gitignored.

## Review

[Cursor review loop](20260917-askthebio-refresh-delegate.md).
