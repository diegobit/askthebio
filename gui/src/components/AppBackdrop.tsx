import { useEffect, useRef } from "react";
import { LOOP_SECONDS, START_PHASE, labToRgb, skyAt, type Lab } from "@/lib/sky";
import { createSkyRenderer } from "@/lib/sky-renderer";
import { createStatusBarTint } from "@/lib/status-bar";

/** The sun moves less than a pixel or so per frame at this rate, so more frames would not show. */
const FRAME_MS = 1000 / 20;
/** How long the sun takes to sink or rise when the color scheme flips. */
const SUNSET_MS = 1600;

const css = (color: Lab) => `rgb(${labToRgb(color).join(" ")})`;
const isDark = () => document.documentElement.classList.contains("dark");

export const AppBackdrop = () => {
  const backdropRef = useRef<HTMLDivElement>(null);
  const aboveRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const backdrop = backdropRef.current;
    const above = aboveRef.current;
    if (!backdrop || !above) return;

    const root = document.documentElement;
    const canvas = document.createElement("canvas");
    canvas.className = "app-sky";
    const statusBar = createStatusBarTint();
    let renderer = createSkyRenderer(canvas);
    if (!renderer) {
      // The CSS gradient stays. It follows the theme by itself, the status bar does not.
      const themeObserver = new MutationObserver(() => statusBar.reset());
      themeObserver.observe(root, { attributes: true, attributeFilter: ["class"] });
      return () => {
        themeObserver.disconnect();
        statusBar.dispose();
      };
    }
    backdrop.prepend(canvas);
    // The canvas replaces the CSS gradient, and the page canvas shows through below it.
    backdrop.style.background = "none";
    renderer.resize();

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let night = isDark() ? 1 : 0;
    let flip: { from: number; startedAt: number } | null = null;
    let timer = 0;
    let frame = 0;
    let top = "";
    let bottom = "";

    const render = () => {
      if (!renderer) return;
      const now = performance.now();
      const still = reducedMotion.matches;

      if (flip) {
        const progress = still ? 1 : Math.min(1, (now - flip.startedAt) / SUNSET_MS);
        const eased = progress * progress * (3 - 2 * progress);
        night = flip.from + ((isDark() ? 1 : 0) - flip.from) * eased;
        if (progress === 1) flip = null;
      }

      // Page time, not mount time: changing route must not restart the sky.
      const seconds = still ? 0 : now / 1000;
      const state = skyAt(START_PHASE + seconds / LOOP_SECONDS, night);
      renderer.draw(state, seconds);

      // Everything outside the canvas (iOS bars, overscroll, the keyboard gap) is painted
      // with the two end colors. They change only a few times a second, so write only then.
      const nextTop = css(state.stops[0]);
      const nextBottom = css(state.stops[4]);
      if (nextTop !== top) {
        top = nextTop;
        above.style.backgroundColor = top;
      }
      statusBar.set(top, { now: still });
      if (nextBottom !== bottom) {
        bottom = nextBottom;
        root.style.backgroundColor = bottom;
      }

      if (!still) schedule();
    };

    // A timer in front of requestAnimationFrame keeps the page asleep between frames, and
    // requestAnimationFrame itself never fires in a hidden tab.
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(render);
      }, flip ? 0 : FRAME_MS - 8);
    };

    const renderNow = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      render();
    };

    const reset = () => {
      backdrop.style.removeProperty("background");
      for (const element of [above, root]) element.style.removeProperty("background-color");
      top = "";
      bottom = "";
    };

    const handleContextLost = (event: Event) => {
      event.preventDefault(); // Allows the browser to restore it.
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      renderer = null;
      canvas.hidden = true;
      reset();
      statusBar.reset();
    };

    const handleContextRestored = () => {
      renderer = createSkyRenderer(canvas);
      if (!renderer) return;
      canvas.hidden = false;
      backdrop.style.background = "none";
      renderer.resize();
      renderNow();
    };

    const themeObserver = new MutationObserver(() => {
      if (!renderer) statusBar.reset();
      if ((isDark() ? 1 : 0) === night && !flip) return;
      flip = { from: night, startedAt: performance.now() };
      renderNow();
    });
    themeObserver.observe(root, { attributes: true, attributeFilter: ["class"] });

    const resizeObserver = new ResizeObserver(() => {
      if (!renderer || canvas.hidden) return;
      renderer.resize();
      renderNow(); // Resizing clears the canvas, so repaint before the browser shows it.
    });
    resizeObserver.observe(canvas);

    reducedMotion.addEventListener?.("change", renderNow);
    canvas.addEventListener("webglcontextlost", handleContextLost);
    canvas.addEventListener("webglcontextrestored", handleContextRestored);
    render();

    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      themeObserver.disconnect();
      resizeObserver.disconnect();
      reducedMotion.removeEventListener?.("change", renderNow);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
      renderer?.dispose();
      canvas.remove();
      reset();
      statusBar.dispose();
    };
  }, []);

  return (
    <div ref={backdropRef} className="app-backdrop isolate" aria-hidden="true">
      <div ref={aboveRef} className="app-sky-above" />
    </div>
  );
};
