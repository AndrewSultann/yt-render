// The world of "The Cat That Sold Gin": a narrow cobbled alley in 1736 London at night. Two rows of old houses face
// each other (brick ground floors, timber-and-plaster upper floors that jut out over the alley), lanterns on iron
// brackets, washing lines, barrels, a Gin Act proclamation pasted on a wall. His house is on the left: a ground-floor
// window with a wooden cat sign nailed beside it, a lead pipe under its paw, and the room behind it built for real
// (a table, a funnel at the pipe's end, a gin jug, a candle, a coin box under the cat's mouth), so the camera can go
// inside. At the alley's far end, the roofs of the city and a church dome against the moon.
// Units: metres, y up. The alley runs along z; the left row's fronts face +x, the right row's face -x. The camera
// mostly looks along -z (down the alley) or across it.
import * as THREE from 'three';
import { boxUVs, canvasTexture, paint, planeUVs } from '../../engine/paint';
import { rng } from '../../engine/util';

const R = rng(1736);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- spots the shots use
/** The alley's half width: fronts at x = -HALF (his side) and x = +HALF. */
export const HALF = 2.4;
/** His window's centre (on the wall plane, x = -HALF), ground floor. */
export const WIN = V(-HALF, 1.55, 0);
/** The cat sign's face centre, nailed beside the window towards the alley's open end (+z). */
export const CAT = V(-HALF + 0.18, 1.35, 1.25);
/** The pipe's spout under the cat's paw, where the gin comes out. */
export const SPOUT = V(-HALF + 0.42, 1.19, 1.13);
/** The coin slot is the cat's mouth. */
export const MOUTH = V(-HALF + 0.18, 1.44, 1.25);
/** Inside: where he stands at the funnel, and the funnel's mouth. */
export const INSIDE = V(-HALF - 1.0, 0, 0.6);
export const FUNNEL = V(-HALF - 0.4, 1.3, 1.13);
/** In the alley: where a customer stands to whisper at the cat. */
export const CUSTOMER = V(-HALF + 0.95, 0, 1.45);
/** The alley's open end, towards the city (+z far), and the corner informers peer round (far, -z). */
export const CORNER = V(HALF - 0.3, 0, -14);
/** The notice board (out from the right-hand wall, facing the alley) and the lock-up door on the far right. */
export const BOARD = V(HALF - 0.32, 0, 2.6);
export const GAOL = V(HALF - 0.05, 0, -9.5);
export const MOON_DIR = V(-0.35, 0.6, -0.72).normalize();
export const MOON_SKY = V(0.18, 0.28, -0.94).normalize();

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

// ---------------------------------------------------------------- painted things
/** Lit windows: a warm room seen through small leaded panes (the panes drawn in). */
function windowTex(seed: number) {
  const r = rng(seed);
  return canvasTexture(256, 256, (c) => {
    const g = c.createRadialGradient(80 + r() * 90, 90, 10, 128, 140, 230);
    g.addColorStop(0, '#ffe7b8');
    g.addColorStop(0.4, '#e3a560');
    g.addColorStop(1, '#4e2c22');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#3a2420';
    if (r() < 0.6) c.fillRect(0, 168, 256, 10); // a shelf with pots
    for (let i = 0; i < 5; i++) if (r() < 0.7) c.fillRect(20 + i * 46, 134 + r() * 14, 20, 34);
    if (r() < 0.5) {
      c.fillStyle = r() < 0.5 ? '#8a2e2e' : '#2e4e6a'; // a curtain
      c.fillRect(r() < 0.5 ? 0 : 196, 0, 60, 256);
    }
    // leaded panes: a diamond lattice
    c.strokeStyle = 'rgba(30,22,20,0.85)';
    c.lineWidth = 5;
    for (let k = -256; k < 512; k += 52) {
      c.beginPath();
      c.moveTo(k, 0);
      c.lineTo(k + 256, 256);
      c.moveTo(k, 256);
      c.lineTo(k + 256, 0);
      c.stroke();
    }
  });
}
/** The cat sign's face: a grinning painted wooden cat, mouth wide open (the coin slot), one paw raised. */
function catTex() {
  return canvasTexture(512, 640, (c) => {
    c.clearRect(0, 0, 512, 640);
    const INK = '#1a1214';
    // body: a sitting cat, ginger with tabby stripes
    const fur = c.createLinearGradient(0, 120, 0, 640);
    fur.addColorStop(0, '#e89a48');
    fur.addColorStop(1, '#b8642a');
    c.fillStyle = fur;
    c.strokeStyle = INK;
    c.lineWidth = 14;
    c.beginPath();
    c.moveTo(150, 620);
    c.bezierCurveTo(70, 560, 80, 360, 150, 300);
    c.lineTo(362, 300);
    c.bezierCurveTo(440, 360, 450, 560, 362, 620);
    c.closePath();
    c.fill();
    c.stroke();
    // head with ears
    c.beginPath();
    c.moveTo(110, 210);
    c.lineTo(120, 40);
    c.lineTo(205, 120);
    c.quadraticCurveTo(256, 104, 307, 120);
    c.lineTo(392, 40);
    c.lineTo(402, 210);
    c.bezierCurveTo(410, 330, 102, 330, 110, 210);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#f0b4b0';
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(256 + s * 118, 140);
      c.lineTo(256 + s * 128, 70);
      c.lineTo(256 + s * 82, 120);
      c.closePath();
      c.fill();
    }
    // tabby stripes
    c.strokeStyle = 'rgba(120,52,20,0.85)';
    c.lineWidth = 12;
    for (const [x0, y0, x1, y1] of [[200, 120, 214, 160], [256, 112, 256, 156], [312, 120, 298, 160], [120, 380, 175, 400], [392, 380, 337, 400], [118, 450, 172, 462], [394, 450, 340, 462]]) {
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
    }
    // eyes: big, green, with slit pupils, half-lidded and sly
    for (const s of [-1, 1]) {
      c.fillStyle = '#d8e85a';
      c.beginPath();
      c.ellipse(256 + s * 62, 196, 34, 26, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 8;
      c.stroke();
      c.fillStyle = INK;
      c.beginPath();
      c.ellipse(256 + s * 62, 198, 7, 22, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#b8642a'; // the lid
      c.beginPath();
      c.ellipse(256 + s * 62, 180, 38, 16, 0, Math.PI, 0);
      c.fill();
      c.strokeStyle = INK;
      c.beginPath();
      c.moveTo(256 + s * 62 - 36, 182);
      c.lineTo(256 + s * 62 + 36, 182);
      c.stroke();
    }
    // the wide open mouth: the coin slot
    c.fillStyle = '#2a0c10';
    c.beginPath();
    c.ellipse(256, 262, 52, 34, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 10;
    c.stroke();
    c.fillStyle = '#fff8ee';
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(256 + s * 30, 232);
      c.lineTo(256 + s * 22, 252);
      c.lineTo(256 + s * 14, 232);
      c.fill();
    }
    c.fillStyle = '#f0a0a0';
    c.beginPath();
    c.moveTo(244, 222);
    c.lineTo(268, 222);
    c.lineTo(256, 236);
    c.fill();
    // whiskers
    c.strokeStyle = INK;
    c.lineWidth = 5;
    for (const s of [-1, 1])
      for (const dy of [-10, 6]) {
        c.beginPath();
        c.moveTo(256 + s * 70, 252 + dy);
        c.lineTo(256 + s * 170, 236 + dy * 2.2);
        c.stroke();
      }
    // the belly patch and the lower paw
    c.fillStyle = '#f6dcb0';
    c.beginPath();
    c.ellipse(256, 470, 80, 120, 0, 0, Math.PI * 2);
    c.fill();
    // wood grain over everything: it's a painted board
    c.globalCompositeOperation = 'multiply';
    c.strokeStyle = 'rgba(120,80,50,0.25)';
    c.lineWidth = 3;
    for (let y = 20; y < 640; y += 14) {
      c.beginPath();
      c.moveTo(0, y);
      c.bezierCurveTo(170, y + 6, 340, y - 6, 512, y + 3);
      c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
  });
}
/** The cat's outline, for its cut-out board (shape units are the texture's pixels / 400 metres). */
function catShape() {
  const k = 1 / 700;
  const s = new THREE.Shape();
  const P = (x: number, y: number) => [(x - 256) * k, (640 - y) * k] as [number, number];
  s.moveTo(...P(150, 625));
  s.bezierCurveTo(...P(60, 560), ...P(70, 360), ...P(120, 300));
  s.lineTo(...P(104, 210));
  s.lineTo(...P(116, 34));
  s.lineTo(...P(205, 116));
  s.quadraticCurveTo(...P(256, 100), ...P(307, 116));
  s.lineTo(...P(396, 34));
  s.lineTo(...P(408, 210));
  s.lineTo(...P(392, 300));
  s.bezierCurveTo(...P(452, 360), ...P(460, 560), ...P(362, 625));
  s.closePath();
  return s;
}
/** The Gin Act proclamation pasted on the wall: story text painted into the world, never floating. */
function proclamationTex() {
  return canvasTexture(512, 720, (c) => {
    c.fillStyle = '#efe2c2';
    c.fillRect(0, 0, 512, 720);
    const r = rng(9);
    for (let i = 0; i < 60; i++) {
      c.fillStyle = `rgba(120,90,50,${0.04 + r() * 0.08})`;
      c.beginPath();
      c.arc(r() * 512, r() * 720, 10 + r() * 60, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#1e1612';
    c.textAlign = 'center';
    c.font = 'bold 40px serif';
    c.fillText('BY ORDER OF', 256, 80);
    c.fillText('PARLIAMENT', 256, 126);
    c.fillStyle = '#8a1a1a';
    c.font = 'bold 92px serif';
    c.fillText('NO GIN', 256, 250);
    c.fillStyle = '#1e1612';
    c.font = 'bold 34px serif';
    c.fillText('to be sold without a', 256, 320);
    c.fillStyle = '#8a1a1a';
    c.font = 'bold 80px serif';
    c.fillText('£50', 256, 410);
    c.fillStyle = '#1e1612';
    c.font = 'bold 40px serif';
    c.fillText('LICENCE', 256, 462);
    c.font = 'italic 32px serif';
    c.fillText('Informers shall be', 256, 548);
    c.fillText('REWARDED', 256, 590);
    c.font = 'bold 30px serif';
    c.fillText('ANNO 1736', 256, 664);
    c.strokeStyle = '#1e1612';
    c.lineWidth = 4;
    c.strokeRect(18, 18, 476, 684);
  });
}
function streetSignTex() {
  return canvasTexture(512, 128, (c) => {
    c.fillStyle = '#e8dcc0';
    c.fillRect(0, 0, 512, 128);
    c.strokeStyle = '#2a1e18';
    c.lineWidth = 8;
    c.strokeRect(8, 8, 496, 112);
    c.fillStyle = '#2a1e18';
    c.textAlign = 'center';
    c.font = 'bold 50px serif';
    c.fillText('BLUE ANCHOR ALLEY', 256, 82);
  });
}

// ---------------------------------------------------------------- lanterns on iron brackets

export interface World {
  lamps: THREE.PointLight[];
  lampGlass: THREE.MeshStandardMaterial;
  windows: THREE.MeshStandardMaterial[];
  candle: THREE.PointLight;
  candleFlame: THREE.Mesh;
  /** his room, hidden from outside shots that don't need it (it's behind a wall anyway) */
  room: THREE.Group;
  /** the gin: a stream from the spout (scale y = how far it has run, 0 = none) and the cup it fills */
  stream: THREE.Mesh;
  /** coins in flight: positions set per frame by the film (hidden when unused) */
  coins: THREE.Mesh[];
  /** the cat board itself (the film can shake it when a coin lands) */
  cat: THREE.Group;
  /** the lead pipe under the paw (slid in along its length) */
  pipe: THREE.Mesh;
  funnelGin: THREE.Mesh;
}

export function buildWorld(scene: THREE.Scene): World {
  const root = new THREE.Group();
  scene.add(root);

  // ---------------- materials
  const brick = paint('brick', { base: '#7a3e34', seed: 3, grime: 0.5 });
  const brick2 = paint('brick', { base: '#6a4a3e', seed: 4, grime: 0.5 });
  const plaster = paint('plaster', { base: '#d8c49a', seed: 5, grime: 0.25 });
  const plaster2 = paint('plaster', { base: '#c9b08a', seed: 6, grime: 0.25 });
  const beam = paint('wood', { base: '#3a2a22', seed: 7, grime: 0 });
  const wood = paint('wood', { base: '#6a4a32', seed: 8, grime: 0.1 });
  const tiles = paint('tiles', { base: '#5a3430', seed: 9, grime: 0, rotate: true });
  const stone = paint('stone', { base: '#9a9288', seed: 10, grime: 0.4 });
  const floorBoards = paint('wood', { base: '#5a3e2a', seed: 12, grime: 0, rotate: true });
  const iron = new THREE.MeshStandardMaterial({ color: '#25222a', roughness: 0.45, metalness: 0.55 });
  const lead = new THREE.MeshStandardMaterial({ color: '#6a6a74', roughness: 0.35, metalness: 0.8 });

  // ---------------- the ground: cobbles down the alley with a stone gutter in the middle, dark beyond
  const groundG = new THREE.PlaneGeometry(HALF * 2 + 0.2, 80);
  planeUVs(groundG, HALF * 2 + 0.2, 80);
  groundG.rotateX(-Math.PI / 2);
  mesh(groundG, paint('cobbles', { seed: 11, grime: 0, bump: 1.4, tint: '#a8a0b0' }), root, 0, 0, -20, false);
  const gutterG = new THREE.PlaneGeometry(0.16, 80);
  planeUVs(gutterG, 0.16, 80);
  gutterG.rotateX(-Math.PI / 2);
  const gutter = mesh(gutterG, paint('slabs', { base: '#6a6470', seed: 13, grime: 0 }), root, 0.2, 0.008, -20, false);
  gutter.material = new THREE.MeshStandardMaterial({ color: '#1e1c24', roughness: 0.3, metalness: 0.1 }); // a thin wet channel

  // ---------------- the houses: a row each side, each a ground floor of brick and two jettied upper floors
  const windows: THREE.MeshStandardMaterial[] = [];
  const houseRow = (side: -1 | 1) => {
    let z = 14;
    let i = 0;
    while (z > -46) {
      let w = 3.4 + R() * 1.6; // the house's width along the alley
      if (side < 0 && z > 2.95 && z - w - 2.9 < 2.0) w = z - 2.9; // the house before his ends where his begins
      const mine = side < 0 && Math.abs(z - 2.9) < 0.06; // his house: z 2.9 to -2.3, his window at z 0
      if (mine) w = 5.2;
      const zc = z - w / 2;
      const g = new THREE.Group();
      g.position.set(side * HALF, 0, zc);
      g.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2; // local +z faces the alley
      root.add(g);
      const deep = 4;
      const h1 = 3.0;
      const h2 = 2.6;
      const jut = 0.35 + R() * 0.2;
      const lowM = i % 3 === 2 ? stone : R() < 0.5 ? brick : brick2;
      // ground floor: a wall with a door and a window (holes), the room behind is dark except his
      const gf = new THREE.Group();
      g.add(gf);
      // local x runs along the alley: on his side world z = zc - x, on the other world z = zc + x
      const winX = mine ? zc - WIN.z : (R() - 0.5) * 1.2;
      const doorX = mine ? zc + 1.5 : winX > 0 ? -w / 2 + 0.8 : w / 2 - 0.8;
      // the front wall in four slabs around the window hole (and a door hole)
      const wallM = lowM;
      const t = 0.3;
      const ww = 1.2;
      const wh = 1.1;
      const wy = WIN.y;
      const pieces: [number, number, number, number][] = []; // x0,x1,y0,y1 of solid wall
      pieces.push([-w / 2, Math.min(winX - ww / 2, doorX - 0.55), 0, h1]);
      pieces.push([Math.max(winX + ww / 2, doorX + 0.55), w / 2, 0, h1]);
      const lo = Math.min(winX - ww / 2, doorX - 0.55);
      const hi = Math.max(winX + ww / 2, doorX + 0.55);
      // between the door and the window
      const midA = Math.min(winX + ww / 2, doorX + 0.55);
      const midB = Math.max(winX - ww / 2, doorX - 0.55);
      if (midB > midA) pieces.push([midA, midB, 0, h1]);
      // under and over the window, over the door
      pieces.push([winX - ww / 2, winX + ww / 2, 0, wy - wh / 2]);
      pieces.push([winX - ww / 2, winX + ww / 2, wy + wh / 2, h1]);
      pieces.push([doorX - 0.55, doorX + 0.55, 2.2, h1]);
      void lo;
      void hi;
      for (const [x0, x1, y0, y1] of pieces) if (x1 - x0 > 0.01 && y1 - y0 > 0.01) box(x1 - x0, y1 - y0, t, wallM, gf, (x0 + x1) / 2, (y0 + y1) / 2, -t / 2);
      // the door
      box(1.0, 2.15, 0.08, wood, gf, doorX, 1.075, -0.2);
      box(1.2, 0.12, 0.4, stone, gf, doorX, 0.06, 0.15); // step
      // the window: a frame, a sill, glass with a room in it (his: real glass you see through, the room is built)
      const frame = new THREE.MeshStandardMaterial({ color: mine ? '#2f4a3e' : '#2e2a2a', roughness: 0.6 });
      for (const [bw, bh, x, y] of [[ww + 0.16, 0.1, winX, wy + wh / 2 + 0.05], [ww + 0.16, 0.1, winX, wy - wh / 2 - 0.05], [0.08, wh, winX - ww / 2 - 0.04, wy], [0.08, wh, winX + ww / 2 + 0.04, wy], [0.05, wh, winX, wy]] as number[][])
        box(bw, bh, 0.12, frame, gf, x, y, 0.02);
      box(ww + 0.3, 0.08, 0.28, stone, gf, winX, wy - wh / 2 - 0.12, 0.1);
      if (!mine) {
        const tex = windowTex(31 + i * 7 + (side > 0 ? 100 : 0));
        const glass = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: R() < 0.55 ? 1 : 0, roughness: 0.2, color: '#2a2422' });
        windows.push(glass);
        mesh(new THREE.PlaneGeometry(ww, wh), glass, gf, winX, wy, -0.18, false);
        mesh(new THREE.PlaneGeometry(1.0, 2.15), new THREE.MeshStandardMaterial({ color: '#0c0a0c' }), gf, doorX, 1.075, -0.29, false); // behind the door: dark
        box(w, h1, 0.1, new THREE.MeshStandardMaterial({ color: '#0e0b0d' }), gf, 0, h1 / 2, -1.2); // a dark room behind
      } else {
        // his glass: faint, you see the room
        const glass = new THREE.MeshStandardMaterial({ color: '#c8d0e0', transparent: true, opacity: 0.12, roughness: 0.05 });
        mesh(new THREE.PlaneGeometry(ww, wh), glass, gf, winX, wy, -0.15, false);
      }
      // upper floors: plaster panels between dark timbers, jutting out over the alley
      const um = R() < 0.5 ? plaster : plaster2;
      for (let f = 0; f < 2; f++) {
        const y0 = h1 + f * h2;
        const out = jut * (f + 1);
        box(w, h2, 0.25, um, g, 0, y0 + h2 / 2, out - 0.12);
        box(w, h2, deep, um, g, 0, y0 + h2 / 2, out - deep / 2 - 0.24);
        // the timbers: posts, a rail, braces
        for (const px of [-w / 2 + 0.06, -w / 6, w / 6, w / 2 - 0.06]) box(0.14, h2, 0.06, beam, g, px, y0 + h2 / 2, out + 0.02);
        box(w, 0.16, 0.08, beam, g, 0, y0 + 0.08, out + 0.03);
        box(w, 0.12, 0.08, beam, g, 0, y0 + h2 - 0.06, out + 0.03);
        for (const s of [-1, 1]) {
          const br = box(0.1, 1.3, 0.05, beam, g, s * w * 0.33, y0 + h2 * 0.45, out + 0.04);
          br.rotation.z = s * 0.7;
        }
        // two lit or dark windows per floor
        for (const wx of [-w / 4, w / 4]) {
          const tex = windowTex(500 + i * 13 + f * 5 + (wx > 0 ? 1 : 0) + (side > 0 ? 300 : 0));
          const lit = R() < 0.45;
          const glass = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: lit ? 1 : 0, roughness: 0.2, color: '#2a2422' });
          windows.push(glass);
          mesh(new THREE.PlaneGeometry(0.8, 0.9), glass, g, wx, y0 + 1.35, out + 0.02, false);
          box(0.96, 0.08, 0.1, beam, g, wx, y0 + 0.86, out + 0.06);
          box(0.96, 0.08, 0.1, beam, g, wx, y0 + 1.84, out + 0.06);
        }
        // the jetty's underside: joist ends
        for (let k = -w / 2 + 0.2; k < w / 2; k += 0.4) box(0.1, 0.1, out + 0.1, beam, g, k, y0 - 0.02, out / 2 - 0.05);
      }
      // the roof: a gable facing the alley, tiled
      const top = h1 + 2 * h2;
      const ridge = 1.6 + R() * 0.8;
      const out2 = jut * 2;
      const roofLen = deep + out2 + 0.6;
      for (const s of [-1, 1]) {
        const run = Math.hypot(w / 2 + 0.3, ridge);
        const slab = box(run, 0.14, roofLen, tiles, g, (s * (w / 2 + 0.3)) / 2, top + ridge / 2, out2 - roofLen / 2 + 0.3);
        slab.rotation.z = -s * Math.atan2(ridge, w / 2 + 0.3);
      }
      const gable = new THREE.Shape();
      gable.moveTo(-w / 2, 0);
      gable.lineTo(w / 2, 0);
      gable.lineTo(0, ridge);
      gable.closePath();
      mesh(new THREE.ExtrudeGeometry(gable, { depth: 0.2, bevelEnabled: false }), um, g, 0, top, out2 - 0.2);
      if (R() < 0.7) box(0.6, 1.4, 0.6, brick2, g, (R() - 0.5) * w * 0.6, top + ridge * 0.6, out2 - 2);
      // a lantern on an iron bracket by some doors
      if (mine || R() < 0.4) {
        const lx = doorX + (mine ? -0.62 : 0.7);
        lanternSpots.push(new THREE.Vector3(lx, 2.45, 0.55).applyMatrix4(g.matrixWorld.compose(g.position, g.quaternion, g.scale)));
      }
      z -= w + 0.04;
      i++;
    }
  };
  const lanternSpots: THREE.Vector3[] = [];
  houseRow(-1);
  houseRow(1);

  // ---------------- lanterns: an iron arm from the wall, a box lantern with a flame, a warm pooling light
  const lampGlass = new THREE.MeshStandardMaterial({ color: '#ffe0a0', emissive: '#ffb050', emissiveIntensity: 3, roughness: 0.3 });
  const lamps: THREE.PointLight[] = [];
  for (const p of lanternSpots) {
    const side = p.x < 0 ? 1 : -1; // towards the alley's middle
    const arm = mesh(new THREE.BoxGeometry(0.55, 0.05, 0.05), iron, root, p.x - side * 0.05, p.y + 0.42, p.z);
    void arm;
    const lx = p.x + side * 0.22;
    mesh(new THREE.BoxGeometry(0.22, 0.3, 0.22), lampGlass, root, lx, p.y + 0.12, p.z, false);
    for (const dx of [-0.11, 0.11]) for (const dz of [-0.11, 0.11]) mesh(new THREE.BoxGeometry(0.025, 0.32, 0.025), iron, root, lx + dx, p.y + 0.12, p.z + dz);
    mesh(new THREE.ConeGeometry(0.2, 0.14, 4), iron, root, lx, p.y + 0.34, p.z).rotation.y = Math.PI / 4;
    const L = new THREE.PointLight('#ffa850', 9, 0, 2);
    L.position.set(lx, p.y + 0.1, p.z);
    root.add(L);
    lamps.push(L);
  }

  // ---------------- props in the alley: barrels, crates, a handcart, washing lines, the proclamation, the street sign
  for (const [x, z, r] of [[1.85, 3.5, 0], [1.6, 4.2, 1], [-1.9, -5.5, 2], [1.9, -9.0, 3], [-1.8, -12.5, 4]] as number[][]) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = r;
    root.add(g);
    mesh(new THREE.CylinderGeometry(0.32, 0.27, 0.85, 18), wood, g, 0, 0.425, 0);
    for (const y of [0.12, 0.42, 0.72]) mesh(new THREE.TorusGeometry(0.31 - Math.abs(y - 0.42) * 0.12, 0.018, 6, 24), iron, g, 0, y, 0).rotation.x = Math.PI / 2;
  }
  for (const [x, z, s, r] of [[2.0, -2.0, 0.6, 0.2], [2.05, -2.0, 0.45, -0.3], [-1.95, -8.0, 0.55, 0.5]] as number[][]) {
    const c = box(s, s, s, wood, root, x, s / 2 + (s < 0.5 ? 0.6 : 0), z);
    c.rotation.y = r;
  }
  // washing lines between the upper floors, with linen hanging
  const linen = ['#e8e0d0', '#c8a88a', '#9aa8b8', '#d8c8a8'];
  for (const [z, y] of [[-4, 5.3], [-10, 5.0], [-17, 5.4]]) {
    const pts = [];
    for (let k = 0; k <= 10; k++) pts.push(V(-HALF + 0.6 + (k / 10) * (HALF * 2 - 1.2), y - Math.sin((k / 10) * Math.PI) * 0.35, z));
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#1e1a1a' })));
    for (let k = 2; k < 9; k += 3) {
      const p = pts[k];
      const cloth = mesh(new THREE.PlaneGeometry(0.32 + R() * 0.2, 0.42 + R() * 0.25), new THREE.MeshStandardMaterial({ color: linen[k % 4], side: THREE.DoubleSide, roughness: 0.95 }), root, p.x, p.y - 0.25, p.z, true);
      cloth.rotation.y = R() * 0.3 - 0.15;
    }
  }
  // the proclamation on the right-hand wall, opposite his window (everyone walking to the cat passes it)
  // the proclamation, on its own wooden notice board out from the wall: nothing behind it but brick
  const board = new THREE.Group();
  board.position.copy(BOARD);
  board.rotation.y = -Math.PI / 2;
  root.add(board);
  box(1.0, 1.25, 0.06, wood, board, 0, 1.85, -0.04);
  for (const sx of [-0.45, 0.45]) box(0.09, 2.5, 0.09, wood, board, sx, 1.25, -0.08);
  box(1.12, 0.08, 0.14, wood, board, 0, 2.5, -0.02);
  const proc = mesh(new THREE.PlaneGeometry(0.78, 1.1), new THREE.MeshStandardMaterial({ map: proclamationTex(), roughness: 0.9 }), board, 0, 1.85, 0.0, false);
  proc.rotation.z = 0.02;
  for (const [x, y] of [[-0.35, 2.36], [0.35, 2.36], [-0.35, 1.34], [0.35, 1.34]]) mesh(new THREE.SphereGeometry(0.018, 8, 6), iron, board, x, y, 0.01);
  // the lock-up at the alley's far end: a stone arch with an iron-barred door
  const gaol = new THREE.Group();
  gaol.position.copy(GAOL);
  gaol.rotation.y = -Math.PI / 2;
  root.add(gaol);
  box(2.2, 3.4, 0.4, stone, gaol, 0, 1.7, -0.25);
  box(1.3, 2.3, 0.1, new THREE.MeshStandardMaterial({ color: '#0c0a0e' }), gaol, 0, 1.15, -0.02);
  for (let i = -5; i <= 5; i++) mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.3, 8), iron, gaol, i * 0.12, 1.15, 0.05);
  for (const y of [0.4, 1.4, 2.2]) box(1.36, 0.06, 0.06, iron, gaol, 0, y, 0.05);
  box(1.6, 0.3, 0.12, stone, gaol, 0, 2.45, 0.02);
  // the far end of the alley: a cross street's houses close the view, low enough for the dome to show over them
  box(HALF * 2 + 6, 7.5, 1.2, brick2, root, 0, 3.75, -30);
  for (let x = -2.4; x <= 2.4; x += 1.2) {
    const tex = windowTex(900 + Math.round(x * 10));
    const glass = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: x > 0 ? 1 : 0, roughness: 0.2, color: '#2a2422' });
    windows.push(glass);
    mesh(new THREE.PlaneGeometry(0.7, 0.9), glass, root, x, 4.2, -29.38, false);
  }
  const sign = mesh(new THREE.PlaneGeometry(1.4, 0.35), new THREE.MeshStandardMaterial({ map: streetSignTex(), roughness: 0.8 }), root, HALF - 0.03, 2.75, 6.5, false);
  sign.rotation.y = -Math.PI / 2;

  // ---------------- the cat sign: a painted cut-out board on two iron straps, the lead pipe under its raised paw
  const cat = new THREE.Group();
  cat.position.copy(CAT);
  cat.position.set(-HALF + 0.12, 0.9, CAT.z);
  cat.rotation.y = Math.PI / 2; // its face looks into the alley (+x)
  root.add(cat);
  const catG = new THREE.ExtrudeGeometry(catShape(), { depth: 0.05, bevelEnabled: false });
  const catTexture = catTex();
  // the shape's UVs are its own coordinates (metres): map them onto the 512x640 picture (1.28 x 1.6 m at 1/400)
  const uv = catG.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (512 / 700) + 0.5, uv.getY(i) / (640 / 700));
  uv.needsUpdate = true;
  const catBoard = mesh(catG, [new THREE.MeshStandardMaterial({ map: catTexture, roughness: 0.6 }), wood], cat, 0, 0, 0);
  catBoard.position.z = 0.02;
  // the raised paw, sticking out of the board towards the alley, and the pipe running under it
  const pawM = new THREE.MeshStandardMaterial({ color: '#e08a40', roughness: 0.6 });
  const paw = mesh(new THREE.CapsuleGeometry(0.045, 0.2, 6, 12), pawM, cat, 0.12, 0.36, 0.14);
  paw.rotation.x = Math.PI / 2 - 0.35;
  mesh(new THREE.SphereGeometry(0.055, 12, 8), pawM, cat, 0.12, 0.41, 0.25); // the toe beans end
  const pipe = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.5, 10), lead, cat, 0.12, 0.3, 0.05);
  pipe.rotation.x = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(0.02, 0.013, 0.05, 10), lead, cat, 0.12, 0.29, 0.3).rotation.x = Math.PI / 2;
  for (const y of [0.15, 0.8]) box(0.36, 0.03, 0.02, iron, cat, 0, y, -0.01);

  // the gin: a thin stream from the spout down into a cup
  const stream = mesh(new THREE.CylinderGeometry(0.008, 0.012, 1, 8), new THREE.MeshStandardMaterial({ color: '#e6f0f4', emissive: '#a0b8c8', emissiveIntensity: 0.4, roughness: 0.05, transparent: true, opacity: 0.85 }), root, SPOUT.x, SPOUT.y, SPOUT.z, false);
  stream.geometry.translate(0, -0.5, 0);
  stream.scale.set(1, 0.001, 1);
  // coins (copper pennies): placed per frame by the film
  const coinM = new THREE.MeshStandardMaterial({ color: '#c87a3a', metalness: 0.85, roughness: 0.3 });
  const coins = [0, 1, 2].map(() => {
    const c = mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.006, 20), coinM, root, 0, -5, 0, false);
    c.visible = false;
    return c;
  });

  // ---------------- his room behind the window: floorboards, plaster walls, a table, the funnel, a jug, a candle
  const room = new THREE.Group();
  root.add(room);
  const rx0 = -HALF - 0.3;
  const rW = 3.6; // depth into the house
  const rz0 = -2.2;
  const rz1 = 2.6;
  const floorG = new THREE.PlaneGeometry(rW, rz1 - rz0);
  planeUVs(floorG, rW, rz1 - rz0);
  floorG.rotateX(-Math.PI / 2);
  mesh(floorG, floorBoards, room, rx0 - rW / 2, 0.01, (rz0 + rz1) / 2, false);
  box(0.2, 3, rz1 - rz0, plaster2, room, rx0 - rW, 1.5, (rz0 + rz1) / 2); // back wall
  box(rW, 3, 0.2, plaster2, room, rx0 - rW / 2, 1.5, rz0); // side walls
  box(rW, 3, 0.2, plaster2, room, rx0 - rW / 2, 1.5, rz1);
  box(rW, 0.2, rz1 - rz0, beam, room, rx0 - rW / 2, 3.0, (rz0 + rz1) / 2); // ceiling
  for (let z = rz0 + 0.4; z < rz1; z += 0.8) box(rW, 0.16, 0.14, beam, room, rx0 - rW / 2, 2.85, z);
  // the table under the window, the funnel's pipe going through the wall to the cat
  box(1.1, 0.06, 0.8, wood, room, rx0 - 0.55, 1.0, 1.1);
  for (const dx of [-0.48, 0.48]) for (const dz of [-0.34, 0.34]) box(0.06, 1.0, 0.06, wood, room, rx0 - 0.55 + dx, 0.5, 1.1 + dz);
  const funnel = mesh(new THREE.ConeGeometry(0.13, 0.22, 20, 1, true), new THREE.MeshStandardMaterial({ color: '#8a8a94', metalness: 0.8, roughness: 0.3, side: THREE.DoubleSide }), room, FUNNEL.x, FUNNEL.y, FUNNEL.z, true);
  funnel.rotation.x = Math.PI;
  // the gin in the funnel (scale y 0 to 1 as he pours)
  const funnelGin = mesh(new THREE.CylinderGeometry(0.11, 0.02, 0.18, 20), new THREE.MeshStandardMaterial({ color: '#dfeef2', emissive: '#90b0c0', emissiveIntensity: 0.3, transparent: true, opacity: 0.8, roughness: 0.05 }), room, FUNNEL.x, FUNNEL.y + 0.02, FUNNEL.z, false);
  funnelGin.geometry.translate(0, 0.09, 0);
  funnelGin.position.y = FUNNEL.y - 0.08;
  funnelGin.scale.y = 0;
  mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 10), lead, room, FUNNEL.x + 0.2, FUNNEL.y - 0.18, FUNNEL.z).rotation.z = Math.PI / 2 - 0.2;
  // the coin box under the cat's mouth, on the inside of the wall
  box(0.3, 0.2, 0.25, wood, room, -HALF - 0.32, 1.65, 1.25);
  // a stone gin jug and cups, bottles on a shelf
  const jugM = new THREE.MeshStandardMaterial({ color: '#c8b48a', roughness: 0.6 });
  const pts = [V(0, 0, 0), V(0.14, 0, 0), V(0.16, 0.12, 0), V(0.15, 0.26, 0), V(0.07, 0.34, 0), V(0.05, 0.42, 0), V(0, 0.42, 0)].map((p) => new THREE.Vector2(p.x, p.y));
  mesh(new THREE.LatheGeometry(pts, 20), jugM, room, rx0 - 0.85, 1.03, 0.85);
  box(1.6, 0.05, 0.3, wood, room, rx0 - rW + 0.25, 1.8, 0.4).rotation.y = Math.PI / 2;
  for (let k = 0; k < 6; k++) {
    const bottle = mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.28, 10), new THREE.MeshStandardMaterial({ color: k % 2 ? '#2e5a3a' : '#5a4a2a', roughness: 0.2, metalness: 0.1 }), room, rx0 - rW + 0.3, 1.97, -0.3 + k * 0.25);
    void bottle;
  }
  // the candle on the table
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.18, 10), new THREE.MeshStandardMaterial({ color: '#efe6d0' }), room, rx0 - 0.3, 1.12, 0.75);
  const candleFlame = mesh(new THREE.SphereGeometry(0.02, 8, 8), new THREE.MeshBasicMaterial({ color: '#fff0c0' }), room, rx0 - 0.3, 1.25, 0.75, false);
  candleFlame.scale.set(1, 2, 1);
  const candle = new THREE.PointLight('#ffb060', 3.5, 0, 2);
  candle.position.set(rx0 - 0.3, 1.3, 0.75);
  room.add(candle);

  // ---------------- the city beyond the alley's far end: rooftops and a great dome against the sky
  const city = new THREE.MeshStandardMaterial({ color: '#2a2438', roughness: 1 });
  for (let k = 0; k < 30; k++) {
    const x = -30 + k * 2.1 + R();
    const h = 7 + R() * 7;
    box(2.2, h, 2.5, city, root, x, h / 2, -58 - R() * 6);
  }
  const dome = new THREE.Group();
  dome.position.set(3, 0, -95);
  root.add(dome);
  mesh(new THREE.CylinderGeometry(9, 10, 18, 32), city, dome, 0, 9, 0);
  mesh(new THREE.SphereGeometry(9, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), city, dome, 0, 18, 0);
  mesh(new THREE.CylinderGeometry(1.2, 1.6, 5, 16), city, dome, 0, 29, 0);
  mesh(new THREE.ConeGeometry(0.7, 2.5, 12), city, dome, 0, 32.5, 0);
  // the alley's far end is closed by a cross street's houses, with a gap: the dome shows over it
  return { lamps, lampGlass, windows, candle, candleFlame, room, stream, coins, cat, pipe, funnelGin };
}
