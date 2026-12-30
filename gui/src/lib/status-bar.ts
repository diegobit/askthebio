/**
 * Height in CSS px of the strip Safari reads the status bar color from. WebKit looks 4px
 * in from the edge and ignores the background of anything 10px thick or less.
 */
export const STRIP_HEIGHT = 12;

/** A new sample costs Safari a hit test and a message to its UI process. */
const RESAMPLE_MS = 250;

/**
 * Tints the iOS Safari status bar. Since Safari 26 `theme-color` is ignored: the color comes
 * from the frontmost fixed element at the top edge, or else from the `html` background,
 * which here is the color of the *bottom* of the sky.
 *
 * Safari looks again when a fixed element is added or removed, not when one changes color,
 * so a new color needs a new element.
 */
export const createStatusBarTint = () => {
  let color = "";
  let sampled: string | null = null;
  let sampledAt = 0;
  let strip: HTMLElement | null = null;

  const resample = () => {
    const next = document.createElement("div");
    next.className = "status-bar-tint";
    next.setAttribute("aria-hidden", "true");
    next.style.height = `${STRIP_HEIGHT}px`;
    next.style.backgroundColor = color; // Empty: the still color from the stylesheet.
    // Last in the body, outside any stacking context, so that nothing covers it.
    if (strip) strip.replaceWith(next);
    else document.body.append(next);
    strip = next;
    sampled = color;
    sampledAt = performance.now();
  };

  resample();

  return {
    /** Cheap to call on every frame. `now` skips the rate limit, for a color that will stay. */
    set(next: string, { now = false } = {}) {
      if (next !== color) {
        color = next;
        // The strip itself never lags behind the sky around it.
        if (strip) strip.style.backgroundColor = color;
      }
      if (strip && color !== sampled && (now || performance.now() - sampledAt >= RESAMPLE_MS)) resample();
    },
    /** Goes back to the stylesheet's color for the current theme. */
    reset() {
      color = "";
      resample();
    },
    dispose() {
      strip?.remove();
      strip = null;
    },
  };
};
