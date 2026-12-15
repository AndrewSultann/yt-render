// The starter film: one place, one actor, four shots (the first two joined into one camera move), 8.5 s, in a day
// look and a night look (StarterDay and StarterNight run this same file). A TEMPLATE to start a new film from: the machinery is the worked example's
// (films/mill/film.ts) cut to the minimum; the place, the actor and the shots are placeholders.
// Change for your story (marked YOURS): W (your words), the cast in the constructor, the shot list, and the light
// in looks.ts and the sets in world.ts.
// Keep: the Shot fields, the camera helpers, join(), frame()'s motion blur and dissolves, the ink pass and the grade.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Actor, Pose } from '../../engine/cast';
import { Sky } from '../../engine/sky';
import { easeInOutCubic, easeInOutSine, easeOutCubic, lerp, noise1, remap, smoothstep } from '../../engine/util';
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
import { Word } from '../../types';
import { buildWorld, CAT, CUSTOMER, INSIDE, MOUTH, MOON_SKY, SPOUT, World } from './world';
import { EnvKind, Look, NIGHT, ROOM, skyLight, TRIM } from './looks';
import words from './words.json';
import script from './script.json';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D = 9 / 30; // a dissolve's length: 9 frames (mill round 94: the reference's are 5 to 9)
/** fov is vertical, in degrees. A 9x16 frame is 0.56 as wide as it is tall: line things up in depth, not side by side. */
export interface Cam { pos: THREE.Vector3; tgt: THREE.Vector3; fov?: number; roll?: number }

// ---------------------------------------------------------------- shots
export interface Shot {
  id: string; // a name you'll recognise in the logs
  a: number; // start and end, seconds: always from W
  b: number;
  dissolve?: boolean; // comes in on a dissolve of D (else a cut): keep them for changes of place
  look: Look;
  cam: (t: number) => Cam;
  act?: (t: number, f: Film) => void; // place the cast (f.put) and move anything that moves
  blur?: number; // motion-blur subframes at quality 1 (default 2, raised on fast moves)
  shutter?: number; // in frames; unset = adaptive (blur only on fast moves)
  shutterMax?: number; // a ceiling on the adaptive shutter: a face stays readable through a fast move
  grade?: (t: number) => Partial<Grade>; // on top of the look's grade
  aperture?: number; // depth of field (0, the default, is off); the focus is where the camera aims
  hand?: number; // the handheld wobble's strength (1 = default, 0 = locked off)
  focus?: (t: number) => number; // a focus distance override, metres
  part?: (t: number) => Shot; // set by join(): the part on screen at t, for its look, action, lens and handheld
  mix?: (t: number) => { A: Shot; B: Shot; k: number } | null; // set by join(): inside the move, both parts and how far along
}

// ---------------------------------------------------------------- joins: two shots as one camera move
// The reference's cut rate is usually far under one cut per line (the worked example's reference 5.5 to 21 a minute;
// a starter film that cuts on every line measured 36). A join turns a cut into a camera move: shot A until `at`, then
// a move of `blend` seconds into shot B, the cast switching to B's places at `at`, inside the move's motion blur.
// What reverse-video's cut detector still counts as a cut (all found by measuring, none visible on stills):
// - a move under about 0.7 s (a 0.3 s whip measured as a hard cut): keep `blend` at 0.7 to 1.4 s;
// - the light switching in one frame inside a smooth move: here the whole look blends inside the move (every light,
//   the cast's tint, the fog, bloom, depth of field and the grade), so give each shot its own look freely;
// - someone vanishing in front of the lens when the cast switch: put the same people in both shots, or keep the
//   path clear of them (`lift` cranes the camera over heads on the way);
// - a camera that turns 100 degrees or more: a slid aim point passes under the lens and the move looks at the floor;
//   `turn` turns the camera on the short arc instead. Only where the aims are far apart: turning every join made
//   more hard cuts, not fewer.
// Check a join on the measured render (scripts/cutspots.py on its work folder, or the detector's cut list), never on
// stills: three rounds of a test film "passed" on stills a few frames apart and the detector still counted the cut.
/** Two shots as one camera move into B, centred on `at` (seconds, from W). */
function join(A: Shot, B: Shot, at: number, blend = 0.9, lift = 0, turn = false): Shot {
  const cam = (t: number): Cam => {
    if (t <= at - blend / 2) return A.cam(t);
    if (t >= at + blend / 2) return B.cam(t);
    const k = easeInOutCubic(remap(t, at - blend / 2, at + blend / 2));
    const ca = A.cam(t);
    const cb = B.cam(t);
    const pos = ca.pos.clone().lerp(cb.pos, k);
    pos.y += lift * Math.sin(Math.PI * k); // a crane over heads on the way
    const da = ca.tgt.clone().sub(ca.pos);
    const db = cb.tgt.clone().sub(cb.pos);
    let tgt = ca.tgt.clone().lerp(cb.tgt, k);
    if (turn && da.angleTo(db) > 1.75) {
      // yaw on the short arc, pitch and aim distance, from the moving camera
      const la = da.length();
      const lb = db.length();
      const ya = Math.atan2(da.x, da.z);
      let dy = Math.atan2(db.x, db.z) - ya;
      while (dy > Math.PI) dy -= 2 * Math.PI;
      while (dy < -Math.PI) dy += 2 * Math.PI;
      const yaw = ya + dy * k;
      const pitch = lerp(Math.asin(da.y / la), Math.asin(db.y / lb), k);
      tgt = pos.clone().add(V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(lerp(la, lb, k)));
    }
    return { pos, tgt, fov: lerp(ca.fov ?? 50, cb.fov ?? 50, k), roll: lerp(ca.roll ?? 0, cb.roll ?? 0, k) };
  };
  const mix = (t: number): { A: Shot; B: Shot; k: number } | null => {
    if (Math.abs(t - at) < blend / 2) return { A, B, k: easeInOutCubic(remap(t, at - blend / 2, at + blend / 2)) };
    const x = t < at ? A : B;
    return x.mix ? x.mix(t) : null;
  };
  // a joined shot can join again: part and mix look inside
  const part = (t: number): Shot => {
    const x = t < at ? A : B;
    return x.part ? x.part(t) : x;
  };
  return { ...A, id: `${A.id} + ${B.id}`, b: B.b, dissolve: A.dissolve, cam, part, mix, blur: Math.max(A.blur ?? 2, B.blur ?? 2, 3) };
}
/** Join the shot whose id starts with `id` to the one after it, in place. */
function joinAt(L: Shot[], id: string, at: number, blend = 0.9, lift = 0, turn = false) {
  const i = L.findIndex((x) => x.id.startsWith(id));
  if (i < 0 || i + 1 >= L.length) throw new Error(`gincat: no shot "${id}" with a shot after it to join`);
  L.splice(i, 2, join(L[i], L[i + 1], at, blend, lift, turn));
}

// ---------------------------------------------------------------- camera helpers. mill also has bez (a curved move),
// keyPath (one camera through many keyframes) and shake (impacts): copy them from films/mill/film.ts as you need them
/** A straight move from p0 to p1 between times a and b. */
function move(t: number, a: number, b: number, p0: THREE.Vector3, p1: THREE.Vector3, ease = easeInOutCubic) {
  return p0.clone().lerp(p1, ease(remap(t, a, b)));
}
/** An impact shake at t0, dying away. */
function shake(c: Cam, t: number, t0: number, amp: number, decay = 5) {
  const a = t >= t0 ? amp * Math.exp(-(t - t0) * decay) : 0;
  c.pos.x += noise1(t * 26, 1) * a;
  c.pos.y += noise1(t * 26, 2) * a * 0.7;
  c.tgt.x += noise1(t * 22, 3) * a * 1.3;
  c.tgt.y += noise1(t * 22, 4) * a;
  return c;
}
/** A slow gimbal drift: a little life in a camera that would otherwise sit still. */
function drift(p: THREE.Vector3, t: number, k = 1) {
  return p.clone().add(V(noise1(t * 0.6, 11) * 0.03 * k, noise1(t * 0.5, 12) * 0.02 * k, noise1(t * 0.55, 13) * 0.03 * k));
}
/** Handheld: a small aim and roll wobble at 2 to 6 Hz, the same angle near or far. renderShot applies it to every
 *  shot at the shot's `hand` (mill: the reference's frame-to-frame jitter is 0.5 to 2.5% of the frame's width). */
function handheld(c: Cam, t: number, k = 1) {
  const d = c.pos.distanceTo(c.tgt);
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

// ---------------------------------------------------------------- the word times we cut on
const WORDS = words as Word[];
/** Where each narration line starts in WORDS: the script's lines, split on spaces the way words.json is. */
const LINES = script as string[];
const OFF: number[] = [];
{
  let n = 0;
  for (const l of LINES) {
    OFF.push(n);
    n += l.split(/\s+/).filter((x) => /[\w£]/.test(x)).length;
  }
  OFF.push(n);
  if (n !== WORDS.length) console.warn(`gincat: script has ${n} words, words.json ${WORDS.length}`);
}
/** The start of the kth word of line i (k may be negative: from the line's end). */
function ws(i: number, k = 0) {
  const j = k >= 0 ? OFF[i] + k : OFF[i + 1] + k;
  return WORDS[Math.max(0, Math.min(WORDS.length - 1, j))].s;
}
function we(i: number, k = -1) {
  const j = k >= 0 ? OFF[i] + k : OFF[i + 1] + k;
  return WORDS[Math.max(0, Math.min(WORDS.length - 1, j))].e;
}
/** the line's first word */
const L = (i: number) => (i === 0 ? 0 : ws(i));
const END = WORDS[WORDS.length - 1].e + 0.6;
export const DURATION = END;

/** Lip sync for whoever is speaking the words between a and b. */
function mouth(t: number, a = 0, b = 1e9) {
  if (t < a || t > b) return 1;
  for (const x of WORDS) {
    if (t < x.s - 0.03 || t >= x.e) continue;
    const k = Math.floor((t - x.s + 0.03) * 15);
    const h = Math.abs(Math.sin(k * 12.9898 + x.s * 78.233) * 43758.5453) % 1;
    return k === 0 ? 2 : h < 0.4 ? 3 : h < 0.65 ? 2 : h < 0.85 ? 4 : 1;
  }
  return 1;
}

// the places people stand
const HERO_CAT = V(-1.85, 0, 0.4); // beside the cat, hammer in hand
const DOOR_R = V(1.75, 0, 1.2); // the neighbours' doorway across the alley
const BARREL = V(1.5, 0, 3.3); // the gin seller's barrel
const HEAD = (p: THREE.Vector3, h = 1.3) => p.clone().add(V(0, h, 0));

function shots(): Shot[] {
  const S: Shot[] = [
    // ---- 0: "He nailed a wooden cat to his window, | and told all of London to talk to it."
    {
      id: 'hook: the hammer nails the cat up',
      a: 0, b: ws(0, 8), look: NIGHT, aperture: 3.5, hand: 1.2, shutterMax: 0.3,
      cam: (t) => shake({ pos: move(t, 0, ws(0, 8), V(-0.55, 1.5, 2.9), V(-0.8, 1.46, 2.55), easeOutCubic), tgt: CAT.clone().add(V(0.05, 0.05, -0.35)), fov: 44 }, t, ws(0, 1), 0.035, 7),
      act: (t, f) => {
        const hits = [ws(0, 1), ws(0, 4), ws(0, 7)];
        let ph = 1;
        for (const h of hits) if (t > h - 0.35) ph = remap(t, h - 0.35, h);
        f.put('hero', HERO_CAT, { face: 'determined', arms: 'hammer', phase: ph, turn: -0.6, look: -0.6 });
        const last = hits.filter((h) => t >= h).pop();
        f.world.cat.rotation.x = last !== undefined ? 0.06 * Math.exp(-(t - last) * 9) * Math.sin((t - last) * 40) : 0;
      },
    },
    {
      id: 'wide: he shows the alley his cat',
      a: ws(0, 8), b: L(1), look: NIGHT, hand: 0.6,
      cam: (t) => {
        const k = easeOutCubic(remap(t, ws(0, 8), L(1) + 0.3));
        return { pos: V(0.9, 1.6, 5.2).lerp(V(1.5, 2.9, 8.6), k), tgt: V(-1.3, 1.4, 1.2).lerp(V(-1.0, 1.9, 0.6), k), fov: lerp(46, 52, k) };
      },
      act: (t, f) => {
        const k = easeInOutSine(remap(t, ws(0, 8), ws(0, 11)));
        f.put('hero', HERO_CAT.clone().lerp(V(-0.6, 0, 2.6), k), { face: 'smug', arms: 'up', armsFrom: 'hammer', armsK: smoothstep(ws(0, 9), ws(0, 11), t), walk: k > 0 && k < 1 ? t * 1.8 : undefined, turn: 0.3 });
        f.put('n1', DOOR_R, { face: 'neutral', arms: 'cross', turn: -0.5 });
        f.put('n2', DOOR_R.clone().add(V(-0.1, 0, 0.75)), { face: 'smirk', arms: 'hips', turn: -0.5 });
      },
    },
    // ---- 1: "His neighbours laughed. | Who buys anything from a cat?"
    {
      id: 'neighbours laugh',
      a: L(1), b: ws(1, 3), look: NIGHT, aperture: 2.5, hand: 1.3,
      cam: (t) => ({ pos: drift(V(-1.1, 1.25, 3.4), t), tgt: move(t, L(1), ws(1, 3), V(1.5, 1.35, 1.4), V(1.6, 1.3, 1.6)), fov: 40 }),
      act: (t, f) => {
        f.put('n1', DOOR_R, { face: 'laugh', arms: 'belly', turn: -0.4, shake: 3 * Math.sin(t * 30) });
        f.put('n2', DOOR_R.clone().add(V(-0.1, 0, 0.75)), { face: 'laugh', arms: 'point', armsFrom: 'hips', armsK: smoothstep(L(1), L(1) + 0.3, t), turn: -0.6, shake: 2 * Math.sin(t * 27) });
        f.put('hero', V(-0.6, 0, 2.6), { face: 'smug', arms: 'hips', turn: 0.5 }, true);
      },
    },
    {
      id: 'close: "who buys from a cat?"',
      a: ws(1, 3), b: L(2), look: NIGHT, aperture: 4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, ws(1, 3), L(2), HEAD(DOOR_R, 1.32).add(V(-1.25, 0.05, 1.45)), HEAD(DOOR_R, 1.32).add(V(-1.0, 0.0, 1.2))), tgt: HEAD(DOOR_R.clone().add(V(-0.1, 0, 0.75)), 1.2), fov: 38 }),
      act: (t, f) => {
        f.put('n2', DOOR_R.clone().add(V(-0.1, 0, 0.75)), { face: 'laugh', arms: 'point', turn: -0.7, tilt: 0.1 * Math.sin(t * 9), talk: mouth(t, ws(1, 3), we(1)) });
        f.put('n1', DOOR_R, { face: 'laugh', arms: 'belly', turn: -0.3 });
      },
    },
    // ---- 2: "You see, it was seventeen thirty-six, | and London had just made cheap gin illegal."
    {
      id: 'the pivot: London, 1736',
      a: L(2), b: ws(2, 6), look: NIGHT, dissolve: true, hand: 0.5,
      cam: (t) => {
        const k = easeInOutSine(remap(t, L(2) - 0.2, ws(2, 6) + 0.4));
        return { pos: V(0.3, 1.0, 6.0).lerp(V(0.2, 3.4, 3.0), k), tgt: V(0.1, 3.2, -20).lerp(V(0.4, 6.5, -40), k), fov: 52 };
      },
      act: (t, f) => {
        f.put('cust', V(-0.4, 0, -6.5), { face: 'sleepy', arms: 'down', walk: t * 1.2, turn: 0.2 });
        f.put('n1', V(1.4, 0, -10), { face: 'neutral', arms: 'cross' });
      },
    },
    {
      id: 'push in: NO GIN',
      a: ws(2, 6), b: L(3), look: NIGHT, aperture: 3, hand: 0.8,
      cam: (t) => ({ pos: move(t, ws(2, 6), L(3) + 0.2, V(0.5, 1.7, -0.15), V(1.55, 1.75, -0.52), easeInOutCubic), tgt: V(2.4, 1.78, -0.6), fov: 42 }),
    },
    // ---- 3: "Sell one glass without a fifty-pound licence, | and an informer could turn you in for a reward."
    {
      id: 'the gin seller pours a cup',
      a: L(3), b: ws(3, 7), look: NIGHT, aperture: 3, hand: 1.2,
      cam: (t) => ({ pos: move(t, L(3), ws(3, 7), V(-0.4, 1.25, 5.3), V(-0.15, 1.2, 4.8)), tgt: HEAD(BARREL, 1.05), fov: 42 }),
      act: (t, f) => {
        f.put('seller', BARREL, { face: 'smug', arms: 'coin', coinMark: '', turn: -0.4 });
        f.put('cust', BARREL.clone().add(V(-0.75, 0, -0.9)), { face: 'smirk', arms: 'raise', turn: 0.5 }, true);
      },
    },
    {
      id: 'the informer behind them',
      a: ws(3, 7), b: L(4), look: NIGHT, aperture: 3.5, hand: 1,
      cam: (t) => ({ pos: move(t, ws(3, 7), L(4), V(1.0, 1.35, 1.9), V(0.95, 1.4, 2.25)), tgt: HEAD(V(0.6, 0, 6.2), 1.25), fov: 40 }),
      act: (t, f) => {
        f.put('inf1', V(0.6, 0, 6.2), { face: t < ws(3, 16) ? 'smirk' : 'smug', arms: t < ws(3, 16) ? 'point' : 'coin', armsFrom: 'point', armsK: smoothstep(ws(3, 16), ws(3, 16) + 0.3, t), turn: -0.3 });
        f.put('seller', BARREL, { face: 'worried', arms: 'coin', turn: 0.6 }, true);
      },
    },
    // ---- 4: "Informers prowled every alley. | Gin sellers were dragged off to prison by the dozen."
    {
      id: 'low: informers prowl',
      a: L(4), b: ws(4, 4), look: NIGHT, hand: 1.5,
      cam: (t) => ({ pos: move(t, L(4), ws(4, 4), V(0.5, 0.32, -3.2), V(0.4, 0.35, -3.9)), tgt: V(0.2, 1.6, -9), fov: 56 }),
      act: (t, f) => {
        const k = remap(t, L(4) - 0.5, ws(4, 4) + 0.5);
        f.put('inf1', V(-0.5, 0, lerp(-11, -7.6, k)), { face: 'determined', arms: 'lantern', lanternLit: true, walk: t * 1.6, turn: 0.2 });
        f.put('inf2', V(0.8, 0, lerp(-12, -8.6, k)), { face: 'angry', arms: 'down', walk: t * 1.6 + 0.5, turn: -0.2 });
      },
    },
    {
      id: 'a seller dragged off',
      a: ws(4, 4), b: L(5), look: NIGHT, hand: 1,
      cam: (t) => ({ pos: drift(V(-0.6, 1.7, 1.2), t), tgt: move(t, ws(4, 4), L(5), V(0.4, 1.1, -3.5), V(0.5, 1.0, -7.0)), fov: 46 }),
      act: (t, f) => {
        const k = remap(t, ws(4, 4) - 0.3, L(5) + 0.3);
        const z = lerp(-2.8, -7.5, k);
        f.put('seller', V(0.2, 0, z), { face: 'shock', arms: 'flail', phase: t * 3, walk: t * 1.5, turn: 0.7, emanata: 0.8 });
        f.put('inf2', V(0.75, 0, z - 0.45), { face: 'angry', arms: 'point', walk: t * 1.5, turn: -0.2 });
      },
    },
    // ---- 5: "So he had a friend rent the house, | so his name was on nothing."
    {
      id: 'a friend rents the house',
      a: L(5), b: ws(5, 8), look: NIGHT, aperture: 2.5, hand: 0.8,
      cam: (t) => ({ pos: move(t, L(5), ws(5, 8), V(0.4, 1.35, -0.4), V(0.15, 1.3, -0.9)), tgt: V(-2.0, 1.2, -1.3), fov: 44 }),
      act: (t, f) => {
        f.put('friend', V(-1.7, 0, -1.45), { face: 'smug', arms: 'coin', turn: 0.5 });
        f.put('hero', V(-1.55, 0, -0.4), { face: 'smirk', arms: 'cross', turn: -0.4, lean: -0.08 });
      },
    },
    {
      id: 'close: his name on nothing',
      a: ws(5, 8), b: L(6), look: NIGHT, aperture: 4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, ws(5, 8), L(6), HEAD(V(-1.55, 0, -0.4), 1.3).add(V(1.2, 0.05, 0.6)), HEAD(V(-1.55, 0, -0.4), 1.3).add(V(1.0, 0.03, 0.5))), tgt: HEAD(V(-1.55, 0, -0.4), 1.22), fov: 38 }),
      act: (t, f) => f.put('hero', V(-1.55, 0, -0.4), { face: 'smug', arms: 'shrug', armsFrom: 'cross', armsK: smoothstep(ws(5, 8), ws(5, 10), t), turn: 0.5 }),
    },
    // ---- 6: "He hung up the cat, | and slid a thin lead pipe under its paw."
    {
      id: 'he hangs the cat',
      a: L(6), b: ws(6, 5), look: NIGHT, aperture: 2.5, hand: 1,
      cam: (t) => ({ pos: move(t, L(6), ws(6, 5), V(-0.2, 1.5, 3.3), V(-0.45, 1.48, 2.95)), tgt: V(-2.1, 1.35, 0.9), fov: 44 }),
      act: (t, f) => {
        f.put('hero', HERO_CAT, { face: 'determined', arms: 'raise', turn: -0.6 });
        f.world.cat.position.y = 0.9 + 0.25 * (1 - easeOutCubic(remap(t, L(6), ws(6, 4))));
      },
    },
    {
      id: 'macro: the pipe under the paw',
      a: ws(6, 5), b: L(7), look: NIGHT, aperture: 6, hand: 0.6,
      cam: (t) => ({ pos: move(t, ws(6, 5), L(7), SPOUT.clone().add(V(0.75, 0.15, -0.65)), SPOUT.clone().add(V(0.6, 0.1, -0.5))), tgt: SPOUT.clone().add(V(-0.12, 0.02, 0.02)), fov: 34 }),
      act: (t, f) => {
        f.world.pipe.position.z = 0.05 - 0.35 * (1 - easeOutCubic(remap(t, ws(6, 6), we(6, 9))));
      },
    },
    // ---- 7: "That night, a voice whispered at the window."
    {
      id: 'that night: someone comes',
      a: L(7), b: L(8), look: NIGHT, dissolve: true, hand: 0.5,
      cam: (t) => {
        const k = easeInOutSine(remap(t, L(7), L(8) + 0.3));
        return { pos: V(1.2, 4.6, 7.5).lerp(V(0.9, 3.0, 5.6), k), tgt: V(-1.3, 0.8, 0.2).lerp(V(-1.6, 1.2, 1.2), k), fov: 48 };
      },
      act: (t, f) => {
        const k = easeInOutSine(remap(t, L(7) - 0.4, L(8)));
        f.put('cust', V(0.6, 0, 5).lerp(CUSTOMER, k), { face: 'worried', arms: 'down', walk: k < 1 ? t * 1.4 : undefined, turn: -0.5, look: -0.5 });
      },
    },
    // ---- 8: "Puss, give me two pennies of gin."
    {
      id: 'close: "Puss, give me two pennies of gin"',
      a: L(8), b: L(9), look: NIGHT, aperture: 4, shutterMax: 0.25, hand: 0.8,
      cam: (t) => ({ pos: move(t, L(8), L(9), V(-2.05, 1.5, 0.35), V(-2.0, 1.48, 0.55)), tgt: HEAD(CUSTOMER, 1.22), fov: 40 }),
      act: (t, f) => f.put('cust', CUSTOMER, { face: 'worried', arms: 'coin', coinMark: '', turn: -0.7, look: -0.8, lean: -0.1, talk: mouth(t, L(8), we(8)) }),
    },
    // ---- 9: "Two coins dropped into the cat's mouth."
    {
      id: 'macro: two coins into the mouth',
      a: L(9), b: L(10), look: NIGHT, aperture: 5, hand: 0.6, blur: 4,
      cam: (t) => ({ pos: move(t, L(9), L(10), MOUTH.clone().add(V(1.05, 0.06, -0.75)), MOUTH.clone().add(V(0.88, 0.04, -0.6))), tgt: MOUTH.clone().add(V(0, -0.06, 0.05)), fov: 40 }),
      act: (t, f) => {
        f.put('cust', CUSTOMER, { face: 'worried', arms: 'coin', turn: -0.7 });
        const from = HEAD(CUSTOMER, 1.0).add(V(-0.25, 0, -0.1));
        [ws(9, 2), ws(9, 4)].forEach((t0, i) => f.flyCoin(i, from, MOUTH, t, t0 - 0.25, t0 + 0.15));
      },
    },
    // ---- 10: "Inside, he poured gin into a funnel, | and it trickled out of the cat's paw."
    {
      id: 'inside: he pours into the funnel',
      a: L(10), b: ws(10, 7), look: ROOM, aperture: 2.5, hand: 1,
      cam: (t) => ({ pos: move(t, L(10), ws(10, 7), V(-4.9, 1.5, -1.0), V(-4.5, 1.45, -0.6)), tgt: V(-2.9, 1.25, 0.9), fov: 46 }),
      act: (t, f) => {
        f.put('hero', INSIDE, { face: 'smug', arms: 'raise', turn: 0.7, look: 0.8 });
        f.world.funnelGin.scale.y = smoothstep(ws(10, 2), ws(10, 6), t);
      },
    },
    {
      id: 'the gin trickles out of the paw',
      a: ws(10, 7), b: L(11), look: NIGHT, aperture: 4.5, hand: 0.8,
      cam: (t) => ({ pos: move(t, ws(10, 7), L(11), SPOUT.clone().add(V(0.85, -0.02, 0.8)), SPOUT.clone().add(V(0.7, -0.05, 0.65))), tgt: SPOUT.clone().add(V(0, -0.2, 0)), fov: 38 }),
      act: (t, f) => {
        f.put('cust', CUSTOMER.clone().add(V(0.05, 0, 0.1)), { face: 'laugh', arms: 'raise', turn: -0.6 });
        f.pour(smoothstep(ws(10, 8), ws(10, 10), t), 0.32);
      },
    },
    // ---- 11: "By the end of the week, half of London was lining up to whisper at a cat."
    {
      id: 'high: the queue down the alley',
      a: L(11), b: L(12), look: NIGHT, dissolve: true, hand: 0.4,
      cam: (t) => {
        const k = easeInOutSine(remap(t, L(11), L(12) + 0.3));
        return { pos: V(0.4, 6.0, 10.0).lerp(V(0.15, 3.9, 6.8), k), tgt: V(-1.0, 0.6, 2.4).lerp(V(-1.6, 1.0, 1.6), k), fov: 50 };
      },
      act: (t, f) => {
        const q: Who[] = ['cust', 'n1', 'n2', 'c1', 'c2', 'c3', 'seller', 'c4'];
        q.forEach((w, i) => f.put(w, V(-1.4 + 0.35 * Math.sin(i * 2.1), 0, 1.45 + i * 0.85), { face: i === 0 ? 'worried' : i % 3 === 0 ? 'smirk' : i % 3 === 1 ? 'neutral' : 'laugh', arms: i === 0 ? 'coin' : i % 2 ? 'cross' : 'down', turn: -0.4, tilt: 0.05 * Math.sin(t * 2 + i) }));
      },
    },
    // ---- 12: "The informers came running. | They watched the coins go in. | They watched the gin come out."
    {
      id: 'the informers come running',
      a: L(12), b: ws(12, 4), look: NIGHT, hand: 1.8, shutterMax: 0.4,
      cam: (t) => ({ pos: move(t, L(12), ws(12, 4), V(0.7, 0.4, -2.0), V(0.6, 0.45, -2.8)), tgt: V(0.3, 1.5, -8), fov: 58 }),
      act: (t, f) => {
        const k = remap(t, L(12) - 0.3, ws(12, 4) + 0.2);
        f.put('inf1', V(-0.2, 0, lerp(-10, -5.2, k)), { face: 'angry', arms: 'flail', phase: t * 4, walk: t * 3, turn: 0.1, lean: 0.12 });
        f.put('inf2', V(0.9, 0, lerp(-11, -6.4, k)), { face: 'determined', arms: 'flail', phase: t * 4 + 0.5, walk: t * 3 + 0.5, turn: -0.1, lean: 0.12 });
      },
    },
    {
      id: 'they watch the coins go in',
      a: ws(12, 4), b: ws(12, 10), look: NIGHT, aperture: 3, hand: 1,
      cam: (t) => ({ pos: move(t, ws(12, 4), ws(12, 10), V(1.9, 1.4, -1.4), V(1.75, 1.42, -1.0)), tgt: V(-1.8, 1.4, 1.3), fov: 44 }),
      act: (t, f) => {
        f.put('inf1', V(1.55, 0, 0.0), { face: 'shock', arms: 'down', turn: -0.6, look: -0.8 }, true);
        f.put('inf2', V(1.85, 0, -0.55), { face: 'worried', arms: 'cross', turn: -0.6, look: -0.8 }, true);
        f.put('c1', CUSTOMER, { face: 'neutral', arms: 'coin', turn: -0.7 });
        f.put('c2', CUSTOMER.clone().add(V(0.15, 0, 0.9)), { face: 'smirk', arms: 'cross', turn: -0.5 });
        f.flyCoin(0, HEAD(CUSTOMER, 1.0).add(V(-0.25, 0, -0.1)), MOUTH, t, ws(12, 7) - 0.25, ws(12, 7) + 0.15);
      },
    },
    {
      id: 'they watch the gin come out',
      a: ws(12, 10), b: L(13), look: NIGHT, aperture: 4, hand: 1, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, ws(12, 10), L(13), HEAD(V(1.55, 0, 0), 1.3).add(V(-1.25, 0, -0.9)), HEAD(V(1.55, 0, 0), 1.3).add(V(-1.0, 0, -0.72))), tgt: HEAD(V(1.7, 0, -0.25), 1.2), fov: 40 }),
      act: (t, f) => {
        f.put('inf1', V(1.55, 0, 0.0), { face: 'shock', arms: 'down', turn: -0.4, look: -0.6, emanata: 1 });
        f.put('inf2', V(1.85, 0, -0.55), { face: 'shock', arms: 'cross', turn: -0.4, look: -0.6 });
      },
    },
    // ---- 13: "But you see, | to take someone to court, an informer had to swear who sold him the gin."
    {
      id: 'the rule: swear who sold it',
      a: L(13), b: L(14), look: NIGHT, aperture: 3, hand: 1,
      cam: (t) => {
        const k = easeInOutSine(remap(t, L(13), L(14)));
        return { pos: V(1.3, 1.45, 4.8).lerp(V(0.7, 1.45, 4.0), k), tgt: V(-1.5, 1.4, 0.9).lerp(V(-2.1, 1.45, 0.6), k), fov: lerp(46, 40, k) };
      },
      act: (t, f) => {
        f.put('inf1', V(-0.55, 0, 1.3), { face: 'worried', arms: t < ws(13, 12) ? 'down' : 'point', armsFrom: 'down', armsK: smoothstep(ws(13, 12), ws(13, 12) + 0.3, t), turn: -0.6, look: -0.7 });
        f.put('inf2', V(-0.2, 0, 2.1), { face: 'worried', arms: 'cross', turn: -0.6 });
      },
    },
    // ---- 14: "Nobody had seen a face. | Nobody knew a name."
    {
      id: 'from inside: a face at the glass, the room dark',
      a: L(14), b: ws(14, 5), look: ROOM, aperture: 2, hand: 0.8,
      cam: (t) => ({ pos: move(t, L(14), ws(14, 5), V(-4.6, 1.5, -0.6), V(-4.1, 1.5, -0.35)), tgt: V(-2.4, 1.45, 0), fov: 42 }),
      act: (t, f) => {
        f.world.candle.intensity = 0;
        f.world.candleFlame.visible = false;
        f.put('inf1', V(-1.9, 0, 0.05), { face: 'worried', arms: 'grope', turn: 0, look: 0, lean: -0.06 });
      },
    },
    {
      id: 'the informers give up',
      a: ws(14, 5), b: L(15), look: NIGHT, aperture: 3, hand: 1,
      cam: (t) => ({ pos: move(t, ws(14, 5), L(15), V(0.9, 1.4, 3.0), V(0.7, 1.4, 2.7)), tgt: V(-1.2, 1.35, 1.0), fov: 44 }),
      act: (t, f) => {
        f.put('inf1', V(-1.1, 0, 0.7), { face: 'worried', arms: 'shrug', turn: 0.2 });
        f.put('inf2', V(-0.6, 0, 1.6), { face: 'angry', arms: 'shrug', turn: -0.3 });
      },
    },
    // ---- 15: "And you can't arrest a cat."
    {
      id: 'end: the cat grins, pull back to the moon',
      a: L(15), b: END, look: NIGHT, aperture: 3, hand: 0.5,
      cam: (t) => {
        const k1 = easeInOutCubic(remap(t, L(15), we(15) - 0.1));
        const k2 = easeOutCubic(remap(t, we(15) - 0.1, END + 0.3));
        const p = CAT.clone().add(V(1.6, 0.12, 0.35)).lerp(CAT.clone().add(V(1.2, 0.1, 0.25)), k1).lerp(V(1.4, 3.6, 7.5), k2);
        const g = CAT.clone().lerp(V(-0.6, 3.2, -4), k2);
        return { pos: p, tgt: g, fov: lerp(36, 50, k2) };
      },
      act: (t, f) => {
        f.put('inf1', V(-1.2, 0, 2.6), { face: 'worried', arms: 'shrug', turn: -0.6 });
        f.put('inf2', V(-0.8, 0, 3.2), { face: 'angry', arms: 'cross', turn: -0.5 });
      },
    },
  ];
  joinAt(S, 'hook', ws(0, 8), 1.0);
  joinAt(S, 'he hangs the cat', ws(6, 5), 1.0);
  joinAt(S, 'they watch the coins', ws(12, 10), 0.9);
  return S;
}

/** Blend two looks (or grades) k of the way from a to b: numbers, number arrays, '#rrggbb' colours and Vector3s blend,
 *  plain objects (the sky) blend field by field, everything else (envKind, the shadow box) switches at halfway. */
function blendObj(a: object, b: object, k: number): object {
  const A = a as Record<string, unknown>;
  const B = b as Record<string, unknown>;
  const o: Record<string, unknown> = { ...(k < 0.5 ? A : B) };
  for (const key of Object.keys(B)) {
    const x = A[key];
    const y = B[key];
    if (typeof x === 'number' && typeof y === 'number') o[key] = lerp(x, y, k);
    else if (Array.isArray(x) && Array.isArray(y) && key !== 'shadow') o[key] = y.map((v: number, i: number) => lerp(x[i] as number, v, k));
    else if (typeof x === 'string' && typeof y === 'string' && /^#[0-9a-f]{6}$/i.test(x) && /^#[0-9a-f]{6}$/i.test(y)) o[key] = '#' + new THREE.Color(x).lerp(new THREE.Color(y), k).getHexString();
    else if (x instanceof THREE.Vector3 && y instanceof THREE.Vector3) o[key] = x.clone().lerp(y, k).normalize();
    else if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !(x instanceof THREE.Vector3)) o[key] = blendObj(x, y, k);
  }
  return o;
}

// ---------------------------------------------------------------- the film
type Who = 'hero' | 'n1' | 'n2' | 'inf1' | 'inf2' | 'cust' | 'seller' | 'friend' | 'c1' | 'c2' | 'c3' | 'c4';

export class Film {
  core: Core;
  scene = new THREE.Scene();
  world: World;
  sky = new Sky();
  cast: Record<Who, Actor>;
  hemi = new THREE.HemisphereLight();
  key = new THREE.DirectionalLight('#ffffff', 1);
  fog = new THREE.FogExp2('#000000', 0.01);
  env: Record<EnvKind, THREE.Texture>;
  readonly shots: Shot[];
  private trim: Partial<Grade>;
  private placed = new Set<Who>();
  private redraw = true;
  private curT = 0;
  private probeCams = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];

  static create(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    return new Film(canvas, o);
  }

  private constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    this.core = new Core(canvas, o);
    this.shots = shots();
    this.trim = TRIM.night;
    this.env = skyLight(this.core.renderer);
    const s = this.scene;
    s.fog = this.fog;
    s.add(this.hemi, this.key, this.key.target, this.sky.mesh);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(4096, 4096);
    this.key.shadow.bias = -0.0003;
    this.key.shadow.normalBias = 0.025;
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 140;
    this.sky.mat.uniforms.uMoonDir.value.copy(MOON_SKY);
    this.world = buildWorld(s);
    // our cast: bean heads in skin tones, 1730s London clothes, the channel's colours (deep green, wine, mustard, cream)
    const B = { bean: 1 };
    this.cast = {
      hero: new Actor({ ...B, skin: '#f0c8a0', body: '#2f5a48', shirt: '#efe6d2', hat: 'tricorn', hatColor: '#2a2228', hatStripes: '#d6aa4a', hair: '#5a3422', waistcoat: true, height: 1.6, seed: 1 }),
      n1: new Actor({ ...B, skin: '#e9b98e', body: '#8a2e3a', shirt: '#f2e8d4', hat: 'bonnet', hatColor: '#f2ead8', hatStripes: '#8a2e3a', hair: '#8a4a2a', apron: '#e6dcc4', blush: true, height: 1.45, seed: 2 }),
      n2: new Actor({ ...B, skin: '#c98e62', body: '#5a4a6e', shirt: '#e8dcc0', hat: 'flatcap', hatColor: '#6a5a3a', hair: '#2a1e18', belly: 0.6, mustache: true, height: 1.55, seed: 3 }),
      inf1: new Actor({ ...B, skin: '#ead0b8', body: '#24222c', shirt: '#d8d0c0', hat: 'tophat', hatColor: '#18161c', hair: '#3a3030', mustache: true, height: 1.72, seed: 4 }),
      inf2: new Actor({ ...B, skin: '#d4a47c', body: '#3a2c28', shirt: '#cfc4ae', hat: 'tricorn', hatColor: '#1c1a20', hair: '#1e1614', height: 1.62, seed: 5 }),
      cust: new Actor({ ...B, skin: '#b67a50', body: '#6a5a3c', shirt: '#e2d6bc', hat: 'beanie', hatColor: '#8a3a2a', hair: '#1e1410', scarf: '#d6aa4a', scarfDots: '#8a3a2a', height: 1.5, seed: 6 }),
      seller: new Actor({ ...B, skin: '#f2cfae', body: '#2e6a6a', shirt: '#f0e6d0', hat: 'bonnet', hatColor: '#efe4d0', hair: '#c26a32', apron: '#d8ccb0', blush: true, height: 1.45, seed: 7 }),
      friend: new Actor({ ...B, skin: '#a86c44', body: '#7a5a2a', shirt: '#efe6d2', hat: 'cap', hatColor: '#3a4a5a', hair: '#1a1210', waistcoat: true, height: 1.58, seed: 8 }),
      c1: new Actor({ ...B, skin: '#e2b088', body: '#4a5a3a', shirt: '#e8dcc4', hat: 'flatcap', hatColor: '#4a3a2e', hatStripes: '#6a5a44', hair: '#6a3a1e', height: 1.52, seed: 9 }),
      c2: new Actor({ ...B, skin: '#8e5a3a', body: '#6e2e2e', shirt: '#e6dac2', hat: 'beanie', hatColor: '#2e4a5a', hair: '#14100e', height: 1.6, seed: 10 }),
      c3: new Actor({ ...B, skin: '#f4d6b8', body: '#5a3a5a', shirt: '#efe4d0', hat: 'bonnet', hatColor: '#e8dcc8', hair: '#d8a050', blush: true, height: 1.42, seed: 11 }),
      c4: new Actor({ ...B, skin: '#c6946a', body: '#3a4a6a', shirt: '#e4d8be', hat: 'tricorn', hatColor: '#3a2a24', hair: '#4a2a1a', belly: 0.4, height: 1.58, seed: 12 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.mesh, a.blob);
      a.hide();
    }
    this.core.collect(s); // last: every mesh built so far gets its normal material for the ink pass
  }

  /** Place a character with its feet at p, facing the camera, in a Pose (engine/cast.ts: face, arms, turn, walk, talk). */
  put(who: Who, p: THREE.Vector3, pose: Pose, flip = false) {
    const a = this.cast[who];
    a.place(p.x, p.y, p.z, this.core.camera, flip);
    if (this.redraw) a.draw(this.alive(who, pose)); // drawn once a frame, not per motion-blur subframe
    this.placed.add(who);
  }

  /** The props the shots move, back to rest before each shot acts. */
  private resetProps(t: number) {
    const w = this.world;
    for (const c of w.coins) c.visible = false;
    w.stream.scale.set(1, 0.001, 1);
    w.cat.rotation.x = 0;
    w.cat.position.y = 0.9;
    w.pipe.position.z = 0.05;
    w.funnelGin.scale.y = 0;
    w.candle.intensity = 3.5 * (1 + 0.12 * noise1(t * 7, 5));
    w.candleFlame.visible = true;
  }

  /** Coin i flies from a to b (an arc, spinning) between t0 and t1, then is gone. */
  flyCoin(i: number, a: THREE.Vector3, b: THREE.Vector3, t: number, t0: number, t1: number) {
    const c = this.world.coins[i];
    if (t < t0 || t > t1 + 0.05) return;
    const k = clamp(remap(t, t0, t1), 0, 1);
    c.visible = true;
    c.position.copy(a).lerp(b, easeInOutSine(k));
    c.position.y += 0.22 * Math.sin(Math.PI * k);
    c.rotation.set(t * 14, 0.3, t * 9);
  }

  /** The gin running from the spout: k 0 to 1 is how far it has run, down to `len` metres. */
  pour(k: number, len: number) {
    const s = this.world.stream;
    s.scale.set(1, Math.max(0.001, k * len), 1);
    s.position.x = SPOUT.x + 0.02 * noise1(this.curT * 9, 3);
  }

  /** Nobody is ever still: a slow sway, breathing and a blink every 3.2 s, each actor on his own phase. */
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
    };
  }

  /** The shots on screen at t and their weights (two during a dissolve). */
  private shotsAt(t: number): [Shot, number][] {
    const out: [Shot, number][] = [];
    const S = this.shots;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      const inD = s.dissolve ? D / 2 : 0;
      const outD = S[i + 1]?.dissolve ? D / 2 : 0;
      if (t < s.a - inD || t >= s.b + outD) continue;
      let w = 1;
      if (inD > 0 && t < s.a + inD) w = remap(t, s.a - inD, s.a + inD);
      if (outD > 0 && t > s.b - outD) w = Math.min(w, 1 - remap(t, s.b - outD, s.b + outD));
      if (w > 0.001) out.push([s, w]);
    }
    if (!out.length) out.push([S[S.length - 1], 1]);
    return out;
  }

  private setLook(look: Look, cam: Cam) {
    const s = this.scene;
    this.hemi.color.set(look.hemiSky);
    this.hemi.groundColor.set(look.hemiGround);
    this.hemi.intensity = look.hemi;
    s.environment = this.env[look.envKind];
    s.environmentIntensity = look.env;
    this.key.color.set(look.keyColor);
    this.key.intensity = look.key;
    const [cx, cz, half] = look.shadow;
    this.key.target.position.set(cx, 0, cz);
    this.key.position.set(cx, 0, cz).addScaledVector(look.keyDir, 60);
    const sc = this.key.shadow.camera;
    if (sc.right !== half) {
      sc.left = sc.bottom = -half;
      sc.right = sc.top = half;
      sc.updateProjectionMatrix();
    }
    this.fog.color.set(look.fog);
    this.fog.density = look.fogDensity;
    const u = this.sky.mat.uniforms;
    const k = look.sky;
    u.uTop.value.set(k.top);
    u.uHorizon.value.set(k.horizon);
    u.uBottom.value.set(k.bottom);
    u.uCloudCol.value.set(k.cloudCol);
    [u.uClouds.value, u.uStars.value, u.uMoon.value, u.uBands.value, u.uRanges.value] = [k.clouds, k.stars, k.moon, k.bands, 0];
    this.sky.mesh.position.copy(cam.pos); // the dome follows the camera: it's at infinity
    // the set's practicals: the alley's lanterns, the lit windows
    const w = this.world;
    for (const L of w.lamps) L.intensity = 9 * look.lamp;
    w.lampGlass.emissiveIntensity = 3.4 * look.lamp;
    for (const a of Object.values(this.cast)) {
      (a.colorMat.uniforms.uTint.value as THREE.Color).setRGB(...look.tint);
      (a.colorMat.uniforms.uRim.value as THREE.Color).setRGB(0, 0, 0); // a warm rim from a fire (mill's blast): off
    }
  }

  /** Point a camera along a Cam (the film's camera, or a probe for the shutter). */
  private aim(q: THREE.PerspectiveCamera, c: Cam) {
    q.fov = c.fov ?? 50;
    q.updateProjectionMatrix();
    q.position.copy(c.pos);
    q.up.set(0, 1, 0);
    q.lookAt(c.tgt);
    if (c.roll) q.rotateZ(c.roll);
    q.updateMatrixWorld();
  }

  /** How far the picture moves over the shutter, in output pixels: the most-moving of 27 probe points 2.5, 5 and 15 m
   *  out along the frame's rays (mill round 64). Drives the adaptive shutter and the number of subframes. */
  private shutterPx(shot: Shot, t0: number, t1: number) {
    const { W: w, H } = this.core;
    const [a, b] = this.probeCams;
    for (const [q, tt] of [[a, t0], [b, t1]] as [THREE.PerspectiveCamera, number][]) {
      q.aspect = w / H;
      this.aim(q, handheld(shot.cam(tt), tt, shot.hand ?? 1));
    }
    let px = 0;
    for (const nx of [-0.8, 0, 0.8])
      for (const ny of [-0.8, 0, 0.8])
        for (const d of [2.5, 5, 15]) {
          const v = V(nx, ny, 0.5).unproject(a).sub(a.position).normalize().multiplyScalar(d).add(a.position);
          const p0 = v.clone().project(a);
          const p1 = v.clone().project(b);
          if (Math.abs(p1.z) <= 1) px = Math.max(px, Math.hypot(((p1.x - p0.x) * w) / 2, ((p1.y - p0.y) * H) / 2));
        }
    return px;
  }

  private renderShot(shot: Shot, t: number, weight: number) {
    // a thumbnail can set its own fixed camera (Film.tsx's `thumbCam` prop); unset for the film
    const tc = (globalThis as { __thumbCam?: { pos: number[]; tgt: number[]; fov: number } | null }).__thumbCam;
    // a joined shot: the part on screen for the action, lens and handheld; inside the move, the two looks blended
    const bl = this.blendAt(shot, t);
    const p: Shot = { ...(shot.part ? shot.part(t) : shot), look: bl.look, aperture: bl.aperture };
    const cam = tc ? { pos: V(tc.pos[0], tc.pos[1], tc.pos[2]), tgt: V(tc.tgt[0], tc.tgt[1], tc.tgt[2]), fov: tc.fov } : handheld(shot.cam(t), t, p.hand ?? 1);
    this.aim(this.core.camera, cam); // before act: put() turns the cast to face this camera
    this.placed.clear();
    this.curT = t;
    this.resetProps(t);
    p.act?.(t, this);
    for (const k of Object.keys(this.cast) as Who[]) if (!this.placed.has(k)) this.cast[k].hide();
    this.sky.mat.uniforms.uTime.value = t; // the clouds drift
    this.setLook(p.look, cam);
    this.scene.updateMatrixWorld();
    this.core.view(this.scene, weight, {
      clear: new THREE.Color(p.look.clear),
      ink: p.look.ink,
      inkFar: 60,
      bloom: p.look.bloom,
      bloomThreshold: p.look.bloomThreshold,
      focus: p.focus ? p.focus(t) : cam.pos.distanceTo(cam.tgt),
      aperture: p.aperture ?? 0,
    });
  }

  /** The look at t: a plain shot's own; inside a join's move, the two parts' looks blended (numbers, colours,
   *  directions and the sky), so the light never switches in one frame (the detector counts that as a cut). */
  private blendAt(s0: Shot, t: number): { look: Look; aperture: number } {
    const m = s0.mix ? s0.mix(t) : null;
    if (!m) {
      const x = s0.part ? s0.part(t) : s0;
      return { look: x.look, aperture: x.aperture ?? 0 };
    }
    const a = this.blendAt(m.A, t);
    const b = this.blendAt(m.B, t);
    return { look: blendObj(a.look, b.look, m.k) as Look, aperture: lerp(a.aperture, b.aperture, m.k) };
  }

  /** Draw the frame at t seconds. quality 0: one subframe (stills, previews); 1: each shot's motion blur. */
  frame(t: number, fps: number, quality: number) {
    const shots = this.shotsAt(t);
    // a dissolve's two shots go into two accumulators, are graded on their own and mixed on screen (mill round 79)
    const two = shots.length === 2;
    this.core.begin();
    shots.forEach(([shot, w], li) => {
      this.core.setLayer(two ? li : 0);
      let n = quality > 0 ? shot.blur ?? 2 : 1;
      // the adaptive shutter (mill rounds 91 and 109): 0.15 of a frame on slow moves rising to 0.3 on fast ones (25 to
      // 70 px a frame), so drifts stay crisp and whips streak; enough subframes to sit at most 5 px apart (up to 24)
      const fast = shot.shutter === undefined && quality > 0 ? smoothstep(25, 70, this.shutterPx(shot, t - 0.5 / fps, t + 0.5 / fps)) : 0;
      const shutter = Math.min(shot.shutterMax ?? 1, shot.shutter ?? lerp(0.15, 0.3, fast)) / fps;
      if (n > 1) n = Math.max(n, Math.min(12, Math.ceil(this.shutterPx(shot, t - shutter / 2, t + shutter / 2) / 5)));
      for (let s = 0; s < n; s++) {
        this.redraw = s === 0;
        this.renderShot(shot, n > 1 ? t + ((s + 0.5) / n - 0.5) * shutter : t, (two ? 1 : w) / n);
      }
    });
    this.core.setLayer(0);
    const gradeOf = (s0: Shot): Grade => {
      const m = s0.mix ? s0.mix(t) : null;
      if (m) return blendObj(gradeOf(m.A), gradeOf(m.B), m.k) as Grade; // inside a join's move the grade travels too
      const s = s0.part ? s0.part(t) : s0;
      const g: Grade = { ...DEFAULT_GRADE, ...s.look.grade, ...(s.grade ? s.grade(t) : {}) };
      for (const k of ['exposure', 'gamma', 'lift', 'contrast', 'sat'] as const) g[k] = (g[k] ?? 1) * (this.trim[k] ?? 1);
      return g;
    };
    if (two) {
      const [[s0, w0], [s1, w1]] = shots;
      this.core.finish(gradeOf(s0), gradeOf(s1), w1 / Math.max(1e-6, w0 + w1));
    } else this.core.finish(gradeOf(shots[0][0]));
  }

  dispose() {
    this.core.dispose();
  }
}
