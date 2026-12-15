// The explosion as a volume: a raymarched fireball that billows, cools to soot and rolls up into a
// mushroom cloud, the way a filmed (or simulated) explosion does, not a pile of glowing sprites.
//
// The shape is ~36 soft lobes whose centres, sizes and heat are computed here per frame (a pure function
// of age, so every render worker agrees): burst lobes fly out, then migrate onto a rising torus (the cap,
// rolling outward over the top); stem lobes join the cap to the roof; flame lobes lick up from the broken
// roof the whole time. The shader smooth-unions the lobes, displaces them with fbm noise (the billows),
// and marches the camera ray through them: temperature -> emission (white-yellow, orange, red), the rest is
// sooty smoke lit by the moon from above and the fire from below. It's drawn after the ink pass, so ink
// lines never cross it, and stops at the scene's depth, so anything in front of it covers it.
import * as THREE from 'three';
import { rng } from './util';

const N = 36;

const SIMPLEX = /* glsl */ `
vec3 mod289(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x){ return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v){
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}`;

const FRAG = /* glsl */ `
#include <packing>
#define N ${N}
#define STEPS 64
uniform vec4 uLobe[N];
uniform float uHeat[N];
uniform sampler2D uDepth;
uniform vec2 uRes;
uniform float uNear, uFar;
uniform vec3 uCamFwd, uCenter, uOrigin;
uniform float uRadius, uAge, uJit;
uniform vec3 uAmb, uMoon, uGlowCol;
uniform float uGlow, uDensity, uEmit, uAmp, uFreq, uSize;
varying vec3 vWorld;
${SIMPLEX}

float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }

// distance to the lobes' smooth union, and the heat there (the nearby lobes' heat, weighted)
float lobes(vec3 p, out float heat){
  float sd = 1e5;
  float ws = 1e-4;
  float hs = 0.0;
  for (int i = 0; i < N; i++){
    vec4 L = uLobe[i];
    if (L.w <= 0.001) continue;
    float d = length(p - L.xyz) - L.w;
    sd = smin(sd, d, 0.8 * uSize);
    float w = exp(-3.0 * max(d / L.w + 0.6, 0.0));
    ws += w;
    hs += w * uHeat[i];
  }
  heat = hs / ws;
  return sd;
}
float lobesOnly(vec3 p){
  float sd = 1e5;
  for (int i = 0; i < N; i++){
    vec4 L = uLobe[i];
    if (L.w <= 0.001) continue;
    sd = smin(sd, length(p - L.xyz) - L.w, 0.8 * uSize);
  }
  return sd;
}
float fbm(vec3 p){
  float a = 0.55, s = 0.0;
  for (int i = 0; i < 4; i++){ s += a * snoise(p); p = p * 2.07 + vec3(1.7, 9.2, 3.1); a *= 0.48; }
  return s;
}
// temperature -> light: soot red, orange, yellow, white at the core (HDR, linear)
vec3 fireRamp(float t){
  vec3 c = mix(vec3(0.0), vec3(0.3, 0.035, 0.008), smoothstep(0.2, 0.36, t));
  c = mix(c, vec3(2.4, 0.55, 0.08), smoothstep(0.36, 0.58, t));
  c = mix(c, vec3(5.0, 2.6, 0.55), smoothstep(0.55, 0.8, t));
  c = mix(c, vec3(9.0, 7.5, 4.0), smoothstep(0.8, 1.0, t));
  return c;
}

void main(){
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorld - ro);
  vec3 oc = ro - uCenter;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - uRadius * uRadius;
  float h = b * b - c;
  if (h < 0.0) discard;
  h = sqrt(h);
  float t0 = max(-b - h, 0.0);
  float t1 = -b + h;
  // stop at whatever's in front: the scene's depth from the normal pass
  float dz = texture2D(uDepth, gl_FragCoord.xy / uRes).x;
  if (dz < 1.0){
    float vz = perspectiveDepthToViewZ(dz, uNear, uFar);
    t1 = min(t1, -vz / max(dot(rd, uCamFwd), 1e-3));
  }
  if (t1 <= t0) discard;
  float dt = (t1 - t0) / float(STEPS);
  float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uJit * 91.7) * 43758.5453);
  float t = t0 + dt * jit;
  vec3 col = vec3(0.0);
  float T = 1.0;
  vec3 drift = vec3(0.0, -uAge * 0.9, 0.0);
  for (int i = 0; i < STEPS; i++){
    vec3 p = ro + rd * t;
    t += dt;
    float heat;
    float sd = lobes(p, heat);
    if (sd > uAmp * 1.1) continue;
    float n = fbm(p * uFreq + drift);
    float s = sd - n * uAmp;
    if (s > 0.0) continue;
    float dens = clamp(-s / uSize * 1.6, 0.0, 1.0);
    float inner = clamp(-s / uSize / 1.1, 0.0, 1.0);
    // flames and hot cracks: hotter deep inside and where the noise folds
    float flick = snoise(p * uFreq * 3.0 + drift * 2.0 + vec3(0.0, 0.0, uAge * 2.0));
    float temp = heat * (0.12 + 0.88 * pow(inner, 1.4)) * (0.75 + 0.5 * flick);
    vec3 emit = fireRamp(clamp(temp, 0.0, 1.0)) * uEmit;
    // smoke: dark soot, moonlit on top (one shadow probe upward), fire-lit from below
    float up = lobesOnly(p + vec3(0.0, 0.9 * uSize, 0.0)) - n * uAmp;
    float moon = clamp(0.1 + up / uSize * 1.3, 0.0, 1.0);
    float below = exp(-max(p.y - uOrigin.y, 0.0) / uSize * 0.38);
    vec3 soot = vec3(0.2, 0.19, 0.185);
    vec3 lit = soot * (uAmb + uMoon * moon + uGlowCol * (uGlow * below + 4.0 * heat * heat * heat) * (0.3 + 0.7 * (1.0 - inner)));
    float a = 1.0 - exp(-dens * uDensity * dt);
    col += T * a * (lit + emit);
    T *= 1.0 - a;
    if (T < 0.01) break;
  }
  if (isnan(col.r + col.g + col.b + T) || isinf(col.r + col.g + col.b)) { gl_FragColor = vec4(0.0); return; } // never let a bad sample through: bloom would spread it
  gl_FragColor = vec4(col, 1.0 - T);
}`;

const VERT = /* glsl */ `varying vec3 vWorld;
void main(){ vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }`;

interface Lobe {
  kind: 0 | 1 | 2; // 0 burst -> cap, 1 stem, 2 roof flames
  dir: THREE.Vector3;
  az: number;
  speed: number;
  r0: number;
  phi: number;
  cool: number;
  k: number;
  ox: number;
  oz: number;
}

const up = new THREE.Vector3(0, 1, 0);

export class Fireball {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  private lobes: Lobe[] = [];
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();

  /** soot: smoke density multiplier; emit: flame brightness multiplier (the small indoor blasts are mostly flame). */
  soot = 1;
  emit = 1;
  /** extra size in the first second (the burst reads big, then settles to `size`): 0.7 = 1.7x at the blast */
  boost = 0;
  constructor(public origin: THREE.Vector3, depth: THREE.DepthTexture, seed = 41, public size = 1) {
    const r = rng(seed);
    for (let i = 0; i < N; i++) {
      const kind: 0 | 1 | 2 = i < 22 ? 0 : i < 30 ? 1 : 2;
      const az = r() * Math.PI * 2;
      const el = Math.asin(0.1 + 0.9 * r());
      this.lobes.push({
        kind,
        dir: new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)),
        az,
        speed: 0.7 + 0.5 * r(),
        r0: 1.15 + 0.6 * r(),
        phi: r() * Math.PI * 2,
        cool: 0.75 + 0.6 * r(),
        k: r(),
        ox: (r() - 0.5) * 2,
        oz: (r() - 0.5) * 2,
      });
    }
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uLobe: { value: Array.from({ length: N }, () => new THREE.Vector4()) },
        uHeat: { value: new Array(N).fill(0) },
        uDepth: { value: depth },
        uRes: { value: new THREE.Vector2(1, 1) },
        uNear: { value: 0.1 },
        uFar: { value: 400 },
        uCamFwd: { value: new THREE.Vector3() },
        uCenter: { value: new THREE.Vector3() },
        uOrigin: { value: origin.clone() },
        uRadius: { value: 1 },
        uAge: { value: 0 },
        uJit: { value: 0 },
        uAmb: { value: new THREE.Color('#353c62') },
        uMoon: { value: new THREE.Color('#9aa8d8') },
        uGlowCol: { value: new THREE.Color('#ff8a3a') },
        uGlow: { value: 0 },
        uDensity: { value: 2.6 },
        uEmit: { value: 1.3 },
        uAmp: { value: 0.8 },
        uFreq: { value: 0.7 },
        uSize: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Lay the lobes out for this age (seconds since the blast) and point the shader at this camera. */
  update(age: number, camera: THREE.PerspectiveCamera, W: number, H: number, jit: number) {
    const u = this.mat.uniforms;
    const vis = age >= 0;
    this.mesh.visible = vis;
    if (!vis) return;
    const o = this.origin;
    const e = 1 - Math.exp(-age * 5.5); // the burst: fast, then braking hard
    const capRise = 0.8 + 4.0 * (1 - Math.exp(-age * 0.9)) + 0.35 * age;
    const cap = this.w.copy(o).addScaledVector(up, capRise);
    const ring = 0.9 + 1.9 * (1 - Math.exp(-age * 1.0));
    const tube = 1.0 + 0.35 * age;
    const m = smooth(0.25, 1.7, age); // burst positions hand over to the rolling cap
    const lobe = u.uLobe.value as THREE.Vector4[];
    const heat = u.uHeat.value as number[];
    const lo = new THREE.Vector3(1e9, 1e9, 1e9);
    const hi = new THREE.Vector3(-1e9, -1e9, -1e9);
    const pos = this.v;
    const tmp = new THREE.Vector3();
    this.lobes.forEach((L, i) => {
      let rad = 0;
      let h = 0;
      if (L.kind === 0) {
        const burst = new THREE.Vector3().copy(o).addScaledVector(L.dir, 4.4 * L.speed * e).addScaledVector(up, 0.7 * age);
        const phi = L.phi - 1.5 * age; // outward over the top, down the outside, in underneath
        const rho = ring + tube * 0.75 * Math.cos(phi);
        const torus = new THREE.Vector3(cap.x + Math.cos(L.az) * rho, cap.y + tube * 0.6 * Math.sin(phi), cap.z + Math.sin(L.az) * rho);
        pos.copy(burst).lerp(torus, m);
        rad = L.r0 * (0.35 + 0.65 * e) * (1 + 0.3 * age - 0.05 * age * age);
        h = Math.min(1, 1.25 * Math.exp(-age * L.cool));
      } else if (L.kind === 1) {
        const j = (i - 22 + 0.5) / 8;
        pos.copy(o).lerp(cap, 0.08 + 0.8 * j);
        pos.x += Math.sin(age * 1.3 + i) * 0.25 + L.ox * 0.3;
        pos.z += Math.cos(age * 1.1 + i) * 0.25 + L.oz * 0.3;
        rad = (0.75 + 0.45 * L.k) * smooth(0.12, 0.7, age) * (1 + 0.12 * age) * (1 - 0.25 * Math.sin(Math.PI * j));
        h = (0.55 * Math.exp(-age * 0.8) + 0.18) * (1 - 0.8 * j);
      } else {
        // flames off the broken roof: each one licks up, shrinks and cools, then starts again
        const f = (age * 0.9 + L.k) % 1;
        pos.set(o.x + L.ox * 2.8, o.y - 0.4 + f * 3.0, o.z + 1.2 + L.oz * 1.4);
        rad = (0.85 + 0.4 * L.k) * (1 - 0.6 * f) * smooth(0.0, 0.15, age);
        h = (0.95 - 0.55 * f) * (0.9 + 0.1 * Math.sin(age * 11 + i));
      }
      // scale the whole blast about its origin (the bomb in the flour is a small one)
      const sz = this.size * (1 + this.boost * Math.exp(-age * 1.2));
      pos.sub(o).multiplyScalar(sz).add(o);
      rad *= sz;
      lobe[i].set(pos.x, pos.y, pos.z, rad);
      heat[i] = h;
      if (rad > 0.001) {
        lo.min(tmp.set(pos.x - rad, pos.y - rad, pos.z - rad));
        hi.max(tmp.set(pos.x + rad, pos.y + rad, pos.z + rad));
      }
    });
    const amp = (0.75 + 0.1 * age) * this.size;
    const center = lo.clone().add(hi).multiplyScalar(0.5);
    const radius = lo.distanceTo(hi) * 0.5 + amp + 0.5 * this.size;
    this.mesh.position.copy(center);
    this.mesh.scale.setScalar(radius);
    u.uCenter.value.copy(center);
    u.uRadius.value = radius;
    u.uAge.value = age;
    u.uAmp.value = amp;
    u.uFreq.value = 0.75 / (1 + 0.15 * age) / this.size;
    u.uJit.value = jit;
    u.uSize.value = this.size;
    u.uRes.value.set(W, H);
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    camera.getWorldDirection(u.uCamFwd.value);
    // the soot gets thinner as it spreads
    // round 34: long after the blast the column thinned to a dark ghost against the night sky (invisible in the
    // ending); a burning ruin keeps feeding it, lit orange from below, like the reference's smoke columns that read at a glance
    const late = smooth(6, 9, age);
    u.uDensity.value = ((2.8 / (1 + 0.15 * age)) * (1 - late) + 2.2 * late) / (this.size * (1 + this.boost * Math.exp(-age * 1.2))) * this.soot;
    u.uEmit.value = 1.3 * this.emit;
    u.uGlow.value = 1.4 * Math.exp(-age * 0.9) + 0.35 + 1.1 * late;
  }
}

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
