// Three alternative casts for the style test, each a stand-in for Actor (same place/draw/hide interface):
// - ShadowActor: the bean cast as black shadow-puppet silhouettes with a cut-out eye
// - EngraveActor: 1700s figures drawn like a hand-coloured engraving (Hogarth-era proportions, hatched shading)
// - ToyActor: painted wooden peg dolls, real 3D, varnished
import * as THREE from 'three';
import { Actor, CastSpec, Pose } from './cast';
import { rng } from './util';

export interface ActorLike {
  mesh: THREE.Object3D;
  blob: THREE.Mesh;
  colorMat: { uniforms: Record<string, { value: unknown }> };
  place(x: number, y: number, z: number, camera: THREE.Camera, flip?: boolean): void;
  draw(p: Pose): void;
  hide(): void;
}

const W = 512;
const H = 1024;
const RES = 2;

// ---------------------------------------------------------------- shadow puppets
export class ShadowActor extends Actor {
  draw(p: Pose) {
    const before = this.last;
    super.draw(p);
    if (this.last === before) return;
    const c = this.ctx;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = '#140c10';
    c.fillRect(0, 0, W * RES, H * RES);
    c.restore();
    // a cut-out eye, as a puppet maker punches it
    c.save();
    c.setTransform(RES, 0, 0, RES, 0, 0);
    c.fillStyle = '#ffd9a0';
    const tx = 256 + (p.turn ?? 0) * 48 + 28;
    c.beginPath();
    c.ellipse(tx, 318 - 10, 13, 9, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
    this.tex.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- engravings
const PAPER = [236, 224, 196];
const INKC = [42, 30, 24];

/** Turn a flat-painted figure into a hand-coloured engraving: a pale wash of each colour, hatched by its darkness. */
function engrave(c: CanvasRenderingContext2D) {
  const w = W * RES;
  const h = H * RES;
  const img = c.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < 128) continue;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const L = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
      let ink = L < 0.12; // outlines stay solid
      if (!ink) {
        const dark = 1 - L;
        const p1 = (x + y) % 9; // the first hatch, 45 degrees
        if (dark > 0.25 && p1 < 1 + dark * 4) ink = true;
        const p2 = (x - y + 9000) % 9; // cross-hatch in the darker half
        if (dark > 0.55 && p2 < (dark - 0.45) * 8) ink = true;
        if (dark > 0.75 && y % 6 < 2) ink = true; // a third pass in the deepest shade
      }
      if (ink) {
        d[i] = INKC[0]; d[i + 1] = INKC[1]; d[i + 2] = INKC[2];
      } else {
        // the hand-coloured wash: the colour, paled towards the paper
        d[i] = Math.round(r * 0.45 + PAPER[0] * 0.55);
        d[i + 1] = Math.round(g * 0.45 + PAPER[1] * 0.55);
        d[i + 2] = Math.round(b * 0.45 + PAPER[2] * 0.55);
      }
    }
  c.putImageData(img, 0, 0);
}

function shade(hex: string, k: number) {
  const col = new THREE.Color(hex).multiplyScalar(k);
  return '#' + col.getHexString();
}

export class EngraveActor extends Actor {
  draw(p: Pose) {
    const key = 'E' + JSON.stringify({ a: p.arms, ph: Math.round((p.phase ?? 0) * 20), f: p.face, t: Math.round((p.turn ?? 0) * 5) });
    if (key === this.last) return;
    this.last = key;
    const s = this.spec;
    const c = this.ctx;
    c.setTransform(RES, 0, 0, RES, 0, 0);
    c.clearRect(0, 0, W, H);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const dir = (p.turn ?? 0) < 0 ? -1 : 1; // which way he faces (three-quarter profile)
    c.save();
    c.translate(256, 0);
    c.scale(dir, 1);
    const ink = '#000000';
    const line = (w: number) => {
      c.strokeStyle = ink;
      c.lineWidth = w;
      c.stroke();
    };
    const fill = (col: string, w = 7) => {
      c.fillStyle = col;
      c.fill();
      line(w);
    };
    // legs: stockings and buckled shoes
    for (const [lx, sh] of [[-34, 0.8], [30, 1]] as [number, number][]) {
      c.beginPath();
      c.moveTo(lx - 18, 700);
      c.lineTo(lx - 14, 960);
      c.lineTo(lx + 14, 960);
      c.lineTo(lx + 18, 700);
      c.closePath();
      fill(shade('#e8e0d0', sh), 6);
      c.beginPath();
      c.ellipse(lx + 12, 975, 40, 20, 0, 0, Math.PI * 2);
      fill('#2a2020', 6);
      c.beginPath();
      c.rect(lx + 4, 960, 18, 10);
      fill('#c8a040', 4);
    }
    // breeches
    c.beginPath();
    c.moveTo(-60, 600);
    c.lineTo(-58, 720);
    c.lineTo(58, 720);
    c.lineTo(62, 600);
    c.closePath();
    fill(shade(s.body, 0.8));
    // the long coat with flared skirts
    const coat = shade(s.body, 1.0);
    c.beginPath();
    c.moveTo(-70, 410);
    c.quadraticCurveTo(-96, 560, -128, 760);
    c.quadraticCurveTo(-40, 790, -18, 760);
    c.lineTo(-10, 520);
    c.lineTo(10, 520);
    c.lineTo(22, 770);
    c.quadraticCurveTo(80, 790, 132, 750);
    c.quadraticCurveTo(100, 560, 74, 410);
    c.quadraticCurveTo(0, 380, -70, 410);
    c.closePath();
    fill(coat, 8);
    // waistcoat
    c.beginPath();
    c.moveTo(-30, 420);
    c.lineTo(-24, 600);
    c.lineTo(28, 600);
    c.lineTo(34, 420);
    c.closePath();
    fill(s.waistcoat ? '#c8a050' : shade(s.shirt, 0.92), 5);
    for (let k = 0; k < 6; k++) {
      c.beginPath();
      c.arc(30, 440 + k * 28, 6, 0, Math.PI * 2);
      fill('#c8a040', 3);
    }
    // pocket flaps and cuffs
    for (const sx of [-1, 1]) {
      c.beginPath();
      c.moveTo(sx * 40, 640);
      c.quadraticCurveTo(sx * 80, 630, sx * 104, 648);
      c.lineTo(sx * 100, 672);
      c.quadraticCurveTo(sx * 74, 660, sx * 44, 668);
      c.closePath();
      fill(shade(s.body, 0.75), 5);
    }
    // the cravat
    c.beginPath();
    c.moveTo(-20, 392);
    c.quadraticCurveTo(0, 450, 22, 392);
    c.quadraticCurveTo(0, 470, -6, 480);
    c.closePath();
    fill('#f2ece0', 5);
    // arms: the far arm down, the near arm by the pose
    const arm = (sx: number, ang: number, holding: boolean) => {
      c.save();
      c.translate(sx * 66, 420);
      c.rotate(ang);
      c.beginPath();
      c.moveTo(-22, 0);
      c.lineTo(-18, 230);
      c.lineTo(24, 230);
      c.lineTo(22, 0);
      c.closePath();
      fill(coat, 7);
      c.beginPath();
      c.rect(-26, 200, 54, 40); // the turned-back cuff
      fill(shade(s.body, 0.7), 6);
      c.beginPath();
      c.arc(2, 262, 22, 0, Math.PI * 2); // the hand
      fill(s.skin ?? '#f0c8a0', 6);
      if (holding) {
        c.beginPath();
        c.rect(-6, 250, 12, 120); // a hammer's handle
        fill('#7a5030', 5);
        c.beginPath();
        c.rect(-34, 352, 70, 30);
        fill('#4a4650', 6);
      }
      c.restore();
    };
    const ph = p.phase ?? 0;
    arm(-1, 0.12, false);
    if (p.arms === 'hammer') arm(1, -2.6 + 1.3 * Math.sin(ph * Math.PI), true);
    else if (p.arms === 'point') arm(1, -1.4, false);
    else if (p.arms === 'belly') arm(1, 0.9, false);
    else arm(1, -0.15, false);
    // the head: smaller than a cartoon's (a man is about seven heads tall), a strong nose in three-quarter profile
    const skin = s.skin ?? '#f0c8a0';
    c.save();
    c.translate(6, 300);
    // the wig's side curls, powdered or the hair colour
    const wig = s.hat === 'bonnet' ? s.hair : '#e8e2d6';
    for (const yy of [10, 44]) {
      c.beginPath();
      c.ellipse(-56, yy, 22, 18, 0, 0, Math.PI * 2);
      fill(wig, 5);
    }
    c.beginPath();
    c.moveTo(-52, -70);
    c.bezierCurveTo(-60, -10, -48, 70, 0, 84);
    c.bezierCurveTo(34, 86, 50, 60, 52, 34);
    c.lineTo(80, 14); // the nose
    c.lineTo(54, 0);
    c.bezierCurveTo(56, -40, 40, -84, -10, -86);
    c.bezierCurveTo(-36, -86, -50, -80, -52, -70);
    c.closePath();
    fill(skin, 7);
    // eye, brow, mouth, cheek shading
    c.beginPath();
    c.ellipse(26, -10, 6, 7, 0, 0, Math.PI * 2);
    c.fillStyle = ink;
    c.fill();
    c.beginPath();
    const bro = p.face === 'angry' || p.face === 'determined' ? 10 : 0;
    c.moveTo(10, -30 + bro * 0.3);
    c.lineTo(42, -34 + bro);
    line(6);
    c.beginPath();
    if (p.face === 'laugh' || p.face === 'smug' || p.face === 'smirk') {
      c.moveTo(22, 42);
      c.quadraticCurveTo(38, 54, 50, 38);
    } else {
      c.moveTo(24, 46);
      c.lineTo(48, 42);
    }
    line(6);
    c.beginPath();
    c.ellipse(-12, 22, 22, 26, 0, 0, Math.PI * 2);
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fill();
    // the hat
    if (s.hat === 'tricorn' || s.hat === 'tophat' || s.hat === 'flatcap' || s.hat === 'cap') {
      c.beginPath();
      c.moveTo(-90, -70);
      c.quadraticCurveTo(-60, -60, -40, -86);
      c.quadraticCurveTo(0, -150, 46, -92);
      c.quadraticCurveTo(70, -64, 100, -76);
      c.quadraticCurveTo(70, -40, 0, -64);
      c.quadraticCurveTo(-60, -40, -90, -70);
      c.closePath();
      fill(s.hatColor, 7);
      if (s.hatStripes) {
        c.beginPath();
        c.moveTo(-84, -68);
        c.quadraticCurveTo(-30, -48, 0, -62);
        c.quadraticCurveTo(60, -44, 92, -72);
        c.strokeStyle = s.hatStripes;
        c.lineWidth = 6;
        c.stroke();
      }
    } else if (s.hat === 'bonnet') {
      c.beginPath();
      c.ellipse(-4, -70, 70, 40, 0, Math.PI, 0);
      c.closePath();
      fill(s.hatColor, 6);
    }
    c.restore();
    c.restore();
    engrave(c);
    this.tex.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- wooden peg dolls
function faceTex(spec: CastSpec) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const c = cv.getContext('2d')!;
  c.fillStyle = spec.skin ?? '#f0c8a0';
  c.fillRect(0, 0, 512, 256);
  // the face sits at u 0.75 (the sphere's front, +z)
  const fx = 384;
  c.fillStyle = '#1a1214';
  for (const s of [-1, 1]) {
    c.beginPath();
    c.ellipse(fx + s * 26, 118, 9, 13, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.fillStyle = 'rgba(230,110,110,0.55)';
  for (const s of [-1, 1]) {
    c.beginPath();
    c.ellipse(fx + s * 44, 146, 16, 10, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.strokeStyle = '#1a1214';
  c.lineWidth = 6;
  c.lineCap = 'round';
  c.beginPath();
  c.arc(fx, 140, 18, 0.2, Math.PI - 0.2);
  c.stroke();
  // painted hair at the back
  c.fillStyle = spec.hair;
  c.fillRect(0, 0, 512, 58);
  c.fillRect(0, 0, 250, 200);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function bodyTex(spec: CastSpec) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  const c = cv.getContext('2d')!;
  c.fillStyle = spec.body;
  c.fillRect(0, 0, 512, 512);
  // the coat open at the front over a waistcoat, gold buttons, a belt
  c.fillStyle = spec.waistcoat ? '#c8a050' : spec.shirt;
  c.beginPath();
  c.moveTo(340, 0);
  c.lineTo(428, 0);
  c.lineTo(410, 360);
  c.lineTo(358, 360);
  c.closePath();
  c.fill();
  c.fillStyle = '#f2ece0';
  c.beginPath();
  c.moveTo(356, 0);
  c.lineTo(412, 0);
  c.lineTo(384, 70);
  c.closePath();
  c.fill();
  c.fillStyle = '#e0b040';
  for (let k = 0; k < 4; k++) {
    c.beginPath();
    c.arc(384, 110 + k * 60, 9, 0, Math.PI * 2);
    c.fill();
  }
  c.fillStyle = 'rgba(0,0,0,0.25)';
  c.fillRect(0, 380, 512, 30);
  // wood grain showing through the paint
  const r = rng(spec.seed ?? 3);
  c.strokeStyle = 'rgba(60,30,10,0.12)';
  c.lineWidth = 2;
  for (let y = 0; y < 512; y += 9) {
    c.beginPath();
    c.moveTo(0, y + r() * 4);
    c.bezierCurveTo(170, y + r() * 10, 340, y - r() * 10, 512, y + r() * 4);
    c.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class ToyActor implements ActorLike {
  mesh = new THREE.Group();
  blob: THREE.Mesh;
  colorMat = { uniforms: { uTint: { value: new THREE.Color() }, uRim: { value: new THREE.Color() } } as Record<string, { value: unknown }> };
  private arm: THREE.Group;
  private head: THREE.Mesh;
  constructor(readonly spec: CastSpec) {
    const h = spec.height ?? 1.55;
    const varnish = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.25, ...o });
    const s = h / 1.6;
    // the peg: a rounded skirt base narrowing to the shoulders (a lathe profile)
    const prof = [
      [0, 0], [0.3, 0], [0.33, 0.04], [0.32, 0.25], [0.26, 0.6], [0.22, 0.85], [0.2, 0.92], [0.12, 0.98], [0, 0.99],
    ].map(([x, y]) => new THREE.Vector2(x * s, y * s));
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), varnish({ map: bodyTex(spec) }));
    body.rotation.y = Math.PI;
    body.castShadow = true;
    this.mesh.add(body);
    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.27 * s, 40, 24), varnish({ map: faceTex(spec) }));
    this.head.position.y = 1.22 * s;
    this.head.rotation.y = Math.PI;
    this.head.castShadow = true;
    this.mesh.add(this.head);
    // the hat
    const hatM = varnish({ color: spec.hatColor });
    const hat = new THREE.Group();
    hat.position.y = 1.42 * s;
    this.mesh.add(hat);
    if (spec.hat === 'tophat') {
      hat.add(new THREE.Mesh(new THREE.CylinderGeometry(0.34 * s, 0.34 * s, 0.03 * s, 32), hatM));
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * s, 0.19 * s, 0.34 * s, 32), hatM);
      crown.position.y = 0.17 * s;
      hat.add(crown);
    } else if (spec.hat === 'bonnet') {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.29 * s, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), varnish({ color: spec.hatColor }));
      b.position.y = -0.1 * s;
      hat.add(b);
    } else {
      // a tricorn: a low crown and three brim leaves cocked up
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * s, 0.24 * s, 0.14 * s, 32), hatM);
      crown.position.y = 0.05 * s;
      hat.add(crown);
      for (let k = 0; k < 3; k++) {
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.4 * s, 0.11 * s, 0.018 * s), hatM);
        const a = (k / 3) * Math.PI * 2 + Math.PI / 2;
        leaf.position.set(Math.cos(a) * 0.24 * s, 0.04 * s, Math.sin(a) * 0.24 * s);
        leaf.rotation.y = -a + Math.PI / 2;
        leaf.rotateX(-0.85);
        hat.add(leaf);
        if (spec.hatStripes) {
          const trim = new THREE.Mesh(new THREE.BoxGeometry(0.37 * s, 0.018 * s, 0.03 * s), varnish({ color: spec.hatStripes, metalness: 0.6 }));
          trim.position.y = 0.065 * s;
          leaf.add(trim);
        }
      }
    }
    // arms: pegs on a shoulder pivot; the near one swings the hammer
    const armM = varnish({ color: spec.body });
    const handM = varnish({ color: spec.skin ?? '#f0c8a0' });
    const mk = (side: number) => {
      const g = new THREE.Group();
      g.position.set(0.2 * s * side, 0.88 * s, 0);
      const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.06 * s, 0.34 * s, 8, 16), armM);
      a.position.y = -0.2 * s;
      g.add(a);
      const hnd = new THREE.Mesh(new THREE.SphereGeometry(0.07 * s, 16, 12), handM);
      hnd.position.y = -0.42 * s;
      g.add(hnd);
      g.rotation.z = side * 0.2;
      this.mesh.add(g);
      return g;
    };
    mk(-1);
    this.arm = mk(1);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * s, 0.02 * s, 0.34 * s, 10), varnish({ color: '#8a5a30' }));
    handle.position.set(0, -0.42 * s, 0.14 * s);
    handle.rotation.x = Math.PI / 2;
    const headH = new THREE.Mesh(new THREE.BoxGeometry(0.16 * s, 0.07 * s, 0.07 * s), new THREE.MeshStandardMaterial({ color: '#5a5660', metalness: 0.7, roughness: 0.35 }));
    headH.position.set(0, 0, 0.17 * s);
    handle.add(headH);
    handle.visible = false;
    handle.name = 'hammer';
    this.arm.add(handle);
    this.mesh.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    const bc = document.createElement('canvas');
    bc.width = bc.height = 64;
    const b = bc.getContext('2d')!;
    const gr = b.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(10,8,14,0.5)');
    gr.addColorStop(1, 'rgba(10,8,14,0)');
    b.fillStyle = gr;
    b.fillRect(0, 0, 64, 64);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(0.8 * s, 0.8 * s), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.layers.set(1);
  }
  place(x: number, y: number, z: number, camera: THREE.Camera) {
    this.mesh.position.set(x, y, z);
    this.blob.position.set(x, y + 0.02, z);
    const c = camera.position;
    this.mesh.rotation.set(0, Math.atan2(c.x - x, c.z - z) + this.yaw, 0);
    this.mesh.visible = true;
    this.blob.visible = true;
  }
  private yaw = 0;
  draw(p: Pose) {
    this.yaw = (p.turn ?? 0) * 0.7;
    const hammer = this.arm.getObjectByName('hammer')!;
    hammer.visible = p.arms === 'hammer';
    const ph = p.phase ?? 0;
    if (p.arms === 'hammer') this.arm.rotation.set(-2.4 + 1.5 * Math.sin(ph * Math.PI), 0, 0.15);
    else if (p.arms === 'point' || p.arms === 'up') this.arm.rotation.set(-1.4, 0, 0.3);
    else if (p.arms === 'belly') this.arm.rotation.set(-0.6, 0, -0.5);
    else this.arm.rotation.set(0, 0, 0.2);
    this.head.rotation.z = (p.tilt ?? 0) * 1.5;
  }
  hide() {
    this.mesh.visible = false;
    this.blob.visible = false;
  }
}

// ---------------------------------------------------------------- stylized caricature (sculpted-figure look)
// Long neck, a big drooping nose, a long face, skinny limbs, big shoes; 1700s clothes. Built from smooth shapes so
// it reads as a sculpted, softly lit figure; the eyes, lids, brows and mouth are real parts that pose per expression.
// clay: a soft lumpy surface with thumbprints, matte, a touch of warm glow in the shadows (as clay scatters light)
let CLAY = false;
let clayBump: THREE.Texture | null = null;
function clayTex() {
  if (clayBump) return clayBump;
  const n = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#808080';
  c.fillRect(0, 0, n, n);
  const r = rng(77);
  for (let i = 0; i < 900; i++) {
    const x = r() * n, y = r() * n, rad = 4 + r() * 22;
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    const v = r() < 0.5 ? 0 : 255;
    g.addColorStop(0, `rgba(${v},${v},${v},${0.05 + r() * 0.12})`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    c.fillStyle = g;
    c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // thumbprints: rings of fine ridges
  for (let i = 0; i < 26; i++) {
    const x = r() * n, y = r() * n;
    for (let k = 3; k < 26; k += 3) {
      c.strokeStyle = `rgba(0,0,0,${0.05})`;
      c.lineWidth = 1.2;
      c.beginPath();
      c.ellipse(x, y, k * 1.3, k, r(), 0, Math.PI * 2);
      c.stroke();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  clayBump = t;
  return t;
}
const sm = (color: string, rough = 0.75, o: THREE.MeshStandardMaterialParameters = {}) =>
  CLAY && !o.metalness
    ? new THREE.MeshStandardMaterial({ color, bumpMap: clayTex(), bumpScale: 2.2, emissive: new THREE.Color(color).multiplyScalar(0.07), ...o, roughness: 0.92 } as THREE.MeshStandardMaterialParameters)
    : new THREE.MeshStandardMaterial({ color, roughness: rough, ...o });

export class CaricatureActor implements ActorLike {
  mesh = new THREE.Group();
  blob: THREE.Mesh;
  colorMat = { uniforms: { uTint: { value: new THREE.Color() }, uRim: { value: new THREE.Color() } } as Record<string, { value: unknown }> };
  private armR: THREE.Group;
  private foreR: THREE.Group;
  private armL: THREE.Group;
  private foreL: THREE.Group;
  private head: THREE.Group;
  private lids: THREE.Mesh[] = [];
  private brows: THREE.Mesh[] = [];
  private pupils: THREE.Mesh[] = [];
  private mouths: Record<string, THREE.Mesh> = {};
  private hammer: THREE.Group;
  private yaw = 0;
  private body: THREE.Group;
  constructor(readonly spec: CastSpec, clay = false) {
    CLAY = clay;
    const H = spec.height ?? 1.6;
    const k = H / 1.75;
    const skinC = spec.skin ?? '#f0c8a0';
    const skin = sm(skinC, 0.55, { emissive: new THREE.Color(skinC).multiplyScalar(0.06) });
    const coat = sm(spec.body, 0.85);
    const coatDark = sm('#' + new THREE.Color(spec.body).multiplyScalar(0.7).getHexString(), 0.85);
    const shirt = sm(spec.shirt, 0.8);
    const dark = sm('#1c1618', 0.6);
    const woman = spec.hat === 'bonnet';
    const round = spec.belly ?? 0;
    const T = clay ? 1.9 : 1; // clay figures are chunky: thick limbs, a big head
    const body = new THREE.Group();
    this.body = body;
    this.mesh.add(body);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      o.receiveShadow = true;
      p.add(o);
      return o;
    };
    const lathe = (pts: number[][], m: THREE.Material, p: THREE.Object3D, y = 0, seg = 40) =>
      add(new THREE.LatheGeometry(pts.map(([x, yy]) => new THREE.Vector2(x * k, yy * k)), seg), m, p, 0, y * k);
    // legs and shoes (hidden under a dress for the women)
    if (!woman)
      for (const sx of [-1, 1]) {
        add(new THREE.CylinderGeometry(0.035 * T * k, 0.03 * T * k, 0.62 * k, 14), sm('#e9e2d4', 0.8), body, sx * 0.07 * k, 0.37 * k, 0); // stockings
        const shoe = add(new THREE.SphereGeometry(0.06 * Math.sqrt(T) * k, 20, 12), dark, body, sx * 0.075 * k, 0.04 * k, 0.07 * k);
        shoe.scale.set(0.9, 0.55, 2.3);
        add(new THREE.BoxGeometry(0.06 * k, 0.025 * k, 0.012 * k), sm('#d8b048', 0.3, { metalness: 0.7 }), body, sx * 0.075 * k, 0.07 * k, 0.14 * k);
        const kn = add(new THREE.CylinderGeometry(0.05 * k, 0.045 * k, 0.16 * k, 14), coatDark, body, sx * 0.07 * k, 0.72 * k, 0); // breeches
        kn.scale.z = 1.1;
      }
    // the torso: a narrow chest, a waist, the coat's flared skirts (or a long dress)
    const w = 1 + round * 0.6;
    if (woman) {
      lathe([[0, 0.02], [0.26 * w, 0.02], [0.24 * w, 0.3], [0.17 * w, 0.75], [0.11 * w, 0.98], [0.13, 1.18], [0.09, 1.3], [0, 1.31]], coat, body);
      const ap = lathe([[0, 0.12], [0.2 * w, 0.12], [0.16 * w, 0.75], [0, 0.78]], sm(spec.apron ?? '#e6dcc4', 0.85), body);
      ap.scale.set(0.85, 1, 0.55);
      ap.position.z = 0.07 * k;
    } else {
      lathe([[0, 0.78], [0.2 * w, 0.78], [0.21 * w, 0.95], [0.16 * w, 1.1], [0.15, 1.28], [0.11, 1.33], [0, 1.34]], coat, body);
      // the skirts: an open cone behind and to the sides
      const sk = lathe([[0, 0.48], [0.25 * w, 0.48], [0.21 * w, 0.7], [0.19 * w, 0.82], [0, 0.82]], coat, body);
      sk.scale.z = 0.8;
      sk.position.z = -0.02 * k;
      // waistcoat front with buttons
      const wc = lathe([[0, 0.8], [0.205 * w, 0.8], [0.215 * w, 0.95], [0.165 * w, 1.1], [0.15, 1.27], [0, 1.28]], sm(spec.waistcoat ? '#c8a050' : spec.shirt, 0.7), body);
      wc.scale.set(0.45, 1, 1.02);
      for (let i = 0; i < 5; i++) add(new THREE.SphereGeometry(0.011 * k, 10, 8), sm('#e0b850', 0.3, { metalness: 0.7 }), body, 0, (1.2 - i * 0.07) * k, ((0.2 - i * 0.004) * w + 0.012) * k);
    }
    // cravat and neck: a long neck, the caricature's signature
    add(new THREE.CylinderGeometry(0.048 * T * k, 0.058 * T * k, 0.16 * k, 16), skin, body, 0, 1.38 * k, 0);
    const crav = add(new THREE.SphereGeometry(0.06 * k, 16, 10), shirt, body, 0, 1.3 * k, 0.07 * k);
    crav.scale.set(1, 1.3, 0.6);
    // the head: a long egg, a big drooping nose, ears, a chin
    const head = new THREE.Group();
    head.position.y = (clay ? 1.6 : 1.56) * k;
    if (clay) head.scale.setScalar(1.35);
    body.add(head);
    this.head = head;
    const skull = add(new THREE.SphereGeometry(0.1 * k, 40, 30), skin, head);
    skull.scale.set(0.95, 1.45, 1.0);
    const jaw = add(new THREE.SphereGeometry(0.08 * k, 30, 20), skin, head, 0, -0.08 * k, 0.012 * k);
    jaw.scale.set(0.9, 1.1, 0.95);
    const nose = add(new THREE.SphereGeometry(0.04 * k, 24, 16), skin, head, 0, 0.0, 0.1 * k);
    nose.scale.set(0.7, 1.9, 1.0);
    nose.rotation.x = 0.45;
    const tip = add(new THREE.SphereGeometry(0.03 * k, 20, 14), sm('#' + new THREE.Color(skinC).lerp(new THREE.Color('#d88070'), 0.12).getHexString(), 0.5), head, 0, -0.055 * k, 0.128 * k);
    tip.scale.set(1.1, 1.0, 1.0);
    for (const sx of [-1, 1]) {
      const ear = add(new THREE.SphereGeometry(0.03 * k, 16, 12), skin, head, sx * 0.095 * k, 0.0, -0.005 * k);
      ear.scale.set(0.5, 1.2, 0.9);
      // eyes: white, pupil, a heavy lid, a brow
      const eye = add(new THREE.SphereGeometry(0.022 * k, 20, 14), sm('#f6f2ea', 0.3), head, sx * 0.04 * k, 0.05 * k, 0.082 * k);
      void eye;
      this.pupils.push(add(new THREE.SphereGeometry(0.009 * k, 12, 10), sm('#141014', 0.2), head, sx * 0.04 * k, 0.05 * k, 0.103 * k));
      const lid = add(new THREE.SphereGeometry(0.0235 * k, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), skin, head, sx * 0.04 * k, 0.05 * k, 0.082 * k);
      lid.rotation.x = 0.5;
      this.lids.push(lid);
      const br = add(new THREE.CapsuleGeometry(0.008 * k, 0.04 * k, 4, 8), sm(spec.hair, 0.8), head, sx * 0.043 * k, 0.088 * k, 0.09 * k);
      br.rotation.z = Math.PI / 2;
      this.brows.push(br);
    }
    // mouths: a few shapes, one shown at a time
    const curve = (pts: number[][]) =>
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x * k, y * k, z * k))), 20, 0.006 * k, 8);
    const mouthM = sm('#3a1a1e', 0.5);
    const mk = (name: string, pts: number[][]) => {
      const m = add(curve(pts), mouthM, head);
      m.visible = false;
      this.mouths[name] = m;
    };
    mk('flat', [[-0.028, -0.1, 0.08], [0, -0.103, 0.086], [0.028, -0.1, 0.08]]);
    mk('smile', [[-0.032, -0.09, 0.078], [0, -0.108, 0.088], [0.032, -0.09, 0.078]]);
    mk('frown', [[-0.03, -0.11, 0.078], [0, -0.097, 0.088], [0.03, -0.11, 0.078]]);
    mk('smirk', [[-0.026, -0.104, 0.08], [0.004, -0.104, 0.087], [0.034, -0.088, 0.078]]);
    const open = add(new THREE.SphereGeometry(0.024 * k, 20, 14), sm('#3a1418', 0.6), head, 0, -0.108 * k, 0.07 * k);
    open.scale.set(1.3, 0.8, 0.5);
    open.visible = false;
    this.mouths.open = open;
    // hair: a dark swept top with a curl, or tied back under the hat
    const hairM = sm(spec.hair, 0.7);
    const top = add(new THREE.SphereGeometry(0.102 * k, 30, 16, 0, Math.PI * 2, 0, Math.PI / 2.3), hairM, head, 0, 0.04 * k, -0.008 * k);
    top.scale.set(1.0, 1.25, 1.06);
    const back = add(new THREE.SphereGeometry(0.06 * k, 16, 12), hairM, head, 0, -0.05 * k, -0.08 * k);
    back.scale.set(1.1, 1.1, 0.7);
    // the hat
    const hatM = sm(spec.hatColor, 0.65);
    const hat = new THREE.Group();
    hat.position.y = 0.15 * k;
    head.add(hat);
    if (spec.hat === 'tricorn' || spec.hat === 'flatcap' || spec.hat === 'cap') {
      add(new THREE.CylinderGeometry(0.085 * k, 0.1 * k, 0.07 * k, 30), hatM, hat, 0, 0.02 * k, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
        const leaf = new THREE.Group();
        leaf.rotation.y = -a + Math.PI / 2;
        hat.add(leaf);
        const sh = new THREE.Shape();
        sh.moveTo(-0.17 * k, 0);
        sh.quadraticCurveTo(0, -0.03 * k, 0.17 * k, 0);
        sh.quadraticCurveTo(0, 0.11 * k, -0.17 * k, 0);
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.006 * k, bevelEnabled: false });
        const lm = add(g, hatM, leaf, 0, -0.01 * k, 0.095 * k);
        lm.rotation.x = -0.15;
        if (spec.hatStripes) {
          const t = add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.12 * k, 0.005 * k, 0), new THREE.Vector3(0, 0.068 * k, 0), new THREE.Vector3(0.12 * k, 0.005 * k, 0)), 16, 0.004 * k, 6), sm(spec.hatStripes, 0.3, { metalness: 0.6 }), lm);
          t.position.z = 0.007 * k;
        }
      }
    } else if (spec.hat === 'tophat') {
      add(new THREE.CylinderGeometry(0.15 * k, 0.15 * k, 0.012 * k, 32), hatM, hat);
      add(new THREE.CylinderGeometry(0.085 * k, 0.08 * k, 0.17 * k, 32), hatM, hat, 0, 0.09 * k, 0);
      add(new THREE.CylinderGeometry(0.083 * k, 0.083 * k, 0.025 * k, 32), sm('#8a1a24', 0.5), hat, 0, 0.02 * k, 0);
    } else if (woman) {
      const cap = add(new THREE.SphereGeometry(0.115 * k, 30, 16, 0, Math.PI * 2, 0, Math.PI / 1.9), sm(spec.hatColor, 0.9), hat, 0, -0.04 * k, -0.01 * k);
      cap.scale.set(1.05, 0.95, 1.1);
    } else if (spec.hat === 'beanie') {
      const b = add(new THREE.SphereGeometry(0.105 * k, 30, 16, 0, Math.PI * 2, 0, Math.PI / 2), hatM, hat, 0, -0.03 * k, 0);
      b.scale.set(1, 1.2, 1.05);
    }
    // arms: skinny, with an elbow, coat sleeves with turned-back cuffs, a hand with a thumb
    const mkArm = (sx: number) => {
      const sh = new THREE.Group();
      sh.position.set(sx * 0.15 * k, 1.27 * k, 0);
      body.add(sh);
      add(new THREE.CylinderGeometry(0.03 * T * k, 0.026 * T * k, 0.28 * k, 14), coat, sh, 0, -0.14 * k, 0);
      const fore = new THREE.Group();
      fore.position.y = -0.28 * k;
      sh.add(fore);
      add(new THREE.CylinderGeometry(0.025 * T * k, 0.022 * T * k, 0.24 * k, 14), coat, fore, 0, -0.12 * k, 0);
      add(new THREE.CylinderGeometry(0.036 * k, 0.034 * k, 0.06 * k, 16), coatDark, fore, 0, -0.22 * k, 0);
      const hand = add(new THREE.SphereGeometry(0.03 * Math.sqrt(T) * k, 16, 12), skin, fore, 0, -0.28 * k, 0.005 * k);
      hand.scale.set(0.8, 1.3, 0.6);
      add(new THREE.CapsuleGeometry(0.009 * k, 0.025 * k, 4, 8), skin, fore, -sx * 0.02 * k, -0.27 * k, 0.02 * k);
      return [sh, fore];
    };
    [this.armL, this.foreL] = mkArm(-1);
    [this.armR, this.foreR] = mkArm(1);
    this.hammer = new THREE.Group();
    this.hammer.position.set(0, -0.29 * k, 0.03 * k);
    this.foreR.add(this.hammer);
    const handle = add(new THREE.CylinderGeometry(0.012 * k, 0.012 * k, 0.28 * k, 10), sm('#8a5a30', 0.6), this.hammer, 0, 0, 0.1 * k);
    handle.rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(0.11 * k, 0.045 * k, 0.045 * k), sm('#5a5660', 0.35, { metalness: 0.7 }), this.hammer, 0, 0, 0.23 * k);
    const bc = document.createElement('canvas');
    bc.width = bc.height = 64;
    const b = bc.getContext('2d')!;
    const gr = b.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(10,8,14,0.5)');
    gr.addColorStop(1, 'rgba(10,8,14,0)');
    b.fillStyle = gr;
    b.fillRect(0, 0, 64, 64);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(0.7 * k, 0.7 * k), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.layers.set(1);
  }
  place(x: number, y: number, z: number, camera: THREE.Camera) {
    this.mesh.position.set(x, y, z);
    this.blob.position.set(x, y + 0.02, z);
    const c = camera.position;
    this.mesh.rotation.set(0, Math.atan2(c.x - x, c.z - z) + this.yaw, 0);
    this.mesh.visible = true;
    this.blob.visible = true;
  }
  draw(p: Pose) {
    this.yaw = (p.turn ?? 0) * 0.6;
    const f = p.face;
    // expression: lids, brows, mouth
    const lid = p.blink ? 1.4 : f === 'smug' || f === 'smirk' || f === 'sleepy' ? 0.95 : f === 'shock' ? 0.15 : f === 'laugh' ? 1.3 : 0.55;
    for (const l of this.lids) l.rotation.x = 1.6 - lid;
    const bro = f === 'angry' || f === 'determined' ? -0.35 : f === 'worried' ? 0.35 : f === 'shock' ? 0 : 0.05;
    const lift = f === 'shock' || f === 'worried' ? 0.012 : f === 'angry' ? -0.006 : 0;
    this.brows.forEach((b, i) => {
      const sx = i === 0 ? -1 : 1;
      b.rotation.z = Math.PI / 2 + sx * bro;
      b.position.y = (0.088 + lift) * (this.spec.height ?? 1.6) / 1.75;
    });
    const look = (p.look ?? 0) * 0.006;
    this.pupils.forEach((q, i) => (q.position.x = ((i === 0 ? -1 : 1) * 0.04 + look) * (this.spec.height ?? 1.6) / 1.75));
    const want = p.talk && p.talk > 1 ? 'open' : f === 'laugh' || f === 'shock' ? 'open' : f === 'smug' || f === 'neutral' ? 'smile' : f === 'smirk' ? 'smirk' : f === 'angry' || f === 'worried' ? 'frown' : 'flat';
    for (const [n, m] of Object.entries(this.mouths)) m.visible = n === want;
    if (want === 'open') this.mouths.open.scale.set(f === 'shock' ? 0.9 : 1.3, f === 'shock' ? 1.2 : 0.8, 0.5);
    this.head.rotation.set(0, 0, (p.tilt ?? 0) * 1.2);
    this.body.rotation.x = (p.lean ?? 0) * 0.6;
    // arms
    const ph = p.phase ?? 0;
    this.hammer.visible = p.arms === 'hammer';
    this.armL.rotation.set(0, 0, -0.12);
    this.foreL.rotation.set(-0.2, 0, 0);
    switch (p.arms) {
      case 'hammer': {
        const sw = Math.sin(ph * Math.PI);
        this.armR.rotation.set(-2.5 + 1.4 * sw, 0, 0.1);
        this.foreR.rotation.set(-0.9 + 0.7 * sw, 0, 0);
        break;
      }
      case 'point':
      case 'up':
        this.armR.rotation.set(-1.5, 0, 0.2);
        this.foreR.rotation.set(-0.1, 0, 0);
        break;
      case 'belly':
        this.armR.rotation.set(-0.3, 0, -0.3);
        this.foreR.rotation.set(-1.4, 0, 0);
        this.armL.rotation.set(-0.3, 0, 0.3);
        this.foreL.rotation.set(-1.4, 0, 0);
        break;
      case 'cross':
        this.armR.rotation.set(-0.4, 0, -0.2);
        this.foreR.rotation.set(-1.6, 0.6, 0);
        this.armL.rotation.set(-0.4, 0, 0.2);
        this.foreL.rotation.set(-1.6, -0.6, 0);
        break;
      default:
        this.armR.rotation.set(0, 0, 0.12);
        this.foreR.rotation.set(-0.2, 0, 0);
    }
  }
  hide() {
    this.mesh.visible = false;
    this.blob.visible = false;
  }
}

// ---------------------------------------------------------------- the pack's rounded cast (soft 3D, 21 motions)
import { figure } from './rounded';
import { blendPose, sample } from './rmoves';

/** Our poses mapped onto the pack's motions. */
function moveFor(p: Pose): string {
  if (p.walk !== undefined) return 'walk';
  if (p.talk && p.talk > 1) return 'talk';
  switch (p.arms) {
    case 'point': return 'point';
    case 'shrug': return 'shrug';
    case 'flail': return 'scared';
    case 'cross': return p.face === 'laugh' ? 'agree' : 'think';
    case 'belly': return 'agree';
    case 'up': return 'wave';
    case 'hammer': return 'gesture';
    case 'coin': case 'raise': return 'thumb';
    case 'grope': return 'think';
  }
  if (p.face === 'shock') return 'shock';
  if (p.face === 'worried') return 'sad';
  if (p.face === 'laugh') return 'agree';
  return 'idle';
}

export class RoundedActor implements ActorLike {
  mesh = new THREE.Group();
  blob: THREE.Mesh;
  colorMat = { uniforms: { uTint: { value: new THREE.Color() }, uRim: { value: new THREE.Color() } } as Record<string, { value: unknown }> };
  time = 0;
  private fig: { actor: THREE.Group; pose: (s: unknown, a: number, b: boolean) => void };
  private yaw = 0;
  constructor(readonly spec: CastSpec) {
    const dark = (h: string, k: number) => new THREE.Color(h).multiplyScalar(k).getHex();
    const style = spec.hat === 'bonnet' ? 'bob' : spec.mustache ? 'close' : spec.hat === 'beanie' ? 'curls' : 'swept';
    const detail = spec.waistcoat ? 'vest' : spec.scarf ? 'scarf' : spec.hat === 'bonnet' ? 'scarf' : 'zip';
    const hex = (h: string) => new THREE.Color(h).getHex();
    const woman = spec.hat === 'bonnet';
    const coat = !woman && (spec.hat === 'tricorn' || spec.hat === 'tophat' || !!spec.waistcoat);
    const hat = spec.hat === 'flatcap' || spec.hat === 'cap' ? 'cap' : spec.hat === 'beanie' ? 'none' : spec.hat;
    this.fig = figure({ clothes: hex(spec.body), trim: dark(spec.body, 0.65), shirt: hex(spec.shirt), pants: woman ? 0x2a2026 : dark(spec.body, 0.45),
      hair: hex(spec.hair), hairstyle: style, detail: coat ? 'vest' : detail, expression: 0.1,
      skin: spec.skin ? hex(spec.skin) : undefined, coat, dress: woman, apron: spec.apron ? hex(spec.apron) : undefined,
      hat, hatColor: hex(spec.hatColor), hatTrim: spec.hatStripes ? hex(spec.hatStripes) : undefined, round: spec.belly ?? 0 });
    const s = (spec.height ?? 1.6) / 2.38; // the pack's figures stand about 2.4 units tall
    this.fig.actor.scale.setScalar(s);
    this.mesh.add(this.fig.actor);
    this.mesh.traverse((o) => { (o as THREE.Mesh).castShadow = true; (o as THREE.Mesh).receiveShadow = true; });
    const bc = document.createElement('canvas');
    bc.width = bc.height = 64;
    const b = bc.getContext('2d')!;
    const gr = b.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(10,8,14,0.5)');
    gr.addColorStop(1, 'rgba(10,8,14,0)');
    b.fillStyle = gr;
    b.fillRect(0, 0, 64, 64);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.layers.set(1);
  }
  place(x: number, y: number, z: number, camera: THREE.Camera) {
    this.mesh.position.set(x, y, z);
    this.blob.position.set(x, y + 0.02, z);
    const c = camera.position;
    this.mesh.rotation.set(0, Math.atan2(c.x - x, c.z - z) + this.yaw, 0);
    this.mesh.visible = true;
    this.blob.visible = true;
  }
  private props: Record<string, THREE.Object3D> = {};
  private prop(kind: string): THREE.Object3D {
    if (this.props[kind]) return this.props[kind];
    const g = new THREE.Group();
    const M = (c: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      g.add(o);
      return o;
    };
    if (kind === 'hammer') {
      add(new THREE.CylinderGeometry(0.03, 0.035, 0.62, 12), M('#8a5a30'), 0, 0.12, 0.03).rotation.z = Math.PI / 2;
      add(new THREE.BoxGeometry(0.1, 0.24, 0.1), M('#5a5660', { metalness: 0.7, roughness: 0.35 }), 0.33, 0.12, 0.03);
    } else if (kind === 'lantern') {
      add(new THREE.TorusGeometry(0.06, 0.012, 6, 16), M('#24222a', { metalness: 0.5 }), 0, 0.2, 0);
      add(new THREE.BoxGeometry(0.2, 0.26, 0.2), new THREE.MeshStandardMaterial({ color: '#ffe0a0', emissive: '#ffb050', emissiveIntensity: 3 }), 0, 0.42, 0);
      add(new THREE.ConeGeometry(0.16, 0.1, 4), M('#24222a', { metalness: 0.5 }), 0, 0.3, 0).rotation.x = Math.PI;
    } else if (kind === 'jug') {
      const pts = [[0, 0], [0.13, 0], [0.16, 0.1], [0.15, 0.22], [0.07, 0.3], [0.06, 0.36], [0, 0.36]].map(([x, y]) => new THREE.Vector2(x, y));
      const j = add(new THREE.LatheGeometry(pts, 24), M('#c8b48a'), 0, 0.05, 0.16);
      j.rotation.x = -Math.PI / 2;
    } else if (kind === 'coin') {
      add(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 24), M('#c87a3a', { metalness: 0.85, roughness: 0.3 }), 0, 0.12, 0.05).rotation.x = Math.PI / 2;
    } else if (kind === 'key') {
      add(new THREE.TorusGeometry(0.05, 0.014, 8, 20), M('#b08a40', { metalness: 0.8, roughness: 0.3 }), 0, 0.12, 0.04);
      add(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 8), M('#b08a40', { metalness: 0.8, roughness: 0.3 }), 0, 0.26, 0.04);
      add(new THREE.BoxGeometry(0.05, 0.03, 0.012), M('#b08a40', { metalness: 0.8, roughness: 0.3 }), 0.025, 0.34, 0.04);
    } else if (kind === 'cup') {
      add(new THREE.CylinderGeometry(0.07, 0.055, 0.14, 16), M('#a8a8b0', { metalness: 0.6, roughness: 0.35 }), 0, 0.14, 0.08);
    }
    this.props[kind] = g;
    return g;
  }
  draw(p: Pose) {
    this.yaw = (p.turn ?? 0) * 0.6;
    const t = p.moveT ?? this.time + (this.spec.seed ?? 0) * 0.37;
    if (p.heading !== undefined) this.mesh.rotation.set(0, p.heading, 0);
    let st = sample(p.move ?? moveFor(p), t);
    if (p.moveFrom && (p.moveK ?? 1) < 1) st = blendPose(sample(p.moveFrom, t), st, Math.max(0, Math.min(1, p.moveK ?? 1)));
    if (p.talk !== undefined) (st as { mouth: number }).mouth = p.talk > 1 ? 0.15 + 0.12 * p.talk : 0.04; // lip sync on spoken lines only
    this.fig.pose(st, 0, !!p.blink);
    const wr = (this.fig as unknown as { wrists: THREE.Object3D[] }).wrists;
    for (const [i, kind] of [[1, p.prop], [0, p.propL]] as [number, string | undefined][]) {
      for (const o of Object.values(this.props)) if (o.parent === wr[i]) wr[i].remove(o);
      if (kind && kind !== 'none') wr[i].add(this.prop(kind + (i === 0 ? '' : '')));
    }
  }
  hide() {
    this.mesh.visible = false;
    this.blob.visible = false;
  }
}
