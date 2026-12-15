// The world of the mill story, built once: our mill (the interior physically inside the building, so the
// camera can fly in and out through windows and doors), the river, the rival mill on the far bank, snow,
// pines, hills. Painted materials, an environment map for gloss, warm practical lights against a blue night.
// Round 82: inked like the reference's two biggest videos (every edge and stone drawn, the set in focus), not like
// its glossy, ink-free one that did less well; all four are as sharp (Laplacian 0.040 to 0.048).
import * as THREE from 'three';
import { paint, boxUVs, planeUVs } from '../../engine/paint';
import { canvasTexture } from '../../engine/paint';
import { rng, clamp01, smoothstep } from '../../engine/util';

/** Round 86: what a lit window shows. the reference's lit windows read as warm rooms with something in them (ref 2 0:45:
 *  torches, two guards leaning out); ours were flat emissive panes that the tone map turned white. Four interiors
 *  side by side (lantern glow and a beam in each; sacks, shelves, a worker, a second lantern), multiplied by the
 *  glass colour, so the light still comes and goes with the story. */
let interiorCache: THREE.CanvasTexture | null = null;
function interiorTex() {
  if (interiorCache) return interiorCache;
  interiorCache = canvasTexture(1024, 256, (c) => {
    const r = rng(86);
    for (let k = 0; k < 4; k++) {
      const x0 = k * 256;
      c.save();
      c.beginPath();
      c.rect(x0, 0, 256, 256);
      c.clip();
      const g = c.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#f2e2c8');
      g.addColorStop(1, '#a08c78');
      c.fillStyle = g;
      c.fillRect(x0, 0, 256, 256);
      // the lantern's glow, then the beam and a post in front of the far wall
      const lx = x0 + [80, 150, 190, 110][k];
      const ly = [70, 60, 80, 66][k];
      const rg = c.createRadialGradient(lx, ly, 4, lx, ly, 150);
      rg.addColorStop(0, 'rgba(255,246,220,1)');
      rg.addColorStop(0.25, 'rgba(255,214,150,0.75)');
      rg.addColorStop(1, 'rgba(255,190,110,0)');
      c.fillStyle = rg;
      c.fillRect(x0, 0, 256, 256);
      c.fillStyle = '#4e4038';
      c.fillRect(x0, 22 + k * 4, 256, 16);
      c.fillRect(x0 + [200, 40, 60, 210][k], 0, 12, 256);
      c.fillStyle = '#2e2420';
      c.fillRect(lx - 7, ly - 26, 14, 18); // lantern cap and chain
      c.fillRect(lx - 1, 0, 2, ly - 24);
      c.fillStyle = '#fff6e0';
      c.fillRect(lx - 6, ly - 8, 12, 16);
      if (k === 0) {
        // sacks along the floor
        for (let i = 0; i < 4; i++) {
          c.fillStyle = i % 2 ? '#d8ccb8' : '#c8bca6';
          c.beginPath();
          c.ellipse(x0 + 40 + i * 52 + r() * 10, 222, 30, 40, (r() - 0.5) * 0.3, 0, Math.PI * 2);
          c.fill();
        }
      } else if (k === 1) {
        // shelves with jars
        for (const y of [120, 175]) {
          c.fillStyle = '#4e4038';
          c.fillRect(x0 + 10, y, 236, 7);
          for (let i = 0; i < 6; i++) {
            c.fillStyle = ['#a8988a', '#d0c4b0', '#8a7a6c'][i % 3];
            const w = 16 + r() * 10;
            c.fillRect(x0 + 20 + i * 38, y - 24 - r() * 8, w, 24 + r() * 8);
          }
        }
      } else if (k === 2) {
        // a worker at work, in silhouette: a round head and a body, like our cast
        c.fillStyle = '#3e322c';
        c.beginPath();
        c.arc(x0 + 96, 132, 30, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.moveTo(x0 + 62, 256);
        c.lineTo(x0 + 72, 172);
        c.lineTo(x0 + 120, 172);
        c.lineTo(x0 + 132, 256);
        c.fill();
        c.fillRect(x0 + 118, 176, 46, 9); // an arm out to a sack
        c.fillStyle = '#d8ccb8';
        c.beginPath();
        c.ellipse(x0 + 186, 214, 32, 44, 0.1, 0, Math.PI * 2);
        c.fill();
      } else {
        // a second lantern deeper in, and the millstone's edge
        const rg2 = c.createRadialGradient(x0 + 200, 140, 3, x0 + 200, 140, 70);
        rg2.addColorStop(0, 'rgba(255,240,200,0.9)');
        rg2.addColorStop(1, 'rgba(255,200,120,0)');
        c.fillStyle = rg2;
        c.fillRect(x0, 0, 256, 256);
        c.fillStyle = '#8a8078';
        c.beginPath();
        c.ellipse(x0 + 110, 250, 110, 36, 0, Math.PI, Math.PI * 2);
        c.fill();
      }
      // the reveal's shadow round the edge of the opening
      const v = c.createRadialGradient(x0 + 128, 128, 70, x0 + 128, 128, 190);
      v.addColorStop(0, 'rgba(40,32,28,0)');
      v.addColorStop(1, 'rgba(40,32,28,0.55)');
      c.fillStyle = v;
      c.fillRect(x0, 0, 256, 256);
      c.restore();
    }
  });
  return interiorCache;
}
/** Give a pane one of the four interiors. */
function interiorUV(geo: THREE.PlaneGeometry, k: number) {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (((k % 4) + 4) % 4 + uv.getX(i)) / 4);
  uv.needsUpdate = true;
  return geo;
}

const R = rng(2026);
export const MOON_DIR = new THREE.Vector3(-0.5, 0.55, -0.65).normalize(); // towards the moon (the light)
/** Where the moon's disc hangs in the sky: right of the mill seen from the yard, low and big like the reference's. */
export const MOON_SKY = new THREE.Vector3(0.3, 0.42, -0.86).normalize();
/** The village: [x, z, turn, width, depth, wall height]. Pines keep clear of these. */
export const COTTAGES: [number, number, number, number, number, number][] = [
  [-11.5, -16.8, 0.4, 4.2, 3.4, 2.5], [4.6, -17.4, -0.35, 4.0, 3.2, 2.6], [-10.5, -23.2, 0.2, 3.8, 3.2, 2.4], [3.2, -23.8, -0.2, 3.6, 3.0, 2.3], [-15.0, -20.0, 0.6, 3.4, 3.0, 2.2],
  [10.2, -0.8, -0.5, 4.0, 3.2, 2.6], [-10.0, 1.0, 0.4, 3.8, 3.2, 2.4], [12.0, 8.5, -0.5, 3.6, 3.0, 2.3], [-11.0, 8.5, 0.6, 3.8, 3.4, 2.4],
  // the village's edge across the yard, facing the mill door: the view out of the door was an empty snowfield
  [-4.8, 32.0, Math.PI - 0.25, 4.0, 3.2, 2.5], [3.4, 35.0, Math.PI + 0.12, 3.8, 3.2, 2.4], [10.8, 31.0, Math.PI + 0.45, 3.6, 3.0, 2.3],
];

// our mill
export const MILL = { w: 10, d: 8, t: 0.4, h: 6.4, low: 4.2, rise: 3.2 };
export const RIVER = { north: -13.6, south: -5.0, y: -0.55 };
export const RIVAL = new THREE.Vector3(-3.5, 0, -18.3);

function mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}

function box(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  boxUVs(g, w, h, d, R);
  return mesh(g, m, parent, x, y, z);
}

/** A wall slab with rectangular openings, extruded along +z by its thickness; local x 0..w, y 0..h. */
function wall(w: number, h: number, t: number, holes: [number, number, number, number][], m: THREE.Material) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(w, 0);
  s.lineTo(w, h);
  s.lineTo(0, h);
  s.closePath();
  for (const [x0, y0, x1, y1] of holes) {
    const p = new THREE.Path();
    p.moveTo(x0, y0);
    p.lineTo(x0, y1);
    p.lineTo(x1, y1);
    p.lineTo(x1, y0);
    p.closePath();
    s.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false });
  // the caps' UVs are already in metres (x, y); the sides' too, near enough
  const o = new THREE.Mesh(g, m);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

/** A gable roof prism, ridge along x. */
function roof(w: number, d: number, rise: number, m: THREE.Material) {
  const s = new THREE.Shape();
  const hw = d / 2 + 0.45;
  s.moveTo(-hw, -0.12);
  s.lineTo(hw, -0.12);
  s.lineTo(0, rise);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w + 0.8, bevelEnabled: false });
  g.translate(0, 0, -(w + 0.8) / 2);
  g.rotateY(Math.PI / 2);
  // metres UVs on the slopes: project on the slope plane (x along the ridge, the slope's length)
  const p = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), Math.abs(p.getZ(i)) * 1.15 + p.getY(i) * 0.5);
  const o = new THREE.Mesh(g, m);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

// ---------------------------------------------------------------- lanterns

export interface Hook {
  pos: THREE.Vector3; // where the chain hangs from
  chain: number;
}

/** Many lanterns as instances: metal cage, glass (HDR glow when lit), chain. Lit, visible and swing per lantern. */
/** round 93: the lantern glass's painted flame, cached */
let lanternTex: THREE.CanvasTexture | null = null;
function lanternGlassTex() {
  if (lanternTex) return lanternTex;
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  // amber glass, deeper at the top and bottom, warmer where the flame sits
  const g = c.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgb(150,62,14)');
  g.addColorStop(0.55, 'rgb(214,118,34)');
  g.addColorStop(1, 'rgb(140,58,12)');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 128);
  for (let k = 0; k < 4; k++) {
    const x = 32 + k * 64;
    // a yellow glow round the flame, then the white-hot teardrop core
    const r = c.createRadialGradient(x, 72, 2, x, 72, 36);
    r.addColorStop(0, 'rgba(255,214,120,0.95)');
    r.addColorStop(1, 'rgba(255,190,90,0)');
    c.fillStyle = r;
    c.fillRect(x - 40, 20, 80, 100);
    c.fillStyle = 'rgb(255,248,222)';
    c.beginPath();
    c.moveTo(x, 42);
    c.bezierCurveTo(x + 12, 62, x + 11, 90, x, 92);
    c.bezierCurveTo(x - 11, 90, x - 12, 62, x, 42);
    c.fill();
  }
  lanternTex = new THREE.CanvasTexture(cv);
  lanternTex.colorSpace = THREE.SRGBColorSpace;
  return lanternTex;
}

export class Lanterns {
  readonly glass: THREE.InstancedMesh;
  readonly metal: THREE.InstancedMesh;
  readonly chain: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private c = new THREE.Color();
  constructor(readonly hooks: Hook[], parent: THREE.Object3D) {
    const n = hooks.length;
    const glassG = new THREE.CylinderGeometry(0.1, 0.1, 0.22, 12);
    glassG.translate(0, -0.2, 0);
    // round 93: lit glass was one flat HDR colour that tone-mapped to a blown white block (36.7 s at 1:1); the reference's lamps
    // are amber glass with a flame in them. The glass carries a painted flame (a bright teardrop core, four round the
    // pane so one or two face any camera) over amber, multiplied by the lit colour
    this.glass = new THREE.InstancedMesh(glassG, new THREE.MeshBasicMaterial({ color: '#ffffff', map: lanternGlassTex() }), n);
    const parts: THREE.BufferGeometry[] = [];
    const cap = new THREE.ConeGeometry(0.15, 0.12, 12);
    cap.translate(0, -0.04, 0);
    parts.push(cap);
    const base = new THREE.CylinderGeometry(0.13, 0.11, 0.05, 12);
    base.translate(0, -0.33, 0);
    parts.push(base);
    for (let k = 0; k < 4; k++) {
      const bar = new THREE.BoxGeometry(0.018, 0.24, 0.018);
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      bar.translate(Math.cos(a) * 0.105, -0.2, Math.sin(a) * 0.105);
      parts.push(bar);
    }
    const ring = new THREE.TorusGeometry(0.04, 0.01, 6, 12);
    ring.translate(0, 0.03, 0);
    parts.push(ring);
    this.metal = new THREE.InstancedMesh(mergeGeos(parts), new THREE.MeshStandardMaterial({ color: '#2b2522', metalness: 0.7, roughness: 0.35 }), n);
    const chainG = new THREE.CylinderGeometry(0.008, 0.008, 1, 4);
    chainG.translate(0, -0.5, 0);
    this.chain = new THREE.InstancedMesh(chainG, new THREE.MeshStandardMaterial({ color: '#1c1a1a', metalness: 0.6, roughness: 0.5 }), n);
    for (const im of [this.glass, this.metal, this.chain]) {
      im.frustumCulled = false;
      im.castShadow = false;
      parent.add(im);
    }
    this.glass.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  /** state(i) -> visible scale 0..1, lit 0..1, swing angle (radians, about x) */
  update(state: (i: number) => { show: number; lit: number; swing: number; flicker: number }, eye?: THREE.Vector3) {
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    this.hooks.forEach((h, i) => {
      const st = state(i);
      let k = st.show;
      // a camera flying through the rafters would pass through a lantern (draft12q 23.63 s: one white frame);
      // a lantern within 0.7 m of the lens shrinks away instead, blurred and half out of frame by then
      if (eye && k > 0) {
        const dx = eye.x - h.pos.x, dz = eye.z - h.pos.z;
        const dy = eye.y - (h.pos.y - h.chain - 0.1);
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const u = Math.min(1, Math.max(0, (d - 0.3) / 0.4));
        k *= u * u * (3 - 2 * u);
      }
      e.set(st.swing, 0, st.swing * 0.3);
      q.setFromEuler(e);
      // chain from the hook, then the lantern at its end
      s.set(k, h.chain * (k > 0 ? 1 : 0), k);
      this.m.compose(h.pos, q, s);
      this.chain.setMatrixAt(i, this.m);
      p.set(0, -h.chain, 0).applyQuaternion(q).add(h.pos);
      s.set(k, k, k);
      this.m.compose(p, q, s);
      this.metal.setMatrixAt(i, this.m);
      this.glass.setMatrixAt(i, this.m);
      const L = st.lit * st.flicker;
      // unlit: dark smoky glass (the pipeline lifts small values ~25x: 0.025 read as pale grey); lit: HDR warm, blooming
      this.c.setRGB(0.002 + 2.2 * L, 0.0022 + 2.2 * L, 0.004 + 2.2 * L); // round 93: the colour is in the glass's texture
      this.glass.setColorAt(i, this.c);
    });
    for (const im of [this.glass, this.metal, this.chain]) im.instanceMatrix.needsUpdate = true;
    if (this.glass.instanceColor) this.glass.instanceColor.needsUpdate = true;
  }

  /** World position of lantern i's glass at its rest pose. */
  lampPos(i: number) {
    return this.hooks[i].pos.clone().add(new THREE.Vector3(0, -this.hooks[i].chain - 0.2, 0));
  }
}

/** Two printed stripes round a sack's belly, following its lumps (draw with a red material). */
export function sackBandGeometry(seed = 3) {
  const gs: THREE.BufferGeometry[] = [];
  for (const [y0, y1] of [[-0.24, -0.17], [-0.12, -0.05]]) {
    const prof: [number, number][] = [];
    for (let k = 0; k <= 3; k++) {
      const y = y0 + ((y1 - y0) * k) / 3;
      const r = y < -0.1 ? 0.445 + 0.005 * ((y + 0.36) / 0.26) : 0.45;
      prof.push([r, y]);
    }
    const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28);
    const pa = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i);
      sackDeform(v, seed);
      v.x *= 1.012;
      v.z *= 1.012;
      pa.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    gs.push(g);
  }
  return mergeGeos(gs);
}
function sackDeform(v: THREE.Vector3, seed: number) {
  const a = Math.atan2(v.z, v.x);
  const body = Math.max(0, 1 - Math.abs(v.y + 0.05) / 0.5);
  const lump = 1 + body * (0.06 * Math.sin(a * 3 + seed) + 0.04 * Math.sin(a * 5 + v.y * 9 + seed * 2) + 0.05 * (0.4 - v.y) * 0.5);
  v.x *= lump;
  v.z *= lump * 0.82;
  v.y += 0.03 * Math.sin(a * 2 + seed) * body;
}

/** A burlap sack: a lumpy, slumped bag with a gathered neck and a tie (about 1.05 m tall, centred). */
export function sackGeometry(seed = 3) {
  const prof: [number, number][] = [[0, -0.52], [0.3, -0.51], [0.41, -0.47], [0.445, -0.36], [0.45, -0.1], [0.44, 0.12], [0.41, 0.25], [0.33, 0.34], [0.2, 0.405], [0.115, 0.44], [0.1, 0.46], [0.16, 0.5], [0.22, 0.55], [0.2, 0.585], [0.1, 0.578], [0, 0.572]];
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  const pa = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pa.count; i++) {
    v.fromBufferAttribute(pa, i);
    sackDeform(v, seed); // slump: wider low down, a few soft lumps and creases around the body
    pa.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const tie = new THREE.TorusGeometry(0.112, 0.026, 6, 18);
  tie.rotateX(Math.PI / 2);
  tie.translate(0, 0.452, 0);
  return mergeGeos([g, tie]);
}

export function mergeGeos(gs: THREE.BufferGeometry[]) {
  // positions + normals + uvs only, non-indexed
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  for (const g0 of gs) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const p = g.attributes.position.array;
    const n = g.attributes.normal.array;
    const u = g.attributes.uv ? g.attributes.uv.array : new Float32Array((p.length / 3) * 2);
    pos.push(...p);
    nor.push(...n);
    uv.push(...u);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}

// ---------------------------------------------------------------- the waterwheel and the gear

function waterwheel(radius: number, width: number, wood: THREE.Material, iron: THREE.Material) {
  const g = new THREE.Group();
  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.09, 8, 48), wood);
    rim.position.z = (side * width) / 2;
    rim.castShadow = true;
    g.add(rim);
    for (let k = 0; k < 8; k++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(radius * 2, 0.12, 0.1), wood);
      sp.rotation.z = (k / 8) * Math.PI;
      sp.position.z = (side * width) / 2;
      sp.castShadow = true;
      g.add(sp);
    }
  }
  const n = 20;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const pd = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, width + 0.1), wood);
    pd.position.set(Math.cos(a) * (radius - 0.2), Math.sin(a) * (radius - 0.2), 0);
    pd.rotation.z = a;
    pd.castShadow = true;
    g.add(pd);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, width + 0.4, 16), iron);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  return g;
}

function gear(radius: number, teeth: number, thick: number, wood: THREE.Material) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, thick, 40), wood);
  disc.rotation.x = Math.PI / 2;
  disc.castShadow = true;
  g.add(disc);
  for (let k = 0; k < teeth; k++) {
    const a = (k / teeth) * Math.PI * 2;
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, thick * 0.8), wood);
    t.position.set(Math.cos(a) * (radius + 0.1), Math.sin(a) * (radius + 0.1), 0);
    t.rotation.z = a + Math.PI / 2;
    t.castShadow = true;
    g.add(t);
  }
  for (let k = 0; k < 4; k++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.9, 0.14, thick * 1.3), wood);
    sp.rotation.z = (k / 4) * Math.PI;
    g.add(sp);
  }
  return g;
}

// ---------------------------------------------------------------- textures with words (in-world text)

function poster() {
  return canvasTexture(768, 1024, (c) => {
    c.fillStyle = '#efe2c2';
    c.fillRect(0, 0, 768, 1024);
    const g = c.createRadialGradient(384, 512, 200, 384, 512, 640);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(90,60,20,0.35)');
    c.fillStyle = g;
    c.fillRect(0, 0, 768, 1024);
    // round 115: aged paper. Water stains, foxing, fibres and a scorched edge (the reference's in-world paper is worn:
    // ref 1's scroll, the ref 4's newspaper); ours was a clean card
    const pr = rng(1151);
    for (let i = 0; i < 9; i++) {
      // a soft, irregular stain: a cluster of faint overlapping blobs, no ring
      const x0 = pr() * 768, y0 = pr() * 1024;
      for (let j = 0; j < 7; j++) {
        const x = x0 + (pr() - 0.5) * 120, y = y0 + (pr() - 0.5) * 90, r = 25 + pr() * 55;
        const sg = c.createRadialGradient(x, y, 0, x, y, r);
        sg.addColorStop(0, 'rgba(140,96,40,0.07)');
        sg.addColorStop(1, 'rgba(140,96,40,0)');
        c.fillStyle = sg;
        c.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    for (let i = 0; i < 160; i++) {
      c.fillStyle = `rgba(120,80,30,${0.15 + pr() * 0.3})`;
      c.beginPath();
      c.arc(pr() * 768, pr() * 1024, 1 + pr() * 3.5, 0, Math.PI * 2);
      c.fill();
    }
    c.lineWidth = 1;
    for (let i = 0; i < 220; i++) {
      const x = pr() * 768, y = pr() * 1024, a = pr() * 6.28, l = 6 + pr() * 18;
      c.strokeStyle = `rgba(110,80,40,${0.12 + pr() * 0.15})`;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      c.stroke();
    }
    const eg = c.createLinearGradient(0, 0, 0, 60);
    eg.addColorStop(0, 'rgba(70,40,15,0.55)');
    eg.addColorStop(1, 'rgba(70,40,15,0)');
    c.fillStyle = eg;
    c.fillRect(0, 0, 768, 60);
    c.save();
    c.translate(0, 1024);
    c.scale(1, -1);
    c.fillStyle = eg;
    c.fillRect(0, 0, 768, 60);
    c.restore();
    c.strokeStyle = '#7a2a1e';
    c.lineWidth = 14;
    c.strokeRect(30, 30, 708, 964);
    c.fillStyle = '#2a1a14';
    c.textAlign = 'center';
    c.font = '700 54px Inter';
    c.fillText('BY ORDER OF THE KING', 384, 150);
    // a crown
    c.fillStyle = '#c99a2e';
    c.beginPath();
    c.moveTo(304, 300);
    c.lineTo(304, 220);
    c.lineTo(344, 260);
    c.lineTo(384, 200);
    c.lineTo(424, 260);
    c.lineTo(464, 220);
    c.lineTo(464, 300);
    c.closePath();
    c.fill();
    c.fillStyle = '#7a2a1e';
    c.font = '900 120px Inter';
    c.fillText('A FORTUNE', 384, 440);
    c.fillStyle = '#2a1a14';
    c.font = '700 50px Inter';
    c.fillText('to the mill that grinds', 384, 540);
    c.font = '900 92px Inter';
    c.fillText('THE MOST', 384, 660);
    c.fillText('FLOUR', 384, 760);
    c.font = '700 54px Inter';
    c.fillText('by spring', 384, 860);
    // flourishes either side of the crown
    c.strokeStyle = '#7a2a1e';
    c.lineWidth = 5;
    for (const sx of [-1, 1]) {
      c.beginPath();
      c.moveTo(384 + sx * 100, 265);
      c.bezierCurveTo(384 + sx * 160, 230, 384 + sx * 200, 300, 384 + sx * 250, 262);
      c.stroke();
      c.beginPath();
      c.arc(384 + sx * 255, 260, 7, 0, Math.PI * 2);
      c.stroke();
    }
    // the king's wax seal with two ribbon tails
    c.fillStyle = '#7a1c18';
    for (const sx of [-1, 1]) {
      c.beginPath();
      c.moveTo(384 + sx * 8, 940);
      c.lineTo(384 + sx * 40, 1010);
      c.lineTo(384 + sx * 26, 998);
      c.lineTo(384 + sx * 14, 1016);
      c.lineTo(384 - sx * 6, 950);
      c.closePath();
      c.fill();
    }
    c.fillStyle = '#a3241d';
    c.beginPath();
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2, r = 46 + (i % 2 ? 4 : -2);
      const x = 384 + Math.cos(a) * r, y = 930 + Math.sin(a) * r;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.closePath();
    c.fill();
    c.strokeStyle = '#6e1612';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(384, 930, 32, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#6e1612';
    c.beginPath();
    c.moveTo(364, 942); c.lineTo(364, 918); c.lineTo(374, 930); c.lineTo(384, 912); c.lineTo(394, 930); c.lineTo(404, 918); c.lineTo(404, 942);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(255,220,200,0.35)';
    c.beginPath();
    c.ellipse(368, 912, 10, 5, -0.6, 0, Math.PI * 2);
    c.fill();
  });
}

/** The chalk tally: sacks ground, ours against theirs. Our count n (388 behind, 512 ahead) and the circle round
 *  it chalked `ring` of the way. Round 58: drawn every frame it changes, so the count rolls up on "pulled" and the
 *  circle sweeps on (it swapped 388 for 512 in one frame; the reference's in-world numbers animate, ref 4 0:06). */
export function drawTally(c: CanvasRenderingContext2D, n: number, ring: number) {
  const r = rng(354); // the same chalk smudges every redraw
  c.fillStyle = '#23302b';
  c.fillRect(0, 0, 1024, 640);
  c.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 40; i++) c.fillRect(r() * 1024, r() * 640, 200 * r(), 40 * r());
  c.strokeStyle = '#6a4a2a';
  c.lineWidth = 30;
  c.strokeRect(0, 0, 1024, 640);
  c.fillStyle = '#f2efe6';
  c.textAlign = 'center';
  c.font = '900 64px Inter';
  c.fillText('SACKS', 512, 110);
  c.font = '700 56px Inter';
  c.fillText('US', 280, 230);
  c.fillText('THEM', 744, 230);
  c.fillRect(510, 170, 6, 400);
  c.font = '900 150px Inter';
  c.fillText(String(Math.round(n)), 280, 430);
  c.fillText('497', 744, 430);
  if (ring > 0) {
    c.strokeStyle = '#f2efe6';
    c.lineWidth = 10;
    c.lineCap = 'round';
    c.beginPath();
    c.ellipse(280, 380, 170, 110, -0.05, -Math.PI * 0.6, -Math.PI * 0.6 + Math.PI * 2.08 * Math.min(1, ring));
    c.stroke();
  }
}
export function tallyTexture(n: number, ring: number) {
  return canvasTexture(1024, 640, (c) => drawTally(c, n, ring)) as THREE.CanvasTexture;
}

function newspaper() {
  return canvasTexture(768, 1024, (c) => {
    c.fillStyle = '#e8e2d2';
    c.fillRect(0, 0, 768, 1024);
    c.fillStyle = '#1c1a1a';
    c.textAlign = 'center';
    c.font = '900 60px Inter';
    c.fillText('THE DAILY GRIST', 384, 90);
    c.fillRect(40, 110, 688, 6);
    c.font = '900 118px Inter';
    c.fillText('DUST', 384, 250);
    c.fillText('EXPLOSION', 384, 370);
    c.font = '700 44px Inter';
    c.fillText('MILL LEVELLED OVERNIGHT', 384, 450);
    // round 123: the picture was a flat dark box, a placeholder (45 s). An engraving now, as a paper of the day
    // would print it: a burst behind the broken mill and its wheel, debris in the air, hatched sky and ground
    {
      const pr = rng(1231);
      const X = 60, Y = 490, W = 300, H = 220;
      c.save();
      c.beginPath();
      c.rect(X, Y, W, H);
      c.clip();
      c.fillStyle = '#ddd5c2';
      c.fillRect(X, Y, W, H);
      c.strokeStyle = 'rgba(40,34,30,0.55)';
      c.lineWidth = 1.6;
      for (let y = Y + 4; y < Y + 150; y += 6) {
        c.beginPath();
        c.moveTo(X, y);
        c.lineTo(X + W, y);
        c.stroke();
      }
      // the burst, behind the mill
      const bx = X + 165, by = Y + 105;
      c.beginPath();
      for (let k = 0; k <= 32; k++) {
        const a = (k / 32) * Math.PI * 2, r = k % 2 ? 42 + pr() * 10 : 88 + pr() * 22;
        c.lineTo(bx + Math.cos(a) * r, by + Math.sin(a) * r * 0.8);
      }
      c.closePath();
      c.fillStyle = '#f1ece0';
      c.fill();
      c.lineWidth = 2.5;
      c.strokeStyle = '#2a2420';
      c.stroke();
      c.lineWidth = 1.3;
      for (let k = 0; k < 22; k++) {
        const a = pr() * Math.PI * 2, r0 = 22 + pr() * 14, r1 = 46 + pr() * 30;
        c.beginPath();
        c.moveTo(bx + Math.cos(a) * r0, by + Math.sin(a) * r0 * 0.8);
        c.lineTo(bx + Math.cos(a) * r1, by + Math.sin(a) * r1 * 0.8);
        c.stroke();
      }
      // the broken mill: walls with a jagged top, a dark doorway, the wheel at its side
      c.fillStyle = '#2a2420';
      c.beginPath();
      c.moveTo(X + 95, Y + 190);
      c.lineTo(X + 95, Y + 118);
      for (let k = 0; k <= 10; k++) c.lineTo(X + 95 + k * 13, Y + 118 - (k % 2 ? 18 + pr() * 14 : pr() * 8));
      c.lineTo(X + 225, Y + 190);
      c.closePath();
      c.fill();
      c.fillStyle = '#ddd5c2';
      for (const [wx, wy] of [[112, 135], [150, 135], [188, 135], [112, 160], [188, 160]]) c.fillRect(X + wx, Y + wy, 14, 12);
      c.strokeStyle = '#2a2420';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(X + 250, Y + 165, 30, 0, Math.PI * 2);
      c.stroke();
      c.lineWidth = 2;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + 0.2;
        c.beginPath();
        c.moveTo(X + 250, Y + 165);
        c.lineTo(X + 250 + Math.cos(a) * 30, Y + 165 + Math.sin(a) * 30);
        c.stroke();
      }
      // debris flying out
      c.fillStyle = '#2a2420';
      for (let k = 0; k < 16; k++) {
        const a = -Math.PI * (0.1 + pr() * 0.8), r = 60 + pr() * 70;
        c.save();
        c.translate(bx + Math.cos(a) * r, by + Math.sin(a) * r * 0.7);
        c.rotate(pr() * 3);
        c.fillRect(-5, -2, 8 + pr() * 8, 3 + pr() * 3);
        c.restore();
      }
      // the ground: hatched, darker toward the front
      c.fillStyle = '#cfc6b0';
      c.fillRect(X, Y + 188, W, H - 188);
      c.lineWidth = 1.4;
      c.strokeStyle = 'rgba(40,34,30,0.7)';
      for (let k = 0; k < 40; k++) {
        const x0 = X + pr() * W, y0 = Y + 192 + pr() * 26;
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x0 + 10 + pr() * 14, y0 + 1);
        c.stroke();
      }
      c.restore();
      c.lineWidth = 3;
      c.strokeStyle = '#1c1a1a';
      c.strokeRect(X, Y, W, H);
    }
    // a fold down the middle and a little wear
    c.fillStyle = 'rgba(90,80,64,0.12)';
    c.fillRect(382, 0, 4, 1024);
    for (const [x, y, r] of [[640, 160, 60], [120, 900, 80], [700, 960, 50]]) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(150,128,90,0.16)');
      g.addColorStop(1, 'rgba(150,128,90,0)');
      c.fillStyle = g;
      c.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    c.fillStyle = '#7a7068';
    for (let k = 0; k < 18; k++) c.fillRect(400, 500 + k * 26, 300 - (k % 4) * 30, 10);
    for (let k = 0; k < 9; k++) c.fillRect(60, 740 + k * 26, 640 - (k % 3) * 60, 10);
  });
}

function snowTexture() {
  const r = rng(91);
  const S = 1024;
  return canvasTexture(
    S,
    S,
    (c) => {
      c.fillStyle = '#e4ebf6';
      c.fillRect(0, 0, S, S);
      for (let i = 0; i < 1800; i++) {
        const v = 205 + Math.floor(r() * 50);
        c.fillStyle = `rgba(${v - 12},${v - 4},${v + 10},0.3)`;
        c.beginPath();
        c.arc(r() * S, r() * S, 4 + r() * 36, 0, Math.PI * 2);
        c.fill();
      }
      // round 104: drawn marks, like the strokes in the reference's grass and gravel (our snow was soft blobs only):
      // wind ripples as short blue arcs with a lit lip above, wrapped so the tile stays seamless
      const arc = (x: number, y: number, len: number, bend: number, w: number, col: string) => {
        for (const dx of [-S, 0, S])
          for (const dy of [-S, 0, S]) {
            if (x + dx < -len || x + dx > S + len || y + dy < -len || y + dy > S + len) continue;
            c.strokeStyle = col;
            c.lineWidth = w;
            c.lineCap = 'round';
            c.beginPath();
            c.moveTo(x + dx - len / 2, y + dy);
            c.quadraticCurveTo(x + dx, y + dy - bend, x + dx + len / 2, y + dy);
            c.stroke();
          }
      };
      for (let i = 0; i < 420; i++) {
        const x = r() * S;
        const y = r() * S;
        const len = 26 + r() * 70;
        const bend = (0.12 + r() * 0.2) * len;
        arc(x, y + 2.5, len * 0.92, bend, 2.6, `rgba(250,252,255,${0.55 + r() * 0.3})`);
        arc(x, y, len, bend, 2.2 + r() * 1.2, `rgba(${110 + r() * 30},${125 + r() * 30},${185 + r() * 30},${0.45 + r() * 0.3})`);
      }
      // sparkle and grit
      for (let i = 0; i < 2600; i++) {
        const t = r();
        c.fillStyle = t < 0.55 ? `rgba(255,255,255,${0.6 + r() * 0.4})` : `rgba(${120 + r() * 40},${135 + r() * 40},${190 + r() * 30},0.55)`;
        c.beginPath();
        c.arc(r() * S, r() * S, 0.8 + r() * 1.6, 0, Math.PI * 2);
        c.fill();
      }
    },
    [1, 1],
  );
}

// ---------------------------------------------------------------- the world

export interface World {
  root: THREE.Group;
  millTop: THREE.Group;
  millBroken: THREE.Group;
  millWalls: THREE.MeshStandardMaterial[];
  wheel: THREE.Group;
  gearWheel: THREE.Group;
  runner: THREE.Mesh; // the turning millstone
  rivalWheel: THREE.Group;
  millGlass: THREE.MeshBasicMaterial; // our windows from outside
  rivalGlass: THREE.MeshBasicMaterial;
  door: THREE.Group;
  planks: THREE.Mesh[][]; // per window: its planks
  windowsLow: THREE.Vector3[]; // window centres (outside face)
  lanterns: Lanterns;
  lampLights: THREE.PointLight[];
  windowLights: THREE.PointLight[]; // outside our windows: warm pools on the snow
  rivalLights: THREE.PointLight[];
  water: THREE.MeshStandardMaterial;
  waterNormal: THREE.Texture;
  shafts: THREE.Mesh[];
  shaftMat: THREE.ShaderMaterial;
  board: THREE.MeshStandardMaterial; // the tally board (map swapped)
  boardTex: THREE.CanvasTexture; // the tally, redrawn as the count rolls (round 58)
  boardDrawn: [number, number];
  bench: { pile: THREE.Mesh; candle: THREE.Group; flame: THREE.Mesh; top: THREE.Vector3 };
  sackSeat: THREE.Vector3;
  posterPos: THREE.Vector3;
  paperPos: THREE.Vector3;
  paper: THREE.Mesh;
  blastOrigin: THREE.Vector3;
  windowPts: THREE.Vector3[];
  chimneyTop: THREE.Vector3;
  streaks: THREE.Mesh[];
  streakMat: THREE.ShaderMaterial;
  sackMat: THREE.Material;
  woodMat: THREE.Material; // round 88: for props built per shot
  woodDarkMat: THREE.Material;
}

export function buildWorld(scene: THREE.Scene): World {
  const root = new THREE.Group();
  scene.add(root);
  const { w, d, t, h, low, rise } = MILL;

  // materials
  const stone = paint('stone', { base: '#b8ab98', seed: 11, grime: 0.35, bump: 2.0, scale: 0.72 }); // round 103
  const stoneIn = paint('stone', { base: '#a89a88', seed: 12, grime: 0.2, bump: 1.6, scale: 0.6 }); // round 103: stones at the reference's size
  const plaster = paint('plaster', { base: '#e8d6b4', seed: 13, grime: 0.0 });
  const tiles = paint('tiles', { base: '#5c3a3a', seed: 14, rotate: true, grime: 0, bump: 2.2 });
  const wood = paint('wood', { base: '#8a5e3c', seed: 15, grime: 0.1, rough: 0.7 });
  const woodDark = paint('wood', { base: '#5a3d2a', seed: 16, grime: 0, rough: 0.65 });
  const floorWood = paint('wood', { base: '#9a7048', seed: 17, grime: 0, rough: 0.55, rotate: true });
  const burlap = paint('burlap', { base: '#d8c39a', seed: 18, grime: 0, bump: 1.2 }); // round 61: 2.4 quilted the sacks at full size
  const millstoneMat = paint('stone', { base: '#9b948c', seed: 19, grime: 0, bump: 2.6, rough: 0.8 });
  const iron = new THREE.MeshStandardMaterial({ color: '#2a2628', metalness: 0.7, roughness: 0.35 });
  const millWalls = [stone, stoneIn, plaster];

  // ---------------- our mill
  const mill = new THREE.Group();
  root.add(mill);
  const millTop = new THREE.Group();
  mill.add(millTop);
  const x0 = -w / 2;
  const z0 = -d / 2;
  const lowWinY: [number, number] = [1.3, 2.9];
  const upWinY: [number, number] = [4.6, 5.6];
  const windowsLow: THREE.Vector3[] = [];
  const windowsLowN: THREE.Vector3[] = [];
  const windowPts: THREE.Vector3[] = [];
  const winRects: { center: THREE.Vector3; normal: THREE.Vector3; w: number; h: number }[] = [];
  // walls: south (+z, front, with the door), north (-z, river), west (-x), east (+x)
  type Side = 'S' | 'N' | 'W' | 'E';
  const openings: Record<Side, { low: [number, number][]; up: number[]; door?: [number, number] }> = {
    S: { low: [[-3.4, 1.2], [3.4, 1.2]], up: [-3.4, 0, 3.4], door: [0, 1.7] },
    N: { low: [[-3.2, 1.2], [3.2, 1.2]], up: [-3.2, 3.2] },
    W: { low: [[0.2, 1.2]], up: [0] },
    // the second east window sits behind Mole's bench: a cool night window behind his head in the explainer
    // (round 32: 10 s of flat yellow brick; the reference's interiors always show the outside or a lit window behind)
    E: { low: [[-1.4, 1.2], [1.05, 1.0]], up: [1.2] },
  };
  const sootSides: { along: number; rotY: number; pos: THREE.Vector3; low: [number, number][]; door?: [number, number] }[] = []; // round 127
  for (const side of ['S', 'N', 'W', 'E'] as Side[]) {
    const along = side === 'S' || side === 'N' ? w : d - 2 * t;
    const o = openings[side];
    const holesLow: [number, number, number, number][] = o.low.map(([c, ww]) => [along / 2 + c - ww / 2, lowWinY[0], along / 2 + c + ww / 2, lowWinY[1]]);
    if (o.door) holesLow.push([along / 2 + o.door[0] - o.door[1] / 2, 0.001, along / 2 + o.door[0] + o.door[1] / 2, 2.7]);
    const holesUp: [number, number, number, number][] = o.up.map((c) => [along / 2 + c - 0.5, upWinY[0] - low, along / 2 + c + 0.5, upWinY[1] - low]);
    const lowWall = wall(along, low, t, holesLow, stone);
    const upWall = wall(along, h - low, t, holesUp, stone);
    upWall.position.y = low;
    // each wall's local z=0 is its outer face and +z points into the room
    let pos: THREE.Vector3;
    let rotY: number;
    let normal: THREE.Vector3;
    if (side === 'S') {
      pos = new THREE.Vector3(w / 2, 0, d / 2);
      rotY = Math.PI;
      normal = new THREE.Vector3(0, 0, 1);
    } else if (side === 'N') {
      pos = new THREE.Vector3(-w / 2, 0, -d / 2);
      rotY = 0;
      normal = new THREE.Vector3(0, 0, -1);
    } else if (side === 'W') {
      pos = new THREE.Vector3(-w / 2, 0, d / 2 - t);
      rotY = Math.PI / 2;
      normal = new THREE.Vector3(-1, 0, 0);
    } else {
      pos = new THREE.Vector3(w / 2, 0, -d / 2 + t);
      rotY = -Math.PI / 2;
      normal = new THREE.Vector3(1, 0, 0);
    }
    sootSides.push({ along, rotY, pos: pos.clone(), low: o.low, door: o.door });
    lowWall.position.copy(pos);
    lowWall.rotation.y = rotY;
    mill.add(lowWall); // the lower walls stay standing after the blast
    upWall.position.set(pos.x, low, pos.z);
    upWall.rotation.y = rotY;
    millTop.add(upWall);
    const toWorld = (u: number, y: number) => new THREE.Vector3(u, y, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).add(pos);
    for (const [c, ww] of o.low) {
      const cw = toWorld(along / 2 + c, (lowWinY[0] + lowWinY[1]) / 2);
      windowsLow.push(cw);
      windowsLowN.push(normal.clone());
      winRects.push({ center: cw, normal, w: ww, h: lowWinY[1] - lowWinY[0] });
      windowPts.push(cw.clone().addScaledVector(normal, 0.2));
    }
    for (const c of o.up) {
      const cw = toWorld(along / 2 + c, (upWinY[0] + upWinY[1]) / 2);
      winRects.push({ center: cw, normal, w: 1, h: upWinY[1] - upWinY[0] });
      windowPts.push(cw.clone().addScaledVector(normal, 0.2));
    }
  }
  // corner quoins and a plinth: bigger stones that catch the light
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (let k = 0; k < 9; k++) {
      const yy = 0.35 + k * 0.7;
      const big = k % 2 === 0;
      const q = box(big ? 0.75 : 0.5, 0.55, big ? 0.5 : 0.75, stone, yy < low ? mill : millTop, sx * (w / 2 + 0.04) - sx * (big ? 0.3 : 0.2), yy, sz * (d / 2 + 0.04) - sz * (big ? 0.2 : 0.3));
      q.position.y = yy;
    }
  }
  box(w + 0.3, 0.35, d + 0.3, stone, mill, 0, 0.17, 0).receiveShadow = true;
  // timber bands
  for (const [yy, par] of [[low, mill], [h, millTop]] as [number, THREE.Object3D][]) {
    box(w + 0.16, 0.22, 0.2, woodDark, par, 0, yy, d / 2 + 0.02);
    box(w + 0.16, 0.22, 0.2, woodDark, par, 0, yy, -d / 2 - 0.02);
    box(0.2, 0.22, d + 0.16, woodDark, par, w / 2 + 0.02, yy, 0);
    box(0.2, 0.22, d + 0.16, woodDark, par, -w / 2 - 0.02, yy, 0);
  }
  // window frames and sills (outside)
  for (const r of winRects) {
    const f = new THREE.Group();
    const side = Math.abs(r.normal.x) > 0.5;
    const sw = side ? 0.14 : r.w + 0.28;
    const sd = side ? r.w + 0.28 : 0.14;
    box(sw, 0.12, sd + (side ? 0 : 0), wood, f, 0, -r.h / 2 - 0.06, 0);
    box(side ? 0.1 : r.w + 0.2, 0.1, side ? r.w + 0.2 : 0.1, wood, f, 0, r.h / 2 + 0.05, 0);
    f.position.copy(r.center).addScaledVector(r.normal, 0.05);
    (r.center.y > low ? millTop : mill).add(f);
  }
  // glass: faces outward only, so from inside you see out into the night
  const millGlass = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.05, 0.08), side: THREE.FrontSide, map: interiorTex() }); // round 86
  const leadMat = new THREE.MeshStandardMaterial({ color: '#26232a', roughness: 0.55, metalness: 0.3 }); // round 118
  let winK = 0;
  for (const r of winRects) {
    // the upper front window on the east side stands open (the camera flies in and out through it):
    // no glass or bars, shutters folded back against the wall
    if (r.center.y > low && r.normal.z > 0.5 && r.center.x > 3) {
      for (const s of [-1, 1]) {
        const sh = box(0.52, r.h + 0.04, 0.05, woodDark, millTop, r.center.x + s * (r.w / 2 + 0.3), r.center.y, r.center.z + 0.1);
        sh.rotation.y = s * 0.35;
        for (const yy of [-0.3, 0.3]) box(0.5, 0.07, 0.03, iron, sh, 0, yy, 0.04);
      }
      continue;
    }
    const g = new THREE.Mesh(interiorUV(new THREE.PlaneGeometry(r.w, r.h), winK++), millGlass);
    g.position.copy(r.center).addScaledVector(r.normal, -0.12);
    g.lookAt(g.position.clone().add(r.normal));
    (r.center.y > low ? millTop : mill).add(g);
    // mullions
    const bars = new THREE.Group();
    box(0.05, r.h, 0.05, woodDark, bars, 0, 0, 0);
    box(r.w, 0.05, 0.05, woodDark, bars, 0, 0, 0);
    bars.position.copy(r.center).addScaledVector(r.normal, -0.1);
    bars.lookAt(bars.position.clone().add(r.normal));
    (r.center.y > low ? millTop : mill).add(bars);
    // round 118: leaded glass. the reference's windows and gates are drawn in small parts (bars, rivets, panes: the
    // portcullis at 38 s, the castle's windows at 46 s); ours were one clear pane with a cross, the largest plain
    // area in the explainer close (38.65 to 44.9 s, detail 17 to 19). A diamond lattice of lead cames, clipped to
    // the opening, sits just outside the glass, so it reads from inside against the night and from outside
    // over the lit rooms
    {
      const parts: THREE.BufferGeometry[] = [];
      const a = 0.17, b = 0.25; // half a diamond's width and height
      const hw = r.w / 2, hh = r.h / 2;
      for (const sgn of [1, -1]) {
        // lines x = sgn * a * (k + y / b), clipped to the rectangle
        for (let k = -40; k <= 40; k++) {
          let y0 = -hh, y1 = hh;
          // x(y) within [-hw, hw]
          const xa = sgn * a * (k + y0 / b), xb = sgn * a * (k + y1 / b);
          const dxdy = (xb - xa) / (y1 - y0);
          const clipY = (x: number) => y0 + (x - xa) / dxdy;
          const lo = Math.max(y0, Math.min(clipY(-hw), clipY(hw)));
          const hi = Math.min(y1, Math.max(clipY(-hw), clipY(hw)));
          if (hi - lo < 0.02) continue;
          const p0 = new THREE.Vector2(xa + dxdy * (lo - y0), lo), p1 = new THREE.Vector2(xa + dxdy * (hi - y0), hi);
          const len = p0.distanceTo(p1);
          const gg = new THREE.BoxGeometry(0.012, len, 0.01);
          gg.rotateZ(-Math.atan2(p1.x - p0.x, p1.y - p0.y));
          gg.translate((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, 0);
          parts.push(gg);
        }
      }
      if (parts.length) {
        const lat = new THREE.Mesh(mergeGeos(parts), leadMat);
        lat.position.copy(r.center).addScaledVector(r.normal, -0.112);
        lat.lookAt(lat.position.clone().add(r.normal));
        lat.layers.set(1); // colour only: outlined, the cames read as a chain-link fence (out/lead_sheet.jpg)
        (r.center.y > low ? millTop : mill).add(lat);
      }
    }
  }
  // planks nailed over the lower windows (shown from 'nailed')
  const planks: THREE.Mesh[][] = [];
  for (const r of winRects) {
    if (r.center.y > low) continue;
    const set: THREE.Mesh[] = [];
    for (let k = 0; k < 3; k++) {
      const g = new THREE.BoxGeometry(r.w + 0.5, 0.26, 0.06);
      boxUVs(g, r.w + 0.5, 0.26, 0.06, R);
      const p = new THREE.Mesh(g, woodDark);
      p.castShadow = true;
      p.receiveShadow = true;
      // inside face of the wall
      p.position.copy(r.center).addScaledVector(r.normal, -t - 0.05).add(new THREE.Vector3(0, (k - 1) * 0.5, 0));
      p.lookAt(p.position.clone().add(r.normal));
      p.rotateZ((k - 1) * 0.12 + (R() - 0.5) * 0.1);
      p.visible = false;
      mill.add(p);
      set.push(p);
    }
    planks.push(set);
  }
  // the door (hinged at its left edge)
  const door = new THREE.Group();
  door.position.set(-0.85, 0, d / 2 - t / 2);
  const leaf = box(1.7, 2.7, 0.12, woodDark, door, 0.85, 1.35, 0);
  for (const yy of [0.5, 1.4, 2.3]) box(1.6, 0.14, 0.05, iron, door, 0.85, yy, 0.08);
  leaf.receiveShadow = true;
  mill.add(door);

  // roof, ceiling, rafters
  const rf = roof(w, d, rise, tiles);
  rf.position.y = h + 0.1;
  millTop.add(rf);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * t, d - 2 * t), floorWood);
  planeUVs(ceil.geometry as THREE.PlaneGeometry, w, d);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = h - 0.05;
  ceil.receiveShadow = true;
  millTop.add(ceil);
  for (let k = -3; k <= 3; k++) box(0.22, 0.28, d - 2 * t, woodDark, millTop, k * 1.4, h - 0.25, 0);
  // gable ends (triangles) closing the roof
  for (const sx of [-1, 1]) {
    const s = new THREE.Shape();
    s.moveTo(-d / 2, 0);
    s.lineTo(d / 2, 0);
    s.lineTo(0, rise);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false });
    const gm = new THREE.Mesh(g, plaster);
    gm.rotation.y = Math.PI / 2;
    gm.position.set(sx * (w / 2) - (sx > 0 ? 0.3 : 0), h + 0.1, 0);
    gm.castShadow = true;
    millTop.add(gm);
  }
  // a chimney stub (for the anticipation puffs)
  box(0.7, 2.2, 0.7, stone, millTop, 3.2, h + 2.2, -1.2);
  const chimneyTop = new THREE.Vector3(3.2, h + 3.4, -1.2);

  // ---------------- inside
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * t, d - 2 * t), floorWood);
  planeUVs(floor.geometry as THREE.PlaneGeometry, w, d);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.36;
  floor.receiveShadow = true;
  mill.add(floor);
  const F = 0.36; // floor level inside
  // beams along x, with posts
  const beamZ = [-2.0, 0.2, 2.2];
  for (const bz of beamZ) box(w - 2 * t, 0.3, 0.28, woodDark, mill, 0, 3.75, bz);
  for (const [px, pz] of [[-2.6, -2.0], [2.6, -2.0]]) box(0.26, 3.6, 0.26, woodDark, mill, px, F + 1.7, pz);
  // the millstones on a platform, the hopper over them, the great gear behind
  const msx = -1.4;
  const msz = -0.9;
  box(3.0, 0.8, 3.0, wood, mill, msx, F + 0.4, msz);
  mesh(new THREE.CylinderGeometry(1.15, 1.2, 0.3, 48), millstoneMat, mill, msx, F + 0.95, msz);
  const runner = mesh(new THREE.CylinderGeometry(1.1, 1.12, 0.32, 48), millstoneMat, mill, msx, F + 1.27, msz);
  // the runner's furrows (dark grooves so the turning reads)
  for (let k = 0; k < 8; k++) {
    const fu = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.02, 0.06), woodDark);
    fu.position.set(Math.cos((k / 8) * Math.PI * 2) * 0.55, 0.165, Math.sin((k / 8) * Math.PI * 2) * 0.55);
    fu.rotation.y = -(k / 8) * Math.PI * 2;
    runner.add(fu);
  }
  const hopper = mesh(new THREE.CylinderGeometry(0.9, 0.22, 1.0, 4, 1, true), wood, mill, msx, F + 2.25, msz);
  hopper.rotation.y = Math.PI / 4;
  (hopper.material as THREE.Material).side = THREE.DoubleSide;
  for (const [ox, oz] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) box(0.1, 1.5, 0.1, woodDark, mill, msx + ox, F + 1.95, msz + oz);
  const gearWheel = gear(1.0, 24, 0.22, woodDark);
  gearWheel.position.set(msx, F + 1.9, -2.75);
  mill.add(gearWheel);
  const shaft = mesh(new THREE.CylinderGeometry(0.14, 0.14, 3.6, 12), iron, mill, msx, F + 1.9, -4.4);
  shaft.rotation.x = Math.PI / 2;
  // sacks along the east wall and by the door
  const sackGs = [sackGeometry(1), sackGeometry(4), sackGeometry(7)];
  const bandGs = [sackBandGeometry(1), sackBandGeometry(4), sackBandGeometry(7)];
  const bandMat = new THREE.MeshStandardMaterial({ color: '#a8322a', roughness: 0.85 });
  const sackSpots: [number, number, number, number][] = [];
  for (let k = 0; k < 7; k++) sackSpots.push([3.9 - (k % 2) * 0.1, F + 0.5 + Math.floor(k / 4) * 0.85, -2.8 + (k % 4) * 0.85, R() * 0.5]);
  for (let k = 0; k < 5; k++) sackSpots.push([1.6 + k * 0.75, F + 0.5, 3.0, R() * 0.5]);
  sackSpots.push([-3.0, F + 0.4, 2.6, 0.3]); // Mole's seat
  for (const [sx, sy, sz, ry] of sackSpots) {
    const gi = Math.floor(R() * 3);
    const s = mesh(sackGs[gi], burlap, mill, sx, sy + 0.02, sz);
    s.rotation.set((R() - 0.5) * 0.2, ry, (R() - 0.5) * 0.2);
    mesh(bandGs[gi], bandMat, s, 0, 0, 0);
  }
  const sackSeat = new THREE.Vector3(-3.0, F + 0.82, 2.6);

  // ---------------- set dressing (the reference's sets are busy: barrels, crates, tools, shelves, rope, a woodpile)
  const RC = rng(4242);
  const barrelG = new THREE.LatheGeometry(
    [[0, 0], [0.3, 0], [0.34, 0.12], [0.38, 0.45], [0.34, 0.78], [0.3, 0.9], [0.27, 0.9], [0, 0.9]].map(([r, y]) => new THREE.Vector2(r, y)),
    24,
  );
  const hoopG = new THREE.TorusGeometry(1, 0.022, 6, 32);
  hoopG.rotateX(Math.PI / 2);
  const barrel = (parent: THREE.Object3D, x: number, y: number, z: number, m: THREE.Material = wood) => {
    const b = mesh(barrelG, m, parent, x, y, z);
    b.rotation.y = RC() * 6;
    for (const [hy, hr] of [[0.15, 0.355], [0.75, 0.335]]) {
      const h = mesh(hoopG, iron, b, 0, hy, 0);
      h.scale.set(hr, 1, hr);
    }
    mesh(new THREE.CircleGeometry(0.27, 20).rotateX(-Math.PI / 2), woodDark, b, 0, 0.902, 0);
  };
  const crate = (parent: THREE.Object3D, x: number, y: number, z: number, s: number, ry = 0, m: THREE.Material = wood) => {
    const c = box(s, s, s, m, parent, x, y + s / 2, z);
    c.rotation.y = ry;
    // planks: a dark frame round each face
    for (const sy of [-1, 1]) box(s + 0.02, 0.07, s + 0.02, woodDark, c, 0, (sy * (s - 0.07)) / 2, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.07, s + 0.02, 0.07, woodDark, c, (sx * (s - 0.06)) / 2, 0, (sz * (s - 0.06)) / 2);
    box(s * 1.32, 0.06, 0.02, woodDark, c, 0, 0, s / 2 + 0.01).rotation.z = 0.78;
    return c;
  };
  const leaning = (parent: THREE.Object3D, x: number, z: number, lean: number, ry: number, build: (g: THREE.Group) => void) => {
    const g = new THREE.Group();
    g.position.set(x, F, z);
    g.rotation.set(lean, ry, 0, 'YXZ');
    build(g);
    parent.add(g);
  };
  const handleG = new THREE.CylinderGeometry(0.022, 0.022, 1.4, 8);
  handleG.translate(0, 0.7, 0);
  // barrels in the north-west corner
  // colour: the reference's palettes carry 9-14% red and 8-13% blue, ours was all wood, burlap and brick
  const paintRed = paint('wood', { base: '#a03a30', seed: 41, grime: 0.12, rough: 0.6 });
  const paintTeal = paint('wood', { base: '#2e6f6a', seed: 42, grime: 0.12, rough: 0.6 });
  const paintBlue = paint('wood', { base: '#3a5a92', seed: 43, grime: 0.12, rough: 0.6 });
  barrel(mill, -4.05, F, -3.05, paintRed);
  barrel(mill, -3.32, F, -3.18);
  barrel(mill, -4.08, F, -2.3, paintTeal);
  barrel(mill, -3.7, F + 0.9, -3.1);
  // crates in the south-west corner, under Mole's lantern hook
  crate(mill, -4.05, F, 3.05, 0.6, 0.1, paintBlue);
  crate(mill, -4.1, F + 0.6, 3.1, 0.5, -0.2);
  crate(mill, -3.4, F, 3.2, 0.5, 0.35);
  // a shelf of jars and a coil of rope on the west wall, behind Mole's seat
  const shelf = new THREE.Group();
  shelf.position.set(-4.45, F + 1.75, 1.6);
  box(0.32, 0.05, 1.3, woodDark, shelf, 0, 0, 0);
  box(0.32, 0.05, 1.3, woodDark, shelf, 0, 0.5, 0);
  for (const zz of [-0.55, 0.55]) box(0.05, 0.25, 0.05, iron, shelf, 0.12, -0.13, zz);
  const jarCols = ['#c9a66b', '#8fa3a8', '#b07a4a', '#d8cfae', '#7d8f6a'];
  const labelMat = new THREE.MeshStandardMaterial({ color: '#e9dcbc', roughness: 0.8, side: THREE.DoubleSide }); // round 120
  const ropeMatS = new THREE.MeshStandardMaterial({ color: '#b89a68', roughness: 0.9 });
  for (let k = 0; k < 7; k++) {
    const row = k < 4 ? 0 : 0.5;
    const zz = -0.5 + (k % 4) * 0.33 + (row ? 0.15 : 0);
    const h = 0.16 + RC() * 0.12;
    const jm = new THREE.MeshStandardMaterial({ color: jarCols[k % 5], roughness: 0.35 });
    mesh(new THREE.CylinderGeometry(0.065, 0.07, h, 14), jm, shelf, 0.02, row + 0.025 + h / 2, zz);
    mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 14), woodDark, shelf, 0.02, row + 0.04 + h, zz);
    // round 120: a paper label round each jar
    mesh(new THREE.CylinderGeometry(0.0712, 0.0712, h * 0.36, 14, 1, true), labelMat, shelf, 0.02, row + 0.025 + h * 0.48, zz);
  }
  {
    // round 120: the hook's close (1.2 to 2.1 s, detail 16 to 17, the flattest seconds after the explainer) was Mole
    // in front of two boards with seven plain jars. the reference's shelves are crammed (VS1Z's jars, the castle's stores):
    // bottles with corks between the jars, a crock, books and a tied sack on the boards, and a wheat sheaf, a ladle
    // and a bunch of herbs on hooks underneath. Its own random stream, so nothing else in the world moves
    const sr = rng(1201);
    const glassG = paint('wood', { base: '#4d7558', seed: 1202, grime: 0, rough: 0.3 });
    const corkM = new THREE.MeshStandardMaterial({ color: '#a37a4e', roughness: 0.85 });
    const bottle = (y: number, z: number, hgt: number, m: THREE.Material) => {
      mesh(new THREE.CylinderGeometry(0.032, 0.034, hgt, 12), m, shelf, 0.03, y + hgt / 2, z);
      mesh(new THREE.CylinderGeometry(0.011, 0.02, 0.05, 10), m, shelf, 0.03, y + hgt + 0.025, z);
      mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.024, 8), corkM, shelf, 0.03, y + hgt + 0.06, z);
    };
    bottle(0.025, -0.335, 0.13, glassG);
    bottle(0.025, -0.005, 0.1 + sr() * 0.03, paint('wood', { base: '#7a3f2c', seed: 1203, grime: 0, rough: 0.3 }));
    bottle(0.025, 0.325, 0.15, glassG);
    bottle(0.525, -0.185, 0.12, paint('wood', { base: '#3e5578', seed: 1204, grime: 0, rough: 0.3 }));
    // a squat crock with a cloth tied over it
    mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.1, 14), paint('wood', { base: '#b9a27e', seed: 1205, grime: 0.15, rough: 0.7 }), shelf, 0.03, 0.525 + 0.05, 0.145);
    mesh(new THREE.SphereGeometry(0.056, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.4), paint('wood', { base: '#a8473a', seed: 1206, grime: 0, rough: 0.9 }), shelf, 0.03, 0.525 + 0.095, 0.145);
    // two books lying flat and one leaning
    box(0.2, 0.035, 0.15, paint('wood', { base: '#7a2a26', seed: 1207, grime: 0.1, rough: 0.8 }), shelf, 0.02, 0.525 + 0.018, -0.57);
    box(0.18, 0.03, 0.13, paint('wood', { base: '#2f4470', seed: 1208, grime: 0.1, rough: 0.8 }), shelf, 0.02, 0.525 + 0.05, -0.565).rotation.y = 0.12;
    const lean = box(0.17, 0.2, 0.035, paint('wood', { base: '#5f4a2e', seed: 1209, grime: 0.1, rough: 0.8 }), shelf, 0.02, 0.525 + 0.1, -0.47);
    lean.rotation.x = 0.28;
    // a small tied sack at the end of the top board, a candle stub at the end of the lower
    const bag = mesh(new THREE.SphereGeometry(0.075, 14, 10), burlap, shelf, 0.02, 0.525 + 0.06, 0.53);
    bag.scale.set(1, 0.95, 0.9);
    mesh(new THREE.CylinderGeometry(0.022, 0.04, 0.05, 10), burlap, shelf, 0.02, 0.525 + 0.14, 0.53);
    mesh(new THREE.TorusGeometry(0.024, 0.006, 6, 14).rotateX(Math.PI / 2), ropeMatS, shelf, 0.02, 0.525 + 0.125, 0.53);
    mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.07, 10), new THREE.MeshStandardMaterial({ color: '#efe6cf', roughness: 0.6 }), shelf, 0.04, 0.025 + 0.035, 0.6);
    mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.01, 12), iron, shelf, 0.04, 0.03, 0.6);
    // hooks under the lower board
    for (const zz of [-0.42, 0.06, 0.46]) mesh(new THREE.TorusGeometry(0.018, 0.004, 6, 10, Math.PI * 1.4), iron, shelf, 0.11, -0.05, zz);
    // a wheat sheaf, heads down
    {
      const g = new THREE.Group();
      const straw = new THREE.MeshStandardMaterial({ color: '#d8b45e', roughness: 0.8 });
      const ear = new THREE.MeshStandardMaterial({ color: '#c99a42', roughness: 0.8 });
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2, rr = 0.012 + sr() * 0.014, ln = 0.26 + sr() * 0.06;
        const st = mesh(new THREE.CylinderGeometry(0.004, 0.004, ln, 4), straw, g, Math.cos(a) * rr, -ln / 2, Math.sin(a) * rr);
        st.rotation.set(Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12);
        const e2 = mesh(new THREE.SphereGeometry(0.014, 6, 6), ear, g, Math.cos(a) * rr * 2.6, -ln - 0.01, Math.sin(a) * rr * 2.6);
        e2.scale.set(0.7, 2.2, 0.7);
      }
      mesh(new THREE.TorusGeometry(0.03, 0.006, 6, 14).rotateX(Math.PI / 2), ropeMatS, g, 0, -0.03, 0);
      g.position.set(0.11, -0.06, -0.42);
      shelf.add(g);
    }
    // a ladle
    {
      const g = new THREE.Group();
      mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.26, 6), iron, g, 0, -0.13, 0);
      mesh(new THREE.SphereGeometry(0.045, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), iron, g, 0, -0.26, 0.0).rotation.x = Math.PI / 2;
      g.position.set(0.11, -0.06, 0.06);
      g.rotation.x = 0.1;
      shelf.add(g);
    }
    // a bunch of dried herbs
    {
      const herb = new THREE.MeshStandardMaterial({ color: '#66713f', roughness: 0.9 });
      const g = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const c = mesh(new THREE.ConeGeometry(0.03 + sr() * 0.015, 0.16 + sr() * 0.05, 7), herb, g, (sr() - 0.5) * 0.05, -0.1, (sr() - 0.5) * 0.05);
        c.rotation.set((sr() - 0.5) * 0.4, sr() * 3, (sr() - 0.5) * 0.4);
      }
      mesh(new THREE.TorusGeometry(0.016, 0.005, 6, 12).rotateX(Math.PI / 2), ropeMatS, g, 0, -0.02, 0);
      g.position.set(0.11, -0.06, 0.46);
      shelf.add(g);
    }
  }
  mill.add(shelf);
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#b89a68', roughness: 0.9 });
  const rope = new THREE.Group();
  for (let k = 0; k < 4; k++) mesh(new THREE.TorusGeometry(0.2 - k * 0.012, 0.035, 8, 28), ropeMat, rope, 0, -k * 0.06, 0);
  rope.position.set(-4.5, F + 1.3, 2.65);
  rope.rotation.y = Math.PI / 2;
  mill.add(rope);
  {
    // round 101: the explainer's right half was plain cream brick behind the cloud and the fire. A shelf of jars and
    // bundles over the candle, a sieve and a saw hanging under it (the reference's walls carry tools and shelves)
    const sh2 = new THREE.Group();
    sh2.position.set(4.45, F + 1.62, 1.85);
    box(0.3, 0.05, 1.0, woodDark, sh2, 0, 0, 0);
    for (const zz of [-0.4, 0.4]) {
      const br = box(0.04, 0.22, 0.04, iron, sh2, 0.1, -0.12, zz);
      br.rotation.z = -0.5;
    }
    const cols2 = ['#b07a4a', '#8fa3a8', '#c9a66b', '#7d8f6a', '#a0544a'];
    for (let k = 0; k < 5; k++) {
      const zz = -0.4 + k * 0.2;
      const h = 0.14 + ((k * 37) % 10) * 0.012;
      mesh(new THREE.CylinderGeometry(0.06, 0.065, h, 14), new THREE.MeshStandardMaterial({ color: cols2[k], roughness: 0.35 }), sh2, 0.0, 0.025 + h / 2, zz);
      mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.03, 14), k % 2 ? woodDark : iron, sh2, 0.0, 0.04 + h, zz);
    }
    mill.add(sh2);
    // a sieve: a wooden hoop with a mesh, hung flat to the wall
    const sieve = new THREE.Group();
    mesh(new THREE.TorusGeometry(0.2, 0.025, 8, 28), wood, sieve, 0, 0, 0);
    mesh(new THREE.CircleGeometry(0.19, 24), new THREE.MeshStandardMaterial({ color: '#cbb89a', roughness: 0.9, side: THREE.DoubleSide }), sieve, 0, 0, -0.005);
    sieve.position.set(4.55, F + 1.28, 2.15);
    sieve.rotation.y = -Math.PI / 2;
    mill.add(sieve);
    // a hand saw on a nail
    const saw = new THREE.Group();
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0);
    bladeShape.lineTo(0.5, 0.03);
    bladeShape.lineTo(0.5, 0.11);
    bladeShape.lineTo(0, 0.13);
    bladeShape.closePath();
    mesh(new THREE.ExtrudeGeometry(bladeShape, { depth: 0.006, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: '#9aa0a6', metalness: 0.6, roughness: 0.35 }), saw, 0, 0, 0);
    box(0.12, 0.16, 0.03, woodDark, saw, -0.04, 0.065, 0.003);
    saw.position.set(4.57, F + 0.95, 2.45);
    saw.rotation.set(0, -Math.PI / 2, -1.35);
    mill.add(saw);
  }
  // a rug where the owner and the workers stand, and the king's red banners on the walls.
  // round 113: the reference's rooms are dressed in patterned cloth (VS1Z: a blue carpet with a border of red and gold
  // diamonds and a medallion, red walls strewn with gold fleurs, a tufted throne); ours were a striped rug and plain
  // red banners. Both now carry a woven pattern, a border and trim.
  const rugTex = canvasTexture(1024, 680, (c) => {
    const W2 = 1024, H2 = 680;
    c.fillStyle = '#7e2427';
    c.fillRect(0, 0, W2, H2);
    // the field: deep blue with a lattice of small gold diamonds
    c.fillStyle = '#243a78';
    c.fillRect(70, 70, W2 - 140, H2 - 140);
    c.fillStyle = 'rgba(214,166,74,0.85)';
    for (let y = 100; y < H2 - 90; y += 44)
      for (let x = 100 + (((y - 100) / 44) % 2) * 26; x < W2 - 90; x += 52) {
        c.beginPath();
        c.moveTo(x, y - 7); c.lineTo(x + 6, y); c.lineTo(x, y + 7); c.lineTo(x - 6, y); c.closePath();
        c.fill();
      }
    // the medallion
    const cx = W2 / 2, cy = H2 / 2;
    const dia = (r: number, col: string) => {
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(cx, cy - r); c.lineTo(cx + r * 1.5, cy); c.lineTo(cx, cy + r); c.lineTo(cx - r * 1.5, cy); c.closePath();
      c.fill();
    };
    dia(150, '#d6a64a');
    dia(136, '#7e2427');
    dia(96, '#e9d9b4');
    dia(84, '#243a78');
    dia(40, '#d6a64a');
    // the border band: red with gold and cream diamonds, gold rules either side
    c.fillStyle = '#d6a64a';
    c.fillRect(58, 58, W2 - 116, 8);
    c.fillRect(58, H2 - 66, W2 - 116, 8);
    c.fillRect(58, 58, 8, H2 - 116);
    c.fillRect(W2 - 66, 58, 8, H2 - 116);
    c.fillRect(18, 18, W2 - 36, 5);
    c.fillRect(18, H2 - 23, W2 - 36, 5);
    c.fillRect(18, 18, 5, H2 - 36);
    c.fillRect(W2 - 23, 18, 5, H2 - 36);
    const bd = (x: number, y: number, k: number) => {
      c.fillStyle = k % 2 ? '#e9d9b4' : '#d6a64a';
      c.beginPath();
      c.moveTo(x, y - 14); c.lineTo(x + 12, y); c.lineTo(x, y + 14); c.lineTo(x - 12, y); c.closePath();
      c.fill();
      c.fillStyle = '#243a78';
      c.fillRect(x - 3, y - 3, 6, 6);
    };
    let k = 0;
    for (let x = 60; x < W2 - 40; x += 40) bd(x, 41, k++), bd(x, H2 - 41, k);
    for (let y = 80; y < H2 - 60; y += 40) bd(41, y, k++), bd(W2 - 41, y, k);
    // fringe at the short ends
    c.fillStyle = '#e9d9b4';
    for (let y = 8; y < H2 - 4; y += 14) c.fillRect(0, y, 12, 5), c.fillRect(W2 - 12, y, 12, 5);
    // wear: a few lighter scuffs
    const rr = rng(1131);
    for (let i = 0; i < 40; i++) {
      c.fillStyle = 'rgba(233,217,180,0.08)';
      c.beginPath();
      c.ellipse(80 + rr() * (W2 - 160), 80 + rr() * (H2 - 160), 20 + rr() * 40, 8 + rr() * 14, rr() * 3, 0, Math.PI * 2);
      c.fill();
    }
  });
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.65), new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0.85, F + 0.006, 1.95);
  rug.receiveShadow = true;
  mill.add(rug);
  {
    // round 98: straw and spilled flour on the boards (the floor was clean planks; the reference's floors are strewn)
    const sr = rng(980);
    const strawG = new THREE.CylinderGeometry(1, 1, 1, 4);
    strawG.rotateZ(Math.PI / 2);
    const nS = 900;
    const straw = new THREE.InstancedMesh(strawG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 }), nS);
    const m4s = new THREE.Matrix4();
    const qs = new THREE.Quaternion();
    const es = new THREE.Euler();
    const cs = new THREE.Color();
    let ns = 0;
    let tries = 0;
    while (ns < nS && tries < nS * 20) {
      tries++;
      const x = (sr() - 0.5) * (w - 2 * t - 0.3);
      const z = (sr() - 0.5) * (d - 2 * t - 0.3);
      const onRug = Math.abs(x - 0.85) < 1.25 && Math.abs(z - 1.95) < 0.83;
      const nearWall = Math.min(w / 2 - t - Math.abs(x), d / 2 - t - Math.abs(z)) < 0.9;
      if (onRug && sr() > 0.08) continue;
      if (!nearWall && sr() > 0.45) continue; // thicker along the walls and in the corners, swept in the middle
      const L = 0.07 + sr() * 0.16;
      es.set(0, sr() * 6.28, (sr() - 0.5) * 0.12);
      qs.setFromEuler(es);
      m4s.compose(new THREE.Vector3(x, F + 0.007 + sr() * 0.004, z), qs, new THREE.Vector3(L, 0.0055, 0.0055));
      straw.setMatrixAt(ns, m4s);
      straw.setColorAt(ns, cs.set(['#d8b45a', '#c9a24a', '#e3c77a', '#b8913f'][Math.floor(sr() * 4)]));
      ns++;
    }
    straw.count = ns;
    straw.instanceMatrix.needsUpdate = true;
    if (straw.instanceColor) straw.instanceColor.needsUpdate = true;
    straw.receiveShadow = true;
    mill.add(straw);
    // flour spills: soft white splashes by the millstones, the sacks and the bench
    const spillMat = new THREE.MeshStandardMaterial({ color: '#f4efe4', roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    for (const [sx, sz, sr0] of [[0.35, -1.6, 0.42], [-1.0, 0.95, 0.3], [2.9, -1.3, 0.36], [2.75, 1.4, 0.28], [2.3, 2.45, 0.4], [-3.3, -1.5, 0.3], [-0.2, -2.8, 0.34]] as [number, number, number][]) {
      const shp = new THREE.Shape();
      const n = 14;
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * Math.PI * 2;
        const rr = sr0 * (0.7 + 0.3 * Math.sin(a * 3 + sx * 5) + 0.12 * Math.sin(a * 7 + sz * 3));
        if (k === 0) shp.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else shp.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      const sg = new THREE.ShapeGeometry(shp, 2);
      sg.rotateX(-Math.PI / 2);
      const sp = new THREE.Mesh(sg, spillMat);
      sp.position.set(sx, F + 0.004, sz);
      sp.receiveShadow = true;
      mill.add(sp);
    }
  }
  const bannerTex = canvasTexture(512, 896, (c) => {
    // round 113: damask red with a lattice of gold fleurs, a double gold border, a jewelled crown and tassels
    const shape = () => {
      c.beginPath();
      c.moveTo(0, 0); c.lineTo(512, 0); c.lineTo(512, 820); c.lineTo(256, 720); c.lineTo(0, 820); c.closePath();
    };
    c.fillStyle = '#9c2a2a';
    shape();
    c.fill();
    c.save();
    shape();
    c.clip();
    // a darker damask lattice
    c.strokeStyle = 'rgba(110,24,28,0.7)';
    c.lineWidth = 3;
    for (let d = -900; d < 900; d += 64) {
      c.beginPath(); c.moveTo(d, 0); c.lineTo(d + 900, 900); c.stroke();
      c.beginPath(); c.moveTo(d + 900, 0); c.lineTo(d, 900); c.stroke();
    }
    // small gold fleurs in the lattice cells
    const fleur = (x: number, y: number, s: number) => {
      c.fillStyle = 'rgba(227,182,78,0.9)';
      c.beginPath(); c.ellipse(x, y - 6 * s, 3.2 * s, 7 * s, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(x - 6 * s, y - 2 * s, 2.6 * s, 5 * s, -0.7, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(x + 6 * s, y - 2 * s, 2.6 * s, 5 * s, 0.7, 0, Math.PI * 2); c.fill();
      c.fillRect(x - 6 * s, y + 2 * s, 12 * s, 2.5 * s);
    };
    for (let y = 32; y < 900; y += 64) for (let x = 32 + ((y / 64) % 2 ? 32 : 0); x < 512; x += 64) fleur(x, y, 1);
    c.restore();
    // a double gold border
    c.strokeStyle = '#d9ab4c';
    c.lineWidth = 16;
    c.beginPath();
    c.moveTo(30, 30); c.lineTo(482, 30); c.lineTo(482, 780); c.lineTo(256, 686); c.lineTo(30, 780); c.closePath();
    c.stroke();
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(58, 58); c.lineTo(454, 58); c.lineTo(454, 752); c.lineTo(256, 664); c.lineTo(58, 752); c.closePath();
    c.stroke();
    // the crown on a cream roundel
    c.fillStyle = '#e9d9b4';
    c.beginPath(); c.arc(256, 380, 150, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#d9ab4c'; c.lineWidth = 10;
    c.beginPath(); c.arc(256, 380, 150, 0, Math.PI * 2); c.stroke();
    c.fillStyle = '#e3b64e';
    c.beginPath();
    c.moveTo(150, 450); c.lineTo(150, 300); c.lineTo(203, 370); c.lineTo(256, 270); c.lineTo(309, 370); c.lineTo(362, 300); c.lineTo(362, 450); c.closePath();
    c.fill();
    c.fillRect(142, 458, 228, 32);
    c.strokeStyle = '#8a5a1e'; c.lineWidth = 4;
    c.beginPath();
    c.moveTo(150, 450); c.lineTo(150, 300); c.lineTo(203, 370); c.lineTo(256, 270); c.lineTo(309, 370); c.lineTo(362, 300); c.lineTo(362, 450); c.closePath();
    c.stroke();
    c.strokeRect(142, 458, 228, 32);
    for (const [x, y, col] of [[150, 296, '#c23a3a'], [256, 264, '#3a5ac2'], [362, 296, '#c23a3a'], [196, 474, '#3a8a5a'], [256, 474, '#c23a3a'], [316, 474, '#3a8a5a']] as [number, number, string][]) {
      c.fillStyle = col; c.beginPath(); c.arc(x, y, 11, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.arc(x - 3, y - 3, 3.5, 0, Math.PI * 2); c.fill();
    }
    // gold tassels on the two points
    for (const [x, y] of [[14, 822], [498, 822], [256, 722]] as [number, number][]) {
      c.fillStyle = '#d9ab4c';
      c.beginPath(); c.arc(x, y, 12, 0, Math.PI * 2); c.fill();
      for (let i = -3; i <= 3; i++) c.fillRect(x + i * 3.2 - 1, y + 8, 2.4, 46 - Math.abs(i) * 4);
    }
  });
  const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.85, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  const banner = (x: number, z: number, ry: number) => {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.4), bannerMat);
    b.position.set(x, F + 2.35, z);
    b.rotation.y = ry;
    mill.add(b);
    box(0.95, 0.05, 0.05, woodDark, mill, x, F + 3.08, z).rotation.y = ry;
  };
  banner(3.3, -3.56, 0);
  banner(4.56, 2.15, -Math.PI / 2);
  // round 69: the lantern room, the crane into the beams and the tally saw only cream brick and orange wood;
  // the reference's sets mix red, violet and blue. Two more of the king's banners on the north wall, either side of the ladder
  banner(2.2, -3.56, 0);
  banner(-0.5, -3.56, 0);
  // a ladder up the north wall, tools leaning beside it
  leaning(mill, 0.95, -3.05, -0.22, 0, (g) => {
    for (const sx of [-0.25, 0.25]) box(0.07, 3.0, 0.06, wood, g, sx, 1.5, 0);
    for (let k = 0; k < 8; k++) mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 8).rotateZ(Math.PI / 2), woodDark, g, 0, 0.3 + k * 0.36, 0);
  });
  leaning(mill, 1.9, -3.3, -0.14, 0.3, (g) => {
    mesh(handleG, wood, g, 0, 0, 0);
    box(0.24, 0.3, 0.02, iron, g, 0, 0.12, 0.02);
  });
  leaning(mill, 2.25, -3.35, -0.12, -0.2, (g) => {
    mesh(handleG, wood, g, 0, 0, 0);
    box(0.42, 0.04, 0.04, iron, g, 0, 1.4, 0);
    for (let k = 0; k < 6; k++) box(0.02, 0.12, 0.02, iron, g, -0.19 + k * 0.076, 1.34, 0.02);
  });
  leaning(mill, 2.6, -3.3, -0.1, 0.1, (g) => {
    mesh(handleG, wood, g, 0, 0, 0);
    mesh(new THREE.ConeGeometry(0.16, 0.42, 10, 1, true), burlap, g, 0, 0.2, 0).rotation.x = Math.PI;
  });
  // outside: barrels and crates by the front wall, a woodpile against the west wall
  barrel(mill, -2.65, 0, 4.5);
  barrel(mill, -3.3, 0, 4.62);
  crate(mill, -4.25, 0, 4.6, 0.6, 0.25);
  crate(mill, 4.35, 0, 4.55, 0.55, -0.3);
  const logG = new THREE.CylinderGeometry(0.1, 0.1, 0.9, 10).rotateZ(Math.PI / 2);
  for (let row = 0; row < 4; row++) {
    for (let k = 0; k < 9 - row; k++) {
      const lg = mesh(logG, k % 2 ? wood : woodDark, mill, -5.55, 0.1 + row * 0.18, 0.3 + (k + row * 0.5) * 0.21);
      lg.rotation.y = (RC() - 0.5) * 0.12;
    }
  }
  // the workbench with a pile of flour and a candle (the explainer's set)
  const benchPos = new THREE.Vector3(3.55, F, 0.9);
  // round 98: the top as four planks with gaps and nail heads (it was one smooth slab: the explainer's lower
  // half had nothing drawn on it; the reference's tables carry seams, grain and clutter)
  for (let k = 0; k < 4; k++) {
    box(0.236, 0.08 + (k % 2) * 0.006, 1.9 - (k === 2 ? 0.03 : 0), wood, mill, benchPos.x - 0.375 + k * 0.25, F + 0.95 + (k % 2) * 0.003, benchPos.z + (k === 2 ? 0.015 : 0));
    for (const nz of [-0.86, 0.86]) for (const nx of [-0.06, 0.06]) mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 8), iron, mill, benchPos.x - 0.375 + k * 0.25 + nx, F + 0.993 + (k % 2) * 0.006, benchPos.z + nz);
  }
  for (const [ox, oz] of [[-0.4, -0.85], [0.4, -0.85], [-0.4, 0.85], [0.4, 0.85]]) box(0.08, 0.95, 0.08, woodDark, mill, benchPos.x + ox, F + 0.47, benchPos.z + oz);
  // a cross rail between the legs, a shelf of sacks under the top
  box(0.06, 0.06, 1.7, woodDark, mill, benchPos.x - 0.4, F + 0.3, benchPos.z);
  box(0.06, 0.06, 1.7, woodDark, mill, benchPos.x + 0.4, F + 0.3, benchPos.z);
  {
    // grain spilled across the top, and a wooden scoop
    const kr = rng(98);
    const kern = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }), 90);
    const m4k = new THREE.Matrix4();
    const qk = new THREE.Quaternion();
    const ck = new THREE.Color();
    let nk = 0;
    while (nk < 90) {
      const kx = benchPos.x + (kr() - 0.5) * 0.9;
      const kz = benchPos.z + (kr() - 0.5) * 1.8;
      if (Math.hypot(kx - (benchPos.x - 0.05), kz - (benchPos.z - 0.3)) < 0.24 || Math.hypot(kx - (benchPos.x + 0.05), kz - (benchPos.z + 0.35)) < 0.15) continue;
      if (kr() > 0.35 + 0.65 * Math.exp(-Math.hypot(kx - benchPos.x, kz - (benchPos.z - 0.3)) * 2.2)) continue;
      qk.setFromAxisAngle(new THREE.Vector3(0, 1, 0), kr() * 6.28);
      m4k.compose(new THREE.Vector3(kx, F + 0.996, kz), qk, new THREE.Vector3(0.016, 0.008, 0.01));
      kern.setMatrixAt(nk, m4k);
      kern.setColorAt(nk, ck.set(['#c99a45', '#b8863a', '#ddb35e', '#a8763a'][Math.floor(kr() * 4)]));
      nk++;
    }
    kern.instanceMatrix.needsUpdate = true;
    if (kern.instanceColor) kern.instanceColor.needsUpdate = true;
    kern.castShadow = true;
    mill.add(kern);
    const scoop = new THREE.Group();
    const bowl = new THREE.LatheGeometry([new THREE.Vector2(0.001, 0), new THREE.Vector2(0.06, 0.008), new THREE.Vector2(0.085, 0.04), new THREE.Vector2(0.09, 0.07), new THREE.Vector2(0.084, 0.07), new THREE.Vector2(0.078, 0.042), new THREE.Vector2(0.054, 0.016), new THREE.Vector2(0.001, 0.01)], 20);
    mesh(bowl, wood, scoop, 0, 0, 0);
    const handle = mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.22, 8), woodDark, scoop, 0.15, 0.045, 0);
    handle.rotation.z = Math.PI / 2 - 0.15;
    mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 16), new THREE.MeshStandardMaterial({ color: '#fffdf8', roughness: 0.9 }), scoop, 0, 0.055, 0);
    scoop.position.set(benchPos.x - 0.2, F + 0.99, benchPos.z - 0.72);
    scoop.rotation.y = 0.6;
    mill.add(scoop);
  }
  // round 107: the explainer's pile was a smooth 40-sided cone floating 3 cm off the boards, the plainest thing at
  // the centre of six seconds of frame (detail 17 to 19 through 38.5 to 43 s). the reference's props carry drawn texture
  // (ref 1's dragon scales). A heaped pile now: slumped sides, a spread foot, lumps, bran specks and streaks
  // down the slope, sitting on the boards with a spill round it and a few clumps
  const pileTex = canvasTexture(512, 256, (c) => {
    const pr = rng(1071);
    c.fillStyle = '#fbf6ea';
    c.fillRect(0, 0, 512, 256);
    // soft shading bands round the heap
    for (let i = 0; i < 60; i++) {
      const x = pr() * 512, y = pr() * 256;
      const g = c.createRadialGradient(x, y, 0, x, y, 20 + pr() * 40);
      g.addColorStop(0, pr() < 0.4 ? 'rgba(232,222,200,0.4)' : 'rgba(255,255,252,0.6)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(x - 60, y - 60, 120, 120);
    }
    // streaks down the slope (v runs up the heap)
    for (let i = 0; i < 140; i++) {
      const x = pr() * 512, y0 = 30 + pr() * 200, len = 20 + pr() * 60;
      c.strokeStyle = pr() < 0.45 ? 'rgba(214,200,172,0.45)' : 'rgba(255,255,255,0.85)';
      c.lineWidth = 1 + pr() * 1.6;
      c.beginPath();
      c.moveTo(x, y0);
      c.quadraticCurveTo(x + (pr() - 0.5) * 8, y0 - len / 2, x + (pr() - 0.5) * 6, y0 - len);
      c.stroke();
    }
    // round 125: drawn relief. At full size the heap read as one soft gradient (detail 21 through the explainer):
    // the reference's props carry texture you can see from across the room. Slump terraces down the slope, each a dark
    // crescent with a lit lip above it, and bolder streaks between them
    for (let i = 0; i < 70; i++) {
      const x = pr() * 512, y = 20 + pr() * 220, w = 14 + pr() * 30, h = 3 + pr() * 5;
      c.strokeStyle = 'rgba(150,116,74,0.78)';
      c.lineWidth = 1.6 + pr() * 1.4;
      c.beginPath();
      c.moveTo(x - w / 2, y);
      c.quadraticCurveTo(x, y + h, x + w / 2, y);
      c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(x - w / 2 + 2, y - 2.2);
      c.quadraticCurveTo(x, y + h - 2.2, x + w / 2 - 2, y - 2.2);
      c.stroke();
    }
    for (let i = 0; i < 90; i++) {
      const x = pr() * 512, y0 = 40 + pr() * 200, len = 30 + pr() * 70;
      c.strokeStyle = 'rgba(160,128,88,0.6)';
      c.lineWidth = 1.2 + pr() * 1.2;
      c.beginPath();
      c.moveTo(x, y0);
      c.quadraticCurveTo(x + (pr() - 0.5) * 10, y0 - len / 2, x + (pr() - 0.5) * 8, y0 - len);
      c.stroke();
    }
    // bran specks
    for (let i = 0; i < 320; i++) {
      const x = pr() * 512, y = pr() * 256, r = 0.5 + pr() * 1.2;
      c.fillStyle = pr() < 0.7 ? 'rgba(186,156,116,0.6)' : 'rgba(150,118,84,0.65)';
      c.beginPath();
      c.ellipse(x, y, r, r * (0.6 + pr() * 0.6), pr() * 3, 0, Math.PI * 2);
      c.fill();
    }
  });
  pileTex.wrapS = THREE.RepeatWrapping;
  const flourMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: pileTex, roughness: 0.9 });
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24; // 0 at the foot, 1 at the top
    // a slumped heap: steep in the middle, a spread foot, a rounded crown
    const r = 0.235 * Math.pow(1 - u, 1.25) * (1 + 0.12 * Math.exp(-u * 10)) + 0.0005;
    prof.push(new THREE.Vector2(r, 0.18 * Math.sin((u * Math.PI) / 2) ** 0.85));
  }
  const pileG = new THREE.LatheGeometry(prof, 64);
  {
    // lumps: push the surface in and out with a few low bumps, more at the foot
    const pa = pileG.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      const a = Math.atan2(z, x);
      const k = 1 + 0.07 * Math.sin(a * 5 + 1.3) * (1 - y / 0.2) + 0.05 * Math.sin(a * 11 + y * 40) + 0.03 * Math.sin(a * 23 - y * 70);
      pa.setXYZ(i, x * k, y, z * k);
    }
    pileG.computeVertexNormals();
  }
  const pile = mesh(pileG, flourMat, mill, benchPos.x - 0.05, F + 0.993, benchPos.z - 0.3);
  {
    // the spill round the foot (colour only: a dusting draws no outline) and a few clumps that do
    const pr = rng(1072);
    const sh = new THREE.Shape();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const r = 0.3 + 0.05 * Math.sin(a * 3 + 0.4) + 0.035 * Math.sin(a * 7 + 2) + (a > 4 && a < 5.4 ? 0.12 * Math.sin(((a - 4) / 1.4) * Math.PI) : 0);
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) sh.moveTo(x, y);
      else sh.lineTo(x, y);
    }
    const spillTex = canvasTexture(256, 256, (c) => {
      const g = c.createRadialGradient(128, 128, 30, 128, 128, 128);
      g.addColorStop(0, 'rgba(255,253,246,0.95)');
      g.addColorStop(0.6, 'rgba(255,252,242,0.6)');
      g.addColorStop(1, 'rgba(255,252,242,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 260; i++) {
        c.fillStyle = 'rgba(255,255,255,0.7)';
        const a = pr() * 6.28, r = 60 + pr() * 66;
        c.beginPath();
        c.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 0.8 + pr() * 1.8, 0, Math.PI * 2);
        c.fill();
      }
    });
    const spillG = new THREE.ShapeGeometry(sh, 40);
    {
      // UVs from position: the shape spans about +-0.42
      const pa = spillG.attributes.position as THREE.BufferAttribute;
      const uv = spillG.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pa.count; i++) uv.setXY(i, 0.5 + pa.getX(i) / 0.84, 0.5 + pa.getY(i) / 0.84);
    }
    const spill = mesh(spillG, new THREE.MeshStandardMaterial({ map: spillTex, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), mill, benchPos.x - 0.05, F + 0.997, benchPos.z - 0.3);
    spill.rotation.x = -Math.PI / 2;
    spill.layers.set(1);
    spill.receiveShadow = true;
    const clumps = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#fbf6ea', roughness: 1 }), 9);
    const tmp = new THREE.Object3D();
    for (let i = 0; i < 9; i++) {
      const a = pr() * Math.PI * 2, r = 0.25 + pr() * 0.12, s = 0.006 + pr() * 0.007;
      tmp.position.set(benchPos.x - 0.05 + Math.cos(a) * r, F + 0.994 + s * 0.5, benchPos.z - 0.3 + Math.sin(a) * r);
      tmp.scale.set(s * 1.4, s * 0.6, s * 1.1);
      tmp.rotation.set(0, pr() * 6, 0);
      tmp.updateMatrix();
      clumps.setMatrixAt(i, tmp.matrix);
    }
    clumps.instanceMatrix.needsUpdate = true;
    clumps.computeBoundingSphere();
    clumps.castShadow = true;
    mill.add(clumps);
  }
  const candle = new THREE.Group();
  candle.position.set(benchPos.x + 0.05, F + 0.99, benchPos.z + 0.35);
  mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 16), new THREE.MeshStandardMaterial({ color: '#efe6cc', roughness: 0.6 }), candle, 0, 0.11, 0);
  mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.03, 20), iron, candle, 0, 0.01, 0);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3.2, 1.0) }));
  flame.scale.set(1, 2.2, 1);
  flame.position.y = 0.28;
  flame.layers.set(1);
  candle.add(flame);
  mill.add(candle);
  // the tally board on the south wall, inside
  const boardTex = tallyTexture(388, 0);
  for (let i = 0; i < 320; i++) R(); // the two old tally textures drew their smudges from R: keep the rest of the world as it was
  const board = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.85 });
  const bm = mesh(new THREE.PlaneGeometry(1.8, 1.125), board, mill, 1.9, F + 2.0, d / 2 - t - 0.02);
  bm.rotation.y = Math.PI;

  // lanterns: 10 on the three beams (the owner's first lot), 50 more on beams, posts, rafters and walls,
  // and Mole's own, unlit, on a hook by his seat (index 60)
  const hooks: Hook[] = [];
  const beamX = [-3.6, -1.8, 0, 1.8, 3.6];
  for (let k = 0; k < 10; k++) {
    const bz = beamZ[k % 3];
    hooks.push({ pos: new THREE.Vector3(beamX[(k * 2) % 5] + (k % 3) * 0.3, 3.6, bz), chain: 0.35 + (k % 2) * 0.12 });
  }
  const r2 = rng(5);
  while (hooks.length < 60) {
    const kind = r2();
    if (kind < 0.55) {
      hooks.push({ pos: new THREE.Vector3((r2() - 0.5) * (w - 1.4), 3.6, beamZ[Math.floor(r2() * 3)]), chain: 0.2 + r2() * 0.5 });
    } else if (kind < 0.85) {
      hooks.push({ pos: new THREE.Vector3((r2() - 0.5) * (w - 1.6), h - 0.4, (r2() - 0.5) * (d - 1.6)), chain: 0.5 + r2() * 1.4 });
    } else {
      const sx = r2() < 0.5 ? -1 : 1;
      hooks.push({ pos: new THREE.Vector3(sx * (w / 2 - t - 0.25), 2.9, (r2() - 0.5) * (d - 2)), chain: 0.15 });
    }
  }
  // Mole's lantern hangs from a post beside his seat, just above his head, so the hook can frame him and it
  hooks.push({ pos: new THREE.Vector3(-3.45, 2.42, 2.35), chain: 0.15 });
  box(0.16, 3.25, 0.16, woodDark, mill, -3.78, F + 1.62, 2.35);
  box(0.4, 0.08, 0.08, woodDark, mill, -3.6, 2.46, 2.35);
  const lanterns = new Lanterns(hooks, mill);
  // practical lights for the lanterns: a grid of point lights whose strength follows the lit lanterns near them
  const lampLights: THREE.PointLight[] = [];
  for (const lx of [-3, 0, 3])
    for (const lz of [-2, 1.6]) {
      const L = new THREE.PointLight('#ffb366', 0, 0, 2);
      L.position.set(lx, 3.0, lz);
      mill.add(L);
      lampLights.push(L);
    }
  // light shafts: moonlight through the windows facing the moon (north and west)
  const shaftMat = new THREE.ShaderMaterial({
    uniforms: { uI: { value: 1 }, uCol: { value: new THREE.Color('#9fb4ff') }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vW = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uI; uniform vec3 uCol; uniform float uTime; varying vec2 vUv; varying vec3 vW;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
      void main(){
        float along = vUv.y;           // 1 at the window, 0 at the far end
        float across = abs(vUv.x - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.6, across) * smoothstep(0.0, 0.5, along) * (0.55 + 0.45 * along);
        float n = 0.75 + 0.25 * sin(vW.x * 3.1 + vW.z * 2.3 + uTime * 0.6) * sin(vW.y * 4.0 - uTime * 0.4);
        gl_FragColor = vec4(uCol * a * n * uI * 0.16, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const shafts: THREE.Mesh[] = [];
  const into = MOON_DIR.clone().negate(); // the light's travel
  for (const r of winRects) {
    if (r.normal.dot(MOON_DIR) < 0.2) continue;
    // a slab: from the window, along the light, 6 m long, crossed twice for volume
    for (const cross of [0, 1]) {
      const len = 6.5;
      const g = new THREE.PlaneGeometry(cross ? r.h : r.w, len);
      g.translate(0, -len / 2, 0);
      const m = new THREE.Mesh(g, shaftMat);
      m.position.copy(r.center).addScaledVector(r.normal, -t);
      // orient: local -y along the light's travel; local x across the window
      const yAxis = into.clone().negate();
      const across = new THREE.Vector3(0, 1, 0).cross(r.normal).normalize();
      const xAxis = cross ? across.clone().cross(yAxis).normalize() : across.clone().addScaledVector(yAxis, -across.dot(yAxis)).normalize();
      const zAxis = xAxis.clone().cross(yAxis).normalize();
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
      m.layers.set(1);
      m.frustumCulled = false;
      (r.center.y > low ? millTop : mill).add(m);
      shafts.push(m);
    }
  }

  // ---------------- the waterwheel, on the river side
  const wheel = waterwheel(2.5, 1.2, wood, iron);
  wheel.position.set(msx, 1.25, -d / 2 - 1.15);
  root.add(wheel);
  // the wheel's support and a sluice
  box(0.3, 2.6, 0.3, woodDark, root, msx - 1.6, 0.4, -d / 2 - 1.15);
  box(0.3, 2.6, 0.3, woodDark, root, msx + 1.6, 0.4, -d / 2 - 1.15);

  // ---------------- the snowy ground, cut by the river
  const groundG = new THREE.PlaneGeometry(420, 420, 260, 260);
  groundG.rotateX(-Math.PI / 2);
  const gp = groundG.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i);
    const z = gp.getZ(i);
    const nearMill = Math.max(Math.abs(x) - w / 2 - 1.5, Math.abs(z - 0.5) - d / 2 - 1.5) < 0 ? 1 : 0;
    const nearRival = Math.max(Math.abs(x - RIVAL.x) - 6, Math.abs(z - RIVAL.z) - 5) < 0 ? 1 : 0;
    let y = 0.18 * Math.sin(x * 0.7 + z * 0.3) * Math.sin(z * 0.9 - x * 0.2) + 0.12 * Math.sin(x * 1.9 + 1.3) * Math.sin(z * 2.3);
    y *= 1 - Math.max(nearMill, nearRival) * 0.9;
    // the river channel
    const inRiver = smoothstep(RIVER.south + 0.3, RIVER.south - 0.5, z) * smoothstep(RIVER.north - 1.2, RIVER.north + 0.4, z);
    y = y * (1 - inRiver) - 1.6 * inRiver;
    // distant hills
    const far = Math.hypot(x * 0.6, z + 20);
    y += smoothstep(45, 120, far) * (8 + 6 * Math.sin(x * 0.03) * Math.sin(z * 0.05 + 1));
    gp.setY(i, y);
  }
  groundG.computeVertexNormals();
  const snowMap = snowTexture();
  snowMap.repeat.set(70, 70);
  const snowMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: snowMap, roughness: 0.62, metalness: 0, bumpMap: snowMap, bumpScale: 0.6 });
  const ground = mesh(groundG, snowMat, root, 0, 0, 0, false);
  ground.receiveShadow = true;

  // ---------------- round 97: the yard's clutter. the reference's grounds are never plain: ballast, gravel, grass tufts,
  // flowers and rugs fill every floor (12 of 12 sampled frames). Ours were flat snow (the ending's bottom half,
  // the miller in the snow). Pebbles poking through, straw tufts, snow lumps, twigs and a trodden path.
  const groundAt = (x: number, z: number) => {
    const nm = Math.max(Math.abs(x) - w / 2 - 1.5, Math.abs(z - 0.5) - d / 2 - 1.5) < 0 ? 1 : 0;
    return (0.18 * Math.sin(x * 0.7 + z * 0.3) * Math.sin(z * 0.9 - x * 0.2) + 0.12 * Math.sin(x * 1.9 + 1.3) * Math.sin(z * 2.3)) * (1 - nm * 0.9);
  };
  const keepClear: [number, number, number][] = [[0.7, 6.5, 0.7], [1.6, 10.4, 0.55], [3.75, 15.2, 0.55]];
  // round 101: round the mill's east and west sides too (the explainer's window and the flights look out there)
  const inYard = (x: number, z: number) =>
    x > -14 && x < 14 && z > -4.6 && z < 26 && (z > d / 2 + 0.85 || Math.abs(x) > w / 2 + 0.85) && !(z < -3.6 && Math.abs(x + 1.4) < 3.2);
  const yardOk = (x: number, z: number) => inYard(x, z) && !keepClear.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r);
  // the path: from the door south to the village, a soft S
  const pathX = (z: number) => 0.6 + 1.1 * Math.sin((z - 4.5) * 0.16) + 0.04 * (z - 4.5);
  const onPath = (x: number, z: number) => Math.abs(x - pathX(z)) < 0.85;
  {
    const segs = 90;
    const pg = new THREE.PlaneGeometry(1, 1, 6, segs);
    const pp = pg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pp.count; i++) {
      const u = pp.getX(i); // -0.5..0.5 across
      const v = pp.getY(i) + 0.5; // 0..1 along
      const z = d / 2 + 0.55 + v * 21;
      const half = 0.72 + 0.12 * Math.sin(z * 1.3) + 0.08 * Math.sin(z * 3.1 + 1);
      const x = pathX(z) - u * 2 * half; // minus: keeps the winding facing up
      pp.setXYZ(i, x, groundAt(x, z) + 0.012, z);
    }
    pg.computeVertexNormals();
    const pathTex = canvasTexture(256, 1024, (c) => {
      const pr = rng(977);
      c.fillStyle = '#8f7360'; // round 97b: lighter packed earth (the first read as a dug pit)
      c.fillRect(0, 0, 256, 1024);
      // two wheel ruts, darker and wet
      for (const rx of [78, 178]) {
        const g = c.createLinearGradient(rx - 22, 0, rx + 22, 0);
        g.addColorStop(0, 'rgba(60,40,32,0)');
        g.addColorStop(0.5, 'rgba(92,68,54,0.4)');
        g.addColorStop(1, 'rgba(60,40,32,0)');
        c.fillStyle = g;
        c.fillRect(rx - 22, 0, 44, 1024);
      }
      // packed snow at the edges, fading in
      const e = c.createLinearGradient(0, 0, 256, 0);
      e.addColorStop(0, 'rgba(236,236,246,1)');
      e.addColorStop(0.24, 'rgba(236,236,246,0)');
      e.addColorStop(0.76, 'rgba(236,236,246,0)');
      e.addColorStop(1, 'rgba(236,236,246,1)');
      c.fillStyle = e;
      c.fillRect(0, 0, 256, 1024);
      // snow patches and grit
      for (let k = 0; k < 220; k++) {
        c.fillStyle = `rgba(240,240,248,${0.35 + pr() * 0.5})`;
        c.beginPath();
        c.ellipse(pr() * 256, pr() * 1024, 6 + pr() * 16, 3 + pr() * 9, pr() * 3, 0, Math.PI * 2);
        c.fill();
      }
      for (let k = 0; k < 900; k++) {
        const t = pr();
        c.fillStyle = t < 0.3 ? '#5e4a40' : t < 0.65 ? '#a88d78' : t < 0.8 ? '#9a6a5c' : '#d3c4ab';
        c.beginPath();
        c.arc(pr() * 256, pr() * 1024, 1 + pr() * 2.6, 0, Math.PI * 2);
        c.fill();
      }
    });
    pathTex.colorSpace = THREE.SRGBColorSpace;
    const path = mesh(pg, new THREE.MeshStandardMaterial({ map: pathTex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), root, 0, 0, 0, false);
    path.receiveShadow = true;
  }
  {
    const cr = rng(97);
    const m4c = new THREE.Matrix4();
    const qc = new THREE.Quaternion();
    const eu = new THREE.Euler();
    const col = new THREE.Color();
    const place = (n: number, ok: (x: number, z: number) => boolean, each: (x: number, z: number, k: number) => void) => {
      let k = 0;
      let tries = 0;
      while (k < n && tries < n * 30) {
        tries++;
        const x = -14 + cr() * 28;
        const z = -4.6 + cr() * 30.6;
        if (!ok(x, z)) continue;
        each(x, z, k++);
      }
      return k;
    };
    // pebbles: multicoloured like the reference's ballast, thick on the path, scattered on the snow
    const pebG = new THREE.IcosahedronGeometry(1, 1);
    const nPeb = 2400;
    const pebbles = new THREE.InstancedMesh(pebG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }), nPeb);
    const pebCols = ['#8d8a86', '#6f6a66', '#a39383', '#7b6a5a', '#b4a58e', '#5e5a5a', '#9a8670', '#8e7068', '#c4b8a4'];
    const nP = place(nPeb, (x, z) => yardOk(x, z) && (onPath(x, z) ? cr() < 0.9 : cr() < 0.22), (x, z, k) => {
      const r = onPath(x, z) ? 0.025 + cr() * 0.05 : 0.04 + cr() * 0.09;
      qc.setFromEuler(eu.set(cr() * 0.6, cr() * 6.28, cr() * 0.6));
      m4c.compose(new THREE.Vector3(x, groundAt(x, z) - r * 0.25, z), qc, new THREE.Vector3(r * (0.9 + cr() * 0.5), r * (0.45 + cr() * 0.25), r * (0.8 + cr() * 0.4)));
      pebbles.setMatrixAt(k, m4c);
      pebbles.setColorAt(k, col.set(pebCols[Math.floor(cr() * pebCols.length)]));
    });
    pebbles.count = nP;
    // straw tufts poking through the snow
    const blades: THREE.BufferGeometry[] = [];
    for (let b = 0; b < 7; b++) {
      const a = (b / 7) * Math.PI * 2;
      const hb = 0.7 + 0.3 * Math.sin(b * 2.3);
      const g = new THREE.ConeGeometry(0.035, hb, 3);
      g.translate(0, hb / 2, 0);
      g.rotateZ(0.35 * Math.cos(a));
      g.rotateX(0.35 * Math.sin(a));
      g.translate(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05);
      blades.push(g);
    }
    const tuftG = mergeGeos(blades);
    const nTuft = 600;
    const tufts = new THREE.InstancedMesh(tuftG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), nTuft);
    const tuftCols = ['#b89a5a', '#9c8048', '#c7ad6c', '#8a7a46', '#a89a5c'];
    const nTu = place(nTuft, (x, z) => yardOk(x, z) && !onPath(x, z) && Math.abs(x - pathX(z)) < 14 && cr() < 0.6, (x, z, k) => {
      const s = 0.16 + cr() * 0.16;
      qc.setFromEuler(eu.set(0, cr() * 6.28, 0));
      m4c.compose(new THREE.Vector3(x, groundAt(x, z) - 0.02, z), qc, new THREE.Vector3(s * 1.2, s, s * 1.2));
      tufts.setMatrixAt(k, m4c);
      tufts.setColorAt(k, col.set(tuftCols[Math.floor(cr() * tuftCols.length)]));
    });
    tufts.count = nTu;
    // snow lumps: soft drifts with an outline
    const lumpG = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2);
    const nLump = 220;
    const lumps = new THREE.InstancedMesh(lumpG, snowMat, nLump);
    const nL = place(nLump, (x, z) => yardOk(x, z) && !onPath(x, z), (x, z, k) => {
      const r = 0.18 + cr() * 0.35;
      qc.setFromEuler(eu.set(0, cr() * 6.28, 0));
      m4c.compose(new THREE.Vector3(x, groundAt(x, z) - 0.03, z), qc, new THREE.Vector3(r * (1 + cr() * 0.6), r * (0.28 + cr() * 0.2), r));
      lumps.setMatrixAt(k, m4c);
    });
    lumps.count = nL;
    // twigs and sticks
    const twigG = new THREE.CylinderGeometry(0.5, 0.5, 1, 5);
    twigG.rotateZ(Math.PI / 2);
    const nTwig = 170;
    const twigs = new THREE.InstancedMesh(twigG, woodDark, nTwig);
    const nTw = place(nTwig, (x, z) => yardOk(x, z) && cr() < 0.5, (x, z, k) => {
      const L = 0.18 + cr() * 0.4;
      qc.setFromEuler(eu.set(0, cr() * 6.28, (cr() - 0.5) * 0.3));
      m4c.compose(new THREE.Vector3(x, groundAt(x, z) + 0.006, z), qc, new THREE.Vector3(L, 0.022 + cr() * 0.02, 0.022 + cr() * 0.02));
      twigs.setMatrixAt(k, m4c);
    });
    twigs.count = nTw;
    for (const im of [pebbles, tufts, lumps, twigs]) {
      im.castShadow = im !== lumps;
      im.receiveShadow = true;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      root.add(im);
    }
  }
  {
    // round 105: footprints. the reference's grounds tell you who passed (ruts, trodden grass); ours were untouched snow.
    // Mole's trail from the door to where he stands at the end and on into the yard, a worker's to the cart.
    const ptex = canvasTexture(64, 128, (c) => {
      const g = c.createRadialGradient(32, 70, 4, 32, 64, 34);
      g.addColorStop(0, 'rgba(120,136,196,0.75)');
      g.addColorStop(0.7, 'rgba(150,165,215,0.45)');
      g.addColorStop(1, 'rgba(170,185,225,0)');
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(32, 72, 22, 50, 0, 0, Math.PI * 2);
      c.fill();
      // the heel, a separate dent
      c.fillStyle = 'rgba(118,132,192,0.6)';
      c.beginPath();
      c.ellipse(32, 26, 15, 16, 0, 0, Math.PI * 2);
      c.fill();
      // a lit lip on the far side
      c.strokeStyle = 'rgba(255,255,255,0.7)';
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(32, 72, 24, 52, 0, Math.PI * 1.05, Math.PI * 1.95);
      c.stroke();
    });
    ptex.colorSpace = THREE.SRGBColorSpace;
    const trails: THREE.Vector2[][] = [
      [new THREE.Vector2(0.4, 4.6), new THREE.Vector2(0.9, 7.6), new THREE.Vector2(1.6, 10.2), new THREE.Vector2(2.5, 12.6), new THREE.Vector2(3.7, 15.0)],
      [new THREE.Vector2(-0.2, 4.6), new THREE.Vector2(-1.8, 8.5), new THREE.Vector2(-3.4, 12.2), new THREE.Vector2(-4.3, 14.8)],
    ];
    const mats: THREE.Matrix4[] = [];
    const tmp = new THREE.Object3D();
    const pr = rng(1051);
    for (const pts of trails) {
      const curve = new THREE.SplineCurve(pts);
      const len = curve.getLength();
      const n = Math.floor(len / 0.34);
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n;
        const p = curve.getPointAt(u);
        const tg = curve.getTangentAt(u);
        const side = i % 2 ? 1 : -1;
        const x = p.x - tg.y * 0.1 * side + (pr() - 0.5) * 0.03;
        const z = p.y + tg.x * 0.1 * side + (pr() - 0.5) * 0.03;
        if (onPath(x, z)) continue;
        tmp.position.set(x, groundAt(x, z) + 0.006, z);
        tmp.rotation.set(-Math.PI / 2, 0, Math.atan2(tg.x, tg.y) + (pr() - 0.5) * 0.25);
        tmp.scale.set(0.12, 0.27, 1);
        tmp.updateMatrix();
        mats.push(tmp.matrix.clone());
      }
    }
    const prints = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({ map: ptex, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      mats.length,
    );
    mats.forEach((m, i) => prints.setMatrixAt(i, m));
    prints.instanceMatrix.needsUpdate = true;
    prints.computeBoundingSphere();
    prints.receiveShadow = true;
    prints.layers.set(1); // colour only: the ink pass draws no outline round a dent
    root.add(prints);
  }
  // snow on the roofs: a white shell over the tiles' top half
  const roofSnow = roof(w + 0.1, d - 0.5, rise - 0.05, new THREE.MeshStandardMaterial({ color: '#eef3fb', roughness: 0.7, map: snowMap }));
  roofSnow.position.y = h + 0.1 + 0.16;
  millTop.add(roofSnow);

  // the river: dark glossy water with a moving ripple normal map
  const waterNormal = canvasTexture(
    512,
    512,
    (c) => {
      const img = c.createImageData(512, 512);
      for (let y = 0; y < 512; y++)
        for (let x = 0; x < 512; x++) {
          const u = (x / 512) * Math.PI * 2;
          const v = (y / 512) * Math.PI * 2;
          const dx = 0.5 * Math.cos(u * 3 + Math.sin(v * 2)) + 0.3 * Math.cos(u * 7 + v * 2) + 0.2 * Math.cos(u * 11 - v * 5);
          const dy = 0.5 * Math.cos(v * 4 + Math.sin(u * 3)) + 0.3 * Math.cos(v * 9 - u * 2) + 0.2 * Math.cos(v * 13 + u * 4);
          const k = (y * 512 + x) * 4;
          img.data[k] = 128 + dx * 60;
          img.data[k + 1] = 128 + dy * 60;
          img.data[k + 2] = 255;
          img.data[k + 3] = 255;
        }
      c.putImageData(img, 0, 0);
    },
    [24, 6],
  );
  waterNormal.colorSpace = THREE.NoColorSpace;
  const water = new THREE.MeshStandardMaterial({ color: '#0b1730', roughness: 0.09, metalness: 0.1, normalMap: waterNormal, normalScale: new THREE.Vector2(0.35, 0.35) });
  // round 117: the moon's glint on the river blew out to a white smear with a halo (8.5 to 9 s, the brightest thing
  // in the wide, over the mill). the reference's water at night carries a silver path, not glare: the moon's direct highlight
  // is soft-capped here so the ripples stay drawn in it; the sky's reflection (the env map) is untouched
  water.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <lights_fragment_end>',
      '#include <lights_fragment_end>' + String.fromCharCode(10) + '  reflectedLight.directSpecular = 1.8 * (vec3(1.0) - exp(-reflectedLight.directSpecular / 1.8));',
    );
  };
  water.customProgramCacheKey = () => 'water-r117';
  const wg = new THREE.PlaneGeometry(420, RIVER.south - RIVER.north + 2.4, 1, 1);
  wg.rotateX(-Math.PI / 2);
  const wm = mesh(wg, water, root, 0, RIVER.y, (RIVER.north + RIVER.south) / 2, false);
  wm.receiveShadow = false;
  // reflection streaks of the lit windows on the water (additive, shimmering, toward the camera)
  const streakMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color(5, 2.6, 0.9) }, uI: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uCol; uniform float uI; varying vec2 vUv;
      void main(){
        float across = abs(vUv.x - 0.5) * 2.0;
        float bands = 0.5 + 0.5 * sin(vUv.y * 90.0 + uTime * 6.0 + sin(vUv.y * 23.0 - uTime * 3.0) * 2.0);
        float a = smoothstep(1.0, 0.2, across + bands * 0.5) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
        gl_FragColor = vec4(uCol * a * uI * 0.35, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const streaks: THREE.Mesh[] = [];

  // ---------------- the rival mill across the river, glowing like a lighthouse
  const rival = new THREE.Group();
  rival.position.copy(RIVAL);
  root.add(rival);
  const rw = 9;
  const rd = 7;
  const rh = 6;
  const rStone = paint('stone', { base: '#a89f92', seed: 31, grime: 0.3, bump: 2.0, scale: 0.72 }); // round 103
  box(rw, rh, rd, rStone, rival, 0, rh / 2, 0);
  const rRoof = roof(rw, rd, 3.0, paint('tiles', { base: '#3e4a5c', seed: 32, rotate: true, grime: 0 }));
  rRoof.position.y = rh + 0.1;
  rival.add(rRoof);
  const rSnow = roof(rw + 0.1, rd - 0.5, 2.95, new THREE.MeshStandardMaterial({ color: '#eef3fb', roughness: 0.7, map: snowMap }));
  rSnow.position.y = rh + 0.1 + 0.16;
  rival.add(rSnow);
  const rivalGlass = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.45, 0.55), map: interiorTex() }); // round 86
  let rK = 1;
  const rivalWinPts: THREE.Vector3[] = [];
  for (const row of [1.6, 4.3])
    for (const cx of [-3.2, -1.1, 1.1, 3.2]) {
      const g = new THREE.Mesh(interiorUV(new THREE.PlaneGeometry(1.1, 1.3), rK++), rivalGlass);
      g.position.set(cx, row, rd / 2 + 0.02);
      rival.add(g);
      box(1.35, 0.12, 0.2, wood, rival, cx, row - 0.72, rd / 2 + 0.08);
      const bars = new THREE.Group();
      box(0.06, 1.3, 0.04, woodDark, bars, 0, 0, 0);
      box(1.1, 0.06, 0.04, woodDark, bars, 0, 0, 0);
      bars.position.set(cx, row, rd / 2 + 0.05);
      rival.add(bars);
      rivalWinPts.push(new THREE.Vector3(cx, row, rd / 2).add(RIVAL));
    }
  for (const cz of [-1.5, 1.5]) {
    const g = new THREE.Mesh(interiorUV(new THREE.PlaneGeometry(1.1, 1.3), rK++), rivalGlass);
    g.position.set(rw / 2 + 0.02, 3.0, cz);
    g.rotation.y = Math.PI / 2;
    rival.add(g);
  }
  const rivalWheel = waterwheel(2.2, 1.0, wood, iron);
  rivalWheel.position.set(2.0, 0.9, rd / 2 + 0.9);
  rival.add(rivalWheel);
  // round 45: the rival was a stone box with holes, and the flight across the river ends on its front. the reference's
  // buildings are storybook: a silhouette with a tower, framed windows, coloured shutters, a pennant, icicles
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (let k = 0; k < 8; k++) {
      const big = k % 2 === 0;
      box(big ? 0.7 : 0.48, 0.52, big ? 0.48 : 0.7, rStone, rival, sx * (rw / 2 + 0.04) - sx * (big ? 0.28 : 0.2), 0.35 + k * 0.72, sz * (rd / 2 + 0.04) - sz * (big ? 0.2 : 0.28));
    }
  }
  box(rw + 0.16, 0.2, 0.18, woodDark, rival, 0, 3.0, rd / 2 + 0.03);
  box(0.18, 0.2, rd + 0.16, woodDark, rival, -rw / 2 - 0.03, 3.0, 0);
  box(rw + 0.16, 0.22, 0.2, woodDark, rival, 0, rh, rd / 2 + 0.03);
  const shutterMat = new THREE.MeshStandardMaterial({ color: '#2c6f6a', roughness: 0.8 }); // teal: reads against the warm stone
  for (const row of [1.6, 4.3])
    for (const cx of [-3.2, -1.1, 1.1, 3.2]) {
      box(1.35, 0.14, 0.2, woodDark, rival, cx, row + 0.72, rd / 2 + 0.08);
      for (const s of [-1, 1]) {
        box(0.09, 1.3, 0.12, woodDark, rival, cx + s * 0.6, row, rd / 2 + 0.06);
        const sh = box(0.44, 1.32, 0.05, shutterMat, rival, cx + s * 0.86, row, rd / 2 + 0.14);
        sh.rotation.y = s * 0.3;
      }
    }
  // the tower: a round silo on the west end with a cone roof, a lit window and a red pennant
  const tower = new THREE.Group();
  tower.position.set(-rw / 2 - 1.1, 0, -0.6);
  rival.add(tower);
  mesh(new THREE.CylinderGeometry(1.5, 1.6, 8.4, 24), rStone, tower, 0, 4.2, 0);
  for (const yy of [3.0, 6.0]) mesh(new THREE.CylinderGeometry(1.58, 1.58, 0.2, 24), woodDark, tower, 0, yy, 0);
  mesh(new THREE.ConeGeometry(1.95, 2.8, 24), rRoof.material as THREE.Material, tower, 0, 8.4 + 1.4, 0);
  mesh(new THREE.ConeGeometry(1.25, 1.8, 24), new THREE.MeshStandardMaterial({ color: '#eef3fb', roughness: 0.7, map: snowMap }), tower, 0, 8.4 + 2.8 - 0.9 + 0.06, 0);
  const tw = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.0), rivalGlass);
  tw.position.set(0.55, 7.0, 1.45);
  tw.rotation.y = 0.36;
  tower.add(tw);
  box(0.06, 1.6, 0.06, iron, tower, 0, 8.4 + 2.8 + 0.7, 0);
  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0);
  flagShape.lineTo(1.0, -0.22);
  flagShape.lineTo(0, -0.45);
  flagShape.closePath();
  const flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), new THREE.MeshStandardMaterial({ color: '#b3302c', roughness: 0.8, side: THREE.DoubleSide }));
  flag.position.set(0.03, 8.4 + 2.8 + 1.45, 0);
  flag.rotation.y = -0.5;
  tower.add(flag);
  // a chimney on the main roof
  box(0.7, 2.0, 0.7, rStone, rival, 2.6, rh + 2.0, -1.0);
  // icicles along both mills' eaves
  const iceMat = new THREE.MeshStandardMaterial({ color: '#e3eefa', roughness: 0.25, metalness: 0, emissive: new THREE.Color('#5a6f96'), emissiveIntensity: 0.25 });
  const iceGeo = new THREE.ConeGeometry(1, 1, 6);
  iceGeo.rotateX(Math.PI);
  const icicles = (parent: THREE.Object3D, x0: number, x1: number, y: number, z: number, maxLen: number, seed: number, skip?: [number, number]) => {
    const rr = rng(seed);
    for (let x = x0; x <= x1; x += 0.28 + rr() * 0.22) {
      if (skip && x > skip[0] && x < skip[1]) continue;
      const len = 0.12 + rr() * rr() * maxLen;
      const ic = new THREE.Mesh(iceGeo, iceMat);
      ic.scale.set(0.035 + rr() * 0.03, len, 0.035 + rr() * 0.03);
      ic.position.set(x, y - len / 2, z);
      parent.add(ic);
    }
  };
  icicles(rival, -rw / 2 - 0.3, rw / 2 + 0.3, rh - 0.04, rd / 2 + 0.4, 0.8, 41);
  // ours stay short and clear of the open window the camera flies through
  icicles(millTop, -w / 2 - 0.3, w / 2 + 0.3, h - 0.04, d / 2 + 0.4, 0.4, 42, [2.5, 4.3]);
  icicles(millTop, -w / 2 - 0.3, w / 2 + 0.3, h - 0.04, -d / 2 - 0.4, 0.4, 43);
  const rivalLights: THREE.PointLight[] = [];
  for (const [lx, ly] of [[-2, 2], [2, 2], [0, 4.6]]) {
    const L = new THREE.PointLight('#ffae5a', 0, 0, 2);
    L.position.set(lx, ly, rd / 2 + 1.6);
    rival.add(L);
    rivalLights.push(L);
  }
  // streaks for the rival's lower windows and our river-side windows
  for (const p of rivalWinPts.slice(0, 4)) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 9), streakMat);
    s.geometry.translate(0, 4.5, 0);
    s.rotation.x = -Math.PI / 2;
    s.position.set(p.x, RIVER.y + 0.01, RIVER.north + 0.3);
    s.layers.set(1);
    s.frustumCulled = false;
    root.add(s);
    streaks.push(s);
  }

  // window glow on the snow outside our mill
  const windowLights: THREE.PointLight[] = [];
  windowsLow.forEach((p, i) => {
    const L = new THREE.PointLight('#ffb366', 0, 0, 2);
    L.position.copy(p).addScaledVector(windowsLowN[i], 1.0);
    root.add(L);
    windowLights.push(L);
  });

  // ---------------- pines and hills
  const nT = 140;
  const greens = [0, 1, 2].map(() => new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 10), new THREE.MeshStandardMaterial({ color: '#1f3a33', roughness: 0.85 }), nT));
  const caps = [0, 1, 2].map(() => new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 10), new THREE.MeshStandardMaterial({ color: '#eef3fb', roughness: 0.7 }), nT));
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 1, 6), woodDark, nT);
  const tr = rng(303);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  let placed = 0;
  while (placed < nT) {
    const x = (tr() - 0.5) * 140;
    const z = (tr() - 0.5) * 140 - 10;
    if (z > RIVER.north - 2 && z < RIVER.south + 2) continue;
    if (Math.abs(x) < w / 2 + 5 && Math.abs(z) < d / 2 + 8) continue;
    if (Math.abs(x - RIVAL.x) < 9 && Math.abs(z - RIVAL.z) < 8) continue;
    if (Math.abs(x - 2) < 10 && z > 4 && z < 30) continue; // the yard in front of the door, and the wide shot's view
    if (COTTAGES.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 4.2)) continue;
    const hh = 3 + tr() * 4;
    const rr = hh * 0.32;
    const yb = 0.18 * Math.sin(x * 0.7 + z * 0.3) * Math.sin(z * 0.9 - x * 0.2) + smoothstep(45, 120, Math.hypot(x * 0.6, z + 20)) * 8;
    for (let k = 0; k < 3; k++) {
      const tier = hh * (0.42 - k * 0.08);
      const ty = yb + hh * (0.3 + k * 0.22);
      const rad = rr * (1 - k * 0.25);
      m4.compose(new THREE.Vector3(x, ty, z), q, new THREE.Vector3(rad, tier, rad));
      greens[k].setMatrixAt(placed, m4);
      m4.compose(new THREE.Vector3(x, ty + tier * 0.22, z), q, new THREE.Vector3(rad * 0.72, tier * 0.56, rad * 0.72));
      caps[k].setMatrixAt(placed, m4);
    }
    m4.compose(new THREE.Vector3(x, yb + hh * 0.12, z), q, new THREE.Vector3(1, hh * 0.25, 1));
    trunks.setMatrixAt(placed, m4);
    placed++;
  }
  for (const im of [...greens, ...caps, trunks]) {
    im.castShadow = true;
    im.receiveShadow = true;
    root.add(im);
  }

  // ---------------- the village: cottages with warm windows on both banks (the reference's worlds are full)
  const cottageWall = paint('plaster', { base: '#d9c7a4', seed: 31, grime: 0.15 });
  const cottageStone = paint('stone', { base: '#a99a86', seed: 32, grime: 0.3, bump: 1.8 });
  const winLit = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.45, 0.55), map: interiorTex() }); // round 86
  const doorLamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.8, 0.62) }); // round 116
  let cK = 2;
  const winDark = new THREE.MeshStandardMaterial({ color: '#232a44', roughness: 0.2 });
  const snowTop = new THREE.MeshStandardMaterial({ color: '#eef3fb', roughness: 0.7 });
  const roofCols = [tiles, paint('tiles', { base: '#3f4a5c', seed: 33, rotate: true, grime: 0, bump: 2.0 }), paint('tiles', { base: '#6a4a2e', seed: 34, rotate: true, grime: 0, bump: 2.0 })];
  const cr = rng(717);
  const cottage = (x: number, z: number, ry: number, cw: number, cd: number, ch: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    const wm = cr() < 0.5 ? cottageWall : cottageStone;
    box(cw, ch + 0.4, cd, wm, g, 0, (ch - 0.4) / 2, 0);
    const rf = roof(cw, cd, cd * 0.42, roofCols[Math.floor(cr() * 3)]);
    rf.position.y = ch;
    g.add(rf);
    // gables
    for (const sx of [-1, 1]) {
      const sh = new THREE.Shape();
      sh.moveTo(-cd / 2, 0);
      sh.lineTo(cd / 2, 0);
      sh.lineTo(0, cd * 0.42);
      sh.closePath();
      const gm = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: false }), wm);
      gm.rotation.y = Math.PI / 2;
      gm.position.set(sx * (cw / 2) - (sx > 0 ? 0.1 : 0), ch, 0);
      g.add(gm);
    }
    box(0.5, 1.4, 0.5, cottageStone, g, cw * 0.28, ch + cd * 0.3, -cd * 0.15);
    box(0.62, 0.1, 0.62, snowTop, g, cw * 0.28, ch + cd * 0.3 + 0.72, -cd * 0.15);
    // door and windows on the front (+z) and the sides
    box(0.8, 1.6, 0.08, woodDark, g, -cw * 0.18, 0.8, cd / 2 + 0.02);
    const wins: [number, number, number, number][] = [[cw * 0.22, 1.35, cd / 2 + 0.03, 0], [-cw / 2 - 0.03, 1.35, 0, Math.PI / 2], [cw / 2 + 0.03, 1.35, 0.2, Math.PI / 2]];
    for (const [wx, wy, wz, wr] of wins) {
      const lit = cr() < 0.75;
      const pane = mesh(lit ? interiorUV(new THREE.PlaneGeometry(0.7, 0.75), cK++) : new THREE.PlaneGeometry(0.7, 0.75), lit ? winLit : winDark, g, wx, wy, wz);
      pane.rotation.y = wr;
      const fr = new THREE.Group();
      fr.position.set(wx, wy, wz);
      fr.rotation.y = wr;
      box(0.84, 0.08, 0.06, woodDark, fr, 0, 0.42, 0);
      box(0.9, 0.08, 0.14, woodDark, fr, 0, -0.42, 0.03);
      box(0.05, 0.75, 0.05, woodDark, fr, 0, 0, 0.01);
      box(0.7, 0.05, 0.05, woodDark, fr, 0, 0, 0.01);
      g.add(fr);
    }
    // round 116: a lantern by every door. the reference's night wides are dotted with warm torches at gates and walls (VS1Z
    // 35 to 44 s); ours had only lit windows. Glow only (bloom), no light, so it costs nothing
    {
      const lx = -cw * 0.18 - 0.62, lz = cd / 2 + 0.16;
      box(0.04, 0.04, 0.2, iron, g, lx, 1.98, cd / 2 + 0.08);
      mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.1, 4), iron, g, lx, 1.92, lz);
      box(0.15, 0.03, 0.15, iron, g, lx, 1.86, lz);
      box(0.12, 0.17, 0.12, doorLamp, g, lx, 1.76, lz);
      box(0.15, 0.03, 0.15, iron, g, lx, 1.66, lz);
    }
    root.add(g);
  };
  for (const [x, z, ry, cw, cd, ch] of COTTAGES) cottage(x, z, ry, cw, cd, ch);
  // round 100: dress the village like the reference's (VS1Z's castle town: haystacks, fences, bushes, carts by every
  // house). Ours were bare boxes in snow. A woodpile against one side, barrels by the door, a short fence and
  // snow-capped bushes round each cottage; a handcart and a haystack at the yard's edges.
  {
    const vr = rng(1001);
    const logEnd = new THREE.MeshStandardMaterial({ color: '#c79a66', roughness: 0.8 });
    const logG = new THREE.CylinderGeometry(0.085, 0.085, 0.62, 10);
    logG.rotateX(Math.PI / 2);
    const logs: THREE.Matrix4[] = [];
    const bushes: THREE.Matrix4[] = [];
    const bushCaps: THREE.Matrix4[] = [];
    const tmp = new THREE.Object3D();
    const toWorld = (cx: number, cz: number, ry: number, lx: number, ly: number, lz: number) => {
      const c = Math.cos(ry), s = Math.sin(ry);
      return new THREE.Vector3(cx + lx * c + lz * s, ly, cz - lx * s + lz * c);
    };
    for (const [x, z, ry, cw, cd] of COTTAGES) {
      // woodpile along the -x side wall: rows of logs, ends out
      const rows = 3 + Math.floor(vr() * 2);
      for (let r = 0; r < rows; r++)
        for (let k = 0; k < 7 - r; k++) {
          const p = toWorld(x, z, ry, -cw / 2 - 0.36, 0.09 + r * 0.155, -cd * 0.3 + (k + r * 0.5) * 0.172);
          tmp.position.copy(p);
          tmp.rotation.set(0, ry + Math.PI / 2 + (vr() - 0.5) * 0.08, 0);
          tmp.scale.set(1, 1, 0.9 + vr() * 0.2);
          tmp.updateMatrix();
          logs.push(tmp.matrix.clone());
        }
      // barrels by the door
      const bp = toWorld(x, z, ry, -cw * 0.18 + 0.75, 0, cd / 2 + 0.45);
      const b = mesh(new THREE.CylinderGeometry(0.28, 0.25, 0.75, 14), vr() < 0.5 ? wood : woodDark, root, bp.x, 0.37, bp.z);
      b.castShadow = true;
      mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 14), snowTop, root, bp.x, 0.78, bp.z);
      for (const yy of [0.15, 0.6]) mesh(new THREE.TorusGeometry(0.285, 0.018, 6, 20), iron, root, bp.x, yy, bp.z).rotation.x = Math.PI / 2;
      // bushes round the house
      for (let k = 0; k < 4; k++) {
        const a = vr() * Math.PI * 2;
        const rr = Math.max(cw, cd) * 0.62 + 0.5 + vr() * 0.8;
        const bx = x + Math.cos(a) * rr;
        const bz = z + Math.sin(a) * rr;
        if (Math.abs(bx) < 7 && bz > 4 && bz < 28) continue; // keep the yard and the door view clear
        const s = 0.24 + vr() * 0.26; // round 101: 0.35 to 0.7 read as green balls as tall as the workers
        tmp.position.set(bx, s * 0.55, bz);
        tmp.rotation.set(0, vr() * 6.28, 0);
        tmp.scale.set(s * 1.25, s * 0.95, s * 1.15);
        tmp.updateMatrix();
        bushes.push(tmp.matrix.clone());
        tmp.position.y = s * 1.05;
        tmp.scale.set(s * 1.1, s * 0.5, s * 1.0);
        tmp.updateMatrix();
        bushCaps.push(tmp.matrix.clone());
      }
      // a short fence off the front corner
      const f0 = toWorld(x, z, ry, cw / 2 + 0.2, 0, cd / 2 + 0.2);
      const f1 = toWorld(x, z, ry, cw / 2 + 2.6, 0, cd / 2 + 0.9);
      for (let k = 0; k <= 3; k++) {
        const p = f0.clone().lerp(f1, k / 3);
        const post = box(0.12, 1.0, 0.12, woodDark, root, p.x, 0.45, p.z);
        post.rotation.z = 0.06 * Math.sin(k * 2.7 + x);
        box(0.17, 0.05, 0.17, snowTop, root, p.x, 0.97, p.z);
      }
      const mid = f0.clone().lerp(f1, 0.5);
      const len = f0.distanceTo(f1);
      for (const yy of [0.75, 0.42]) {
        const rail = box(len + 0.2, 0.07, 0.06, woodDark, root, mid.x, yy, mid.z);
        rail.rotation.y = -Math.atan2(f1.z - f0.z, f1.x - f0.x);
        if (yy > 0.5) {
          const sn = box(len + 0.1, 0.035, 0.08, snowTop, root, mid.x, yy + 0.05, mid.z);
          sn.rotation.y = rail.rotation.y;
        }
      }
    }
    const logIM = new THREE.InstancedMesh(logG, [woodDark, logEnd, logEnd], logs.length);
    logs.forEach((m, i) => logIM.setMatrixAt(i, m));
    const bushIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ color: '#3d6a55', roughness: 0.85 }), bushes.length);
    bushes.forEach((m, i) => bushIM.setMatrixAt(i, m));
    const capIM = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), snowTop, bushCaps.length);
    bushCaps.forEach((m, i) => capIM.setMatrixAt(i, m));
    for (const im of [logIM, bushIM, capIM]) {
      im.castShadow = true;
      im.receiveShadow = true;
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      root.add(im);
    }
    // a handcart by the path's west edge and a haystack on the east, with snow on top
    const cart = new THREE.Group();
    box(1.3, 0.08, 0.8, wood, cart, 0, 0.55, 0);
    for (const sz of [-0.4, 0.4]) box(1.3, 0.28, 0.05, woodDark, cart, 0, 0.72, sz);
    box(0.05, 0.28, 0.8, woodDark, cart, 0.63, 0.72, 0);
    for (const sz of [-0.47, 0.47]) {
      const wh = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 18), woodDark, cart, -0.1, 0.42, sz);
      wh.rotation.x = Math.PI / 2;
      for (let k = 0; k < 4; k++) {
        const sp = box(0.04, 0.78, 0.07, wood, cart, -0.1, 0.42, sz * 1.04);
        sp.rotation.z = (k / 4) * Math.PI;
      }
    }
    for (const sz of [-0.3, 0.3]) {
      const h = box(1.2, 0.06, 0.06, woodDark, cart, -1.15, 0.38, sz);
      h.rotation.z = 0.28;
    }
    box(1.15, 0.12, 0.7, snowTop, cart, 0.05, 0.64, 0);
    mesh(sackGeometry(5), burlap, cart, 0.25, 0.95, 0.05).scale.setScalar(0.55);
    cart.position.set(-4.6, groundAt(-4.6, 15.5), 15.5);
    cart.rotation.y = 0.5;
    root.add(cart);
    const hay = new THREE.Group();
    mesh(new THREE.CylinderGeometry(0.75, 1.0, 1.0, 18), new THREE.MeshStandardMaterial({ color: '#c9a24f', roughness: 0.9 }), hay, 0, 0.5, 0);
    mesh(new THREE.ConeGeometry(0.85, 0.8, 18), new THREE.MeshStandardMaterial({ color: '#b8913f', roughness: 0.9 }), hay, 0, 1.38, 0);
    mesh(new THREE.ConeGeometry(0.62, 0.5, 18), snowTop, hay, 0, 1.6, 0);
    hay.position.set(8.6, groundAt(8.6, 13.5), 13.5);
    root.add(hay);
  }
  // a post-and-rail fence along the yard's west side, snow on the rails (depth for the door and yard views)
  {
    const fx0 = -7.2, fx1 = -1.6, fz = 11.2;
    for (let x = fx0; x <= fx1 + 0.01; x += 1.4) {
      const lean = 0.06 * Math.sin(x * 3.1);
      const p = box(0.14, 1.15, 0.14, woodDark, root, x, 0.5, fz + 0.08 * Math.sin(x * 1.7));
      p.rotation.z = lean;
      box(0.2, 0.06, 0.2, snowTop, root, x, 1.1, fz + 0.08 * Math.sin(x * 1.7));
    }
    for (const [ry, y] of [[0.02, 0.85], [-0.015, 0.45]] as [number, number][]) {
      const r = box(fx1 - fx0 + 0.4, 0.1, 0.08, woodDark, root, (fx0 + fx1) / 2, y, fz);
      r.rotation.y = ry;
      const c = box(fx1 - fx0 + 0.3, 0.05, 0.1, snowTop, root, (fx0 + fx1) / 2, y + 0.07, fz);
      c.rotation.y = ry;
    }
  }

  // the proclamation by the door, the newspaper in the snow
  const posterPos = new THREE.Vector3(3.3, 1.55, d / 2 + 1.4);
  box(0.16, 2.4, 0.16, woodDark, root, posterPos.x, 1.2, posterPos.z - 0.05);
  box(1.35, 1.75, 0.08, wood, root, posterPos.x, posterPos.y, posterPos.z + 0.05);
  const pm = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.53), new THREE.MeshStandardMaterial({ map: poster(), roughness: 0.8 }));
  pm.position.set(posterPos.x, posterPos.y, posterPos.z + 0.1);
  pm.receiveShadow = true;
  root.add(pm);
  // round 115: four nails hold it, and a lantern on a bracket over it lights it warm against the blue night
  // (the reference's signs and doors at night each have their torch: warm against cool)
  for (const [nx, ny] of [[-0.52, 0.71], [0.52, 0.71], [-0.52, -0.71], [0.52, -0.71]]) {
    const n = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 10), iron, root, posterPos.x + nx, posterPos.y + ny, posterPos.z + 0.11);
    n.rotation.x = Math.PI / 2;
  }
  box(0.05, 0.05, 0.55, woodDark, root, posterPos.x - 0.45, 2.38, posterPos.z + 0.2);
  {
    const lg = new THREE.Group();
    lg.position.set(posterPos.x - 0.45, 2.12, posterPos.z + 0.42);
    box(0.16, 0.03, 0.16, iron, lg, 0, 0.15, 0);
    box(0.13, 0.2, 0.13, new THREE.MeshStandardMaterial({ color: '#ffd08a', emissive: new THREE.Color('#ffb35c'), emissiveIntensity: 1.3, roughness: 0.3 }), lg, 0, 0.04, 0);
    box(0.16, 0.03, 0.16, iron, lg, 0, -0.07, 0);
    mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.14, 4), iron, lg, 0, 0.23, 0);
    root.add(lg);
    const pl = new THREE.PointLight('#ffb36b', 0.45, 4.0, 2);
    pl.position.set(posterPos.x - 0.45, 2.1, posterPos.z + 0.62);
    root.add(pl);
  }
  // a little snow on the board's top
  box(1.4, 0.08, 0.2, new THREE.MeshStandardMaterial({ color: '#eef3fb', roughness: 0.7 }), root, posterPos.x, posterPos.y + 0.9, posterPos.z + 0.05);
  const paperPos = new THREE.Vector3(-1.6, 0.36, d / 2 + 3.2);
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.83, 8, 8), new THREE.MeshStandardMaterial({ map: newspaper(), roughness: 0.9, side: THREE.DoubleSide }));
  paper.rotation.set(-0.55, 0.18, 0.08); // leaning back against a drift
  paper.position.copy(paperPos);
  paper.receiveShadow = true;
  root.add(paper);
  const drift = mesh(new THREE.SphereGeometry(0.6, 24, 12), new THREE.MeshStandardMaterial({ color: '#ffffff', map: snowMap, roughness: 0.62 }), root, paperPos.x + 0.05, -0.2, paperPos.z - 0.45);
  drift.scale.set(1.3, 0.75, 0.8);

  // ---------------- the broken mill (shown after the blast)
  const millBroken = new THREE.Group();
  millBroken.visible = false;
  const charred = new THREE.MeshStandardMaterial({ color: '#2a2220', roughness: 0.9 });
  const br = rng(66);
  // jagged stone along the top of the standing walls
  for (let k = 0; k < 46; k++) {
    const onX = k < 26;
    const s = br() < 0.5 ? -1 : 1;
    const a = (br() - 0.5) * (onX ? w : d);
    const hh = 0.3 + br() * 1.4;
    const g = new THREE.BoxGeometry(0.5 + br() * 0.8, hh, t + 0.05);
    boxUVs(g, 1, hh, t, br);
    const b = new THREE.Mesh(g, stone);
    if (onX) b.position.set(a, low + hh / 2 - 0.1, s * (d / 2 - t / 2));
    else {
      b.position.set(s * (w / 2 - t / 2), low + hh / 2 - 0.1, a);
      b.rotation.y = Math.PI / 2;
    }
    b.rotation.z += (br() - 0.5) * 0.3;
    b.castShadow = true;
    millBroken.add(b);
  }
  // charred rafters sticking up
  for (let k = 0; k < 7; k++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 3 + br() * 3), charred);
    b.position.set((br() - 0.5) * 7, low + 0.6 + br(), (br() - 0.5) * 4);
    b.rotation.set(0.5 + br() * 0.6, br() * 3, (br() - 0.5) * 0.5);
    b.castShadow = true;
    millBroken.add(b);
  }
  // round 127: soot. After the blast the standing walls only went a flat darker colour (#6a5e58), and the wall
  // behind Mole fills half the frame through 49 to 51 s (detail 20 to 21 a second in full21). the reference's burnt
  // buildings carry the marks of the fire: a scorched band under the broken top with tongues running down, and
  // plumes of soot licking up out of every window and door. Colour only (layer 1), so no outline
  const sr = rng(1271);
  for (const sd of sootSides) {
    const tex = canvasTexture(512, 256, (c) => {
      c.fillStyle = '#000';
      c.fillRect(0, 0, 512, 256);
      const X = (u: number) => (1 - u / sd.along) * 512; // the plane faces out, so the wall's u runs right to left
      const Y = (y: number) => (1 - y / low) * 256;
      // the scorched band under the broken top, ragged along its lower edge
      const band = c.createLinearGradient(0, 0, 0, 110);
      band.addColorStop(0, 'rgba(255,255,255,0.92)');
      band.addColorStop(0.55, 'rgba(255,255,255,0.45)');
      band.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = band;
      c.fillRect(0, 0, 512, 110);
      // a hard, ragged edge to the scorch: a drawn line the reference's char marks have
      c.fillStyle = 'rgba(255,255,255,0.7)';
      c.beginPath();
      c.moveTo(0, 0);
      for (let x = 0; x <= 512; x += 10 + sr() * 14) c.lineTo(x, 34 + sr() * 30);
      c.lineTo(512, 40);
      c.lineTo(512, 0);
      c.fill();
      for (let i = 0; i < 26; i++) {
        const x = sr() * 512, len = 40 + sr() * 90, wd = 6 + sr() * 16;
        const g = c.createLinearGradient(0, 20, 0, 20 + len);
        g.addColorStop(0, 'rgba(255,255,255,0.85)');
        g.addColorStop(0.7, 'rgba(255,255,255,0.5)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(x - wd, 20);
        c.quadraticCurveTo(x - wd * 0.3, 20 + len * 0.7, x + (sr() - 0.5) * 6, 20 + len);
        c.quadraticCurveTo(x + wd * 0.3, 20 + len * 0.7, x + wd, 20);
        c.fill();
      }
      // a plume licking up out of each opening: widest and darkest just above the lintel, thinning as it rises
      const plume = (u0: number, u1: number, yTop: number) => {
        const x0 = X(u0), x1 = X(u1), cx = (x0 + x1) / 2, hw = Math.abs(x1 - x0) / 2, y0 = Y(yTop);
        for (let k = 0; k < 9; k++) {
          const yy = y0 - k * (y0 / 9) * (0.8 + sr() * 0.3), rw = hw * (1.25 - k * 0.07) + sr() * 6, rh = 16 + sr() * 12;
          const g = c.createRadialGradient(cx + (sr() - 0.5) * hw * 0.6, yy, 0, cx, yy, rw);
          g.addColorStop(0, `rgba(255,255,255,${0.8 - k * 0.06})`);
          g.addColorStop(0.6, `rgba(255,255,255,${0.5 - k * 0.04})`);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = g;
          c.beginPath();
          c.ellipse(cx, yy, rw, rh, 0, 0, Math.PI * 2);
          c.fill();
        }
        // a hard scorch line along the lintel
        c.fillStyle = 'rgba(255,255,255,0.8)';
        c.fillRect(Math.min(x0, x1) - 4, y0 - 7, hw * 2 + 8, 7);
      };
      for (const [cu, ww] of sd.low) plume(sd.along / 2 + cu - ww / 2, sd.along / 2 + cu + ww / 2, lowWinY[1]);
      if (sd.door) plume(sd.along / 2 + sd.door[0] - sd.door[1] / 2, sd.along / 2 + sd.door[0] + sd.door[1] / 2, 2.7);
      // a few blotches and flecks
      for (let i = 0; i < 90; i++) {
        c.fillStyle = `rgba(255,255,255,${0.15 + sr() * 0.35})`;
        c.beginPath();
        c.ellipse(sr() * 512, sr() * 200, 1 + sr() * 5, 1 + sr() * 3, sr() * 3, 0, Math.PI * 2);
        c.fill();
      }
    });
    const soot = new THREE.Mesh(
      new THREE.PlaneGeometry(sd.along, low),
      new THREE.MeshStandardMaterial({ color: '#0d0907', alphaMap: tex, transparent: true, depthWrite: false, roughness: 1 }),
    );
    const holder = new THREE.Group();
    holder.position.copy(sd.pos);
    holder.rotation.y = sd.rotY;
    soot.position.set(sd.along / 2, low / 2, -0.03);
    soot.rotation.y = Math.PI;
    soot.layers.set(1);
    holder.add(soot);
    millBroken.add(holder);
  }
  root.add(millBroken);

  return {
    root,
    millTop,
    millBroken,
    millWalls,
    wheel,
    gearWheel,
    runner,
    rivalWheel,
    millGlass,
    rivalGlass,
    door,
    planks,
    windowsLow,
    lanterns,
    lampLights,
    windowLights,
    rivalLights,
    water,
    waterNormal,
    shafts,
    shaftMat,
    board,
    boardTex,
    boardDrawn: [388, 0],
    bench: { pile, candle, flame, top: new THREE.Vector3(benchPos.x, F + 0.99, benchPos.z) },
    sackSeat,
    posterPos,
    paperPos,
    paper,
    blastOrigin: new THREE.Vector3(0, 3.4, -0.2),
    windowPts,
    chimneyTop,
    streaks,
    streakMat,
    sackMat: burlap,
    woodMat: wood,
    woodDarkMat: woodDark,
  };
}

/** Lantern state through the story (times from the tightened voice, src/words.json). */
export const LT = {
  hang0: 9.72, // "So the owner hung lanterns..." first lot light one by one
  blow0: 13.12, // "blew them all out"
  fifty: 22.76, // "He hung fifty more lanterns"
  boom: 37.89, // "exploded" (after the gap-0 tighten, 28 Nov)
  swing0: 35.41, // "a single lantern began to swing"
  swingLamp: 4, // which lantern swings
};

export function lanternState(i: number, t: number) {
  if (t >= LT.boom) return { show: 0, lit: 0, swing: 0, flicker: 1 };
  const flick = 0.85 + 0.15 * Math.sin(t * 17 + i * 3.1) * Math.sin(t * 7.3 + i);
  // Mole's: lit on the first frame and blown out on "refused" (0.72 to 0.86 s), then never lit again.
  // the reference's hooks act out the claim on frame 0 (ref 2: the man is sawing the rail as the first word lands)
  if (i === 60) return { show: 1, lit: t < 0.86 ? 1 - clamp01((t - 0.72) / 0.14) : 0, swing: t < 1.2 ? 0.05 * Math.sin(t * 9) * (1 - clamp01((t - 0.7) / 0.5)) : 0, flicker: flick };
  let show = 0;
  let lit = 0;
  if (i < 10) {
    const on = LT.hang0 + i * 0.16;
    const off = LT.blow0 + i * 0.075;
    show = clamp01((t - on + 0.12) / 0.12);
    // light up in 0.12 s (round 53: 0.05 s popped on in one frame); blown out over 0.14 s (a flame dies, it doesn't switch off)
    lit = t < LT.fifty ? clamp01((t - on) / 0.12) * (1 - clamp01((t - off) / 0.14)) : clamp01((t - LT.fifty) / 0.12);
  } else {
    const on = LT.fifty + (i - 10) * 0.016;
    show = clamp01((t - on + 0.1) / 0.1);
    lit = clamp01((t - on) / 0.12);
  }
  let swing = 0;
  if (i === LT.swingLamp && t > LT.swing0 - 0.3) {
    const k = clamp01((t - (LT.swing0 - 0.3)) / 1.2);
    swing = 0.42 * k * Math.sin((t - LT.swing0) * 3.4);
  } else if (show > 0) swing = 0.03 * Math.sin(t * 1.3 + i);
  return { show, lit, swing, flicker: flick };
}
