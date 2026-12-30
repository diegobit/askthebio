import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STRIP_HEIGHT, createStatusBarTint } from "@/lib/status-bar";

const strips = () => [...document.querySelectorAll<HTMLElement>(".status-bar-tint")];

describe("status bar tint", () => {
  let tint: ReturnType<typeof createStatusBarTint>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["performance"] });
    tint = createStatusBarTint();
  });

  afterEach(() => {
    tint.dispose();
    vi.useRealTimers();
  });

  it("is thick enough for Safari to read", () => {
    expect(STRIP_HEIGHT).toBeGreaterThan(10);
    expect(strips()[0].style.height).toBe(`${STRIP_HEIGHT}px`);
    expect(strips()[0].parentElement).toBe(document.body);
  });

  it("shows a new color at once and puts in a new element for Safari to sample", () => {
    const [first] = strips();
    tint.set("rgb(1, 2, 3)");
    expect(strips()).toEqual([first]);
    expect(first.style.backgroundColor).toBe("rgb(1, 2, 3)");

    vi.advanceTimersByTime(300);
    tint.set("rgb(1, 2, 3)");
    const [second] = strips();
    expect(strips()).toHaveLength(1);
    expect(second).not.toBe(first);
    expect(second.style.backgroundColor).toBe("rgb(1, 2, 3)");

    vi.advanceTimersByTime(300);
    tint.set("rgb(1, 2, 3)");
    expect(strips()).toEqual([second]);
  });

  it("does not wait when the color is going to stay", () => {
    const [first] = strips();
    tint.set("rgb(1, 2, 3)", { now: true });
    expect(strips()[0]).not.toBe(first);
  });

  it("leaves nothing behind", () => {
    tint.dispose();
    tint.set("rgb(1, 2, 3)");
    expect(strips()).toEqual([]);
  });
});
