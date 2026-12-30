import type { SkyState } from "@/lib/sky";
import { STRIP_HEIGHT } from "@/lib/status-bar";

const VERTEX = `
attribute vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }
`;

/*
 * One full-screen pass, no textures. The grain is not a layer on top: it nudges which
 * color of the sky each pixel picks, so neighboring shades scatter into each other. It
 * depends only on the pixel position, so it holds still while the sky drifts under it.
 */
const FRAGMENT = `
precision highp float;
uniform vec2 uSize;    // CSS px
uniform float uScale;  // device px per CSS px
uniform vec3 uStops[5];
uniform vec3 uGlow;
uniform vec3 uSunColor;
uniform vec2 uSun;     // CSS px, from the top left
uniform float uSunlight;
uniform float uNight;
uniform float uStars;
uniform float uTime;
uniform float uBlend;   // 1 where the canvas must melt into solid colors above and below
uniform float uInset;   // CSS px at the top covered by the status bar strip

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec3 sky(float t) {
  vec3 c = mix(uStops[0], uStops[1], clamp(t / 0.28, 0.0, 1.0));
  c = mix(c, uStops[2], clamp((t - 0.28) / 0.26, 0.0, 1.0));
  c = mix(c, uStops[3], clamp((t - 0.54) / 0.24, 0.0, 1.0));
  return mix(c, uStops[4], clamp((t - 0.78) / 0.22, 0.0, 1.0));
}

vec3 toSrgb(vec3 lab) {
  vec3 r = vec3(
    lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z,
    lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z,
    lab.x - 0.0894841775 * lab.y - 1.291485548 * lab.z);
  r = r * r * r;
  vec3 c = clamp(vec3(
    dot(r, vec3(4.0767416621, -3.3077115913, 0.2309699292)),
    dot(r, vec3(-1.2684380046, 2.6097574011, -0.3413193965)),
    dot(r, vec3(-0.0041960863, -0.7034186147, 1.707614701))), 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  vec2 dev = vec2(gl_FragCoord.x, uSize.y * uScale - gl_FragCoord.y);
  vec2 px = dev / uScale;
  vec2 uv = px / uSize;
  float unit = min(uSize.y, uSize.x * 1.4);

  // On phones the canvas meets solid colors at the top (status bar) and at the bottom
  // (toolbar, keyboard gap). Grain and glow die out there so no seam shows.
  uv.y = max(px.y - uInset, 0.0) / (uSize.y - uInset);
  float rim = min(uv.y, 1.0 - uv.y);
  float edge = mix(1.0, smoothstep(0.0, 0.04, rim), uBlend);
  float glowEdge = mix(1.0, smoothstep(0.0, 0.16, rim), uBlend) * uSunlight;

  vec2 cell = floor(dev / max(1.0, floor(uScale * 0.75 + 0.5)));
  float n1 = hash(cell) + hash(cell + 71.7) - 1.0;
  float n2 = hash(cell + 143.3) - 0.5;

  // Lean the bands a little towards the sun so the sky is not a flat ruler gradient.
  vec2 toSun = (px - uSun) / unit;
  float lean = (uv.x - 0.5) * (uSun.x / uSize.x - 0.5) * 0.55 * uv.y * (1.0 - uv.y) * 4.0 * uSunlight;
  float t = uv.y + lean * mix(-1.0, 1.0, uNight) + n1 * mix(0.075, 0.058, uNight) * edge;
  vec3 col = sky(clamp(t, 0.0, 1.0));

  // Light around the sun: one wide wash, one tight halo, both broken up by the grain.
  // By night it hugs the horizon.
  vec2 flat_ = toSun * mix(vec2(1.0), vec2(0.75, 1.25), uNight);
  float d = length(flat_) * (1.0 + n1 * 0.16);
  float wash = exp(-d * d * mix(5.0, 6.0, uNight)) * mix(0.62, 0.5, uNight);
  float halo = exp(-max(d - 0.03, 0.0) * mix(9.0, 10.0, uNight)) * mix(0.9, 0.75, uNight);
  // By day the wash is nearly white: yellow over blue sky would turn green.
  col = mix(col, mix(uSunColor, uGlow, uNight), wash * glowEdge);
  col = mix(col, uGlow, halo * glowEdge);

  // The disc has no outline: a bloom of its own color swells out of it and the grain
  // dissolves the rim, so it reads as light in the sky and not as a circle on top.
  float r = length(toSun);
  float bloom = exp(-r * r * 150.0) * 0.6;
  float disc = (1.0 - smoothstep(0.026, 0.056, r + n1 * 0.006)) * 0.92;
  float sunEdge = mix(1.0, smoothstep(0.0, 0.07, rim), uBlend) * uSunlight;
  col = mix(col, uSunColor, max(bloom * glowEdge, disc * sunEdge));

  if (uStars > 0.0) {
    vec2 grid = px / 44.0;
    vec2 id = floor(grid);
    float seed = hash(id + 9.1);
    vec2 pos = vec2(hash(id + 3.7), hash(id + 5.3)) * 0.8 + 0.1;
    float size = 0.5 + 1.1 * pow(fract(seed * 57.0), 3.0);
    float star = 1.0 - smoothstep(size * 0.5, size * 0.5 + 0.8, length(fract(grid) - pos) * 44.0);
    float twinkle = 0.75 + 0.25 * sin(uTime * (0.5 + seed) + seed * 40.0);
    float height = 1.0 - smoothstep(0.1, 0.8, uv.y);
    col = mix(col, vec3(0.96, 0.0, 0.01),
      star * step(0.62, seed) * twinkle * height * uStars * edge * (0.4 + 0.6 * fract(seed * 91.0)) * (1.0 - wash));
  }

  col.x += n2 * mix(0.030, 0.021, uNight) * edge;
  gl_FragColor = vec4(toSrgb(col), 1.0);
}
`;

const UNIFORMS = ["uSize", "uScale", "uStops", "uGlow", "uSunColor", "uSun", "uSunlight", "uNight", "uStars", "uTime", "uBlend", "uInset"] as const;

/** Phones report a density of 3, which triples the work for grain nobody can resolve. */
const MAX_SCALE = 2;

export interface SkyRenderer {
  resize: () => void;
  draw: (state: SkyState, seconds: number) => void;
  /** Frees the GPU context now; browsers only allow a handful at a time. */
  dispose: () => void;
}

/** Returns null when WebGL is unavailable; the CSS gradient under the canvas stays visible. */
export const createSkyRenderer = (canvas: HTMLCanvasElement): SkyRenderer | null => {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;

  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("Sky shader failed to link", gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);

  // One triangle that covers the whole screen.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const u = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) as Record<
    (typeof UNIFORMS)[number],
    WebGLUniformLocation | null
  >;
  let width = 1;
  let height = 1;

  return {
    resize: () => {
      const scale = Math.min(window.devicePixelRatio || 1, MAX_SCALE);
      width = canvas.clientWidth || 1;
      height = canvas.clientHeight || 1;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.uSize, width, height);
      gl.uniform1f(u.uScale, scale);
      const phone = window.matchMedia("(pointer: coarse)").matches;
      gl.uniform1f(u.uBlend, phone ? 1 : 0);
      gl.uniform1f(u.uInset, phone ? STRIP_HEIGHT : 0);
    },
    draw: (state, seconds) => {
      gl.uniform3fv(u.uStops, state.stops.flat());
      gl.uniform3fv(u.uGlow, state.glow);
      gl.uniform3fv(u.uSunColor, state.sun);
      gl.uniform2f(u.uSun, state.sunX * width, state.sunY * height);
      gl.uniform1f(u.uSunlight, state.sunlight);
      gl.uniform1f(u.uNight, state.night);
      gl.uniform1f(u.uStars, state.stars);
      gl.uniform1f(u.uTime, seconds);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
};
