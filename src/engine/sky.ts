// The sky dome: a gradient, soft clouds by day, stars and a moon by night. Follows the camera; colour only
// (layer 1), so the ink pass sees it as far depth and draws the skyline.
import * as THREE from 'three';

export class Sky {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  constructor() {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uBottom: { value: new THREE.Color() },
        uClouds: { value: 0 },
        uCloudCol: { value: new THREE.Color() },
        uStars: { value: 0 },
        uMoon: { value: 0 },
        uBands: { value: 0 },
        uRanges: { value: 0 }, // round 111
        uBandCol: { value: new THREE.Color('#7f8ad6') }, // round 112 (was #8e94cc)
        uMoonDir: { value: new THREE.Vector3(-0.45, 0.42, -0.78).normalize() },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom; uniform vec3 uCloudCol;
        uniform float uClouds; uniform float uStars; uniform float uMoon; uniform float uBands; uniform float uRanges; uniform vec3 uBandCol; uniform vec3 uMoonDir; uniform float uTime;
        varying vec3 vDir;
        float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vnoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
        // round 111: the far range's height at an azimuth (radians of elevation): sharp peaks, highest behind the
        // rival mill under the moon (-z), a spur under the king's castle at -2.25
        const float AZC = -2.25;
        float farRidge(float az) {
          vec2 ring = vec2(cos(az), sin(az));
          float back = 0.5 + 0.5 * smoothstep(0.1, -0.85, cos(az));
          float pk = 0.050 * pow(1.0 - abs(sin(az * 2.0 + 0.7)), 2.0) + 0.034 * pow(1.0 - abs(sin(az * 5.0 + 1.9)), 3.0)
            + 0.018 * pow(1.0 - abs(sin(az * 11.0 + 0.3)), 3.0) + 0.010 * (vnoise(ring * 24.0) - 0.5);
          float dc = az - AZC;
          return 0.03 + pk * back * 1.25 + 0.016 * exp(-(dc * dc) / (0.028 * 0.028));
        }
        void main() {
          vec3 d = normalize(vDir);
          float y = d.y;
          vec3 c = y > 0.0 ? mix(uHorizon, uTop, pow(clamp(y, 0.0, 1.0), 0.42)) : mix(uHorizon, uBottom, clamp(-y * 4.0, 0.0, 1.0));
          if (uClouds > 0.0 && y > 0.0) {
            vec2 uv = d.xz / (y + 0.18) * 1.6 + vec2(uTime * 0.02, 0.0);
            float n = fbm(uv);
            float k = smoothstep(0.42, 0.62, n) * smoothstep(0.0, 0.25, y);
            float shade = smoothstep(0.5, 0.75, fbm(uv + 0.35));
            c = mix(c, uCloudCol * (0.82 + 0.18 * shade), k * uClouds);
          }
          // round 99: the reference's night skies carry thin, crisp, pale cloud strips under the moon (VS1Z at 35 and 44 s);
          // ours were a bare gradient. Long strips in azimuth, thin in elevation, a lit top edge, brighter near the moon
          if (uBands > 0.0 && y > 0.0) {
            float el = asin(clamp(y, 0.0, 1.0));
            float az = atan(d.x, d.z);
            vec2 bp = vec2(az * 2.6 + uTime * 0.004, el * 16.0);
            float n0 = fbm(bp);
            float nUp = fbm(bp + vec2(0.0, 0.22));
            float zone = smoothstep(0.03, 0.09, el) * smoothstep(0.46, 0.3, el);
            float band = smoothstep(0.585, 0.6, n0) * zone;
            float top = band * (1.0 - smoothstep(0.585, 0.6, nUp));
            float nearMoon = pow(max(dot(d, normalize(uMoonDir)), 0.0), 6.0);
            vec3 bc = mix(uBandCol, vec3(0.80, 0.81, 0.95), 0.12 + 0.6 * nearMoon);
            bc = mix(bc, vec3(0.9, 0.9, 0.99), top * (0.3 + 0.4 * nearMoon));
            c = mix(c, bc, band * uBands);
          }
          if (uStars > 0.0 && y > 0.05) {
            vec2 g = d.xz / (y + 0.4) * 90.0;
            vec2 id = floor(g);
            float r = h21(id);
            vec2 f = fract(g) - 0.5 - (vec2(h21(id + 3.1), h21(id + 7.7)) - 0.5) * 0.6;
            float star = step(0.93, r) * smoothstep(0.08, 0.0, length(f));
            c += vec3(1.4, 1.45, 1.6) * star * uStars * smoothstep(0.05, 0.3, y);
          }
          if (uMoon > 0.0) {
            vec3 md = normalize(uMoonDir);
            float a = dot(d, md);
            // a big storybook moon (about 7 degrees across): a crisp cream disc with soft grey seas, kept
            // just under the bloom threshold so it reads as a shape, not a blob; a wide soft halo round it
            float disc = smoothstep(0.99800, 0.99822, a);
            vec3 ux = normalize(cross(md, vec3(0.0, 1.0, 0.0)));
            vec3 uy = cross(ux, md);
            vec2 q = vec2(dot(d, ux), dot(d, uy)) / 0.0632;
            float sea = smoothstep(0.36, 0.18, length(q - vec2(-0.3, 0.22))) + 0.8 * smoothstep(0.3, 0.12, length(q - vec2(0.26, -0.12)))
              + 0.6 * smoothstep(0.22, 0.08, length(q - vec2(0.04, 0.48))) + 0.5 * smoothstep(0.18, 0.06, length(q - vec2(-0.12, -0.5)));
            vec3 moonCol = mix(vec3(1.02, 0.98, 0.84), vec3(0.78, 0.77, 0.78), clamp(sea, 0.0, 1.0) * 0.55) * (1.0 - 0.14 * dot(q, q));
            float glow = pow(max(a, 0.0), 260.0) * 0.32 + pow(max(a, 0.0), 26.0) * 0.14;
            c = mix(c, moonCol, disc * min(uMoon, 1.0)) + vec3(0.55, 0.6, 0.95) * glow * uMoon * (1.0 - disc);
          }
          // round 111: distant ranges. the reference's wides run out to snow-capped mountains and far castles (VS1Z's army,
          // castle walls at night, the closing sunset); ours ended in a foggy line behind the nearest roofs. Drawn
          // here, at infinity, so they cost nothing and sit in the sky's own haze: a far range lit on the moon's side
          // with snow caps and gullies, the king's castle on a spur, a nearer forested ridge with a pine edge
          if (uRanges > 0.0 && y > -0.02) {
            float el = asin(clamp(y, -1.0, 1.0));
            float az = atan(d.x, d.z);
            vec2 ring = vec2(cos(az), sin(az));
            float fw = max(fwidth(el), 0.0004);
            float back = 0.5 + 0.5 * smoothstep(0.1, -0.85, cos(az));
            float rF = farRidge(az);
            float e = 0.004;
            float slope = (farRidge(az + e) - farRidge(az - e)) / (2.0 * e);
            vec3 md = normalize(uMoonDir);
            float am = atan(md.x, md.z);
            float lit = smoothstep(-0.3, 0.3, -slope * clamp(sin(am - az) * 5.0, -1.0, 1.0)); // no seam under the moon
            float azc = AZC;
            float dx = az - azc;
            float far = smoothstep(rF + fw, rF - fw, el);
            vec3 rock = mix(uTop * 0.95, mix(uBottom, uTop, 0.3), lit);
            // snow on the upper third of each peak, with irregular gullies running down from it
            float gully = pow(vnoise(vec2(az * 140.0, el * 25.0)), 3.0) * 0.6 + pow(vnoise(ring * 55.0), 2.0) * 0.4;
            float snowLine = 0.03 + (rF - 0.03) * 0.66 + 0.004 * (vnoise(ring * 110.0 + el * 60.0) - 0.5) - 0.022 * gully * smoothstep(0.02, 0.07, rF - 0.03);
            float snow = smoothstep(snowLine - fw, snowLine + fw, el);
            // the lit snow brighter than the sky behind it and the shaded snow darker, so every summit reads against it
            vec3 snowCol = mix(mix(uBottom, uTop, 0.35), vec3(0.34, 0.35, 0.46), lit);
            vec3 fc = mix(rock, snowCol, snow);
            // haze at the foot, and the moon's glow carried onto the slopes near it
            fc = mix(fc, mix(uHorizon, uBottom, 0.5), 0.6 * smoothstep(0.03 + 0.25 * (rF - 0.03), 0.0, el));
            float glowM = pow(max(dot(d, md), 0.0), 26.0) * 0.14;
            fc += vec3(0.55, 0.6, 0.95) * glowM * 0.6;
            c = mix(c, fc, far);
            // the king's castle on a spur of the far range, left of the moon: three towers, a wall, lit windows
            float baseC = farRidge(azc) - 0.003;
            float hC = 0.0;
            if (abs(dx) < 0.03) {
              // the wall, crenellated
              float wall = 0.011 + 0.0014 * step(0.5, fract(dx / 0.0016));
              hC = abs(dx) < 0.02 ? wall : 0.0;
              // towers: [offset, half width, height]
              for (int i = 0; i < 3; i++) {
                float o = i == 0 ? -0.017 : (i == 1 ? 0.0 : 0.0165);
                float hw = i == 1 ? 0.0036 : 0.0028;
                float th = i == 1 ? 0.031 : (i == 0 ? 0.022 : 0.019);
                float q = abs(dx - o);
                if (q < hw) hC = max(hC, th);
                // a pointed roof
                float roof = th + 0.011 * (1.0 - q / (hw * 1.25));
                if (q < hw * 1.25) hC = max(hC, roof);
              }
            }
            float castle = hC > 0.0 ? smoothstep(baseC + hC + fw, baseC + hC - fw, el) * step(baseC - 0.004, el) : 0.0;
            vec3 cc = mix(uBottom, uTop, 0.25);
            // lit windows: a few warm specks
            vec2 wq = vec2(dx / 0.0016, (el - baseC) / 0.0026);
            vec2 wi = floor(wq);
            float win = step(0.72, h21(wi + 17.0)) * step(abs(fract(wq.x) - 0.5), 0.22) * step(abs(fract(wq.y) - 0.5), 0.25) * step(1.0, wi.y) * step(el, baseC + hC - 0.004);
            cc = mix(cc, vec3(2.2, 1.25, 0.45), win);
            c = mix(c, cc, castle);
            // the nearer ridge: rolling, dark with forest, its top edge a line of pines
            float rN = 0.012 + 0.02 * fbm(ring * 2.4 + 3.7) * (0.6 + 0.4 * back);
            float g = (az / 6.28318 + 0.5) * 900.0;
            float id = floor(g);
            float f = fract(g) - 0.5;
            float ph = (0.003 + 0.005 * h21(vec2(id, 5.0))) * step(0.25, h21(vec2(id, 9.0)));
            rN += ph * max(0.0, 1.0 - abs(f) * 2.3);
            float near = smoothstep(rN + fw, rN - fw, el);
            vec3 nc = mix(uBottom, uTop, 0.32);
            // a dusting of snow in the clearings
            nc = mix(nc, mix(uBottom, uHorizon, 0.6), 0.5 * smoothstep(0.6, 0.75, vnoise(vec2(g * 0.25, el * 900.0))) * smoothstep(rN - 0.002, rN - 0.012, el));
            nc = mix(nc, uBottom, 0.5 * smoothstep(rN * 0.6, 0.0, el));
            c = mix(c, nc, near);
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), this.mat);
    this.mesh.layers.set(1);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }
}
