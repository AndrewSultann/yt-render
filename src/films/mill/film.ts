// The mill story as a film: the world, the cast and 25 shots locked to the tightened voice (src/words.json).
// the reference's grammar (teardown): a new place every ~2 s, the camera always moving, dissolves of ~7 frames
// between places, flights with long motion blur, snap zooms on reactions, in-world text for the key nouns.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { buildWorld, drawTally, lanternState, LT, MILL, MOON_DIR, MOON_SKY, World, RIVAL, sackGeometry, sackBandGeometry } from './world';
import { Actor, Arms, Pose } from '../../engine/cast';
import { Sky } from '../../engine/sky';
import { Snow, Motes, FlourCloud, Spark, Flames, RuinEmbers } from '../../engine/fx2';
import { easeInOutSine, easeSnap, rng } from '../../engine/util';
import { buildBlast, Blast } from '../../engine/vfx';
import { Fireball } from '../../engine/fireball';
import { clamp01, easeFlight, easeInOutCubic, easeOutCubic, easeOutExpo, easeInCubic, lerp, noise1, remap, smoothstep } from '../../engine/util';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D = 9 / 30; // dissolve length (round 94: 7 to 9 frames, the top of the reference's 5 to 9: full9's 7-frame dissolves at 5.0 and 21.1 s, between very different lights, stepped hard enough to count as two cuts 0.13 s apart)

export interface Cam {
  pos: THREE.Vector3;
  tgt: THREE.Vector3;
  fov?: number;
  roll?: number;
}

export interface Look {
  inside: boolean;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  env: number;
  envKind: 'night' | 'warm';
  moon: number;
  fog: string;
  fogDensity: number;
  clear: string;
  tint: [number, number, number];
  ink: number;
  bloom: number;
  bloomThreshold: number;
  grade: Partial<Grade>;
  shadow: [number, number, number]; // centre x, z, half size
  snow: number;
  motes: number;
  shafts: number;
}

const EXT: Look = {
  inside: false,
  hemiSky: '#5a6cd0', // round 112 (was #6c78c4): the reference's nights are royal blue, ours were lavender
  hemiGround: '#3a3050',
  hemi: 1.0,
  env: 0.9,
  envKind: 'night',
  moon: 1.6,
  fog: '#3a4a9e', // round 112 (was #4c5698)
  fogDensity: 0.012,
  clear: '#3a4a9e',
  tint: [0.8, 0.84, 1.04], // round 112 (was 0.84, 0.86, 1.0)
  // round 82: the set's ink lines on (they were off): the reference's 3D props carry ink silhouettes and edges like the cast,
  // and with them and no default depth of field our frames measure 18 to 29 on the sharpness check, from 15 to 23
  ink: 0.9,
  bloom: 0.4,
  bloomThreshold: 0.95,
  grade: { exposure: 1.15, lift: 0.115, gain: 0.9, sat: 1.35, contrast: 0.97, liftTint: [0.85, 0.85, 1.15] }, // round 112: sat 1.15, lift tint 0.92 0.8 1.12
  shadow: [0, 2, 16],
  snow: 1,
  motes: 0,
  shafts: 0,
};
const INT_DARK: Look = {
  ...EXT,
  inside: true,
  hemiSky: '#3a4c96',
  hemiGround: '#1a1426',
  hemi: 0.8,
  env: 0.55,
  moon: 3.2,
  fog: '#0c1024',
  fogDensity: 0.02,
  clear: '#0c1024',
  tint: [0.84, 0.9, 1.06],
  grade: { exposure: 1.3, lift: 0.11, gain: 0.9, sat: 1.12, contrast: 0.97, liftTint: [0.9, 0.82, 1.12] },
  shadow: [0, 0, 8],
  snow: 0,
  motes: 1,
  shafts: 1,
};
const INT_LIT: Look = {
  ...INT_DARK,
  hemiSky: '#6a4a3a',
  // the reference's darks are plum (palettes: #3F323E, #3F2C3E), ours were brown (#5E362C): the shadows lean violet
  hemiGround: '#1e1418',
  hemi: 0.3,
  env: 0.35,
  envKind: 'warm',
  moon: 1.0,
  fog: '#3a2228',
  fogDensity: 0.015,
  clear: '#3a2228',
  tint: [1.04, 0.95, 0.86],
  grade: { exposure: 0.95, lift: 0.115, gain: 0.9, sat: 1.06, contrast: 0.97, warm: -0.015, liftTint: [1.02, 0.84, 1.04] },
  bloom: 0.35,
  bloomThreshold: 1.1,
  motes: 0.6,
  shafts: 0.35,
};

/** A soft sky for image-based light: gradient dome and a few glows. */
function skyEnv(renderer: THREE.WebGLRenderer, top: string, horizon: string, ground: string, glows: [THREE.Vector3, string, number, number][] = []) {
  const s = new THREE.Scene();
  const dome = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTop: { value: new THREE.Color(top) }, uHor: { value: new THREE.Color(horizon) }, uGround: { value: new THREE.Color(ground) } },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform vec3 uTop, uHor, uGround; varying vec3 vDir;
      void main(){ float y = normalize(vDir).y;
        vec3 c = y > 0.0 ? mix(uHor, uTop, pow(y, 0.55)) : mix(uHor, uGround, smoothstep(0.0, 0.12, -y));
        gl_FragColor = vec4(c, 1.0); }`,
  });
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), dome));
  for (const [dir, color, size, i] of glows) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(i) }));
    m.position.copy(dir).setLength(40);
    s.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  return tex;
}

type Who = 'mole' | 'owner' | 'wa' | 'wb' | 'w1' | 'w2' | 'w3' | 'w4' | 'w5' | 'r1' | 'r2' | 'r3';

export interface Shot {
  id: string;
  /** a spot (x, z, radius) the blast's debris keeps clear of (an actor standing there) */
  clearDebris?: [number, number, number];
  /** hide the mill's fireball and smoke volume (a close shot inside the ruin: its smoke flickered across faces) */
  noBlast?: boolean;
  a: number;
  b: number;
  dissolve?: boolean; // comes in with a dissolve (else a cut)
  /** starts where the camera flies through a wall or window: the grade blends across the boundary (+-0.15 s)
   *  instead of switching in one frame, so the flight reads as one take (the reference's ref 2 0:12 to 0:44) */
  flyIn?: boolean;
  look: Look;
  stateT?: (t: number) => number; // the world's time for this shot (the explainer runs before the blast)
  cam: (t: number) => Cam;
  act?: (t: number, f: Film) => void;
  blur?: number; // motion-blur subframes at full quality
  shutter?: number; // in frames
  /** round 106: a ceiling on the adaptive shutter, in frames. the reference's snap zooms blur for a frame or two but his
   *  character's eyes still read mid-snap (ref 1 0.7 s); ours smeared Mole's face to a blob at 0.5 s */
  shutterMax?: number;
  grade?: (t: number) => Partial<Grade>;
  aperture?: number; // depth of field strength (default 1; 0 = off); the focus is where the camera aims
  /** the handheld wobble's strength (default 1). Round 77: the reference's camera is handheld most of the time, but 10 to
   *  16% of it is a steady push in or pull out and 1 to 5% a snap zoom on a steady frame; ours was 97% handheld */
  hand?: number;
  focus?: (t: number) => number; // focus distance override
}

// ---------------------------------------------------------------- camera helpers

function move(t: number, a: number, b: number, p0: THREE.Vector3, p1: THREE.Vector3, ease = easeInOutCubic) {
  return p0.clone().lerp(p1, ease(remap(t, a, b)));
}
function bez(t: number, a: number, b: number, p0: THREE.Vector3, c: THREE.Vector3, p1: THREE.Vector3, ease = easeFlight) {
  const f = ease(remap(t, a, b));
  return p0
    .clone()
    .multiplyScalar((1 - f) * (1 - f))
    .addScaledVector(c, 2 * f * (1 - f))
    .addScaledVector(p1, f * f);
}
/** A little life in every camera: a slow drift, as if handheld on a gimbal. */
function drift(p: THREE.Vector3, t: number, k = 1) {
  return p.clone().add(V(noise1(t * 0.6, 11) * 0.03 * k, noise1(t * 0.5, 12) * 0.02 * k, noise1(t * 0.55, 13) * 0.03 * k));
}
/** the reference's camera is never on a tripod: measured on his three, a shot's frame-to-frame jitter sits around 0.5 to
 *  2.5% of the frame width (measure.py's "handheld"), ours was 0.05 to 0.3 on every calm shot. A small aim and
 *  roll wobble at 2 to 6 Hz, scaled by distance so it's the same angle near or far. */
function handheld(c: Cam, t: number, k = 1) {
  const d = c.pos.distanceTo(c.tgt);
  // 0.006 rad at 2.4 + 5.5 Hz: about 0.2 degrees rms, simulated at measure.py's 10 Hz sampling to jitter 0.5
  const a = 0.006 * k;
  const yaw = (noise1(t * 2.4, 21) + 0.6 * noise1(t * 5.5, 22)) * a;
  const pitch = (noise1(t * 2.2, 23) + 0.6 * noise1(t * 4.7, 24)) * a * 0.8;
  const fw = c.tgt.clone().sub(c.pos).normalize();
  const r = fw.clone().cross(V(0, 1, 0)).normalize();
  const u = r.clone().cross(fw).normalize();
  c.tgt = c.tgt.clone().addScaledVector(r, yaw * d).addScaledVector(u, pitch * d);
  c.roll = (c.roll ?? 0) + noise1(t * 1.2, 25) * 0.005 * k;
  return c;
}
function shake(c: Cam, t: number, t0: number, amp: number, decay = 5) {
  const a = t >= t0 ? amp * Math.exp(-(t - t0) * decay) : 0;
  c.pos.x += noise1(t * 26, 1) * a;
  c.pos.y += noise1(t * 26, 2) * a * 0.7;
  c.tgt.x += noise1(t * 22, 3) * a * 1.3;
  c.tgt.y += noise1(t * 22, 4) * a;
  return c;
}

/** A continuous camera through keyframes: Catmull-Rom curves through the positions and the targets,
 *  run on a monotone-cubic timing so the speed changes smoothly between keys (no jerks at the joins).
 *  This is how the reference's long takes travel from place to place without a cut. */
type Key = { t: number; pos: THREE.Vector3; tgt: THREE.Vector3; fov: number };
function keyPath(keys: Key[]) {
  const n = keys.length;
  const cp = new THREE.CatmullRomCurve3(keys.map((k) => k.pos), false, 'centripetal');
  const ct = new THREE.CatmullRomCurve3(keys.map((k) => k.tgt), false, 'centripetal');
  // u(t): through (t_i, i/(n-1)), Fritsch-Carlson slopes
  const xs = keys.map((k) => k.t);
  const ys = keys.map((_, i) => i / (n - 1));
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m: number[] = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  m.push(d[n - 2]);
  const u = (t: number) => {
    if (t <= xs[0]) return 0;
    if (t >= xs[n - 1]) return 1;
    let i = 0;
    while (t > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const s = (t - xs[i]) / h;
    const h00 = 2 * s * s * s - 3 * s * s + 1, h10 = s * s * s - 2 * s * s + s, h01 = -2 * s * s * s + 3 * s * s, h11 = s * s * s - s * s;
    return h00 * ys[i] + h10 * h * m[i] + h01 * ys[i + 1] + h11 * h * m[i + 1];
  };
  const fovAt = (t: number) => {
    if (t <= xs[0]) return keys[0].fov;
    if (t >= xs[n - 1]) return keys[n - 1].fov;
    let i = 0;
    while (t > xs[i + 1]) i++;
    return lerp(keys[i].fov, keys[i + 1].fov, easeInOutCubic((t - xs[i]) / (xs[i + 1] - xs[i])));
  };
  return (t: number): Cam => {
    const k = u(t);
    return { pos: cp.getPoint(k), tgt: ct.getPoint(k), fov: fovAt(t) };
  };
}

// the word times we cut on (tightened voice)
const W = {
  you: 5.07,
  so: 9.16,
  andMiller: 12.54,
  blew: 13.25,
  workers: 14.17,
  hey: 15.27,
  across: 17.17,
  owner: 21.18,
  furious: 21.9,
  heHung: 22.61,
  nailed: 24.34,
  threw: 26.33,
  andIt: 27.95,
  air: 30.11,
  andOwner: 31.75,
  pulled: 32.77,
  then: 33.43,
  aSingle: 35.11,
  andWhole: 37.02,
  boom: LT.boom,
  see: 38.7,
  but: 41.0,
  catches: 43.33,
  thats: 44.95,
  one: 46.25,
  off: 47.68,
  theMiller: 48.55,
  andTheOwner: 51.78,
  end: 54.1, // 0.45 s after the last word: the reference ends on his last word, no hold (talking 99%+)
};
export const DURATION = W.end;

const PRE_BLAST = (t: number) => Math.min(t, 31.2);

/** a grade k of the way from g to h (every number, and the lift tint) */
function mixGrade(g: Grade, h: Grade, k: number): Grade {
  const o = { ...g } as Record<string, unknown>;
  for (const key of Object.keys(h) as (keyof Grade)[]) {
    const a = g[key];
    const b = h[key];
    if (typeof a === 'number' && typeof b === 'number') o[key] = lerp(a, b, k);
    else if (Array.isArray(b)) {
      const aa = (Array.isArray(a) ? a : [1, 1, 1]) as number[];
      o[key] = aa.map((x, i) => lerp(x, (b as number[])[i], k));
    }
  }
  const tg = g.liftTint ?? [1, 1, 1];
  if (!h.liftTint) o.liftTint = tg.map((x) => lerp(x, 1, k));
  return o as unknown as Grade;
}
const MACRO: Look = {
  ...INT_DARK,
  envKind: 'warm',
  hemiSky: '#5a4030',
  hemiGround: '#160e0a',
  hemi: 0.35,
  env: 0.3,
  moon: 0.15,
  shafts: 0,
  motes: 0.4,
  tint: [1, 0.92, 0.84],
  fog: '#120c0a',
  fogDensity: 0.0,
  clear: '#120c0a',
  bloom: 0.6,
  grade: { exposure: 1.15, lift: 0.11, gain: 0.9, sat: 1.06, contrast: 0.98, warm: -0.015, liftTint: [1.08, 0.9, 0.92] },
}; // the explainer's world: lit mill, before the blast

// ---------------------------------------------------------------- the long takes

/** Oner A (21.1 to 27.9): furious close-up, crane up into the beams as fifty lanterns light, whip down to
 *  the window being nailed, swing to the door and follow Mole out of it into the snow. */
const ONER_A = keyPath([
  { t: 21.0, pos: V(1.45, 1.28, 3.05), tgt: V(0.8, 1.62, 1.4), fov: 48 },
  { t: 22.5, pos: V(1.4, 1.32, 2.92), tgt: V(0.8, 1.62, 1.4), fov: 34 },
  // the crane rises straight up off the owner (he leaves through the bottom of frame, not half out the side)
  { t: 23.25, pos: V(1.55, 1.95, 3.15), tgt: V(0.95, 3.3, -0.4), fov: 52 },
  // pass under the beam at z 2.2 (lanterns #46, #54, #11 hang there at y 3.0): draft12q flew through them
  { t: 23.6, pos: V(1.3, 2.3, 2.2), tgt: V(0.6, 3.4, -0.9), fov: 54 },
  { t: 23.95, pos: V(0.9, 3.2, 1.4), tgt: V(-1.6, 3.9, -1.8), fov: 56 },
  // round 71: the window at the frame's centre left the worker small on the right edge, half behind a crate;
  // the reference centres whoever acts. Aimed between him and his boards, closer and a little higher, over the crate
  // round 110: the whip down to the window in 0.3 s (was 0.47)
  { t: 24.25, pos: V(-3.05, 1.8, 1.75), tgt: V(-4.15, 1.62, -0.75), fov: 50 },
  { t: 25.65, pos: V(-3.12, 1.78, 1.45), tgt: V(-4.17, 1.6, -0.8), fov: 50 },
  { t: 26.15, pos: V(1.2, 1.55, 0.2), tgt: V(0.47, 1.1, 3.01), fov: 50 },
  { t: 26.38, pos: V(0.6, 1.55, 0.9), tgt: V(0.05, 1.2, 3.2), fov: 50 },
  { t: 26.5, pos: V(0.3, 1.55, 1.5), tgt: V(0.14, 1.6, 3.7), fov: 50 },
  { t: 26.65, pos: V(0.15, 1.6, 2.35), tgt: V(0.32, 1.9, 4.6), fov: 50 },
  { t: 26.8, pos: V(0.3, 1.55, 3.3), tgt: V(0.5, 1.6, 5.45), fov: 50 },
  { t: 26.98, pos: V(0.5, 1.45, 4.4), tgt: V(0.7, 0.75, 6.5), fov: 50 },
  { t: 27.3, pos: V(1.45, 1.2, 5.0), tgt: V(0.7, 0.92, 6.5), fov: 52 },
  { t: 27.6, pos: V(2.45, 1.05, 6.4), tgt: V(0.7, 0.85, 6.5), fov: 50 },
  { t: 27.95, pos: V(2.25, 0.85, 7.9), tgt: V(0.6, 0.75, 6.2), fov: 48 },
]);
/** When a path crosses a wall plane at z (a door or a window): the moment the look switches inside/outside. */
function crossZ(f: (t: number) => Cam, a: number, b: number, z: number) {
  const s0 = Math.sign(f(a).pos.z - z);
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    if (Math.sign(f(m).pos.z - z) === s0) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
// round 30: the reference establishes a place with a vista (ref 1's sunrise hill, the castle at dusk: the setting
// big, the building small, sky and moon over it). The old flight hugged the rival's facade from 10 m and never
// showed the river it said we were across. Now: high over the near bank, the river a ribbon below, the rival
// small and glowing under the moon, then a long glide down over the water towards its windows.
// round 47: a swing, not a dolly (the old move pushed straight in at one angle: two seconds of the same picture).
// It starts upriver over the water with the rival's tower leading, and swings round to its glowing front and
// the moon over its roof, the far bank's cottages sliding past
const RIVAL_FLIGHT = keyPath([
  { t: 17.0, pos: V(-22.0, 6.5, -8.5), tgt: V(-4.0, 4.0, -18.3), fov: 58 },
  { t: 18.5, pos: V(-16.5, 5.2, -4.5), tgt: V(-3.5, 4.0, -18.3), fov: 60 },
  { t: 20.0, pos: V(-10.2, 4.0, -4.2), tgt: V(-3.2, 4.4, -18.3), fov: 60 }, // tilted up: the moon whole over the roof
  { t: 21.2, pos: V(-8.0, 2.6, -8.6), tgt: V(-3.3, 3.5, -18.3), fov: 56 },
]);
const ONER_A_DOOR = crossZ(ONER_A, 26.6, 27.1, 3.8);
/** how far oner A3 has turned to the open door (its light and grade go over to the night's) */
// round 53: 0.65 s with easeInOutCubic moved the camera 3 m/s at 1.7 m from Mole, a lurch the cut detector called a cut
const PULL_K = (t: number) => easeInOutSine(remap(t, 39.3, 41.9)); // round 85: 2.2 s peaked at 4.2% (full6), 2.6 s. Round 81: 1.5 s (round 80) still stepped 5.9% a tenth (full5); the pull is about x0.55, so it needs over 2 s at a sine's peak. Round 80: 1.05 s still stepped over 4% a tenth of a second, which measure.py calls a snap zoom; the reference's pull-outs are slow and steady
const A2_K = (t: number) => smoothstep(22.7, 23.5, t);
const DOOR_K = (t: number) => smoothstep(26.2, Math.min(26.75, ONER_A_DOOR), t);

/** Mole's flight out of the door (26.38 to 26.98): feet position. */
function moleArc(t: number) {
  const k = clamp01((t - 26.38) / 0.6);
  return V(lerp(0.1, 0.7, k), 0.36 + 1.1 * Math.sin(Math.PI * k) - 0.36 * k, lerp(3.0, 6.5, k));
}
/** ONER_A with the aim locked onto Mole while he flies, so he stays centred. */
function onerA(t: number): Cam {
  const c = ONER_A(t);
  const w = smoothstep(26.3, 26.45, t) * (1 - smoothstep(26.92, 27.1, t));
  if (w > 0) c.tgt.lerp(moleArc(t).add(V(0, 0.75, 0)), w);
  return c;
}
/** Mole thrown out of the door: standing by it, then an arc out into the snow, a bounce, sitting. */
function moleThrown(t: number, f: Film) {
  const a = 26.38;
  const land = 26.98;
  if (t < 25.9) return;
  if (t < a) {
    f.put('mole', V(0.1, 0.36, 3.0), { face: 'worried', turn: -0.5, arms: 'cross', look: -1, shake: Math.sin(t * 40) * 1.5 });
  } else if (t < land) {
    const k = (t - a) / (land - a);
    f.put('mole', moleArc(t), { face: 'shock', turn: 0.1, arms: 'flail', phase: t, emanata: 1, lean: -0.22 * k });
  } else {
    const s = 1 - 0.35 * Math.exp(-(t - land) * 9) * Math.cos((t - land) * 30);
    f.put('mole', V(0.7, 0.0, 6.5), { face: t > land + 0.35 ? 'sleepy' : 'shock', turn: 0.3, arms: 'down', squash: s, emanata: t > land + 0.35 ? 0 : 1 });
  }
}

/** Oner B (33.4 to 38.65): Mole shivering in the snow, the camera rises and flies in through the upper
 *  window to the swinging lantern, then whips back out and lands behind Mole as the mill goes up. */
const MOLE_OUT = V(3.75, 0.0, 15.2);
/** The quoted line "Hey Mole! Found the flour yet?" as spoken (word start, end). */
const HEY_WORDS: [number, number][] = [[15.24, 15.54], [15.65, 15.83], [16.13, 16.33], [16.33, 16.6], [16.6, 16.78], [16.78, 17.07]]; // after tighten.py
/** Mouth open at time t: a flap about 8 times a second inside the words, shut between them. */
function mouthOpen(t: number, words: [number, number][]) {
  for (const [a, b] of words) if (t >= a - 0.03 && t < b) return Math.sin((t - a + 0.03) * Math.PI * 2 * 8) > -0.35;
  return false;
}
/** Lip sync like the reference's: a new mouth shape every 2 frames inside a word (grin, open, "O", small), a closed
 *  smile between words; undefined outside the line so the face keeps its own mouth. */
function viseme(t: number, words: [number, number][]) {
  if (t < words[0][0] - 0.1 || t > words[words.length - 1][1] + 0.12) return undefined;
  for (const [a, b] of words) {
    if (t >= a - 0.03 && t < b) {
      const k = Math.floor((t - a + 0.03) * 15);
      const h = Math.abs(Math.sin(k * 12.9898 + a * 78.233) * 43758.5453) % 1;
      return k === 0 ? 2 : h < 0.4 ? 3 : h < 0.65 ? 2 : h < 0.85 ? 4 : 1;
    }
  }
  return 1;
}
/** Mole behind the workbench for the explainer. */
const MOLE_BENCH = V(4.28, 0.78, 1.0);
const ONER_B_INPATH = keyPath([
  // round 129: the moon high in a corner and the land filling the frame, like the reference's night openings (ref 1 0:33 to
  // 0:43: sky a quarter of the frame at most); ours tilted 20 degrees up into half a frame of empty sky
  { t: 33.3, pos: V(4.95, 0.85, 17.95), tgt: V(6.9, 3.25, 8.6), fov: 50 },
  { t: 33.62, pos: V(4.9, 0.88, 17.9), tgt: V(6.8, 3.1, 8.65), fov: 50 },
  { t: 34.15, pos: V(4.7, 0.96, 17.65), tgt: V(3.7, 1.27, 15.15), fov: 46 },
  { t: 34.85, pos: V(4.4, 1.0, 17.1), tgt: V(3.65, 1.3, 15.0), fov: 46 },
  { t: 35.3, pos: V(3.9, 3.4, 10.5), tgt: V(3.4, 5.0, 4.0), fov: 50 },
  { t: 35.62, pos: V(3.4, 5.1, 4.7), tgt: V(3.0, 4.4, 2.0), fov: 52 },
  { t: 35.88, pos: V(3.3, 4.85, 3.2), tgt: V(2.4, 3.4, 0.8), fov: 50 },
  { t: 36.5, pos: V(2.85, 3.55, 1.5), tgt: V(2.1, 3.05, 0.2), fov: 42 },
  { t: 37.05, pos: V(2.65, 3.35, 1.15), tgt: V(2.1, 3.05, 0.2), fov: 40 },
]);
const ONER_B_OUTPATH = keyPath([
  { t: 37.05, pos: V(2.65, 3.35, 1.15), tgt: V(2.1, 3.05, 0.2), fov: 40 },
  { t: 37.3, pos: V(3.25, 4.85, 3.3), tgt: V(2.3, 3.3, 0.6), fov: 44 },
  { t: 37.45, pos: V(3.45, 5.1, 4.9), tgt: V(3.0, 4.0, 1.5), fov: 48 },
  // lands behind Mole 0.2 s before the boom: the intact mill, its lit windows, Mole small in front of it
  { t: W.boom - 0.2, pos: V(4.7, 0.95, 17.55), tgt: V(0.3, 3.0, 6.0), fov: 50 },
  { t: W.boom, pos: V(4.66, 0.94, 17.42), tgt: V(0.3, 3.05, 6.0), fov: 49.5 },
]);
const ONER_B_IN = crossZ(ONER_B_INPATH, 35.3, 36.0, 3.8);
const ONER_B_OUT = crossZ(ONER_B_OUTPATH, 37.1, 37.6, 3.8);

/** Oner C (9.1 to 15.2): low behind the owner as he hangs his lanterns, dolly left to Mole blowing them
 *  out (snap zoom on "blew"), whip across to the two workers laughing. */
const ONER_C = keyPath([
  { t: 9.0, pos: V(3.3, 0.8, 2.55), tgt: V(0.4, 2.5, -0.5), fov: 54 },
  { t: 10.6, pos: V(2.5, 0.88, 2.6), tgt: V(-0.4, 2.65, -0.65), fov: 54 },
  { t: 12.2, pos: V(1.6, 0.95, 2.75), tgt: V(-1.2, 2.8, -0.8), fov: 54 },
  { t: 12.75, pos: V(-1.0, 1.05, 3.1), tgt: V(-2.8, 1.85, 1.55), fov: 54 },
  { t: 13.15, pos: V(-1.5, 1.05, 3.05), tgt: V(-2.9, 1.95, 1.65), fov: 54 },
  { t: 13.95, pos: V(-1.7, 1.1, 2.9), tgt: V(-2.9, 1.95, 1.65), fov: 54 },
  // the whip lands wide on the whole crowd laughing (the reference's wides are full of people)
  // round 110: the whip in 0.2 s, not 0.35 (the reference's whips blur for two or three frames, then land: ref 1 0.7 to 0.8 s)
  { t: 14.15, pos: V(0.2, 1.35, 1.7), tgt: V(2.4, 1.5, -0.85), fov: 54 },
  { t: 15.25, pos: V(0.55, 1.3, 1.55), tgt: V(2.4, 1.5, -0.85), fov: 52 },
]);

/** the opening's extra exposure (hook, darkness, poster, flight), from draft7's per-section measure */
const OPEN_EXP = 2.0;
const OPEN_EXP_EXT = 1.45; // round 112 (was 1.75): the opening flight measured 0.57, the reference's nights 0.32 to 0.36

/** round 88: Mole's hammer in the hook's second shot: a slow lift, a fast blow, on the words */
const HOOK_HITS = [2.86, 3.38, 3.9, 4.42];
const MOLE_AT = V(-0.95, 0.36, 1.4); // on the open floor south of the millstone platform, the stone turning behind him
/** where the camera looks in the hook's second shot: between Mole and his crates, a touch above */
const f2 = (m: THREE.Vector3, k: number) => V(m.x + 0.1, lerp(1.3, 1.22, k), m.z - 0.25);
const MOLE_HITS = (t: number) => {
  // 'knock': phase 0.25 is the hammer raised, 0.75 the blow on the crate. Each blow lands in 0.1 s, then the hammer
  // comes back up over 0.3 s
  let ph = 0.25;
  for (const h of HOOK_HITS) ph += 0.5 * smoothstep(h - 0.1, h, t) + 0.5 * smoothstep(h + 0.08, h + 0.4, t);
  return ph;
};

export const SHOTS: Shot[] = [
  {
    id: 'hook: Mole in the dark',
    a: 0,
    b: 2.55,
    look: INT_DARK,
    shutterMax: 0.25, // round 106
    // draft7: the first 9 s averaged luma 0.22 (every frame "dark"); the reference's hits open bright and his moonlit
    // nights stay periwinkle and readable. Its weakest video (ref 4) is the dark one.
    grade: () => ({ exposure: OPEN_EXP * (INT_DARK.grade?.exposure ?? 1) }),
    // the reference's hooks travel: a mid-shot of the character with the thing he's on about, a snap zoom onto it on
    // the word ("a single lamp"), then ease back to his face (ref 1 0:00 to 0:03)
    cam: (t) => {
      const pos = bez(t, 0, 1.45, V(0.9, 1.22, 3.75), V(0.9, 1.3, 2.9), V(0.3, 1.32, 2.62), easeOutCubic);
      // round 43: the reference's hook cuts to the story's object in the first second (ref 1: the dragon's mouth at 0.8 s).
      // Ours pushes into a two-shot of Mole and his lamp on "refused", so the blow-out reads close (it was a
      // glow in the corner of a wide), then glides to his face for "a single lamp"
      const L = easeInOutCubic(remap(t, 0.3, 0.62));
      const F = easeInOutCubic(remap(t, 1.15, 1.55));
      const back = easeInOutCubic(remap(t, 2.12, 2.55));
      const base = V(-3.1, 1.32, 2.15);
      // round 54: the snap aimed at the lamp, and Mole's face sat half off the right edge as he blew it out (draft29
      // hook sheet, 0.5 to 1.3 s); it aims between the lamp and his face now, both whole in the frame
      const tgt = base.clone().lerp(V(-3.25, 1.8, 2.0), L).lerp(V(-3.2, 1.7, 2.0), F).lerp(base, 0.45 * back);
      // round 70: the reference's first frame is a mid shot, the character and the story's object both big (ref 1 0:00); ours
      // opened on a full-length wide for 0.4 s before the snap. It opens at 38 degrees now, knees up
      return shake({ pos: drift(pos, t), tgt, fov: lerp(lerp(38, 27, L), 31, F) + 7 * back }, t, 1.5, 0.02, 6);
    },
    act: (t, f) => {
      // he blows his own lantern out on "refused" (0.61): the claim acted out on the first second
      const blow = t > 0.5 && t < 1.0;
      f.put(
        'mole',
        V(-3.0, 0.36, 1.85),
        blow
          ? { face: 'blow', turn: -0.55, arms: 'down', tilt: 0.06, emanata: 0.6 + 0.4 * Math.sin(t * 30), bob: -3 * smoothstep(0.5, 0.62, t) }
          : { face: t > 1.5 && t < 2.15 ? 'smirk' : 'smug', turn: t < 0.5 ? 0.1 : 0.35, arms: 'cross', look: t > 1.5 && t < 2.15 ? -0.6 : t < 0.5 ? -0.5 : 0.5, bob: Math.sin(t * 2.1) * 2, blink: Math.abs(t - 2.3) < 0.05 },
      );
    },
  },
  {
    id: 'he worked in pitch darkness',
    a: 2.55,
    b: 5.0,
    look: INT_DARK,
    grade: () => ({ exposure: OPEN_EXP * (INT_DARK.grade?.exposure ?? 1) }),
    // round 88: Mole stood mid-frame groping the air, the camera tracking him so he never moved in the frame, a lit
    // window behind him: "worked" was not acted and "pitch darkness" had a glow in it. the reference's hook acts every claim
    // with the camera travelling past things (ref 2: the saw on the rail, then the fly-past). Now he works in the
    // dark: he nails a crate shut on the beat of the line (the hammer over his head, down in front of his vest),
    // while the camera arcs round him and the millstone, posts and beams slide past behind. A flour puff off the lid
    // read as grainy specks: left out. The rig's own 'hammer' only strikes upward (the window planks in oner A3)
    cam: (t) => {
      const k = easeInOutSine(remap(t, 2.5, 5.05));
      const th = lerp(0.55, 1.35, k); // the arc round him, in radians from +x (round 88: wide, so the stone and posts slide past)
      const r = lerp(2.7, 2.25, k);
      const pos = V(MOLE_AT.x + Math.cos(th) * r, lerp(2.05, 1.9, k), MOLE_AT.z + Math.sin(th) * r);
      return { pos: drift(pos, t, 0.6), tgt: f2(MOLE_AT, k), fov: 46 };
    },
    act: (t, f) => {
      const ph = MOLE_HITS(t);
      f.put('mole', MOLE_AT, { face: 'determined', turn: 0.25, arms: 'knock', phase: ph, look: 0.3, bob: -5 * Math.max(0, -Math.sin(ph * Math.PI * 2)) });
      // the crate under his hammer, just in front of him
      f.prop(f.crates, f.beside(MOLE_AT, 0.1), 0.42);
    },
  },
  {
    id: 'You see, the king promised (poster)',
    a: 5.0,
    b: 6.85,
    dissolve: true,
    // the same shadow region as the flight it runs into: different ones jumped on a continuous move (6.87 s)
    look: { ...EXT, shadow: [-1, -8, 26] },
    grade: () => ({ exposure: OPEN_EXP_EXT * (EXT.grade?.exposure ?? 1) }),
    cam: (t) => ({ pos: drift(move(t, 4.9, 6.9, V(4.1, 0.95, 8.4), V(3.65, 1.25, 7.55), easeOutCubic), t), tgt: move(t, 4.9, 6.9, V(3.32, 1.45, 5.5), V(3.3, 1.55, 5.5)), fov: 46 }),
  },
  {
    id: 'flight: to whichever mill (both mills)',
    a: 6.85,
    b: 9.1,
    // round 45: the reference's night wides are crisp (silhouettes clear to the horizon); ours sat in a lavender fog with
    // the moon's glint on the river blooming into two white blobs
    look: { ...EXT, shadow: [-1, -8, 26], fogDensity: 0.006, bloom: 0.22, snow: 0.3 }, // round 62: full snow streaked by the flight's open shutter buried the mills; round 63: 0.5 still streaked the near half at 1:1
    grade: () => ({ exposure: OPEN_EXP_EXT * (EXT.grade?.exposure ?? 1) }),
    blur: 4,
    shutter: 0.35, // round 109 (was 0.5); round 95: a full frame took the flights to a Laplacian of 6 to 8 (the reference's frames hold 20 or more through his flights); half a frame still streaks in one piece
    // round 30: "whichever mill" shows both mills. The old rise went up our mill's back wall (a 1 s smear of
    // stone at 8 s) and ended over its roof with the rival hidden behind it. Now it pulls back off the poster,
    // swings east and settles high over the bank: our mill's roof on the right, the river, the rival glowing
    // on the far bank left of centre (the reference's establishing wides: the place big, the buildings small)
    // round 75: two villagers walk home along the bank with lit lanterns (the reference's wides always have tiny people)
    act: (t, f) => {
      // across the yard east of our mill, between it and the near cottage (the bank behind is hidden by that cottage)
      const k = remap(t, 6.85, 9.1);
      const gy = (x: number, z: number) => 0.18 * Math.sin(x * 0.7 + z * 0.3) * Math.sin(z * 0.9 - x * 0.2) + 0.12 * Math.sin(x * 1.9 + 1.3) * Math.sin(z * 2.3); // world.ts's snow, outside the flat yard
      const pa = V(lerp(6.9, 8.1, k), 0, lerp(1.9, 1.4, k));
      const pb = V(lerp(6.2, 7.4, k), 0, lerp(2.5, 2.0, k));
      f.put('w2', pa.setY(gy(pa.x, pa.z) - 0.02), { face: 'neutral', turn: 0.9, arms: 'lantern', lanternLit: true, walk: t * 1.7 });
      f.put('w4', pb.setY(gy(pb.x, pb.z) - 0.02), { face: 'smug', turn: 0.9, arms: 'down', walk: t * 1.7 + 0.5 });
    },
    cam: (t) => ({
      pos: bez(t, 6.85, 8.95, V(3.65, 1.3, 7.5), V(9.0, 3.0, 15.0), V(20.0, 10.0, 8.0), easeOutCubic),
      tgt: move(t, 6.85, 8.95, V(3.3, 1.6, 5.5), V(-1.2, 2.6, -15.5), easeOutCubic),
      fov: lerp(46, 55, easeInOutCubic(remap(t, 6.85, 8.95))),
    }),
  },
  {
    id: 'oner C: the owner hangs lanterns, pan to Mole blowing them out, whip to the workers laughing',
    a: 9.1,
    b: 15.2,
    dissolve: true,
    look: INT_DARK,
    blur: 4,
    cam: (t) => {
      const c = ONER_C(t);
      const zoom = easeSnap(remap(t, W.blew - 0.1, W.blew + 0.3)) * (1 - smoothstep(13.8, 14.2, t)); // round 39: a camera snap, not a punch-in; round 53: it builds over frames
      c.fov = lerp(c.fov ?? 54, 44, zoom);
      return { ...c, pos: drift(c.pos, t) };
    },
    act: (t, f) => {
      if (t < 12.7) {
        const k = remap(t, 9.1, 12.4);
        // round 46: he acts the line out, lifting his lantern up to a beam on "every beam" (a lift on "hung" fell
        // off the frame's right edge: he walks in from there)
        const hk = smoothstep(10.72, 11.02, t) * (1 - smoothstep(11.55, 11.85, t));
        f.put('owner', V(lerp(2.1, 0.9, easeInOutCubic(k)), 0.36, 1.45), { face: t > 11.6 ? 'smirk' : 'determined', turn: -0.5, arms: 'hang', armsFrom: 'lantern', armsK: hk, phase: 0.5 + 0.5 * Math.sin(t * 4) * (1 - hk), lanternLit: true, look: -0.6 + 0.9 * hk, tilt: 0.07 * hk, bob: -9 * hk, walk: k < 1 && hk < 0.5 ? t * 1.4 : undefined });
        f.hand('owner', 0, 1.6);
      }
      const bk = remap(t, 13.0, 13.9);
      const blowing = t > 12.55 && t < 14.05;
      f.put('mole', V(-3.0, 0.36, 1.85), blowing ? { face: 'blow', turn: 0.2, arms: 'blow', emanata: t > 13.0 ? 0.6 + 0.4 * Math.sin(t * 30) : 0, tilt: -0.05, bob: -bk * 4 } : { face: 'smug', turn: 0.35, arms: 'cross', look: 0.5, bob: Math.sin(t * 2.1) * 2 });
      const lk = clamp01((t - 14.25) / 0.2);
      f.put('wa', V(1.9, 0.36, -0.35), { face: lk > 0 ? 'laugh' : 'neutral', turn: -0.4, arms: 'lantern', lanternLit: true, phase: 0.2, shake: Math.sin(t * 46) * 4 * lk, tilt: -0.12 * lk, emanata: lk, bob: Math.sin(t * 23) * 4 * lk });
      f.put('wb', V(2.95, 0.36, -1.1), { face: lk > 0 ? 'laugh' : 'neutral', turn: -0.6, arms: 'belly', shake: Math.sin(t * 41 + 1) * 3 * lk, tilt: 0.1 * lk, emanata: lk, bob: Math.sin(t * 19 + 1) * 4 * lk });
      f.hand('wa', 0, 1.0);
      if (t > 13.9) {
        // the crowd, staged in depth behind wa and wb, each laughing on their own rhythm
        const crowd: [Who, THREE.Vector3, Arms, number, number][] = [
          ['w1', V(2.02, 0.36, -1.37), 'point', -0.5, 0.0],
          ['w2', V(2.96, 0.36, -2.0), 'belly', -0.7, 0.9],
          ['w3', V(4.0, 0.36, -1.35), 'point', -0.8, 1.7],
          ['w4', V(4.25, 0.36, -2.47), 'up', -0.6, 2.6],
          ['w5', V(2.94, 0.36, -0.15), 'belly', -0.6, 3.4],
        ];
        for (const [who, p, arms, turn, ph] of crowd) {
          const l = clamp01((t - 14.2 - ph * 0.04) / 0.2);
          f.put(who, p, { face: l > 0 ? 'laugh' : 'smirk', turn, arms: l > 0 ? arms : 'down', emanata: l * 0.7, shake: Math.sin(t * (38 + ph * 3) + ph) * 3 * l, tilt: 0.08 * Math.sin(ph * 2.1) * l, bob: Math.sin(t * (18 + ph * 2) + ph) * 4 * l }, ph > 1.5);
        }
      }
    },
    grade: (t) => ({ exposure: 1.15 * (t < 12.45 ? lerp(1.25, 1.05, smoothstep(9.7, 11.4, t)) : lerp(1.05, 1.3, smoothstep(13.0, 13.9, t))) }),
  },
  {
    id: 'Hey Mole! Found the flour yet?',
    a: 15.2,
    b: 17.1,
    dissolve: true, // round 40: the reference joins shots with dissolves and whips, rarely a hard cut
    look: INT_DARK,
    grade: () => ({ exposure: 1.2 * (INT_DARK.grade?.exposure ?? 1) }),
    // round 41: half the drift, so Mole doesn't slide behind the speaker's head by the end of the line
    cam: (t) => ({ pos: drift(move(t, 15.1, 17.2, V(3.4, 1.55, -2.3), V(3.25, 1.52, -2.12)), t), tgt: move(t, 15.1, 17.2, V(-1.5, 1.25, 1.6), V(-1.8, 1.28, 1.7)), fov: lerp(43, 38, easeInOutCubic(remap(t, 15.1, 17.2))) }), // a slow push in on the taunt (the reference's camera always pushes)
    act: (t, f) => {
      const talk = viseme(t, HEY_WORDS);
      f.put('wa', V(1.40, 0.36, -0.51), { face: talk ? 'smirk' : 'laugh', talk, // round 41: half a metre further from the camera: his head was half out at the left edge
         blink: Math.abs(t - 16.05) < 0.05, turn: 0.7, arms: 'point', emanata: 0.6, shake: Math.sin(t * 40) * 3, bob: Math.sin(t * 20) * 4 }); // unflipped: he points at Mole, not off the left edge
      f.put('mole', V(-3.0, 0.36, 1.85), { face: 'smug', turn: 0.5, arms: 'cross', look: 0.6, blink: Math.abs(t - 16.3) < 0.05 });
    },
  },
  {
    id: 'flight: across the river, the rival mill glowed',
    a: 17.1,
    b: 21.1,
    dissolve: true,
    // the rival's lights, streaks and bloom stacked into a white haze over the wheel: calmer here so the
    // windows read as warm squares on stone, the reference's glowing building, not a fogged lens
    look: { ...EXT, shadow: [-2, -10, 18], bloom: 0.2, snow: 0.55, grade: { ...EXT.grade, exposure: 1.0 } },
    blur: 6,
    shutter: 0.35, // round 109 (round 95: 0.5, was 1)
    act: (t, f) => {
      for (const L of f.world.rivalLights) L.intensity = 1.8;
      f.world.streakMat.uniforms.uI.value = 0.35;
      // round 73: 4 s of buildings and nobody in them; the reference's establishing shots always carry a figure (ref 3
      // 0:31 the man under the tornado, ref 1 0:31.8 the girl by her cart). The rival's crew on its quay, in the
      // glow of its windows, cheering, one with a lantern
      f.put('r1', V(-5.9, -0.04, -14.55), { face: 'laugh', turn: 0.25, arms: 'up', bob: Math.sin(t * 17) * 5 });
      f.put('r2', V(-4.95, -0.04, -14.6), { face: 'smug', turn: -0.1, arms: 'lantern', lanternLit: true });
      f.put('r3', V(-6.8, -0.04, -14.55), { face: 'laugh', turn: 0.4, arms: 'raise', bob: Math.sin(t * 15 + 1) * 4 });
    },
    // the reference's establishing moves show the place: skim the water past our wheel, then rise and arc west along the
    // river until the rival sits centred across it with the moon over its roof and the village either side
    cam: (t) => RIVAL_FLIGHT(t),
  },
  {
    id: 'oner A1: the owner was furious (snap zoom)',
    a: 21.1,
    b: 22.6,
    dissolve: true,
    look: INT_DARK,
    cam: (t) => {
      const c = onerA(t);
      const zoom = easeSnap(remap(t, W.furious - 0.12, W.furious + 0.28)); // round 39: a camera snap, not a punch-in; round 53: it builds over frames
      c.fov = lerp(48, 40, zoom); // round 128: 30 put the face past both edges of the frame; the reference's characters fill a third to a half of the height and his snap zooms keep the room round them
      return shake({ ...c, pos: drift(c.pos, t, 0.2) }, t, W.furious, 0.01, 8);
    },
    hand: 0.15, // round 77: a snap zoom on a steady frame (the shake on the snap had made it read as handheld)
    act: (t, f) => {
      const k = clamp01((t - 21.75) / 0.12);
      f.put('owner', V(0.8, 0.36, 1.4), { face: t > 21.7 ? 'angry' : 'worried', turn: 0.25, arms: t > 21.7 ? 'flail' : 'down', phase: t, emanata: k, shake: Math.sin(t * 50) * 5 * k, bob: -4 * k });
    },
  },
  {
    id: 'oner A2: he hung fifty more lanterns (crane up into the beams)',
    a: 22.6,
    b: 24.3,
    look: INT_LIT,
    blur: 4,
    hand: 0.3, // round 80: a crane is a steady move; at full handheld it also hid A1's snap zoom from the measure
    cam: (t) => {
      const c = onerA(t);
      // round 39: A1 ends zoomed to 30 degrees; ease out of it as the crane lifts instead of popping back
      c.fov = lerp(40, c.fov ?? 36, easeInOutCubic(remap(t, 22.6, 23.0))); // round 128: from A1's 40
      return { ...c, pos: drift(c.pos, t) };
    },
    act: (t, f) => {
      f.put('owner', V(0.8, 0.36, 1.4), { face: 'determined', turn: 0.1, arms: 'up', armsFrom: 'flail', armsK: remap(t, 22.6, 22.8), phase: t, look: -0.3, bob: -Math.abs(Math.sin(t * 7)) * 3 });
      // round 110: the whip lands at 24.25 now, before A3 starts: the worker is already at his boards
      if (t > 23.8) f.put('wb', V(-4.05, 0.36, -1.25), { face: 'determined', turn: -0.75, arms: 'hammer', phase: f.hammerPhase(t), look: -1 }, true);
      // the room is still dark on the cut; it warms as the fifty lanterns light (22.76 to 23.54)
      f.towardLook(INT_LIT, INT_DARK, 1 - A2_K(t));
    },
    grade: (t) =>
      mixGrade({ ...DEFAULT_GRADE, ...INT_DARK.grade }, { ...DEFAULT_GRADE, ...INT_LIT.grade, exposure: lerp(1.02, 0.95, smoothstep(23.7, 24.3, t)) }, A2_K(t)),
  },
  {
    id: 'oner A3: nailed the windows shut, then to the door',
    a: 24.3,
    b: ONER_A_DOOR,
    look: INT_LIT,
    blur: 4,
    cam: (t) => {
      const c = onerA(t);
      return { ...c, pos: drift(c.pos, t) };
    },
    act: (t, f) => {
      const hit = f.hammerPhase(t);
      f.put('wb', V(-4.05, 0.36, -1.25), { face: 'determined', turn: -0.75, arms: 'hammer', phase: hit, look: -1 }, true);
      if (t > 25.7) f.put('owner', V(0.9, 0.36, 2.4), { face: 'angry', turn: -0.4, arms: 'point', emanata: 0.6, shake: Math.sin(t * 40) * 2 });
      moleThrown(t, f);
      // once the camera faces the open door, the frame is mostly the snowy night: light it as the night
      f.towardLook(INT_LIT, EXT, DOOR_K(t));
    },
    grade: (t) => mixGrade({ ...DEFAULT_GRADE, ...INT_LIT.grade }, { ...DEFAULT_GRADE, ...EXT.grade }, DOOR_K(t)),
  },
  {
    id: 'oner A4: and threw the miller out into the snow (the camera follows him out)',
    a: ONER_A_DOOR,
    flyIn: true,
    b: 27.9,
    look: { ...EXT, shadow: [0.5, 5, 7] },
    blur: 4,
    shutterMax: 0.2, // round 108: the follow out of the door smeared the whole yard (detail 12 to 18 at 26 to 27.5 s); round 121: 0.3 to 0.2, the shake on the landing still smeared it (15 at 27.5 s)
    cam: (t) => {
      const c = onerA(t);
      return shake({ ...c, pos: drift(c.pos, t) }, t, 26.98, 0.025, 6);
    },
    act: (t, f) => moleThrown(t, f),
  },
  {
    id: 'and it worked: the wheels spun',
    a: 27.9,
    b: 30.05,
    dissolve: true,
    look: { ...EXT, shadow: [-1, -5, 8] },
    // round 59: a low macro of spokes (no mill, no river, no light) didn't say "it worked". the reference shows the place
    // working: from the turning wheel across the river, pull back and rise to the whole mill, lit, in the snow
    cam: (t) => {
      const k = easeInOutSine(remap(t, 27.8, 30.1));
      return { pos: drift(V(lerp(4.2, 7.6, k), lerp(1.3, 4.0, k), lerp(-9.6, -14.6, k)), t), tgt: V(lerp(-1.4, -0.6, k), lerp(1.5, 2.7, k), lerp(-5.2, -3.6, k)), fov: lerp(50, 54, k) };
    },
  },
  {
    id: 'the air turned white with flour',
    a: 30.05,
    b: 31.7,
    dissolve: true,
    look: { ...INT_LIT, fog: '#ebe3d4', fogDensity: 0.1, motes: 3, grade: { exposure: 1.0, lift: 0.13, gain: 0.9, sat: 1.0, contrast: 0.96, warm: 0.0, liftTint: [1.05, 0.95, 0.9] } },
    cam: (t) => ({ pos: drift(move(t, 30.0, 31.8, V(2.0, 1.9, 2.6), V(1.7, 1.8, 2.3)), t), tgt: V(0.2, 1.2, 0.9), fov: 52 }),
    act: (t, f) => {
      // round 38: he waves the flour off his face, then coughs
      f.put('wa', V(0.4, 0.36, 1.2), t < 31.05
        ? { face: 'worried', turn: -0.5, arms: 'fan', armsFrom: 'down', armsK: remap(t, 30.3, 30.55), phase: t * 0.9, walk: t * 1.4 }
        : { face: 'sleepy', turn: -0.5, arms: 'cough', armsFrom: 'fan', armsK: remap(t, 31.05, 31.2), phase: t * 0.9, walk: t * 1.4, shake: Math.sin(t * 38) * 3 * smoothstep(31.1, 31.2, t), bob: -Math.abs(Math.sin(t * 19)) * 4 * smoothstep(31.1, 31.2, t) });
      f.put('wb', V(-0.2, 0.36, 2.3), { face: t > 30.9 ? 'sleepy' : 'neutral', turn: -0.3, arms: 'cough', armsFrom: 'down', armsK: remap(t, 30.8, 31.0), shake: t > 30.95 ? Math.sin(t * 38) * 3 : 0, blink: t < 30.9 });
      // the sack hangs at his side (hugged in front, it hid his body and he read as a bottle)
      f.sack.scale.setScalar(0.5);
      f.prop(f.sack, f.beside(V(0.4, 0.36, 1.2), 0.34).add(V(0, 0.52, 0)), 0.05);
      // the air fills with flour over the shot: the far mill goes white first, then the workers soften
      f.fog.density = lerp(0.12, 0.32, smoothstep(30.05, 31.0, t));
      f.motes.mat.uniforms.uI.value = lerp(3, 6, smoothstep(30.05, 31.1, t));
      // round 36: act the line out. A few motes and a beige haze didn't say "white with flour": the grinding
      // throws a big cloud of it up behind him and it rolls toward the camera through the shot
      f.cloud(1, t - 29.7, V(1.05, 0.35, 0.25), 99, V(0, 0, 0), 1.7, 4.0); // round 76: bigger, rolling over more of the frame
      f.clouds[1].mat.uniforms.uDense.value = 3.2;
    },
    // round 76: the frame sat at luma 0.58 for the whole line; "white" now reads as white (it peaks over 0.65,
    // where the reference's videos spend 2-5% of their frames and ours spent 0.5%), then settles before the tally
    grade: (t) => {
      const k = smoothstep(30.1, 30.8, t) * (1 - 0.5 * smoothstep(31.4, 31.75, t));
      // the air itself goes milky: the blacks lift to warm white and the colour drains a little
      return { exposure: lerp(1.0, 1.16, k), lift: lerp(0.13, 0.3, k), sat: lerp(1.0, 0.86, k) };
    },
  },
  {
    id: 'the owner pulled ahead (the tally)',
    a: 31.7,
    b: 33.4,
    dissolve: true, // round 40: the reference joins shots with dissolves and whips, rarely a hard cut
    look: INT_LIT,
    cam: (t) => ({ pos: drift(move(t, 31.6, 33.5, V(0.42, 1.95, -0.55), V(0.5, 1.95, -0.3)), t), tgt: move(t, 31.6, 33.5, V(1.38, 1.75, 3.5), V(1.38, 1.75, 3.5)), fov: 58 }), // round 58: the US count sat clipped on the left edge, and the owner slid off the right
    act: (t, f) => {
      f.put('owner', V(0.6, 0.36, 2.45), { face: t > W.pulled ? 'smug' : 'neutral', turn: 0.4, arms: 'coin', coinMark: '$', look: 0.4, bob: t > W.pulled ? -Math.abs(Math.sin((t - W.pulled) * 9)) * 6 : 0 });
    },
  },
  {
    id: 'oner B1: then, one freezing night (Mole in the snow, then fly to the window)',
    a: 33.4,
    b: ONER_B_IN,
    dissolve: true,
    look: { ...EXT, shadow: [3, 10, 14], grade: { exposure: 1.15, lift: 0.115, gain: 0.9, sat: 1.1, contrast: 0.97, liftTint: [0.92, 0.8, 1.12] } },
    blur: 5,
    shutter: 0.35, // round 109 (round 95: 0.5, was 1)
    cam: (t) => {
      const c = ONER_B_INPATH(t);
      return { ...c, pos: drift(c.pos, t, t < 34.9 ? 1 : 0.2) };
    },
    act: (t, f) => {
      // round 48: "freezing" acted out: a shiver you can see, chattering teeth, his breath in the cold
      f.put('mole', MOLE_OUT, { face: 'worried', turn: 0.3, arms: 'cross', shake: Math.sin(t * 38) * 5, bob: -Math.abs(Math.sin(t * 19)) * 3, talk: Math.floor(t * 14) % 2 ? 3 : 2, breath: t - 33.2, look: -0.6, blink: Math.abs(t - 34.4) < 0.05 });
    },
  },
  {
    id: 'oner B2: a single lantern began to swing (inside, then whip back out)',
    a: ONER_B_IN,
    flyIn: true,
    b: ONER_B_OUT,
    // round 68: beside the reference's lamp-lit carriage (ref 2 0:11.7: clear air, small bright lamps, red and violet set) the
    // lantern room was a cream haze, every near lantern a blown white block (bloom, shafts, motes and a wide-open
    // lens on fifty lit lanterns). Clear air, a tighter glow, a deeper lens, more contrast and colour
    look: { ...INT_LIT, motes: 0.9, bloom: 0.2, bloomThreshold: 1.5, shafts: 0.1 },
    aperture: 0.25, // round 82: halved, the reference's backgrounds stay readable
    blur: 5,
    shutter: 0.35, // round 109 (round 95: 0.5, was 1)
    cam: (t) => {
      const c = t < 37.05 ? ONER_B_INPATH(t) : ONER_B_OUTPATH(t);
      return { ...c, pos: drift(c.pos, t, 0.5) };
    },
    grade: (t) => ({ exposure: lerp(0.9, 0.76, smoothstep(35.8, 37.0, t)), sat: lerp(1.2, 1.1, smoothstep(35.8, 37.0, t)), contrast: 1.08 }),
  },
  {
    id: 'oner B3: and the whole mill exploded (the camera lands behind Mole on the boom)',
    a: ONER_B_OUT,
    flyIn: true,
    b: 38.65,
    // bloom 0.7 glowed over Mole once the blast lit the snow round his feet (r26): 0.45
    look: { ...EXT, shadow: [0, 2, 16], bloom: 0.45 },
    blur: 5,
    shutter: 0.35, // round 109 (round 95: 0.5, was 1)
    cam: (t) => {
      if (t < W.boom) return ONER_B_OUTPATH(t);
      // the payoff has to be seen: the fireball bursts out of the mill wide, Mole small in front (0.42 s), then
      // a snap zoom onto his reaction with the blast behind him. A short flash, never a whiteout.
      const back = easeOutExpo(remap(t, W.boom, W.boom + 0.5));
      const snap = easeOutCubic(remap(t, W.boom + 0.36, W.boom + 0.68)); // round 39: a camera snap, not a punch-in
      const wide = V(0.3, 3.05 + 1.8 * easeInOutCubic(remap(t, W.boom, W.boom + 0.9)), 6.0);
      const c = { pos: drift(V(4.66, 0.94, 17.42), t).add(V(0.12, 0.06, 0.45).multiplyScalar(back)), tgt: wide.lerp(V(3.6, 1.6, 15.0), 0.85 * snap), fov: lerp(lerp(49.5, 53, back), 33, snap) };
      return shake(c, t, W.boom, 0.3, 4.2);
    },
    // draft12q: a 55% mix to cream read as a milky whiteout for 7 frames with Mole see-through in it; the
    // blast now lights the frame up (exposure, the orange blast light) and the flash itself is one frame's pop
    grade: (t) => (t < W.boom ? {} : { flash: 0.2 * Math.exp(-(t - W.boom) * 16), exposure: 1.15 * (1 + 0.42 * Math.exp(-(t - W.boom) * 5)) }), // round 76: 0.3 lit the blast to luma 0.61-0.64; the reference lets his big beats go bright. EXT's 1.15, lifted
    act: (t, f) => {
      const k = clamp01((t - W.boom) / 0.15);
      const p: Pose = t < W.boom ? { face: 'worried', turn: 0.6, arms: 'cross', look: -1, emanata: smoothstep(37.4, 37.7, t) } : { face: 'shock', turn: 0.3, arms: 'up', emanata: k, lean: -0.08 * k, shake: Math.sin(t * 50) * 5 * Math.exp(-(t - W.boom) * 2.5), bob: -6 * k };
      f.put('mole', MOLE_OUT, p);
    },
  },
  {
    // one shot since round 27 (two before, 0.7 m apart: a jump cut). the reference moves the camera where he can.
    id: 'See, a pile of flour barely burns / throw it into the air: every speck catches fire',
    a: 38.65,
    b: 44.9,
    // a hard cut in, not a dissolve: Mole's face would sit on Mole's face
    // round 56: bloom 0.6 to 0.42: the lit cottage seen through the east window slid behind the wall edge in the
    // pull-back and took a halo a quarter of the frame wide with it in one frame (40.70 s, out/r60_sheet.jpg)
    look: { ...MACRO, bloom: 0.42 },
    stateT: () => 8.0,
    hand: 0.15, // round 77: the explainer is a steady push in and pull out, like the reference's dolly moves
    aperture: 0.75, // round 82: halved, the reference's backgrounds stay readable
    focus: (t) => lerp(1.6, 1.9, PULL_K(t)),
    cam: (t) => {
      // the explainer close, then a pull back to the medium as he scoops the flour to throw
      const e = { pos: drift(move(t, 38.6, 41.0, V(2.25, 1.78, 0.45), V(2.42, 1.75, 0.55)), t, 0.1), tgt: V(3.95, 1.72, 0.9), fov: 44 };
      // Mole left of centre, the cloud he throws hangs to his right (it hid his face in front of him)
      // a step wider than draft11 (the reference frames his speakers medium close-up with the room round them; measured
      // faces fill 9 to 24% of the frame's short side on his three, ours 40%)
      const w = { pos: drift(move(t, 40.9, 44.9, V(2.0, 1.8, -0.22), V(2.22, 1.82, -0.07)), t, 0.1), tgt: move(t, 40.9, 44.9, V(3.88, 1.75, 0.92), V(3.83, 1.85, 0.92)), fov: lerp(51, 46, easeInOutCubic(remap(t, 42.6, 44.9))) }; // round 44: creep in on the burning Mole
      const k = PULL_K(t);
      const c = { pos: e.pos.clone().lerp(w.pos, k), tgt: e.tgt.clone().lerp(w.tgt, k), fov: lerp(e.fov, w.fov, k) };
      return shake(c, t, W.catches + 0.15, 0.03, 5);
    },
    act: (t, f) => {
      f.prop(f.crate, V(4.28, 0.57, 1.0), 0);
      f.candle(true, t);
      if (t < 40.95) {
        // round 50: the demonstration, acted: a lit match held up on "See", lowered into the pile on "a pile of
        // flour", a faint glow on "barely", and a shrug on "burns" (it pointed sideways at nothing before)
        const shrug = smoothstep(40.42, 40.6, t);
        const lower = easeInOutCubic(remap(t, 39.3, 39.8));
        f.put('mole', MOLE_BENCH, { face: shrug > 0.5 ? 'sleepy' : 'neutral', turn: -0.3, arms: shrug > 0 ? 'shrug' : 'match', armsFrom: shrug > 0 ? 'match' : undefined, armsK: shrug > 0 ? shrug : undefined, phase: lower, look: shrug > 0.5 ? 0 : -0.8, bob: -3 * shrug, blink: Math.abs(t - 39.1) < 0.05 }, true);
        // the match in the pile: a faint glow, nothing more
        f.pileGlow = smoothstep(39.8, 40.15, t) * (0.6 + 0.4 * Math.sin(t * 9)) * (1 - 0.5 * shrug);
        return;
      }
      const lit = smoothstep(W.catches + 0.1, W.catches + 0.25, t);
      const throwK = smoothstep(41.05, 41.25, t);
      const pose: Pose =
        lit > 0
          ? { face: 'shock', turn: -0.2, arms: 'up', soot: 0.65 * lit, emanata: lit, lean: -0.12 * lit, shake: Math.sin(t * 50) * 4 * Math.exp(-(t - W.catches) * 3), bob: -5 * lit }
          : { face: t < 41.3 ? 'determined' : 'smirk', turn: -0.2, arms: throwK > 0 && t < 41.9 ? 'up' : 'hips', armsFrom: t < 41.05 ? 'shrug' : undefined, armsK: t < 41.05 ? smoothstep(40.95, 41.05, t) : undefined, look: t > 41.3 ? -0.4 : 0, bob: -6 * throwK * (1 - smoothstep(41.3, 41.7, t)), blink: Math.abs(t - 42.4) < 0.05 };
      f.put('mole', MOLE_BENCH, pose, true);
      f.cloud(0, t - 41.22, V(3.3, 1.55, 0.95), W.catches - 41.22, V(3.6, 1.68, 1.22), 0.55, 2.2);
      f.bomb = t - W.catches - 0.12;
      // round 57: the fire caught right in front of his head (3.5, 1.72, 0.8) and hid his shocked, sooty face for the
      // whole beat; it catches where his thrown cloud hangs now, to his right, so the reaction reads
      f.bombAt.set(3.55, 1.7, 1.15);
      f.bombSize = 0.072; // and a touch bigger, off his face
    },
    grade: (t) => ({ flash: 0.15 * Math.exp(-Math.max(0, t - W.catches - 0.2) * 2.6) * (t > W.catches + 0.1 ? 1 : 0) }), // a longer fire flash (round 29: light frames)
  },
  {
    id: "that's a dust explosion (the paper)",
    a: 44.9,
    b: 46.2,
    dissolve: true,
    look: { ...EXT, shadow: [0, 4, 12] },
    stateT: () => 30,
    // the paper exists only here: it lay in the snow through the boom, reporting an explosion before it happened
    act: (_t, f) => f.showPaper(),
    // round 66: the push ended with the headline's first letters off the left edge ("XPLOSION" on "explosion");
    // the reference's painted words read whole. Aimed further left, the push stops further out
    cam: (t) => ({ pos: drift(move(t, 44.8, 46.3, V(-1.12, 0.64, 9.05), V(-1.32, 0.6, 8.7), easeInOutSine), t, 0.5), // round 81: a cubic's peak stepped 4.4% a tenth (full5 snap zoom); a sine's is half
    tgt: V(-1.72, 0.52, 6.8), fov: 46, roll: lerp(-0.05, 0.02, remap(t, 44.8, 46.3)) }),
  },
  {
    id: 'one spark, and it goes off like a bomb',
    a: 46.2,
    b: 48.5,
    dissolve: true,
    look: { ...MACRO, bloom: 0.8 },
    stateT: () => 8.0,
    cam: (t) => {
      // wider so Mole stays whole on the left, the cloud centre-right, the spark coming in from the candle
      const c = { pos: drift(move(t, 46.1, W.off, V(2.3, 1.72, -0.8), V(2.62, 1.7, -0.3), easeInCubic), t, 0.4), tgt: V(3.68, 1.72, 0.64), fov: lerp(42, 36, remap(t, 46.1, W.off)) };
      const back = easeOutExpo(remap(t, W.off, W.off + 0.4));
      c.pos.add(V(-1.3, 0.45, -1.5).multiplyScalar(back));
      c.fov = c.fov + 12 * back;
      return shake(c, t, W.off, 0.12, 4);
    },
    aperture: 0.6, // round 82: halved, the reference's backgrounds stay readable
    act: (t, f) => {
      const k = clamp01((t - W.off) / 0.12);
      f.prop(f.crate, V(4.28, 0.57, 1.0), 0);
      const blown = t - W.off < 0.28;
      f.put('mole', MOLE_BENCH, t < W.off ? { face: 'worried', turn: -0.3, arms: 'cross', soot: 0.65, look: -0.7, shake: Math.sin(t * 40) * 1.5 } : { face: 'shock', turn: -0.2, arms: blown ? 'flail' : 'down', phase: t, soot: 1, emanata: k, lean: blown ? -0.3 * k : -0.06, shake: Math.sin(t * 50) * 5 * Math.exp(-(t - W.off) * 2), blink: Math.abs(t - W.off - 0.6) < 0.05 }, true);
      // the blast burns out in half a second: what's left is Mole, standing stiff and black (the payoff)
      f.bombFade = 1 - smoothstep(W.off + 0.2, W.off + 0.5, t);
      // round 42: the spark rises from above the pile into the cloud's near edge, in the focal plane (it used to
      // fly out of focus and off the right edge, a blurred glow); the fire starts where it lands
      f.cloud(1, t - 46.15, V(3.25, 1.52, 0.78), W.off - 46.15, V(3.39, 1.88, 0.59), 0.6, 9);
      f.spark(t, W.one + 0.2, W.off, V(3.45, 1.59, 0.54), V(3.39, 1.88, 0.59));
      f.bomb = t - W.off;
    },
    grade: (t) => ({ flash: t > W.off ? 0.42 * Math.exp(-Math.max(0, t - W.off - 0.08) * 7) : 0, exposure: t > W.off ? (t < W.off + 0.16 ? 1.3 : lerp(0.6, 1.15, smoothstep(W.off + 0.16, W.off + 0.7, t))) : 1.15 }), // the blast holds white for a few frames, then the black-out (round 29)
  },
  {
    id: 'he was never afraid of the dark',
    a: 48.5,
    clearDebris: [1.5, 9.4, 8],
    b: 51.65,
    dissolve: true,
    look: { ...EXT, shadow: [0.5, 5, 10], tint: [0.95, 0.88, 0.86], bloom: 0.28 },
    cam: (t) => {
      const a = lerp(0.35, -0.2, easeInOutCubic(remap(t, 48.4, 51.8)));
      const r = lerp(2.6, 2.2, easeInOutCubic(remap(t, 48.4, 51.8)));
      const px = 1.6 + Math.sin(a) * r;
      // round 41: aim along the line from the camera through Mole, so he holds just right of centre (the reference's
      // characters stand centre) while the orbit swings the burning mill behind him; it drifted 0.46 to 0.71
      const dz = Math.cos(a) * r;
      return { pos: V(px, 0.72, 10.4 + dz), tgt: V(px + (1.56 - px) * (dz + 6.2) / dz, 2.3, 4.2), fov: lerp(52, 45, easeInOutCubic(remap(t, 48.4, 51.8))) }; // and a push in: the reference's camera always pushes
    },
    act: (t, f) => {
      f.put('mole', V(1.6, 0.0, 10.4), { face: t > 50.5 ? 'smug' : 'sleepy', turn: 0.15, arms: t > 50.75 ? 'raise' : 'cross', armsFrom: t > 50.75 ? 'cross' : undefined, armsK: remap(t, 50.75, 51.0), look: t > 50.9 ? 0.5 : 0.2, blink: Math.abs(t - 49.8) < 0.05 }); // round 38: raises a hand on "the air"
    },
  },
  {
    id: 'and the owner? he finally got his light',
    a: 51.65,
    b: W.end,
    noBlast: true, // round 51: the smoke volume drifted between the camera and his hat, hazing it on and off
    look: { ...EXT, shadow: [0.5, 2, 10], tint: [1.0, 0.86, 0.78], bloom: 0.38 }, // round 51: 0.65 hazed the hat and face orange
    cam: (t) => ({ pos: drift(move(t, 51.6, 54.7, V(1.2, 1.25, 3.4), V(1.05, 1.36, 2.95)), t, 0.1), tgt: V(0.35, 1.55, 1.3), fov: 48 }),
    hand: 0.15, // round 77: the last shot is a slow steady push in on him
    act: (t, f) => {
      const k = clamp01((t - 52.55) / 0.3);
      f.put('owner', V(0.35, 0.36, 1.3), { face: t > 52.55 ? 'worried' : 'shock', soot: 1, turn: 0.2, arms: 'down', emanata: 1 - k, blink: Math.abs(t - 53.6) < 0.06, bob: Math.sin(t * 2) * 2 });
    },
  },
];

// ---------------------------------------------------------------- the film

/** Where the ruin burns: along the broken wall tops, tall ones inside, small ones on debris in the snow. */
function ruinFlameSpots() {
  const r = rng(808);
  const out: { p: THREE.Vector3; w: number; h: number }[] = [];
  for (let x = -4.4; x <= 4.41; x += 0.8) {
    out.push({ p: V(x + (r() - 0.5) * 0.4, 4.3 + r() * 0.7, 3.55), w: 0.9 + r() * 0.7, h: 1.4 + r() * 1.5 });
    if (r() < 0.6) out.push({ p: V(x + (r() - 0.5) * 0.4, 4.3 + r() * 0.6, -3.55), w: 0.9 + r() * 0.6, h: 1.3 + r() * 1.3 });
  }
  for (let z = -3.2; z <= 3.21; z += 1.0) {
    out.push({ p: V(-4.75, 4.3 + r() * 0.6, z + (r() - 0.5) * 0.4), w: 0.9 + r() * 0.6, h: 1.3 + r() * 1.4 });
    out.push({ p: V(4.75, 4.3 + r() * 0.6, z + (r() - 0.5) * 0.4), w: 0.9 + r() * 0.6, h: 1.3 + r() * 1.4 });
  }
  // tall ones inside, kept clear of the owner's close-up at the end (camera ~(1, 1.3, 3), owner (0.35, 1.3))
  for (let k = 0; k < 14 && out.length < 200; k++) {
    const p = V((r() - 0.5) * 7.5, 0.5 + r() * 1.5, (r() - 0.5) * 5.5);
    const w = 1.6 + r() * 1.2, h = 4.2 + r() * 2.2;
    if (Math.hypot(p.x - 0.7, p.z - 2.2) < 2.6) continue;
    // round 35: and none on the line behind the owner's head (its bloom washed half his face at the payoff)
    if (p.z < 1.3 && Math.abs(p.x - (0.35 + (p.z - 1.3) * 0.405)) < 1.1) continue;
    out.push({ p, w, h });
  }
  for (const [x, z] of [[4.1, 6.3], [-2.3, 7.9], [4.7, 8.9], [-0.6, 9.3], [3.4, 11.8], [-3.6, 10.6]]) out.push({ p: V(x, 0.02, z), w: 0.35 + r() * 0.25, h: 0.55 + r() * 0.4 });
  return out;
}

export class Film {
  core: Core;
  scene = new THREE.Scene();
  world: World;
  sky = new Sky();
  snow = new Snow(9000, 5);
  motes: Motes;
  clouds: FlourCloud[];
  sparkFx = new Spark();
  flames = new Flames(ruinFlameSpots(), 5);
  ruinEmbers = new RuinEmbers(ruinFlameSpots(), 700, 1221); // round 122
  blast: Blast;
  fireball: Fireball;
  bombBall: Fireball;
  cast: Record<Who, Actor>;
  hemi = new THREE.HemisphereLight();
  moon = new THREE.DirectionalLight('#a9b8ff', 1);
  fog = new THREE.FogExp2('#000000', 0.01);
  envNight: THREE.Texture;
  envWarm: THREE.Texture;
  handLights: THREE.PointLight[] = [];
  candleLight = new THREE.PointLight('#ffb060', 0, 0, 2);
  doorLight = new THREE.PointLight('#ffb366', 0, 0, 2);
  swingLight = new THREE.PointLight('#ffb366', 0, 0, 2);
  bombLight = new THREE.PointLight('#ff9a4a', 0, 0, 2);
  ruinLight = new THREE.PointLight('#ff7a32', 0, 0, 2);
  sack: THREE.Mesh;
  crate: THREE.Mesh;
  /** round 88: three crates Mole nails down in the dark (the hook's second shot) */
  crates: THREE.Group;
  pileGlow = 0;
  bomb = -1;
  bombAt = V(3.45, 1.45, 0.6);
  bombSize = 0.17;
  /** the bomb's smoke and flame (1 = full), so a shot can burn it out early */
  bombFade = 1;
  private placed = new Set<Who>();
  private hands: { who: Who; dx: number; dy: number }[] = [];
  private focus = 3;
  private redraw = true;
  private propsUsed = new Set<THREE.Object3D>();

  static create(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    return new Film(canvas, o);
  }

  private constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    this.core = new Core(canvas, o);
    const r = this.core.renderer;
    this.envNight = skyEnv(r, '#16204a', '#3a4880', '#1a1a2a', [
      [V(-0.2, 0.05, -1), '#ffb066', 3.5, 2.5],
      [V(1, 0.1, 0.4), '#ffc27a', 2.0, 1.4],
      [MOON_DIR.clone(), '#dfe6ff', 2.5, 3.0],
    ]);
    this.envWarm = skyEnv(r, '#3a2418', '#7a4a28', '#20140e', [
      [V(0, 0.6, 0), '#ffb066', 6, 3.0],
      [V(1, 0.3, 0.3), '#ffc27a', 4, 2.0],
      [V(-1, 0.3, -0.4), '#ffb066', 4, 2.0],
    ]);
    const s = this.scene;
    s.fog = this.fog;
    s.add(this.hemi, this.moon, this.moon.target, this.sky.mesh, this.snow.points);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(4096, 4096);
    this.moon.shadow.bias = -0.0003;
    this.moon.shadow.normalBias = 0.025;
    this.moon.shadow.camera.near = 1;
    this.moon.shadow.camera.far = 140;
    this.sky.mat.uniforms.uMoonDir.value.copy(MOON_SKY);

    this.world = buildWorld(s);
    const w = this.world;
    this.motes = new Motes(2600, 9, V(-4.5, 0.4, -3.5), V(4.5, 6.2, 3.5));
    s.add(this.motes.points);
    this.clouds = [new FlourCloud(5000, 21), new FlourCloud(7000, 22), new FlourCloud(1500, 23)];
    for (const c of this.clouds) {
      s.add(c.points);
      c.points.layers.enable(3); // round 102: a veil for the ink pass
    }
    this.core.veils = this.clouds.map((c) => c.points);
    s.add(this.sparkFx.mesh);
    for (let i = 0; i < 2; i++) {
      const L = new THREE.PointLight('#ffb366', 0, 0, 2);
      s.add(L);
      this.handLights.push(L);
    }
    s.add(this.candleLight, this.doorLight, this.swingLight, this.bombLight, this.ruinLight, this.flames.mesh, this.ruinEmbers.points);
    this.doorLight.position.set(0, 1.6, 3.2);
    this.sack = new THREE.Mesh(sackGeometry(5), w.sackMat);
    // the carried sack wears the same red printed stripes as the stacks: without them it read as a yellow urn
    this.sack.add(new THREE.Mesh(sackBandGeometry(5), new THREE.MeshStandardMaterial({ color: '#a8322a', roughness: 0.85 })));
    this.sack.castShadow = true;
    this.sack.scale.setScalar(0.5);
    this.sack.visible = false;
    s.add(this.sack);
    this.crate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.52), new THREE.MeshStandardMaterial({ color: '#7b5538', roughness: 0.8 }));
    this.crate.castShadow = true;
    this.crate.receiveShadow = true;
    this.crate.visible = false;
    s.add(this.crate);
    this.crates = new THREE.Group();
    {
      let y = 0;
      [0.5].forEach((c, i) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(c, c, c), w.woodMat);
        b.position.set((i - 1) * 0.03, y + c / 2, 0);
        b.rotation.y = [0.12, -0.18, 0.3][i];
        b.castShadow = b.receiveShadow = true;
        // a dark plank frame round each face, like the set's crates
        for (const sy of [-1, 1]) b.add(new THREE.Mesh(new THREE.BoxGeometry(c + 0.02, 0.06, c + 0.02), w.woodDarkMat).translateY((sy * (c - 0.06)) / 2));
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, c + 0.02, 0.06), w.woodDarkMat).translateX((sx * (c - 0.05)) / 2).translateZ((sz * (c - 0.05)) / 2));
        this.crates.add(b);
        y += c;
      });
    }
    this.crates.visible = false;
    s.add(this.crates);

    this.blast = buildBlast(s, w.blastOrigin, LT.boom, w.windowPts, w.chimneyTop);
    this.fireball = new Fireball(w.blastOrigin, this.core.nTarget.depthTexture!);
    this.fireball.boost = 0.75; // the mill's burst reads big on the boom (r10)
    this.bombBall = new Fireball(V(3.45, 1.45, 0.6), this.core.nTarget.depthTexture!, 77, 0.1);
    this.bombBall.soot = 0.55;
    this.bombBall.emit = 1.5;
    { const u = this.bombBall.mat.uniforms; u.uAmb.value.set('#4a3020'); u.uMoon.value.set('#6a4a30'); }
    this.core.fx.add(this.fireball.mesh, this.bombBall.mesh);

    this.cast = {
      mole: new Actor({ body: '#2f7f86', shirt: '#f3efe6', hat: 'flatcap', hatColor: '#6b5747', hair: '#5a3a22', apron: '#ece6d8', scarf: '#c0472f', scarfDots: '#f3e6c8', height: 1.45, seed: 3 }),
      owner: new Actor({ blush: true, body: '#d4a03a', shirt: '#f6f3ec', hat: 'tophat', hatColor: '#211f26', hair: '#8f8f96', mustache: true, belly: 0.7, waistcoat: true, height: 1.58, seed: 4 }),
      wa: new Actor({ blush: true, body: '#a8432f', shirt: '#efe8da', hat: 'beanie', hatColor: '#2f4f86', hair: '#3a2a20', height: 1.5, seed: 5 }),
      wb: new Actor({ body: '#56743d', shirt: '#efe8da', hat: 'cap', hatColor: '#c98a2e', hatStripes: '#f0d9a0', hair: '#c9944f', apron: '#d9cbb0', height: 1.46, seed: 6 }),
      // the crowd that laughs at Mole (the reference: "everyone mocks them"), each in one saturated colour
      w1: new Actor({ body: '#6b4a8c', shirt: '#efe8da', hat: 'flatcap', hatColor: '#3b3340', hatStripes: '#7d6f8c', hair: '#2a1d16', apron: '#d9cbb0', height: 1.52, seed: 11 }),
      w2: new Actor({ blush: true, body: '#2f63a8', shirt: '#efe8da', hat: 'none', hatColor: '#000000', hair: '#b5652e', height: 1.42, belly: 0.5, seed: 12 }),
      w3: new Actor({ body: '#b8862f', shirt: '#efe8da', hat: 'beanie', hatColor: '#a83246', hair: '#3a2a20', height: 1.56, seed: 13 }),
      w4: new Actor({ blush: true, body: '#8c3b52', shirt: '#efe8da', hat: 'cap', hatColor: '#2f4f3a', hair: '#1c1410', apron: '#e6dcc8', height: 1.48, seed: 14 }),
      w5: new Actor({ body: '#3f7a6a', shirt: '#efe8da', hat: 'flatcap', hatColor: '#7a5a3a', hair: '#8a6a4a', height: 1.5, belly: 0.3, seed: 15 }),
      // round 73: the rival's crew, on its quay in the flight across the river (their own faces, not ours)
      r1: new Actor({ body: '#3a4f7a', shirt: '#efe8da', hat: 'flatcap', hatColor: '#2a2a30', hatStripes: '#5a5f72', hair: '#2a1d16', apron: '#d9cbb0', height: 1.5, seed: 21 }),
      r2: new Actor({ blush: true, body: '#c2702e', shirt: '#efe8da', hat: 'beanie', hatColor: '#2f6f5a', hair: '#6a4a2a', height: 1.44, belly: 0.4, seed: 22 }),
      r3: new Actor({ body: '#7a2f3a', shirt: '#efe8da', hat: 'cap', hatColor: '#d6b04a', hair: '#1c1410', height: 1.54, seed: 23 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.mesh, a.blob);
      a.hide();
    }
    this.core.collect(s);
  }

  // ---------------- helpers the shots call

  put(who: Who, p: THREE.Vector3, pose: Pose, flip = false) {
    const a = this.cast[who];
    a.place(p.x, p.y, p.z, this.core.camera, flip);
    if (this.redraw) a.draw(this.alive(who, pose));
    this.placed.add(who);
  }

  /** the film's time in the shot being drawn (for the cast's idle life) */
  private curT = 0;

  /** the reference's characters are never still: a slow sway of the head and body, breathing, and a blink every three
   *  seconds or so, each actor on his own phase, on top of whatever the shot asks for */
  private alive(who: Who, pose: Pose): Pose {
    const T = this.curT;
    const ph = 1.7 * (Object.keys(this.cast).indexOf(who) + 1);
    const closed = pose.face === 'laugh' || pose.face === 'sleepy' || pose.face === 'blow';
    return {
      ...pose,
      tilt: (pose.tilt ?? 0) + 0.05 * Math.sin(T * 1.6 + ph) + 0.02 * Math.sin(T * 3.3 + 2 * ph),
      lean: (pose.lean ?? 0) + 0.02 * Math.sin(T * 1.05 + 3 * ph),
      bob: (pose.bob ?? 0) + 2.5 * Math.sin(T * 2.3 + ph),
      blink: pose.blink || (!closed && (T + ph * 0.61) % 3.2 < 0.09),
      // eye darts: the reference's faces change every phrase (ref 1's hook: neutral, wide, a side glance inside 1 s); the
      // eyes flick aside for 0.55 s every 1.9 s, alternating sides, on top of where the shot has them looking
      look: closed ? pose.look : Math.max(-1, Math.min(1, (pose.look ?? 0) + this.dart(T + ph * 0.37))),
    };
  }

  private dart(T: number) {
    const k = Math.floor(T / 1.9);
    const c = T - k * 1.9;
    return c > 1.35 ? (k % 2 ? 0.45 : -0.45) : 0;
  }

  /** p moved d metres to the camera's right (a prop at an actor's side) */
  beside(p: THREE.Vector3, d: number) {
    const c = this.core.camera;
    const r = new THREE.Vector3(1, 0, 0).applyQuaternion(c.quaternion).setY(0).normalize();
    return p.clone().addScaledVector(r, d);
  }

  prop(o: THREE.Object3D, p: THREE.Vector3, towardCam: number) {
    const c = this.core.camera.position;
    const d = c.clone().sub(p).setY(0).normalize();
    o.position.copy(p).addScaledVector(d, towardCam);
    o.visible = true;
    this.propsUsed.add(o);
  }

  /** A warm light at an actor's lantern hand (offset in metres: right, up). */
  hand(who: Who, dx: number, dy: number) {
    this.hands.push({ who, dx, dy });
  }

  hammerPhase(t: number) {
    // three hits: 24.5, 24.95, 25.45 (planks appear on them)
    const hits = [24.51, 24.98, 25.5];
    for (const h of hits) if (t < h + 0.05) return 0.75 + 0.25 * smoothstep(h - 0.3, h, t) - 0.75 * smoothstep(h - 0.3, h - 0.05, t);
    return 0.0;
  }

  candle(on: boolean, t: number) {
    const b = this.world.bench;
    b.flame.visible = on;
    const f = 0.85 + 0.15 * Math.sin(t * 23) * Math.sin(t * 9.7);
    this.candleLight.position.copy(b.candle.position).add(V(0, 0.32, 0));
    this.candleLight.intensity = on ? 0.9 * f : 0;
    b.flame.scale.set(1, 2.2 * f, 1);
  }

  cloud(i: number, age: number, origin: THREE.Vector3, ignite: number, spark: THREE.Vector3, size: number, front: number) {
    const u = this.clouds[i].mat.uniforms;
    u.uAge.value = age;
    u.uOrigin.value.copy(origin);
    u.uIgnite.value = ignite;
    u.uSpark.value.copy(spark);
    u.uSize.value = size;
    u.uFront.value = front;
    this.clouds[i].points.visible = true;
    // the burning lights the room
    const burn = age > ignite ? Math.exp(-(age - ignite) * 3.5) * smoothstep(ignite, ignite + 0.12, age) : 0;
    this.bombLight.position.copy(origin).add(V(0, 0.55, 0));
    this.bombLight.intensity = Math.max(this.bombLight.intensity, burn * 3);
  }

  spark(t: number, t0: number, t1: number, from: THREE.Vector3, to: THREE.Vector3) {
    const m = this.sparkFx.mesh;
    if (t < t0 || t > t1 + 0.03) return;
    const k = easeInOutCubic(remap(t, t0, t1));
    m.position.copy(from).lerp(to, k);
    m.position.y += Math.sin(t * 7) * 0.02;
    m.visible = true;
    // round 52: the spark and its light came on at full strength in one frame (a pop at 46.47 s in the flicker scan);
    // it now catches over ~7 frames with a small flare, the way a struck spark does
    const ig = smoothstep(t0, t0 + 0.24, t);
    const flare = 1 + 0.35 * Math.exp(-(((t - t0 - 0.26) / 0.08) ** 2));
    m.scale.setScalar((0.25 + 0.75 * ig) * flare);
    this.sparkFx.mat.color.setRGB(12, 6, 1.5).multiplyScalar((0.7 + 0.3 * Math.sin(t * 40)) * ig);
    this.sparkFx.glow.rotation = t * 3;
    this.sparkFx.glow.opacity = (0.75 + 0.25 * Math.sin(t * 37)) * ig;
    this.bombLight.position.copy(m.position);
    this.bombLight.intensity = Math.max(this.bombLight.intensity, 0.22 * ig * flare); // round 42: 0.6 flooded the flour pile white as the spark rose off it
  }

  // ---------------- per frame

  private shotsAt(t: number): [Shot, number][] {
    const out: [Shot, number][] = [];
    for (let i = 0; i < SHOTS.length; i++) {
      const s = SHOTS[i];
      const next = SHOTS[i + 1];
      const inD = s.dissolve ? D / 2 : 0;
      const outD = next?.dissolve ? D / 2 : 0;
      if (t < s.a - inD || t >= s.b + outD) continue;
      let w = 1;
      if (inD > 0 && t < s.a + inD) w = remap(t, s.a - inD, s.a + inD);
      if (outD > 0 && t > s.b - outD) w = Math.min(w, 1 - remap(t, s.b - outD, s.b + outD));
      if (w > 0.001) out.push([s, w]);
    }
    if (!out.length) out.push([SHOTS[SHOTS.length - 1], 1]);
    return out;
  }

  private setWorld(st: number, look: Look, t: number) {
    const w = this.world;
    // lanterns and the light they give
    let litFrac = 0;
    const litPos: [THREE.Vector3, number][] = [];
    w.lanterns.update((i) => {
      const s = lanternState(i, st);
      if (s.lit > 0 && s.show > 0) {
        litFrac += s.lit / 60;
        litPos.push([w.lanterns.lampPos(i), s.lit]);
      }
      return s;
    }, this.core.camera.position);
    for (const L of w.lampLights) {
      let k = 0;
      for (const [p, l] of litPos) k += l * Math.exp(-p.distanceToSquared(L.position) * 0.12);
      L.intensity = Math.min(k, 10) * 1.1;
    }
    // the swinging one gets its own moving light
    if (st > LT.swing0 - 0.5 && st < LT.boom) {
      const s = lanternState(LT.swingLamp, st);
      const h = w.lanterns.hooks[LT.swingLamp];
      this.swingLight.position.copy(h.pos).add(V(0, -h.chain - 0.2, 0).applyEuler(new THREE.Euler(s.swing, 0, s.swing * 0.3)));
      this.swingLight.intensity = 2.2;
    } else this.swingLight.intensity = 0;
    w.millGlass.color.setRGB(0.04 + 3 * litFrac, 0.04 + 1.6 * litFrac, 0.07 + 0.5 * litFrac);
    for (const L of w.windowLights) L.intensity = st < LT.boom ? 2.2 * litFrac : 0;
    for (const L of w.rivalLights) L.intensity = 4;
    w.streakMat.uniforms.uI.value = 1;
    w.streakMat.uniforms.uTime.value = t;
    // the wheels: slow at first, fast once the fifty lanterns are up
    const spin = (x: number) => x * 0.6 + Math.max(0, x - LT.fifty) * 1.1;
    const ang = st < LT.boom ? spin(st) : spin(LT.boom);
    w.wheel.rotation.z = -ang;
    w.gearWheel.rotation.z = -ang * 1.5;
    w.runner.rotation.y = ang * 3.2;
    w.rivalWheel.rotation.z = -t * 1.1;
    // the door: bursts open as Mole is thrown, slams after
    const open = smoothstep(26.3, 26.42, st) * (1 - smoothstep(27.45, 27.6, st));
    w.door.rotation.y = -1.9 * open;
    this.doorLight.intensity = open * 3.5 * (0.3 + litFrac);
    // planks: the close-up window (west) gets them on the hammer hits, the rest at once
    const hits = [24.51, 24.98, 25.5];
    w.planks.forEach((set, wi) => {
      set.forEach((p, k) => {
        const isWest = wi === w.planks.length - 2; // order: S S N N W E
        p.visible = st >= LT.boom ? false : isWest ? st >= hits[k] : st >= W.nailed;
      });
    });
    // the tally
    // round 58: the count rolls 388 to 512 on "pulled" (fast, then settling, like a counter), then the circle sweeps on
    const n = Math.round(lerp(388, 512, easeOutCubic(remap(st, W.pulled - 0.3, W.pulled + 0.25))));
    const ring = Math.round(20 * easeInOutCubic(remap(st, W.pulled + 0.2, W.pulled + 0.48))) / 20;
    if (n !== w.boardDrawn[0] || ring !== w.boardDrawn[1]) {
      drawTally((w.boardTex.image as HTMLCanvasElement).getContext('2d')!, n, ring);
      w.boardTex.needsUpdate = true;
      w.boardDrawn = [n, ring];
    }
    // shafts fade as the room fills with light, and once the planks are up
    const planked = st >= W.nailed ? 0.25 : 1;
    w.shaftMat.uniforms.uI.value = look.shafts * planked * (1 - 0.6 * litFrac);
    w.shaftMat.uniforms.uTime.value = t;
    for (const m of w.shafts) m.visible = look.shafts > 0 && st < LT.boom;
    // the blast
    const age = st - LT.boom;
    const after = age >= 0;
    w.millTop.visible = !after;
    w.millBroken.visible = after;
    for (const m of w.millWalls) m.color.set(after ? '#6a5e58' : '#ffffff');
    const b = this.blast;
    b.light.intensity = after ? 130 * Math.exp(-age * 7) + 70 * Math.exp(-age * 0.5) * (0.75 + 0.25 * noise1(t * 16, 10)) + 45 : 0;
    b.flash.coreMat.uniforms.uI.value = 0;
    this.ruinLight.position.set(0.4, 2.2, 6.0);
    this.ruinLight.intensity = after && !look.inside ? (12 + 8 * Math.exp(-age * 0.5)) * (0.8 + 0.2 * noise1(t * 9, 4)) * smoothstep(0.2, 1.5, age) : 0;
    this.flames.mesh.visible = after && !look.inside;
    this.flames.mat.uniforms.uTime.value = t;
    this.flames.mat.uniforms.uGrow.value = smoothstep(0.25, 2.2, age);
    this.ruinEmbers.points.visible = after && !look.inside;
    this.ruinEmbers.mat.uniforms.uTime.value = t;
    this.ruinEmbers.mat.uniforms.uScale.value = this.core.H * 0.9;
    this.ruinEmbers.mat.uniforms.uI.value = smoothstep(1.0, 3.0, age);
    b.flash.ringMat.uniforms.uI.value = 0;
    b.embers.mat.uniforms.uAge.value = look.inside ? -10 : age;
    b.embers.mat.uniforms.uScale.value = this.core.H * 0.9;
    b.embers.points.visible = !look.inside;
    for (const s of [b.fire, b.smoke, b.dust, b.flames, b.chimney]) s.mesh.visible = false;
    b.leaks.mesh.visible = !look.inside && !after;
    if (b.leaks.mesh.visible) {
      b.leaks.update(st);
      const u = b.leaks.mat.uniforms;
      u.uSun.value.copy(MOON_DIR);
      u.uSunCol.value.set('#9fb2ff').multiplyScalar(0.32);
      u.uAmb.value.set('#3a4878').multiplyScalar(0.4);
      u.uGlowPos.value.copy(w.blastOrigin);
      u.uGlow.value = 0.6;
    }
    if (!look.inside) b.debris.update(st);
    b.debris.mesh.visible = !look.inside && after;
    // the pile's faint glow
    // (set by the shot; reset each frame in frame())
  }

  showPaper() {
    this.world.paper.visible = true;
  }

  /** k of the way from one look's light, fog, snow and cast tint to another's (a shot looking out of a door) */
  towardLook(from: Look, to: Look, k: number) {
    // applied after the shot's own look is set (an act runs before setLook, which used to undo this)
    this.toward = k > 0 ? [from, to, k] : null;
  }
  private toward: [Look, Look, number] | null = null;

  private applyToward(from: Look, to: Look, k: number) {
    const c = new THREE.Color();
    this.hemi.color.set(from.hemiSky).lerp(c.set(to.hemiSky), k);
    this.hemi.groundColor.set(from.hemiGround).lerp(c.set(to.hemiGround), k);
    this.hemi.intensity = lerp(from.hemi, to.hemi, k);
    this.moon.intensity = lerp(from.moon, to.moon, k);
    // two environment maps can't mix: fade the first out and the second in
    const warm = (l: Look) => (l.envKind === 'warm' ? this.envWarm : this.envNight);
    this.scene.environment = k < 0.5 ? warm(from) : warm(to);
    this.scene.environmentIntensity = k < 0.5 ? from.env * (1 - 2 * k) : to.env * (2 * k - 1);
    this.fog.color.set(from.fog).lerp(c.set(to.fog), k);
    this.fog.density = lerp(from.fogDensity, to.fogDensity, k);
    if (to.snow > 0) {
      this.snow.points.visible = true;
      this.snow.mat.uniforms.uAmount.value = to.snow * k;
    }
    const tint = new THREE.Color(...from.tint).lerp(new THREE.Color(...to.tint), k);
    for (const a of Object.values(this.cast)) (a.colorMat.uniforms.uTint.value as THREE.Color).copy(tint);
  }

  private setLook(look: Look, cam: Cam, st: number) {
    const s = this.scene;
    this.hemi.color.set(look.hemiSky);
    this.hemi.groundColor.set(look.hemiGround);
    this.hemi.intensity = look.hemi;
    s.environment = look.envKind === 'warm' ? this.envWarm : this.envNight;
    s.environmentIntensity = look.env;
    this.moon.intensity = look.moon;
    const [cx, cz, half] = look.shadow;
    const c = V(cx, 0, cz);
    this.moon.target.position.copy(c);
    this.moon.position.copy(c).addScaledVector(MOON_DIR, 60);
    const sc = this.moon.shadow.camera;
    if (sc.right !== half) {
      sc.left = -half;
      sc.right = half;
      sc.top = half;
      sc.bottom = -half;
      sc.updateProjectionMatrix();
    }
    this.fog.color.set(look.fog);
    this.fog.density = look.fogDensity;
    const sky = this.sky.mat.uniforms;
    // round 112: deeper and bluer (was #1c2862, #6a72bc, #4c5698, clouds #5a62a8): the reference's night skies are royal blue
    sky.uTop.value.set('#16297e');
    sky.uHorizon.value.set('#4f63c4'); // round 33: a touch deeper, and the gradient (sky.ts) reaches it sooner
    sky.uBottom.value.set('#3a4a9e');
    sky.uClouds.value = 0.35;
    sky.uCloudCol.value.set('#4a58b0');
    sky.uStars.value = 1;
    sky.uMoon.value = 1;
    sky.uBands.value = 1; // round 99
    sky.uRanges.value = 1; // round 111
    this.sky.mesh.position.copy(cam.pos);
    this.snow.points.visible = look.snow > 0;
    this.snow.mat.uniforms.uAmount.value = look.snow;
    this.snow.mat.uniforms.uCenter.value.copy(cam.pos).lerp(cam.tgt, 0.3);
    this.snow.mat.uniforms.uScale.value = this.core.H * 0.9;
    this.motes.points.visible = look.motes > 0 && st < LT.boom;
    this.motes.mat.uniforms.uI.value = look.motes;
    this.motes.mat.uniforms.uScale.value = this.core.H * 0.9;
    const tint = new THREE.Color(...look.tint);
    const fire = !look.inside && st >= LT.boom ? 0.5 : 0;
    for (const a of Object.values(this.cast)) {
      (a.colorMat.uniforms.uTint.value as THREE.Color).copy(tint);
      (a.colorMat.uniforms.uRim.value as THREE.Color).setRGB(1.0, 0.5, 0.2).multiplyScalar(fire);
    }
  }

  /** a subframe's length (s) while rendering motion blur, 0 otherwise: the snow streaks over it */
  private subDt = 0;
  private prevCam = new THREE.PerspectiveCamera();
  /** the frame's shutter open and close times (motion blur) */
  private shutterT: [number, number] = [0, 0];
  private probeCams = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];

  /** Round 64: how far the picture moves over the shutter, in output pixels: the most-moving of 27 probe points
   *  2.5, 5 and 15 m out along the frame's rays. At full size the fast flights' 4 to 6 subframes showed as stepped
   *  ghost copies of the roofs; the reference's flights blur in one smooth streak. */
  private shutterPx(shot: Shot, t0: number, t1: number) {
    const { W, H } = this.core;
    const [a, b] = this.probeCams;
    const put = (q: THREE.PerspectiveCamera, tt: number) => {
      const pc = handheld(shot.cam(tt), tt, shot.hand ?? 1);
      q.fov = pc.fov ?? 50;
      q.aspect = W / H;
      q.near = 0.05;
      q.far = 2000;
      q.updateProjectionMatrix();
      q.position.copy(pc.pos);
      q.up.set(0, 1, 0);
      q.lookAt(pc.tgt);
      if (pc.roll) q.rotateZ(pc.roll);
      q.updateMatrixWorld();
    };
    put(a, t0);
    put(b, t1);
    let px = 0;
    for (const nx of [-0.8, 0, 0.8])
      for (const ny of [-0.8, 0, 0.8])
        for (const d of [2.5, 5, 15]) { // round 67: 2.5 m too, for the beams the fly-through passes close to
          const v = new THREE.Vector3(nx, ny, 0.5).unproject(a).sub(a.position).normalize().multiplyScalar(d).add(a.position);
          const p0 = v.clone().project(a);
          const p1 = v.clone().project(b);
          if (Math.abs(p1.z) > 1) continue;
          px = Math.max(px, Math.hypot(((p1.x - p0.x) * W) / 2, ((p1.y - p0.y) * H) / 2));
        }
    return px;
  }

  private setCamera(c: Cam) {
    const cam = this.core.camera;
    const fov = c.fov ?? 50;
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.position.copy(c.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(c.tgt);
    if (c.roll) cam.rotateZ(c.roll);
    cam.updateMatrixWorld();
  }

  private renderShot(shot: Shot, t: number, weight: number) {
    const st = shot.stateT ? shot.stateT(t) : t;
    // A thumbnail can set its own camera (Film's `thumbCam` prop): a fixed pos/tgt/fov, no handheld. Unset for the film.
    const tc = (globalThis as { __thumbCam?: { pos: number[]; tgt: number[]; fov: number } | null }).__thumbCam;
    const cam = tc
      ? { pos: new THREE.Vector3(tc.pos[0], tc.pos[1], tc.pos[2]), tgt: new THREE.Vector3(tc.tgt[0], tc.tgt[1], tc.tgt[2]), fov: tc.fov }
      : handheld(shot.cam(t), t, shot.hand ?? 1);
    this.setCamera(cam);
    {
      const su = this.snow.mat.uniforms;
      su.uStreak.value = this.subDt > 0 ? 1 : 0;
      if (this.subDt > 0) {
        const c0 = this.core.camera;
        const q = this.prevCam;
        for (const [tt, m] of [[this.shutterT[0], su.uPrevVP.value], [this.shutterT[1], su.uNextVP.value]] as [number, THREE.Matrix4][]) {
          const pc = handheld(shot.cam(tt), tt, shot.hand ?? 1);
          q.fov = pc.fov ?? 50;
          q.aspect = c0.aspect;
          q.near = c0.near;
          q.far = c0.far;
          q.updateProjectionMatrix();
          q.position.copy(pc.pos);
          q.up.set(0, 1, 0);
          q.lookAt(pc.tgt);
          if (pc.roll) q.rotateZ(pc.roll);
          q.updateMatrixWorld();
          m.multiplyMatrices(q.projectionMatrix, q.matrixWorldInverse);
        }
        su.uRes.value.set(this.core.W, this.core.H);
      }
      const mu = this.motes.mat.uniforms; // round 67: the motes streak (dim) the same way
      mu.uStreak.value = su.uStreak.value;
      mu.uPrevVP.value.copy(su.uPrevVP.value);
      mu.uNextVP.value.copy(su.uNextVP.value);
      mu.uRes.value.set(this.core.W, this.core.H);
    }
    this.focus = shot.focus ? shot.focus(t) : cam.pos.distanceTo(cam.tgt);
    // reset per-shot things
    this.placed.clear();
    this.hands = [];
    for (const o of this.propsUsed) o.visible = false;
    this.sack.scale.setScalar(1);
    this.propsUsed.clear();
    for (const c of this.clouds) { c.points.visible = false; c.mat.uniforms.uDense.value = 1; }
    this.sparkFx.mesh.visible = false;
    this.bombLight.intensity = 0;
    this.pileGlow = 0;
    this.candle(false, t);
    this.bomb = -1;
    this.bombAt.set(3.45, 1.45, 0.6);
    this.bombSize = 0.17;
    this.bombFade = 1;
    this.world.bench.flame.visible = false; // lit only by the explainer (Film.candle)
    this.candleLight.intensity = 0;
    this.blast.debris.keepClear = shot.clearDebris ?? null;
    this.world.paper.visible = false;
    this.setWorld(st, shot.look, t);
    this.curT = t;
    this.toward = null;
    shot.act?.(t, this);
    for (const k of Object.keys(this.cast) as Who[]) if (!this.placed.has(k)) this.cast[k].hide();
    this.hands.forEach((h, i) => {
      const a = this.cast[h.who];
      const L = this.handLights[i];
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(a.mesh.quaternion);
      L.position.copy(a.mesh.position).addScaledVector(right, 0.35 + h.dx).add(V(0, h.dy, 0));
      L.intensity = 1.6;
    });
    for (let i = this.hands.length; i < this.handLights.length; i++) this.handLights[i].intensity = 0;
    // the pile glow (a faint ember on the flour's top)
    const pm = this.world.bench.pile.material as THREE.MeshStandardMaterial;
    pm.emissive.setRGB(1.0, 0.35, 0.08);
    pm.emissiveIntensity = this.pileGlow * 0.6;
    this.setLook(shot.look, cam, st);
    const tw = this.toward as [Look, Look, number] | null; // set by the act
    if (tw) this.applyToward(tw[0], tw[1], tw[2]);
    this.snow.mat.uniforms.uTime.value = t;
    this.motes.mat.uniforms.uTime.value = t;
    const lamp = this.world.lanterns.lampPos(LT.swingLamp);
    this.motes.mat.uniforms.uFocus.value.copy(lamp);
    this.motes.mat.uniforms.uFocusI.value = st > LT.swing0 - 0.5 ? 1 : 0;
    this.world.waterNormal.offset.set(t * 0.05, t * 0.012);
    // the fireballs
    const cam3 = this.core.camera;
    this.fireball.update(shot.look.inside || shot.stateT || shot.noBlast ? -1 : st - LT.boom, cam3, this.core.W, this.core.H, t);
    this.bombBall.origin.copy(this.bombAt);
    this.bombBall.size = this.bombSize;
    this.bombBall.soot = 0.55 * this.bombFade;
    this.bombBall.emit = 1.5 * this.bombFade;
    this.bombBall.update(this.bomb, cam3, this.core.W, this.core.H, t);
    if (this.bomb >= 0) {
      const k = this.bombSize / 0.1;
      this.bombLight.position.copy(this.bombAt).add(V(0, 0.5 * k, 0));
      this.bombLight.intensity = Math.max(this.bombLight.intensity, (12 * Math.exp(-this.bomb * 2.5) + 2.5) * k);
    }
    this.scene.updateMatrixWorld();
    this.core.view(this.scene, weight, {
      clear: new THREE.Color(shot.look.clear),
      ink: shot.look.ink,
      inkFar: 60,
      bloom: shot.look.bloom,
      bloomThreshold: shot.look.bloomThreshold,
      focus: this.focus,
      aperture: shot.aperture ?? 0, // round 82: the reference's sets stay in focus behind his characters; a default of 1 blurred even the owner's own face
    });
  }

  /** Draw the frame at time t (seconds). quality 0: one subframe (stills); 1: the shot's motion blur. */
  frame(t: number, fps: number, quality: number) {
    const shots = this.shotsAt(t);
    // round 79: a dissolve's two shots go into two accumulators, each at full weight, are graded on their own and
    // mixed on screen (core.finish): an editor's crossfade, like the reference's, not a mix of linear light
    const two = shots.length === 2;
    this.core.begin();
    shots.forEach(([shot, w], li) => {
      this.core.setLayer(two ? li : 0);
      const lw = two ? 1 : w;
      let n = quality > 0 ? shot.blur ?? 2 : 1;
      // round 91: the reference's picture is crisp whenever the camera drifts or shakes and smears only on fast moves. A half
      // frame's shutter everywhere took 10 to 30% of the fine detail off slow handheld close-ups (frame 366: 0.031
      // still, 0.021 blurred). the reference's camera moves as fast as ours (measure.py's 0.1 s steps: median 11.5 to 22.7
      // on his three, 17 on full8) and his frames stay at 0.040 to 0.048, so his ordinary moves carry next to no
      // blur. Now 0.15 of a frame under 25 px of movement a frame, rising to a half frame at 70 px (whips, fast
      // pans), unless the shot sets its own (the flights)
      const fast = shot.shutter === undefined && quality > 0 ? smoothstep(25, 70, this.shutterPx(shot, t - 0.5 / fps, t + 0.5 / fps)) : 0;
      // round 109: the fast end 0.5 to 0.3 of a frame (the reference's frames fall under a detail of 12 only 3 to 7% of the time, ours 10%)
      const shutter = Math.min(shot.shutterMax ?? 1, shot.shutter ?? lerp(0.15, 0.3, fast)) / fps;
      // round 64: enough subframes that the copies sit at most 5 px apart (up to 24), so fast moves streak smoothly
      if (n > 1) n = Math.max(n, Math.min(24, Math.ceil(this.shutterPx(shot, t - shutter / 2, t + shutter / 2) / 5)));
      this.subDt = n > 1 ? shutter / n : 0;
      this.shutterT = [t - shutter / 2, t + shutter / 2];
      for (let s = 0; s < n; s++) {
        const ts = n > 1 ? t + ((s + 0.5) / n - 0.5) * shutter : t;
        this.redraw = s === 0;
        this.renderShot(shot, ts, lw / n);
      }
    });
    this.core.setLayer(0);
    const gradeOf = (s: Shot): Grade => ({ ...DEFAULT_GRADE, ...s.look.grade, ...(s.grade ? s.grade(t) : {}) });
    const trim = (g: Grade): Grade => {
      // a global trim from draft4's measure (brightness 0.402, blacks 0.162) towards the reference's (0.43-0.44, 0.14-0.15)
      // draft6 (gamma 0.92): brightness 0.421 but blacks up to 0.167; the lift is the black floor (applied last),
      // so lower it and push exposure, which moves the mids far more than the darks
      // round 74: the final is full resolution, which measures darker than the half-res drafts (full1: brightness
      // 0.424, blacks 0.124, against draft34's 0.444 and 0.142: snow, motes and glints are sized in pixels, so they
      // cover 4x the frame at half res). Trimmed on full renders: the reference's 0.431-0.442 and 0.138-0.153
      g.exposure = (g.exposure ?? 1) * 1.52; // round 130: 1.52 (full24 0.431 after the soot and the lower moon shot); round 126: 1.505 (full21 0.431, the reference's lower edge); round 114: 1.49 (full17 0.428 after the bluer nights); round 102: 1.46 (full13 0.429); round 100: 1.42 (full12 0.423: the yard clutter darkens the snow); round 96: 1.38 (full10 0.421, the lantern rooms lost their glare); round 94: 1.35 (full9 0.429, and the lanterns no longer blow out); round 91: 1.33 (full8 0.426); round 85: the set ink (round 82) darkened full6 to 0.430, blacks 0.136; round 89: the rooms in the windows (round 86) took their wide halos and the darker brick joints (84) took full7 to 0.417
      g.lift = (g.lift ?? 0) * 0.9; // full3: blacks 0.136 at 0.78; round 85: 0.82 to 0.86 after the set ink; round 89: 0.9 (full7 blacks 0.135)
      // draft5 still 0.403 (the exposure trim moved the whites more than the mean): lift the mids instead
      g.gamma = (g.gamma ?? 1) * 0.86; // round 89: 0.895 to 0.875 (full7); round 96: 0.86 (full10)
      // draft8: blacks 0.163 (the reference 0.138-0.153): few pixels in our frames are dark, so a touch more contrast;
      // draft9 at 1.06 overshot (blacks 0.131, brightness 0.427), so halfway, with the mids lifted a hair
      g.contrast = (g.contrast ?? 1) * 1.03;
      return g;
    };
    if (two) {
      const [[s0, w0], [s1, w1]] = shots;
      this.core.finish(trim(gradeOf(s0)), trim(gradeOf(s1)), w1 / Math.max(1e-6, w0 + w1));
      return;
    }
    // one shot: its grade, blended with its neighbour's across a fly-through boundary
    const main = shots[0][0];
    let g: Grade = gradeOf(main);
    const mi = SHOTS.indexOf(main);
    const FLY = 0.15;
    const prev = SHOTS[mi - 1];
    const next = SHOTS[mi + 1];
    if (main.flyIn && prev && t - main.a < FLY) g = mixGrade(g, gradeOf(prev), 0.5 * (1 - (t - main.a) / FLY));
    else if (next?.flyIn && main.b - t < FLY) g = mixGrade(g, gradeOf(next), 0.5 * (1 - (main.b - t) / FLY));
    this.core.finish(trim(g));
  }

  dispose() {
    this.core.dispose();
  }
}

export { MILL, RIVAL };
