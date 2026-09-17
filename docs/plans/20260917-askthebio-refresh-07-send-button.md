# 07: Round send button

**Outcome:** The main composer has a round up-arrow send button in the AskTheBio pill, in the spirit of fcrf. Tests cover it. This unit is committed on its own as requested.

**Blocked by:** 03 GUI regression tests.

## Scope

Allowed: `gui/src/components/**`, `gui/src/index.css` or Tailwind classes on the composer, `gui/src/__tests__/**` or colocated tests, `gui/src/lib/**` only if the composer needs a tiny helper.

Must not add conversation history (unit 08). Must not port fcrf Stop, char limits, or CSS variables.

## Visual reference

Read, do not copy-paste wholesale:

- `/Users/diego/code/fcrf/frontend/src/components/Composer.tsx` — `ArrowUp` from `lucide-react`, `type="submit"`, `data-testid="send"`, `aria-label` send, disabled when `!canSend`.
- `/Users/diego/code/fcrf/frontend/src/styles.css` — `.button-send`: `border-radius: 999px`, fixed ~2.75rem square, centered SVG, `stroke-width` ~2.25.

AskTheBio look: existing frosted pill (`bg-white/85`, `shadow-ink`, large radius). The current `rounded-inf` class is **not** a Tailwind utility; use `rounded-full` (or `rounded-[999px]`) on the field.

## Design (locked)

- Extract a small `Composer` in `gui/src/components/Composer.tsx`: textarea or input, form onSubmit, round send on the right, vertically centered on one line.
- Prefer a **textarea** with `rows={1}` now so unit 08 does not rip the field out again. Auto-grow is allowed if it stays ~20 lines of code (fcrf's `autoGrowTextarea` is the model). Skip ResizeObserver unless auto-grow is wrong on wrap.
- Send button: ink/black circle, light arrow, or inverted to match the page (dark glyph on light pill is fine). Not fcrf's `--accent`.
- Disabled when `!trim(message)` or `isLoading`.
- `lucide-react` is already in `gui/package.json`.
- Keep Enter-to-send. Shift+Enter inserts newline if textarea.
- No Stop button.

`ChatView` uses `Composer` and keeps its fetch logic.

## Acceptance

- [ ] Visible round send control with `data-testid="send"`.
- [ ] Click send with text → same `fetch` as Enter.
- [ ] Send disabled when empty and while loading.
- [ ] Existing SSE/rate-limit tests still pass; add send-button cases.
- [ ] Browser: type, click send, confirm the request fires (mock worker or local agent if running). Check desktop and a narrow viewport so the circle does not overflow the pill.

## Verification

- `cd /Users/diego/code/dg/askthebio/gui && pnpm test && pnpm lint`
- Browser pass of `/` composer (empty, filled, disabled-while-loading if you can stub slow fetch).
- Commit this unit when review passes, even if later units are open.

## Worktree safety

- Do not restyle Privacy / 404.
- Do not add a second icon library.

## Review

[Cursor review loop](20260917-askthebio-refresh-delegate.md), then commit `gui: add round send button to composer` (wording may vary; keep `gui:` prefix).
