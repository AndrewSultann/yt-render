// The starter film: one place, one actor, four shots (the first two joined into one camera move), 8.5 s, in a day
// look and a night look (StarterDay and StarterNight run this same file). A TEMPLATE to start a new film from: the machinery is the worked example's
// (films/mill/film.ts) cut to the minimum; the place, the actor and the shots are placeholders.
// Change for your story (marked YOURS): W (your words), the cast in the constructor, the shot list, and the light
// in looks.ts and the sets in world.ts.
// Keep: the Shot fields, the camera helpers, join(), frame()'s motion blur and dissolves, the ink pass and the grade.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Actor, CastSpec, Pose } from '../../engine/cast';
import { ActorLike, RoundedActor, CaricatureActor, EngraveActor, ShadowActor, ToyActor } from '../../engine/styles';
export type Style = 'bean' | 'engrave' | 'toy' | 'shadow' | 'carica' | 'clay' | 'rounded';
import { Sky } from '../../engine/sky';
import { easeInOutCubic, easeInOutSine, easeOutCubic, lerp, noise1, remap, smoothstep } from '../../engine/util';
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
import { Word } from '../../types';
import { BOARD, buildWorld, MOON_SKY, SPOUT, World } from './world';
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

// the places people stand (see world.ts for the set)
const DOOR_R = V(1.75, 0, 0.55); // the neighbours' doorway across the alley
const N2 = V(1.55, 0, 1.25);
const SELLER = V(-1.35, 0, -5.0);
const HERO_HAM = V(-1.72, 0, 0.62); // beyond the cat (between it and the window), facing it: we see his face over the sign
const HERO_OUT = V(-0.45, 0, 2.8);
const HEAD = (p: THREE.Vector3, h = 1.42) => p.clone().add(V(0, h, 0));
const yawTo = (a: THREE.Vector3, b: THREE.Vector3) => Math.atan2(b.x - a.x, b.z - a.z);
/** The test cut ends after line 6 ("…under its paw."), held a beat. */
export const TEST_LINES = 7;
const END_TEST = we(TEST_LINES - 1) + 0.9;
export const DURATION = END_TEST;

/** The hammer's clock: every strike lands on a hit word (the swing is down at phase 0.5 of a 1.35 Hz cycle). */
function hammerT(t: number, hits: number[]) {
  let frac: number;
  if (t < hits[0]) frac = 0.5 - Math.min(0.45, (hits[0] - t) / 0.75);
  else {
    let i = 0;
    while (i + 1 < hits.length && t >= hits[i + 1]) i++;
    const gap = i + 1 < hits.length ? hits[i + 1] - hits[i] : 0.75;
    frac = 0.5 + Math.min(i + 1 < hits.length ? 1 : 0.35, (t - hits[i]) / gap);
  }
  return frac / 1.35;
}

function shots(): Shot[] {
  const hits = [ws(0, 1), ws(0, 4), ws(0, 7)];
  const S: Shot[] = [
    // ---- 0: "He nailed a wooden cat to his window, | and told all of London to talk to it."
    {
      id: 'hook: three strikes nail the cat up (frame 0 is the thumbnail)',
      a: 0, b: ws(0, 8), look: NIGHT, aperture: 3.2, hand: 1.1, shutterMax: 0.3,
      cam: (t) => shake({ pos: move(t, 0, ws(0, 8), V(-0.45, 1.05, 3.4), V(-0.7, 1.1, 3.0), easeOutCubic), tgt: V(-1.95, 1.4, 1.05), fov: 44 }, t, hits.find((h) => t >= h && t < h + 0.6) ?? 99, 0.03, 8),
      act: (t, f) => {
        f.put('hero', HERO_HAM, { face: 'determined', move: 'hammer', moveT: hammerT(t, hits), prop: 'hammer', heading: yawTo(HERO_HAM, V(-2.25, 0, 1.25)) + 0.35 });
        const last = hits.filter((h) => t >= h).pop();
        f.world.cat.rotation.x = last !== undefined ? 0.05 * Math.exp(-(t - last) * 9) * Math.sin((t - last) * 40) : 0;
      },
    },
    {
      id: 'crane back: he presents the cat to the alley',
      a: ws(0, 8), b: L(1), look: NIGHT, hand: 0.5, aperture: 1.2,
      cam: (t) => {
        const k = easeInOutSine(remap(t, ws(0, 8), L(1) + 0.3));
        return { pos: V(0.9, 1.6, 5.6).lerp(V(1.3, 3.0, 8.8), k), tgt: V(-1.2, 1.4, 1.4).lerp(V(-0.9, 1.6, 0.9), k), fov: lerp(46, 50, k) };
      },
      act: (t, f) => {
        const k = easeInOutSine(remap(t, ws(0, 8), ws(0, 11)));
        const walking = k > 0 && k < 1;
        f.put('hero', HERO_HAM.clone().lerp(HERO_OUT, k), { face: 'smug', move: walking ? 'walk' : 'gesture', moveFrom: 'walk', moveK: smoothstep(ws(0, 11), ws(0, 11) + 0.4, t), prop: 'hammer', heading: walking ? yawTo(HERO_HAM, HERO_OUT) : 0.5 });
        f.put('n1', DOOR_R, { face: 'neutral', move: 'smirk', heading: -1.2 });
        f.put('n2', N2, { face: 'neutral', move: 'idle', heading: -1.5 });
      },
    },
    // ---- 1: "The neighbours laughed at him. | Who buys anything from a cat?"
    {
      id: 'over his shoulder: the neighbours laugh',
      a: L(1), b: ws(1, 5), look: NIGHT, aperture: 3, hand: 1.2,
      cam: (t) => ({ pos: drift(V(-0.75, 1.55, 3.95), t), tgt: move(t, L(1), ws(1, 5), V(1.5, 1.25, 1.0), V(1.55, 1.3, 1.05)), fov: 40 }),
      act: (t, f) => {
        f.put('hero', HERO_OUT, { face: 'smug', move: 'idle', prop: 'hammer', heading: yawTo(HERO_OUT, DOOR_R) });
        f.put('n2', N2, { face: 'laugh', move: 'laugh', moveFrom: 'idle', moveK: smoothstep(L(1), L(1) + 0.3, t), heading: yawTo(N2, HERO_OUT) });
        f.put('n1', DOOR_R, { face: 'laugh', move: 'laugh', moveFrom: 'smirk', moveK: smoothstep(L(1) + 0.4, L(1) + 0.8, t), heading: yawTo(DOOR_R, HERO_OUT) });
      },
    },
    {
      id: 'close: "Who buys anything from a cat?"',
      a: ws(1, 5), b: L(2), look: NIGHT, aperture: 4, shutterMax: 0.25, hand: 0.9,
      cam: (t) => ({ pos: move(t, ws(1, 5), L(2), HEAD(N2).add(V(-1.3, 0.02, 0.95)), HEAD(N2).add(V(-1.1, 0.0, 0.8))), tgt: HEAD(N2, 1.3), fov: 40 }),
      act: (t, f) => {
        f.put('n2', N2, { face: 'smug', move: 'point', moveFrom: 'laugh', moveK: smoothstep(ws(1, 5) - 0.1, ws(1, 5) + 0.3, t), talk: mouth(t, ws(1, 5), we(1)), heading: yawTo(N2, HERO_OUT) - 0.25 });
        f.put('n1', DOOR_R, { face: 'smirk', move: 'smirk', moveFrom: 'laugh', moveK: smoothstep(ws(1, 5), ws(1, 5) + 0.5, t), heading: yawTo(DOOR_R, HERO_OUT) });
      },
    },
    // ---- 2: "You see, in 1736, | London banned selling gin without a £50 licence."
    {
      id: 'the turn: rise over the roofs of London',
      a: L(2), b: ws(2, 4), look: NIGHT, dissolve: true, hand: 0.4,
      cam: (t) => {
        const k = easeInOutSine(remap(t, L(2) - 0.15, ws(2, 4) + 0.3));
        return { pos: V(0.2, 1.3, 4.5).lerp(V(0.1, 6.2, 3.2), k), tgt: V(0.1, 2.2, -10).lerp(V(0.6, 9.0, -60), k), fov: 52 };
      },
      act: (t, f) => {
        f.put('c1', V(-0.6, 0, -6.0), { face: 'neutral', move: 'walk', heading: Math.PI });
        f.put('c3', V(1.2, 0, -8.5), { face: 'neutral', move: 'idle', heading: -1.2 });
      },
    },
    {
      id: 'insert: the proclamation, straight on',
      a: ws(2, 4), b: L(3), look: NIGHT, aperture: 1.5, hand: 0.6,
      cam: (t) => ({ pos: move(t, ws(2, 4), L(3) + 0.2, V(BOARD.x - 1.85, 1.78, BOARD.z), V(BOARD.x - 1.3, 1.76, BOARD.z), easeInOutCubic), tgt: V(BOARD.x, 1.62, BOARD.z), fov: 40 }),
    },
    // ---- 3: "Get caught, | and an informer could turn you in for a reward."
    {
      id: 'a gin seller hands over a cup; a top hat in the dark behind',
      a: L(3), b: ws(3, 2), look: NIGHT, aperture: 2.6, hand: 1.1,
      cam: (t) => ({ pos: move(t, L(3), ws(3, 2), V(0.75, 1.5, -2.0), V(0.6, 1.47, -2.4)), tgt: V(-0.85, 1.15, -5.4), fov: 48 }),
      act: (t, f) => {
        const buyer = V(-0.5, 0, -5.75);
        f.put('seller', SELLER, { face: 'smug', move: 'offer', prop: 'cup', heading: yawTo(SELLER, buyer) });
        f.put('cust', buyer, { face: 'smirk', move: 'grab', heading: yawTo(buyer, SELLER) });
        f.put('inf1', V(0.4, 0, -7.2), { face: 'smirk', move: 'peek', heading: yawTo(V(0.4, 0, -7.2), SELLER) });
      },
    },
    {
      id: 'the informer points, and a coin lands in his palm',
      a: ws(3, 2), b: L(4), look: NIGHT, aperture: 3, hand: 1,
      cam: (t) => ({ pos: move(t, ws(3, 2), L(4), V(1.55, 1.55, -4.0), V(1.4, 1.52, -4.35)), tgt: V(0.25, 1.35, -6.4), fov: 40 }),
      act: (t, f) => {
        const paid = t >= ws(3, 11) - 0.15;
        const inf = V(0.25, 0, -6.4);
        f.put('inf1', inf, { face: paid ? 'smug' : 'determined', move: paid ? 'offer' : 'point', moveFrom: 'point', moveK: smoothstep(ws(3, 10), ws(3, 11), t), prop: paid ? 'coin' : 'none', heading: yawTo(inf, SELLER) + (paid ? 1.0 : 0) });
        f.put('c4', V(0.85, 0, -7.0), { face: 'neutral', move: 'offer', moveFrom: 'idle', moveK: smoothstep(ws(3, 8), ws(3, 10), t), prop: paid ? 'none' : 'coin', heading: yawTo(V(0.85, 0, -7.0), inf) });
        f.put('seller', SELLER, { face: 'worried', move: 'scared', heading: yawTo(SELLER, inf) });
      },
    },
    // ---- 4: "Informers prowled every alley. | Gin sellers were dragged off to prison by the dozen."
    {
      id: 'low: informers prowl with a lantern',
      a: L(4), b: ws(4, 4), look: NIGHT, hand: 1.4, aperture: 1.5,
      cam: (t) => ({ pos: move(t, L(4), ws(4, 4), V(0.35, 0.38, -3.3), V(0.3, 0.42, -3.85)), tgt: V(0.2, 1.5, -9), fov: 56 }),
      act: (t, f) => {
        const k = remap(t, L(4) - 0.5, ws(4, 4) + 0.5);
        f.put('inf1', V(-0.45, 0, lerp(-11.5, -7.8, k)), { face: 'determined', move: 'lantern', prop: 'lantern', heading: 0 });
        f.put('inf2', V(0.75, 0, lerp(-12.4, -8.8, k)), { face: 'angry', move: 'walkQuiet', heading: 0.05 });
      },
    },
    {
      id: 'a seller is marched to the lock-up',
      a: ws(4, 4), b: L(5), look: NIGHT, hand: 1, aperture: 1.5,
      cam: (t) => {
        const k = easeInOutSine(remap(t, ws(4, 4), L(5)));
        return { pos: V(-1.95, 1.75, -3.6).lerp(V(-1.9, 1.85, -5.9), k), tgt: V(0.9, 1.05, -6.4).lerp(V(1.6, 1.15, -9.2), k), fov: 50 };
      },
      act: (t, f) => {
        const k = remap(t, ws(4, 4) - 0.3, L(5) + 0.4);
        const from = V(0.0, 0, -5.0), to = V(1.35, 0, -8.9);
        const sp = from.clone().lerp(to, k);
        const hd = yawTo(from, to);
        f.put('seller', sp, { face: 'shock', move: 'dragged', heading: hd + 0.4 });
        f.put('inf2', sp.clone().add(to.clone().sub(from).normalize().multiplyScalar(0.8)), { face: 'angry', move: 'march', heading: hd + Math.PI - 0.5 });
      },
    },
    // ---- 5: "So he had a friend rent the house, | so his name was on nothing."
    {
      id: 'the landlord gives a friend the key; he hides behind the corner',
      a: L(5), b: ws(5, 8), look: NIGHT, aperture: 2.4, hand: 0.9,
      cam: (t) => ({ pos: move(t, L(5), ws(5, 8), V(1.25, 1.5, -0.7), V(1.0, 1.48, -0.95)), tgt: V(-1.4, 1.2, -1.55), fov: 44 }),
      act: (t, f) => {
        const handed = t >= ws(5, 5);
        const land = V(-1.75, 0, -2.25), fr = V(-1.3, 0, -1.05);
        f.put('c4', land, { face: 'neutral', move: 'offer', prop: handed ? 'none' : 'key', heading: yawTo(land, fr) });
        f.put('friend', fr, { face: 'smug', move: handed ? 'offer' : 'grab', prop: handed ? 'key' : 'none', heading: yawTo(fr, land) + (handed ? 0.8 : 0) });
        f.put('hero', V(-1.55, 0, 0.75), { face: 'smirk', move: 'peek', heading: yawTo(V(-1.55, 0, 0.75), fr) });
      },
    },
    {
      id: 'close: finger to his lips',
      a: ws(5, 8), b: L(6), look: NIGHT, aperture: 4, shutterMax: 0.25, hand: 0.8,
      cam: (t) => ({ pos: move(t, ws(5, 8), L(6), HEAD(V(-0.55, 0, 0.15)).add(V(1.1, 0.05, 1.35)), HEAD(V(-0.55, 0, 0.15)).add(V(0.92, 0.03, 1.15))), tgt: HEAD(V(-0.55, 0, 0.15), 1.3), fov: 40 }),
      act: (t, f) => f.put('hero', V(-0.55, 0, 0.15), { face: 'smug', move: 'hush', moveFrom: 'peek', moveK: smoothstep(ws(5, 8), ws(5, 8) + 0.35, t), heading: 0.65 }),
    },
    // ---- 6: "He hung up the cat, | and slid a thin lead pipe under its paw."
    {
      id: 'he hangs the cat; it drops into place',
      a: L(6), b: ws(6, 5), look: NIGHT, aperture: 2.5, hand: 0.9,
      cam: (t) => ({ pos: move(t, L(6), ws(6, 5), V(-0.3, 1.3, 3.6), V(-0.5, 1.35, 3.25)), tgt: V(-1.95, 1.45, 1.0), fov: 44 }),
      act: (t, f) => {
        f.put('hero', HERO_HAM, { face: 'determined', move: 'hang', heading: yawTo(HERO_HAM, V(-2.25, 0, 1.25)) + 0.35 });
        f.world.cat.position.y = 0.9 + 0.22 * (1 - easeOutCubic(remap(t, L(6), ws(6, 4) + 0.1)));
      },
    },
    {
      id: 'macro: the lead pipe slides in under the paw',
      a: ws(6, 5), b: END_TEST, look: NIGHT, aperture: 5, hand: 0.6,
      cam: (t) => ({ pos: move(t, ws(6, 5), END_TEST, SPOUT.clone().add(V(0.8, 0.16, -0.62)), SPOUT.clone().add(V(0.62, 0.1, -0.48))), tgt: SPOUT.clone().add(V(-0.1, 0.03, 0.03)), fov: 34 }),
      act: (t, f) => {
        f.world.pipe.position.z = 0.05 - 0.35 * (1 - easeOutCubic(remap(t, ws(6, 6), we(6, 10))));
      },
    },
  ];
  joinAt(S, 'hook', ws(0, 8), 1.0);
  joinAt(S, 'he hangs the cat', ws(6, 5), 1.0);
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
  cast: Record<Who, ActorLike>;
  style: Style;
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

  static create(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, style: Style = 'bean') {
    return new Film(canvas, o, style);
  }

  private constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, style: Style) {
    this.style = style;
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
    const mk = (sp: CastSpec): ActorLike => (style === 'engrave' ? new EngraveActor(sp) : style === 'toy' ? new ToyActor(sp) : style === 'shadow' ? new ShadowActor(sp) : style === 'carica' ? new CaricatureActor(sp) : style === 'clay' ? new CaricatureActor(sp, true) : style === 'rounded' ? new RoundedActor(sp) : new Actor(sp));
    const cast0: Record<Who, CastSpec> = {
      hero: { ...B, skin: '#f0c8a0', body: '#2f5a48', shirt: '#efe6d2', hat: 'tricorn', hatColor: '#2a2228', hatStripes: '#d6aa4a', hair: '#5a3422', waistcoat: true, height: 1.6, seed: 1 },
      n1: { ...B, skin: '#e9b98e', body: '#8a2e3a', shirt: '#f2e8d4', hat: 'bonnet', hatColor: '#f2ead8', hatStripes: '#8a2e3a', hair: '#8a4a2a', apron: '#e6dcc4', blush: true, height: 1.45, seed: 2 },
      n2: { ...B, skin: '#c98e62', body: '#5a4a6e', shirt: '#e8dcc0', hat: 'flatcap', hatColor: '#6a5a3a', hair: '#2a1e18', belly: 0.6, mustache: true, height: 1.55, seed: 3 },
      inf1: { ...B, skin: '#ead0b8', body: '#24222c', shirt: '#d8d0c0', hat: 'tophat', hatColor: '#18161c', hair: '#3a3030', mustache: true, height: 1.72, seed: 4 },
      inf2: { ...B, skin: '#d4a47c', body: '#3a2c28', shirt: '#cfc4ae', hat: 'tricorn', hatColor: '#1c1a20', hair: '#1e1614', height: 1.62, seed: 5 },
      cust: { ...B, skin: '#b67a50', body: '#6a5a3c', shirt: '#e2d6bc', hat: 'beanie', hatColor: '#8a3a2a', hair: '#1e1410', scarf: '#d6aa4a', scarfDots: '#8a3a2a', height: 1.5, seed: 6 },
      seller: { ...B, skin: '#f2cfae', body: '#2e6a6a', shirt: '#f0e6d0', hat: 'bonnet', hatColor: '#efe4d0', hair: '#c26a32', apron: '#d8ccb0', blush: true, height: 1.45, seed: 7 },
      friend: { ...B, skin: '#a86c44', body: '#7a5a2a', shirt: '#efe6d2', hat: 'cap', hatColor: '#3a4a5a', hair: '#1a1210', waistcoat: true, height: 1.58, seed: 8 },
      c1: { ...B, skin: '#e2b088', body: '#4a5a3a', shirt: '#e8dcc4', hat: 'flatcap', hatColor: '#4a3a2e', hatStripes: '#6a5a44', hair: '#6a3a1e', height: 1.52, seed: 9 },
      c2: { ...B, skin: '#8e5a3a', body: '#6e2e2e', shirt: '#e6dac2', hat: 'beanie', hatColor: '#2e4a5a', hair: '#14100e', height: 1.6, seed: 10 },
      c3: { ...B, skin: '#f4d6b8', body: '#5a3a5a', shirt: '#efe4d0', hat: 'bonnet', hatColor: '#e8dcc8', hair: '#d8a050', blush: true, height: 1.42, seed: 11 },
      c4: { ...B, skin: '#c6946a', body: '#3a4a6a', shirt: '#e4d8be', hat: 'tricorn', hatColor: '#3a2a24', hair: '#4a2a1a', belly: 0.4, height: 1.58, seed: 12 },
    };
    this.cast = Object.fromEntries(Object.entries(cast0).map(([k, v]) => [k, mk(v)])) as Record<Who, ActorLike>;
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
    (a as { time?: number }).time = this.curT;
    if (this.redraw) a.draw(this.alive(who, pose)); // drawn once a frame, not per motion-blur subframe
    this.placed.add(who);
  }

  /** Each test style's light: engravings in warm, paler, low-saturation daylight-on-paper tones; shadow puppets
   *  backlit amber, as on a lit screen; the toys and the beans keep the night as built. */
  private restyle(L: Look): Look {
    if (this.style === 'engrave')
      return { ...L, tint: [1, 1, 1], fog: '#6a5a48', clear: '#6a5a48', ink: 1, grade: { ...L.grade, sat: 0.55, warm: 0.06, lift: 0.14, liftTint: [1.1, 1.0, 0.85] }, sky: { ...L.sky, top: '#3a3448', horizon: '#8a7a68', bottom: '#6a5a48' } };
    if (this.style === 'shadow')
      return { ...L, hemiSky: '#ffb070', hemiGround: '#6a2a10', hemi: 1.4, keyColor: '#ffc080', fog: '#e8902a', fogDensity: 0.05, clear: '#e8902a', tint: [1, 1, 1], grade: { ...L.grade, sat: 1.1, warm: 0.08, liftTint: [1.2, 0.9, 0.7] }, sky: { ...L.sky, top: '#c0501a', horizon: '#ffb050', bottom: '#e8902a', stars: 0, bands: 0 } };
    return L;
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
    const p: Shot = { ...(shot.part ? shot.part(t) : shot), look: this.restyle(bl.look), aperture: bl.aperture };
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
      const g: Grade = { ...DEFAULT_GRADE, ...this.restyle(s.look).grade, ...(s.grade ? s.grade(t) : {}) };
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
