/**
 * The sky behind the app, as plain numbers: palettes, the sun's orbit, and how both
 * change over one loop. `sky-renderer.ts` turns a `SkyState` into pixels.
 *
 * Light and dark mode are the two halves of one clockwise orbit. Light mode only ever
 * shows the upper half (sunrise → noon → golden hour), dark mode the lower half
 * (dusk → deep night → dawn). Each loop closes while the sun is off screen, between two
 * shades that look alike, so the missing half is never noticed.
 */

export type Rgb = [number, number, number];
export type Lab = [number, number, number];

interface Shade {
  /** Position in the loop, 0..1. Shades must be sorted by it. */
  at: number;
  /** Sky colors from the top of the screen to the bottom, at STOP_POSITIONS. */
  stops: [string, string, string, string, string];
  /** Color of the light around the sun. */
  glow: string;
  sun: string;
  /** How visible the stars are, 0..1. */
  stars: number;
}

export interface SkyState {
  stops: Lab[];
  glow: Lab;
  sun: Lab;
  stars: number;
  /** Sun center as fractions of the viewport, origin top left. */
  sunX: number;
  sunY: number;
  /** Strength of everything the sun does to the sky. 0 at the moment the loop closes. */
  sunlight: number;
  /** 0 = light mode, 1 = dark mode. */
  night: number;
}

export const LOOP_SECONDS = 120;
/** Where a fresh page load starts: the sun is in a corner in both modes. */
export const START_PHASE = 0.2;

const DAY: Shade[] = [
  // Sunrise
  { at: 0.03, stops: ["#a8c5ea", "#cfd8ee", "#f6e2df", "#fcd2b6", "#f8bf9a"], glow: "#ffe0bd", sun: "#fff6e8", stars: 0 },
  // Morning: the original AskTheBio gradient
  { at: 0.22, stops: ["#bcdcf7", "#dcebf5", "#f5f6ef", "#f9ebd3", "#fae0b8"], glow: "#ffe6bd", sun: "#fffaf0", stars: 0 },
  // Noon
  { at: 0.5, stops: ["#74b7f0", "#98cdf5", "#c0e1f8", "#e0f0f8", "#f3f5e6"], glow: "#ffffff", sun: "#ffffff", stars: 0 },
  // Afternoon
  { at: 0.72, stops: ["#8fc4ef", "#bbdaf1", "#e9eee0", "#fbeac2", "#fbdb9e"], glow: "#ffe2ac", sun: "#fff9ea", stars: 0 },
  // Golden hour
  { at: 0.9, stops: ["#a3bee8", "#d6cfe6", "#fad9c8", "#fdc694", "#f8b07c"], glow: "#ffd09a", sun: "#fff2dc", stars: 0 },
];

const NIGHT: Shade[] = [
  // Dusk
  { at: 0.16, stops: ["#1b2150", "#372e68", "#74426f", "#b85f52", "#cf7d47"], glow: "#ffb066", sun: "#ffd9a0", stars: 0.25 },
  // Blue hour
  { at: 0.36, stops: ["#101a44", "#1c2a63", "#36437f", "#5f588f", "#8f6586"], glow: "#e08a7a", sun: "#ffc890", stars: 0.6 },
  // Deep night
  { at: 0.48, stops: ["#070b20", "#0c1436", "#141f4b", "#1f2d60", "#2f3d70"], glow: "#4a5a96", sun: "#ffc890", stars: 1 },
  // Small hours
  { at: 0.55, stops: ["#081226", "#0d1e3e", "#153255", "#1c3a66", "#2f4b7b"], glow: "#6c78b2", sun: "#ffd0b0", stars: 0.95 },
  // First light
  { at: 0.67, stops: ["#10183f", "#212760", "#423f80", "#7c5496", "#ba7388"], glow: "#f0a59a", sun: "#ffdcc0", stars: 0.65 },
  // Dawn
  { at: 0.87, stops: ["#171d4b", "#2f2c6a", "#63427a", "#a45a70", "#cd7f68"], glow: "#ffb494", sun: "#ffe0c4", stars: 0.3 },
];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** Blending happens in OKLab so blue → peach passes through cream, not grey. */
export const hexToLab = (hex: string): Lab => {
  const n = parseInt(hex.slice(1), 16);
  const r = toLinear(((n >> 16) & 255) / 255);
  const g = toLinear(((n >> 8) & 255) / 255);
  const b = toLinear((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

export const labToRgb = ([L, a, b]: Lab): Rgb => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => Math.round(Math.min(1, Math.max(0, toGamma(c))) * 255)) as Rgb;
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixLab = (a: Lab, b: Lab, t: number): Lab => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const ease = (t: number) => t * t * (3 - 2 * t);

type Colors = Pick<SkyState, "stops" | "glow" | "sun" | "stars">;
type Orbit = Pick<SkyState, "sunX" | "sunY">;

const parse = (shades: Shade[]) =>
  shades.map((s) => ({
    at: s.at,
    colors: { stops: s.stops.map(hexToLab), glow: hexToLab(s.glow), sun: hexToLab(s.sun), stars: s.stars } as Colors,
  }));

const DAY_COLORS = parse(DAY);
const NIGHT_COLORS = parse(NIGHT);

const mixColors = (a: Colors, b: Colors, t: number): Colors => ({
  stops: a.stops.map((stop, i) => mixLab(stop, b.stops[i], t)),
  glow: mixLab(a.glow, b.glow, t),
  sun: mixLab(a.sun, b.sun, t),
  stars: mix(a.stars, b.stars, t),
});

const colorsAt = (shades: ReturnType<typeof parse>, phase: number): Colors => {
  const found = shades.findIndex((s) => s.at > phase);
  const next = found === -1 ? 0 : found;
  const from = shades[(next + shades.length - 1) % shades.length];
  const to = shades[next];
  const span = (to.at - from.at + 1) % 1;
  const travelled = (phase - from.at + 1) % 1;
  return mixColors(from.colors, to.colors, ease(travelled / span));
};

/** Slows the sun down in the corners and hurries it past the middle and off screen. */
const linger = (phase: number) => phase + 0.04 * Math.sin(4 * Math.PI * phase);

/** The sun jumps from one side to the other when the loop closes, so its light must be out by then. */
const sunlightAt = (phase: number) => ease(Math.min(1, Math.min(phase, 1 - phase) / 0.1));

const dayOrbit = (phase: number): Orbit => {
  const p = linger(phase);
  return { sunX: mix(-0.18, 1.18, p), sunY: 0.12 + 0.28 * (2 * p - 1) ** 2 };
};

const nightOrbit = (phase: number): Orbit => {
  const p = linger(phase);
  const u = Math.hypot(2 * p - 1, 0.1);
  return { sunX: mix(1.18, -0.18, p), sunY: 1.24 - 0.66 * u + 0.18 * u * u };
};

/** `night` eases from 0 to 1 when the color scheme flips, so the sun travels between the halves. */
export const skyAt = (phase: number, night: number): SkyState => {
  const p = ((phase % 1) + 1) % 1;
  const day = dayOrbit(p);
  const dark = nightOrbit(p);
  return {
    ...mixColors(colorsAt(DAY_COLORS, p), colorsAt(NIGHT_COLORS, p), night),
    sunX: mix(day.sunX, dark.sunX, night),
    sunY: mix(day.sunY, dark.sunY, night),
    sunlight: sunlightAt(p),
    night,
  };
};
