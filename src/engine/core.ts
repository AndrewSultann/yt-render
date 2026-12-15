// The render core: renderer, ink lines, depth of field, bloom and grade, shared by every shot of a film.
// Per view (a shot at one subframe): normal+depth pass -> colour pass (HDR) -> ink -> fx (the fireball) ->
// bloom -> accumulate with a weight (motion-blur subframes and crossfades both average here).
// Then one pass to the canvas: downsample, ACES, grade, dither.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const quadVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export interface Grade {
  exposure: number;
  lift: number;
  gain: number;
  sat: number;
  warm: number;
  flash: number;
  contrast: number;
  /** the colour the blacks lift to (multiplies lift); the reference's shadows sit on a soft plum or lavender, never black */
  liftTint?: [number, number, number];
  /** midtone power after contrast: under 1 brightens the mids without moving black or white */
  gamma?: number;
}

export const DEFAULT_GRADE: Grade = { exposure: 1, lift: 0.06, gain: 1, sat: 1, warm: 0, flash: 0, contrast: 1 };

export interface ViewOpts {
  clear: THREE.Color;
  ink: number; // 0..1 strength of the set's ink lines
  inkFar: number;
  bloom: number;
  bloomThreshold: number;
  focus?: number; // depth of field: focus distance, metres
  aperture?: number; // 0 = no depth of field; 1 = a 1/d difference of 1 gives the full blur radius
}

export class Core {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly fx = new THREE.Scene(); // drawn after the ink pass: the fireball
  /** Round 102: translucent volumes (the flour clouds) that hide the ink of whatever is behind them. Each must also
   *  be on layer 3. They write a veil into the normal target's alpha; the ink pass fades its lines under it. */
  veils: THREE.Points[] = [];
  readonly W: number;
  readonly H: number;
  readonly nTarget: THREE.WebGLRenderTarget;
  private cTarget: THREE.WebGLRenderTarget;
  private iTarget: THREE.WebGLRenderTarget;
  private accTarget: THREE.WebGLRenderTarget;
  /** round 79: a dissolve's incoming shot accumulates here, is graded on its own and mixed in display space */
  private accTarget2: THREE.WebGLRenderTarget;
  private layer = 0;
  private inkQuad: FullScreenQuad;
  private accQuad: FullScreenQuad;
  private finalQuad: FullScreenQuad;
  private inkMat: THREE.ShaderMaterial;
  private accMat: THREE.ShaderMaterial;
  readonly finalMat: THREE.ShaderMaterial;
  private bloom: UnrealBloomPass;
  private normalMat = new THREE.MeshNormalMaterial();
  private swaps: { mesh: THREE.Mesh; normal: THREE.Material }[] = [];

  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(o.width, o.height, false);
    this.renderer.autoClear = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.W = Math.round(o.width * o.scale);
    this.H = Math.round(o.height * o.scale);
    const { W, H } = this;
    this.camera = new THREE.PerspectiveCamera(45, o.width / o.height, 0.05, 600);

    const rt = (opts: THREE.RenderTargetOptions = {}) =>
      new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...opts });
    this.nTarget = new THREE.WebGLRenderTarget(W, H, {
      type: THREE.UnsignedByteType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthTexture: new THREE.DepthTexture(W, H, THREE.FloatType),
    });
    this.cTarget = rt({ samples: 4 });
    this.iTarget = rt({ depthBuffer: false });
    this.accTarget = rt({ depthBuffer: false });
    this.accTarget2 = rt({ depthBuffer: false });

    this.inkMat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: this.cTarget.texture },
        tNormal: { value: this.nTarget.texture },
        tDepth: { value: this.nTarget.depthTexture },
        uTexel: { value: new THREE.Vector2(1 / W, 1 / H) },
        uNear: { value: 0.05 },
        uFar: { value: 600 },
        uW: { value: 2.0 * o.scale },
        uInk: { value: new THREE.Color('#1a1220') },
        uInkFar: { value: 60 },
        uStrength: { value: 0.5 },
        uFocus: { value: 3 },
        uAperture: { value: 0 },
        uMaxR: { value: 10 * o.scale },
      },
      vertexShader: quadVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor; uniform sampler2D tNormal; uniform sampler2D tDepth;
        uniform vec2 uTexel; uniform float uNear; uniform float uFar; uniform float uW;
        uniform vec3 uInk; uniform float uInkFar; uniform float uStrength;
        uniform float uFocus; uniform float uAperture; uniform float uMaxR;
        varying vec2 vUv;
        float lin(float d) { float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
        float D(vec2 o) { return lin(texture2D(tDepth, vUv + o).x); }
        vec3 N(vec2 o) { return normalize(texture2D(tNormal, vUv + o).xyz * 2.0 - 1.0 + vec3(1e-5)); }
        float cocAt(float d) { return clamp(abs(1.0 / max(d, 0.05) - 1.0 / uFocus) * uAperture, 0.0, 1.0); }
        void main() {
          vec4 col = texture2D(tColor, vUv);
          float d0 = D(vec2(0.0));
          float c0 = 0.0;
          // depth of field: a gather over a golden-angle disc; nearer samples spread over sharper ones,
          // farther ones never bleed onto something nearer and sharper
          if (uAperture > 0.0) {
            c0 = cocAt(d0);
            vec3 acc = col.rgb;
            float ws = 1.0;
            for (int i = 1; i < 28; i++) {
              float fi = float(i);
              float r = sqrt(fi / 28.0);
              float a = fi * 2.39996;
              vec2 off = vec2(cos(a), sin(a)) * r * uMaxR * uTexel;
              float di = lin(texture2D(tDepth, vUv + off).x);
              float ci = cocAt(di);
              float eff = di < d0 ? ci : min(ci, c0);
              float w = smoothstep(r - 0.12, r, eff);
              acc += texture2D(tColor, vUv + off).rgb * w;
              ws += w;
            }
            col.rgb = acc / ws;
          }
          if (uStrength <= 0.001) { gl_FragColor = col; return; }
          vec2 dx = vec2(uTexel.x * uW, 0.0);
          vec2 dy = vec2(0.0, uTexel.y * uW);
          float lap = abs(D(-dx) + D(dx) - 2.0 * d0) + abs(D(-dy) + D(dy) - 2.0 * d0);
          float depthEdge = smoothstep(0.02, 0.06, lap / max(d0, 1e-3));
          vec3 n0 = N(vec2(0.0));
          float ne = max(max(1.0 - dot(n0, N(dx)), 1.0 - dot(n0, N(-dx))), max(1.0 - dot(n0, N(dy)), 1.0 - dot(n0, N(-dy))));
          float normalEdge = smoothstep(0.3, 0.55, ne);
          float e = max(depthEdge, normalEdge);
          e *= 1.0 - smoothstep(uInkFar * 0.3, uInkFar, d0) * 0.85;
          e *= 1.0 - smoothstep(0.12, 0.45, c0);
          e *= 1.0 - smoothstep(0.03, 0.35, 1.0 - texture2D(tNormal, vUv).a); // round 102: no ink through the flour clouds
          col.rgb = mix(col.rgb, uInk * min(col.rgb * 0.6 + 0.4, vec3(1.0)), clamp(e * uStrength, 0.0, 1.0));
          gl_FragColor = col;
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.inkQuad = new FullScreenQuad(this.inkMat);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.35, 0.35, 1.0);

    this.accMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: this.iTarget.texture }, uWeight: { value: 1 } },
      vertexShader: quadVert,
      fragmentShader: `uniform sampler2D tSrc; uniform float uWeight; varying vec2 vUv;
        void main(){ gl_FragColor = vec4(texture2D(tSrc, vUv).rgb * uWeight, 1.0); }`,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendEquation: THREE.AddEquation,
      depthTest: false,
      depthWrite: false,
    });
    this.accQuad = new FullScreenQuad(this.accMat);

    this.finalMat = new THREE.ShaderMaterial({
      uniforms: {
        tAcc: { value: this.accTarget.texture },
        uOut: { value: new THREE.Vector2(1 / o.width, 1 / o.height) },
        uExposure: { value: 1 },
        uLift: { value: 0.06 },
        uGain: { value: 1 },
        uSat: { value: 1 },
        uWarm: { value: 0 },
        uFlash: { value: 0 },
        uContrast: { value: 1 },
        uGamma: { value: 1 },
        uLiftTint: { value: new THREE.Vector3(1, 1, 1) },
        uMix: { value: 1 },
      },
      vertexShader: quadVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D tAcc; uniform vec2 uOut;
        uniform float uExposure; uniform float uLift; uniform float uGain; uniform float uSat; uniform float uWarm; uniform float uFlash; uniform float uContrast; uniform vec3 uLiftTint; uniform float uGamma; uniform float uMix;
        varying vec2 vUv;
        vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0001)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec2 o = uOut * 0.25;
          vec3 c = 0.25 * (texture2D(tAcc, vUv + vec2(-o.x, -o.y)).rgb + texture2D(tAcc, vUv + vec2(o.x, -o.y)).rgb
                         + texture2D(tAcc, vUv + vec2(-o.x, o.y)).rgb + texture2D(tAcc, vUv + vec2(o.x, o.y)).rgb);
          c = aces(max(c, vec3(0.0)) * uExposure);
          c = toSRGB(c);
          c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);
          c = pow(c, vec3(uGamma)); // midtones up or down; black and white stay
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, uSat);
          c += vec3(uWarm, uWarm * 0.25, -uWarm * 0.6);
          vec3 lf = uLift * uLiftTint;
          c = lf + c * (uGain - lf);
          // a flash of fire light: the fill burns hot and warm, the ink lines stay dark (a flat white veil
          // turned the characters to ghosts, round 29); only a little of it is a veil
          c = min(c * (1.0 + uFlash * 1.5 * vec3(1.0, 0.82, 0.55)), vec3(1.0));
          c = mix(c, vec3(1.0, 0.94, 0.84), uFlash * 0.32);
          c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
          gl_FragColor = vec4(c * uMix, uMix);
        }`,
      // added onto a black screen: one pass at uMix 1, or a dissolve's two graded pictures at 1-k and k
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendEquation: THREE.AddEquation,
      depthTest: false,
      depthWrite: false,
    });
    this.finalQuad = new FullScreenQuad(this.finalMat);
  }

  /** Every opaque mesh on layer 0 gets a normal material for the ink pass. Call once the world is built. */
  collect(scene: THREE.Object3D) {
    this.swaps = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.layers.isEnabled(0)) return;
      this.swaps.push({ mesh: m, normal: (m.userData.normalMaterial as THREE.Material) ?? this.normalMat });
    });
  }

  begin() {
    const r = this.renderer;
    r.setClearColor(0x000000, 1);
    for (const tg of [this.accTarget, this.accTarget2]) {
      r.setRenderTarget(tg);
      r.clear();
    }
    this.layer = 0;
  }

  /** which accumulator the next views add into (0, or 1 for a dissolve's incoming shot) */
  setLayer(i: number) {
    this.layer = i;
  }

  /** Render the scene from this.camera and add it into the accumulator with this weight. */
  view(scene: THREE.Scene, weight: number, o: ViewOpts) {
    const r = this.renderer;
    const cam = this.camera;
    // 1. normals + depth (layer 0 only: no sky, rain, glows)
    if (o.ink > 0.001 || (o.aperture ?? 0) > 0 || this.fx.children.some((c) => c.visible)) {
      for (const s of this.swaps) {
        s.mesh.userData.colorMaterial = s.mesh.material;
        s.mesh.material = s.normal;
      }
      cam.layers.set(0);
      r.setRenderTarget(this.nTarget);
      r.setClearColor(new THREE.Color(0.5, 0.5, 1.0), 1);
      r.clear();
      const fog = scene.fog;
      const bg = scene.background;
      scene.fog = null;
      scene.background = null;
      r.render(scene, cam);
      for (const s of this.swaps) s.mesh.material = s.mesh.userData.colorMaterial as THREE.Material;
      const veils = this.veils.filter((v) => v.visible);
      if (veils.length) {
        // keep rgb (the normals), multiply alpha by (1 - the cloud's alpha), depth-tested against the scene
        const saved = veils.map((v) => {
          const m = v.material as THREE.Material;
          const k = { m, blending: m.blending, bs: m.blendSrc, bd: m.blendDst, bsa: m.blendSrcAlpha, bda: m.blendDstAlpha };
          m.blending = THREE.CustomBlending;
          m.blendSrc = THREE.ZeroFactor;
          m.blendDst = THREE.OneFactor;
          m.blendSrcAlpha = THREE.ZeroFactor;
          m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
          return k;
        });
        cam.layers.set(3);
        r.render(scene, cam);
        for (const k of saved) {
          k.m.blending = k.blending;
          k.m.blendSrc = k.bs;
          k.m.blendDst = k.bd;
          k.m.blendSrcAlpha = k.bsa;
          k.m.blendDstAlpha = k.bda;
        }
      }
      scene.fog = fog;
      scene.background = bg;
    }
    // 2. colour
    cam.layers.enableAll();
    r.shadowMap.needsUpdate = true;
    r.setRenderTarget(this.cTarget);
    r.setClearColor(o.clear, 1);
    r.clear();
    r.render(scene, cam);
    // 3. ink
    const u = this.inkMat.uniforms;
    u.uStrength.value = o.ink;
    u.uInkFar.value = o.inkFar;
    u.uFocus.value = Math.max(0.2, o.focus ?? 3);
    u.uAperture.value = o.aperture ?? 0;
    r.setRenderTarget(this.iTarget);
    this.inkQuad.render(r);
    // 3b. fx over the inked picture, clipped by the scene's depth
    if (this.fx.children.some((c) => c.visible)) r.render(this.fx, cam);
    // 4. bloom
    this.bloom.strength = o.bloom;
    this.bloom.threshold = o.bloomThreshold;
    this.bloom.render(r, this.iTarget, this.iTarget, 0, false);
    // 5. accumulate
    r.setRenderTarget(this.layer ? this.accTarget2 : this.accTarget);
    this.accMat.uniforms.uWeight.value = weight;
    this.accQuad.render(r);
  }

  /** Grade and show the frame. With g2 and k > 0 (a dissolve), layer 1 is graded with g2 and the two pictures
   *  are mixed on screen at 1-k and k: an editor's crossfade, linear in what you see (round 79: mixing the linear
   *  light before the tone map held the brighter shot and dropped to the darker one in the last two frames). */
  finish(g: Grade, g2?: Grade, k = 0) {
    const r = this.renderer;
    const fm = this.finalMat.uniforms;
    r.setRenderTarget(null);
    r.setClearColor(0x000000, 1);
    r.clear();
    const pass = (tex: THREE.Texture, gg: Grade, w: number) => {
      fm.tAcc.value = tex;
      fm.uMix.value = w;
      fm.uExposure.value = gg.exposure;
      fm.uLift.value = gg.lift;
      fm.uGain.value = gg.gain;
      fm.uSat.value = gg.sat;
      fm.uWarm.value = gg.warm;
      fm.uFlash.value = gg.flash;
      fm.uContrast.value = gg.contrast;
      fm.uGamma.value = gg.gamma ?? 1;
      const lt = gg.liftTint ?? [1, 1, 1];
      fm.uLiftTint.value.set(lt[0], lt[1], lt[2]);
      this.finalQuad.render(r);
    };
    if (g2 && k > 0) {
      if (k < 1) pass(this.accTarget.texture, g, 1 - k);
      pass(this.accTarget2.texture, g2, k);
    } else pass(this.accTarget.texture, g, 1);
  }

  dispose() {
    this.renderer.dispose();
  }
}
