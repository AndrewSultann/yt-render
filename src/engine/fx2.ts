// Particles for the mill story. Pure functions of time, like vfx.ts.
import * as THREE from 'three';
import { rng } from './util';

/** Snowfall: soft round flakes drifting down in a box around a centre (follows the camera's target). */
export class Snow {
  readonly points: THREE.Points;
  readonly mat: THREE.ShaderMaterial;
  constructor(n: number, seed: number) {
    const r = rng(seed);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 4 }, () => r()), 4));
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCenter: { value: new THREE.Vector3() },
        uBox: { value: new THREE.Vector3(18, 12, 18) },
        uSpeed: { value: 0.9 },
        uScale: { value: 1000 },
        uAmount: { value: 1 },
        uColor: { value: new THREE.Color(0.85, 0.9, 1.0) },
        // motion blur: the camera's view-projection one subframe earlier; each flake is drawn as a streak from
        // where it was then to where it is now, so the subframes join into trails instead of rows of dots
        uPrevVP: { value: new THREE.Matrix4() },
        uNextVP: { value: new THREE.Matrix4() },
        uStreak: { value: 0 },
        uRes: { value: new THREE.Vector2(1080, 1920) },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime; uniform vec3 uCenter; uniform vec3 uBox; uniform float uSpeed; uniform float uScale;
        uniform mat4 uPrevVP; uniform mat4 uNextVP; uniform float uStreak; uniform vec2 uRes;
        varying float vA; varying vec2 vD; varying float vS; varying float vR;
        void main() {
          float h = uBox.y;
          float sp = uSpeed * (0.6 + 0.8 * aSeed.w);
          float y = mod(aSeed.z * h - uTime * sp, h);
          vec3 p = vec3((aSeed.x - 0.5) * uBox.x, y - h * 0.35, (aSeed.y - 0.5) * uBox.z);
          // wrap x/z around the centre so the box follows the camera without popping
          p.x = mod(p.x + uBox.x * 0.5 - uCenter.x, uBox.x) - uBox.x * 0.5 + uCenter.x;
          p.z = mod(p.z + uBox.z * 0.5 - uCenter.z, uBox.z) - uBox.z * 0.5 + uCenter.z;
          p.y += uCenter.y;
          p.x += sin(uTime * (0.7 + aSeed.x) + aSeed.y * 40.0) * 0.35 + uTime * 0.25;
          p.z += cos(uTime * (0.5 + aSeed.y) + aSeed.x * 30.0) * 0.3;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float dist = -mv.z;
          float base = uScale * (0.018 + aSeed.w * 0.022) / max(dist, 0.3);
          vA = smoothstep(0.35, 1.4, dist) * (1.0 - smoothstep(14.0, 22.0, dist));
          vec4 cl = projectionMatrix * mv;
          vec2 d = vec2(0.0);
          if (uStreak > 0.5) {
            // the whole frame's streak, shutter open to shutter close, drawn the same in every subframe so the
            // subframes add up to one clean trail (per-subframe pieces doubled up into lumps at the joins)
            vec4 c0 = uPrevVP * vec4(p, 1.0);
            vec4 c1 = uNextVP * vec4(p, 1.0);
            if (c0.w > 0.05 && c1.w > 0.05 && cl.w > 0.05) {
              vec2 n0 = c0.xy / c0.w;
              vec2 n1 = c1.xy / c1.w;
              d = (n1 - n0) * 0.5 * uRes;
              float L = length(d);
              if (L > 400.0) d *= 400.0 / L;
              cl.xy = 0.5 * (n0 + n1) * cl.w;
            }
          }
          vD = d;
          vR = base;
          vS = base * 1.7 + length(d) + 2.0; // round 87: at 1x the disc was still at 10% alpha on the sprite's edge, so near flakes showed square corners
          gl_PointSize = vS;
          gl_Position = cl;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uAmount; varying float vA; varying vec2 vD; varying float vS; varying float vR;
        void main() {
          // pixel offset from the sprite centre (point coords run down the screen)
          vec2 q = (gl_PointCoord - 0.5) * vS * vec2(1.0, -1.0);
          vec2 a = -0.5 * vD;
          vec2 ab = vD;
          float h = dot(ab, ab) > 1e-4 ? clamp(dot(q - a, ab) / dot(ab, ab), 0.0, 1.0) : 0.5;
          float r = length(q - a - ab * h) / vR;
          // round 60: a soft falloff (it was smoothstep 0.15 to 0.5: at full size the streaks read as hard-edged
          // rectangular chips, confetti, not snow)
          float disc = exp(-r * r * 9.0);
          // the same light spread along the streak
          float spread = 1.0 / (1.0 + 1.6 * length(vD) / max(vR, 1.0));
          gl_FragColor = vec4(uColor, disc * vA * uAmount * 0.9 * spread);
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.layers.set(1);
  }
}

/** Dust motes in the mill's air: tiny, slow, glinting where the light is. */
export class Motes {
  readonly points: THREE.Points;
  readonly mat: THREE.ShaderMaterial;
  constructor(n: number, seed: number, min: THREE.Vector3, max: THREE.Vector3) {
    const r = rng(seed);
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = min.x + r() * (max.x - min.x);
      pos[i * 3 + 1] = min.y + r() * (max.y - min.y);
      pos[i * 3 + 2] = min.z + r() * (max.z - min.z);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 4 }, () => r()), 4));
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 1000 },
        uI: { value: 1 },
        uColor: { value: new THREE.Color(1.0, 0.92, 0.8) },
        uFocus: { value: new THREE.Vector3() }, // brighter and denser near here (the swinging lantern)
        uFocusI: { value: 0 },
        // round 67: under the adaptive motion blur a fast-moving mote drew one dot per subframe, a dotted line.
        // A real mote's light spreads along its streak: dim it by its size over how far it moves in the shutter
        uStreak: { value: 0 },
        uPrevVP: { value: new THREE.Matrix4() },
        uNextVP: { value: new THREE.Matrix4() },
        uRes: { value: new THREE.Vector2(1080, 1920) },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime; uniform float uScale; uniform vec3 uFocus; uniform float uFocusI;
        uniform float uStreak; uniform mat4 uPrevVP; uniform mat4 uNextVP; uniform vec2 uRes;
        varying float vA;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.31 + aSeed.x * 50.0) * 0.4;
          p.y += sin(uTime * 0.23 + aSeed.y * 40.0) * 0.3;
          p.z += cos(uTime * 0.27 + aSeed.z * 60.0) * 0.4;
          // swirl around the focus
          vec3 d = p - uFocus;
          float near = exp(-dot(d, d) * 0.6) * uFocusI;
          float a = uTime * 1.6 + aSeed.w * 6.28;
          p += near * vec3(cos(a), sin(a * 0.7) * 0.4, sin(a)) * 0.35;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_PointSize = uScale * (0.004 + aSeed.w * 0.006) / max(-mv.z, 0.15);
          vA = (0.35 + 0.65 * aSeed.x) * (0.6 + 0.4 * sin(uTime * 2.0 + aSeed.y * 30.0)) * (1.0 + near * 3.0);
          vA *= smoothstep(0.12, 0.6, -mv.z);
          if (uStreak > 0.5) {
            vec4 a0 = uPrevVP * vec4(p, 1.0);
            vec4 a1 = uNextVP * vec4(p, 1.0);
            vec2 s0 = a0.xy / max(a0.w, 1e-3) * 0.5 * uRes;
            vec2 s1 = a1.xy / max(a1.w, 1e-3) * 0.5 * uRes;
            float len = length(s1 - s0);
            float k = clamp(gl_PointSize / max(len, 1e-3), 0.0, 1.0);
            vA *= k * k; // squared: a mote drawn as separate dots (fewer subframes than its streak needs) fades out
          }
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uI; varying float vA;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = 1.0 - smoothstep(0.1, 0.5, length(c));
          gl_FragColor = vec4(uColor * d * vA * uI, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.layers.set(1);
  }
}

/** A thrown handful of flour: a cloud that blooms out, hangs, and then burns from the spark outward.
 *  Before the flame front reaches a speck it's pale dust; when it does, the speck flares and dies. */
export class FlourCloud {
  readonly points: THREE.Points;
  readonly mat: THREE.ShaderMaterial;
  constructor(n: number, seed: number) {
    const r = rng(seed);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    const s = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      // a direction mostly up and out, with a spread of speeds
      const u = r() * 2 - 1;
      const a = r() * Math.PI * 2;
      const q = Math.sqrt(1 - u * u);
      s[i * 4] = Math.cos(a) * q;
      s[i * 4 + 1] = Math.abs(u) * 0.8 + 0.4;
      s[i * 4 + 2] = Math.sin(a) * q;
      s[i * 4 + 3] = r();
    }
    g.setAttribute('aDir', new THREE.Float32BufferAttribute(s, 4));
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uAge: { value: -1 }, // since the throw
        uOrigin: { value: new THREE.Vector3() },
        uSize: { value: 0.45 }, // the cloud's radius
        uIgnite: { value: 1e9 }, // age at which the spark touches the cloud
        uSpark: { value: new THREE.Vector3() },
        uFront: { value: 2.5 }, // metres per second the flame front travels
        uScale: { value: 1000 },
        uLight: { value: new THREE.Color(0.9, 0.85, 0.8) },
        uDense: { value: 1 }, // opacity multiplier: 1 for a thrown sack, more for a room filling with flour
      },
      vertexShader: /* glsl */ `
        attribute vec4 aDir;
        uniform float uAge; uniform vec3 uOrigin; uniform float uSize; uniform float uIgnite; uniform vec3 uSpark; uniform float uFront; uniform float uScale;
        varying float vA; varying float vBurn; varying float vPuff;
        void main() {
          float a = max(uAge, 0.0);
          float puff = step(fract(aDir.w * 7.31), 0.45);
          vPuff = puff;
          vec3 dir = normalize(aDir.xyz);
          float spread = uSize * (0.35 + 0.65 * aDir.w) * (1.0 - exp(-a * 3.5));
          vec3 p = uOrigin + dir * spread;
          p.y += uSize * 0.6 * (1.0 - exp(-a * 2.0)) - a * 0.03;
          p.x += sin(a * 1.3 + aDir.w * 30.0) * 0.04 * a;
          p.z += cos(a * 1.1 + aDir.w * 20.0) * 0.04 * a;
          float reach = uIgnite + distance(p, uSpark) / uFront;
          float b = uAge - reach;
          vBurn = b < 0.0 ? 0.0 : exp(-b * mix(9.0, 3.2, puff));
          float gone = b > 0.0 ? smoothstep(0.05, 0.25, b) * (1.0 - puff) + smoothstep(0.0, 0.12, b) * puff : 0.0;
          vA = (uAge < 0.0 ? 0.0 : 1.0) * (1.0 - gone) * (0.25 + 0.75 * aDir.w) * mix(0.38, 0.2, puff);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_PointSize = uScale * mix(0.004 + 0.007 * aDir.w, 0.13 * uSize * (0.7 + 0.6 * fract(aDir.w * 13.7)), puff) * (1.0 + vBurn * 1.6 * (1.0 - puff)) / max(-mv.z, 0.1);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight; uniform float uDense; varying float vA; varying float vBurn; varying float vPuff;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = mix(1.0 - smoothstep(0.1, 0.5, length(c)), exp(-dot(c, c) * 12.0), vPuff);
          d *= 1.0 - smoothstep(0.4, 0.5, max(abs(c.x), abs(c.y))); // round 87: the puff's falloff was 5% on the sprite's edge
          // puffs lit from above: a bright top, a soft grey underside, so the cloud reads as a volume
          vec3 lit = uLight * mix(0.7, mix(1.05, 0.62, gl_PointCoord.y), vPuff);
          vec3 col = mix(lit, vec3(3.0, 1.2, 0.3), vBurn * (1.0 - vPuff));
          gl_FragColor = vec4(col, min(d * vA * mix(0.55, 1.0, vBurn) * uDense, 0.85));
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.layers.set(1);
  }
}

/** One spark: a glowing speck with a short trail, drifting. */
export class Spark {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.MeshBasicMaterial;
  constructor() {
    this.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(12, 6, 1.5) });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 6), this.mat);
    this.mesh.layers.set(1);
    this.mesh.visible = false;
    // round 42: a cartoon twinkle round the core, so "one spark" reads at phone size (the bare 1 cm speck didn't)
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const c = cv.getContext('2d')!;
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,240,200,1)');
    g.addColorStop(0.18, 'rgba(255,190,90,0.75)');
    g.addColorStop(0.5, 'rgba(255,140,40,0.18)');
    g.addColorStop(1, 'rgba(255,120,30,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = 'rgba(255,235,190,0.95)';
    for (const [w, h] of [[6, 58], [58, 6]]) {
      c.beginPath();
      c.moveTo(64 - w, 64);
      c.quadraticCurveTo(64, 64, 64, 64 - h);
      c.quadraticCurveTo(64, 64, 64 + w, 64);
      c.quadraticCurveTo(64, 64, 64, 64 + h);
      c.quadraticCurveTo(64, 64, 64 - w, 64);
      c.fill();
    }
    const tex = new THREE.CanvasTexture(cv);
    this.glow = new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(3, 2.2, 1.4), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.glow.depthTest = false; // it flies into the flour cloud: drawn last, over the cloud, so it reads inside it
    const sp = new THREE.Sprite(this.glow);
    sp.scale.setScalar(0.13);
    sp.layers.set(1);
    sp.renderOrder = 20;
    this.mesh.renderOrder = 20;
    this.mesh.add(sp);
  }
  readonly glow: THREE.SpriteMaterial;
}

/** Flames: upright billboards (they turn about Y to face the camera) with a noise-eroded tongue of fire
 *  rising through them. Additive and HDR so the bloom catches the cores. Each flame: position (its base),
 *  width, height, seed. Pure function of uTime. */
export class Flames {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  constructor(spots: { p: THREE.Vector3; w: number; h: number }[], seed: number) {
    const r = rng(seed);
    const base = new THREE.PlaneGeometry(1, 1);
    base.translate(0, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    const n = spots.length;
    const ip = new Float32Array(n * 3);
    const is = new Float32Array(n * 3);
    spots.forEach((s, i) => {
      ip.set([s.p.x, s.p.y, s.p.z], i * 3);
      is.set([s.w, s.h, r() * 100], i * 3);
    });
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(ip, 3));
    g.setAttribute('iSize', new THREE.InstancedBufferAttribute(is, 3));
    g.instanceCount = n;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uI: { value: 1 }, uGrow: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec3 iPos; attribute vec3 iSize;
        uniform float uTime; uniform float uGrow;
        varying vec2 vUv; varying float vSeed;
        void main() {
          vUv = uv; vSeed = iSize.z;
          vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * vec3(1.0, 0.0, 1.0) + vec3(1e-4, 0.0, 0.0));
          float sway = sin(uTime * 2.3 + iSize.z) * 0.06 * position.y;
          // the flame's base in world space: a Flames added to a group, moved or scaled follows it (a candle burning down)
          vec3 p = (modelMatrix * vec4(iPos, 1.0)).xyz + right * (position.x + sway) * iSize.x + vec3(0.0, position.y * iSize.y * uGrow * (0.85 + 0.15 * sin(uTime * 5.0 + iSize.z * 3.0)), 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uI;
        varying vec2 vUv; varying float vSeed;
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }
        void main() {
          float y = vUv.y;
          float t = uTime * 2.6 + vSeed;
          vec2 q = vec2(vUv.x - 0.5, y);
          q.x += (fbm(vec2(vUv.x * 2.0 + vSeed, y * 2.0 - t)) - 0.5) * 0.45 * y;
          float wid = 0.36 * pow(1.0 - y, 0.75) * (0.55 + 0.45 * smoothstep(0.0, 0.18, y));
          float shape = 1.0 - abs(q.x) / max(wid, 1e-3);
          float n = fbm(vec2(vUv.x * 4.5 + vSeed * 1.7, y * 3.5 - t * 1.3));
          float v = shape - n * 0.9 * (0.25 + y) + 0.25;
          float a = smoothstep(0.0, 0.35, v) * smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.85, 1.0, y));
          float temp = clamp(v * 1.1 * (1.0 - 0.55 * y), 0.0, 1.0);
          vec3 col = mix(vec3(0.9, 0.12, 0.02), vec3(1.0, 0.45, 0.06), smoothstep(0.1, 0.45, temp));
          col = mix(col, vec3(1.0, 0.85, 0.45), smoothstep(0.45, 0.85, temp));
          col *= 1.0 + 1.8 * smoothstep(0.55, 1.0, temp); // round 49: 3.0 bloomed a third of the frame, and popped off when a flame left the edge
          // round 35: solid cartoon flames, not additive ghosts (a row of see-through candles against the sky):
          // the body covers what's behind it, only the soft edge blends, and the hot core still feeds the bloom
          gl_FragColor = vec4(col * uI * 1.35, clamp(a * 1.25, 0.0, 1.0) * uI);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(1);
  }
}

/** round 122: embers over the burning ruin. The blast's embers die within six seconds of the boom; the ruin burned on
 *  for fifteen with none (48.5 to 54 s). the reference's fires throw a steady stream of small hot sparks that climb, drift
 *  with the wind and wink out. Each ember loops on its own life from one of the flame spots, so it is a pure
 *  function of time like the rest. */
export class RuinEmbers {
  readonly points: THREE.Points;
  readonly mat: THREE.ShaderMaterial;
  constructor(spots: { p: THREE.Vector3; w: number; h: number }[], n: number, seed: number) {
    const r = rng(seed);
    const use = spots.filter((s) => s.h > 1.0);
    const pos = new Float32Array(n * 3);
    const sd = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const s = use[Math.floor(r() * use.length)];
      pos[i * 3] = s.p.x + (r() - 0.5) * s.w * 0.8;
      pos[i * 3 + 1] = s.p.y + s.h * (0.25 + r() * 0.3);
      pos[i * 3 + 2] = s.p.z + (r() - 0.5) * s.w * 0.8;
      for (let k = 0; k < 4; k++) sd[i * 4 + k] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(sd, 4));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 1000 }, uI: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime; uniform float uScale;
        varying float vA; varying float vHot;
        void main() {
          float life = 1.6 + aSeed.x * 2.2;
          float a = fract(uTime / life + aSeed.y) * life;
          vec3 p = position;
          p.y += (0.7 + aSeed.z * 1.0) * a + 0.18 * a * a;
          p.x += 0.35 * a + sin(uTime * 1.7 + aSeed.w * 40.0) * 0.12 * a;
          p.z += cos(uTime * 1.3 + aSeed.x * 50.0) * 0.12 * a;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float u = a / life;
          // an ember shrinks as it cools and stays opaque: faded, its orange over the blue sky read pink
          gl_PointSize = uScale * (0.05 + aSeed.w * 0.045) / max(-mv.z, 0.6) * mix(1.0, 0.35, u);
          float f = 0.75 + 0.25 * sin(uTime * (9.0 + aSeed.z * 8.0) + aSeed.y * 40.0);
          vA = smoothstep(0.0, 0.06, u) * smoothstep(1.0, 0.85, u) * f;
          vHot = 1.0 - u;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uI; varying float vA; varying float vHot;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c);
          float d = 1.0 - smoothstep(0.2, 0.32, r);
          // saturated, not HDR white: the tone map washed bright orange to peach (out/emb1)
          vec3 col = mix(vec3(1.3, 0.36, 0.04), vec3(1.8, 0.78, 0.1), vHot);
          // over the sky, not added to it: added orange on blue turned pink (out/emb2_crop.png)
          gl_FragColor = vec4(col, clamp(d * vA * uI, 0.0, 1.0));
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.layers.set(1);
  }
}
