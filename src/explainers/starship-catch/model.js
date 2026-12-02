import * as THREE from 'three';
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { materials } from '../../framework/parts.js';
import { calloutSets } from '../../framework/callouts.js';
import { clamp01, smooth, TAU } from '../../framework/motion.js';
import { concreteAlbedoMap } from '../../framework/textures.js';

// Starbase-style launch-and-catch tower with a Super Heavy booster, a Starship
// upper stage and the orbital launch mount, presented as a studio diorama on a
// concrete apron that fades into the studio floor.
//
// SCALE: 1 world unit = 40 m (M = 1/40). Every constant below is real metres
// times M so the silhouette holds true ratio by construction:
//   booster      71 m tall, 9 m dia      -> 1.775 x 0.225
//   ship         52 m tall               -> 1.30
//   tower        ~146 m incl. mast       -> 3.50 lattice + 0.16 mast
//   launch mount ~20 m to the table top  -> 0.50
//   chopsticks   ~28 m arms              -> 0.70
//   catch        booster base ~30 m above the mount table, pins ~113 m up
// MECHANISM (researched — IMechE "How to catch a rocket", NASASpaceflight
// Flight 5 recap, Musk 2020): no landing legs. The booster returns, lights its
// inner 13 Raptors for the landing burn at ~1 km and >1,000 km/h, shuts 10 of
// them down and flies the last few hundred metres on the 3 centre engines,
// which gimbal to slide it sideways from an offset aim point into the gap
// between two open arms. The arms close in the last seconds AROUND the body
// (a cradle, not a grip); two catch pins just below the grid fins drop onto
// rails on top of the arms, the engines cut, and shock absorbers under the
// rails take the last of the fall. The carriage then lowers the booster back
// onto the mount it launched from.
//
// ENGINES: 33 Raptors — outer ring 20 (fixed), middle ring 10 + centre 3 (the
// 13 that gimbal). Outer bells drawn 1.16 m across (real ~1.3 m) so the ring
// of 20 packs inside the 9 m skirt without interpenetrating — a 10% shrink.
// SCALE BREAKS (deliberate): none on the booster; catch pins are drawn as
// 0.9 m stubs — real fittings are of that order.
// KINEMATIC SIMPLIFICATION (disclosed): the two arms hinge on a slewing
// carriage nose ~6 m off the tower face, and swing TOGETHER about it when
// moving a ship sideways. The real arms each pivot on their own hinge and are
// coordinated in software; the rigid pair keeps their spacing constant here.

export const M = 1 / 40;
const Y0 = 0.02; // apron top

// booster
const B_R = 4.5 * M; // 0.1125
const B_BODY = 1.73;
const B_H = 1.775; // incl. hot-stage ring
const PIN_Y = 1.56; // pin underside above the booster base
const PIN_R = 0.011;
const PIN_OUT = 0.075;
const FIN_Y = 1.655;
const SHIELD_Y = 0.046;
const RINGS = {
  out: { n: 20, r: 0.0965, rb: 0.0145, h: 0.052, phase: 0 },
  mid: { n: 10, r: 0.058, rb: 0.0155, h: 0.042, phase: TAU / 20 },
  ctr: { n: 3, r: 0.0215, rb: 0.0155, h: 0.042, phase: TAU / 12 },
};

// ship
const S_R = B_R;
const S_BARREL = 0.88;
const S_H = 1.3;
const SHIP_PIN_Y = 0.96;
const SHIP_COM = 0.5; // pivot for the belly-flop and the flip

// launch mount
const MOUNT_TOP = Y0 + 0.5;
const RING_IN = 0.125;
const RING_OUT = 0.25;
const RING_T = 0.07;

// tower
const T_CZ = -0.68;
const T_HALF = 0.13;
const T_C = 0.118; // column centre offset
const T_H = 3.5;
const T_MOD = 9;

// carriage + arms
const PIVOT_Z = -0.4; // slew pivot (carriage nose), world z
const GRIP = 0.4; // pivot -> booster axis
const ARM_L = 0.7;
const HINGE_X = 0.175;
const OPEN_ANG = 0.5; // ~29 deg per arm when open
const SQ = 0.02; // rail shock-absorber stroke (~0.8 m)
const SLEW_STAND = 1.35; // slew that reaches the ship transport stand

// catch geometry
const CATCH_BASE = MOUNT_TOP + 0.75;
const CATCH_RAIL = CATCH_BASE + PIN_Y;
const SET_RAIL = MOUNT_TOP + PIN_Y;
const OFF = { x: 0.18, z: 0.95 }; // offset aim point (beside the tower)
const H0 = 4.5; // approach starts this far above the catch

// transporter
const TR_DECK = 0.034;
const TR_STAND = 0.062;
const SHIP_ON_TR = Y0 + TR_DECK + TR_STAND;
const STAND = { x: GRIP * Math.sin(SLEW_STAND), z: PIVOT_Z + GRIP * Math.cos(SLEW_STAND) };
const FAR = { x: 7.5, z: 2.6 };

// The booster's descent into the catch, u in [0,1]. Shared by the model's
// path line and the step choreography so the drawn path and the flown path are
// the same curve. y decelerates to zero speed at the catch; the sideways move
// happens in the last stretch; tilt follows lateral acceleration (thrust leans
// into the move first, then back out of it to stop).
export function approach(u) {
  const uu = clamp01(u);
  const y = CATCH_BASE + H0 * Math.pow(1 - uu, 1.5);
  const a = 0.55;
  const b = 0.9;
  const w = clamp01((uu - a) / (b - a));
  const s = w * w * (3 - 2 * w);
  const k = 1 - s;
  const acc = uu > a && uu < b ? 6 - 12 * w : 0; // d2(smooth)/dw2
  const lean = 0.012 * acc; // radians per unit of normalised acceleration
  return {
    x: OFF.x * k,
    y,
    z: OFF.z * k,
    // the base moves toward -OFF; accelerating that way needs the top tipped
    // the same way: rotation.z > 0 tips +y toward -x, rotation.x < 0 toward -z
    tiltZ: lean * (OFF.x / Math.hypot(OFF.x, OFF.z)),
    tiltX: -lean * (OFF.z / Math.hypot(OFF.x, OFF.z)),
  };
}

// ---------------------------------------------------------------------------
// textures
// ---------------------------------------------------------------------------
function rand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Stainless skin: ring-by-ring sheet tone variation, faint weld seams every
// ~1.8 m, and soot climbing from the engines. Canvas top = vehicle top.
function skinMap({ seed = 7, soot = 0.32, rings = 40, sootStrength = 1 } = {}) {
  const w = 512;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  const r = rand(seed);
  const ringH = h / rings;
  for (let i = 0; i < rings; i++) {
    const v = 226 + Math.floor((r() - 0.5) * 18);
    x.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    x.fillRect(0, i * ringH, w, ringH + 1);
    // a slightly warmer/cooler vertical sheet seam in some rings
    if (r() > 0.4) {
      const sx = Math.floor(r() * w);
      x.fillStyle = 'rgba(150,150,155,0.35)';
      x.fillRect(sx, i * ringH, 1, ringH);
    }
    x.fillStyle = 'rgba(120,118,116,0.55)';
    x.fillRect(0, i * ringH, w, 1.5);
  }
  // soot: warm grey-brown, strongest at the base, streaky upward
  const top = h * (1 - soot);
  const g = x.createLinearGradient(0, h, 0, top);
  g.addColorStop(0, `rgba(58,48,40,${0.85 * sootStrength})`);
  g.addColorStop(0.35, `rgba(84,72,60,${0.5 * sootStrength})`);
  g.addColorStop(1, 'rgba(120,108,96,0)');
  x.fillStyle = g;
  x.fillRect(0, top, w, h - top);
  for (let i = 0; i < 160; i++) {
    const sx = r() * w;
    const len = (0.2 + r() * 0.8) * (h - top);
    const a = (0.06 + r() * 0.16) * sootStrength;
    const sg = x.createLinearGradient(0, h, 0, h - len);
    sg.addColorStop(0, `rgba(40,32,26,${a})`);
    sg.addColorStop(1, 'rgba(40,32,26,0)');
    x.fillStyle = sg;
    x.fillRect(sx, h - len, 1 + r() * 4, len);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Hot-stage ring: dark steel with tall vent windows all the way round.
function ventMap() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#5a5c60';
  x.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 36; i++) {
    const sx = (i / 36) * 512 + 3;
    x.fillStyle = '#121315';
    x.fillRect(sx, 12, 8, 40);
  }
  x.fillStyle = '#3c3e42';
  x.fillRect(0, 0, 512, 5);
  x.fillRect(0, 59, 512, 5);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Black hexagonal heat-shield tiles with lighter grout and per-tile tone.
function tileMap() {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = '#4a4b4e';
  x.fillRect(0, 0, w, h);
  const r = rand(31);
  const R = 18;
  const dx = R * Math.sqrt(3);
  const dy = R * 1.5;
  for (let row = -1; row < h / dy + 1; row++) {
    for (let col = -1; col < w / dx + 1; col++) {
      const cx = col * dx + (row % 2 ? dx / 2 : 0);
      const cy = row * dy;
      const v = 20 + Math.floor(r() * 16);
      x.fillStyle = `rgb(${v},${v},${v + 2})`;
      x.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        const px = cx + Math.cos(a) * (R - 1.6);
        const py = cy + Math.sin(a) * (R - 1.6);
        if (k === 0) x.moveTo(px, py);
        else x.lineTo(px, py);
      }
      x.closePath();
      x.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// Plume gradient along the cone: v=1 is the nozzle exit (bright), v=0 the tip.
function plumeTex(stops) {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 256, 0, 0); // canvas bottom = v 0
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g;
  x.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}



// steam / vapour: alpha = opacity * (N.V)^4 — soft rim, no sprite, no GTAO square
const PUFF_VS = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const PUFF_FS = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
    gl_FragColor = vec4(uColor, uOpacity * f * f * f * f);
  }`;

// ---------------------------------------------------------------------------
// geometry helpers (everything merged into a few draw calls)
// ---------------------------------------------------------------------------
const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function strut(a, b, w, d = w) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.BoxGeometry(w, len, d);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
function boxAt(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}
// filleted block for anything big enough to catch a highlight on its edges
function rboxAt(w, h, d, x, y, z, r = 0.006) {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2));
  g.translate(x, y, z);
  return g;
}
function cylAt(r, h, x, y, z, seg = 16, axis = 'y') {
  const g = new THREE.CylinderGeometry(r, r, h, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}
function merged(list, mat, { cast = true, receive = false } = {}) {
  const mesh = new THREE.Mesh(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g))), mat);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}


function setNoOcclude(root, on) {
  root.traverse((o) => {
    if (o.isMesh) o.userData.noOcclude = on;
  });
}

// ---------------------------------------------------------------------------
export function buildStarshipCatch({ scene }) {
  // top: the whole build. root: the launch site (spins on the turntable,
  // hides for the engine-base insert). insert: the enlarged booster base.
  const top = new THREE.Group();
  scene.add(top);
  const root = new THREE.Group();
  top.add(root);
  const labels = calloutSets(['hook', 'machines', 'easy', 'plasma', 'tiles', 'flaps', 'catch', 'twist']);

  // --- materials ------------------------------------------------------------
  const boosterSkin = materials.brushedSteel(0xffffff);
  boosterSkin.map = skinMap({ seed: 11, soot: 0.34 });
  boosterSkin.roughness = 0.9; // roughnessMap multiplies (~0.5): lands ~0.4
  boosterSkin.normalScale.set(0.18, 0.18);
  const shipSkin = materials.brushedSteel(0xffffff);
  shipSkin.map = skinMap({ seed: 23, soot: 0.12, rings: 29, sootStrength: 0.5 });
  shipSkin.roughness = 0.74;
  shipSkin.normalScale.set(0.18, 0.18);
  const ventMat = new THREE.MeshStandardMaterial({ map: ventMap(), metalness: 0.6, roughness: 0.55 });
  const tileMat = new THREE.MeshStandardMaterial({ map: tileMap(), metalness: 0, roughness: 0.82 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x2c2e32, metalness: 0.55, roughness: 0.62 });
  const liner = new THREE.MeshStandardMaterial({ color: 0x141414, metalness: 0.2, roughness: 0.9, side: THREE.BackSide });
  const bellMat = new THREE.MeshPhysicalMaterial({ color: 0x8c857c, metalness: 1, roughness: 0.52 });
  const bellIn = new THREE.MeshStandardMaterial({ color: 0x1a1714, metalness: 0.3, roughness: 0.85, side: THREE.BackSide });
  const shieldMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3c, metalness: 0.1, roughness: 0.9 });
  // grid fins are bare, heat-dulled steel — not bright paint
  const finMat = new THREE.MeshStandardMaterial({ color: 0x62666c, metalness: 0.8, roughness: 0.52 });
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x41454c, metalness: 0.55, roughness: 0.58 });
  const towerDark = new THREE.MeshStandardMaterial({ color: 0x24272c, metalness: 0.4, roughness: 0.7 });
  const armMat = materials.paintedMetal(0x8f949b);
  armMat.clearcoat = 0.2;
  armMat.clearcoatRoughness = 0.4;
  armMat.roughness = 0.5;
  // wear strip on the rail top: dark satin steel, scuffed by every catch
  const railMat = new THREE.MeshStandardMaterial({ color: 0x5e6268, metalness: 0.85, roughness: 0.38 });
  const rodMat = materials.chrome(0xc9ced4);
  rodMat.roughness = 0.22;
  const hydMat = new THREE.MeshStandardMaterial({ color: 0x23262b, metalness: 0.6, roughness: 0.45 });
  const mountMat = new THREE.MeshStandardMaterial({ color: 0x4d5158, metalness: 0.6, roughness: 0.55 });
  const concreteMap = concreteAlbedoMap();
  const concrete = new THREE.MeshStandardMaterial({ color: 0x9c9a95, map: concreteMap, metalness: 0, roughness: 0.92 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, metalness: 0.7, roughness: 0.4 });

  // =========================================================================
  //  ENVIRONMENT — Starbase, mid-afternoon in November: flat Texas coast, the
  //  Gulf to the east (here -z, behind the tower), sun low in the south-west.
  //  The stage owns the lights, so the mood comes from these shaders. No
  //  sprites anywhere (GTAO stamps a dark square behind every quad).
  // =========================================================================
  const env = new THREE.Group(); // ground-level dressing (hidden in the sky sets)
  top.add(env);
  const SUN_DIR = new THREE.Vector3(-0.62, 0.36, -0.7).normalize();
  const skyU = { uSun: { value: SUN_DIR }, uAlt: { value: 0 } };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(60, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: skyU,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSun; uniform float uAlt;
        varying vec3 vWorld;
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise(vec3 x) {
          vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float fbm(vec3 p) { float a = 0.5; float s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.07; a *= 0.5; } return s; }
        void main() {
          vec3 dir = normalize(vWorld - cameraPosition);
          float h = dir.y;
          float s = max(dot(dir, uSun), 0.0);
          // --- ground level: hazy coastal blue, warm toward the sun
          float t = clamp(h, 0.0, 1.0);
          vec3 zen = vec3(0.07, 0.20, 0.48);
          vec3 hor = mix(vec3(0.44, 0.53, 0.64), vec3(0.74, 0.58, 0.42), pow(s, 3.0));
          vec3 g = mix(hor, zen, pow(t, 0.55));
          // fair-weather cumulus + high streaks, lit on the sun side
          float n = fbm(vec3(dir.x * 3.2, dir.y * 9.0, dir.z * 3.2) + 11.0);
          float cu = smoothstep(0.55, 0.78, n) * smoothstep(0.02, 0.12, h) * (1.0 - smoothstep(0.28, 0.5, h));
          vec3 cuCol = mix(vec3(0.46, 0.49, 0.56), vec3(0.92, 0.84, 0.74), 0.4 + 0.6 * pow(s, 2.0));
          g = mix(g, cuCol, cu * 0.85);
          float ci = smoothstep(0.6, 0.82, fbm(vec3(dir.x * 1.4, dir.y * 30.0, dir.z * 1.4) + 4.0)) * smoothstep(0.15, 0.45, h);
          g = mix(g, vec3(0.78, 0.8, 0.84), ci * 0.3);
          g += vec3(1.0, 0.78, 0.5) * (0.22 * pow(s, 8.0) + 0.5 * pow(s, 90.0));
          g = mix(g, vec3(0.30, 0.31, 0.30), smoothstep(0.0, -0.05, h)); // below the horizon (ground covers it)
          g = pow(max(g, 0.0), vec3(2.2)); // authored in display space; the composer expects linear
          // --- high altitude (~20 km): the sky deepens, a cloud deck far below
          float hd = h + 0.06;
          vec3 hiSky = mix(vec3(0.55, 0.68, 0.86), vec3(0.04, 0.12, 0.34), pow(clamp(hd, 0.0, 1.0), 0.45));
          float deck = fbm(vec3(dir.x / max(-hd, 0.03) * 0.9, 0.0, dir.z / max(-hd, 0.03) * 0.9) + 2.0);
          vec3 below = mix(vec3(0.42, 0.52, 0.64), vec3(0.95, 0.96, 0.98), smoothstep(0.42, 0.7, deck));
          below = mix(below, vec3(0.62, 0.70, 0.80), smoothstep(-0.25, 0.0, hd));
          vec3 hi = hd > 0.0 ? hiSky : below;
          hi += vec3(1.0, 0.85, 0.6) * (0.18 * pow(s, 8.0) + 0.5 * pow(s, 120.0));
          // --- near space (~70 km): black above, a thin bright limb, the night
          //     side of the planet below with cloud swirls
          float hs = h + 0.12;
          vec3 cell = floor(dir * 380.0);
          float star = step(0.9986, hash(cell)) * (0.3 + 0.7 * hash(cell + 3.0));
          vec3 spaceAbove = vec3(0.004, 0.006, 0.014) + vec3(0.8, 0.85, 1.0) * star * 0.8;
          spaceAbove += vec3(0.25, 0.5, 1.0) * exp(-max(hs, 0.0) * 40.0) * 0.9; // the limb
          float swirl = fbm(vec3(dir.x / max(-hs, 0.04) * 0.5, 1.0, dir.z / max(-hs, 0.04) * 0.5));
          vec3 planet = mix(vec3(0.01, 0.03, 0.07), vec3(0.18, 0.22, 0.30), smoothstep(0.45, 0.75, swirl));
          planet += vec3(0.2, 0.42, 0.9) * exp(max(-hs, 0.0) * -25.0) * 0.5;
          vec3 sp = hs > 0.0 ? spaceAbove : planet;
          vec3 col = mix(g, hi, clamp(uAlt, 0.0, 1.0));
          col = mix(col, sp, clamp(uAlt - 1.0, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  sky.userData.noOcclude = true;
  sky.userData.stageChrome = true;
  top.add(sky);

  // the Gulf: everything beyond the beach line at z ~ -5.5
  const seaU = { uSun: { value: SUN_DIR }, uPhase: { value: 0 } };
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 60),
    new THREE.ShaderMaterial({
      uniforms: seaU,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSun; uniform float uPhase;
        varying vec3 vWorld;
        void main() {
          vec2 p = vWorld.xz;
          float a = 0.03 * sin(p.x * 2.1 + uPhase) + 0.02 * sin(p.y * 4.7 - 2.0 * uPhase + p.x * 1.3) + 0.01 * sin(p.x * 9.0 + p.y * 6.0 + 3.0 * uPhase);
          float b = 0.04 * sin(p.y * 3.3 - uPhase + p.x * 0.7) + 0.02 * sin(p.y * 11.0 + 2.0 * uPhase) + 0.01 * sin(p.x * 7.0 - p.y * 13.0 - 3.0 * uPhase);
          vec3 n = normalize(vec3(a, 1.0, b));
          vec3 V = normalize(cameraPosition - vWorld);
          vec3 R = reflect(-V, n);
          float d = max(dot(R, uSun), 0.0);
          float spec = 1.2 * pow(d, 700.0) + 0.18 * pow(d, 40.0);
          float fres = pow(1.0 - max(dot(V, n), 0.0), 4.0);
          vec3 skyRef = mix(vec3(0.42, 0.5, 0.6), vec3(0.1, 0.22, 0.46), clamp(R.y * 2.0, 0.0, 1.0));
          vec3 deep = vec3(0.02, 0.09, 0.13);
          vec3 col = mix(deep, skyRef, 0.12 + 0.75 * fres);
          // shallow water near the beach: greener, a foam line at the shore
          float shore = -5.6 + 0.25 * sin(p.x * 0.7) + 0.12 * sin(p.x * 2.3 + 1.0);
          float dz = shore - p.y;
          col = mix(vec3(0.18, 0.32, 0.30), col, smoothstep(0.0, 2.5, dz));
          col = mix(col, vec3(0.86, 0.88, 0.86), (1.0 - smoothstep(0.0, 0.12, abs(dz - 0.25 - 0.05 * sin(uPhase + p.x)))) * 0.55);
          // haze toward the horizon
          float dist = length(vWorld.xz - cameraPosition.xz);
          col = mix(col, vec3(0.44, 0.52, 0.62), smoothstep(10.0, 58.0, dist));
          col = pow(max(col, 0.0), vec3(2.2)) + vec3(1.0, 0.86, 0.66) * spec * 0.6;
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, Y0 - 0.03, -30);
  sea.userData.noOcclude = true;
  sea.userData.stageChrome = true;
  env.add(sea);

  // land: tidal sand flats with salt-crusted patches, wet sand at the beach
  const landMat = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: SUN_DIR } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 x) { vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p) { float a = 0.5; float s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.1; a *= 0.5; } return s; }
      void main() {
        vec2 p = vWorld.xz;
        float shore = -5.6 + 0.25 * sin(p.x * 0.7) + 0.12 * sin(p.x * 2.3 + 1.0);
        if (p.y < shore) discard;
        float n = fbm(p * 0.6);
        float m = fbm(p * 3.0 + 7.0);
        vec3 sand = mix(vec3(0.46, 0.40, 0.31), vec3(0.58, 0.52, 0.41), n);
        sand = mix(sand, vec3(0.66, 0.64, 0.58), smoothstep(0.62, 0.75, m) * 0.5); // salt crust
        sand = mix(sand, vec3(0.42, 0.44, 0.33), smoothstep(0.55, 0.7, fbm(p * 0.25 + 3.0)) * 0.55); // scrub
        sand = mix(vec3(0.40, 0.37, 0.30), sand, smoothstep(0.0, 1.2, p.y - shore)); // wet sand
        float dist = length(vWorld.xz - cameraPosition.xz);
        sand = mix(sand, vec3(0.44, 0.50, 0.58), smoothstep(12.0, 55.0, dist));
        gl_FragColor = vec4(pow(sand * 0.95, vec3(2.2)), 1.0);
      }`,
  });
  const land = new THREE.Mesh(new THREE.PlaneGeometry(120, 70), landMat);
  land.rotation.x = -Math.PI / 2;
  land.position.set(0, Y0 - 0.012, 29);
  land.userData.noOcclude = true;
  land.userData.stageChrome = true;
  env.add(land);

  // the concrete pad around the mount and tower (lit, takes shadows)
  const padTex = concreteMap.clone();
  padTex.wrapS = padTex.wrapT = THREE.RepeatWrapping;
  padTex.repeat.set(6, 6);
  padTex.needsUpdate = true;
  const pad = new THREE.Mesh(
    new THREE.CircleGeometry(1.9, 96),
    new THREE.MeshStandardMaterial({ color: 0x8a8781, map: padTex, metalness: 0, roughness: 0.95 }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0.1, Y0 - 0.004, -0.3);
  pad.receiveShadow = true;
  pad.userData.noOcclude = true;
  pad.userData.stageChrome = true;
  env.add(pad);
  // access road off toward the build site
  const road = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 14), new THREE.MeshStandardMaterial({ color: 0x5f5d59, metalness: 0, roughness: 0.95 }));
  road.rotation.x = -Math.PI / 2;
  road.rotation.z = -1.2;
  road.position.set(-6.4, Y0 - 0.008, 2.2);
  road.receiveShadow = true;
  road.userData.stageChrome = true;
  road.userData.noOcclude = true;
  env.add(road);

  // the build site on the horizon: high bays, tank farm, the other tower —
  // hazed toward the sky colour with distance so they sit in the air
  {
    const haze = new THREE.Color(0.44, 0.52, 0.62);
    const far = (hex, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).lerp(haze, k) });
    const bays = [];
    // [x, z, w, h, d] in world units (1 u = 40 m)
    for (const [x, z, w, h, d] of [
      [-11.5, 3.5, 1.1, 2.3, 0.9],
      [-10.0, 5.2, 0.8, 1.7, 0.7],
      [-12.8, 6.2, 1.5, 1.2, 1.0],
      [-9.0, 7.6, 0.6, 0.5, 1.6],
    ]) {
      bays.push(boxAt(w, h, d, x, Y0 + h / 2, z));
    }
    const bayMesh = new THREE.Mesh(mergeGeometries(bays.map((g) => g.toNonIndexed())), far(0x7d838a, 0.28));
    bayMesh.userData.noOcclude = true;
    env.add(bayMesh);
    const tanks = [];
    const tr = rand(17);
    for (let i = 0; i < 9; i++) {
      const tall = i % 3 === 0;
      const g = new THREE.CylinderGeometry(0.11, 0.11, tall ? 0.9 : 0.42, 20);
      const h = tall ? 0.9 : 0.42;
      g.translate(-9.4 + (i % 5) * 0.32 + tr() * 0.06, Y0 + h / 2, -3.4 + Math.floor(i / 5) * 0.34);
      tanks.push(g);
    }
    const tankMesh = new THREE.Mesh(mergeGeometries(tanks.map((g) => g.toNonIndexed())), new THREE.MeshStandardMaterial({ color: 0x7c8187, metalness: 0.45, roughness: 0.5 }));
    tankMesh.userData.noOcclude = true;
    env.add(tankMesh);
    // Pad 1, a few hundred metres up the coast: a hazed lattice silhouette
    const p1 = [];
    const c = 0.12;
    for (const [x, z] of [[-c, -c], [c, -c], [c, c], [-c, c]]) p1.push(boxAt(0.03, 3.6, 0.03, x, Y0 + 1.8, z));
    for (let k = 0; k <= 9; k++) {
      const y = Y0 + k * 0.4;
      p1.push(boxAt(0.27, 0.02, 0.02, 0, y, c), boxAt(0.27, 0.02, 0.02, 0, y, -c), boxAt(0.02, 0.02, 0.27, c, y, 0), boxAt(0.02, 0.02, 0.27, -c, y, 0));
      if (k < 9) p1.push(strut(V(-c, y, c), V(c, y + 0.4, c), 0.012), strut(V(c, y, -c), V(-c, y + 0.4, -c), 0.012));
    }
    p1.push(boxAt(0.5, 0.06, 0.08, 0.28, Y0 + 2.7, 0.18));
    const pad1 = new THREE.Mesh(mergeGeometries(p1.map((g) => g.toNonIndexed())), far(0x3c4046, 0.38));
    pad1.position.set(-5.2, 0, -5.0);
    pad1.userData.noOcclude = true;
    env.add(pad1);
  }

  // =========================================================================
  //  LAUNCH MOUNT
  // =========================================================================
  const mount = new THREE.Group();
  root.add(mount);
  {
    const legs = [];
    const legH = MOUNT_TOP - RING_T - Y0;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 6;
      const x = Math.cos(a) * 0.29;
      const z = Math.sin(a) * 0.29;
      const g = new THREE.BoxGeometry(0.07, legH, 0.07);
      g.rotateY(-a);
      g.translate(x, Y0 + legH / 2, z);
      legs.push(g);
      // footing
      const f = new THREE.BoxGeometry(0.11, 0.03, 0.11);
      f.rotateY(-a);
      f.translate(x, Y0 + 0.015, z);
      legs.push(f);
    }
    mount.add(merged(legs, concrete, { receive: true }));

    const steel = [];
    // the table ring: lathe annulus with chamfered top edge
    const ring = new THREE.LatheGeometry(
      [
        [RING_IN, MOUNT_TOP - RING_T],
        [RING_OUT + 0.04, MOUNT_TOP - RING_T],
        [RING_OUT + 0.04, MOUNT_TOP - 0.012],
        [RING_OUT + 0.028, MOUNT_TOP],
        [RING_IN + 0.006, MOUNT_TOP],
        [RING_IN, MOUNT_TOP - 0.006],
        [RING_IN, MOUNT_TOP - RING_T],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      72,
    );
    steel.push(ring);
    // girders from ring to legs, under the table
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 6;
      steel.push(
        strut(
          V(Math.cos(a) * 0.29, MOUNT_TOP - RING_T - 0.12, Math.sin(a) * 0.29),
          V(Math.cos(a) * 0.15, MOUNT_TOP - RING_T, Math.sin(a) * 0.15),
          0.022,
        ),
      );
    }
    // hold-down clamps: 20, between the outer engines, shelves reaching under
    // the skirt rim (booster sits on these, bells hang into the hole)
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU + TAU / 40;
      const g = new THREE.BoxGeometry(0.028, 0.034, 0.009);
      g.translate(RING_IN + 0.004, MOUNT_TOP + 0.017, 0);
      const shelf = new THREE.BoxGeometry(0.032, 0.008, 0.009);
      shelf.translate(RING_IN - 0.016, MOUNT_TOP - 0.004, 0);
      for (const p of [g, shelf]) {
        p.rotateY(-a);
        steel.push(p);
      }
    }
    // booster quick-disconnect hood on the tower side
    steel.push(boxAt(0.09, 0.05, 0.07, 0, MOUNT_TOP + 0.025, -0.2));
    steel.push(boxAt(0.05, 0.03, 0.05, 0, MOUNT_TOP + 0.065, -0.2));
    const mountSteel = merged(steel, mountMat, { receive: true });
    mount.add(mountSteel);

    // flame deflector plate on the ground (water-cooled steel)
    const deflector = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.016, 64), darkSteel);
    deflector.position.y = Y0 + 0.008;
    deflector.receiveShadow = true;
    mount.add(deflector);
    // propellant / water lines from the tower base into the mount
    const pipes = [];
    for (const dx of [-0.05, 0.05]) {
      const c = new THREE.CatmullRomCurve3([
        V(dx, Y0 + 0.03, -0.58),
        V(dx, Y0 + 0.03, -0.42),
        V(dx * 1.2, MOUNT_TOP - 0.14, -0.3),
        V(dx, MOUNT_TOP - 0.06, -0.23),
      ]);
      pipes.push(new THREE.TubeGeometry(c, 30, 0.011, 10));
    }
    mount.add(merged(pipes, rodMat));
  }

  // =========================================================================
  //  TOWER
  // =========================================================================
  const tower = new THREE.Group();
  tower.position.set(0, 0, T_CZ);
  root.add(tower);
  {
    const lat = [];
    const corners = [
      [-T_C, -T_C],
      [T_C, -T_C],
      [T_C, T_C],
      [-T_C, T_C],
    ];
    for (const [x, z] of corners) lat.push(boxAt(0.026, T_H, 0.026, x, Y0 + T_H / 2, z));
    const mh = T_H / T_MOD;
    for (let k = 0; k <= T_MOD; k++) {
      const y = Y0 + Math.min(k * mh, T_H - 0.01);
      for (let f = 0; f < 4; f++) {
        const [ax, az] = corners[f];
        const [bx, bz] = corners[(f + 1) % 4];
        lat.push(strut(V(ax, y, az), V(bx, y, bz), 0.016));
        // mid-height secondary girt
        if (k < T_MOD) lat.push(strut(V(ax, y + mh / 2, az), V(bx, y + mh / 2, bz), 0.009));
        if (k < T_MOD) {
          const y2 = y + mh;
          lat.push(strut(V(ax, y, az), V(bx, y + mh / 2, bz), 0.008));
          lat.push(strut(V(bx, y + mh / 2, bz), V(ax, y2, az), 0.008));
          lat.push(strut(V(bx, y, bz), V(ax, y + mh / 2, az), 0.008));
          lat.push(strut(V(ax, y + mh / 2, az), V(bx, y2, bz), 0.008));
        }
      }
    }
    // base plinth + top deck
    lat.push(boxAt(0.32, 0.05, 0.32, 0, Y0 + 0.025, 0));
    lat.push(boxAt(0.3, 0.025, 0.3, 0, Y0 + T_H + 0.012, 0));
    // crown frame + mast
    for (const [x, z] of corners) lat.push(boxAt(0.014, 0.1, 0.014, x * 0.7, Y0 + T_H + 0.075, z * 0.7));
    lat.push(boxAt(0.2, 0.012, 0.2, 0, Y0 + T_H + 0.13, 0));
    lat.push(cylAt(0.006, 0.2, 0, Y0 + T_H + 0.23, 0, 8));
    // front rails the carriage rides (pair of heavy flanges on the front face)
    for (const x of [-0.07, 0.07]) lat.push(boxAt(0.016, T_H, 0.012, x, Y0 + T_H / 2, T_HALF + 0.004));
    tower.add(merged(lat, towerMat, { receive: true }));

    // elevator/stair core inside the lattice — reads as a solid spine
    const core = [boxAt(0.07, T_H - 0.02, 0.07, -0.03, Y0 + T_H / 2, -0.03)];
    for (let k = 1; k < T_MOD; k++) core.push(boxAt(0.2, 0.008, 0.2, 0, Y0 + k * mh + 0.02, 0));
    tower.add(merged(core, towerDark));

    // sheaves at the crown for the carriage hoist ropes
    const sheaves = [];
    for (const x of [-0.07, 0.07]) {
      sheaves.push(cylAt(0.034, 0.016, x, Y0 + T_H + 0.06, T_HALF - 0.02, 24, 'x'));
    }
    tower.add(merged(sheaves, rodMat));

    // drawworks house behind the tower
    const dw = [boxAt(0.26, 0.11, 0.18, 0, Y0 + 0.055, -0.3), boxAt(0.2, 0.02, 0.14, 0, Y0 + 0.12, -0.3)];
    tower.add(merged(dw, towerDark));
    // ship/propellant lines up the front-left corner
    const lines = [];
    for (const dx of [0, 0.022]) lines.push(cylAt(0.007, 2.4, -T_C - 0.024 - dx, Y0 + 1.2, T_C - 0.02, 10));
    tower.add(merged(lines, rodMat));
  }

  // ship quick-disconnect arm: pivots on the tower's left face, swings in to
  // the ship's base (qd=1) or parks along the tower (qd=0)
  const QD_Y = MOUNT_TOP + B_H + 0.1;
  const qdPivot = new THREE.Group();
  qdPivot.position.set(-T_HALF - 0.01, QD_Y, -0.76);
  root.add(qdPivot);
  const QD_REACH = Math.hypot(T_HALF + 0.01, 0.76) - S_R - 0.012;
  const QD_IN = Math.atan2(T_HALF + 0.01, 0.76);
  {
    const q = [];
    q.push(boxAt(0.04, 0.012, QD_REACH, 0, 0.02, QD_REACH / 2));
    q.push(boxAt(0.04, 0.012, QD_REACH, 0, -0.03, QD_REACH / 2));
    for (let i = 0; i <= 8; i++) {
      const z = (i / 8) * (QD_REACH - 0.01);
      q.push(boxAt(0.035, 0.05, 0.006, 0, -0.005, z));
      if (i < 8) q.push(strut(V(0, -0.03, z), V(0, 0.02, z + QD_REACH / 8), 0.005));
    }
    q.push(boxAt(0.05, 0.05, 0.03, 0, -0.005, QD_REACH)); // umbilical plate
    q.push(cylAt(0.022, 0.08, 0, -0.005, 0, 16)); // hinge
    qdPivot.add(merged(q, towerMat));
  }

  // =========================================================================
  //  CARRIAGE + CHOPSTICKS
  // =========================================================================
  // carriage origin: x=0, y = rail-top height (carY), z = tower centre
  const carriage = new THREE.Group();
  carriage.position.set(0, CATCH_RAIL, T_CZ);
  root.add(carriage);
  const pivotLocalZ = PIVOT_Z - T_CZ; // 0.28
  {
    const c = [];
    // frame wrapping the front and sides of the tower
    c.push(boxAt(0.34, 0.03, 0.03, 0, -0.03, T_HALF + 0.03));
    c.push(boxAt(0.34, 0.03, 0.03, 0, -0.17, T_HALF + 0.03));
    for (const x of [-0.16, 0.16]) {
      c.push(boxAt(0.03, 0.17, 0.03, x, -0.1, T_HALF + 0.03));
      c.push(boxAt(0.024, 0.024, 0.15, x, -0.03, 0.06));
      c.push(boxAt(0.024, 0.024, 0.15, x, -0.17, 0.06));
      c.push(strut(V(x, -0.03, 0.0), V(x, -0.17, T_HALF + 0.02), 0.012));
    }
    // nose: box girder reaching out to the slew bearing
    c.push(boxAt(0.16, 0.05, pivotLocalZ - T_HALF, 0, -0.05, (pivotLocalZ + T_HALF) / 2 + 0.015));
    c.push(boxAt(0.12, 0.03, pivotLocalZ - T_HALF, 0, -0.16, (pivotLocalZ + T_HALF) / 2 + 0.015));
    c.push(strut(V(0, -0.075, T_HALF + 0.04), V(0, -0.15, pivotLocalZ), 0.03, 0.08));
    // slew bearing ring
    const br = new THREE.CylinderGeometry(0.075, 0.075, 0.03, 40);
    br.translate(0, -0.09, pivotLocalZ);
    c.push(br);
    const carriageMesh = merged(c, towerMat);
    carriage.add(carriageMesh);
    // rollers against the front rails
    const rollers = [];
    for (const x of [-0.07, 0.07]) for (const y of [-0.03, -0.17]) rollers.push(cylAt(0.016, 0.03, x, y, T_HALF + 0.004, 16, 'x'));
    carriage.add(merged(rollers, rodMat));
  }

  const slew = new THREE.Group();
  slew.position.set(0, 0, pivotLocalZ);
  carriage.add(slew);
  {
    const p = [];
    // slew platform with the two hinge brackets
    p.push(rboxAt(2 * HINGE_X + 0.07, 0.05, 0.09, 0, -0.12, 0, 0.01));
    p.push(rboxAt(2 * HINGE_X + 0.05, 0.03, 0.07, 0, -0.035, -0.005, 0.008));
    for (const s of [-1, 1]) {
      p.push(rboxAt(0.07, 0.16, 0.06, s * HINGE_X, -0.085, -0.03, 0.01));
      p.push(rboxAt(0.05, 0.03, 0.08, s * (HINGE_X + 0.075), -0.1, -0.03, 0.008));
    }
    p.push(cylAt(0.06, 0.04, 0, -0.1, 0, 32));
    slew.add(merged(p, towerMat));
  }

  // one chopstick: local origin at the hinge, arm along +z, rail top at y=0
  function buildArm(side) {
    const inner = -side; // +x for the left arm
    const pivot = new THREE.Group();
    pivot.position.set(side * HINGE_X, 0, 0);
    slew.add(pivot);
    const g = [];
    const TOPY = -0.04;
    const botY = (z) => -0.17 + (z / ARM_L) * 0.07;
    // top chord + bottom chord
    g.push(boxAt(0.048, 0.022, ARM_L - 0.02, 0, TOPY - 0.011, ARM_L / 2 + 0.01));
    g.push(strut(V(0, botY(0.03), 0.03), V(0, botY(ARM_L - 0.01), ARM_L - 0.01), 0.042, 0.02));
    // web: posts + diagonals on both faces
    const n = 12;
    for (const fx of [-0.019, 0.019]) {
      for (let i = 0; i <= n; i++) {
        const z = 0.03 + (i / n) * (ARM_L - 0.04);
        g.push(strut(V(fx, botY(z), z), V(fx, TOPY - 0.02, z), 0.008));
        if (i < n) {
          const z2 = 0.03 + ((i + 1) / n) * (ARM_L - 0.04);
          const up = i % 2 === 0;
          g.push(strut(V(fx, up ? botY(z) : TOPY - 0.02, z), V(fx, up ? TOPY - 0.02 : botY(z2), z2), 0.006));
        }
      }
    }
    // root: hinge knuckles + gusset; tip cap
    g.push(cylAt(0.03, 0.18, 0, -0.09, 0, 24));
    g.push(rboxAt(0.05, 0.14, 0.08, 0, -0.09, 0.05, 0.01));
    g.push(rboxAt(0.05, 0.1, 0.022, 0, -0.085, ARM_L - 0.004, 0.008));
    // shock-absorber bodies standing on the top chord
    const absorbers = [];
    for (const dz of [-0.13, -0.045, 0.045, 0.13]) {
      absorbers.push(cylAt(0.012, 0.018, inner * 0.011, TOPY + 0.009, GRIP + dz, 18));
      absorbers.push(cylAt(0.014, 0.004, inner * 0.011, TOPY + 0.002, GRIP + dz, 18));
    }
    // actuator lug on the outer face
    g.push(boxAt(0.02, 0.04, 0.04, side * 0.032, -0.09, 0.16));
    const armMesh = merged(g, armMat);
    pivot.add(armMesh);
    pivot.add(merged(absorbers, hydMat));

    // the rail: rides on the absorbers, drops SQ under load
    const rail = new THREE.Group();
    pivot.add(rail);
    const rg = [];
    const rb = new THREE.BoxGeometry(0.02, 0.012, 0.36);
    rb.translate(inner * 0.011, -0.006, GRIP);
    rg.push(rb);
    // ramps at the ends
    for (const e of [-1, 1]) {
      const r = new THREE.BoxGeometry(0.02, 0.008, 0.03);
      r.rotateX(e * 0.35);
      r.translate(inner * 0.011, -0.009, GRIP + e * 0.19);
      rg.push(r);
    }
    rail.add(merged(rg, railMat));
    const rods = [];
    for (const dz of [-0.13, -0.045, 0.045, 0.13]) rods.push(cylAt(0.006, 0.03, inner * 0.011, -0.027, GRIP + dz, 14));
    rail.add(merged(rods, rodMat, { cast: false }));

    // swing actuator: body on the slew platform, rod to the arm lug
    const act = new THREE.Group();
    slew.add(act);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.11, 16).translate(0, 0.055, 0), hydMat);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 12).translate(0, 0.5, 0), rodMat);
    body.castShadow = rod.castShadow = true;
    act.add(body, rod);
    return { pivot, rail, act, body, rod, side, armMesh };
  }
  const arms = [buildArm(-1), buildArm(1)];

  const ACT_ANCHOR = (side) => V(side * (HINGE_X + 0.1), -0.1, -0.03);
  const ACT_LUG = (side) => V(side * 0.042, -0.09, 0.16);

  // hoist ropes from the carriage to the crown sheaves
  const ropes = [];
  for (const x of [-0.07, 0.07]) {
    for (const dz of [-0.008, 0.008]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 1, 6).translate(0, 0.5, 0), cableMat);
      r.position.set(x + dz, 0, T_CZ + T_HALF + 0.012);
      root.add(r);
      ropes.push(r);
    }
  }

  // =========================================================================
  //  SUPER HEAVY
  // =========================================================================
  const bRoot = new THREE.Group(); // at the base centre
  root.add(bRoot);
  const bTilt = new THREE.Group();
  bTilt.position.y = 0.7;
  bRoot.add(bTilt);
  const booster = new THREE.Group();
  booster.position.y = -0.7;
  bTilt.add(booster);
  const aft = new THREE.Group(); // skirt liner, heat shield, 33 engines
  booster.add(aft);
  {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(B_R, B_R, B_BODY, 96, 1, true), boosterSkin);
    body.position.y = B_BODY / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    booster.add(body);
    const skirtIn = new THREE.Mesh(new THREE.CylinderGeometry(B_R - 0.001, B_R - 0.001, SHIELD_Y + 0.004, 64, 1, true), liner);
    skirtIn.position.y = (SHIELD_Y + 0.004) / 2;
    aft.add(skirtIn);
    const vt = ventMat.map;
    vt.wrapS = THREE.RepeatWrapping;
    const hsr = new THREE.Mesh(new THREE.CylinderGeometry(B_R, B_R, B_H - B_BODY, 96, 1, true), ventMat);
    hsr.position.y = B_BODY + (B_H - B_BODY) / 2;
    booster.add(hsr);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(B_R, 64), darkSteel);
    cap.rotation.x = -Math.PI / 2;
    cap.position.y = B_H - 0.004;
    booster.add(cap);

    const det = [];
    // raceway down the +z side, aft skirt stiffener, header-tank band
    det.push(boxAt(0.016, 1.45, 0.01, 0, 0.22 + 0.725, B_R + 0.004));
    det.push(new THREE.TorusGeometry(B_R + 0.001, 0.0035, 8, 96).rotateX(Math.PI / 2).translate(0, 0.07, 0));
    det.push(new THREE.TorusGeometry(B_R + 0.001, 0.003, 8, 96).rotateX(Math.PI / 2).translate(0, B_BODY - 0.004, 0));
    // booster QD plate near the base on the tower side
    det.push(boxAt(0.05, 0.04, 0.008, 0, 0.12, -B_R - 0.003));
    // catch pins: stubs at +-x, just below the grid fins
    for (const s of [-1, 1]) {
      det.push(cylAt(PIN_R, PIN_OUT, s * (B_R + PIN_OUT / 2 - 0.006), PIN_Y + PIN_R, 0, 20, 'x'));
      det.push(boxAt(0.012, 0.04, 0.05, s * (B_R + 0.004), PIN_Y + PIN_R + 0.004, 0)); // doubler
    }
    // grid-fin actuator housings
    const finAngles = [-0.56, 0.56, Math.PI - 0.56, Math.PI + 0.56];
    for (const a of finAngles) {
      const h = new THREE.BoxGeometry(0.018, 0.06, 0.05);
      h.translate(B_R + 0.007, FIN_Y, 0);
      h.rotateY(-a);
      det.push(h);
    }
    const detail = merged(det, finMat);
    booster.add(detail);

    // grid fins (4): waffle lattice in the horizontal plane, 45-degree cells
    const FR = 0.12;
    const FW = 0.15;
    const FD = 0.03;
    const finGeo = (() => {
      const g = [];
      const bar = 0.006;
      g.push(boxAt(FR, FD, bar, FR / 2, 0, -FW / 2));
      g.push(boxAt(FR, FD, bar, FR / 2, 0, FW / 2));
      g.push(boxAt(bar, FD, FW, FR, 0, 0));
      g.push(boxAt(bar * 1.6, FD, FW, 0.004, 0, 0));
      // diagonal plates clipped to the rectangle [0,FR] x [-FW/2, FW/2]
      const step = 0.017;
      for (const sgn of [1, -1]) {
        for (let c = -FW; c < FR + FW; c += step) {
          // line: z = sgn * (x - c)
          const pts = [];
          const add = (x, z) => {
            if (x >= -1e-6 && x <= FR + 1e-6 && z >= -FW / 2 - 1e-6 && z <= FW / 2 + 1e-6) pts.push([x, z]);
          };
          add(0, sgn * (0 - c));
          add(FR, sgn * (FR - c));
          add(c + sgn * (-FW / 2), -FW / 2);
          add(c + sgn * (FW / 2), FW / 2);
          if (pts.length < 2) continue;
          pts.sort((p, q) => p[0] - q[0]);
          const [a, b] = [pts[0], pts[pts.length - 1]];
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (len < 0.01) continue;
          const pg = new THREE.BoxGeometry(len, FD * 0.92, 0.0018);
          pg.rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0]));
          pg.translate((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
          g.push(pg);
        }
      }
      return mergeGeometries(g.map((x) => x.toNonIndexed()));
    })();
    booster.userData.fins = finAngles.map((a) => {
      const holder = new THREE.Group();
      holder.rotation.y = -a;
      holder.position.y = FIN_Y;
      booster.add(holder);
      const hinge = new THREE.Group();
      hinge.position.x = B_R + 0.012;
      holder.add(hinge);
      const fin = new THREE.Mesh(finGeo, finMat);
      fin.castShadow = true;
      hinge.add(fin);
      return hinge;
    });

    // aft heat shield with a real hole for every bell
    const shape = new THREE.Shape();
    shape.absarc(0, 0, B_R - 0.0015, 0, TAU, false);
    for (const ring of Object.values(RINGS)) {
      for (let i = 0; i < ring.n; i++) {
        const a = (i / ring.n) * TAU + ring.phase;
        const h = new THREE.Path();
        h.absarc(Math.cos(a) * ring.r, Math.sin(a) * ring.r, ring.rb * 0.5, 0, TAU, true);
        shape.holes.push(h);
      }
    }
    const shield = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false, curveSegments: 20 }), shieldMat);
    shield.rotation.x = Math.PI / 2;
    shield.position.y = SHIELD_Y + 0.004;
    aft.add(shield);
  }

  // engines ------------------------------------------------------------------
  const bellProfile = (() => {
    const pts = [];
    const N = 18;
    for (let i = 0; i <= N; i++) {
      const t = i / N; // 0 exit .. 1 throat end
      const r = 0.42 + 0.58 * (1 - Math.pow(t, 0.55));
      pts.push(new THREE.Vector2(r, -1 + t));
    }
    return pts;
  })();
  const bellGeo = new THREE.LatheGeometry(bellProfile, 28);
  const lipGeo = new THREE.TorusGeometry(1, 0.035, 6, 28).rotateX(Math.PI / 2).translate(0, -1, 0);
  const plumeGeo = new THREE.CylinderGeometry(0.92, 2.0, 1, 24, 1, true).translate(0, -0.5, 0);
  const coreGeo = new THREE.CylinderGeometry(0.62, 0.18, 1, 16, 1, true).translate(0, -0.5, 0);
  const throatGeo = new THREE.CircleGeometry(0.5, 20).rotateX(Math.PI / 2);

  const mkAdd = (tex) =>
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
  const outerTex = plumeTex([
    [0, 'rgba(160,70,30,0)'],
    [0.35, 'rgba(220,110,50,0.25)'],
    [0.7, 'rgba(255,160,80,0.6)'],
    [0.92, 'rgba(255,205,150,0.9)'],
    [1, 'rgba(255,225,190,1)'],
  ]);
  const coreTex = plumeTex([
    [0, 'rgba(180,120,255,0)'],
    [0.5, 'rgba(210,170,255,0.4)'],
    [1, 'rgba(255,236,250,1)'],
  ]);
  const ringMats = {};
  for (const k of Object.keys(RINGS)) {
    ringMats[k] = {
      plume: mkAdd(outerTex),
      core: mkAdd(coreTex),
      throat: new THREE.MeshBasicMaterial({ color: 0xffb070, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
    };
  }

  const engines = { out: [], mid: [], ctr: [] };
  for (const [k, ring] of Object.entries(RINGS)) {
    for (let i = 0; i < ring.n; i++) {
      const a = (i / ring.n) * TAU + ring.phase;
      const g = new THREE.Group(); // gimbal pivot at the shield
      g.position.set(Math.cos(a) * ring.r, SHIELD_Y + 0.004, Math.sin(a) * ring.r);
      g.userData.gimbal = k;
      aft.add(g);
      const bell = new THREE.Mesh(bellGeo, bellMat);
      bell.scale.set(ring.rb, ring.h, ring.rb);
      bell.castShadow = true;
      const inner = new THREE.Mesh(bellGeo, bellIn);
      inner.scale.set(ring.rb * 0.985, ring.h, ring.rb * 0.985);
      const lip = new THREE.Mesh(lipGeo, bellMat);
      lip.scale.set(ring.rb, ring.h, ring.rb);
      const throat = new THREE.Mesh(throatGeo, ringMats[k].throat);
      throat.scale.setScalar(ring.rb);
      throat.position.y = -ring.h * 0.15;
      const plume = new THREE.Mesh(plumeGeo, ringMats[k].plume);
      plume.position.y = -ring.h;
      const core = new THREE.Mesh(coreGeo, ringMats[k].core);
      core.position.y = -ring.h;
      for (const m of [plume, core, throat]) {
        m.userData.noOcclude = true;
        m.userData.fx = true;
        m.castShadow = false;
      }
      g.add(bell, inner, lip, throat, plume, core);
      engines[k].push({ g, plume, core, rb: ring.rb });
    }
  }

  // =========================================================================
  //  STARSHIP — shipRoot sits at the centre of mass so the belly-flop and the
  //  flip rotate about the right point; `ship` is base-origin like the booster
  // =========================================================================
  const shipRoot = new THREE.Group();
  top.add(shipRoot);
  const shipTilt = new THREE.Group();
  shipRoot.add(shipTilt);
  const ship = new THREE.Group();
  ship.position.y = -SHIP_COM;
  shipTilt.add(ship);
  const shipFlaps = { fwd: [], aft: [] };
  const shipEngines = [];
  const shipMats = { plume: mkAdd(outerTex), core: mkAdd(coreTex), throat: new THREE.MeshBasicMaterial({ color: 0xffb070, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }) };
  let plasmaU;
  {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(S_R, S_R, S_BARREL, 96, 1, true), shipSkin);
    barrel.position.y = S_BARREL / 2;
    barrel.castShadow = true;
    ship.add(barrel);
    const noseProfile = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      noseProfile.push(new THREE.Vector2(Math.max(0.0005, S_R * Math.pow(1 - t * t, 0.62)), S_BARREL + t * (S_H - S_BARREL)));
    }
    const nose = new THREE.Mesh(new THREE.LatheGeometry(noseProfile, 96), shipSkin);
    nose.castShadow = true;
    ship.add(nose);

    // heat-shield tiles over the +z half (the belly), barrel + nose
    const tt = tileMat.map;
    tt.repeat.set(2.2, 4.6);
    const tilesBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(S_R * 1.004, S_R * 1.004, S_BARREL - 0.03, 64, 1, true, -Math.PI / 2, Math.PI),
      tileMat,
    );
    tilesBarrel.position.y = 0.03 + (S_BARREL - 0.03) / 2;
    ship.add(tilesBarrel);
    const tileNose = new THREE.Mesh(
      new THREE.LatheGeometry(
        noseProfile.slice(0, 21).map((p) => new THREE.Vector2(p.x * 1.004 + 0.0003, p.y)),
        48,
        -Math.PI / 2,
        Math.PI,
      ),
      tileMat,
    );
    ship.add(tileNose);

    // aft end: skirt liner, a shield with holes, 3 vacuum + 3 sea-level Raptors
    const SH_Y = 0.07;
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(S_R - 0.001, S_R - 0.001, SH_Y + 0.004, 64, 1, true), liner);
    skirt.position.y = (SH_Y + 0.004) / 2;
    ship.add(skirt);
    const SHIP_RINGS = [
      { k: 'vac', n: 3, r: 0.07, rb: 0.03, h: SH_Y, phase: Math.PI / 2 },
      { k: 'sl', n: 3, r: 0.027, rb: 0.016, h: 0.048, phase: Math.PI / 2 + Math.PI / 3 },
    ];
    const shape = new THREE.Shape();
    shape.absarc(0, 0, S_R - 0.0015, 0, TAU, false);
    for (const ring of SHIP_RINGS) {
      for (let i = 0; i < ring.n; i++) {
        const a = (i / ring.n) * TAU + ring.phase;
        const h = new THREE.Path();
        h.absarc(Math.cos(a) * ring.r, Math.sin(a) * ring.r, ring.rb * 0.5, 0, TAU, true);
        shape.holes.push(h);
      }
    }
    const shShield = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false, curveSegments: 20 }), shieldMat);
    shShield.rotation.x = Math.PI / 2;
    shShield.position.y = SH_Y + 0.004;
    ship.add(shShield);
    for (const ring of SHIP_RINGS) {
      for (let i = 0; i < ring.n; i++) {
        const a = (i / ring.n) * TAU + ring.phase;
        const g = new THREE.Group();
        g.position.set(Math.cos(a) * ring.r, SH_Y + 0.004, Math.sin(a) * ring.r);
        ship.add(g);
        const bell = new THREE.Mesh(bellGeo, bellMat);
        bell.scale.set(ring.rb, ring.h, ring.rb);
        const inner = new THREE.Mesh(bellGeo, bellIn);
        inner.scale.set(ring.rb * 0.985, ring.h, ring.rb * 0.985);
        const lip = new THREE.Mesh(lipGeo, bellMat);
        lip.scale.set(ring.rb, ring.h, ring.rb);
        g.add(bell, inner, lip);
        if (ring.k === 'sl') {
          const throat = new THREE.Mesh(throatGeo, shipMats.throat);
          throat.scale.setScalar(ring.rb);
          throat.position.y = -ring.h * 0.15;
          const plume = new THREE.Mesh(plumeGeo, shipMats.plume);
          plume.position.y = -ring.h;
          const core = new THREE.Mesh(coreGeo, shipMats.core);
          core.position.y = -ring.h;
          for (const m of [plume, core, throat]) {
            m.userData.noOcclude = true;
            m.castShadow = false;
          }
          g.add(throat, plume, core);
          shipEngines.push({ g, plume, core, rb: ring.rb });
        }
      }
    }

    // flaps on the tile/steel boundary at +-x, hinged along the body so they
    // swing back toward the leeward (steel) side. Lift/catch pins sit just
    // under the forward flaps.
    const flapGeo = (pts, depth, s) => {
      const sh = new THREE.Shape();
      pts.forEach(([u, v], i) => (i ? sh.lineTo(u, v) : sh.moveTo(u, v)));
      sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1 });
      g.translate(0, 0, -depth / 2);
      if (s < 0) g.rotateY(Math.PI);
      return g;
    };
    const pins = [];
    for (const s of [-1, 1]) {
      const aftPivot = new THREE.Group();
      aftPivot.position.set(s * (S_R - 0.004), 0, 0);
      ship.add(aftPivot);
      const aft = new THREE.Mesh(
        flapGeo([[0, 0.03], [0.075, 0.05], [0.078, 0.26], [0, 0.32]], 0.01, s),
        tileMat,
      );
      aft.castShadow = true;
      aftPivot.add(aft);
      aftPivot.userData.side = s;
      shipFlaps.aft.push(aftPivot);
      const fwdPivot = new THREE.Group();
      fwdPivot.position.set(s * 0.104, 0, 0);
      ship.add(fwdPivot);
      const fwd = new THREE.Mesh(
        flapGeo([[0, 0.99], [0.05, 1.01], [0.034, 1.14], [-0.026, 1.17]], 0.008, s),
        tileMat,
      );
      fwd.castShadow = true;
      fwdPivot.add(fwd);
      fwdPivot.userData.side = s;
      shipFlaps.fwd.push(fwdPivot);
      pins.push(cylAt(PIN_R, PIN_OUT, s * (S_R + PIN_OUT / 2 - 0.006), SHIP_PIN_Y + PIN_R, 0, 18, 'x'));
      pins.push(boxAt(0.012, 0.04, 0.05, s * (S_R + 0.004), SHIP_PIN_Y + PIN_R + 0.004, 0));
    }
    ship.add(merged(pins, finMat));

    // plasma sheath: brightest on the belly (+z, facing the flow), wrapping
    // the edges, plus a wake streaming off the leeward side
    plasmaU = { uI: { value: 0 }, uT: { value: 0 } };
    const plasmaMat = new THREE.ShaderMaterial({
      uniforms: plasmaU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vObjN; varying vec3 vV; varying vec3 vP;
        void main() {
          vObjN = normal; vP = position;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uI; uniform float uT;
        varying vec3 vN; varying vec3 vObjN; varying vec3 vV; varying vec3 vP;
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
        void main() {
          float wind = smoothstep(-0.35, 0.95, vObjN.z);
          float nv = abs(dot(normalize(vN), normalize(vV)));
          float fres = pow(1.0 - nv, 2.6);
          float flick = 0.75 + 0.25 * noise(vP * 9.0 + vec3(0.0, uT * 6.0, uT * 3.0));
          vec3 col = mix(vec3(0.95, 0.35, 0.75), vec3(1.0, 0.62, 0.32), wind);
          // soft volume: brightest face-on, fading to nothing at the silhouette
          float k = uI * (0.32 * wind * pow(nv, 1.3) + 0.07 * pow(nv, 2.0) + 0.06 * wind * fres * nv) * flick;
          gl_FragColor = vec4(col * k, 1.0);
        }`,
    });
    const sheath = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), plasmaMat);
    sheath.scale.set(S_R * 1.75, S_H * 0.6, S_R * 1.75);
    sheath.position.set(0, S_H * 0.5, S_R * 0.25);
    sheath.userData.noOcclude = true;
    sheath.userData.fx = 'plasma';
    ship.add(sheath);
    const wakeTex = plumeTex([
      [0, 'rgba(120,40,120,0)'],
      [0.5, 'rgba(200,110,150,0.18)'],
      [1, 'rgba(255,180,150,0.6)'],
    ]);
    const wakeMat = mkAdd(wakeTex);
    const wake = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 2.4, 1, 32, 1, true).translate(0, -0.5, 0), wakeMat);
    wake.scale.set(S_R * 1.5, 1.9, S_R * 1.0);
    wake.rotation.x = Math.PI / 2; // local -y -> -z: trails off the leeward side
    wake.position.set(0, S_H * 0.5, -S_R * 0.4);
    wake.userData.noOcclude = true;
    ship.add(wake);
    ship.userData.plasma = { sheath, wake, wakeMat };
  }

  // =========================================================================
  //  TRANSPORTER (self-propelled platform + ship stand)
  // =========================================================================
  const transporter = new THREE.Group();
  root.add(transporter);
  {
    const t = [];
    t.push(boxAt(0.3, 0.018, 0.26, 0, Y0 + TR_DECK - 0.009, 0));
    for (const x of [-0.11, -0.04, 0.04, 0.11]) for (const z of [-0.1, 0.1]) t.push(cylAt(0.012, 0.03, x, Y0 + 0.012, z, 14, 'z'));
    // stand: ring + 4 legs
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + TAU / 8;
      t.push(boxAt(0.018, TR_STAND, 0.018, Math.cos(a) * 0.09, Y0 + TR_DECK + TR_STAND / 2, Math.sin(a) * 0.09));
    }
    t.push(new THREE.TorusGeometry(0.1, 0.008, 8, 48).rotateX(Math.PI / 2).translate(0, SHIP_ON_TR - 0.006, 0));
    transporter.add(merged(t, hydMat));
  }

  // =========================================================================
  //  TILE CLOSE-UP (its own set): a patch of the belly, enlarged, glowing at
  //  re-entry heat, with one tile lifted out to show hot face vs cool back
  // =========================================================================
  const tiles = new THREE.Group();
  tiles.position.set(0, 2.2, 0);
  tiles.rotation.set(-0.42, 0.42, 0, 'YXZ');
  top.add(tiles);
  const heatMats = [];
  let liftTile;
  const TILE_R = 0.09;
  const SLOT = { x: 0, y: 0 };
  {
    const plateMat = materials.brushedSteel(0x55595f);
    plateMat.roughness = 1.0; // in the tiles' shadow: no softbox glare in the empty slot
    const plate = new THREE.Mesh(new RoundedBoxGeometry(1.74, 1.08, 0.05, 3, 0.02), plateMat);
    plate.position.z = -0.048;
    plate.castShadow = true;
    tiles.add(plate);

    const hexGeo = new THREE.CylinderGeometry(TILE_R * 0.95, TILE_R * 0.95, 0.045, 6, 1);
    hexGeo.rotateX(Math.PI / 2); // cap faces +z (the flow); points at +-y
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x15161a, metalness: 0, roughness: 0.85 });
    const hotMat = new THREE.MeshStandardMaterial({ color: 0x141416, emissive: 0xc8400e, emissiveIntensity: 0, metalness: 0, roughness: 0.8 });
    const backMat = new THREE.MeshStandardMaterial({ color: 0xbdb8ad, metalness: 0, roughness: 0.95 });
    // mottled glow: each face hottest in the middle, uneven like real ceramic
    {
      const mc = document.createElement('canvas');
      mc.width = mc.height = 128;
      const mx = mc.getContext('2d');
      const rg = mx.createRadialGradient(64, 64, 4, 64, 64, 64);
      rg.addColorStop(0, '#ffffff');
      rg.addColorStop(0.7, '#b8b8b8');
      rg.addColorStop(1, '#5a5a5a');
      mx.fillStyle = rg;
      mx.fillRect(0, 0, 128, 128);
      const mr = rand(41);
      for (let i = 0; i < 260; i++) {
        const v = Math.floor(mr() * 90);
        mx.fillStyle = `rgba(${v},${v},${v},0.25)`;
        mx.beginPath();
        mx.arc(mr() * 128, mr() * 128, 2 + mr() * 9, 0, TAU);
        mx.fill();
      }
      hotMat.emissiveMap = new THREE.CanvasTexture(mc);
    }
    heatMats.push(hotMat);
    const dx = Math.sqrt(3) * TILE_R;
    const dy = 1.5 * TILE_R;
    const slots = [];
    for (let row = -3; row <= 3; row++) {
      for (let col = -5; col <= 4; col++) {
        const x = col * dx + (row & 1 ? dx / 2 : 0) + dx / 4;
        const y = row * dy;
        if (Math.abs(x) > 0.82 || Math.abs(y) > 0.5) continue;
        slots.push([x, y]);
      }
    }
    // the lifted tile comes out of the slot nearest centre-right
    let best = 0;
    slots.forEach(([x, y], i) => {
      const d = Math.hypot(x - 0.2, y - 0.05);
      if (d < Math.hypot(slots[best][0] - 0.2, slots[best][1] - 0.05)) best = i;
    });
    [SLOT.x, SLOT.y] = slots[best];
    const kept = slots.filter((_, i) => i !== best);
    const inst = new THREE.InstancedMesh(hexGeo, [sideMat, hotMat, backMat], kept.length);
    const m4 = new THREE.Matrix4();
    kept.forEach(([x, y], i) => {
      m4.makeTranslation(x, y, 0.0225);
      inst.setMatrixAt(i, m4);
    });
    inst.castShadow = true;
    tiles.add(inst);
    // studs in the empty slot: tiles clip onto pins welded to the steel
    const studs = [];
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + Math.PI / 2;
      studs.push(cylAt(0.008, 0.026, SLOT.x + Math.cos(a) * 0.035, SLOT.y + Math.sin(a) * 0.035, 0.013, 12, 'z'));
    }
    tiles.add(merged(studs, rodMat));
    // the lifted tile: emissive gradient up its side, hot face, pale back
    const gc = document.createElement('canvas');
    gc.width = 4;
    gc.height = 128;
    const gx = gc.getContext('2d');
    const gr = gx.createLinearGradient(0, 0, 0, 128); // canvas top = v 1 = hot face
    gr.addColorStop(0, '#ffd0a0');
    gr.addColorStop(0.18, '#ff7a28');
    gr.addColorStop(0.45, '#5a1a06');
    gr.addColorStop(0.7, '#000000');
    gr.addColorStop(1, '#000000');
    gx.fillStyle = gr;
    gx.fillRect(0, 0, 4, 128);
    const gTex = new THREE.CanvasTexture(gc);
    gTex.colorSpace = THREE.SRGBColorSpace;
    const liftSide = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, emissive: 0xffffff, emissiveMap: gTex, emissiveIntensity: 0, roughness: 0.85 });
    const liftHot = hotMat.clone();
    heatMats.push(liftSide, liftHot);
    const bigGeo = new THREE.CylinderGeometry(TILE_R * 0.95, TILE_R * 0.95, 0.09, 6, 1);
    bigGeo.rotateX(Math.PI / 2);
    liftTile = new THREE.Mesh(bigGeo, [liftSide, liftHot, backMat]);
    liftTile.castShadow = true;
    tiles.add(liftTile);
    // shimmer of hot gas over the face
    const sheen = new THREE.Mesh(new THREE.PlaneGeometry(1.74, 1.08), mkAdd(plumeTex([[0, 'rgba(255,120,60,0.15)'], [1, 'rgba(255,170,110,0.5)']])));
    sheen.position.z = 0.06;
    sheen.userData.noOcclude = true;
    tiles.userData.sheen = sheen;
    tiles.add(sheen);
  }

  // =========================================================================
  //  THE BOOSTER'S LOSS: over the Gulf, just above the water
  // =========================================================================
  const BOOM = { x: 2.6, y: Y0 + 0.5, z: -7.2 };
  const boomG = new THREE.Group();
  boomG.position.set(BOOM.x, BOOM.y, BOOM.z);
  root.add(boomG);
  const puffMat = (hex) =>
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(hex) }, uOpacity: { value: 0 } },
      vertexShader: PUFF_VS,
      fragmentShader: PUFF_FS,
      transparent: true,
      depthWrite: false,
    });
  const fire = [];
  const smoke = [];
  const debris = [];
  let flash;
  {
    const r = rand(9);
    const geo = new THREE.SphereGeometry(1, 24, 16);
    flash = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffa860, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    flash.userData.noOcclude = true;
    boomG.add(flash);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(geo, puffMat(i % 3 === 0 ? 0xffe0a0 : i % 3 === 1 ? 0xffa040 : 0xff6a20));
      m.material.blending = THREE.AdditiveBlending;
      m.userData = { noOcclude: true, d: new THREE.Vector3(r() - 0.5, r() * 0.8 - 0.1, r() - 0.5).normalize(), k: 0.6 + r() * 0.5 };
      boomG.add(m);
      fire.push(m);
    }
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(geo, puffMat(i < 6 ? 0x8a8680 : 0x55514c)); // first six: lighter steam-and-smoke low on the water
      m.userData = { noOcclude: true, d: new THREE.Vector3(r() - 0.5, r() * 0.6 + 0.2, r() - 0.5).normalize(), k: 0.6 + r() * 0.6 };
      boomG.add(m);
      smoke.push(m);
    }
    const dg = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(dg, darkSteel);
      const s = 0.01 + r() * 0.03;
      m.scale.set(s, s * (0.5 + r()), s * (0.3 + r()));
      m.userData = { v: new THREE.Vector3((r() - 0.5) * 2.2, 0.6 + r() * 1.6, (r() - 0.5) * 2.2), w: new THREE.Vector3(r() * 9, r() * 9, r() * 9), noOcclude: true };
      boomG.add(m);
      debris.push(m);
    }
  }

  // boil-off venting from the caught ship (the hook's idle motion)
  const vents = [];
  {
    const geo = new THREE.SphereGeometry(1, 20, 14);
    [[0.06, 0.25, -0.09], [-0.07, 0.62, -0.08], [0.0, 1.05, -0.07]].forEach(([x, y, z], i) => {
      const m = new THREE.Mesh(geo, puffMat(0xf1f4f7));
      m.userData = { noOcclude: true, base: new THREE.Vector3(x, y, z), ph: i / 3 };
      ship.add(m);
      vents.push(m);
    });
  }

  // =========================================================================
  //  LABELS
  // =========================================================================
  const anchor = (parent, x, y, z) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  labels.add('hook', ship, 'Starship · no landing legs', [S_R * 0.75, 0.55, S_R * 0.7], 10, 70);
  labels.add('hook', arms[1].pivot, 'Chopstick arms', [0, -0.04, ARM_L * 0.85], 25, 56);
  labels.add('hook', tower, 'Pad 2 tower', [T_C, 3.2, T_C], 20, 60);
  labels.add('hook', anchor(env, -1.2, Y0, -11), 'The Gulf', [0, 0, 0], 60, 50);

  labels.add('machines', ship, 'Starship · goes to orbit', [S_R * 0.75, 0.7, S_R * 0.7], 10, 70);
  labels.add('machines', booster, 'Super Heavy · lifts it off the ground', [B_R * 0.75, 0.9, B_R * 0.7], 5, 70);

  // anchored to the catch point, not the booster: the booster starts far
  // above the frame, and a pill riding it gets clamped while it is off-screen
  labels.add('easy', slew, 'Booster catch point', [B_R + 0.02, 0.02, GRIP + 0.02], 15, 64);
  labels.add('easy', arms[1].pivot, 'Chopstick arms', [0, -0.04, ARM_L * 0.85], -20, 56);

  labels.add('plasma', ship, 'Plasma', [0, S_H * 0.5, S_R * 1.85], -30, 70);
  labels.add('plasma', ship, 'Tiles face the flow', [S_R * 0.6, S_H * 0.8, S_R * 0.8], 40, 70);

  labels.add('tiles', anchor(tiles, SLOT.x - 3 * TILE_R, SLOT.y + 1.5 * TILE_R, 0.058), 'Hex tile · silica ceramic', [0, 0, 0], 70, 60);
  labels.add('tiles', liftTile, 'Hot face', [0, 0, 0.046], 40, 60);
  labels.add('tiles', liftTile, 'Cool back', [0, -0.04, -0.046], -40, 60);
  labels.add('tiles', anchor(tiles, SLOT.x, SLOT.y - 0.03, 0.0), 'Steel skin', [0, 0, 0], -70, 50);

  labels.add('flaps', shipFlaps.fwd[1], 'Forward flaps', [0.03, 1.08, 0], 30, 60);
  labels.add('flaps', shipFlaps.aft[1], 'Aft flaps', [0.05, 0.16, 0], -30, 60);

  labels.add('catch', shipEngines[0].g, '3 engines relit', [0, -0.05, 0], -30, 70);
  labels.add('catch', ship, 'Catch pins', [S_R + 0.05, SHIP_PIN_Y + PIN_R * 2, 0], 40, 60);
  labels.add('catch', arms[1].pivot, 'Chopstick arms', [0, -0.04, ARM_L * 0.85], 20, 56);

  labels.add('twist', booster, 'Super Heavy · low on fuel', [B_R * 0.8, 1.2, B_R * 0.6], 20, 60);

  // =========================================================================
  //  POSE
  // =========================================================================
  const DEFAULTS = {
    bMode: 1, // 0 hidden · 1 free (bx,by,bz,tilt) · 2 hanging from the arms
    bx: 0,
    by: MOUNT_TOP,
    bz: 0,
    tiltX: 0,
    tiltZ: 0,
    sMode: 1, // 0 hidden · 1 stacked · 2 carried by the arms · 3 on the stand · 4 free
    sx: 0,
    sy: 3,
    sz: 0,
    sRot: 0,
    sYaw: 0,
    stackGap: 0,
    carY: CATCH_RAIL,
    slew: 0,
    open: 1,
    squeeze: 0,
    qd: 1,
    lOut: 0,
    lMid: 0,
    lCtr: 0,
    plumeLen: 1,
    gx: 0,
    gz: 0,
    fin: 0,
    flow: 0,
    tp: 1, // transporter: 0 at the stand .. 1 parked far away
    set: 0, // 0 the pad · 1 the sky (ship alone) · 2 the tile close-up
    alt: 0, // sky: 0 ground · 1 ~20 km · 2 ~70 km
    shipLit: 0,
    sgx: 0,
    flapF: 0,
    flapA: 0,
    flapRoll: 0,
    plasma: 0,
    heat: 0,
    tileLift: 0,
    boom: -1,
    vent: 0,
  };
  const state = { ...DEFAULTS };
  const _a = new THREE.Vector3();
  const _l = new THREE.Vector3();
  const _d = new THREE.Vector3();

  function apply() {
    const P = state;
    const onPad = P.set === 0;
    root.visible = onPad;
    env.visible = onPad;
    setNoOcclude(root, !onPad);
    tiles.visible = P.set === 2;
    setNoOcclude(tiles, P.set !== 2);
    skyU.uAlt.value = P.alt;
    seaU.uPhase.value = P.flow * TAU;

    // carriage, slew, arms
    carriage.position.y = P.carY;
    slew.rotation.y = P.slew;
    for (const arm of arms) {
      const ang = arm.side * OPEN_ANG * P.open;
      arm.pivot.rotation.y = ang;
      arm.rail.position.y = -SQ * P.squeeze;
      _a.copy(ACT_ANCHOR(arm.side));
      const lug = ACT_LUG(arm.side);
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      _l.set(arm.side * HINGE_X + lug.x * c + lug.z * s, lug.y, -lug.x * s + lug.z * c);
      _d.subVectors(_l, _a);
      const dist = _d.length();
      arm.act.position.copy(_a);
      arm.act.quaternion.setFromUnitVectors(UP, _d.normalize());
      arm.rod.position.y = 0.1;
      arm.rod.scale.y = Math.max(0.01, dist - 0.1);
    }
    for (const r of ropes) {
      r.position.y = P.carY + 0.005;
      r.scale.y = Math.max(0.01, Y0 + T_H + 0.06 - P.carY - 0.005);
    }
    qdPivot.rotation.y = -Math.PI + (QD_IN + Math.PI) * smooth(P.qd);

    // booster
    const bShow = P.bMode !== 0;
    bRoot.visible = bShow;
    setNoOcclude(bRoot, !bShow || !onPad);
    if (P.bMode === 2) {
      bRoot.position.set(0, P.carY - SQ * P.squeeze - PIN_Y, 0);
      bTilt.rotation.set(0, 0, 0);
    } else {
      bRoot.position.set(P.bx, P.by, P.bz);
      bTilt.rotation.set(P.tiltX, 0, P.tiltZ);
    }
    for (const f of booster.userData.fins) f.rotation.x = P.fin;

    // booster engines
    const fl = (k) => 1 + 0.06 * Math.sin(P.flow * TAU * 7 + k);
    const lit = { out: P.lOut, mid: P.lMid, ctr: P.lCtr };
    for (const [k, list] of Object.entries(engines)) {
      const L = clamp01(lit[k]);
      const mats = ringMats[k];
      const f = fl(k === 'out' ? 0 : k === 'mid' ? 2 : 4);
      mats.plume.opacity = L * 0.5 * f;
      mats.core.opacity = L * 0.62 * f;
      mats.throat.opacity = L * 0.9;
      const len = (0.62 + 0.06 * Math.sin(P.flow * TAU * 5 + list.length)) * P.plumeLen;
      for (const e of list) {
        e.plume.visible = e.core.visible = L > 0.01;
        e.plume.scale.set(e.rb * (0.85 + 0.15 * L), len * (0.4 + 0.6 * L), e.rb * (0.85 + 0.15 * L));
        e.core.scale.set(e.rb, len * 0.42 * (0.4 + 0.6 * L), e.rb);
        if (k !== 'out') e.g.rotation.set(P.gx, 0, P.gz);
      }
    }

    // ship
    const sShow = P.sMode !== 0;
    shipRoot.visible = sShow;
    setNoOcclude(shipRoot, !sShow);
    if (P.sMode === 4) {
      shipRoot.position.set(P.sx, P.sy, P.sz);
      shipTilt.rotation.set(P.sRot, P.sYaw, 0, 'YXZ');
    } else {
      let bx = 0;
      let by = 0;
      let bz = 0;
      let yaw = 0;
      if (P.sMode === 1) {
        bx = bRoot.position.x;
        by = bRoot.position.y + B_H + P.stackGap;
        bz = bRoot.position.z;
      } else if (P.sMode === 2) {
        bx = GRIP * Math.sin(P.slew);
        by = P.carY - SQ * P.squeeze - SHIP_PIN_Y;
        bz = PIVOT_Z + GRIP * Math.cos(P.slew);
        yaw = P.slew;
      } else if (P.sMode === 3) {
        bx = transporter.position.x;
        by = SHIP_ON_TR;
        bz = transporter.position.z;
        yaw = SLEW_STAND;
      }
      shipRoot.position.set(bx, by + SHIP_COM, bz);
      shipTilt.rotation.set(0, yaw, 0, 'YXZ');
    }
    // ship engines + flaps
    const SL = clamp01(P.shipLit);
    shipMats.plume.opacity = SL * 0.55 * fl(1);
    shipMats.core.opacity = SL * 0.65 * fl(3);
    shipMats.throat.opacity = SL * 0.9;
    const slen = 0.5 + 0.05 * Math.sin(P.flow * TAU * 6);
    for (const e of shipEngines) {
      e.plume.visible = e.core.visible = SL > 0.01;
      e.plume.scale.set(e.rb * (0.85 + 0.15 * SL), slen * (0.4 + 0.6 * SL), e.rb * (0.85 + 0.15 * SL));
      e.core.scale.set(e.rb, slen * 0.42 * (0.4 + 0.6 * SL), e.rb);
      e.g.rotation.set(P.sgx, 0, 0);
    }
    for (const f of shipFlaps.fwd) f.rotation.y = f.userData.side * (P.flapF + f.userData.side * P.flapRoll);
    for (const f of shipFlaps.aft) f.rotation.y = f.userData.side * (P.flapA - f.userData.side * P.flapRoll);
    // plasma
    const pl = clamp01(P.plasma);
    const pz = ship.userData.plasma;
    plasmaU.uI.value = pl * (0.9 + 0.1 * Math.sin(P.flow * TAU * 9));
    plasmaU.uT.value = P.flow * 3;
    pz.sheath.visible = pz.wake.visible = pl > 0.01;
    pz.wakeMat.opacity = pl * (0.32 + 0.05 * Math.sin(P.flow * TAU * 7));
    // vents
    for (const v of vents) {
      const ph = (((P.vent + v.userData.ph) % 1) + 1) % 1;
      const o = 0.16 * Math.sin(Math.PI * ph) * (P.sMode === 2 || P.sMode === 3 ? 1 : 0);
      v.visible = o > 0.004;
      v.material.uniforms.uOpacity.value = o;
      v.material.opacity = o;
      v.position.copy(v.userData.base).add(_d.set(0.03 * ph, 0.12 * ph, -0.1 * ph));
      v.scale.setScalar(0.03 + 0.09 * ph);
    }

    // transporter
    const tp = smooth(P.tp);
    transporter.position.set(STAND.x + (FAR.x - STAND.x) * tp, 0, STAND.z + (FAR.z - STAND.z) * tp);
    transporter.rotation.y = SLEW_STAND;
    transporter.visible = P.tp < 0.999;
    setNoOcclude(transporter, !transporter.visible || !onPad);
    if (P.sMode === 3) shipRoot.position.set(transporter.position.x, SHIP_ON_TR + SHIP_COM, transporter.position.z);

    // tiles
    const ht = clamp01(P.heat) * (0.92 + 0.08 * Math.sin(P.flow * TAU * 5));
    heatMats[0].emissiveIntensity = 0.75 * ht;
    heatMats[1].emissiveIntensity = 0.55 * ht;
    heatMats[2].emissiveIntensity = 0.42 * ht;
    tiles.userData.sheen.material.opacity = 0.14 * ht;
    tiles.userData.sheen.visible = ht > 0.01;
    const lf = smooth(P.tileLift);
    liftTile.position.set(SLOT.x + 0.16 * lf, SLOT.y + 0.06 * lf, 0.045 + 0.3 * lf);
    liftTile.rotation.set(0.0, -1.05 * lf, 0.25 * lf);

    // explosion
    const b = P.boom;
    const on = b >= 0 && onPad;
    boomG.visible = on;
    if (on) {
      // a quick warm burst, not a disc: small, and gone within ~0.4 s of lap
      flash.visible = b < 0.05;
      flash.scale.setScalar(0.05 + 0.3 * Math.sqrt(clamp01(b / 0.04)));
      flash.material.opacity = 0.55 * (1 - clamp01(b / 0.05));
      for (const m of fire) {
        const g = clamp01(b / 0.35);
        const o = 0.65 * Math.sin(Math.PI * clamp01(b / 0.4)) * m.userData.k;
        m.visible = o > 0.004;
        m.material.uniforms.uOpacity.value = o;
        m.material.opacity = o;
        m.position.copy(m.userData.d).multiplyScalar(0.04 + 0.3 * Math.sqrt(g) * m.userData.k);
        m.scale.setScalar(0.05 + 0.24 * Math.sqrt(g) * m.userData.k);
      }
      for (const m of smoke) {
        const g = clamp01((b - 0.05) / 0.95);
        const o = 0.3 * smooth(clamp01((b - 0.05) / 0.12)) * (1 - smooth(clamp01((b - 0.55) / 0.45))) * m.userData.k;
        m.visible = o > 0.004;
        m.material.uniforms.uOpacity.value = o;
        m.material.opacity = o;
        m.position.copy(m.userData.d).multiplyScalar(0.06 + 0.3 * Math.sqrt(g) * m.userData.k);
        m.position.y += 1.1 * g + 0.12;
        m.position.x += 0.6 * g;
        m.scale.setScalar(0.06 + 0.28 * Math.sqrt(g) * m.userData.k);
      }
      for (const m of debris) {
        const tt = b * 2.2;
        m.position.copy(m.userData.v).multiplyScalar(tt * 0.5);
        m.position.y -= 1.6 * tt * tt * 0.5;
        m.visible = m.position.y > -BOOM.y + Y0 && b < 0.5;
        m.rotation.set(m.userData.w.x * tt, m.userData.w.y * tt, m.userData.w.z * tt);
      }
    }
  }

  apply();
  labels.setLabels(false);

  return {
    group: top,
    state,
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    pin(partial = {}) {
      Object.assign(state, DEFAULTS, partial);
      apply();
    },
    setLabels: labels.setLabels,
    parts: { tower, carriage, slew, arms: arms.map((a) => a.pivot), rails: arms.map((a) => a.rail), booster: bRoot, ship: shipRoot, mount, transporter, tiles, boom: boomG },
    constants: {
      Y0,
      B_H,
      PIN_Y,
      MOUNT_TOP,
      CATCH_BASE,
      CATCH_RAIL,
      SET_RAIL,
      SQ,
      SHIP_PIN_Y,
      SHIP_ON_TR,
      SHIP_COM,
      SLEW_STAND,
      T_H,
      OFF,
      H0,
      BOOM,
    },
  };
}
