// Eyepiece optical pipeline (WebGL2 via Three.js).
//
//   scene pass  → plate texture + catalogue stars drawn at catalogue positions
//   blur H / V  → long-exposure PSF: seeing ∝ airmass^0.6, diffraction, defocus
//   final pass  → lateral chromatic aberration, atmospheric dispersion, sky
//                 glow, filters, eyepiece field stop, vignette, grain, tone map

import * as THREE from 'three';
import { FIELD_STOP_FRACTION, MAX_STARS } from './optics-math.js';

const VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const SCENE_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D tPlate;
uniform vec2 uRes;
uniform float uFovDeg;
uniform vec2 uPan;
uniform float uPlateSpanDeg;
uniform float uPlateGain;
uniform float uHasPlate;

uniform int uStarCount;
uniform vec4 uStarPos[${MAX_STARS}];
uniform vec3 uStarColor[${MAX_STARS}];
uniform float uMagLim;
uniform float uStarAmp;
uniform float uExtinction;
uniform float uScint;
uniform float uSpikes;
uniform float uTime;

void main() {
  vec2 q = (vUv - 0.5) * uRes / min(uRes.x, uRes.y);
  // q is measured in units of the short side: the field stop has radius
  // FIELD_STOP_FRACTION/2 there, and that radius must equal half the true FOV.
  float pxPerDeg = min(uRes.x, uRes.y) * ${FIELD_STOP_FRACTION.toFixed(2)} / uFovDeg;
  vec2 sky = q * (uFovDeg / ${FIELD_STOP_FRACTION.toFixed(2)}) + uPan;

  vec3 col = vec3(0.0);

  // extended object from the procedural plate
  if (uHasPlate > 0.5) {
    vec2 uv = 0.5 + sky / uPlateSpanDeg;
    float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    vec4 t = texture(tPlate, uv);
    col += t.rgb * t.a * uPlateGain * inside;
  }

  // catalogue stars: brightness follows the limiting magnitude of the setup
  for (int i = 0; i < ${MAX_STARS}; i++) {
    if (i >= uStarCount) break;
    vec4 sd = uStarPos[i];
    vec2 d = (sky - sd.xy) * pxPerDeg;
    float d2 = dot(d, d);
    if (d2 > 2600.0) continue;

    // flux relative to a star sitting exactly at the limiting magnitude
    float rel = pow(10.0, -0.4 * (sd.z - uMagLim));
    rel = min(rel, 1500.0);
    float sc = 1.0 + uScint * sin(uTime * (2.2 + fract(sd.w * 7.31) * 4.5) + sd.w * 37.0);
    float amp = rel * uStarAmp * sc * uExtinction;
    vec3 sc3 = uStarColor[i];

    float sig = 0.55;
    float core = exp(-d2 / (2.0 * sig * sig));
    vec3 c = sc3 * amp * core;

    // Newtonian spider diffraction spikes: only on the brightest, saturated
    // stars, and with clamped amplitude so −1 mag stars do not blow out.
    if (uSpikes > 0.5 && rel > 400.0) {
      float L = 2.6 + 0.75 * log2(rel);
      float w = 0.42;
      float s1 = exp(-abs(d.x) / L) * exp(-d.y * d.y / (2.0 * w * w));
      float s2 = exp(-abs(d.y) / L) * exp(-d.x * d.x / (2.0 * w * w));
      c += sc3 * min(amp, 9.0) * 0.05 * (s1 + s2);
    }
    col += c;
  }

  fragColor = vec4(col, 1.0);
}
`;

const BLUR_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D tMap;
uniform vec2 uTexel;
uniform vec2 uDir;
uniform float uSigmaPx;

void main() {
  float stepPx = max(1.0, uSigmaPx * 0.5);
  float s = max(0.35, uSigmaPx / stepPx);
  vec3 acc = texture(tMap, vUv).rgb;
  float wsum = 1.0;
  for (int i = 1; i <= 8; i++) {
    float x = float(i);
    float w = exp(-0.5 * x * x / (s * s));
    vec2 off = uDir * uTexel * stepPx * x;
    acc += texture(tMap, vUv + off).rgb * w;
    acc += texture(tMap, vUv - off).rgb * w;
    wsum += 2.0 * w;
  }
  fragColor = vec4(acc / wsum, 1.0);
}
`;

const FINAL_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D tScene;
uniform vec2 uRes;
uniform vec3 uSkyColor;
uniform float uSkyLevel;
uniform vec3 uFilterCont;
uniform vec3 uFilterEmit;
uniform float uEmission;
uniform float uChroma;
uniform vec2 uDisp;
uniform float uExposure;
uniform float uNoise;
uniform float uTime;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 q = (vUv - 0.5) * uRes / min(uRes.x, uRes.y);
  float r = length(q);
  float fieldR = ${FIELD_STOP_FRACTION.toFixed(2)} * 0.5;

  if (r > fieldR + 0.006) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  // lateral chromatic aberration + atmospheric dispersion: R and B pulled apart
  vec2 radial = q / fieldR;
  // (scaled by the short side so the fringe is the same fraction of the field)
  vec2 shiftC = radial * uChroma * 0.0017;
  // atmospheric dispersion lifts the blue image relative to the red one
  vec2 uvR = vUv + shiftC - uDisp;
  vec2 uvG = vUv;
  vec2 uvB = vUv - shiftC + uDisp;

  vec3 scene = vec3(
    texture(tScene, uvR).r,
    texture(tScene, uvG).g,
    texture(tScene, uvB).b
  );

  vec3 filt = mix(uFilterCont, uFilterEmit, uEmission);
  vec3 col = scene * filt + uSkyColor * uSkyLevel;

  // eyepiece vignette and the dark rim of the field stop
  float vig = 1.0 - 0.34 * pow(smoothstep(0.1, fieldR, r), 2.0);
  col *= vig;
  float rim = smoothstep(fieldR - 0.035, fieldR, r);
  col *= 1.0 - 0.55 * rim;

  // soft edge of the circular field stop
  float mask = 1.0 - smoothstep(fieldR - 0.003, fieldR + 0.003, r);
  col *= mask;

  // filmic tone mapping (ACES fit) then gamma
  col = max(col * uExposure, 0.0);
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = clamp(col, 0.0, 1.0);

  // visual noise: the eye's own noise floor is strongest in the dark parts
  float n = hash(gl_FragCoord.xy + fract(uTime) * vec2(113.1, 71.7)) - 0.5;
  float dark = 1.0 - clamp(dot(col, vec3(0.4, 0.45, 0.15)), 0.0, 1.0);
  col = max(col, 0.0) + n * uNoise * (0.25 + 0.75 * dark);

  // proper sRGB transfer (small values stay near black instead of being lifted)
  vec3 lo = col * 12.92;
  vec3 hi = 1.055 * pow(max(col, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055;
  col = mix(lo, hi, step(vec3(0.0031308), col));

  fragColor = vec4(col, 1.0);
}
`;

export class EyepieceRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);

    this.blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    this.blank.needsUpdate = true;

    const mkRT = (w, h) =>
      new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
      });
    this.rtScene = mkRT(2, 2);
    this.rtBlurA = mkRT(2, 2);
    this.rtBlurB = mkRT(2, 2);

    this.starPos = new Float32Array(MAX_STARS * 4);
    this.starCol = new Float32Array(MAX_STARS * 3);

    this.sceneMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: SCENE_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tPlate: { value: this.blank },
        uRes: { value: new THREE.Vector2(2, 2) },
        uFovDeg: { value: 1 },
        uPan: { value: new THREE.Vector2(0, 0) },
        uPlateSpanDeg: { value: 1 },
        uPlateGain: { value: 1 },
        uHasPlate: { value: 0 },
        uStarCount: { value: 0 },
        uStarPos: { value: this.starPos },
        uStarColor: { value: this.starCol },
        uMagLim: { value: 11 },
        uStarAmp: { value: 0.55 },
        uExtinction: { value: 1 },
        uScint: { value: 0.12 },
        uSpikes: { value: 0 },
        uTime: { value: 0 },
      },
    });

    this.blurMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tMap: { value: null },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uDir: { value: new THREE.Vector2(1, 0) },
        uSigmaPx: { value: 1 },
      },
    });

    this.finalMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: FINAL_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tScene: { value: null },
        uRes: { value: new THREE.Vector2(2, 2) },
        uSkyColor: { value: new THREE.Vector3(0.02, 0.03, 0.075) },
        uSkyLevel: { value: 0.02 },
        uFilterCont: { value: new THREE.Vector3(1, 1, 1) },
        uFilterEmit: { value: new THREE.Vector3(1, 1, 1) },
        uEmission: { value: 0 },
        uChroma: { value: 0 },
        uDisp: { value: new THREE.Vector2(0, 0) },
        uExposure: { value: 1.5 },
        uNoise: { value: 0.018 },
        uTime: { value: 0 },
      },
    });

    this.width = 2;
    this.height = 2;
    this.initialized = false;
  }

  setPlate(canvasOrNull) {
    if (this.plateTexture) {
      this.plateTexture.dispose();
      this.plateTexture = null;
    }
    if (!canvasOrNull) {
      this.sceneMat.uniforms.tPlate.value = this.blank;
      return;
    }
    const tex = new THREE.CanvasTexture(canvasOrNull);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    this.plateTexture = tex;
    this.sceneMat.uniforms.tPlate.value = tex;
  }

  /** Target pixel size of the drawing buffer. Returns actual width/height. */
  setSize(w, h) {
    const W = Math.max(2, Math.round(w));
    const H = Math.max(2, Math.round(h));
    if (W === this.width && H === this.height && this.initialized) return { width: W, height: H };
    this.width = W;
    this.height = H;
    this.renderer.setSize(W, H, false);
    this.rtScene.setSize(W, H);
    this.rtBlurA.setSize(W, H);
    this.rtBlurB.setSize(W, H);
    this.sceneMat.uniforms.uRes.value.set(W, H);
    this.finalMat.uniforms.uRes.value.set(W, H);
    this.initialized = true;
    return { width: W, height: H };
  }

  drawQuad(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.camera);
  }

  render(p) {
    const sm = this.sceneMat.uniforms;
    sm.uFovDeg.value = p.fovDeg;
    sm.uPan.value.set(p.pan.x, p.pan.y);
    sm.uPlateSpanDeg.value = p.plateSpanDeg;
    sm.uPlateGain.value = p.plateGain;
    sm.uHasPlate.value = p.hasPlate ? 1 : 0;
    sm.uStarCount.value = Math.min(MAX_STARS, p.starCount);
    sm.uMagLim.value = p.magLim;
    sm.uStarAmp.value = p.starAmp;
    sm.uExtinction.value = p.extinction;
    sm.uScint.value = p.scint;
    sm.uSpikes.value = p.spikes ? 1 : 0;
    sm.uTime.value = p.time;
    if (p.starPos) this.starPos.set(p.starPos.subarray(0, MAX_STARS * 4));
    if (p.starCol) this.starCol.set(p.starCol.subarray(0, MAX_STARS * 3));

    // 1. scene
    this.drawQuad(this.sceneMat, this.rtScene);

    // 2. separable blur with the combined PSF sigma
    const bm = this.blurMat.uniforms;
    bm.uTexel.value.set(1 / this.width, 1 / this.height);
    bm.uSigmaPx.value = Math.max(0.3, p.blurSigmaPx);
    bm.tMap.value = this.rtScene.texture;
    bm.uDir.value.set(1, 0);
    this.drawQuad(this.blurMat, this.rtBlurA);
    bm.tMap.value = this.rtBlurA.texture;
    bm.uDir.value.set(0, 1);
    this.drawQuad(this.blurMat, this.rtBlurB);

    // 3. final composite
    const fm = this.finalMat.uniforms;
    fm.tScene.value = this.rtBlurB.texture;
    fm.uSkyColor.value.set(p.skyColor[0], p.skyColor[1], p.skyColor[2]);
    fm.uSkyLevel.value = p.skyLevel;
    fm.uFilterCont.value.set(p.filterCont[0], p.filterCont[1], p.filterCont[2]);
    fm.uFilterEmit.value.set(p.filterEmit[0], p.filterEmit[1], p.filterEmit[2]);
    fm.uEmission.value = p.emission;
    fm.uChroma.value = p.chroma;
    fm.uDisp.value.set(0, p.dispUvY ?? 0);
    fm.uExposure.value = p.exposure;
    fm.uNoise.value = p.noise;
    fm.uTime.value = p.time;
    this.drawQuad(this.finalMat, null);
  }

  dispose() {
    this.plateTexture?.dispose();
    this.blank.dispose();
    this.rtScene.dispose();
    this.rtBlurA.dispose();
    this.rtBlurB.dispose();
    this.sceneMat.dispose();
    this.blurMat.dispose();
    this.finalMat.dispose();
    this.renderer.dispose();
  }
}
