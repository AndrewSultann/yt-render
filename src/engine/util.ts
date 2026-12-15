// Small pure helpers. Everything the scene draws is a function of time, so a frame looks the same
// whichever Remotion worker renders it, in whatever order.

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const remap = (x: number, a: number, b: number) => (a === b ? (x >= b ? 1 : 0) : clamp01((x - a) / (b - a)));
export const smoothstep = (a: number, b: number, x: number) => {
  const t = remap(x, a, b);
  return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (t: number) => {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
};
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInCubic = (t: number) => Math.pow(clamp01(t), 3);
export const easeOutExpo = (t: number) => {
  const c = clamp01(t);
  return c >= 1 ? 1 : 1 - Math.pow(2, -10 * c);
};
export const easeOutBack = (t: number, s = 1.70158) => {
  const x = clamp01(t) - 1;
  return 1 + (s + 1) * x * x * x + s * x * x;
};
/** The gentlest in-out: peak speed 1.57x the average (easeInOutCubic peaks at 3x). For camera moves near a face. */
export const easeInOutSine = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));
/** A camera snap the way the reference's measure: it builds over a few frames and settles (smootherstep). easeOutCubic put
 *  28% of the move into the first frame, which the cut detector reads as a punch-in (round 53). */
export const easeSnap = (t: number) => {
  const c = clamp01(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
};
/** Smooth in and out, with most of the travel late: the camera flight's measured shape (teardown 4). */
export const easeFlight = (t: number) => {
  const c = clamp01(t);
  const k = Math.pow(c, 1.6);
  return k * k * (3 - 2 * k);
};

/** Deterministic PRNG (mulberry32). Never Math.random() in anything that draws. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash of an integer to [0,1). */
export const hash1 = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
};

/** 1D value noise in [-1, 1], smooth, deterministic. */
export function noise1(x: number, seed = 0) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash1(i + seed * 1013) * 2 - 1, hash1(i + 1 + seed * 1013) * 2 - 1, u);
}

/** Piecewise keys: [time, value] pairs, eased between with the given ease. */
export function keyed(t: number, keys: [number, number][], ease: (x: number) => number = easeInOutCubic) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i];
    const [t1, v1] = keys[i + 1];
    if (t <= t1) return lerp(v0, v1, ease(remap(t, t0, t1)));
  }
  return keys[keys.length - 1][1];
}
