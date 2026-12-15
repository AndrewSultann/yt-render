// The cast, redrawn after a close look at the reference frames (ref 2 0:01, 0:15, 0:46; ref 4 0:03):
// - a big white round head (about a third of the figure), a thick ink outline, a soft grey shade on one side
// - a tuft of hair showing at the side, under the hat
// - the face: small upright oval eyes, short thick brows, a tiny mouth, all shifted towards where the head turns
// - a small torso in shaded, textured cloth (vests, waistcoats), stick arms and legs in ink, small black shoes
// - hats shaded like 3D objects, with a highlight
// Our own designs: no character of theirs is copied.
import * as THREE from 'three';
import { clamp01, rng } from './util';

export type Face = 'neutral' | 'smug' | 'determined' | 'angry' | 'laugh' | 'shock' | 'worried' | 'blow' | 'smirk' | 'sleepy';
export type Hat = 'flatcap' | 'tophat' | 'cap' | 'beanie' | 'tricorn' | 'bonnet' | 'none';
export type Arms = 'down' | 'hips' | 'point' | 'up' | 'lantern' | 'cross' | 'hammer' | 'blow' | 'belly' | 'flail' | 'coin' | 'shrug' | 'grope' | 'fan' | 'cough' | 'raise' | 'hang' | 'match' | 'knock';

export interface CastSpec {
  body: string; // vest / coat
  shirt: string; // sleeves are ink; this shows at the collar
  hat: Hat;
  hatColor: string;
  hair: string;
  height?: number; // metres, feet to crown
  belly?: number; // 0..1, a wider bottom
  mustache?: boolean;
  apron?: string;
  scarf?: string;
  waistcoat?: boolean; // buttons + watch chain
  /** round 92: drawn detail on the clothes, as the reference's cast wears it (stitched vests, striped caps, a dotted scarf) */
  hatStripes?: string;
  scarfDots?: string;
  /** round 131: pink cheek ovals, as on about half of the reference's cast (ref 1 0:06: the emperor and both guards; his wall
   *  soldier at 0:42 has none) */
  blush?: boolean;
  /** our own cast: a skin tone (default the reference's white) and a bean-shaped head (0 = round, 1 = a tall bean) */
  skin?: string;
  bean?: number;
  seed?: number;
}

export interface Pose {
  face: Face;
  turn?: number; // -1..1: features shift left/right (a three-quarter head)
  look?: number; // pupils
  bob?: number; // px
  lean?: number; // radians, about the feet
  tilt?: number; // head tilt, radians
  shake?: number; // px
  arms?: Arms;
  phase?: number; // 0..1 for arm actions (hammer swing, blow)
  /** a gesture easing in: the arms go from armsFrom to arms as armsK runs 0 to 1 (round 38: arms move, never snap) */
  armsFrom?: Arms;
  armsK?: number;
  walk?: number; // walk cycle phase in cycles; undefined = standing
  blink?: boolean;
  emanata?: number; // 0..1
  soot?: number; // 0..1: blackened by the blast
  squash?: number; // vertical squash (landing), 1 = none
  lanternLit?: boolean;
  /** what's stamped on the coin of arms 'coin' (default none: a plain gold coin; the worked example's is '$', wrong
   *  for most places and centuries) */
  coinMark?: string;
  /** lip sync: a mouth shape drawn over the face's own (1 closed smile, 2 small open, 3 teeth grin, 4 "O"),
   *  so the eyes and brows keep the face's expression while the mouth talks, like the reference's speakers */
  talk?: number;
  /** the rounded cast: a named motion (rmoves.ts), eased in from moveFrom as moveK runs 0 to 1, and props in the hands */
  move?: string;
  moveFrom?: string;
  moveK?: number;
  prop?: 'hammer' | 'lantern' | 'jug' | 'coin' | 'key' | 'cup' | 'none';
  propL?: 'hammer' | 'lantern' | 'jug' | 'coin' | 'key' | 'cup' | 'none';
  /** the rounded cast: the way the body faces (world yaw, radians; unset = towards the camera) and a clock for the move */
  heading?: number;
  moveT?: number;
  /** cold breath: puffs drift from the mouth; the value is a clock in seconds (round 48) */
  breath?: number;
}

const INK = '#141016';
const SKIN = '#fbf9f4';
const W = 512;
const H = 1024;
/** round 90: the canvas is drawn at twice its layout size. At 1x a mid shot magnified it about 2x at 1080 wide and every
 *  outline went soft (the reference's lines are crisp at 1:1); all drawing stays in the 512x1024 layout under a base scale */
const RES = 2;
const FEET = 1000;
const HEAD_R = 150;
const HEAD_Y = 318;
const T_TOP = 452;
const T_BOT = 690;

const vert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export class Actor {
  readonly mesh: THREE.Mesh;
  readonly blob: THREE.Mesh;
  readonly colorMat: THREE.ShaderMaterial;
  readonly normalMat: THREE.ShaderMaterial;
  protected ctx: CanvasRenderingContext2D;
  protected tex: THREE.CanvasTexture;
  private cloth: CanvasPattern;
  readonly height: number;
  protected last = '';

  constructor(readonly spec: CastSpec) {
    const cv = document.createElement('canvas');
    cv.width = W * RES;
    cv.height = H * RES;
    this.ctx = cv.getContext('2d')!;
    this.ctx.setTransform(RES, 0, 0, RES, 0, 0);
    this.tex = new THREE.CanvasTexture(cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    this.tex.generateMipmaps = true;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    // the figure from feet (y 1000) to crown (y 168) is 832 px; the hat adds more above
    this.height = (spec.height ?? 1.55) * (H / (FEET - (HEAD_Y - HEAD_R)));
    const width = this.height * (W / H);
    const geo = new THREE.PlaneGeometry(width, this.height);
    geo.translate(0, this.height / 2 - this.height * ((H - FEET) / H), 0);
    this.colorMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.tex }, uTint: { value: new THREE.Color(1, 1, 1) }, uRim: { value: new THREE.Color(0, 0, 0) }, uRimSide: { value: 1 } },
      vertexShader: vert,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; uniform vec3 uTint; uniform vec3 uRim; uniform float uRimSide;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(map, vUv);
          if (c.a < 0.5) discard;
          // the canvas is sRGB: the sampler hands back linear colour already
          float side = uRimSide > 0.0 ? vUv.x : 1.0 - vUv.x;
          float rim = smoothstep(0.5, 0.9, side) * 0.7 + 0.2;
          // the fire's rim light turns the near side warm without raising its brightness: added on top, it pushed
          // a white face past white and bloomed into a glare on the cheek (round 35)
          float f = uRim.r * 2.0 * rim;
          vec3 warm = vec3(1.0 + 0.3 * f, 1.0 - 0.08 * f, 1.0 - 0.45 * f);
          gl_FragColor = vec4(c.rgb * uTint * warm, 1.0);
        }`,
      side: THREE.DoubleSide,
    });
    this.normalMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.tex } },
      vertexShader: vert,
      fragmentShader: /* glsl */ `uniform sampler2D map; varying vec2 vUv;
        void main() { if (texture2D(map, vUv).a < 0.5) discard; gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0); }`,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.colorMat);
    this.mesh.userData.normalMaterial = this.normalMat;
    this.mesh.castShadow = true;
    this.mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    const bc = document.createElement('canvas');
    bc.width = bc.height = 128;
    const b = bc.getContext('2d')!;
    const gr = b.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(10,8,14,0.5)');
    gr.addColorStop(1, 'rgba(10,8,14,0)');
    b.fillStyle = gr;
    b.fillRect(0, 0, 128, 128);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.9, width * 0.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.layers.set(1);
    // woven cloth: fine noise and thread lines, multiplied over the clothes
    const pc = document.createElement('canvas');
    pc.width = pc.height = 64;
    const p = pc.getContext('2d')!;
    const r = rng(spec.seed ?? 7);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const v = 200 + Math.floor(r() * 45) + ((x + y) % 4 === 0 ? -18 : 0) + (y % 3 === 0 ? -10 : 0);
        p.fillStyle = `rgb(${v},${v},${v})`;
        p.fillRect(x, y, 1, 1);
      }
    this.cloth = this.ctx.createPattern(pc, 'repeat')!;
  }

  place(x: number, y: number, z: number, camera: THREE.Camera, flip = false) {
    this.mesh.position.set(x, y, z);
    this.blob.position.set(x, y + 0.02, z + 0.03);
    const c = camera.position;
    this.mesh.rotation.set(0, Math.atan2(c.x - x, c.z - z), 0);
    this.mesh.scale.x = flip ? -1 : 1;
    this.mesh.visible = true;
    this.blob.visible = true;
  }

  hide() {
    this.mesh.visible = false;
    this.blob.visible = false;
    this.mesh.position.set(0, -500, 0);
  }

  /** round 92: stripes running up a cap's crown, clipped to it, the outline drawn again over them */
  private stripes(path: () => void, col: string, x0: number, x1: number, yb: number, yt: number) {
    const c = this.ctx;
    c.save();
    path();
    c.clip();
    c.strokeStyle = col;
    c.lineWidth = 11;
    for (let x = x0 + 18; x < x1; x += 36) {
      c.beginPath();
      c.moveTo(x, yb + 4);
      c.quadraticCurveTo(x * 0.92, (yb + yt) / 2, x * 0.6, yt);
      c.stroke();
    }
    c.restore();
    path();
    c.strokeStyle = INK;
    c.lineWidth = 13;
    c.stroke();
  }

  /** round 92: a dashed stitch line just inside a piece of clothing's edge (the reference's vests are stitched round) */
  private stitch(path: () => void, cx: number, cy: number, sx: number, sy: number) {
    const c = this.ctx;
    c.save();
    path();
    c.clip();
    c.translate(cx, cy);
    c.scale(sx, sy);
    c.translate(-cx, -cy);
    path();
    c.setLineDash([13, 11]);
    c.lineWidth = 4 / Math.min(sx, sy);
    c.strokeStyle = 'rgba(250,244,230,0.6)';
    c.stroke();
    c.restore();
  }

  /** Shaded cloth: base colour, a soft light-to-shadow gradient, the weave. */
  private fillCloth(color: string, path: () => void, x0: number, y0: number, x1: number, y1: number) {
    const c = this.ctx;
    path();
    c.fillStyle = color;
    c.fill();
    c.save();
    path();
    c.clip();
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = this.cloth;
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.55, 'rgba(235,232,240,1)');
    g.addColorStop(1, 'rgba(150,140,165,1)');
    c.fillStyle = g;
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.globalCompositeOperation = 'screen';
    const hl = c.createRadialGradient(x0 + (x1 - x0) * 0.3, y0 + (y1 - y0) * 0.2, 2, x0 + (x1 - x0) * 0.3, y0 + (y1 - y0) * 0.2, (x1 - x0) * 0.6);
    hl.addColorStop(0, 'rgba(255,250,240,0.28)');
    hl.addColorStop(1, 'rgba(255,250,240,0)');
    c.fillStyle = hl;
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.restore();
    path();
    c.strokeStyle = INK;
    c.lineWidth = 12;
    c.stroke();
  }

  draw(p: Pose) {
    const key = JSON.stringify(p);
    if (key === this.last) return;
    this.last = key;
    const c = this.ctx;
    const s = this.spec;
    c.setTransform(RES, 0, 0, RES, 0, 0);
    c.clearRect(0, 0, W, H);
    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const squash = p.squash ?? 1;
    c.translate(W / 2 + (p.shake ?? 0), (p.bob ?? 0));
    c.translate(0, FEET);
    c.rotate(p.lean ?? 0);
    c.scale(1 / Math.sqrt(squash), squash);
    c.translate(0, -FEET);
    const soot = clamp01(p.soot ?? 0);
    const belly = s.belly ?? 0;

    // legs: ink sticks, a little bend; walking swings them
    const legX = 38 + belly * 8;
    const wk = p.walk;
    for (const side of [-1, 1]) {
      let fx = side * (legX + 10);
      let fy = FEET - 14;
      let kx = side * (legX + 4);
      let ky = (T_BOT + FEET) / 2;
      if (wk !== undefined) {
        const a = Math.sin((wk + (side > 0 ? 0.5 : 0)) * Math.PI * 2);
        fx += a * 46;
        fy -= Math.max(0, -Math.cos((wk + (side > 0 ? 0.5 : 0)) * Math.PI * 2)) * 30;
        kx += a * 30 + 10;
      }
      c.strokeStyle = INK;
      c.lineWidth = 18;
      c.beginPath();
      c.moveTo(side * legX * 0.8, T_BOT - 10);
      c.quadraticCurveTo(kx, ky, fx, fy);
      c.stroke();
      c.fillStyle = INK;
      c.beginPath();
      c.ellipse(fx + side * 16, fy + 4, 36, 16, side * 0.08, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.beginPath();
      c.ellipse(fx + side * 14, fy - 2, 18, 5, side * 0.08, 0, Math.PI * 2);
      c.fill();
    }

    // arms (behind or in front of the torso by pose)
    const arms = p.arms ?? 'down';
    const ph = p.phase ?? 0;
    const shY = T_TOP + 46;
    const dir = (p.turn ?? 0) < 0 ? -1 : 1;
    const handOf = (side: number, pose: Arms = arms): [number, number, number, number] => {
      // returns hand x, y and an elbow offset
      switch (pose) {
        case 'hips':
          return [side * 128, T_TOP + 150, side * 120, T_TOP + 80];
        case 'point':
          return side > 0 ? [235, shY - 70, 160, shY - 40] : [-118, T_BOT - 30, -120, T_TOP + 120];
        case 'up':
          return [side * 180, HEAD_Y - 110, side * 170, T_TOP - 20];
        case 'flail': {
          const a = Math.sin(ph * Math.PI * 2 * 3 + side) * 0.6;
          return [side * (170 + 30 * a), HEAD_Y - 60 + 80 * a, side * 160, T_TOP];
        }
        case 'lantern':
          return side > 0 ? [150, T_TOP + 60 - 90 * ph, 140, T_TOP + 120] : [-112, T_BOT - 40, -120, T_TOP + 120];
        case 'cross':
          return [side * -40, T_TOP + 110, side * 70, T_TOP + 130];
        case 'hammer': {
          const a = Math.sin(ph * Math.PI * 2);
          return side > 0 ? [150 + 40 * a, shY - 60 - 90 * a, 150, T_TOP + 40] : [-112, T_BOT - 40, -120, T_TOP + 120];
        }
        case 'knock': {
          // round 88: a hammer raised over his head and brought down in front of his vest onto a crate in front of him
          // (the blow reads against the white vest; the canvas is 512 wide, so a blow out to the side gets cut off).
          // Phase 0.25 is the hammer up, 0.75 the blow
          if (side < 0) return [-112, T_BOT - 36, -122, T_TOP + 120];
          const u = (1 - Math.sin(ph * Math.PI * 2)) / 2;
          return [125 - 60 * u, HEAD_Y - 130 + (T_BOT - 20 - (HEAD_Y - 130)) * u, 175 - 20 * u, T_TOP - 70 + 120 * u];
        }
        case 'blow':
          return side > 0 ? [80, HEAD_Y + 110, 140, T_TOP + 90] : [-112, T_BOT - 40, -120, T_TOP + 120];
        case 'belly':
          return [side * 50, T_TOP + 165, side * 115, T_TOP + 110];
        case 'coin':
          return side > 0 ? [130, T_TOP + 30, 150, T_TOP + 110] : [-60, T_TOP + 150, -115, T_TOP + 110];
        case 'shrug':
          return [side * 160, T_TOP + 20, side * 140, T_TOP + 90];
        case 'grope': {
          // feeling the way in the dark: both hands out ahead, patting the air
          const w = Math.sin(ph * Math.PI * 2 + (side === dir ? 0 : 1.7));
          return side === dir ? [dir * 225, shY - 34 + 14 * w, dir * 160, shY - 14] : [dir * 165, shY - 2 + 14 * w, dir * 40, shY + 40];
        }
        case 'fan': {
          // waving the flour away from his face; the other hand stays down
          const w = Math.sin(ph * Math.PI * 2 * 3);
          return side > 0 ? [(p.turn ?? 0) * 48 + 120 + 80 * w, HEAD_Y + 40 + 16 * Math.cos(ph * Math.PI * 2 * 6), 190, T_TOP - 10] : [-112, T_BOT - 36, -122, T_TOP + 120];
        }
        case 'match': {
          // a lit match held up, then lowered to the flour pile as phase runs 0 to 1 (round 50)
          if (side < 0) return [-118, T_BOT - 30, -120, T_TOP + 120];
          const e = Math.min(1, Math.max(0, ph));
          return [112 + 110 * e, shY + 10 + (T_BOT - 20 - (shY + 10)) * e, 170 + 30 * e, shY + 90 - 50 * e];
        }
        case 'hang':
          // the lantern lifted high to hook it on a beam (round 46)
          return side > 0 ? [200, HEAD_Y - 150, 236, shY - 90] : [-118, T_BOT - 30, -120, T_TOP + 120];
        case 'raise':
          // one hand up beside the head: making a point ("the air")
          return side < 0 ? [-215, HEAD_Y - 50, -205, T_TOP + 10] : [112, T_BOT - 36, 122, T_TOP + 120];
        case 'cough':
          return side > 0 ? [(p.turn ?? 0) * 48 + 18, HEAD_Y + 66, 150, T_TOP + 70] : [-112, T_BOT - 36, -122, T_TOP + 120];
        default:
          return [side * 112, T_BOT - 36, side * 122, T_TOP + 120];
      }
    };
    const drawArm = (side: number) => {
      let [hx, hy, ex, ey] = handOf(side);
      const k = p.armsFrom !== undefined ? clamp01(p.armsK ?? 1) : 1;
      if (k < 1) {
        const [hx0, hy0, ex0, ey0] = handOf(side, p.armsFrom);
        const e = k * k * (3 - 2 * k);
        hx = hx0 + (hx - hx0) * e;
        hy = hy0 + (hy - hy0) * e;
        ex = ex0 + (ex - ex0) * e;
        ey = ey0 + (ey - ey0) * e;
      }
      const sx = side * 82;
      c.strokeStyle = INK;
      c.lineWidth = 18;
      c.beginPath();
      c.moveTo(sx, shY);
      c.quadraticCurveTo(ex, ey, hx, hy);
      c.stroke();
      c.fillStyle = INK;
      c.beginPath();
      c.arc(hx, hy, 17, 0, Math.PI * 2);
      c.fill();
      if (side > 0 && (arms === 'lantern' || arms === 'hang')) this.lantern(hx, hy + 12, p.lanternLit ?? false);
      if (side > 0 && arms === 'hammer') this.hammer(hx, hy, Math.sin(ph * Math.PI * 2));
      if (side > 0 && arms === 'knock') this.hammer(hx, hy, 0, -0.35 + 2.55 * ((1 - Math.sin(ph * Math.PI * 2)) / 2), 1.3);
      if (side > 0 && arms === 'coin') this.coins(hx, hy, p.coinMark ?? '');
      if (side > 0 && (arms === 'match' || (p.armsFrom === 'match' && k < 0.5))) this.match(hx, hy, arms === 'match' ? ph : 1);
    };
    // a hand at the face (fanning, coughing) is drawn over the head; the other arm hangs behind the torso
    const late = arms === 'fan' || arms === 'cough' || arms === 'hang' || arms === 'match'; // 'hang' lifts the lantern over the hat brim; the match's flame rises past the face
    const front = !late && arms !== 'down' && arms !== 'point' && arms !== 'lantern' && arms !== 'hammer' && arms !== 'blow';
    if (late) drawArm(-1);
    else if (!front) {
      drawArm(-1);
      drawArm(1);
    }

    // torso: a rounded vest, wider at the bottom with a belly
    const tw = 92;
    const bw = 100 + belly * 40;
    const torso = () => {
      c.beginPath();
      c.moveTo(-tw, T_TOP + 30);
      c.quadraticCurveTo(-tw, T_TOP, -tw + 30, T_TOP);
      c.lineTo(tw - 30, T_TOP);
      c.quadraticCurveTo(tw, T_TOP, tw, T_TOP + 30);
      c.quadraticCurveTo(bw + 6, (T_TOP + T_BOT) / 2 + 30, bw - 8, T_BOT - 18);
      c.quadraticCurveTo(bw - 10, T_BOT + 4, bw - 40, T_BOT + 4);
      c.lineTo(-bw + 40, T_BOT + 4);
      c.quadraticCurveTo(-bw + 10, T_BOT + 4, -bw + 8, T_BOT - 18);
      c.quadraticCurveTo(-bw - 6, (T_TOP + T_BOT) / 2 + 30, -tw, T_TOP + 30);
      c.closePath();
    };
    this.fillCloth(s.body, torso, -bw - 10, T_TOP, bw + 10, T_BOT + 6);
    this.stitch(torso, 0, (T_TOP + T_BOT) / 2, 0.86, 0.91);
    // shirt collar and front
    c.save();
    torso();
    c.clip();
    c.fillStyle = s.shirt;
    c.beginPath();
    c.moveTo(-30, T_TOP - 4);
    c.lineTo(30, T_TOP - 4);
    c.lineTo(12, T_TOP + 120);
    c.lineTo(-12, T_TOP + 120);
    c.closePath();
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 6;
    c.stroke();
    if (s.apron) {
      const ap = () => {
        c.beginPath();
        c.moveTo(-70, T_TOP + 120);
        c.lineTo(70, T_TOP + 120);
        c.lineTo(bw - 6, T_BOT + 10);
        c.lineTo(-bw + 6, T_BOT + 10);
        c.closePath();
      };
      this.fillCloth(s.apron, ap, -bw, T_TOP + 120, bw, T_BOT + 10);
      c.save();
      this.stitch(ap, 0, (T_TOP + 120 + T_BOT) / 2, 0.84, 0.86);
      c.restore();
    }
    // buttons, pockets, chain
    c.fillStyle = s.waistcoat ? '#e8c35a' : '#2a2026';
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(0, T_TOP + 140 + i * 36, 7, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 3;
      c.stroke();
    }
    if (s.waistcoat) {
      c.strokeStyle = '#f0cf6a';
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(0, T_TOP + 176);
      c.quadraticCurveTo(-40, T_TOP + 215, -78, T_TOP + 168);
      c.stroke();
    } else {
      c.strokeStyle = INK;
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(-70, T_TOP + 150);
      c.lineTo(-36, T_TOP + 150);
      c.stroke();
    }
    c.restore();
    if (s.scarf) {
      const sc = () => {
        c.beginPath();
        c.moveTo(-60, T_TOP - 6);
        c.quadraticCurveTo(0, T_TOP + 34, 60, T_TOP - 6);
        c.lineTo(46, T_TOP + 22);
        c.quadraticCurveTo(0, T_TOP + 56, -46, T_TOP + 22);
        c.closePath();
      };
      this.fillCloth(s.scarf, sc, -60, T_TOP - 6, 60, T_TOP + 56);
      if (s.scarfDots) {
        c.save();
        sc();
        c.clip();
        c.fillStyle = s.scarfDots;
        for (let i = 0; i < 7; i++) {
          c.beginPath();
          c.arc(-48 + i * 16, T_TOP + 8 + 14 * Math.sin(i * 1.7) + (i % 2) * 8, 4.5, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();
        sc();
        c.strokeStyle = INK;
        c.lineWidth = 12;
        c.stroke();
      }
    }
    if (front) {
      drawArm(-1);
      drawArm(1);
    }

    // head
    c.save();
    c.translate(0, HEAD_Y);
    c.rotate(p.tilt ?? 0);
    const turn = p.turn ?? 0;
    const bean = s.bean ?? 0;
    const skin = s.skin ?? SKIN;
    const headPath = () => {
      c.beginPath();
      if (bean <= 0) c.arc(0, 0, HEAD_R, 0, Math.PI * 2);
      else {
        // a bean: a taller head, a broad crown, the jaw narrowing and the chin pushed towards the turn
        const rx = HEAD_R * (1 - 0.1 * bean);
        const top = -HEAD_R * (1 + 0.14 * bean);
        const bot = HEAD_R * (1 + 0.06 * bean);
        const cx = turn * 18 * bean;
        c.moveTo(0, top);
        c.bezierCurveTo(rx * 1.02, top, rx * 1.08, -HEAD_R * 0.2, rx * 0.96, HEAD_R * 0.25);
        c.bezierCurveTo(rx * 0.86, bot * 0.8, cx + rx * 0.4, bot, cx, bot);
        c.bezierCurveTo(cx - rx * 0.45, bot, -rx * 0.9, bot * 0.8, -rx * 0.98, HEAD_R * 0.25);
        c.bezierCurveTo(-rx * 1.08, -HEAD_R * 0.2, -rx * 1.02, top, 0, top);
        c.closePath();
      }
    };
    headPath();
    c.fillStyle = skin;
    c.fill();
    // soft shade on the side away from the turn
    c.save();
    headPath();
    c.clip();
    const sg = c.createRadialGradient(turn * 60 - 20, -40, HEAD_R * 0.4, turn * 30, 0, HEAD_R * 1.15);
    sg.addColorStop(0, 'rgba(0,0,0,0)');
    sg.addColorStop(0.75, 'rgba(60,55,80,0.05)');
    sg.addColorStop(1, 'rgba(60,55,80,0.22)');
    c.fillStyle = sg;
    c.fillRect(-HEAD_R, -HEAD_R, HEAD_R * 2, HEAD_R * 2);
    // hair: a tuft at the back side, under the hat
    c.fillStyle = s.hair;
    const hs = turn >= 0 ? -1 : 1;
    c.beginPath();
    c.moveTo(hs * HEAD_R, -70);
    c.quadraticCurveTo(hs * (HEAD_R - 70), -60, hs * (HEAD_R - 60), 10);
    c.quadraticCurveTo(hs * (HEAD_R - 40), 40, hs * (HEAD_R - 10), 50);
    c.lineTo(hs * (HEAD_R + 10), 60);
    c.lineTo(hs * (HEAD_R + 10), -80);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(20,16,22,0.5)';
    c.lineWidth = 4;
    c.stroke();
    if (soot > 0) {
      // round 37: cartoon soot is smudges with clean skin showing through (a clean ring round the eyes, the
      // middle of the face), never a flat dark face: flat, it read as a dark-skinned face, not a burnt one
      const smudge = (x: number, y: number, rx: number, ry: number, a: number) => {
        c.save();
        c.translate(x, y);
        c.scale(1, ry / rx);
        const g = c.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
        g.addColorStop(0, `rgba(48,40,42,${a * soot})`);
        g.addColorStop(0.6, `rgba(48,40,42,${a * soot * 0.75})`);
        g.addColorStop(1, 'rgba(48,40,42,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, rx, 0, Math.PI * 2);
        c.fill();
        c.restore();
      };
      const tx = turn * 48;
      smudge(tx - 10, -118, 150, 60, 0.85); // under the hat brim
      smudge(tx - 108, 46, 62, 50, 0.8); // cheeks
      smudge(tx + 104, 70, 56, 44, 0.75);
      smudge(tx + 18, 128, 70, 34, 0.8); // chin
      smudge(tx - 52, -46, 26, 16, 0.6); // a streak over one brow
      for (const [x, y, r] of [[-70, 96, 9], [64, -30, 7], [96, 6, 6], [-112, -10, 8], [30, 92, 6]]) smudge(tx + x, y, r, r, 0.95);
    }
    if (s.blush && soot < 0.5) {
      // round 131: a soft pink oval low and outside each eye, wider than tall
      const tx = turn * 48;
      for (const side of [-1, 1]) {
        c.save();
        c.translate(tx + side * 72, 34);
        c.scale(1, 0.55);
        const g = c.createRadialGradient(0, 0, 2, 0, 0, 24);
        g.addColorStop(0, 'rgba(240,128,142,0.92)');
        g.addColorStop(0.6, 'rgba(240,128,142,0.65)');
        g.addColorStop(1, 'rgba(240,128,142,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, 24, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    }
    c.restore();
    headPath();
    c.strokeStyle = INK;
    // the reference's heads carry a heavy ink line (about 5% of the head's width; strip_lipsync_0012)
    c.lineWidth = 16;
    c.stroke();
    this.face(p, turn, 0); // ink lines stay ink: the soot is smudges now, the face stays light
    this.hat(turn, soot);
    c.restore();
    if (late) drawArm(1);
    this.breath(p);
    this.emanata(p);
    c.restore();
    this.tex.needsUpdate = true;
  }

  private viseme(k: number, tx: number, soot: number) {
    const c = this.ctx;
    const line = soot > 0.5 ? '#ffffff' : INK;
    c.strokeStyle = line;
    c.lineJoin = 'round';
    if (k === 1) {
      c.lineWidth = 7;
      c.beginPath();
      c.moveTo(tx - 20, 62);
      c.quadraticCurveTo(tx, 74, tx + 20, 62);
      c.stroke();
    } else if (k === 2) {
      c.fillStyle = '#4a1a20';
      c.beginPath();
      c.ellipse(tx, 68, 21, 11, 0, 0, Math.PI * 2);
      c.fill();
      c.save();
      c.clip();
      c.fillStyle = '#ffffff';
      c.fillRect(tx - 24, 55, 48, 7);
      c.restore();
      c.lineWidth = 6;
      c.stroke();
    } else if (k === 3) {
      // the teeth grin: a white band with tooth lines, a dark outline
      const x0 = tx - 32;
      const y0 = 54;
      const w = 64;
      const h = 28;
      c.beginPath();
      c.moveTo(x0 + 8, y0);
      c.lineTo(x0 + w - 8, y0);
      c.quadraticCurveTo(x0 + w, y0, x0 + w - 2, y0 + 10);
      c.quadraticCurveTo(x0 + w - 8, y0 + h, x0 + w / 2, y0 + h);
      c.quadraticCurveTo(x0 + 8, y0 + h, x0 + 2, y0 + 10);
      c.quadraticCurveTo(x0, y0, x0 + 8, y0);
      c.closePath();
      c.fillStyle = '#ffffff';
      c.fill();
      c.save();
      c.clip();
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(x0, y0 + h * 0.5);
      c.lineTo(x0 + w, y0 + h * 0.5);
      for (let i = 1; i < 6; i++) {
        c.moveTo(x0 + (w * i) / 6, y0);
        c.lineTo(x0 + (w * i) / 6, y0 + h);
      }
      c.stroke();
      c.restore();
      c.lineWidth = 7;
      c.stroke();
    } else {
      c.fillStyle = '#4a1a20';
      c.beginPath();
      c.ellipse(tx, 70, 15, 20, 0, 0, Math.PI * 2);
      c.fill();
      c.save();
      c.clip();
      c.fillStyle = '#e07a78';
      c.beginPath();
      c.ellipse(tx, 88, 13, 8, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
      c.lineWidth = 6;
      c.stroke();
    }
    c.strokeStyle = INK;
  }

  private face(p: Pose, turn: number, soot: number) {
    const c = this.ctx;
    const tx = turn * 48;
    const look = (p.look ?? 0) * 6;
    const ex = 40;
    const ey = 6;
    c.fillStyle = INK;
    c.strokeStyle = INK;
    const eyes = (rx = 10, ry = 15, lid = 0) => {
      for (const side of [-1, 1]) {
        const x = tx + side * ex + look;
        if (soot > 0.5) {
          c.fillStyle = '#ffffff';
          c.beginPath();
          c.ellipse(x, ey, rx + 9, ry + 8, 0, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = INK;
        }
        c.beginPath();
        if (p.blink) c.ellipse(x, ey + 4, rx + 3, 3.5, 0, 0, Math.PI * 2);
        else c.ellipse(x, ey, rx, ry, 0, 0, Math.PI * 2);
        c.fill();
        if (lid > 0 && !p.blink) {
          // a heavy lid: covers the top of the eye with a straight line
          c.fillStyle = soot > 0.5 ? '#2c2628' : (this.spec.skin ?? SKIN);
          c.fillRect(x - rx - 3, ey - ry - 3, rx * 2 + 6, ry * 2 * lid + 3);
          c.fillStyle = INK;
          c.lineWidth = 7;
          c.beginPath();
          c.moveTo(x - rx - 8, ey - ry + ry * 2 * lid);
          c.lineTo(x + rx + 6, ey - ry + ry * 2 * lid - 2);
          c.stroke();
        }
      }
    };
    const brows = (inner: number, outer: number, y = -34, w = 11) => {
      c.lineWidth = w;
      c.strokeStyle = soot > 0.5 ? '#ffffff' : INK;
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(tx + side * 20, y + inner);
        c.lineTo(tx + side * 60, y + outer);
        c.stroke();
      }
      c.strokeStyle = INK;
    };
    const mouth = (draw: () => void, w = 7) => {
      if (p.talk) return; // the viseme below replaces it
      c.lineWidth = w;
      c.strokeStyle = soot > 0.5 ? '#ffffff' : INK;
      c.beginPath();
      draw();
      c.stroke();
      c.strokeStyle = INK;
    };
    switch (p.face) {
      case 'neutral':
        eyes();
        brows(0, -2);
        mouth(() => {
          c.moveTo(tx - 14, 64);
          c.lineTo(tx + 14, 64);
        });
        break;
      case 'smug':
        eyes(10, 14, 0.45);
        brows(-2, 4, -30);
        mouth(() => {
          c.moveTo(tx - 16, 66);
          c.quadraticCurveTo(tx + 4, 70, tx + 20, 58);
        });
        break;
      case 'sleepy':
        eyes(10, 14, 0.55);
        brows(4, 4, -26);
        mouth(() => {
          c.moveTo(tx - 12, 66);
          c.lineTo(tx + 12, 66);
        });
        break;
      case 'determined':
        eyes(10, 14, 0.25);
        brows(12, -6);
        mouth(() => {
          c.moveTo(tx - 18, 66);
          c.lineTo(tx + 18, 62);
        });
        break;
      case 'smirk':
        eyes(10, 15);
        brows(2, -6);
        mouth(() => {
          c.moveTo(tx - 18, 64);
          c.quadraticCurveTo(tx + 6, 72, tx + 24, 54);
        });
        break;
      case 'angry':
        eyes(10, 14);
        brows(22, -10, -36, 13);
        mouth(() => {
          c.moveTo(tx - 22, 74);
          c.quadraticCurveTo(tx, 56, tx + 22, 74);
        });
        break;
      case 'worried':
        eyes(10, 15);
        brows(-14, 6, -38);
        mouth(() => {
          c.moveTo(tx - 20, 70);
          c.bezierCurveTo(tx - 8, 60, tx + 8, 78, tx + 20, 66);
        });
        break;
      case 'laugh': {
        c.lineWidth = 9;
        c.strokeStyle = INK;
        for (const side of [-1, 1]) {
          c.beginPath();
          c.arc(tx + side * ex, ey + 10, 14, Math.PI * 1.1, Math.PI * 1.9);
          c.stroke();
        }
        brows(-6, 2, -40);
        c.fillStyle = '#4a1a20';
        c.beginPath();
        c.moveTo(tx - 40, 46);
        c.quadraticCurveTo(tx, 52, tx + 40, 46);
        c.quadraticCurveTo(tx + 34, 104, tx, 106);
        c.quadraticCurveTo(tx - 34, 104, tx - 40, 46);
        c.closePath();
        c.fill();
        c.lineWidth = 7;
        c.stroke();
        c.fillStyle = '#e07a78';
        c.beginPath();
        c.ellipse(tx, 92, 18, 9, 0, 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'shock': {
        for (const side of [-1, 1]) {
          c.fillStyle = '#ffffff';
          c.beginPath();
          c.arc(tx + side * 40, ey - 2, 24, 0, Math.PI * 2);
          c.fill();
          c.lineWidth = 7;
          c.strokeStyle = INK;
          c.stroke();
          c.fillStyle = INK;
          c.beginPath();
          c.arc(tx + side * 40 + look, ey - 2, 7, 0, Math.PI * 2);
          c.fill();
        }
        brows(-8, -2, -50);
        c.fillStyle = '#4a1a20';
        c.beginPath();
        c.ellipse(tx + look * 0.3, 70, 12, 16, 0, 0, Math.PI * 2);
        c.fill();
        c.lineWidth = 6;
        c.strokeStyle = soot > 0.5 ? '#ffffff' : INK;
        c.stroke();
        break;
      }
      case 'blow': {
        eyes(9, 12, 0.3);
        brows(8, -4);
        // puffed cheeks and a small round mouth
        c.fillStyle = '#f4d9d2';
        for (const side of [-1, 1]) {
          c.beginPath();
          c.arc(tx + side * 58, 50, 22, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = INK;
        c.beginPath();
        c.ellipse(tx + 22, 62, 9, 8, 0, 0, Math.PI * 2);
        c.fill();
        break;
      }
    }
    if (p.talk) this.viseme(p.talk, tx, soot);
    if (this.spec.mustache) {
      c.fillStyle = soot > 0.5 ? '#111' : '#3b2a22';
      c.strokeStyle = INK;
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(tx, 44);
      c.bezierCurveTo(tx - 20, 34, tx - 46, 40, tx - 62, 30);
      c.bezierCurveTo(tx - 58, 54, tx - 26, 60, tx, 52);
      c.bezierCurveTo(tx + 26, 60, tx + 58, 54, tx + 62, 30);
      c.bezierCurveTo(tx + 46, 40, tx + 20, 34, tx, 44);
      c.closePath();
      c.fill();
      c.stroke();
    }
  }

  private hat(turn: number, soot: number) {
    const c = this.ctx;
    const s = this.spec;
    const tone = (base: string, x0: number, y0: number, x1: number, y1: number, path: () => void, gloss = 0.35) => {
      path();
      c.fillStyle = base;
      c.fill();
      c.save();
      path();
      c.clip();
      c.globalCompositeOperation = 'multiply';
      const g = c.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.6, '#d8d4e0');
      g.addColorStop(1, '#7a7090');
      c.fillStyle = g;
      c.fillRect(x0 - 10, y0 - 10, x1 - x0 + 20, y1 - y0 + 20);
      c.globalCompositeOperation = 'screen';
      const hx = x0 + (x1 - x0) * (0.32 - turn * 0.1);
      const hl = c.createRadialGradient(hx, y0 + (y1 - y0) * 0.3, 1, hx, y0 + (y1 - y0) * 0.3, (x1 - x0) * 0.35);
      hl.addColorStop(0, `rgba(255,255,255,${gloss})`);
      hl.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = hl;
      c.fillRect(x0 - 10, y0 - 10, x1 - x0 + 20, y1 - y0 + 20);
      if (soot > 0) {
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = soot * 0.7;
        c.fillStyle = '#1d1a1b';
        c.fillRect(x0 - 10, y0 - 10, x1 - x0 + 20, y1 - y0 + 20);
        c.globalAlpha = 1;
      }
      c.restore();
      path();
      c.strokeStyle = INK;
      c.lineWidth = 13;
      c.stroke();
    };
    const tilt = turn * 0.06;
    c.save();
    c.rotate(tilt);
    switch (s.hat) {
      case 'flatcap': {
        // a flat cap: a wide puffy crown with the peak to the turn side
        const crown = () => {
          c.beginPath();
          c.moveTo(-HEAD_R - 6, -48);
          c.bezierCurveTo(-HEAD_R - 10, -150, HEAD_R - 10, -175, HEAD_R + 8, -70);
          c.quadraticCurveTo(HEAD_R - 10, -36, 0, -40);
          c.quadraticCurveTo(-HEAD_R + 20, -36, -HEAD_R - 6, -48);
          c.closePath();
        };
        tone(s.hatColor, -HEAD_R, -170, HEAD_R, -36, crown, 0.25);
        if (s.hatStripes) this.stripes(crown, s.hatStripes, -HEAD_R, HEAD_R, -36, -175);
        const ps = turn >= 0 ? 1 : -1;
        const peak = () => {
          c.beginPath();
          c.moveTo(ps * 10, -48);
          c.quadraticCurveTo(ps * (HEAD_R + 30), -70, ps * (HEAD_R + 50), -40);
          c.quadraticCurveTo(ps * (HEAD_R + 10), -26, ps * 10, -38);
          c.closePath();
        };
        tone(s.hatColor, -HEAD_R, -70, HEAD_R + 50, -26, peak, 0.2);
        // a stitched seam
        c.strokeStyle = 'rgba(20,16,22,0.45)';
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(-HEAD_R + 30, -60);
        c.bezierCurveTo(-60, -150, 60, -150, HEAD_R - 20, -80);
        c.stroke();
        break;
      }
      case 'tophat': {
        const brim = () => {
          c.beginPath();
          c.ellipse(0, -HEAD_R + 40, HEAD_R + 34, 24, 0, 0, Math.PI * 2);
        };
        const body = () => {
          c.beginPath();
          c.moveTo(-96, -HEAD_R + 40);
          c.lineTo(-104, -HEAD_R - 118);
          c.quadraticCurveTo(0, -HEAD_R - 140, 104, -HEAD_R - 118);
          c.lineTo(96, -HEAD_R + 40);
          c.quadraticCurveTo(0, -HEAD_R + 60, -96, -HEAD_R + 40);
          c.closePath();
        };
        tone(s.hatColor, -HEAD_R - 34, -HEAD_R + 16, HEAD_R + 34, -HEAD_R + 64, brim, 0.3);
        tone(s.hatColor, -104, -HEAD_R - 140, 104, -HEAD_R + 50, body, 0.55);
        const band = () => {
          c.beginPath();
          c.moveTo(-97, -HEAD_R + 6);
          c.lineTo(-99, -HEAD_R - 26);
          c.quadraticCurveTo(0, -HEAD_R - 10, 99, -HEAD_R - 26);
          c.lineTo(97, -HEAD_R + 6);
          c.quadraticCurveTo(0, -HEAD_R + 26, -97, -HEAD_R + 6);
          c.closePath();
        };
        tone('#7a1f2a', -99, -HEAD_R - 30, 99, -HEAD_R + 26, band, 0.3);
        break;
      }
      case 'cap': {
        const crown = () => {
          c.beginPath();
          c.moveTo(-HEAD_R + 4, -40);
          c.bezierCurveTo(-HEAD_R + 4, -190, HEAD_R - 4, -190, HEAD_R - 4, -40);
          c.quadraticCurveTo(0, -60, -HEAD_R + 4, -40);
          c.closePath();
        };
        tone(s.hatColor, -HEAD_R, -190, HEAD_R, -40, crown, 0.3);
        if (s.hatStripes) this.stripes(crown, s.hatStripes, -HEAD_R, HEAD_R, -40, -190);
        const ps = turn >= 0 ? 1 : -1;
        const peak = () => {
          c.beginPath();
          c.ellipse(ps * 50, -44, 100, 20, ps * 0.05, 0, Math.PI * 2);
        };
        tone(s.hatColor, ps * 50 - 100, -64, ps * 50 + 100, -24, peak, 0.2);
        c.fillStyle = INK;
        c.beginPath();
        c.arc(0, -158, 12, 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'tricorn': {
        // a 1730s tricorn: a low crown, the brim cocked up into three points (two at the sides, one to the front)
        const crown = () => {
          c.beginPath();
          c.moveTo(-HEAD_R + 14, -60);
          c.bezierCurveTo(-HEAD_R + 6, -170, HEAD_R - 6, -170, HEAD_R - 14, -60);
          c.closePath();
        };
        tone(s.hatColor, -HEAD_R, -170, HEAD_R, -60, crown, 0.3);
        const fx = turn * 60;
        const brim = () => {
          c.beginPath();
          c.moveTo(-HEAD_R - 58, -118); // left point, cocked high
          c.quadraticCurveTo(-HEAD_R + 10, -60, fx - 10, -18); // down to the front point
          c.lineTo(fx + 10, -18);
          c.quadraticCurveTo(HEAD_R - 10, -60, HEAD_R + 58, -118); // up to the right point
          c.quadraticCurveTo(HEAD_R - 10, -96, fx, -74);
          c.quadraticCurveTo(-HEAD_R + 10, -96, -HEAD_R - 58, -118);
          c.closePath();
        };
        tone(s.hatColor, -HEAD_R - 58, -120, HEAD_R + 58, -18, brim, 0.35);
        // gold braid along the brim's edge
        c.strokeStyle = s.hatStripes ?? 'rgba(214,170,74,0.9)';
        c.lineWidth = 6;
        c.beginPath();
        c.moveTo(-HEAD_R - 46, -112);
        c.quadraticCurveTo(-HEAD_R + 14, -66, fx - 6, -26);
        c.moveTo(fx + 6, -26);
        c.quadraticCurveTo(HEAD_R - 14, -66, HEAD_R + 46, -112);
        c.stroke();
        break;
      }
      case 'bonnet': {
        // a mob cap: a soft gathered linen cap with a frill, the 1730s working woman's
        const b = () => {
          c.beginPath();
          c.moveTo(-HEAD_R - 16, -20);
          c.bezierCurveTo(-HEAD_R - 30, -210, HEAD_R + 30, -210, HEAD_R + 16, -20);
          c.quadraticCurveTo(0, -70, -HEAD_R - 16, -20);
          c.closePath();
        };
        tone(s.hatColor, -HEAD_R - 30, -210, HEAD_R + 30, -20, b, 0.15);
        c.strokeStyle = 'rgba(20,16,22,0.35)';
        c.lineWidth = 4;
        for (let i = 0; i < 9; i++) {
          const a = -2.6 + i * 0.4;
          c.beginPath();
          c.arc(Math.cos(a) * (HEAD_R + 6), -40 + Math.sin(a) * 40, 16, 0, Math.PI);
          c.stroke();
        }
        if (s.hatStripes) {
          c.fillStyle = s.hatStripes;
          c.beginPath();
          c.roundRect(-HEAD_R + 10, -92, HEAD_R * 2 - 20, 16, 8);
          c.fill();
        }
        break;
      }
      case 'beanie': {
        const b = () => {
          c.beginPath();
          c.moveTo(-HEAD_R + 2, -40);
          c.bezierCurveTo(-HEAD_R, -200, HEAD_R, -200, HEAD_R - 2, -40);
          c.quadraticCurveTo(0, -54, -HEAD_R + 2, -40);
          c.closePath();
        };
        tone(s.hatColor, -HEAD_R, -200, HEAD_R, -40, b, 0.2);
        c.strokeStyle = 'rgba(20,16,22,0.35)';
        c.lineWidth = 5;
        for (let i = -4; i <= 4; i++) {
          c.beginPath();
          c.moveTo(i * 30, -50);
          c.lineTo(i * 26, -150);
          c.stroke();
        }
        const fold = () => {
          c.beginPath();
          c.roundRect(-HEAD_R + 2, -84, HEAD_R * 2 - 4, 44, 16);
        };
        tone(s.hatColor, -HEAD_R, -84, HEAD_R, -40, fold, 0.2);
        break;
      }
      default:
        break;
    }
    c.restore();
  }

  private match(hx: number, hy: number, ph: number) {
    const c = this.ctx;
    const e = Math.min(1, Math.max(0, ph));
    // held up, then tipped down and out towards the pile
    let dx = 0.45 * e;
    let dy = -1 + 1.9 * e;
    const n = Math.hypot(dx, dy) || 1;
    dx /= n;
    dy /= n;
    const tx = hx + dx * 96;
    const ty = hy + dy * 96;
    c.strokeStyle = INK;
    c.lineWidth = 16;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(hx, hy);
    c.lineTo(tx, ty);
    c.stroke();
    c.strokeStyle = '#e8c48a';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(hx + dx * 6, hy + dy * 6);
    c.lineTo(tx - dx * 4, ty - dy * 4);
    c.stroke();
    // the flame always points up
    const flame = (w: number, h: number, col: string, oy: number) => {
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(tx, ty - h + oy);
      c.quadraticCurveTo(tx + w, ty - h * 0.25 + oy, tx, ty + w * 0.6 + oy);
      c.quadraticCurveTo(tx - w, ty - h * 0.25 + oy, tx, ty - h + oy);
      c.fill();
    };
    c.lineWidth = 6;
    flame(34, 92, INK, 0);
    flame(27, 81, '#ff8a2a', -4);
    flame(14, 48, '#ffe07a', -3);
  }

  private breath(p: Pose) {
    if (p.breath === undefined) return;
    const c = this.ctx;
    const dir = (p.turn ?? 0) >= 0 ? 1 : -1;
    const mx = (p.turn ?? 0) * 48 + dir * 34;
    // each puff is three circles: ink on all of them first, then white over all, so only the outer edge is inked
    for (let i = 0; i < 3; i++) {
      const age = (((p.breath * 0.85 + i / 3) % 1) + 1) % 1;
      const a = (1 - age) * Math.min(1, age / 0.12);
      if (a <= 0.02) continue;
      const x = mx + dir * (50 + 130 * age);
      const y = HEAD_Y + 84 - 74 * age;
      const r = 16 + 30 * age;
      const blobs: [number, number, number][] = [[x, y, r], [x + dir * r * 0.85, y - r * 0.3, r * 0.75], [x - dir * r * 0.55, y + r * 0.25, r * 0.6]];
      c.globalAlpha = a;
      c.fillStyle = INK;
      for (const [bx, by, br] of blobs) {
        c.beginPath();
        c.arc(bx, by, br + 6, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#f3f6ff';
      for (const [bx, by, br] of blobs) {
        c.beginPath();
        c.arc(bx, by, br, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.globalAlpha = 1;
  }

  private emanata(p: Pose) {
    const c = this.ctx;
    const k = clamp01(p.emanata ?? 0);
    if (k <= 0) return;
    c.strokeStyle = INK;
    c.lineWidth = 9;
    if (p.face === 'shock' || p.face === 'angry') {
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI * 0.95 + (i / 6) * Math.PI * 0.9;
        const r0 = HEAD_R + 30;
        const r1 = r0 + 46 * k;
        c.beginPath();
        c.moveTo(Math.cos(a) * r0, HEAD_Y + Math.sin(a) * r0);
        c.lineTo(Math.cos(a) * r1, HEAD_Y + Math.sin(a) * r1);
        c.stroke();
      }
    }
    if (p.face === 'shock' || p.face === 'worried') {
      c.fillStyle = '#8fd0f5';
      const dx = (p.turn ?? 0) >= 0 ? -118 : 118;
      const dy = HEAD_Y - 44 + 26 * (1 - k);
      c.beginPath();
      c.moveTo(dx, dy - 34);
      c.quadraticCurveTo(dx + 24, dy + 6, dx, dy + 16);
      c.quadraticCurveTo(dx - 24, dy + 6, dx, dy - 34);
      c.globalAlpha = k;
      c.fill();
      c.lineWidth = 6;
      c.stroke();
      c.globalAlpha = 1;
    }
    if (p.face === 'laugh') {
      for (const side of [-1, 1])
        for (let i = 0; i < 3; i++) {
          const a = (side > 0 ? -0.45 : Math.PI + 0.45) + (i - 1) * 0.32 * side;
          const r0 = HEAD_R + 22;
          const r1 = r0 + 32 * k;
          c.beginPath();
          c.moveTo(Math.cos(a) * r0, HEAD_Y - 26 + Math.sin(a) * r0);
          c.lineTo(Math.cos(a) * r1, HEAD_Y - 26 + Math.sin(a) * r1);
          c.stroke();
        }
    }
    if (p.face === 'angry') {
      // steam puffs off the top
      c.fillStyle = 'rgba(255,255,255,0.9)';
      c.lineWidth = 6;
      for (const side of [-1, 1]) {
        const x = side * 120;
        const y = HEAD_Y - HEAD_R - 40 - 30 * k;
        c.beginPath();
        c.arc(x, y, 22 * k, 0, Math.PI * 2);
        c.arc(x + side * 26, y - 22, 16 * k, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      }
    }
    if (p.face === 'blow') {
      c.strokeStyle = 'rgba(255,255,255,0.95)';
      c.lineWidth = 7;
      // the puff leaves on the side he's turned to (the hook: Mole blows out the lamp on his left)
      const dir = (p.turn ?? 0) < -0.05 ? -1 : 1;
      for (let i = 0; i < 3; i++) {
        const y = HEAD_Y + 50 + (i - 1) * 22;
        c.beginPath();
        c.moveTo(dir * 110, y);
        c.lineTo(dir * (110 + 70 * k), y + (i - 1) * 10);
        c.stroke();
      }
    }
  }

  private lantern(x: number, y: number, lit: boolean) {
    const c = this.ctx;
    c.strokeStyle = INK;
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(x, y - 12);
    c.lineTo(x, y + 4);
    c.stroke();
    c.fillStyle = lit ? '#ffd98a' : '#5a5560';
    c.beginPath();
    c.roundRect(x - 26, y + 4, 52, 66, 10);
    c.fill();
    c.stroke();
    if (lit) {
      c.fillStyle = '#fff6d8';
      c.beginPath();
      c.ellipse(x, y + 40, 9, 16, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#2a2428';
    c.fillRect(x - 30, y + 2, 60, 10);
    c.fillRect(x - 30, y + 66, 60, 10);
  }

  private hammer(x: number, y: number, a: number, rot?: number, size = 1) {
    const c = this.ctx;
    c.save();
    c.translate(x, y);
    c.rotate(rot ?? -0.6 + a * 0.9);
    c.scale(size, size);
    c.fillStyle = '#8a5a34';
    c.strokeStyle = INK;
    c.lineWidth = 6;
    c.beginPath();
    c.roundRect(-8, -90, 16, 110, 6);
    c.fill();
    c.stroke();
    c.fillStyle = '#6a6a72';
    c.beginPath();
    c.roundRect(-34, -112, 68, 30, 6);
    c.fill();
    c.stroke();
    c.restore();
  }

  private coins(x: number, y: number, mark: string) {
    const c = this.ctx;
    c.fillStyle = '#e9c057';
    c.strokeStyle = INK;
    c.lineWidth = 5;
    c.beginPath();
    c.ellipse(x, y - 30, 40, 46, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    if (mark) {
      c.fillStyle = INK;
      c.font = '900 40px Inter';
      c.textAlign = 'center';
      c.fillText(mark, x, y - 16);
    } else {
      c.lineWidth = 3; // a plain coin: a raised rim
      c.beginPath();
      c.ellipse(x, y - 30, 28, 33, 0, 0, Math.PI * 2);
      c.stroke();
    }
  }
}
