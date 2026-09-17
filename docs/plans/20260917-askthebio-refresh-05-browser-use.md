# 05: browser-use upgrade

**Outcome:** Crawl uses current PyPI `browser-use` (0.13.x at planning time; install the latest 0.13+ on the day you run this). `uv run pytest` passes. A 10-second import/smoke of `Agent`/`Browser`/`Tools`/`ChatGoogle` succeeds. Chrome is still launched from a copied login profile so LinkedIn/X work.

**Blocked by:** 04 Crawl regression tests.

## Scope

Allowed: `crawl/pyproject.toml`, `crawl/uv.lock`, `crawl/src/**`, `crawl/tests/**`, `crawl/README.md` only for API-accurate commands.

Must not recrawl Diego (unit 10). Must not add Browser Use Cloud (`browser-use-sdk`, API keys for hosted browsers). Must not redesign extraction schemas except where the new library forces it.

## Docs to load before editing

Source of truth is the **installed package**, then these OSS pages:

- https://docs.browser-use.com/open-source/customize/agent/all-parameters.md
- https://docs.browser-use.com/open-source/customize/agent/output-format.md
- https://docs.browser-use.com/open-source/customize/tools/add.md
- https://docs.browser-use.com/open-source/customize/browser/real-browser.md
- https://docs.browser-use.com/open-source/examples/templates/parallel-browser.md

Ignore Cloud funnels even if they appear on OSS pages: `ChatBrowserUse`, `BROWSER_USE_API_KEY`, `@sandbox`, `browser-use-sdk`, API V2/V3/V4, hosted browsers. Do not follow https://docs.browser-use.com/open-source/quickstart.md as the integration path; it currently leads with Cloud. Keep `ChatGoogle` + local `Browser`.

Re-resolve every symbol against the installed package (`uv run python -c "import browser_use, inspect; ..."`). Docs drift.

## Migration map (0.7.3 → 0.13)

| Old | New |
|---|---|
| `from browser_use import Controller` | `from browser_use import Tools` |
| `Controller(output_model=Model)` | `Tools()` plus `Agent(..., output_model_schema=Model)` |
| `@controller.registry.action('…')` | `@tools.action(description='…')` |
| `Agent(..., controller=, browser_session=)` | `Agent(..., tools=, browser=)` |
| `from browser_use.llm import ChatGoogle` | `from browser_use import ChatGoogle` (confirm) |
| `Browser(cdp_url=..., headless=False)` after manual `Popen` | `Browser(executable_path=..., user_data_dir=copied_profile, profile_directory=..., headless=False)` or equivalent. Drop manual `--remote-debugging-port` if Browser launches Chrome itself. |
| `history.final_result()` JSON string | Still exists; prefer `history.structured_output` when `output_model_schema` is set. Keep a fallback so empty history does not crash. |
| `controller=` / `browser_session=` aliases | Do not rely on aliases in new code. |

`BaseCustomization.controller()` should become `tools()` returning `Tools`, or disappear if tools are built at the call site. Update all subclasses: `GitHub`, `CodeRepo`, `Linkedin`, `Website`, `X`, `HuggingFace`.

`GitHub.get_github_code`: keep as a custom tool. Parameter injection names must match docs (`browser_session: BrowserSession` if you need the page; this tool only needs `repo_url: str`).

`ChatGoogle(..., thinking_budget=0)`: re-resolve. If the kwarg is gone, use the closest cheap setting (`flash_mode` on Agent, or documented thinking flag). Do not enable expensive thinking by accident.

`save_conversation_path` still exists on Agent. Keep behind `verbose=True`.

`allowed_domains` on customizations is currently unused. Wiring it onto `Browser`/`Tools` is unit 06 unless the new API requires it to construct. Do not block this unit on that.

## Parallel browsers

Keep a pool of N independent `Browser` objects, each with its **own** `user_data_dir` copy of the signed-in Chrome profile (today: copy `~/Library/Application Support/Google/Chrome/<last_used>` into `/tmp/askthebio-profiles/<port-or-index>`). Do not point two agents at one live profile directory.

Wait for the browser to be usable instead of `time.sleep(1)` if Browser's own start already waits; delete the sleep if redundant.

## Implementation outline

1. `uv add "browser-use>=0.13"` (or pin the latest exact version after it installs). Drop `==0.7.3`.
2. Run `uv run python -c "from browser_use import Agent, Browser, Tools, ChatGoogle, ActionResult"` and fix imports until it works.
3. Migrate customizations, then `crawl.py`.
4. Update tests that imported `Controller`.
5. README: only the lines that would be wrong (import paths, run command). No tutorial rewrite.

## Acceptance

- [ ] `crawl/pyproject.toml` does not pin `0.7.3`.
- [ ] No remaining imports of `browser_use.Controller` unless the installed package still exports it *and* you are on Tools in production code.
- [ ] `uv run pytest` green.
- [ ] `crawl_user` still writes `out/<slug>.json` and `out/<slug>.md` for a **mocked** agent if you add that test; otherwise a manual dry import is enough here. Full recrawl is unit 10.
- [ ] README does not document `Controller` or `cdp_url` as the supported path if those APIs are gone.

## Verification

- `cd /Users/diego/code/dg/askthebio/crawl && uv run pytest`
- `uv run python -c "import browser_use; print(browser_use.__version__)"` — 0.13+
- Do not run `main.py` against LinkedIn in this unit.

## Worktree safety

- If uv pulls a giant extra stack, keep torch pins unless they block the install. If they block, record the conflict in the commit message and take the smallest pin change that installs.

## Review

[Cursor review loop](20260917-askthebio-refresh-delegate.md).
