// "Обсерватория" — the 3D scene shown in the bench tab: a telescope on a
// tripod (or a Dobsonian rocker) under a rotating night sky. The model is
// assembled procedurally from primitives and changes with the chosen OTA.

import * as THREE from 'three';
import { skyColor, OBSERVER_LAT_DEG } from './physics.js';
import { telById } from './optics-math.js';

const SKY_RADIUS = 240;
const TARGET_RADIUS = 215;

/** World direction for an equatorial position (RA hours, Dec degrees). */
export function skyWorldDir(raHours, decDeg, lstHours, latDeg = OBSERVER_LAT_DEG) {
  const a = (raHours / 24) * Math.PI * 2;
  const d = (decDeg * Math.PI) / 180;
  let x = -Math.cos(d) * Math.sin(a);
  let y = Math.sin(d);
  let z = Math.cos(d) * Math.cos(a);
  const th = (lstHours * 15 * Math.PI) / 180;
  const x1 = x * Math.cos(th) + z * Math.sin(th);
  const z1 = -x * Math.sin(th) + z * Math.cos(th);
  const al = ((latDeg - 90) * Math.PI) / 180;
  const y2 = y * Math.cos(al) - z1 * Math.sin(al);
  const z2 = y * Math.sin(al) + z1 * Math.cos(al);
  return new THREE.Vector3(x1, y2, z2);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SKY_VERT = /* glsl */ `
out vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;
in vec3 vDir;
out vec4 fragColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform float uGlowAmount;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.42));
  // warm light-pollution dome hugging the horizon
  float band = exp(-max(d.y, 0.0) * 9.0);
  col += uGlow * band * uGlowAmount;
  // faint airglow gradient just above the horizon
  col += uHorizon * 0.25 * exp(-h * 4.0);
  // tiny dithering against banding
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.006;
  fragColor = vec4(col, 1.0);
}
`;

function buildMaterials() {
  return {
    white: new THREE.MeshStandardMaterial({ color: 0xe8e5dd, roughness: 0.4, metalness: 0.1 }),
    cream: new THREE.MeshStandardMaterial({ color: 0xd9d2c2, roughness: 0.5, metalness: 0.08 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x171b22, roughness: 0.5, metalness: 0.45 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0b0d11, roughness: 0.65, metalness: 0.3 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x9aa4b4, roughness: 0.22, metalness: 0.92 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xc7a25c, roughness: 0.32, metalness: 0.85 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x4b3423, roughness: 0.82, metalness: 0.02 }),
    woodDark: new THREE.MeshStandardMaterial({ color: 0x2e2017, roughness: 0.88, metalness: 0.02 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x18315e,
      roughness: 0.05,
      metalness: 0.7,
      emissive: 0x0b2048,
      emissiveIntensity: 1.1,
    }),
    mirror: new THREE.MeshStandardMaterial({
      color: 0x9db2d6,
      roughness: 0.06,
      metalness: 1.0,
      emissive: 0x12213d,
      emissiveIntensity: 0.7,
    }),
    corrector: new THREE.MeshStandardMaterial({
      color: 0x44669c,
      roughness: 0.04,
      metalness: 0.55,
      emissive: 0x18335f,
      emissiveIntensity: 0.9,
    }),
    led: new THREE.MeshStandardMaterial({ color: 0xff2a18, emissive: 0xff2010, emissiveIntensity: 4 }),
  };
}

function cyl(rTop, rBot, h, mat, seg = 24) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
}

function alongZ(mesh) {
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}

function alongX(mesh) {
  mesh.rotation.z = Math.PI / 2;
  return mesh;
}

function box(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

function anchorAt(parent, x, y, z) {
  const a = new THREE.Object3D();
  a.position.set(x, y, z);
  parent.add(a);
  return a;
}

// ─────────────────────────────────────────────────────── tripod & mounts ──
function buildTripod(M) {
  const g = new THREE.Group();
  const hub = cyl(0.06, 0.065, 0.055, M.dark);
  hub.position.y = 1.02;
  g.add(hub);

  const column = cyl(0.03, 0.03, 0.16, M.metal);
  column.position.y = 1.1;
  g.add(column);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const top = new THREE.Vector3(0, 1.0, 0);
    const foot = new THREE.Vector3(Math.cos(a) * 0.52, 0.02, Math.sin(a) * 0.52);
    const dir = foot.clone().sub(top);
    const len = dir.length();
    const leg = cyl(0.018, 0.022, len, M.dark, 12);
    leg.position.copy(top.clone().add(foot).multiplyScalar(0.5));
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    g.add(leg);
    // upper aluminium section
    const upper = cyl(0.024, 0.022, 0.34, M.metal, 12);
    upper.position.copy(top.clone().add(dir.clone().normalize().multiplyScalar(0.16)));
    upper.quaternion.copy(leg.quaternion);
    g.add(upper);
    // rubber foot
    const pad = cyl(0.036, 0.04, 0.03, M.black, 12);
    pad.position.copy(foot).setY(0.015);
    g.add(pad);
    // spreader arm
    const bar = box(0.5, 0.012, 0.022, M.dark);
    bar.position.set(Math.cos(a) * 0.26, 0.52, Math.sin(a) * 0.26);
    bar.rotation.y = -a;
    g.add(bar);
  }
  const tray = cyl(0.075, 0.075, 0.014, M.dark);
  tray.position.y = 0.525;
  g.add(tray);
  return g;
}

function buildForkHead(M) {
  const g = new THREE.Group();
  g.position.y = 1.2;
  const azBase = cyl(0.082, 0.092, 0.075, M.dark);
  azBase.position.y = 0.035;
  g.add(azBase);
  const head = box(0.22, 0.085, 0.14, M.dark);
  head.position.y = 0.115;
  g.add(head);
  for (const sx of [-1, 1]) {
    const arm = box(0.032, 0.2, 0.085, M.dark);
    arm.position.set(sx * 0.115, 0.24, 0);
    g.add(arm);
    const knob = alongX(cyl(0.028, 0.028, 0.02, M.metal, 16));
    knob.position.set(sx * 0.145, 0.29, 0);
    g.add(knob);
  }
  // slow-motion control cable + knob
  const cable = cyl(0.008, 0.008, 0.2, M.metal, 8);
  cable.position.set(0.06, 0.14, -0.09);
  cable.rotation.x = 0.5;
  g.add(cable);
  const knob = cyl(0.024, 0.024, 0.03, M.black, 14);
  knob.position.set(0.06, 0.07, -0.14);
  knob.rotation.x = 0.5;
  g.add(knob);
  // saddle
  const saddle = box(0.1, 0.03, 0.17, M.metal);
  saddle.position.y = 0.36;
  g.add(saddle);
  return g;
}

// ─────────────────────────────────────────────────────────────── finder ──
function addFinder(parent, M, x, y, z, anchorHolder) {
  const f = new THREE.Group();
  f.position.set(x, y, z);
  const tube = alongZ(cyl(0.021, 0.023, 0.21, M.dark, 16));
  f.add(tube);
  const front = alongZ(cyl(0.027, 0.025, 0.03, M.black, 16));
  front.position.z = 0.11;
  f.add(front);
  const glass = alongZ(cyl(0.022, 0.022, 0.006, M.glass, 16));
  glass.position.z = 0.124;
  f.add(glass);
  const back = alongZ(cyl(0.018, 0.018, 0.025, M.black, 14));
  back.position.z = -0.115;
  f.add(back);
  for (const bz of [-0.06, 0.055]) {
    const bracket = box(0.032, 0.085, 0.022, M.dark);
    bracket.position.set(0, -0.06, bz);
    f.add(bracket);
  }
  const holder = alongX(cyl(0.012, 0.012, 0.05, M.dark, 10));
  holder.position.set(0.0, 0, -0.11);
  holder.rotation.z = 0;
  holder.rotation.y = Math.PI / 2;
  f.add(holder);
  parent.add(f);
  if (anchorHolder) anchorHolder.finder = anchorAt(f, 0, 0.05, 0.02);
  return f;
}

function addEyepieceVertical(parent, M, x, y, z, anchors, refs) {
  const barrel = cyl(0.023, 0.023, 0.075, M.dark, 18);
  barrel.position.set(x, y, z);
  parent.add(barrel);
  const ring = cyl(0.026, 0.026, 0.014, M.metal, 18);
  ring.position.set(x, y + 0.038, z);
  parent.add(ring);
  const cup = cyl(0.03, 0.024, 0.032, M.black, 18);
  cup.position.set(x, y + 0.062, z);
  parent.add(cup);
  const glass = cyl(0.021, 0.021, 0.004, M.glass, 16);
  glass.position.set(x, y + 0.078, z);
  parent.add(glass);
  anchors.eyepiece = anchorAt(parent, x, y + 0.1, z);
  refs.eyepieceMesh = barrel;
}

function addFocusKnob(parent, M, x, y, z) {
  const stem = alongX(cyl(0.008, 0.008, 0.05, M.metal, 10));
  stem.position.set(x, y, z);
  parent.add(stem);
  const wheel = alongX(cyl(0.026, 0.026, 0.016, M.black, 18));
  wheel.position.set(x - Math.sign(x) * 0.028, y, z);
  parent.add(wheel);
}

function addNewtonianDetails(tubeGroup, M, r, len, anchors, refs, { finder = true } = {}) {
  const front = len / 2;
  // front opening and dark inner wall
  const frontRing = alongZ(cyl(r + 0.006, r + 0.006, 0.03, M.black, 32));
  frontRing.position.z = front - 0.005;
  tubeGroup.add(frontRing);
  const cavity = alongZ(cyl(r - 0.004, r - 0.004, 0.012, M.black, 32));
  cavity.position.z = front - 0.03;
  tubeGroup.add(cavity);
  // spider vanes
  for (let i = 0; i < 4; i++) {
    const vane = box(0.006, r * 1.95, 0.012, M.dark);
    vane.position.z = front - 0.055;
    vane.rotation.z = (i * Math.PI) / 4;
    tubeGroup.add(vane);
  }
  // secondary mirror holder
  const sec = new THREE.Group();
  sec.position.set(0, 0, front - 0.07);
  const secPlate = cyl(r * 0.32, r * 0.32, 0.012, M.mirror, 20);
  secPlate.rotation.x = Math.PI / 2 - 0.75;
  sec.add(secPlate);
  const secBack = cyl(r * 0.34, r * 0.34, 0.01, M.dark, 20);
  secBack.rotation.x = Math.PI / 2 - 0.75;
  secBack.position.set(0, -0.004, -0.006);
  sec.add(secBack);
  tubeGroup.add(sec);

  // primary mirror at the back
  const cell = alongZ(cyl(r + 0.008, r + 0.002, 0.035, M.dark, 32));
  cell.position.z = -front + 0.015;
  tubeGroup.add(cell);
  const mirror = alongZ(cyl(r - 0.012, r - 0.012, 0.01, M.mirror, 32));
  mirror.position.z = -front + 0.05;
  tubeGroup.add(mirror);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const kn = alongZ(cyl(0.012, 0.012, 0.03, M.metal, 10));
    kn.position.set(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, -front - 0.012);
    tubeGroup.add(kn);
  }

  // side focuser near the front
  const fz = front - Math.min(0.2, len * 0.27);
  const base = box(0.075, 0.05, 0.085, M.dark);
  base.position.set(0, r + 0.012, fz);
  tubeGroup.add(base);
  const drawtube = cyl(0.03, 0.03, 0.09, M.black, 18);
  drawtube.position.set(0, r + 0.045, fz);
  tubeGroup.add(drawtube);
  const topPlate = box(0.08, 0.018, 0.09, M.dark);
  topPlate.position.set(0, r + 0.085, fz);
  tubeGroup.add(topPlate);
  addFocusKnob(tubeGroup, M, 0.05, r + 0.03, fz - 0.02);
  addFocusKnob(tubeGroup, M, 0.05, r + 0.03, fz + 0.025);
  addEyepieceVertical(tubeGroup, M, 0, r + 0.13, fz, anchors, refs);

  if (finder) addFinder(tubeGroup, M, r * 0.32, r + 0.075, -len * 0.12, anchors);

  anchors.objective = anchorAt(tubeGroup, 0, r + 0.03, front - 0.02);
  anchors.mount = anchorAt(tubeGroup, 0, -r - 0.02, 0);
}

// ──────────────────────────────────────────────────────────── refractor ──
function buildRefractor(tel, M, anchors, refs) {
  const ota = new THREE.Group();
  const r = 0.052;
  const len = 0.98;
  const tube = alongZ(cyl(r, r, len, M.white, 32));
  ota.add(tube);
  // dew shield
  const dew = alongZ(cyl(r + 0.006, r + 0.006, 0.17, M.black, 32));
  dew.position.z = len / 2 + 0.035;
  ota.add(dew);
  // lens cell and objective glass
  const cell = alongZ(cyl(r + 0.009, r + 0.009, 0.035, M.dark, 32));
  cell.position.z = len / 2 - 0.02;
  ota.add(cell);
  const lens = alongZ(cyl(r - 0.006, r - 0.006, 0.008, M.glass, 32));
  lens.position.z = len / 2 + 0.005;
  ota.add(lens);
  // tube rings and dovetail
  for (const rz of [-0.16, 0.15]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.005, 0.011, 10, 36), M.dark);
    ring.position.z = rz;
    ota.add(ring);
  }
  const dovetail = box(0.055, 0.02, 0.36, M.dark);
  dovetail.position.set(0, -r - 0.014, 0);
  ota.add(dovetail);
  // focuser
  const focusBody = alongZ(cyl(0.037, 0.037, 0.09, M.dark, 24));
  focusBody.position.z = -len / 2 - 0.03;
  ota.add(focusBody);
  const drawtube = alongZ(cyl(0.022, 0.022, 0.07, M.metal, 20));
  drawtube.position.z = -len / 2 - 0.1;
  ota.add(drawtube);
  addFocusKnob(ota, M, 0.05, 0, -len / 2 - 0.025);
  addFocusKnob(ota, M, 0.05, 0, -len / 2 - 0.06);
  // star diagonal + eyepiece
  const diag = box(0.06, 0.06, 0.06, M.dark);
  diag.position.set(0, 0.025, -len / 2 - 0.13);
  diag.rotation.x = 0.15;
  ota.add(diag);
  addEyepieceVertical(ota, M, 0, 0.075, -len / 2 - 0.14, anchors, refs);
  addFinder(ota, M, 0.0, r + 0.075, 0.02, anchors);
  // brand ring
  const accent = new THREE.Mesh(new THREE.TorusGeometry(r + 0.002, 0.006, 8, 36), M.gold);
  accent.position.z = len / 2 - 0.09;
  ota.add(accent);

  anchors.objective = anchorAt(ota, 0, r + 0.02, len / 2 + 0.04);
  return ota;
}

function buildNewton(tel, M, anchors, refs) {
  const ota = new THREE.Group();
  const r = 0.093;
  const len = 0.74;
  const tube = alongZ(cyl(r, r, len, M.white, 36));
  ota.add(tube);
  for (const rz of [-0.17, 0.16]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.004, 0.011, 10, 40), M.dark);
    ring.position.z = rz;
    ota.add(ring);
  }
  const dovetail = box(0.06, 0.022, 0.38, M.dark);
  dovetail.position.set(0, -r - 0.015, 0);
  ota.add(dovetail);
  const accent = new THREE.Mesh(new THREE.TorusGeometry(r + 0.002, 0.006, 8, 40), M.gold);
  accent.position.z = len / 2 - 0.075;
  ota.add(accent);
  addNewtonianDetails(ota, M, r, len, anchors, refs);
  return ota;
}

function buildMaksutov(tel, M, anchors, refs) {
  const ota = new THREE.Group();
  const r = 0.078;
  const len = 0.5;
  const tube = alongZ(cyl(r, r, len, M.white, 36));
  ota.add(tube);
  // front corrector plate
  const frontRing = alongZ(cyl(r + 0.008, r + 0.01, 0.045, M.dark, 36));
  frontRing.position.z = len / 2;
  ota.add(frontRing);
  const corrector = alongZ(cyl(r - 0.008, r - 0.008, 0.008, M.corrector, 36));
  corrector.position.z = len / 2 + 0.012;
  ota.add(corrector);
  // rear cell and visual back
  const rear = alongZ(cyl(r + 0.006, r + 0.004, 0.06, M.dark, 36));
  rear.position.z = -len / 2 - 0.01;
  ota.add(rear);
  const back = alongZ(cyl(0.038, 0.038, 0.07, M.dark, 24));
  back.position.z = -len / 2 - 0.075;
  ota.add(back);
  const knob = alongX(cyl(0.026, 0.026, 0.022, M.metal, 20));
  knob.position.set(-r - 0.02, -0.03, -len / 2 + 0.02);
  ota.add(knob);
  const knob2 = alongX(cyl(0.018, 0.018, 0.02, M.metal, 16));
  knob2.position.set(-r - 0.016, 0.03, -len / 2 + 0.02);
  ota.add(knob2);
  // diagonal + eyepiece
  const diag = box(0.062, 0.062, 0.062, M.dark);
  diag.position.set(0, 0.03, -len / 2 - 0.125);
  ota.add(diag);
  addEyepieceVertical(ota, M, 0, 0.08, -len / 2 - 0.13, anchors, refs);
  addFinder(ota, M, 0.0, r + 0.07, 0.0, anchors);
  // dovetail + ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.004, 0.012, 10, 40), M.dark);
  ring.position.z = 0;
  ota.add(ring);
  const dovetail = box(0.06, 0.02, 0.34, M.dark);
  dovetail.position.set(0, -r - 0.014, 0);
  ota.add(dovetail);
  const accent = new THREE.Mesh(new THREE.TorusGeometry(r + 0.002, 0.006, 8, 40), M.gold);
  accent.position.z = len / 2 - 0.06;
  ota.add(accent);

  anchors.objective = anchorAt(ota, 0, r + 0.02, len / 2 + 0.03);
  return ota;
}

function buildDobson(tel, M, anchors, refs) {
  const g = new THREE.Group();
  // ground board + rocker box
  const ground = box(0.74, 0.045, 0.58, M.woodDark);
  ground.position.y = 0.024;
  g.add(ground);
  const rocker = box(0.64, 0.46, 0.5, M.wood);
  rocker.position.y = 0.275;
  g.add(rocker);
  const rockerTop = box(0.66, 0.035, 0.44, M.woodDark);
  rockerTop.position.y = 0.5;
  g.add(rockerTop);
  for (const sx of [-1, 1]) {
    const side = box(0.04, 0.52, 0.56, M.wood);
    side.position.set(sx * 0.34, 0.32, 0);
    g.add(side);
    const bearing = alongX(cyl(0.13, 0.13, 0.035, M.dark, 32));
    bearing.position.set(sx * 0.34, 0.66, 0);
    g.add(bearing);
    const bearingCap = alongX(cyl(0.05, 0.05, 0.045, M.metal, 20));
    bearingCap.position.set(sx * 0.34, 0.66, 0);
    g.add(bearingCap);
  }
  // tube (big Newtonian) pivoting around y = 0.68
  const ota = new THREE.Group();
  ota.position.y = 0.68;
  const r = 0.15;
  const len = 1.18;
  const tube = alongZ(cyl(r, r, len, M.white, 40));
  ota.add(tube);
  const accent = new THREE.Mesh(new THREE.TorusGeometry(r + 0.002, 0.007, 8, 44), M.gold);
  accent.position.z = len / 2 - 0.11;
  ota.add(accent);
  addNewtonianDetails(ota, M, r, len, anchors, refs);
  g.add(ota);

  anchors.mount = anchorAt(g, 0.36, 0.35, 0.24);
  refs.ota = ota;
  return { group: g, ota };
}

export class Observatory {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x05070f, 0.0055);
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 600);
    this.orbit = { az: 0.62, polar: 1.42, dist: 6.6, target: new THREE.Vector3(0, 1.55, 0) };
    this.width = 1;
    this.height = 1;
    this.M = buildMaterials();
    this.telId = null;
    this.labels = { objective: 'Объектив', eyepiece: 'Окуляр', finder: 'Искатель', mount: 'Монтировка' };
    this.time = 0;

    this.setupLights();
    this.setupSky();
    this.setupGround();
    this.setupMountAndScope('newt150');
    this.bindPointer();
    this.updateCamera();
  }

  setupLights() {
    // Moonlit night: a cool key from the upper left of the camera, a blue rim
    // from behind and just enough fill so the white tube stays readable.
    const hemi = new THREE.HemisphereLight(0x4a63a0, 0x0a0f18, 1.15);
    this.scene.add(hemi);
    const moon = new THREE.DirectionalLight(0xd2e0ff, 3.4);
    moon.position.set(-4.5, 6.5, 6.5);
    this.scene.add(moon);
    const rim = new THREE.DirectionalLight(0x4a6cc4, 1.6);
    rim.position.set(4, 3.5, -5);
    this.scene.add(rim);
    const front = new THREE.DirectionalLight(0x8fa6d8, 1.15);
    front.position.set(3.5, 2.2, 6);
    this.scene.add(front);
    // red astronomy headlamp glow — keep it close and local so it only kisses
    // the mount and the ground with red
    this.redLight = new THREE.PointLight(0xff3a1e, 1.1, 2.4, 2);
    this.redLight.position.set(0.45, 1.35, 0.55);
    this.scene.add(this.redLight);
  }

  setupSky() {
    this.skyRoot = new THREE.Group();
    this.skyRoot.rotation.x = ((OBSERVER_LAT_DEG - 90) * Math.PI) / 180;
    this.scene.add(this.skyRoot);
    this.skySpin = new THREE.Group();
    this.skyRoot.add(this.skySpin);

    this.skyMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0.03, 0.05, 0.13) },
        uHorizon: { value: new THREE.Color(0.06, 0.1, 0.24) },
        uGlow: { value: new THREE.Color(0.5, 0.28, 0.14) },
        uGlowAmount: { value: 0.1 },
      },
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 40, 24), this.skyMat);
    dome.renderOrder = -10;
    this.skySpin.add(dome);

    this.starLayers = [];
    const layers = [
      { count: 1150, seed: 11, size: 1.25, bright: [0.25, 0.75] },
      { count: 190, seed: 22, size: 2.1, bright: [0.6, 1.0] },
      { count: 46, seed: 33, size: 3.1, bright: [0.85, 1.0] },
    ];
    for (const layer of layers) {
      const rnd = mulberry32(layer.seed);
      const positions = new Float32Array(layer.count * 3);
      const colors = new Float32Array(layer.count * 3);
      for (let i = 0; i < layer.count; i++) {
        const a = rnd() * Math.PI * 2;
        const sinD = rnd() * 2 - 1;
        const d = Math.asin(sinD);
        const x = -Math.cos(d) * Math.sin(a);
        const y = Math.sin(d);
        const z = Math.cos(d) * Math.cos(a);
        positions[i * 3] = x * SKY_RADIUS;
        positions[i * 3 + 1] = y * SKY_RADIUS;
        positions[i * 3 + 2] = z * SKY_RADIUS;
        const t = rnd();
        const col = new THREE.Color().setHSL(t < 0.7 ? 0.6 : 0.09, t < 0.7 ? 0.35 : 0.55, 0.72 + rnd() * 0.2);
        const b = layer.bright[0] + rnd() * (layer.bright[1] - layer.bright[0]);
        colors[i * 3] = col.r * b;
        colors[i * 3 + 1] = col.g * b;
        colors[i * 3 + 2] = col.b * b;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const mat = new THREE.PointsMaterial({
        size: layer.size,
        sizeAttenuation: false,
        vertexColors: true,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
      const pts = new THREE.Points(geo, mat);
      pts.renderOrder = -5;
      this.skySpin.add(pts);
      this.starLayers.push({ mat, baseSize: layer.size, bright: layer.bright[1] });
    }
  }

  setupGround() {
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x0a0f16, roughness: 0.96, metalness: 0.02 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 64), groundMat);
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);

    const padMat = new THREE.MeshStandardMaterial({ color: 0x0e141d, roughness: 0.92 });
    const pad = new THREE.Mesh(new THREE.CircleGeometry(3.4, 56), padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.006;
    this.scene.add(pad);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(3.35, 3.48, 56),
      new THREE.MeshBasicMaterial({ color: 0x1a2433, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.009;
    this.scene.add(ring);

    // horizon silhouettes: low hills and distant conifers
    const rnd = mulberry32(909);
    const silMat = new THREE.MeshBasicMaterial({ color: 0x03050a, fog: true });
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + rnd() * 0.08;
      const rad = 62 + rnd() * 14;
      const h = 3 + rnd() * 8;
      const w = 10 + rnd() * 12;
      const hill = new THREE.Mesh(new THREE.ConeGeometry(w, h, 7), silMat);
      hill.position.set(Math.cos(a) * rad, h / 2 - 0.4, Math.sin(a) * rad);
      hill.rotation.y = rnd() * 3;
      this.scene.add(hill);
      if (rnd() > 0.55) {
        const treeH = 4 + rnd() * 5;
        const tree = new THREE.Mesh(new THREE.ConeGeometry(0.9 + rnd() * 0.6, treeH, 6), silMat);
        const tr = 38 + rnd() * 16;
        tree.position.set(Math.cos(a + 0.05) * tr, treeH / 2, Math.sin(a + 0.05) * tr);
        this.scene.add(tree);
      }
    }
  }

  setupMountAndScope(telId) {
    if (this.scopeGroup) this.scene.remove(this.scopeGroup);
    const tel = telById(telId);
    this.telId = telId;
    const M = this.M;
    const anchors = {};
    const refs = {};
    const group = new THREE.Group();
    this.redLightAnchor = new THREE.Object3D();

    if (tel.kind === 'dobson') {
      const { group: g } = buildDobson(tel, M, anchors, refs);
      group.add(g);
      this.scopeGroup = group;
      this.otaGroup = refs.ota;
      this.otaGroup.rotation.y = -0.95;
      this.otaGroup.rotation.x = -0.86;
      group.add(this.redLight); // keep light in scene, harmless re-add
      this.redLight.position.set(0.85, 0.75, 0.95);
      this.labels = {
        objective: 'Главное зеркало',
        eyepiece: 'Окуляр',
        finder: 'Искатель',
        mount: 'Табурет Добсона',
      };
    } else {
      group.add(buildTripod(M));
      const azGroup = new THREE.Group();
      const fork = buildForkHead(M);
      azGroup.add(fork);
      let ota;
      if (tel.kind === 'refractor') ota = buildRefractor(tel, M, anchors, refs);
      else if (tel.kind === 'maksutov') ota = buildMaksutov(tel, M, anchors, refs);
      else ota = buildNewton(tel, M, anchors, refs);
      // the tube axis sits in the fork saddle (fork head is 1.2 m up, saddle +0.36)
      ota.position.y = 1.56;
      azGroup.add(ota);
      azGroup.rotation.y = -0.95;
      ota.rotation.x = -0.88;
      group.add(azGroup);
      this.otaGroup = ota;
      this.azGroup = azGroup;
      // red LED on the fork + matching light
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), M.led);
      led.position.set(0.02, 0.17, 0.075);
      fork.add(led);
      const ledWorld = new THREE.Object3D();
      led.add(ledWorld);
      anchors.led = ledWorld;
      anchors.mount = anchorAt(fork, 0.135, 0.26, 0.05);
      this.labels = {
        objective: tel.kind === 'maksutov' ? 'Корректор' : 'Объектив',
        eyepiece: 'Окуляр',
        finder: 'Искатель',
        mount: 'Монтировка',
      };
      group.add(this.redLight);
      this.redLight.position.set(0.45, 1.35, 0.55);
    }

    this.anchors = anchors;
    this.scopeGroup = group;
    this.scene.add(group);
    this.scene.updateMatrixWorld(true);
  }

  setTelescope(telId) {
    if (telId === this.telId) return;
    this.setupMountAndScope(telId);
  }

  setSky({ lstHours, bortle }) {
    const lst = lstHours ?? 6;
    this.skySpin.rotation.y = (lst * 15 * Math.PI) / 180;
    const base = skyColor(bortle ?? 4);
    const z = this.skyMat.uniforms;
    z.uZenith.value.setRGB(base[0] * 1.7, base[1] * 1.7, base[2] * 1.8);
    z.uHorizon.value.setRGB(base[0] * 3.1, base[1] * 3.1, base[2] * 3.3);
    const glowT = Math.pow(Math.max(0, Math.min(1, ((bortle ?? 4) - 2) / 7)), 1.6);
    z.uGlowAmount.value = 0.1 + glowT * 1.5;
    z.uGlow.value.setRGB(0.95, 0.55, 0.28);
    for (const layer of this.starLayers) {
      const fade = Math.max(0.04, 1.25 - (bortle ?? 4) * 0.135);
      layer.mat.opacity = Math.min(1, fade * (layer.bright > 0.9 ? 1.35 : 1));
    }
    // red light ambience follows the sky quality a little
    this.scene.fog.color.setRGB(base[0] * 1.2 + 0.01, base[1] * 1.2 + 0.012, base[2] * 1.3 + 0.02);
  }

  resize(w, h) {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    for (const layer of this.starLayers) {
      layer.mat.size = layer.baseSize * dpr;
    }
  }

  updateCamera() {
    const { az, polar, dist, target } = this.orbit;
    const sp = Math.sin(polar);
    this.camera.position.set(
      target.x + dist * sp * Math.sin(az),
      target.y + dist * Math.cos(polar),
      target.z + dist * sp * Math.cos(az)
    );
    this.camera.lookAt(target);
  }

  bindPointer() {
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const down = (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      this.canvas.setPointerCapture?.(e.pointerId);
    };
    const move = (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      this.orbit.az -= dx * 0.006;
      this.orbit.polar = Math.max(0.72, Math.min(1.52, this.orbit.polar - dy * 0.004));
      this.updateCamera();
    };
    const up = (e) => {
      dragging = false;
      this.canvas.releasePointerCapture?.(e.pointerId);
    };
    this.canvas.addEventListener('pointerdown', down);
    this.canvas.addEventListener('pointermove', move);
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.orbit.dist = Math.max(3.1, Math.min(12, this.orbit.dist * (1 + Math.sign(e.deltaY) * 0.07)));
        this.updateCamera();
      },
      { passive: false }
    );
  }

  /** Screen position (CSS px) of an anchor or world vector; null if behind camera. */
  project(worldVec) {
    const v = worldVec.clone().project(this.camera);
    if (v.z < -1 || v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * this.width, y: (-v.y * 0.5 + 0.5) * this.height };
  }

  anchorWorld(partId) {
    const a = this.anchors?.[partId];
    if (!a) return null;
    return a.getWorldPosition(new THREE.Vector3());
  }

  /** World direction (unit vector) of a sky position for labels. */
  skyDir(ra, dec, lstHours) {
    return skyWorldDir(ra, dec, lstHours).multiplyScalar(TARGET_RADIUS);
  }

  render(dt = 0) {
    this.time += dt;
    // subtle living touches: breathing red LED glow
    if (this.redLight) this.redLight.intensity = 1.1 + Math.sin(this.time * 2.1) * 0.15;
    this.renderer.render(this.scene, this.camera);
  }
}
