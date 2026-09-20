# GUI Header Text Spacing Adjustment

**Outcome:**
When there are messages in the chat, reduce the vertical spacing between the header texts ("Ask The Bio", "of", and the persona name) so they are more compact, as requested in the user feedback.

## Scope

- Allowed: `gui/src/components/ChatView.tsx`.
- Must not touch: `agent/**`, `crawl/**`, `index.css`.

## Design

1. In `gui/src/components/ChatView.tsx`, the typography header container currently has unconditional `space-y-2` (8px gap):
   ```tsx
   <div
     className={cn(
       "text-center space-y-2 rounded-3xl px-8 py-4 transition-all duration-700 ease-out",
       messages.length > 0 ? "sticky top-4 z-20" : ""
     )}
   >
   ```
2. When `messages.length > 0`, reduce the inter-element vertical spacing to `space-y-0.5` (2px gap, keeping empty state at `space-y-2`):
   ```tsx
   <div
     className={cn(
       "text-center rounded-3xl px-8 py-4 transition-all duration-700 ease-out",
       messages.length > 0 ? "sticky top-4 z-20 space-y-0.5" : "space-y-2"
     )}
   >
   ```

## Verification Commands

- `cd /Users/diego/code/dg/askthebio/gui && pnpm test`
