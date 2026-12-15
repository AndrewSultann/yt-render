// Painted materials: every surface gets a hand-painted colour map and a bump map, drawn in code from a
// seed (so every Remotion worker paints the same pixels). The look is the the reference set: real
// materials (brick, plaster, cobbles, tiles, wood, stone) with inked joints, soft-lit, not flat fills.
import * as THREE from 'three';
import { rng } from './util';

type Ctx = CanvasRenderingContext2D;
type R = () => number;

const col = new THREE.Color();
function rgba(hex: string, a: number, k = 1) {
  col.set(hex).multiplyScalar(k);
  // canvas works in sRGB: read the colour back without three's linear conversion
  const [r, g, b] = [col.r, col.g, col.b].map((v) => Math.round(THREE.MathUtils.clamp(Math.pow(v, 1 / 2.2) * 255, 0, 255)));
  return `rgba(${r},${g},${b},${a})`;
}
/** A hex colour nudged in value and warmth: the per-brick, per-stone variation. */
function vary(hex: string, r: R, v = 0.12, warm = 0.04) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  hsl.l = THREE.MathUtils.clamp(hsl.l * (1 + (r() - 0.5) * 2 * v), 0, 1);
  hsl.h = (hsl.h + (r() - 0.5) * warm + 1) % 1;
  hsl.s = THREE.MathUtils.clamp(hsl.s * (1 + (r() - 0.5) * 0.3), 0, 1);
  c.setHSL(hsl.h, hsl.s, hsl.l);
  return '#' + c.getHexString();
}

function makeCanvas(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return { cv, c: cv.getContext('2d')! };
}

/** Draw at (x, y) and at its wrapped copies, so the texture tiles without seams. */
function wrap(W: number, H: number, x: number, y: number, rad: number, f: (x: number, y: number) => void) {
  for (const dx of [-W, 0, W])
    for (const dy of [-H, 0, H]) {
      const px = x + dx;
      const py = y + dy;
      if (px + rad > 0 && px - rad < W && py + rad > 0 && py - rad < H) f(px, py);
    }
}

/** Soft round stains: the low-frequency mottling that stops a wall reading as a fill. */
function stains(c: Ctx, W: number, H: number, r: R, n: number, rmin: number, rmax: number, tones: string[], alpha: number) {
  for (let i = 0; i < n; i++) {
    const x = r() * W;
    const y = r() * H;
    const rad = rmin + r() * (rmax - rmin);
    const tone = tones[Math.floor(r() * tones.length)];
    const a = alpha * (0.4 + r() * 0.6);
    const sx = 0.6 + r() * 0.8;
    wrap(W, H, x, y, rad * 1.4, (px, py) => {
      c.save();
      c.translate(px, py);
      c.scale(sx, 1 / sx);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, rad);
      g.addColorStop(0, rgba(tone, a));
      g.addColorStop(1, rgba(tone, 0));
      c.fillStyle = g;
      c.fillRect(-rad, -rad, rad * 2, rad * 2);
      c.restore();
    });
  }
}

/** Fine grain: tiny dots of light and dark. */
function speckle(c: Ctx, W: number, H: number, r: R, n: number, size: number, tones: string[], alpha: number) {
  for (let i = 0; i < n; i++) {
    c.fillStyle = rgba(tones[Math.floor(r() * tones.length)], alpha * (0.3 + r() * 0.7));
    const s = size * (0.4 + r());
    c.fillRect(r() * W, r() * H, s, s);
  }
}

/** Streaks running down a wall: rain and soot. */
function streaks(c: Ctx, W: number, H: number, r: R, n: number, tone: string, alpha: number, wmin: number, wmax: number) {
  for (let i = 0; i < n; i++) {
    const x = r() * W;
    const w = wmin + r() * (wmax - wmin);
    const y0 = r() * H;
    const len = H * (0.15 + r() * 0.6);
    for (const dy of [-H, 0, H]) {
      const g = c.createLinearGradient(0, y0 + dy, 0, y0 + dy + len);
      g.addColorStop(0, rgba(tone, alpha));
      g.addColorStop(1, rgba(tone, 0));
      c.fillStyle = g;
      for (const dx of [-W, 0, W]) c.fillRect(x + dx - w / 2, y0 + dy, w, len);
    }
  }
}

/** An irregular closed blob: a stone, a patch of fallen plaster. */
function blob(c: Ctx, x: number, y: number, rx: number, ry: number, r: R, jag = 0.18, pts = 12) {
  const ph = r() * 6.28;
  const k = [r(), r(), r()];
  c.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const n = 1 + jag * (Math.sin(a * 2 + ph) * k[0] + Math.sin(a * 3 + ph * 1.7) * k[1] * 0.7 + Math.sin(a * 5 + ph * 2.3) * k[2] * 0.4);
    const px = x + Math.cos(a) * rx * n;
    const py = y + Math.sin(a) * ry * n;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.closePath();
}

function wobblyLine(c: Ctx, x0: number, y0: number, x1: number, y1: number, r: R, amp: number) {
  const n = 8;
  c.beginPath();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const nx = -(y1 - y0);
    const ny = x1 - x0;
    const l = Math.hypot(nx, ny) || 1;
    const o = (r() - 0.5) * amp * (i === 0 || i === n ? 0 : 1);
    const px = x0 + (x1 - x0) * t + (nx / l) * o;
    const py = y0 + (y1 - y0) * t + (ny / l) * o;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
}

// ---------------------------------------------------------------------------------------- surfaces

interface Sheets {
  c: Ctx;
  b: Ctx;
  W: number;
  H: number;
  r: R;
}

/** Round 84: the drawn look of the reference's stonework: an ink outline round a stone's face and, on some, a hairline
 *  crack from an edge into the face (the reference's castle walls, ref 2 0:45). */
function inkFace(c: Ctx, r: R, x: number, y: number, w: number, h: number, rad: number) {
  c.strokeStyle = rgba('#140c12', 0.8);
  c.lineWidth = 2.5;
  c.beginPath();
  c.roundRect(x + 1, y + 1, w - 2, h - 2, rad);
  c.stroke();
  if (r() < 0.2) {
    const fromTop = r() < 0.5;
    const x0 = x + w * (0.15 + r() * 0.7);
    const y0 = fromTop ? y + 1 : y + h - 1;
    const x1 = x0 + (r() - 0.5) * w * 0.35;
    const y1 = y + h * (fromTop ? 0.35 + r() * 0.35 : 0.3 + r() * 0.35);
    c.strokeStyle = rgba('#140c12', 0.7);
    c.lineWidth = 1.6;
    wobblyLine(c, x0, y0, x1, y1, r, 6);
    c.stroke();
    if (r() < 0.5) {
      // a short branch off the crack
      const xm = (x0 + x1) / 2;
      const ym = (y0 + y1) / 2;
      wobblyLine(c, xm, ym, xm + (r() - 0.5) * w * 0.2, ym + (fromTop ? 1 : -1) * h * 0.15, r, 3);
      c.lineWidth = 1.2;
      c.stroke();
    }
  }
}

/** Bricks in running bond with inked mortar, chipped corners, burnt bricks, soot runs. */
function paintBrick(s: Sheets, base: string) {
  const { c, b, W, H, r } = s;
  const rows = 18;
  const per = 6;
  const rh = H / rows;
  const bw = W / per;
  c.fillStyle = rgba('#2e2224', 1);
  c.fillRect(0, 0, W, H);
  b.fillStyle = '#000';
  b.fillRect(0, 0, W, H);
  const gap = 5;
  c.fillStyle = rgba('#1c1418', 1); // round 84: darker joints, so the stones read drawn
  c.fillRect(0, 0, W, H);
  for (let y = 0; y < rows; y++) {
    const off = (y % 2) * 0.5 + (r() - 0.5) * 0.04;
    for (let x = -1; x <= per; x++) {
      const px = (x + off) * bw + gap / 2 + (r() - 0.5) * 2;
      const py = y * rh + gap / 2 + (r() - 0.5) * 1.5;
      const w = bw - gap - r() * 3;
      const h = rh - gap - r() * 2;
      const burnt = r() < 0.08;
      const tone = burnt ? vary('#4a2a26', r, 0.2) : vary(base, r, 0.16, 0.05);
      // the face: fill, a lit top edge, a shaded bottom edge, a few speckles
      c.fillStyle = rgba(tone, 1);
      c.beginPath();
      c.roundRect(px, py, w, h, 4);
      c.fill();
      c.fillStyle = rgba('#ffffff', 0.09);
      c.fillRect(px + 2, py + 1, w - 4, h * 0.22);
      c.fillStyle = rgba('#000000', 0.16);
      c.fillRect(px + 2, py + h * 0.72, w - 4, h * 0.28);
      // round 84: the reference's stones are drawn: a crisp ink outline round each face and a hairline crack in some
      inkFace(c, r, px, py, w, h, 4);
      const bv = 185 + Math.floor(r() * 55);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.beginPath();
      b.roundRect(px, py, w, h, 6);
      b.fill();
      if (r() < 0.22) {
        // a chipped corner
        const cx = r() < 0.5 ? px : px + w;
        const cy = r() < 0.5 ? py : py + h;
        c.fillStyle = rgba('#2e2224', 1);
        b.fillStyle = '#202020';
        for (const k of [c, b]) {
          blob(k, cx, cy, 6 + r() * 10, 5 + r() * 6, r, 0.3, 9);
          k.fill();
        }
      }
    }
  }
  speckle(c, W, H, r, 9000, 2.2, ['#000000', '#ffffff', '#3a2020'], 0.12);
  stains(c, W, H, r, 40, 40, 160, ['#2a1c1c', '#000000', '#5a4a3a'], 0.16);
  streaks(c, W, H, r, 22, '#1a1214', 0.18, 6, 30);
}

/** Lime plaster: mottled, rain-streaked, cracked, with patches fallen off to the brick beneath. */
function paintPlaster(s: Sheets, base: string) {
  const { c, b, W, H, r } = s;
  c.fillStyle = rgba(base, 1);
  c.fillRect(0, 0, W, H);
  b.fillStyle = 'rgb(150,150,150)';
  b.fillRect(0, 0, W, H);
  stains(c, W, H, r, 90, 60, 260, [vary(base, r, 0.25), vary(base, r, 0.25), '#6b5a48', '#ffffff'], 0.22);
  stains(b, W, H, r, 120, 20, 90, ['#909090', '#b0b0b0'], 0.5);
  speckle(c, W, H, r, 14000, 2, ['#000000', '#ffffff', '#6b5040'], 0.07);
  speckle(b, W, H, r, 20000, 2, ['#606060', '#e0e0e0'], 0.35);
  streaks(c, W, H, r, 40, '#4a3e36', 0.13, 4, 26);
  // patches where the plaster has come away, bricks behind
  for (let i = 0; i < 4; i++) {
    const x = r() * W;
    const y = r() * H;
    const rx = 50 + r() * 70;
    const ry = 30 + r() * 45;
    const seed = Math.floor(r() * 1e6);
    wrap(W, H, x, y, rx * 1.4, (px, py) => {
      const lr = rng(seed + 1);
      c.save();
      blob(c, px, py, rx, ry, rng(seed), 0.3, 14);
      c.clip();
      c.fillStyle = rgba('#5a3a32', 1);
      c.fillRect(px - rx * 2, py - ry * 2, rx * 4, ry * 4);
      for (let yy = -4; yy <= 4; yy++)
        for (let xx = -5; xx <= 5; xx++) {
          c.fillStyle = rgba(vary('#9a5a46', lr, 0.18), 1);
          c.fillRect(px + xx * 34 + (Math.abs(yy) % 2) * 17, py + yy * 13, 30, 10);
        }
      c.restore();
      c.strokeStyle = rgba('#2a2024', 0.85);
      c.lineWidth = 3;
      blob(c, px, py, rx, ry, rng(seed), 0.3, 14);
      c.stroke();
      b.fillStyle = 'rgb(70,70,70)';
      blob(b, px, py, rx, ry, rng(seed), 0.3, 14);
      b.fill();
    });
  }
  // hairline cracks
  c.strokeStyle = rgba('#3a2e2a', 0.55);
  b.strokeStyle = 'rgb(60,60,60)';
  for (let i = 0; i < 7; i++) {
    let x = r() * W;
    let y = r() * H;
    c.lineWidth = b.lineWidth = 1.6;
    for (let k = 0; k < 5; k++) {
      const nx = x + (r() - 0.5) * 70;
      const ny = y + 20 + r() * 50;
      for (const ctx of [c, b]) {
        wobblyLine(ctx, x, y, nx, ny, r, 8);
        ctx.stroke();
      }
      x = nx;
      y = ny;
    }
  }
}

/** Cobbles: rounded setts in loose rows, each its own grey, dark gaps between, a lit crown. */
function paintCobbles(s: Sheets) {
  const { c, b, W, H, r } = s;
  // wet grit between the stones: dark, but not black
  c.fillStyle = rgba('#3b3431', 1);
  c.fillRect(0, 0, W, H);
  speckle(c, W, H, r, 20000, 3, ['#1e1a19', '#5a4e44'], 0.5);
  b.fillStyle = '#000';
  b.fillRect(0, 0, W, H);
  const rows = 20;
  const rh = H / rows;
  const per = 13;
  const cw = W / per;
  for (let y = 0; y < rows; y++) {
    const off = (y % 2) * 0.5 + (r() - 0.5) * 0.25;
    for (let x = 0; x < per; x++) {
      const cx = (x + off + (r() - 0.5) * 0.1) * cw;
      const cy = (y + 0.5 + (r() - 0.5) * 0.1) * rh;
      // stones nearly touch: the gaps are a thin inked seam, not a field of black
      const rx = cw * (0.47 + r() * 0.05);
      const ry = rh * (0.46 + r() * 0.05);
      const tone = vary(['#9a9390', '#8a8790', '#a09484', '#857d78', '#958a80'][Math.floor(r() * 5)], r, 0.16, 0.04);
      const seed = r() * 1e6;
      const tilt = (r() - 0.5) * 0.5;
      wrap(W, H, cx, cy, rx * 1.3, (px, py) => {
        c.save();
        c.translate(px, py);
        c.rotate(tilt);
        blob(c, 0, 0, rx, ry, rng(Math.floor(seed)), 0.16, 16);
        c.fillStyle = rgba(tone, 1);
        c.fill();
        c.save();
        c.clip();
        // a domed stone: lit crown up-left, shaded rim down-right, a few chips and mottles
        const g = c.createRadialGradient(-rx * 0.28, -ry * 0.32, 0, 0, 0, rx * 1.05);
        g.addColorStop(0, rgba('#ffffff', 0.3));
        g.addColorStop(0.45, rgba('#ffffff', 0.04));
        g.addColorStop(0.8, rgba('#000000', 0.12));
        g.addColorStop(1, rgba('#000000', 0.34));
        c.fillStyle = g;
        c.fillRect(-rx * 1.5, -ry * 1.5, rx * 3, ry * 3);
        const lr = rng(Math.floor(seed) + 3);
        for (let k = 0; k < 4; k++) {
          c.fillStyle = rgba(lr() < 0.5 ? '#000000' : '#ffffff', 0.07);
          blob(c, (lr() - 0.5) * rx, (lr() - 0.5) * ry, rx * (0.15 + lr() * 0.25), ry * (0.12 + lr() * 0.2), lr, 0.3, 9);
          c.fill();
        }
        c.restore();
        blob(c, 0, 0, rx, ry, rng(Math.floor(seed)), 0.16, 16);
        c.strokeStyle = rgba('#1e1a1a', 0.8);
        c.lineWidth = 3;
        c.stroke();
        c.restore();
        b.save();
        b.translate(px, py);
        b.rotate(tilt);
        const gb = b.createRadialGradient(0, 0, 0, 0, 0, rx);
        gb.addColorStop(0, 'rgb(240,240,240)');
        gb.addColorStop(0.6, 'rgb(200,200,200)');
        gb.addColorStop(0.9, 'rgb(120,120,120)');
        gb.addColorStop(1, 'rgb(50,50,50)');
        blob(b, 0, 0, rx, ry, rng(Math.floor(seed)), 0.16, 16);
        b.fillStyle = gb;
        b.fill();
        b.restore();
      });
    }
  }
  speckle(c, W, H, r, 30000, 2.5, ['#000000', '#ffffff', '#4a4030'], 0.08);
  stains(c, W, H, r, 50, 80, 260, ['#1a1616', '#3a3020', '#000000'], 0.14);
}

/** Clay roof tiles: overlapping rows, each with a shaded lip and an inked edge, lichen spots. */
function paintTiles(s: Sheets, base: string) {
  const { c, b, W, H, r } = s;
  const rows = 14;
  const rh = H / rows;
  const per = 10;
  const tw = W / per;
  c.fillStyle = rgba('#1f1a1e', 1);
  c.fillRect(0, 0, W, H);
  b.fillStyle = '#000';
  b.fillRect(0, 0, W, H);
  for (let y = 0; y < rows; y++) {
    const off = (y % 2) * 0.5;
    for (let x = -1; x <= per; x++) {
      const px = (x + off) * tw + 2;
      const py = y * rh;
      const w = tw - 4;
      const h = rh * 1.05;
      const tone = vary(base, r, 0.18, 0.04);
      c.fillStyle = rgba(tone, 1);
      c.beginPath();
      c.moveTo(px, py);
      c.lineTo(px + w, py);
      c.lineTo(px + w, py + h - w * 0.3);
      c.quadraticCurveTo(px + w / 2, py + h + w * 0.12, px, py + h - w * 0.3);
      c.closePath();
      c.fill();
      const g = c.createLinearGradient(0, py, 0, py + h);
      g.addColorStop(0, rgba('#000000', 0.35));
      g.addColorStop(0.35, rgba('#000000', 0));
      g.addColorStop(0.85, rgba('#ffffff', 0.1));
      g.addColorStop(1, rgba('#000000', 0.1));
      c.fillStyle = g;
      c.fill();
      c.strokeStyle = rgba('#140f12', 0.8);
      c.lineWidth = 2.2;
      c.stroke();
      const gb = b.createLinearGradient(0, py, 0, py + h);
      gb.addColorStop(0, 'rgb(40,40,40)');
      gb.addColorStop(1, 'rgb(230,230,230)');
      b.fillStyle = gb;
      b.fill();
    }
  }
  speckle(c, W, H, r, 2500, 5, ['#7a8a5a', '#a89a6a', '#5a6a4a'], 0.35);
  speckle(c, W, H, r, 12000, 2, ['#000000', '#ffffff'], 0.08);
  stains(c, W, H, r, 40, 50, 180, ['#000000', '#3a4a30'], 0.18);
}

/** Vertical planks with grain, knots, nail heads and dark gaps. */
function paintWood(s: Sheets, base: string) {
  const { c, b, W, H, r } = s;
  const planks = 5;
  const pw = W / planks;
  c.fillStyle = rgba('#1c1512', 1);
  c.fillRect(0, 0, W, H);
  b.fillStyle = '#000';
  b.fillRect(0, 0, W, H);
  for (let i = 0; i < planks; i++) {
    const x0 = i * pw + 3;
    const w = pw - 6;
    const tone = vary(base, r, 0.14, 0.03);
    c.fillStyle = rgba(tone, 1);
    c.fillRect(x0, 0, w, H);
    b.fillStyle = 'rgb(200,200,200)';
    b.fillRect(x0, 0, w, H);
    // grain: long wavy lines
    for (let g = 0; g < 26; g++) {
      const gx = x0 + r() * w;
      const amp = 2 + r() * 5;
      const fr = 0.004 + r() * 0.01;
      const ph = r() * 6;
      c.strokeStyle = rgba(r() < 0.5 ? '#2a1c14' : '#ffffff', 0.08 + r() * 0.12);
      c.lineWidth = 1 + r() * 2;
      c.beginPath();
      for (let y = 0; y <= H; y += 16) {
        const xx = gx + Math.sin(y * fr + ph) * amp;
        if (y === 0) c.moveTo(xx, y);
        else c.lineTo(xx, y);
      }
      c.stroke();
    }
    if (r() < 0.7) {
      const kx = x0 + w * (0.3 + r() * 0.4);
      const ky = r() * H;
      c.fillStyle = rgba('#2a1a12', 0.6);
      blob(c, kx, ky, 7 + r() * 6, 12 + r() * 10, r, 0.2, 10);
      c.fill();
    }
    for (const ny of [H * 0.12, H * 0.88]) {
      c.fillStyle = rgba('#18120f', 0.9);
      c.beginPath();
      c.arc(x0 + w * 0.5, ny, 4, 0, 6.28);
      c.fill();
    }
  }
  stains(c, W, H, r, 25, 40, 140, ['#000000', '#3a2a1a'], 0.2);
}

/** Dressed stone blocks with inked joints (the castle walls in ref 1). */
function paintStone(s: Sheets, base: string) {
  const { c, b, W, H, r } = s;
  const rows = 8;
  const rh = H / rows;
  c.fillStyle = rgba('#2a2628', 1);
  c.fillRect(0, 0, W, H);
  b.fillStyle = '#000';
  b.fillRect(0, 0, W, H);
  for (let y = 0; y < rows; y++) {
    let x = -r() * 120;
    while (x < W) {
      const w = 110 + r() * 130;
      const px = x + 3;
      const py = y * rh + 3;
      const tone = vary(base, r, 0.12, 0.03);
      for (const dx of [0, W]) {
        c.fillStyle = rgba(tone, 1);
        c.beginPath();
        c.roundRect(px + dx - (dx ? W : 0), py, w - 6, rh - 6, 6);
        c.fill();
        c.fillStyle = rgba('#ffffff', 0.08);
        c.fillRect(px + dx - (dx ? W : 0) + 3, py + 2, w - 12, (rh - 6) * 0.18);
        inkFace(c, r, px + dx - (dx ? W : 0), py, w - 6, rh - 6, 6); // round 84
        b.fillStyle = 'rgb(210,210,210)';
        b.beginPath();
        b.roundRect(px + dx - (dx ? W : 0), py, w - 6, rh - 6, 8);
        b.fill();
      }
      x += w;
    }
  }
  speckle(c, W, H, r, 16000, 2.4, ['#000000', '#ffffff'], 0.1);
  stains(c, W, H, r, 50, 40, 160, ['#000000', '#4a4a3a'], 0.16);
}

/** Woven sacking for the flour sacks. */
function paintBurlap(s: Sheets, base: string) {
  const { c, b, W, H, r } = s;
  c.fillStyle = rgba(base, 1);
  c.fillRect(0, 0, W, H);
  b.fillStyle = 'rgb(128,128,128)';
  b.fillRect(0, 0, W, H);
  // round 61: at full size the hard 6 px grid (lines at 10-18%, bump to 90) read as quilted mesh, not cloth;
  // round 63: even faint, any regular grid reads as a waffle at 1:1. the reference's props are clean with soft shading:
  // no grid at all, only a few loose fibres and the stains, and a near-flat bump
  for (let i = 0; i < 900; i++) {
    const x = r() * W;
    const y = r() * H;
    const l = 6 + r() * 14;
    const across = r() < 0.5;
    c.strokeStyle = rgba('#5a4a30', 0.04 + r() * 0.04);
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(across ? x + l : x + (r() - 0.5) * 2, across ? y + (r() - 0.5) * 2 : y + l);
    c.stroke();
  }
  stains(c, W, H, r, 14, 30, 110, ['#ffffff', '#7a6a4a'], 0.18);
}

/** Grass and earth for the ground beyond the street. */
function paintGrass(s: Sheets) {
  const { c, b, W, H, r } = s;
  c.fillStyle = rgba('#5e6a46', 1);
  c.fillRect(0, 0, W, H);
  b.fillStyle = 'rgb(128,128,128)';
  b.fillRect(0, 0, W, H);
  stains(c, W, H, r, 60, 60, 220, ['#6b5a40', '#4a5a36', '#7a8a52'], 0.3);
  for (let i = 0; i < 26000; i++) {
    const x = r() * W;
    const y = r() * H;
    const l = 5 + r() * 9;
    c.strokeStyle = rgba(['#7d8c52', '#4c5a34', '#93a060', '#3e4a2c'][Math.floor(r() * 4)], 0.5);
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + (r() - 0.5) * 4, y - l);
    c.stroke();
  }
}

/** Flagstone pavement with inked joints. */
function paintSlabs(s: Sheets, base: string) {
  const { c, b, W, H, r } = s;
  const n = 4;
  const sz = W / n;
  c.fillStyle = rgba('#2a2628', 1);
  c.fillRect(0, 0, W, H);
  b.fillStyle = '#000';
  b.fillRect(0, 0, W, H);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const tone = vary(base, r, 0.1, 0.02);
      c.fillStyle = rgba(tone, 1);
      c.beginPath();
      c.roundRect(x * sz + 4, y * sz + 4, sz - 8, sz - 8, 8);
      c.fill();
      b.fillStyle = 'rgb(200,200,200)';
      b.beginPath();
      b.roundRect(x * sz + 4, y * sz + 4, sz - 8, sz - 8, 10);
      b.fill();
    }
  speckle(c, W, H, r, 14000, 2.4, ['#000000', '#ffffff'], 0.1);
  stains(c, W, H, r, 40, 40, 160, ['#000000', '#3a3428'], 0.2);
}

const PAINTERS = {
  brick: { fn: paintBrick, size: [1024, 1024], tile: 3 },
  plaster: { fn: paintPlaster, size: [1024, 1024], tile: 4 },
  cobbles: { fn: paintCobbles, size: [2048, 2048], tile: 3.2 },
  tiles: { fn: paintTiles, size: [1024, 1024], tile: 2.6 },
  wood: { fn: paintWood, size: [512, 1024], tile: 1.4 },
  stone: { fn: paintStone, size: [1024, 1024], tile: 3 },
  burlap: { fn: paintBurlap, size: [512, 512], tile: 0.7 },
  grass: { fn: paintGrass, size: [1024, 1024], tile: 6 },
  slabs: { fn: paintSlabs, size: [1024, 1024], tile: 3 },
} as const;
export type Surface = keyof typeof PAINTERS;

const texCache = new Map<string, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture; tile: number }>();

function sheets(kind: Surface, base: string, seed: number) {
  const key = `${kind}|${base}|${seed}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const p = PAINTERS[kind];
  const [W, H] = p.size;
  const a = makeCanvas(W, H);
  const bb = makeCanvas(W, H);
  (p.fn as (s: Sheets, base: string) => void)({ c: a.c, b: bb.c, W, H, r: rng(seed) }, base);
  const mk = (cv: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 16; // the street is seen at a grazing angle: without this it smears to mush
    t.repeat.set(1 / p.tile, 1 / p.tile);
    return t;
  };
  const out = { map: mk(a.cv, true), bump: mk(bb.cv, false), tile: p.tile };
  texCache.set(key, out);
  return out;
}

export interface PaintOpts {
  base?: string;
  seed?: number;
  rough?: number;
  bump?: number;
  grime?: number; // darkening near the ground (rain splash, dirt), 0..1
  tint?: string;
  rotate?: boolean; // turn the texture 90 degrees (roof rows along the ridge)
  scale?: number; // round 103: the pattern's size (stones 0.6 = rows of 0.22 m, like the reference's castle walls)
}

const DEFAULT_BASE: Record<Surface, string> = {
  brick: '#9a5040',
  plaster: '#e9d3ad',
  cobbles: '#888',
  tiles: '#7a4a40',
  wood: '#7a5a40',
  stone: '#b9b2a6',
  burlap: '#d8c7a4',
  grass: '#5e6a46',
  slabs: '#a39a92',
};

const matCache = new Map<string, THREE.MeshStandardMaterial>();

/** A soft-lit material with a painted map and bump: the set's surfaces. */
export function paint(kind: Surface, o: PaintOpts = {}) {
  const base = o.base ?? DEFAULT_BASE[kind];
  const key = JSON.stringify([kind, base, o]);
  const hit = matCache.get(key);
  if (hit) return hit;
  let { map, bump } = sheets(kind, base, o.seed ?? 1);
  const tile = PAINTERS[kind].tile;
  if (o.rotate) {
    map = map.clone();
    bump = bump.clone();
    for (const t of [map, bump]) {
      t.rotation = Math.PI / 2;
      t.needsUpdate = true;
    }
  }
  if (o.scale && o.scale !== 1) {
    map = map.clone();
    bump = bump.clone();
    for (const t of [map, bump]) {
      t.repeat.set(1 / (tile * o.scale), 1 / (tile * o.scale));
      t.needsUpdate = true;
    }
  }
  const m = new THREE.MeshStandardMaterial({
    map,
    bumpMap: bump,
    bumpScale: o.bump ?? 1.6,
    roughness: o.rough ?? 0.92,
    metalness: 0,
    color: o.tint ?? '#ffffff',
  });
  const grime = o.grime ?? 0.3;
  if (grime > 0) {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uGrime = { value: grime };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vGrimeY;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrimeY = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGrimeY;\nuniform float uGrime;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - uGrime * smoothstep(1.3, 0.0, vGrimeY);');
    };
    m.customProgramCacheKey = () => `grime${grime}`;
  }
  matCache.set(key, m);
  return m;
}

/** Rewrite a box's UVs to metres, so a texture keeps its scale on every face of every size. */
export function boxUVs(g: THREE.BoxGeometry, w: number, h: number, d: number, r: R) {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const ou = r() * 10;
  const ov = r() * 10;
  for (let f = 0; f < 6; f++)
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * dims[f][0] + ou, uv.getY(k) * dims[f][1] + (f === 2 || f === 3 ? ov : 0));
    }
  uv.needsUpdate = true;
}

/** Scale a plane's 0..1 UVs to metres. */
export function planeUVs(g: THREE.PlaneGeometry, w: number, h: number) {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w, uv.getY(k) * h);
  uv.needsUpdate = true;
}

/** A texture drawn on a 2D canvas (signs, papers, posters, tallies): the in-world text and painted props. */
export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}
