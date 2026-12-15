// Effects. Every one is a pure function of time (the threejs-game-skills VFX rule, and what Remotion
// needs: frames render out of order on several workers). The blast follows the 5-beat grammar:
// anticipation, a held dip, a 1-3 frame peak, the payload, a cooling aftermath.
import * as THREE from 'three';
import { clamp01, easeOutBack, easeOutExpo, rng, smoothstep } from './util';

/** A lumpy ball: puffs of fire, smoke and dust. Smooth normals, so the toon bands curve. */
function lumpyBall(seed: number) {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const r = rng(seed);
  const bumps = Array.from({ length: 7 }, () => new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize());
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let k = 1;
    for (const b of bumps) k += 0.16 * Math.pow(Math.max(0, v.dot(b)), 3);
    v.multiplyScalar(k);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // merge seams so the normals are smooth
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const merged = mergeVertices(g);
  merged.computeVertexNormals();
  return merged;
}

function mergeVertices(g: THREE.BufferGeometry) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const map = new Map<string, number>();
  const verts: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
    let id = map.get(key);
    if (id === undefined) {
      id = verts.length / 3;
      map.set(key, id);
      verts.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    }
    index.push(id);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  out.setIndex(index);
  return out;
}

export interface Puff {
  birth: number;
  life: number;
  origin: THREE.Vector3;
  dir: THREE.Vector3;
  dist: number;
  expand: number;
  rise: number;
  buoy: number;
  size: number;
  grow: number;
  heat0: number;
  cool: number;
  spin: THREE.Vector3;
  shade: number;
  wind: THREE.Vector3;
}

const puffVert = /* glsl */ `
attribute float aHeat;
attribute float aShade;
varying vec3 vN;
varying vec3 vWorld;
varying float vHeat;
varying float vShade;
void main() {
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vWorld = wp.xyz;
  vHeat = aHeat;
  vShade = aShade;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const puffFrag = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uSunCol;
uniform vec3 uAmb;
uniform vec3 uSmoke;
uniform vec3 uGlowPos;
uniform float uGlow;
varying vec3 vN;
varying vec3 vWorld;
varying float vHeat;
varying float vShade;
vec3 fireRamp(float h) {
  vec3 c = mix(vec3(0.05, 0.01, 0.0), vec3(0.75, 0.12, 0.03), smoothstep(0.05, 0.3, h));
  c = mix(c, vec3(1.35, 0.4, 0.045), smoothstep(0.3, 0.62, h));
  c = mix(c, vec3(1.7, 1.1, 0.18), smoothstep(0.62, 0.92, h));
  return c;
}
void main() {
  vec3 n = normalize(vN + vec3(1e-5));
  vec3 v = normalize(cameraPosition - vWorld + vec3(1e-5));
  float d = max(dot(n, normalize(uSun)), 0.0);
  float band = d > 0.55 ? 1.0 : (d > 0.18 ? 0.62 : 0.36);
  vec3 base = uSmoke * vShade * (uAmb + uSunCol * band);
  vec3 toG = uGlowPos - vWorld;
  float dist = length(toG);
  float facing = max(dot(n, toG / max(dist, 1e-3)), 0.0);
  base += uSmoke * vec3(1.0, 0.42, 0.14) * uGlow * (facing > 0.35 ? 1.0 : 0.45) / (1.0 + dist * dist * 0.03);
  // hotter where the puff faces the camera, cooler at its rim; banded like a cartoon
  float h = vHeat * (0.55 + 0.45 * max(dot(n, v), 0.0));
  h = floor(h * 5.0) / 5.0; // round down: cooling puffs go to smoke, not half-orange
  vec3 col = mix(base, fireRamp(h), smoothstep(0.15, 0.35, h));
  gl_FragColor = vec4(col, 1.0);
}`;

export class PuffSystem {
  readonly mesh: THREE.InstancedMesh;
  readonly mat: THREE.ShaderMaterial;
  private heat: THREE.InstancedBufferAttribute;
  private shade: THREE.InstancedBufferAttribute;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(readonly puffs: Puff[], smoke: string, seed: number) {
    const geo = lumpyBall(seed);
    this.heat = new THREE.InstancedBufferAttribute(new Float32Array(puffs.length), 1);
    this.shade = new THREE.InstancedBufferAttribute(new Float32Array(puffs.map((p) => p.shade)), 1);
    geo.setAttribute('aHeat', this.heat);
    geo.setAttribute('aShade', this.shade);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: puffVert,
      fragmentShader: puffFrag,
      uniforms: {
        uSun: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
        uSunCol: { value: new THREE.Color(0.5, 0.55, 0.8) },
        uAmb: { value: new THREE.Color(0.3, 0.3, 0.42) },
        uSmoke: { value: new THREE.Color(smoke) },
        uGlowPos: { value: new THREE.Vector3() },
        uGlow: { value: 0 },
      },
    });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, puffs.length);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
  }

  update(t: number) {
    let any = false;
    this.puffs.forEach((pf, i) => {
      const age = t - pf.birth;
      if (age < 0 || age > pf.life) {
        this.m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.m);
        this.heat.setX(i, 0);
        return;
      }
      any = true;
      const u = age / pf.life;
      this.p
        .copy(pf.origin)
        .addScaledVector(pf.dir, pf.dist * easeOutExpo(age / pf.expand))
        .addScaledVector(pf.wind, age);
      this.p.y += pf.rise * age + 0.5 * pf.buoy * age * age;
      const k = pf.size * easeOutBack(clamp01(age / pf.grow), 1.2) * (1 + 0.35 * u) * (1 - smoothstep(0.62, 1, u));
      this.s.setScalar(Math.max(k, 1e-4));
      this.e.set(pf.spin.x * (1 + age), pf.spin.y * (1 + age), pf.spin.z * (1 + age));
      this.q.setFromEuler(this.e);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
      this.heat.setX(i, pf.heat0 * Math.exp(-age / pf.cool));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.heat.needsUpdate = true;
    this.mesh.visible = any;
  }
}

interface Piece {
  birth: number;
  p0: THREE.Vector3;
  v0: THREE.Vector3;
  dims: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  rest: number; // height of its centre when lying on the ground
}

/** Bricks, planks and roof tiles on ballistic arcs: p0 + v0 t + g t^2 / 2, resting where they land. */
export class Debris {
  readonly mesh: THREE.InstancedMesh;
  private pieces: Piece[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private g = -15;

  constructor(origin: THREE.Vector3, boom: number, n: number, seed: number) {
    const r = rng(seed);
    const kinds = [
      { d: [0.9, 0.12, 0.2], c: '#6b4a35' },
      { d: [0.32, 0.16, 0.18], c: '#8f4a3c' },
      { d: [0.55, 0.06, 0.4], c: '#3f323e' },
      { d: [0.4, 0.4, 0.4], c: '#7a5a40' },
    ];
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), n);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const k = kinds[Math.floor(r() * kinds.length)];
      const s = 0.7 + r() * 0.9;
      const a = r() * Math.PI * 2;
      const up = 0.35 + r() * 0.85;
      const out = Math.sqrt(1 - Math.min(up * up, 0.95));
      // most pieces fly up and out; a few come towards the street (and the camera)
      const towards = r() < 0.3 ? 1 : 0;
      const dir = new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out * 0.6 + towards * 0.25).normalize();
      this.pieces.push({
        birth: boom + r() * 0.05,
        p0: origin.clone().add(new THREE.Vector3((r() - 0.5) * 3, (r() - 0.5) * 1.5, (r() - 0.5) * 3)),
        v0: dir.multiplyScalar(6 + r() * 8),
        dims: new THREE.Vector3(k.d[0] * s, k.d[1] * s, k.d[2] * s),
        axis: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
        spin: 5 + r() * 12,
        rest: Math.min(k.d[0], k.d[1], k.d[2]) * s * 0.5,
      });
      col.set(k.c).multiplyScalar(0.6 + r() * 0.25);
      this.mesh.setColorAt(i, col);
    }
  }

  /** a spot on the ground (x, z, radius) kept clear of pieces: a shot whose actor stands there */
  keepClear: [number, number, number] | null = null;

  update(t: number) {
    let any = false;
    this.pieces.forEach((pc, i) => {
      const age = t - pc.birth;
      if (age < 0) {
        this.m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.m);
        return;
      }
      any = true;
      // when does it reach the ground?  y0 + vy t + g t^2/2 = rest
      const a = 0.5 * this.g;
      const b = pc.v0.y;
      const c = pc.p0.y - pc.rest;
      const land = (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a);
      const tt = Math.min(age, land);
      this.p.copy(pc.p0).addScaledVector(pc.v0, tt);
      this.p.y = pc.p0.y + pc.v0.y * tt + a * tt * tt;
      if (age > land) {
        // a short skid after landing
        const skid = 1 - Math.exp(-(age - land) * 6);
        this.p.x += pc.v0.x * 0.08 * skid;
        this.p.z += pc.v0.z * 0.08 * skid;
        this.p.y = pc.rest;
      }
      this.q.setFromAxisAngle(pc.axis, pc.spin * tt);
      const kc = this.keepClear;
      if (kc && Math.hypot(this.p.x - kc[0], this.p.z - kc[1]) < kc[2]) {
        this.m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.m);
        return;
      }
      this.m.compose(this.p, this.q, pc.dims);
      this.mesh.setMatrixAt(i, this.m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = any;
  }
}

/** Sparks and embers: points that fly out, float up and flicker; additive, so no ink. */
export class Embers {
  readonly points: THREE.Points;
  readonly mat: THREE.ShaderMaterial;
  constructor(origin: THREE.Vector3, n: number, seed: number) {
    const r = rng(seed);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 4 }, () => r()), 4));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uAge: { value: -1 }, uOrigin: { value: origin.clone() }, uScale: { value: 1000 }, uBright: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uAge; uniform vec3 uOrigin; uniform float uScale;
        varying float vA;
        void main() {
          float a = uAge - aSeed.w * 2.2;
          vec3 dir = normalize(aSeed.xyz * 2.0 - 1.0 + vec3(0.0, 1.1, 0.25));
          float life = 1.4 + aSeed.x * 2.2;
          vec3 p = uOrigin + dir * (2.0 + aSeed.y * 7.0) * (1.0 - exp(-max(a, 0.0) * 2.4));
          p.y += max(a, 0.0) * (0.8 + aSeed.z * 1.8);
          p.x += sin(a * 2.7 + aSeed.x * 31.0) * 0.5 * max(a, 0.0);
          p.z += cos(a * 2.1 + aSeed.y * 17.0) * 0.5 * max(a, 0.0);
          vA = (a > 0.0 && a < life) ? (1.0 - a / life) : 0.0;
          vA *= 0.55 + 0.45 * sin(a * 28.0 + aSeed.z * 60.0);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_PointSize = uScale * (0.05 + aSeed.y * 0.07) / max(-mv.z, 0.5);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uBright; varying float vA;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = 1.0 - smoothstep(0.2, 0.5, length(c));
          gl_FragColor = vec4(vec3(5.0, 2.0, 0.5) * vA * d * uBright, 1.0);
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

/** Rain: thin streaks falling in a box that follows the camera's target. */
export class Rain {
  readonly mesh: THREE.InstancedMesh;
  readonly mat: THREE.ShaderMaterial;
  constructor(n: number, seed: number) {
    const r = rng(seed);
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 3 }, () => r()), 3));
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCenter: { value: new THREE.Vector3() },
        uBox: { value: new THREE.Vector3(16, 12, 16) },
        uSpeed: { value: 11 },
        uWind: { value: new THREE.Vector3(1.6, 0, 0.6) },
        uColor: { value: new THREE.Color(0.8, 0.86, 0.96) },
        uAmount: { value: 0.22 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime; uniform vec3 uCenter; uniform vec3 uBox; uniform float uSpeed; uniform vec3 uWind;
        varying float vA; varying float vNear;
        void main() {
          float h = uBox.y;
          float y = mod(aSeed.z * h - uTime * uSpeed, h);
          vec3 p = uCenter + vec3((aSeed.x - 0.5) * uBox.x, y - h * 0.2, (aSeed.y - 0.5) * uBox.z);
          p += uWind * (y / uSpeed);
          vec3 fall = normalize(vec3(uWind.x, -uSpeed, uWind.z));
          vec3 toCam = normalize(cameraPosition - p + vec3(1e-5));
          vec3 side = normalize(cross(fall, toCam) + vec3(1e-5));
          vec3 wp = p + side * position.x * 0.012 - fall * position.y * 0.6;
          vNear = smoothstep(1.8, 4.5, length(cameraPosition - p)); // no fat bars across the lens
          vA = 0.35 + 0.65 * (0.5 - position.y); // brightest at the leading end (per-vertex, so never 0 at every corner)
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uAmount; varying float vA; varying float vNear;
        void main() { gl_FragColor = vec4(uColor, vA * uAmount * vNear); }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(1);
  }
}

/** The 1-3 frame white-hot core, and the shock ring: additive, no ink. */
export class Flash {
  readonly core: THREE.Mesh;
  readonly ring: THREE.Mesh;
  readonly coreMat: THREE.ShaderMaterial;
  readonly ringMat: THREE.ShaderMaterial;
  constructor(origin: THREE.Vector3, ground: THREE.Vector3) {
    this.coreMat = new THREE.ShaderMaterial({
      uniforms: { uI: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vV = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uI; varying vec3 vN; varying vec3 vV;
        void main() {
          float f = pow(max(dot(normalize(vN), normalize(vV)), 0.0001), 1.5);
          gl_FragColor = vec4(vec3(5.0, 3.8, 2.4) * f * uI, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.core = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.coreMat);
    this.core.position.copy(origin);
    this.core.layers.set(1);
    this.ringMat = new THREE.ShaderMaterial({
      uniforms: { uI: { value: 0 }, uP: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uI; uniform float uP; varying vec2 vUv;
        void main() {
          float r = length(vUv - 0.5) * 2.0;
          float w = 0.06 + 0.1 * uP;
          float band = smoothstep(1.0 - w, 1.0 - w * 0.4, r) * (1.0 - smoothstep(1.0 - w * 0.4, 1.0, r));
          gl_FragColor = vec4(vec3(3.0, 2.2, 1.4) * band * uI, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.copy(ground);
    this.ring.layers.set(1);
  }
}

export interface Blast {
  fire: PuffSystem;
  smoke: PuffSystem;
  dust: PuffSystem;
  flames: PuffSystem;
  leaks: PuffSystem;
  chimney: PuffSystem;
  debris: Debris;
  embers: Embers;
  flash: Flash;
  light: THREE.PointLight;
}

export function buildBlast(scene: THREE.Scene, origin: THREE.Vector3, boom: number, windowPts: THREE.Vector3[], chimneyTop: THREE.Vector3): Blast {
  const r = rng(1234);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const randDir = (upBias: number) => V(r() * 2 - 1, r() * upBias, r() * 2 - 1).normalize();

  const fire: Puff[] = Array.from({ length: 54 }, (_, i) => ({
    birth: boom + (i / 54) * 0.14,
    life: 1.5 + r() * 1.3,
    origin: origin.clone(),
    dir: randDir(1.4).add(V(0, 0.35, 0.2)).normalize(),
    dist: 1.6 + r() * 3.6,
    expand: 0.45 + r() * 0.25,
    rise: 1.4 + r() * 1.6,
    buoy: 0.6,
    size: 1.0 + r() * 1.5,
    grow: 0.14,
    heat0: 1,
    cool: 0.35 + r() * 0.35,
    spin: V(r() * 6, r() * 6, r() * 6),
    shade: 0.55 + r() * 0.2,
    wind: V(0.5, 0, 0),
  }));
  const smoke: Puff[] = Array.from({ length: 70 }, (_, i) => ({
    birth: boom + 0.18 + i * 0.042,
    life: 2.6 + r() * 1.6,
    origin: origin.clone().add(V((r() - 0.5) * 3, -0.8 + r(), (r() - 0.5) * 3)),
    dir: V(0, 1, 0),
    dist: 0,
    expand: 1,
    rise: 3.0 + r() * 1.6,
    buoy: -0.35,
    size: 1.1 + r() * 1.3,
    grow: 0.5,
    heat0: 0.38,
    cool: 0.35,
    spin: V(r() * 3, r() * 3, r() * 3),
    shade: 0.55 + r() * 0.25,
    wind: V(0.9, 0, 0.15),
  }));
  const base = V(origin.x, 0.3, origin.z + 3.6);
  const dust: Puff[] = Array.from({ length: 44 }, (_, i) => {
    const a = (i / 44) * Math.PI * 2 + r() * 0.2;
    return {
      birth: boom + 0.05 + r() * 0.1,
      life: 0.7 + r() * 0.4,
      origin: base.clone(),
      dir: V(Math.cos(a), 0.05, Math.sin(a)),
      dist: 2.5 + r() * 1.5,
      expand: 0.35,
      rise: 0.45,
      buoy: 0,
      size: 0.2 + r() * 0.2,
      grow: 0.2,
      heat0: 0,
      cool: 1,
      spin: V(r() * 3, r() * 3, r() * 3),
      shade: 0.8 + r() * 0.2,
      wind: V(0.3, 0, 0),
    };
  });
  // flames licking from the broken top, after the blast
  // (near the front and above the wall's broken edge, or the street never sees them)
  const flames: Puff[] = Array.from({ length: 96 }, (_, i) => ({
    birth: boom + 0.45 + i * 0.036,
    life: 0.55 + r() * 0.45,
    origin: V(origin.x + (r() - 0.5) * 6, 7.0, origin.z + 1.6 + (r() - 0.5) * 2.4),
    dir: V(0, 1, 0),
    dist: 0,
    expand: 1,
    rise: 2.2 + r() * 1.5,
    buoy: 0.8,
    size: 0.6 + r() * 0.6,
    grow: 0.12,
    heat0: 0.95,
    cool: 0.5,
    spin: V(r() * 4, r() * 4, r() * 4),
    shade: 0.6,
    wind: V(0.4, 0, 0),
  }));
  // anticipation: dust and glow leaking from the mill's windows just before
  const leaks: Puff[] = Array.from({ length: 34 }, (_, i) => {
    const w = windowPts[i % windowPts.length];
    return {
      birth: boom - 1.15 + r() * 0.95,
      life: 0.6 + r() * 0.5,
      origin: w.clone(),
      dir: V((r() - 0.5) * 0.4, 0.2, 1).normalize(),
      dist: 0.6 + r() * 0.8,
      expand: 0.3,
      rise: 0.4,
      buoy: 0,
      size: 0.12 + r() * 0.12,
      grow: 0.12,
      heat0: 0.12,
      cool: 0.4,
      spin: V(r() * 3, r() * 3, r() * 3),
      shade: 0.9,
      wind: V(0.2, 0, 0),
    };
  });
  // the bakery's chimney, gently smoking the whole time
  const chimney: Puff[] = Array.from({ length: 48 }, (_, i) => ({
    birth: -4 + i * 0.3 + r() * 0.12,
    life: 4.2,
    origin: chimneyTop.clone(),
    dir: V(1, 0, 0),
    dist: 0,
    expand: 1,
    rise: 0.5,
    buoy: 0.02,
    size: 0.26 + r() * 0.2,
    grow: 1.2,
    heat0: 0,
    cool: 1,
    spin: V(r() * 2, r() * 2, r() * 2),
    shade: 0.9,
    wind: V(0.8 + r() * 0.2, 0, 0.1),
  }));

  const sys = {
    fire: new PuffSystem(fire, '#4a4452', 1),
    smoke: new PuffSystem(smoke, '#4a4452', 2),
    dust: new PuffSystem(dust, '#c9b48f', 3),
    flames: new PuffSystem(flames, '#4a3a3a', 4),
    leaks: new PuffSystem(leaks, '#cdbb98', 5),
    chimney: new PuffSystem(chimney, '#c9cbd3', 6),
  };
  for (const s of Object.values(sys)) scene.add(s.mesh);
  const debris = new Debris(origin, boom, 90, 77);
  scene.add(debris.mesh);
  const embers = new Embers(origin, 260, 88);
  scene.add(embers.points);
  const flash = new Flash(origin, V(origin.x, 0.06, origin.z + 3.5));
  scene.add(flash.core, flash.ring);
  const light = new THREE.PointLight('#ff8a3d', 0, 70, 1.6);
  light.position.copy(origin).add(V(0, 0.5, 3));
  scene.add(light);
  return { ...sys, debris, embers, flash, light };
}
