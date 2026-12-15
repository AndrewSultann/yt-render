// The starter's set: one small cottage on a cobbled yard, a lamp post, three crates, grass to the hills.
// A TEMPLATE: replace this with your sets. Keep the pattern: build everything once in buildWorld(), return the
// handles the film changes per shot (lights, glass), and export the spots the shots aim at (MARK, LAMP).
// Units are metres, y is up, the cottage's front wall faces +z (the camera mostly looks towards -z).
import * as THREE from 'three';
import { boxUVs, canvasTexture, paint, planeUVs } from '../../engine/paint';
import { rng } from '../../engine/util';

const R = rng(41); // every random choice comes from a seed: each Remotion worker builds the same set
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- the spots the shots use (change with your set)
/** Where the actor stands: on the cobbles, between the door and the window. */
export const MARK = V(0.2, 0, 1.45);
/** The lamp post's foot (the night's warm light hangs from it). */
export const LAMP = V(3.3, 0, 2.6);
export const HOUSE = { w: 8, d: 5, h: 3.2, rise: 1.8 };
/** Towards the sun (the day's key light): high, front right, so the front wall is lit and shadows fall back left. */
export const SUN_DIR = V(0.5, 0.78, 0.42).normalize();
/** Towards the moon (the night's key light): behind the house and to the right, so the front wall sits in blue shade
 *  and the lamp post and the window light it warm (a moon in front lit the pale plaster like a dull afternoon). */
export const MOON_DIR = V(0.35, 0.55, -0.76).normalize();
/** Where the moon's disc hangs in the sky: low over the roof, on the bearing the closing wide looks along, so the
 *  pull-back ends on it. It can differ from MOON_DIR: the disc goes where the frame wants it (mill does the same). */
export const MOON_SKY = V(-0.285, 0.31, -0.905).normalize();

/** A mesh that casts and takes shadows, added to a parent at (x, y, z). */
function mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}
/** A box with UVs in metres, so a painted surface keeps its real size on any box (paint.ts's boxUVs). */
function box(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  boxUVs(g, w, h, d, R);
  return mesh(g, m, parent, x, y, z);
}

/** What the window shows: a warm room (a lamp's glow, a shelf, a curtain). Used as the glass's colour by day and as
 *  its emissive map by night, so the same room is dim in the day and glowing after dark. */
function roomTex() {
  return canvasTexture(256, 256, (c) => {
    const g = c.createRadialGradient(90, 80, 8, 110, 120, 220);
    g.addColorStop(0, '#fff1d0');
    g.addColorStop(0.35, '#e8b878');
    g.addColorStop(1, '#5a3a2a');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#4a3226';
    c.fillRect(0, 150, 256, 10); // a shelf
    for (let i = 0; i < 5; i++) c.fillRect(30 + i * 42, 118 + (i % 2) * 8, 18, 32 - (i % 2) * 8); // jars on it
    c.fillStyle = '#9a3a32';
    c.fillRect(196, 0, 60, 256); // a red curtain at the right
    c.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 204; x < 256; x += 14) c.fillRect(x, 0, 4, 256);
  });
}

export interface World {
  /** the lamp post's warm light (on at night, off by day: Look.lamp) */
  lampLight: THREE.PointLight;
  /** the lamp's glass and the window's: their glow follows Look.lamp */
  lampGlass: THREE.MeshStandardMaterial;
  windowGlass: THREE.MeshStandardMaterial;
}

export function buildWorld(scene: THREE.Scene): World {
  const root = new THREE.Group();
  scene.add(root);

  // ---------------- the ground: grass to the horizon, a cobbled yard and a lane. Two painted surfaces (paint.ts:
  // brick, plaster, cobbles, tiles, wood, stone, burlap, grass, slabs). Note: grass and cobbles ignore `base`
  // (their colours are painted in); change them with `tint`, which can only darken.
  const grassG = new THREE.PlaneGeometry(300, 300);
  planeUVs(grassG, 300, 300); // UVs in metres: the pattern keeps its size
  grassG.rotateX(-Math.PI / 2);
  mesh(grassG, paint('grass', { seed: 3, grime: 0 }), root, 0, 0, 0, false);
  // the yard: one flat shape (a front apron and a lane running out towards the camera), so no two planes overlap
  // and flicker. A ShapeGeometry's UVs are its own coordinates, already in metres
  const yard = new THREE.Shape();
  yard.moveTo(-5.2, 0.1);
  for (const [x, z] of [[5.2, 0.1], [5.2, -2.6], [-0.6, -2.6], [-0.9, -16], [-3.1, -16], [-2.9, -2.6], [-5.2, -2.6]] as [number, number][]) yard.lineTo(x, z);
  const yardG = new THREE.ShapeGeometry(yard);
  yardG.rotateX(-Math.PI / 2); // lie it flat, face up: shape y -> world -z (the shape's -16 is 16 m out in front)
  mesh(yardG, paint('cobbles', { seed: 5, grime: 0, bump: 1.2 }), root, 0, 0.012, 0, false); // 12 mm up: no flicker

  // ---------------- the cottage: plaster walls on a brick plinth, two gables, a tiled roof, a chimney
  const house = new THREE.Group();
  root.add(house);
  const { w, d, h, rise } = HOUSE;
  const plaster = paint('plaster', { base: '#ead8b6', seed: 7, grime: 0.35 });
  const brick = paint('brick', { base: '#9a5040', seed: 8, grime: 0.2 });
  const tiles = paint('tiles', { base: '#8a4a3a', seed: 9, grime: 0, rotate: true });
  const wood = paint('wood', { base: '#5a3a26', seed: 10, grime: 0 });
  const trim = new THREE.MeshStandardMaterial({ color: '#2f4f62', roughness: 0.6 }); // painted window frames
  box(w, h, d, plaster, house, 0, h / 2, -d / 2);
  box(w + 0.12, 0.55, d + 0.12, brick, house, 0, 0.275, -d / 2); // the plinth, a hand's width proud of the walls
  // the gables: a triangle extruded through the wall's thickness, at each end (its caps take UVs in metres)
  const tri = new THREE.Shape();
  tri.moveTo(0, h);
  tri.lineTo(d, h);
  tri.lineTo(d / 2, h + rise);
  tri.closePath();
  for (const sx of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(tri, { depth: 0.3, bevelEnabled: false });
    g.rotateY(Math.PI / 2); // shape x (depth) -> world -z, the extrusion -> world x
    mesh(g, plaster, house, sx > 0 ? w / 2 - 0.3 : -w / 2, 0, 0);
  }
  // the roof: two tiled slabs meeting at the ridge, overhanging the walls
  const over = 0.4;
  const slope = Math.atan2(rise, d / 2);
  const run = (d / 2 + over) / Math.cos(slope);
  for (const s of [1, -1]) {
    const slab = box(w + 0.8, 0.16, run, tiles, house, 0, h + rise / 2 - (over * Math.tan(slope)) / 2 + 0.1, -d / 2 + (s * (d / 2 + over)) / 2);
    slab.rotation.x = s * slope;
  }
  box(w + 0.85, 0.2, 0.26, new THREE.MeshStandardMaterial({ color: '#4a2e26', roughness: 0.8 }), house, 0, h + rise + 0.1, -d / 2); // the ridge cap
  box(0.7, 1.6, 0.7, brick, house, -2.4, h + rise - 0.2, -d / 2 - 1.0); // the chimney
  // the door: planks in a stone frame, a step
  const stone = paint('stone', { base: '#b9b2a6', seed: 11, grime: 0.3 });
  box(1.4, 2.45, 0.14, stone, house, -1.7, 1.225, 0.05);
  box(1.06, 2.15, 0.12, wood, house, -1.7, 1.075, 0.1);
  box(1.6, 0.16, 0.6, stone, house, -1.7, 0.08, 0.32);
  mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshStandardMaterial({ color: '#c8a050', metalness: 0.6, roughness: 0.35 }), house, -1.32, 1.05, 0.18);
  // the window: a painted frame, a cross bar, glass showing the room, a sill
  const room = roomTex();
  const windowGlass = new THREE.MeshStandardMaterial({ map: room, emissiveMap: room, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.18, color: '#6a7480' });
  mesh(new THREE.PlaneGeometry(1.2, 1.15), windowGlass, house, 1.6, 1.75, 0.02, false);
  for (const [bw, bh, x, y] of [[1.42, 0.11, 1.6, 2.38], [1.42, 0.11, 1.6, 1.12], [0.11, 1.37, 0.94, 1.75], [0.11, 1.37, 2.26, 1.75], [0.06, 1.15, 1.6, 1.75], [1.2, 0.06, 1.6, 1.75]] as [number, number, number, number][])
    box(bw, bh, 0.1, trim, house, x, y, 0.05);
  box(1.6, 0.08, 0.26, stone, house, 1.6, 1.04, 0.12);

  // ---------------- the prop the camera moves past: an iron lamp post with a lantern on an arm
  const iron = new THREE.MeshStandardMaterial({ color: '#23222a', roughness: 0.45, metalness: 0.5 });
  const post = new THREE.Group();
  post.position.copy(LAMP);
  root.add(post);
  mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.35, 16), iron, post, 0, 0.17, 0);
  mesh(new THREE.CylinderGeometry(0.055, 0.075, 3.4, 12), iron, post, 0, 1.85, 0);
  mesh(new THREE.BoxGeometry(0.05, 0.05, 0.62), iron, post, 0, 3.35, -0.28); // the arm, reaching towards the house
  const lampGlass = new THREE.MeshStandardMaterial({ color: '#f2e6cc', emissive: '#ffb860', emissiveIntensity: 0, roughness: 0.25 });
  mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.34, 6), lampGlass, post, 0, 3.05, -0.55, false);
  mesh(new THREE.ConeGeometry(0.21, 0.18, 6), iron, post, 0, 3.31, -0.55);
  mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 6), iron, post, 0, 2.86, -0.55);
  const lampLight = new THREE.PointLight('#ffb366', 0, 0, 2); // decay 2: a real fall-off, so it pools on the wall
  lampLight.position.copy(LAMP).add(V(0, 2.95, -0.55));
  scene.add(lampLight);

  // ---------------- three crates by the door (two stacked), something for a low angle to look across
  const crateWood = paint('wood', { base: '#8a6040', seed: 12, grime: 0 });
  const dark = new THREE.MeshStandardMaterial({ color: '#3e2a1e', roughness: 0.8 });
  for (const [s, x, y, z, ry] of [[0.7, -3.35, 0.35, 0.6, 0.12], [0.55, -3.3, 0.975, 0.62, -0.25], [0.6, -2.55, 0.3, 0.85, 0.4]] as number[][]) {
    const c = box(s, s, s, crateWood, root, x, y, z);
    c.rotation.y = ry;
    for (const sy of [-1, 1]) c.add(new THREE.Mesh(new THREE.BoxGeometry(s + 0.02, 0.06, s + 0.02), dark).translateY((sy * (s - 0.06)) / 2)); // its frame
  }

  // ---------------- far hills, low and soft, so the horizon isn't a bare line (the fog does the rest)
  const hillM = paint('grass', { seed: 21, grime: 0, tint: '#b8c8a8' });
  for (const [x, z, sx, sy] of [[-60, -110, 70, 14], [30, -130, 90, 20], [110, -80, 60, 12], [-130, -40, 60, 10]]) {
    const hill = mesh(new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), hillM, root, x, -0.5, z, false);
    hill.scale.set(sx, sy, sx * 0.6);
  }
  return { lampLight, lampGlass, windowGlass };
}
