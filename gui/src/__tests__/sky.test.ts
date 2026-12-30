import { describe, expect, it } from "vitest";
import { START_PHASE, hexToLab, labToRgb, skyAt } from "@/lib/sky";

const PHASES = Array.from({ length: 400 }, (_, i) => i / 400);

const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe("sky", () => {
  it("round-trips colors through OKLab", () => {
    expect(labToRgb(hexToLab("#bcdcf7"))).toEqual([0xbc, 0xdc, 0xf7]);
    expect(labToRgb(hexToLab("#070b20"))).toEqual([0x07, 0x0b, 0x20]);
  });

  it("never gets dark in light mode, nor bright behind the text in dark mode", () => {
    for (const phase of PHASES) {
      for (const stop of skyAt(phase, 0).stops) expect(luminance(labToRgb(stop))).toBeGreaterThan(0.4);
      for (const stop of skyAt(phase, 1).stops.slice(0, 3)) expect(luminance(labToRgb(stop))).toBeLessThan(0.12);
    }
  });

  it.each([0, 1])("has no jump in color anywhere in the loop, seam included (night=%i)", (night) => {
    for (const phase of PHASES) {
      const a = skyAt(phase, night).stops.flat();
      const b = skyAt(phase + 1 / 400, night).stops.flat();
      a.forEach((value, i) => expect(Math.abs(value - b[i])).toBeLessThan(0.02));
    }
  });

  it.each([0, 1])("hides the sun and its light when the loop closes (night=%i)", (night) => {
    for (const phase of [0, 0.9999]) {
      const { sunX, sunlight } = skyAt(phase, night);
      expect(sunX < -0.1 || sunX > 1.1).toBe(true);
      expect(sunlight).toBeLessThan(0.001);
    }
  });

  it("keeps the sun high by day, low by night, and in a corner on load", () => {
    for (const phase of PHASES) {
      expect(skyAt(phase, 0).sunY).toBeLessThan(0.45);
      expect(skyAt(phase, 1).sunY).toBeGreaterThan(0.7);
    }
    const day = skyAt(START_PHASE, 0);
    const night = skyAt(START_PHASE, 1);
    expect(day.sunX).toBeLessThan(0.25);
    expect(day.sunY).toBeLessThan(0.3);
    expect(night.sunX).toBeGreaterThan(0.75);
    expect(night.sunY).toBeGreaterThan(0.75);
    expect(night.sunY).toBeLessThan(1);
  });
});
