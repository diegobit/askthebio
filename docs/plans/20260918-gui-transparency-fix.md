# GUI Bubble & Header Transparency Fix

**Outcome:**
1. The user message bubble has a solid high-contrast dark background in light mode (and light in dark mode), matching the composer send button (`bg-black/80 text-white dark:bg-white/90 dark:text-black`), instead of being transparent with white text.
2. The title header ("Ask The Bio of Diego Giorgini") has a transparent background during active chat instead of rendering an opaque pill (`bg-background/80 backdrop-blur-md`) over the background gradient.

## Scope

- Allowed: `gui/src/components/ChatView.tsx`.
- Must not touch: `gui/src/index.css`, `agent/**`, `crawl/**`.

## Design

1. **Header Transparency**:
   - In `gui/src/components/ChatView.tsx`, remove `bg-background/80 backdrop-blur-md` from the header container.
   - Retain `sticky top-4 z-20` so the title stays neatly positioned at the top of the viewport during chat.

2. **User Bubble Styling**:
   - In `gui/src/components/ChatView.tsx`, replace `bg-ink text-white` on the user message container with `bg-black/80 text-white dark:bg-white/90 dark:text-black`.
   - Directly mirrors the solid styling of the send button in `Composer.tsx`.

## Verification Commands

- `cd /Users/diego/code/dg/askthebio/gui && pnpm test`
