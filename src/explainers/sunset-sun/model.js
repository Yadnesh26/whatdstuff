import * as THREE from 'three';
import { materials, rod, studioPlinth } from '../../framework/parts.js';
import { beveledBox } from '../../framework/geometry.js';
import { clamp01, smooth, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// The setting sun, built as the two separate things that make it look the way
// it does: the AIR (colour, and a little squash) and the BRAIN (size).
//
// Three dioramas share the stage and are swapped by one `view` scalar:
//
//   LAND   a landscape at dusk: hills, a tree line, a few buildings, a camera
//          on a tripod and the sun. Steps 1, 5, 6, 7, 8.
//   SLICE  a slab cut through the Earth with its atmosphere drawn as a
//          glowing shell, one sun shining across it. Steps 2 and 3.
//   MOL    one air molecule in a blue wave and one in a red wave. Step 4.
//
// NOTHING ABOUT THE SUN'S LOOK IS ART-DIRECTED. Every frame it is computed
// from the real formulas, starting from one number, its TRUE altitude:
//
//   * refraction  Saemundsson's formula, applied separately to the top and
//                 bottom edge. The bottom edge is lower, sits in denser air
//                 and is lifted more, so the disc comes out squashed: about
//                 85% of its width at the horizon, which is what photographs
//                 show.
//   * air mass    Kasten & Young (1989). 1 overhead, about 38 at the horizon.
//   * colour      Rayleigh optical depth per channel at sea level (Hansen &
//                 Travis): 0.221 at 450 nm, 0.097 at 550 nm, 0.045 at 670 nm.
//                 Transmission is exp(-tau * airmass), normalised. Deep red
//                 (700 nm, tau 0.0365) survives the horizon path about 1 in 4;
//                 blue about 1 in 4,400. Clean air only, so real sunsets with
//                 dust and haze are redder still.
//
// TWO DISCLOSED SCALE BREAKS, both stated in the step copy:
//   * The sun's DISC is drawn ~11x wider than its true 0.533 degrees, and its
//     refraction lift is scaled by the same factor, so every ratio between the
//     disc, the lift and the horizon holds. Its PATH across the sky is not
//     scaled except within about a degree of the horizon, where `disp()` blends
//     smoothly from x11 to x1. The colour and squash always use the real angle.
//   * The atmosphere on the Earth slice is drawn far too thick (to scale it
//     would be thinner than the rim line). The colours along its beams use the
//     REAL air mass of each path, not the drawn length.
//
// SCALE (LAND): 1 unit ~ 1 m near the camera, landscape compressed beyond.
//   lens (EYE)  y 1.38      hill crest  r ~12.5, ~1.6 high at the sun's bearing
//   sun         17 units from the lens, bearing -Z
//
// SEAMLESS LOOP: every cyclic scalar (`flow`, `wave`) advances whole cycles per
// lap; `alt` sweeps are driven by out-and-back profiles that end where they began.
// ONE pose function, `set()`, drives everything from ONE state object.

// --- optics ----------------------------------------------------------------
const DEG = Math.PI / 180;
const SUN_DIAM = 0.533; // degrees, true
const SUN_DRAWN = 6; // degrees, as drawn
export const SUN_SCALE = SUN_DRAWN / SUN_DIAM; // ~11.3
const KNEE = 0.8; // degrees of real altitude over which the x11 zoom relaxes to x1

// Display elevation (deg) for a real apparent elevation (deg). Slope SUN_SCALE
// at the horizon, slope 1 high in the sky, smooth in between.
function disp(a) {
  return a + (SUN_SCALE - 1) * KNEE * Math.tanh(a / KNEE);
}

// Saemundsson: refraction in arcminutes for a TRUE altitude h in degrees.
function refractionArcmin(h) {
  const hh = Math.max(h, -1.6);
  const r = 1.02 / Math.tan((hh + 10.3 / (hh + 5.11)) * DEG);
  return Math.max(0, r);
}

// Kasten & Young air mass for an apparent altitude in degrees.
function airMass(a) {
  const z = Math.min(90, 90 - a);
  return 1 / (Math.cos(z * DEG) + 0.50572 * Math.pow(96.07995 - z, -1.6364));
}

// Rayleigh optical depth, sea level (Hansen & Travis 1974), lambda in um.
const tauR = (l) => 0.008569 * l ** -4 * (1 + 0.0113 * l ** -2 + 0.00013 * l ** -4);
const TAU_CH = [tauR(0.67), tauR(0.55), tauR(0.45)]; // display channels R, G, B
const TAU_PACKET = [tauR(0.7), tauR(0.55), tauR(0.45)]; // packet colours

// The whole sun, from its true altitude.
function sunState(trueAlt, out) {
  const hL = trueAlt - SUN_DIAM / 2;
  const hU = trueAlt + SUN_DIAM / 2;
  const aL = hL + refractionArcmin(hL) / 60;
  const aU = hU + refractionArcmin(hU) / 60;
  out.app = (aL + aU) / 2;
  out.lift = out.app - trueAlt;
  out.squash = Math.min(1, (aU - aL) / SUN_DIAM);
  out.am = airMass(out.app);
  return out;
}

// Linear-light colour of sunlight after `am` air masses, normalised so its
// brightest channel is 1. `out` is a THREE.Color.
function skyLight(am, out) {
  const r = Math.exp(-TAU_CH[0] * am);
  const g = Math.exp(-TAU_CH[1] * am);
  const b = Math.exp(-TAU_CH[2] * am);
  const m = Math.max(r, g, b);
  return out.setRGB(r / m, g / m, b / m, THREE.LinearSRGBColorSpace);
}

// --- scene constants -------------------------------------------------------
const EYE = new THREE.Vector3(0, 1.38, 0);
const R_SUN = 17;
const SUN_R = R_SUN * Math.tan((SUN_DRAWN / 2) * DEG);
const HALF_DRAWN = (SUN_DRAWN / 2) * DEG;

// The flattened dome: how far the sky FEELS at the horizon vs overhead.
const DOME_A = 10;
const DOME_B = 6.3;

// The Earth slice.
const RE = 2.3;
const HA = 0.5;
const SLAB = 0.7;
const EC = new THREE.Vector3(0, 0.62 + RE, 0); // Earth centre
const SUN_X = EC.x + 5.6; // where the drawn sunlight starts
const AM_NOON = 1;
const AM_SET = airMass(0);

// The molecule insert.
const MOL_C = new THREE.Vector3(0, 2.55, 0);
const LANE = 0.78;
const LAM_B = 0.9;
const LAM_R = LAM_B * (700 / 450);
const WAVES_B = 14; // whole cycles per lap; 14/9 = 1.556 = 700/450
const WAVES_R = 9;
const WAVE_X0 = -3.3;
const WAVE_X1 = 2.2;

// --- deterministic noise ----------------------------------------------------
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Hill crest height as a function of bearing (radians from -Z).
function crest(th) {
  return 1.22 + 0.24 * Math.sin(3 * th + 1) + 0.15 * Math.sin(7 * th + 2) + 0.07 * Math.sin(13 * th + 0.4);
}
const RIDGE_R = 12.5;
function terrainY(th, r) {
  const inner = smooth(clamp01((r - 8.4) / (RIDGE_R - 8.4)));
  const outer = 1 - 0.55 * smooth(clamp01((r - RIDGE_R) / 4));
  return crest(th) * inner * outer;
}
// bearing th measured from -Z, positive toward +X
const polar = (th, r, y = 0) => new THREE.Vector3(Math.sin(th) * r, y, -Math.cos(th) * r);

// --- small builders ----------------------------------------------------------
const additive = (color, opacity = 1, extra = {}) =>
  new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    ...extra,
  });

function segment(a, b, radius, material, radial = 8, heightSegs = 1) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, radial, heightSegs, true), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

function tripod(darkMat, legMat) {
  const rig = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.1, 20), darkMat);
  hub.position.y = 0.92;
  hub.castShadow = true;
  rig.add(hub);
  // Three legs hinged at the hub, splayed out and DOWN to the ground: a
  // two-section aluminium leg with a flip-lock at the joint and a rubber foot.
  const HUB_Y = 0.92;
  const SPREAD = 0.46;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + Math.PI / 2;
    const top = new THREE.Vector3(Math.cos(a) * 0.075, HUB_Y - 0.02, Math.sin(a) * 0.075);
    const foot = new THREE.Vector3(Math.cos(a) * SPREAD, 0.025, Math.sin(a) * SPREAD);
    const joint = top.clone().lerp(foot, 0.5);
    const upper = segment(top, joint, 0.024, legMat, 14);
    upper.castShadow = true;
    rig.add(upper);
    const lower = segment(joint, foot, 0.017, legMat, 12);
    lower.castShadow = true;
    rig.add(lower);
    const lock = segment(
      joint.clone().lerp(top, 0.06),
      joint.clone().lerp(foot, 0.04),
      0.031,
      darkMat,
      14,
    );
    rig.add(lock);
    const lever = beveledBox(0.018, 0.07, 0.03, darkMat, 0.006);
    lever.position.copy(joint).add(new THREE.Vector3(Math.cos(a) * 0.035, 0.01, Math.sin(a) * 0.035));
    lever.lookAt(joint.x * 3, joint.y, joint.z * 3);
    rig.add(lever);
    const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 10), darkMat);
    knuckle.position.copy(top);
    rig.add(knuckle);
    const boot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), materials.rubber());
    boot.scale.set(1, 0.7, 1);
    boot.position.copy(foot);
    boot.castShadow = true;
    rig.add(boot);
  }
  const column = rod(0.035, 0.24, legMat, 14);
  column.position.y = 1.0;
  rig.add(column);
  const yoke = beveledBox(0.16, 0.08, 0.14, darkMat, 0.014);
  yoke.position.y = 1.13;
  rig.add(yoke);

  // pitch pivot sits on the lens axis, so the lens stays put as it tilts
  const head = new THREE.Group();
  head.position.y = EYE.y;
  rig.add(head);
  const bodyMat = materials.paintedMetal(0x1b1e23);
  const body = beveledBox(0.42, 0.29, 0.24, bodyMat, 0.022);
  body.position.set(0, 0.02, 0.06);
  body.castShadow = true;
  head.add(body);
  const prism = beveledBox(0.17, 0.09, 0.15, bodyMat, 0.016);
  prism.position.set(-0.02, 0.19, 0.06);
  head.add(prism);
  const grip = beveledBox(0.11, 0.26, 0.2, materials.polymer(0x101216), 0.03);
  grip.position.set(0.18, 0.01, 0.08);
  head.add(grip);
  const shutter = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 12), materials.brushedSteel(0xb8bec6));
  shutter.position.set(0.18, 0.15, 0.04);
  head.add(shutter);
  // a long lens: the sun is a telephoto subject
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.46, 32), materials.polymer(0x1a1c21));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0, -0.29);
  barrel.castShadow = true;
  head.add(barrel);
  for (const z of [-0.2, -0.42]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.009, 8, 32), materials.brushedSteel(0xc2c8d0));
    ring.position.set(0, 0, z);
    head.add(ring);
  }
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.112, 0.1, 32, 1, true), materials.polymer(0x121418));
  hood.material.side = THREE.DoubleSide;
  hood.rotation.x = Math.PI / 2;
  hood.position.set(0, 0, -0.56);
  head.add(hood);
  const frontGlass = new THREE.Mesh(
    new THREE.CircleGeometry(0.1, 28),
    new THREE.MeshPhysicalMaterial({
      color: 0x0d1626,
      roughness: 0.06,
      metalness: 0.1,
      clearcoat: 1,
      iridescence: 0.5,
      iridescenceIOR: 1.3,
    }),
  );
  frontGlass.position.set(0, 0, -0.522);
  frontGlass.rotation.y = Math.PI;
  head.add(frontGlass);
  return { rig, head, body };
}

// ===========================================================================
export function buildSunsetSun({ scene }) {
  const group = new THREE.Group();
  scene.add(group);
  const labels = calloutSets(['exterior', 'path', 'scatter', 'mol', 'refr', 'size', 'dome']);
  const anchor = (parent, pos) => {
    const o = new THREE.Object3D();
    if (pos) o.position.copy(pos);
    parent.add(o);
    return o;
  };

  // =========================================================================
  // LAND
  // =========================================================================
  const land = new THREE.Group();
  group.add(land);


  // --- the sky -------------------------------------------------------------
  // One inverted sphere, shaded per pixel along the VIEW ray, so the glow sits
  // around the sun from any camera. Dusk and day palettes blend on the sun's
  // real apparent altitude. Clouds and stars are noise in the same shader:
  // no sprites (GTAO stamps a dark square behind every quad).
  const skyU = {
    uSunPos: { value: new THREE.Vector3() },
    uSunCol: { value: new THREE.Color(1, 0.6, 0.3) },
    uDay: { value: 0 },
    uSpace: { value: 0 },
    uStars: { value: 1 },
    uGlow: { value: 1 },
    uSpaceSun: { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(48, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: skyU,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        uniform vec3 uSunPos; uniform vec3 uSunCol;
        uniform float uDay; uniform float uSpace; uniform float uStars; uniform float uGlow; uniform float uSpaceSun;
        varying vec3 vWorld;
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise(vec3 x) {
          vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float fbm(vec3 p) { float a = 0.5; float s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
        void main() {
          vec3 dir = normalize(vWorld - cameraPosition);
          vec3 sunDir = normalize(uSunPos - cameraPosition);
          float h = dir.y;
          float t = clamp(h, 0.0, 1.0);
          float az = 0.5 + 0.5 * dot(normalize(dir.xz + 1e-5), normalize(sunDir.xz + 1e-5));
          float toward = mix(0.22, 1.0, az * az);
          // dusk: ember horizon -> rose -> indigo
          vec3 dusk = mix(vec3(0.8, 0.3, 0.085) * toward, vec3(0.42, 0.17, 0.30) * mix(0.5, 1.0, toward), smoothstep(0.0, 0.16, t));
          dusk = mix(dusk, vec3(0.025, 0.04, 0.12), smoothstep(0.08, 0.55, t));
          // day: pale horizon -> blue
          vec3 day = mix(vec3(0.46, 0.66, 0.90), vec3(0.07, 0.24, 0.62), smoothstep(0.0, 0.5, t)) * 0.85;
          vec3 col = mix(dusk, day, uDay);
          // stars come out overhead while the sun is down
          vec3 cell = floor(dir * 420.0);
          float star = step(0.9988, hash(cell)) * (0.4 + 0.6 * hash(cell + 7.0));
          col += vec3(0.8, 0.86, 1.0) * star * smoothstep(0.2, 0.7, h) * (1.0 - uDay) * 0.7 * uStars;
          // streaks of cloud low in the sky, lit from below by the sun
          float n = fbm(vec3(dir.x * 2.6, dir.y * 17.0, dir.z * 2.6) + 3.7);
          float cloud = smoothstep(0.5, 0.74, n) * smoothstep(0.015, 0.09, h) * (1.0 - smoothstep(0.2, 0.46, h));
          vec3 cloudDusk = mix(vec3(0.10, 0.06, 0.12), uSunCol * vec3(1.0, 0.55, 0.38), toward * (0.35 + 0.65 * smoothstep(0.62, 0.9, n)));
          vec3 cloudCol = mix(cloudDusk, vec3(0.86, 0.88, 0.9), uDay);
          col = mix(col, cloudCol, cloud * mix(0.72, 0.4, uDay));
          // the glow around the sun
          float c = max(dot(dir, sunDir), 0.0);
          col += uSunCol * (0.26 * pow(c, 55.0) + 0.17 * pow(c, 7.0)) * mix(1.0, 0.6, uDay) * uGlow;
          // below the horizon: haze falling to dark
          col = mix(col, col * mix(0.18, 0.55, uDay), smoothstep(0.0, -0.1, h));
          // space (the Earth slice and the molecule): just stars
          vec3 space = vec3(0.006, 0.008, 0.016) + vec3(0.8, 0.86, 1.0) * star * uStars
            + uSunCol * (0.9 * pow(c, 400.0) + 0.16 * pow(c, 14.0)) * uSpaceSun;
          gl_FragColor = vec4(mix(col, space, uSpace), 1.0);
        }`,
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  sky.userData.noOcclude = true;
  group.add(sky);

  // --- far mountains: two hazy layers, low where the sun goes down ---------
  const farMats = [];
  [
    { r: 23, hMax: 2.6, seed: 1.3 },
    { r: 31, hMax: 4.4, seed: 4.1 },
  ].forEach((ly) => {
    const N = 360;
    const pos = [];
    const idx = [];
    for (let i = 0; i <= N; i++) {
      const th = (i / N) * TAU - Math.PI;
      const valley = 0.3 + 0.7 * smooth(clamp01(Math.abs(th) / 0.7));
      const hgt =
        ly.hMax * valley * (0.55 + 0.25 * Math.sin(5 * th + ly.seed) + 0.14 * Math.sin(11 * th + 2 * ly.seed) + 0.06 * Math.sin(29 * th + ly.seed));
      const b = polar(th, ly.r, -0.4);
      const tp = polar(th, ly.r, Math.max(0.3, hgt));
      pos.push(b.x, b.y, b.z, tp.x, tp.y, tp.z);
      if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const m = new THREE.MeshBasicMaterial({ color: 0x241420, fog: false, side: THREE.DoubleSide });
    farMats.push(m);
    const mesh = new THREE.Mesh(g, m);
    mesh.userData.noOcclude = true;
    land.add(mesh);
  });

  // --- the lake: view-dependent sun glitter, sky by fresnel ----------------
  const lakeU = {
    uSunPos: skyU.uSunPos,
    uSunCol: skyU.uSunCol,
    uHor: { value: new THREE.Color() },
    uTop: { value: new THREE.Color() },
    uPhase: { value: 0 },
  };
  const lake = new THREE.Mesh(
    new THREE.CircleGeometry(1, 128),
    new THREE.ShaderMaterial({
      uniforms: lakeU,
      transparent: true,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorld; varying vec2 vUv;
        void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform vec3 uSunPos; uniform vec3 uSunCol; uniform vec3 uHor; uniform vec3 uTop; uniform float uPhase;
        varying vec3 vWorld; varying vec2 vUv;
        void main() {
          vec2 p = vWorld.xz;
          float a = 0.022 * sin(p.x * 3.1 + uPhase) + 0.014 * sin(p.y * 7.3 - 2.0 * uPhase + p.x * 1.7) + 0.006 * sin(p.x * 11.0 + p.y * 5.0 + 3.0 * uPhase);
          float b = 0.03 * sin(p.y * 5.3 - uPhase + p.x * 1.1) + 0.016 * sin(p.y * 13.0 + 2.0 * uPhase) + 0.007 * sin(p.x * 9.0 - p.y * 17.0 - 3.0 * uPhase);
          vec3 n = normalize(vec3(a, 1.0, b));
          vec3 V = normalize(cameraPosition - vWorld);
          vec3 R = reflect(-V, n);
          vec3 L = normalize(uSunPos - vWorld);
          float d = max(dot(R, L), 0.0);
          float spec = 1.8 * pow(d, 900.0) + 0.25 * pow(d, 60.0);
          float fres = pow(1.0 - max(dot(V, n), 0.0), 3.0);
          vec3 skyRef = mix(uHor, uTop, clamp(R.y * 2.2, 0.0, 1.0));
          vec3 col = mix(vec3(0.012, 0.022, 0.035), skyRef, 0.18 + 0.82 * fres) + uSunCol * spec * smoothstep(-0.02, 0.05, L.y);
          vec2 q = (vUv - 0.5) * 2.0;
          float ang = atan(q.y, q.x);
          float edge = 1.0 - 0.1 * sin(3.0 * ang + 1.3) - 0.06 * sin(5.0 * ang + 0.4) - 0.035 * sin(9.0 * ang + 2.1);
          float r = length(q) / edge;
          float shore = smoothstep(0.88, 0.995, r);
          col = mix(col, vec3(0.018, 0.016, 0.013), shore * 0.9);
          gl_FragColor = vec4(col, 1.0 - smoothstep(0.985, 1.0, r));
        }`,
    }),
  );
  lake.rotation.x = -Math.PI / 2;
  const LAKE_SX = 6.4;
  const LAKE_SY = 2.3;
  lake.scale.set(LAKE_SX, LAKE_SY, 1);
  lake.position.set(0.2, 0.012, -6.6);
  lake.userData.noOcclude = true;
  land.add(lake);

  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = grassCanvas.height = 256;
  {
    const ctx = grassCanvas.getContext('2d');
    ctx.fillStyle = '#b8b8b8';
    ctx.fillRect(0, 0, 256, 256);
    const rr = rng(33);
    for (let i = 0; i < 2600; i++) {
      const v = 120 + rr() * 135;
      ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
      ctx.fillRect(rr() * 256, rr() * 256, 1 + rr() * 2, 2 + rr() * 5);
    }
    for (let i = 0; i < 26; i++) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30 + rr() * 40);
      const v = rr() < 0.5 ? 80 : 230;
      g.addColorStop(0, `rgba(${v},${v},${v},0.22)`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      ctx.save();
      ctx.translate(rr() * 256, rr() * 256);
      ctx.fillStyle = g;
      ctx.fillRect(-70, -70, 140, 140);
      ctx.restore();
    }
  }
  const grassTex = new THREE.CanvasTexture(grassCanvas);
  grassTex.colorSpace = THREE.SRGBColorSpace;
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(20, 20);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(40, 128),
    new THREE.MeshStandardMaterial({ color: 0x1c2418, roughness: 0.96, metalness: 0, map: grassTex }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.006;
  ground.receiveShadow = true;
  land.add(ground);

  const apron = new THREE.Mesh(
    new THREE.RingGeometry(17.2, 34, 96),
    new THREE.MeshBasicMaterial({ color: 0x0c120a, fog: false }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.03;
  apron.userData.noOcclude = true;
  apron.visible = false; // the ground itself now runs out under the mountains
  let hills = null;
  // the hill ring: a polar grid lifted by terrainY
  {
    const NA = 220;
    const NR = 18;
    const r0 = 8.2;
    const r1 = 17.4;
    const pos = [];
    const col = [];
    const idx = [];
    const cLow = new THREE.Color(0x1d2619);
    const cHigh = new THREE.Color(0x3a4428);
    const c = new THREE.Color();
    for (let j = 0; j <= NR; j++) {
      const r = r0 + ((r1 - r0) * j) / NR;
      for (let i = 0; i <= NA; i++) {
        const th = (i / NA) * TAU;
        const y = terrainY(th, r);
        const p = polar(th, r, y);
        pos.push(p.x, p.y, p.z);
        c.copy(cLow).lerp(cHigh, clamp01(y / 1.6));
        col.push(c.r, c.g, c.b);
      }
    }
    for (let j = 0; j < NR; j++) {
      for (let i = 0; i < NA; i++) {
        const a = j * (NA + 1) + i;
        const b = a + NA + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    hills = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }),
    );
    hills.receiveShadow = true;
    land.add(hills);
  }

  // reeds along the near shore: one instanced draw
  const lakeEdge = (ang) => 1 - 0.1 * Math.sin(3 * ang + 1.3) - 0.06 * Math.sin(5 * ang + 0.4) - 0.035 * Math.sin(9 * ang + 2.1);
  const reedMat = materials.polymer(0x2d3320);
  reedMat.roughness = 0.9;
  const REEDS = 190;
  const reeds = new THREE.InstancedMesh(new THREE.ConeGeometry(0.014, 1, 4, 1).translate(0, 0.5, 0), reedMat, REEDS);
  {
    const rr = rng(5);
    const m4 = new THREE.Matrix4();
    const qq = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (let i = 0; i < REEDS; i++) {
      // clumps, mostly on the near and side shores
      const ang = -Math.PI * (0.06 + 0.88 * rr()) + (rr() < 0.25 ? Math.PI : 0);
      const k = lakeEdge(ang) * (0.97 + rr() * 0.09);
      const x = lake.position.x + LAKE_SX * k * Math.cos(ang);
      const z = lake.position.z - LAKE_SY * k * Math.sin(ang);
      const hgt = 0.22 + rr() * 0.42;
      e.set((rr() - 0.5) * 0.25, rr() * TAU, (rr() - 0.5) * 0.25);
      qq.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, 0, z), qq, new THREE.Vector3(1, hgt, 1));
      reeds.setMatrixAt(i, m4);
    }
  }
  reeds.castShadow = false;
  land.add(reeds);

  // the tree line and a village along the crest, bunched toward the sun
  const treeline = new THREE.Group();
  land.add(treeline);
  const leafA = materials.polymer(0x1e3322);
  leafA.roughness = 0.9;
  const leafB = materials.polymer(0x2a3b23);
  leafB.roughness = 0.9;
  const barkMat = materials.polymer(0x2a2018);
  const wallMat = materials.polymer(0x6d6458);
  wallMat.roughness = 0.85;
  const roofMat = materials.polymer(0x3b2a24);
  roofMat.roughness = 0.8;
  const winMat = new THREE.MeshStandardMaterial({ color: 0x1a1408, emissive: 0xffb55a, emissiveIntensity: 0.9 });
  const rnd = rng(7);
  let treeTop = null;
  let treeTopD = 9;
  for (let i = 0; i < 64; i++) {
    const th = (rnd() - 0.5) * 1.5;
    const r = RIDGE_R - 0.9 + rnd() * 1.4;
    const y = terrainY(th, r);
    const t = new THREE.Group();
    const h = 0.55 + rnd() * 0.55;
    if (rnd() < 0.55) {
      for (let k = 0; k < 3; k++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2 * h * (1 - k * 0.22), 0.5 * h, 9), leafA);
        cone.position.y = 0.3 * h + k * 0.22 * h;
        t.add(cone);
      }
    } else {
      const trunk = rod(0.03 * h, 0.4 * h, barkMat, 6);
      trunk.position.y = 0.2 * h;
      t.add(trunk);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28 * h, 1), leafB);
      crown.scale.set(1, 0.85, 1);
      crown.position.y = 0.55 * h;
      t.add(crown);
    }
    t.position.copy(polar(th, r, y - 0.04));
    t.rotation.y = rnd() * TAU;
    treeline.add(t);
    if (Math.abs(th - 0.55) < treeTopD) {
      treeTopD = Math.abs(th - 0.55);
      treeTop = { t, h };
    }
  }
  // houses: a short row just left of the sun, lit windows for the evening
  const houses = new THREE.Group();
  land.add(houses);
  for (let i = 0; i < 5; i++) {
    const th = -0.36 + i * 0.07;
    const r = RIDGE_R - 1.6 + (i % 2) * 0.35;
    const y = terrainY(th, r);
    const hs = new THREE.Group();
    const w = 0.42 + (i % 3) * 0.1;
    const wall = beveledBox(w, 0.32, 0.36, wallMat, 0.012);
    wall.position.y = 0.16;
    hs.add(wall);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, w + 0.06, 3), roofMat);
    roof.rotation.z = Math.PI / 2;
    roof.scale.set(1, 1, 0.82);
    roof.position.y = 0.39;
    hs.add(roof);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.08), winMat);
    win.position.set(w * 0.2, 0.17, 0.181);
    hs.add(win);
    hs.position.copy(polar(th, r, y - 0.02));
    hs.lookAt(EYE.x, hs.position.y, EYE.z);
    houses.add(hs);
  }
  // a water tower on the crest, right of the sun: something tall to measure by
  const tower = new THREE.Group();
  const towerMat = materials.paintedMetal(0x3c4148);
  {
    const th = 0.66;
    const r = RIDGE_R - 0.3;
    const legM = towerMat;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      const leg = rod(0.02, 1.1, legM, 6);
      leg.position.set(Math.cos(a) * 0.16, 0.55, Math.sin(a) * 0.16);
      tower.add(leg);
    }
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.34, 24), legM);
    tank.position.y = 1.25;
    tower.add(tank);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.16, 24), legM);
    cap.position.y = 1.5;
    tower.add(cap);
    tower.position.copy(polar(th, r, terrainY(th, r) - 0.05));
    land.add(tower);
  }

  // birds
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x0a090b, side: THREE.DoubleSide, fog: false });
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, -0.05, 0.3, 0.03, 0.02, 0.07, 0, 0.09, 0.3, 0.03, 0.02, 0.17, 0.0, 0.07, 0.07, 0, 0.09], 3),
  );
  const birds = [];
  const birdFlock = new THREE.Group();
  land.add(birdFlock);
  const V_FORM = [
    [0, 0, 0],
    [-0.7, -0.25, 0.3],
    [-1.4, -0.5, 0.6],
    [-0.75, 0.22, -0.4],
    [-1.5, 0.45, -0.8],
    [-2.3, -0.75, 0.9],
  ];
  for (const [dx, dy, dz] of V_FORM) {
    const b = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), birdMat);
    body.scale.set(2.4, 0.8, 0.9);
    b.add(body);
    const wl = new THREE.Mesh(wingGeo, birdMat);
    const wr = new THREE.Mesh(wingGeo, birdMat);
    wl.scale.x = -1;
    b.add(wl, wr);
    b.userData = { off: new THREE.Vector3(dx, dy, dz), wl, wr, ph: birds.length * 0.9 };
    b.traverse((o) => (o.userData.noOcclude = true));
    birdFlock.add(b);
    birds.push(b);
  }

  // the observer
  const darkMat = materials.polymer(0x16181c);
  const legMat = materials.brushedSteel(0x8c949e);
  const cam = tripod(darkMat, legMat);
  land.add(cam.rig);

  // vari-angle screen, swung out to the camera's right and turned back toward
  // the viewer. It shows what the sensor sees: a telephoto frame 4 deg tall.
  const LCD_W = 256;
  const LCD_H = 170;
  const lcdCanvas = document.createElement('canvas');
  const LCD_RES = 4; // drawn in 256x170 logical units, rendered at 4x for a crisp panel
  lcdCanvas.width = LCD_W * LCD_RES;
  lcdCanvas.height = LCD_H * LCD_RES;
  const lcdCtx = lcdCanvas.getContext('2d');
  const lcdTex = new THREE.CanvasTexture(lcdCanvas);
  lcdTex.colorSpace = THREE.SRGBColorSpace;
  lcdTex.anisotropy = 8;
  const screenArm = new THREE.Group();
  screenArm.position.set(0.21, 0.02, 0.18);
  cam.head.add(screenArm);
  const hinge = rod(0.012, 0.22, legMat, 8);
  screenArm.add(hinge);
  const screenPivot = new THREE.Group();
  screenPivot.rotation.y = -2.2; // opened out and angled back at the viewer
  screenArm.add(screenPivot);
  const bezel = beveledBox(0.38, 0.26, 0.022, materials.polymer(0x111316), 0.008);
  bezel.position.set(0.2, 0, 0);
  screenPivot.add(bezel);
  const lcd = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.226),
    new THREE.MeshBasicMaterial({ map: lcdTex, toneMapped: false, fog: false }),
  );
  lcd.position.set(0.2, 0, -0.0125);
  lcd.rotation.y = Math.PI;
  screenPivot.add(lcd);
  // studio key throws shadows TOWARD the sun; at dusk, sun behind, that reads wrong
  cam.rig.traverse((o) => (o.castShadow = false));

  // The same screen, enlarged and floated beside the camera so it can be read
  // from across the scene (step 6 only). It faces that step's camera.
  const bigScreen = new THREE.Group();
  bigScreen.position.set(2.5, 1.68, 0.62);
  bigScreen.scale.setScalar(0.53);
  land.add(bigScreen);
  const bigBezel = beveledBox(2.5, 1.7, 0.06, materials.polymer(0x111316), 0.03);
  bigScreen.add(bigBezel);
  const bigLcd = new THREE.Mesh(
    new THREE.PlaneGeometry(2.32, 1.54),
    new THREE.MeshBasicMaterial({ map: lcdTex, toneMapped: false, fog: false }),
  );
  bigLcd.position.z = 0.032;
  bigScreen.add(bigLcd);
  bigScreen.lookAt(2.3, 2.6, 4.75);
  const tether = segment(new THREE.Vector3(0.3, EYE.y, 0.15), new THREE.Vector3(1.95, 1.55, 0.62), 0.008, additive(0xffc98a, 0.5));
  land.add(tether);

  // the sun
  const sunPivot = new THREE.Group();
  land.add(sunPivot);
  const sunU = { uCol: { value: new THREE.Color(1, 0.5, 0.2) }, uI: { value: 1.4 } };
  const sunMat = new THREE.ShaderMaterial({
    uniforms: sunU,
    fog: false,
    vertexShader: `
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uCol; uniform float uI;
      varying vec3 vN; varying vec3 vV;
      void main() {
        float mu = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        // limb darkening, u ~ 0.6: the rim is dimmer, and redder
        float I = 1.0 - 0.6 * (1.0 - mu);
        vec3 tint = vec3(1.0, pow(mu, 0.3), pow(mu, 0.6));
        gl_FragColor = vec4(uCol * tint * I * uI, 1.0);
      }`,
  });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(SUN_R, 48, 32), sunMat);
  sunPivot.add(sun);
  // a faint corona shell, additive, so bloom has something soft to work with
  const corona = new THREE.Mesh(new THREE.SphereGeometry(SUN_R * 1.18, 40, 24), additive(0xffffff, 0.16));
  sunPivot.add(corona);

  // where the sun REALLY is (step 5): a dashed outline drawn through the hills
  const ghost = new THREE.Group();
  land.add(ghost);
  const ghostMat = additive(0xffd2a8, 0.7, { depthTest: false });
  for (let i = 0; i < 30; i++) {
    const a0 = (i / 30) * TAU;
    const dash = new THREE.Mesh(new THREE.TorusGeometry(SUN_R, 0.03, 6, 6, (TAU / 30) * 0.55), ghostMat);
    dash.rotation.z = a0;
    ghost.add(dash);
  }
  const ghostFill = new THREE.Mesh(new THREE.CircleGeometry(SUN_R, 40), additive(0xff8a3c, 0.05, { depthTest: false, side: THREE.DoubleSide }));
  ghost.add(ghostFill);
  ghost.renderOrder = 5;

  // the bent path: light from the real sun, curving over the horizon to the lens
  const bentMat = additive(0xffc27a, 0.75, { depthTest: false });
  let bentMesh = null;
  let bentKey = '';
  const bentCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3());
  const bentPackets = [];
  const bentPacketMat = additive(0xffe2b0, 1, { depthTest: false });
  for (let i = 0; i < 6; i++) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), bentPacketMat);
    p.renderOrder = 6;
    land.add(p);
    bentPackets.push(p);
  }
  // the straight line the eye assumes, continued past the bend
  const assumedMat = additive(0xffe2b0, 0.32);
  let assumedMesh = null;

  // the measuring wedge from lens to sun (always the same 6 drawn degrees)
  const coneGeo = new THREE.ConeGeometry(Math.tan(HALF_DRAWN), 1, 48, 1, true);
  coneGeo.translate(0, -0.5, 0); // apex at origin, opening toward -Y
  coneGeo.rotateX(Math.PI); // ...now opening toward +Y
  const wedge = new THREE.Mesh(coneGeo, additive(0xffb469, 0.07, { side: THREE.DoubleSide }));
  land.add(wedge);
  const wedgeRimMat = additive(0xffc98a, 0.55);
  const wedgeEdges = [];
  for (let i = 0; i < 2; i++) {
    const e = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6, 1, true), wedgeRimMat);
    land.add(e);
    wedgeEdges.push(e);
  }

  // the flattened sky dome (step 7)
  const dome = new THREE.Group();
  dome.position.copy(EYE);
  land.add(dome);
  {
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 72, 24, 0, TAU, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x8fb8ff,
        transparent: true,
        opacity: 0.055,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
      }),
    );
    shell.scale.set(DOME_A, DOME_B, DOME_A);
    dome.add(shell);
    const lineMat = additive(0x9cc4ff, 0.35);
    for (const phi of [0.0, 0.35, 0.7, 1.05, 1.32]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(DOME_A * Math.cos(phi), 0.018, 6, 120), lineMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = DOME_B * Math.sin(phi);
      dome.add(ring);
    }
    for (let m = 0; m < 12; m++) {
      const az = (m / 12) * TAU;
      const pts = [];
      for (let k = 0; k <= 32; k++) {
        const phi = (k / 32) * (Math.PI / 2);
        pts.push(new THREE.Vector3(Math.cos(az) * DOME_A * Math.cos(phi), DOME_B * Math.sin(phi), Math.sin(az) * DOME_A * Math.cos(phi)));
      }
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.014, 5, false), lineMat);
      dome.add(tube);
    }
  }
  // where the wedge meets the dome: the sun as your brain places it
  const domeDisc = new THREE.Group();
  land.add(domeDisc);
  domeDisc.add(new THREE.Mesh(new THREE.CircleGeometry(1, 48), additive(0xffffff, 0.75, { side: THREE.DoubleSide })));
  const domeRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 6, 64), additive(0xffd29a, 0.95));
  domeDisc.add(domeRing);
  // a fixed reference: where the same wedge lands on the dome when the sun is high
  const HIGH_EL = 66;
  const highRef = new THREE.Group();
  land.add(highRef);
  highRef.add(new THREE.Mesh(new THREE.CircleGeometry(1, 48), additive(0xfff0c8, 0.22, { side: THREE.DoubleSide })));
  highRef.add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 6, 64), additive(0xfff0c8, 0.8)));
  const lowRef = new THREE.Group();
  land.add(lowRef);
  lowRef.add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 6, 64), additive(0xffb469, 0.8)));
  const highWedge = new THREE.Mesh(coneGeo, additive(0xfff0c8, 0.1, { side: THREE.DoubleSide }));
  land.add(highWedge);

  // =========================================================================
  // SLICE
  // =========================================================================
  const slice = new THREE.Group();
  group.add(slice);

  const stand = studioPlinth({ w: 2.4, h: 0.22, d: 1.3 });
  slice.add(stand);
  // a slim brushed column and a cradle arc on each face
  const cradleMat = materials.brushedSteel(0x9aa1ab);
  cradleMat.roughness = 0.42;
  const post = rod(0.05, EC.y - RE - 0.22 - 0.04, cradleMat, 24);
  post.position.y = 0.22;
  slice.add(post);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.05, 32), cradleMat);
  collar.position.y = 0.245;
  slice.add(collar);
  const yokeBar = beveledBox(0.12, 0.06, SLAB + 0.16, cradleMat, 0.02);
  yokeBar.position.set(0, EC.y - RE - 0.06, 0);
  slice.add(yokeBar);
  for (const zs of [1, -1]) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(RE + 0.035, 0.03, 10, 64, 1.1), cradleMat);
    arc.rotation.z = -Math.PI / 2 - 0.55;
    arc.position.set(EC.x, EC.y, zs * (SLAB / 2 + 0.05));
    slice.add(arc);
  }

  // rim texture: ocean with continents
  const rimCanvas = document.createElement('canvas');
  rimCanvas.width = 1024;
  rimCanvas.height = 64;
  {
    const ctx = rimCanvas.getContext('2d');
    ctx.fillStyle = '#1b4b78';
    ctx.fillRect(0, 0, 1024, 64);
    const rr = rng(21);
    for (let i = 0; i < 9; i++) {
      const x = rr() * 1024;
      const w = 40 + rr() * 140;
      ctx.fillStyle = rr() < 0.5 ? '#3f6a35' : '#7a6d48';
      ctx.fillRect(x, 0, w, 64);
      ctx.fillStyle = '#4c7a3c';
      ctx.fillRect(x + w * 0.2, 0, w * 0.4, 64);
    }
  }
  const rimTex = new THREE.CanvasTexture(rimCanvas);
  rimTex.colorSpace = THREE.SRGBColorSpace;
  // The rim is the planet's surface: lit on the sun side (+X), night on the
  // other, a few city lights on the dark land. Unlit shader on purpose: the
  // sun in THIS scene is off to the right, not the studio key.
  const rimMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: rimTex }, uC: { value: EC.clone() } },
    vertexShader: `
      varying vec2 vUv; varying vec3 vW;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform sampler2D uMap; uniform vec3 uC;
      varying vec2 vUv; varying vec3 vW;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      void main() {
        vec3 base = texture2D(uMap, vUv).rgb;
        base = pow(base, vec3(2.2));
        vec2 n = normalize(vW.xy - uC.xy);
        float day = smoothstep(-0.12, 0.3, n.x);
        float land = smoothstep(0.02, 0.08, base.g - base.b);
        float city = step(0.965, hash(floor(vUv * vec2(900.0, 40.0)))) * land * (1.0 - day);
        vec3 col = base * mix(0.035, 1.25, day) + vec3(1.0, 0.72, 0.38) * city * 1.4;
        col += vec3(1.0, 0.45, 0.15) * exp(-pow(n.x / 0.09, 2.0)) * 0.22;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  // the cut face: real layer radii (outer core at 0.546 R, inner core 0.19 R),
  // with grain, a glowing core, and a thin bright line at each boundary
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = faceCanvas.height = 1024;
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 512;
  {
    const ctx = faceCanvas.getContext('2d');
    const C = 512;
    const ring = (r0, r1, stops) => {
      const g = ctx.createRadialGradient(C, C, r0 * C, C, C, r1 * C);
      stops.forEach(([t, c]) => g.addColorStop(t, c));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(C, C, r1 * C, 0, TAU);
      ctx.fill();
    };
    ring(0.546, 1.0, [[0, '#8a3b1c'], [0.6, '#5e2a18'], [1, '#3a1d14']]);
    ring(0.19, 0.546, [[0, '#ffb347'], [1, '#d9661e']]);
    ring(0, 0.19, [[0, '#fff3c4'], [1, '#ffd36b']]);
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#4a4440';
    ctx.beginPath();
    ctx.arc(C, C, 0.985 * C, 0, TAU);
    ctx.stroke();
    // mantle convection grain: soft swirls of light and dark
    const rr = rng(77);
    for (let i = 0; i < 1400; i++) {
      const a = rr() * TAU;
      const rad = (0.56 + rr() * 0.4) * C;
      const v = rr() < 0.5 ? '255,170,110' : '30,12,8';
      ctx.fillStyle = `rgba(${v},${0.04 + rr() * 0.06})`;
      ctx.beginPath();
      ctx.ellipse(C + Math.cos(a) * rad, C + Math.sin(a) * rad, 6 + rr() * 22, 2 + rr() * 6, a + Math.PI / 2, 0, TAU);
      ctx.fill();
    }
    ctx.lineWidth = 3;
    for (const [r, c] of [
      [0.546, 'rgba(255,214,150,0.55)'],
      [0.19, 'rgba(255,250,220,0.7)'],
    ]) {
      ctx.strokeStyle = c;
      ctx.beginPath();
      ctx.arc(C, C, r * C, 0, TAU);
      ctx.stroke();
    }
    const gx = glowCanvas.getContext('2d');
    const g = gx.createRadialGradient(256, 256, 0, 256, 256, 256);
    g.addColorStop(0, '#fff0b0');
    g.addColorStop(0.19, '#ffb040');
    g.addColorStop(0.546, '#b84a10');
    g.addColorStop(0.62, '#1a0600');
    g.addColorStop(1, '#000000');
    gx.fillStyle = g;
    gx.fillRect(0, 0, 512, 512);
  }
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 4;
  const glowTex = new THREE.CanvasTexture(glowCanvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  const capMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    emissive: 0xffffff,
    emissiveMap: glowTex,
    emissiveIntensity: 0.55,
    roughness: 0.8,
  });
  const earth = new THREE.Mesh(new THREE.CylinderGeometry(RE, RE, SLAB, 160, 1, false), [rimMat, capMat, capMat]);
  earth.rotation.x = Math.PI / 2;
  earth.position.copy(EC);
  earth.castShadow = true;
  slice.add(earth);

  // ONE atmosphere shell: density falls off exponentially with height, the
  // night side is dark, and right at the terminator the low air glows orange.
  // That ring is real: it is every sunset on Earth at once.
  const atmo = new THREE.Group();
  slice.add(atmo);
  {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, RE + HA, 0, TAU, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, RE, 0, TAU, true);
    shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: SLAB * 0.96, bevelEnabled: false, curveSegments: 160 });
    geo.translate(0, 0, (-SLAB * 0.96) / 2);
    const m = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { uC: { value: EC.clone() }, uRE: { value: RE }, uHA: { value: HA } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertexShader: `
          varying vec3 vW;
          void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `
          uniform vec3 uC; uniform float uRE; uniform float uHA;
          varying vec3 vW;
          void main() {
            vec2 d = vW.xy - uC.xy;
            float r = length(d);
            float h = clamp((r - uRE) / uHA, 0.0, 1.0);
            float dens = exp(-h * 3.0) * (1.0 - smoothstep(0.8, 1.0, h));
            vec2 n = d / r;
            float day = smoothstep(-0.2, 0.3, n.x);
            float term = exp(-pow(n.x / 0.17, 2.0)) * smoothstep(1.0, 0.1, h);
            vec3 col = vec3(0.22, 0.52, 1.0) * dens * (0.05 + 0.75 * day) + vec3(1.0, 0.4, 0.1) * term * dens * 0.85;
            gl_FragColor = vec4(col * 0.6, 1.0);
          }`,
      }),
    );
    m.position.copy(EC);
    atmo.add(m);
  }

  // faint sunlight: parallel rays from the right, stopping at the air
  const rayMat = additive(0xffffff, 0.3, { vertexColors: true });
  for (let i = -5; i <= 6; i++) {
    const y = EC.y + i * 0.45;
    const dy = y - EC.y;
    if (Math.abs(dy) > RE + HA) continue;
    const xEnd = EC.x + Math.sqrt((RE + HA) ** 2 - dy * dy);
    const ray = segment(new THREE.Vector3(SUN_X + 1.5, y, -0.02), new THREE.Vector3(xEnd, y, -0.02), 0.01, rayMat, 6, 24);
    const pos = ray.geometry.attributes.position;
    const len = SUN_X + 1.5 - xEnd;
    const cols = [];
    for (let k = 0; k < pos.count; k++) {
      // geometry +Y points from start (sun side) toward the end; fade in from the sun side
      const u = 0.5 + pos.getY(k) / len;
      const f = smooth(clamp01(u * 1.6)) * 0.9;
      cols.push(f, f * 0.94, f * 0.82);
    }
    ray.geometry.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    slice.add(ray);
  }

  // observers: little tripods, the same camera as on the landscape
  const SMALL = 0.17;
  const noonCam = tripod(darkMat, legMat);
  noonCam.rig.scale.setScalar(SMALL);
  noonCam.rig.position.set(EC.x + RE, EC.y, 0);
  noonCam.rig.rotation.z = -Math.PI / 2;
  noonCam.head.rotation.x = Math.PI / 2; // looking straight up at the sun
  slice.add(noonCam.rig);
  const setCam = tripod(darkMat, legMat);
  setCam.rig.scale.setScalar(SMALL);
  setCam.rig.position.set(EC.x, EC.y + RE, 0);
  setCam.rig.rotation.y = -Math.PI / 2; // looking sideways, along the horizon
  slice.add(setCam.rig);

  // the two beams, coloured along their length by the REAL air mass
  const noonLens = new THREE.Vector3(EC.x + RE + EYE.y * SMALL, EC.y, 0);
  const setLens = new THREE.Vector3(EC.x, EC.y + RE + EYE.y * SMALL, 0);
  const beams = [
    { start: new THREE.Vector3(SUN_X, noonLens.y, 0), end: noonLens, am: AM_NOON },
    { start: new THREE.Vector3(SUN_X, setLens.y, 0), end: setLens, am: AM_SET },
  ];
  const _c = new THREE.Color();
  for (const bm of beams) {
    const dy = bm.end.y - EC.y;
    bm.xAir = EC.x + Math.sqrt((RE + HA) ** 2 - dy * dy);
    bm.len = bm.start.x - bm.end.x;
    bm.airFrom = (bm.start.x - bm.xAir) / bm.len; // fraction of the beam before the air
    const geo = new THREE.CylinderGeometry(0.028, 0.028, bm.len, 12, 80, true);
    const pos = geo.attributes.position;
    const cols = [];
    for (let i = 0; i < pos.count; i++) {
      const u = 0.5 - pos.getY(i) / bm.len; // 0 at start (sun side), 1 at the lens
      const s = clamp01((u - bm.airFrom) / (1 - bm.airFrom));
      skyLight(s * bm.am, _c);
      cols.push(_c.r, _c.g, _c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const mesh = new THREE.Mesh(geo, additive(0xffffff, 0.7, { vertexColors: true }));
    mesh.position.copy(bm.start).lerp(bm.end, 0.5);
    mesh.rotation.z = -Math.PI / 2; // +Y -> +X: top of the cylinder at the sun
    slice.add(mesh);
    bm.mesh = mesh;
    // what actually arrives: a swatch at the lens in the beam's final colour
    skyLight(bm.am, _c);
    const chip = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 24, 16),
      new THREE.MeshBasicMaterial({ color: _c.clone().multiplyScalar(1.6), fog: false }),
    );
    chip.position.copy(bm.end);
    slice.add(chip);
  }

  // photon packets: red / green / blue, each with its own pre-drawn "how far
  // do I get" number. A packet leaves the beam sideways once the optical depth
  // it has crossed (tau * air mass * fraction of the air path) exceeds it —
  // so the share that survives each beam IS exp(-tau * airmass), by construction.
  const PK = 14; // per colour per beam
  const packetCols = [0xff3a24, 0x45ff6a, 0x3f7dff];
  const packetMats = packetCols.map((c) => new THREE.MeshBasicMaterial({ color: c, fog: false }));
  const packetGeo = new THREE.SphereGeometry(0.042, 12, 8);
  const packets = [];
  const pr = rng(99);
  beams.forEach((bm, bi) => {
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < PK; i++) {
        const m = new THREE.Mesh(packetGeo, packetMats[c]);
        slice.add(m);
        // golden-ratio stratified uniforms -> exponential optical depth budgets
        const u = ((i + 0.5) / PK + c * 0.318 + bi * 0.127) % 1;
        const dir = new THREE.Vector3(pr() - 0.5, pr() - 0.5, (pr() - 0.5) * 0.6).normalize();
        if (bi === 1 && dir.y < 0) dir.y *= -1; // sunset spray goes up and out, not into the ground
        packets.push({
          mesh: m,
          beam: bm,
          c,
          budget: -Math.log(1 - u * 0.999),
          phase: ((i + c / 3) / PK + pr() * 0.01) % 1,
          dir,
          lane: (pr() - 0.5) * 0.05,
        });
      }
    }
  });

  // =========================================================================
  // MOL
  // =========================================================================
  const mol = new THREE.Group();
  mol.position.copy(MOL_C);
  group.add(mol);
  const waveMats = [additive(0x4d86ff, 0.95), additive(0xff3b2a, 0.95)];
  const lanes = [];
  [
    { y: LANE, lam: LAM_B, n: WAVES_B, mat: waveMats[0], glow: 0x6f9dff, ringOp: 0.9, pool: 7 },
    { y: -LANE, lam: LAM_R, n: WAVES_R, mat: waveMats[1], glow: 0xff5a40, ringOp: 0.9 / ((700 / 450) ** 4), pool: 3 },
  ].forEach((ln) => {
    const len = WAVE_X1 - WAVE_X0;
    const geo = new THREE.CylinderGeometry(0.03, 0.03, len, 8, 220, true);
    geo.rotateZ(-Math.PI / 2); // along +X
    geo.translate((WAVE_X0 + WAVE_X1) / 2, ln.y, 0);
    const base = Float32Array.from(geo.attributes.position.array);
    const wave = new THREE.Mesh(geo, ln.mat);
    wave.userData.noOcclude = true;
    mol.add(wave);
    // the molecule: two nitrogen atoms in a faint electron cloud
    const m = new THREE.Group();
    m.position.set(0, ln.y, 0);
    mol.add(m);
    const atomMat = materials.glossPolymer ? materials.glossPolymer(0x9aa3b4) : materials.polymer(0x9aa3b4);
    for (const s of [-1, 1]) {
      const atom = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 16), atomMat);
      atom.position.x = s * 0.1;
      m.add(atom);
    }
    const cloud = new THREE.Mesh(new THREE.SphereGeometry(0.3, 32, 20), additive(ln.glow, 0.22));
    cloud.userData.noOcclude = true;
    m.add(cloud);
    // re-radiated wavelets: rings expanding at the wave speed, one per period
    const rings = [];
    for (let k = 0; k < ln.pool; k++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.016, 6, 72), additive(ln.glow, ln.ringOp));
      ring.position.set(0, ln.y, 0);
      mol.add(ring);
      ring.userData.noOcclude = true;
      rings.push(ring);
    }
    lanes.push({ ...ln, geo, base, wave, molecule: m, cloud, rings });
  });

  // =========================================================================
  // CALLOUTS
  // =========================================================================
  const sunAnchor = anchor(sunPivot, new THREE.Vector3(0, SUN_R * 1.25, 0));
  const treeAnchor = anchor(treeTop.t, new THREE.Vector3(0, treeTop.h * 0.95, 0));
  const camAnchor = anchor(cam.head, new THREE.Vector3(0, 0.3, 0.06));
  labels.add('exterior', sunAnchor, 'The sun', [0, 0, 0], 32, 60);
  labels.add('exterior', treeAnchor, 'Tree line', [0, 0, 0], -30, 56);
  labels.add('exterior', camAnchor, 'Your camera', [0, 0, 0], 200, 70);

  labels.add('path', anchor(slice, noonLens.clone().add(new THREE.Vector3(0.6, 0, 0))), 'Noon · 1× the air', [0, 0, 0], -60, 62);
  labels.add('path', anchor(slice, new THREE.Vector3(EC.x + 0.8, setLens.y, 0)), 'Sunset · ~38× the air', [0, 0, 0], 70, 58);
  labels.add('path', anchor(slice, new THREE.Vector3(EC.x + Math.cos(-0.75) * (RE + 0.3), EC.y + Math.sin(-0.75) * (RE + 0.3), 0)), 'Atmosphere · drawn far too thick', [0, 0, 0], -35, 60);

  labels.add('scatter', anchor(slice, new THREE.Vector3(EC.x + 1.35, setLens.y + 0.15, 0)), 'Blue knocked out first', [0, 0, 0], 60, 66);
  labels.add('scatter', anchor(slice, new THREE.Vector3(EC.x + 0.8, setLens.y, 0)), 'Then green', [0, 0, 0], 100, 60);
  labels.add('scatter', anchor(slice, setLens.clone().add(new THREE.Vector3(0.15, 0, 0))), 'Mostly red arrives', [0, 0, 0], -70, 60);

  labels.add('mol', lanes[0].molecule, 'Blue · shaken hard, ~6× the scatter', [0, 0.2, 0.45], 40, 60);
  labels.add('mol', lanes[1].molecule, 'Deep red · barely scattered', [0, -0.2, 0.45], -40, 60);
  labels.add('mol', anchor(mol, new THREE.Vector3(1.75, LANE + 0.26, 0)), 'Short wave', [0, 0, 0], 50, 40);
  labels.add('mol', anchor(mol, new THREE.Vector3(1.75, -LANE - 0.26, 0)), 'Long wave', [0, 0, 0], -50, 40);

  const ghostAnchor = anchor(ghost, new THREE.Vector3(SUN_R * 0.7, -SUN_R * 0.5, 0));
  labels.add('refr', ghostAnchor, 'Real sun · already set', [0, 0, 0], -20, 70);
  labels.add('refr', anchor(sunPivot, new THREE.Vector3(SUN_R * 0.7, SUN_R * 0.4, 0)), 'What you see · lifted, squashed', [0, 0, 0], 62, 96);
  const bentAnchor = anchor(land);
  labels.add('refr', bentAnchor, 'Light bends over the horizon', [0, 0, 0], -70, 80);

  const wedgeAnchor = anchor(land);
  labels.add('size', wedgeAnchor, 'Always 0.53° wide', [0, 0, 0], 40, 60);
  labels.add('size', anchor(bigScreen, new THREE.Vector3(-0.5, 0.85, 0.04)), 'Same width on screen', [0, 0, 0], 125, 50);

  const domeAnchor = anchor(dome, new THREE.Vector3(5.4, 3.0, -6.5));
  labels.add('dome', domeAnchor, 'The sky feels like a flattened dome', [0, 0, 0], 120, 70);
  labels.add('dome', lowRef, 'Horizon feels far → reads big', [0, 0, 0], 40, 60);
  labels.add('dome', highRef, 'High up feels near → reads small', [0, 0, 0], 20, 60);

  // =========================================================================
  // POSE
  // =========================================================================
  const S = {
    view: 0, // 0 land, 1 slice, 2 mol
    alt: -0.25, // TRUE altitude of the sun's centre, degrees
    flow: 0,
    wave: 0,
    lap: 0,
    lcdOn: 0,
    ghostOn: 0,
    wedgeOn: 0,
    domeOn: 0,
    scatterOnly: 0, // 1 = hide the noon beam's packets
  };
  const silhouettes = [leafA, leafB, barkMat, wallMat, roofMat, towerMat, reedMat].map((m) => ({ m, base: m.color.clone() }));
  const sunNow = { app: 0, lift: 0, squash: 1, am: 1 };
  const ghostNow = { el: 0 };
  const _v = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const sunColLinear = new THREE.Color();
  let lcdKey = '';

  const dirAt = (elDeg, out) => out.set(0, Math.sin(elDeg * DEG), -Math.cos(elDeg * DEG));

  function placeCone(mesh, len, dir) {
    mesh.position.copy(EYE);
    mesh.quaternion.setFromUnitVectors(UP, dir);
    mesh.scale.setScalar(len);
  }

  function drawLcd() {
    const a = sunNow.app;
    const key = `${a.toFixed(3)}|${sunNow.squash.toFixed(3)}`;
    if (key === lcdKey) return;
    lcdKey = key;
    const ctx = lcdCtx;
    ctx.setTransform(LCD_RES, 0, 0, LCD_RES, 0, 0);
    // A 600 mm telephoto: the frame is 2.2 deg tall, so the sun's true 0.533 deg
    // fills about a quarter of it. Every angle below is the REAL one.
    const FOV = 2.2;
    const PX = LCD_H / FOV;
    const W = LCD_W;
    const H = LCD_H;
    const cx = W / 2;
    const cy = H / 2 - 4;
    const w = SUN_DIAM * PX; // the sun's width in pixels: identical at every altitude
    const hy = cy + a * PX; // the horizon, a degrees below the sun's centre
    const warm = smooth(clamp01(1 - a / 6));
    const mix = (p, q, t) => p.map((v, k) => Math.round(v + (q[k] - v) * t));
    const css = (c, al = 1) => `rgba(${c[0]},${c[1]},${c[2]},${al})`;

    // --- sky: matches the scene's own sky, with the glow banked at the horizon
    const skyHi = mix([34, 86, 168], [150, 78, 110], warm);
    const skyLo = mix([96, 154, 214], [252, 158, 74], warm);
    const g = ctx.createLinearGradient(0, Math.min(hy, H) - H * 1.1, 0, Math.min(hy, H));
    g.addColorStop(0, css(skyHi));
    g.addColorStop(1, css(skyLo));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // --- the sun: its computed colour, limb-darkened, with a soft glow
    const c = sunColLinear.clone().convertLinearToSRGB();
    const sc = [Math.round(255 * c.r), Math.round(255 * c.g), Math.round(255 * c.b)];
    const glow = ctx.createRadialGradient(cx, cy, w * 0.5, cx, cy, w * (1.15 + 0.9 * warm));
    glow.addColorStop(0, css(sc, 0.3 + 0.25 * warm));
    glow.addColorStop(0.4, css(sc, 0.18));
    glow.addColorStop(1, css(sc, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, sunNow.squash);
    const hot = mix(sc, [255, 250, 236], 0.45 - 0.25 * warm);
    const limb = mix(sc, warm > 0.5 ? [150, 36, 10] : [214, 150, 80], 0.45 + 0.1 * warm);
    const disc = ctx.createRadialGradient(0, 0, 0, 0, 0, w / 2);
    disc.addColorStop(0, css(hot));
    disc.addColorStop(0.7, css(sc));
    disc.addColorStop(1, css(limb));
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(0, 0, w / 2, 0, TAU);
    ctx.fill();
    ctx.restore();

    // --- the far ridge and its trees, a few kilometres off (real angles: a tree
    // there stands a tenth of a degree or two)
    if (hy - 0.4 * PX < H) {
      const hill = mix([44, 62, 66], [26, 16, 26], warm);
      const haze = ctx.createLinearGradient(0, hy - 0.35 * PX, 0, hy);
      haze.addColorStop(0, css(skyLo, 0));
      haze.addColorStop(1, css(mix(skyLo, [255, 236, 200], 0.4), 0.55));
      ctx.fillStyle = haze;
      ctx.fillRect(0, hy - 0.35 * PX, W, 0.35 * PX);
      ctx.fillStyle = css(hill);
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 2) {
        const ridge = 0.05 + 0.03 * Math.sin(x * 0.031 + 1.2) + 0.02 * Math.sin(x * 0.083);
        ctx.lineTo(x, hy - ridge * PX);
      }
      ctx.lineTo(W, H);
      ctx.fill();
      const rr = rng(404);
      for (let k = 0; k < 34; k++) {
        const x = rr() * W;
        const base = hy - (0.05 + 0.03 * Math.sin(x * 0.031 + 1.2) + 0.02 * Math.sin(x * 0.083)) * PX + 1;
        const th = (0.07 + rr() * 0.16) * PX;
        ctx.beginPath();
        if (rr() < 0.6) {
          // conifer
          ctx.moveTo(x - th * 0.22, base);
          ctx.lineTo(x, base - th);
          ctx.lineTo(x + th * 0.22, base);
        } else {
          // broadleaf
          ctx.fillRect(x - 0.5, base - th * 0.45, 1, th * 0.45);
          ctx.ellipse(x, base - th * 0.7, th * 0.32, th * 0.3, 0, 0, TAU);
        }
        ctx.fill();
      }
    }

    // --- the measurement: two guides locked at the sun's width. They never
    // move; only the sky behind them does.
    const x1 = cx - w / 2;
    const x2 = cx + w / 2;
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(x1, 10);
    ctx.lineTo(x1, H - 10);
    ctx.moveTo(x2, 10);
    ctx.lineTo(x2, H - 10);
    ctx.stroke();
    ctx.setLineDash([]);
    const ky = cy - (w / 2) * sunNow.squash - 9;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x1, ky - 4);
    ctx.lineTo(x1, ky + 4);
    ctx.moveTo(x2, ky - 4);
    ctx.lineTo(x2, ky + 4);
    ctx.moveTo(x1 + 1, ky);
    ctx.lineTo(x2 - 1, ky);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    for (const [x, d] of [
      [x1 + 1, 1],
      [x2 - 1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x, ky);
      ctx.lineTo(x + 3.5 * d, ky - 2);
      ctx.lineTo(x + 3.5 * d, ky + 2);
      ctx.fill();
    }
    ctx.font = '700 8px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 2;
    ctx.fillText('0.53°', cx, ky - 5);

    // --- camera HUD
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '600 7px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('600mm   f/11   1/4000   ISO 100', 14, 11);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ff4b3a';
    ctx.beginPath();
    ctx.arc(W - 36, 14, 2.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText('LIVE', W - 14, 11);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`SUN ALT ${Math.max(0, a).toFixed(1)}°`, 14, H - 10);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1;
    const m = 8;
    const L = 12;
    ctx.beginPath();
    for (const [x, y, dx, dy] of [
      [m, m, 1, 1],
      [W - m, m, -1, 1],
      [m, H - m, 1, -1],
      [W - m, H - m, -1, -1],
    ]) {
      ctx.moveTo(x, y + L * dy);
      ctx.lineTo(x, y);
      ctx.lineTo(x + L * dx, y);
    }
    ctx.stroke();
    // lens vignette
    const v = ctx.createRadialGradient(cx, H / 2, H * 0.45, cx, H / 2, W * 0.62);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    lcdTex.needsUpdate = true;
  }

  function set(patch) {
    Object.assign(S, patch);
    land.visible = S.view === 0;
    slice.visible = S.view === 1;
    mol.visible = S.view === 2;

    // --- the sun ----------------------------------------------------------
    sunState(S.alt, sunNow);
    const el = disp(sunNow.app);
    dirAt(el, _v);
    sunPivot.position.copy(EYE).addScaledVector(_v, R_SUN);
    sunPivot.lookAt(EYE);
    sun.scale.set(1, sunNow.squash, 1);
    corona.scale.set(1, sunNow.squash, 1);
    skyLight(sunNow.am, sunColLinear);
    // brighter and warmer-looking as it climbs, but never clipped to white
    corona.visible = false; // the glow is in the sky shader now

    // --- sky, far hills, lake, terrain all follow the sun ------------------
    const dayness = smooth(clamp01((sunNow.app - 1) / 10));
    sunU.uCol.value.copy(sunColLinear);
    sunU.uI.value = 1.3 + 1.5 * dayness;
    if (S.view === 1) {
      skyU.uSunPos.value.set(80, EC.y, 0);
      skyU.uSunCol.value.setRGB(1, 0.96, 0.9);
    } else {
      skyU.uSunPos.value.copy(sunPivot.position);
      skyU.uSunCol.value.copy(sunColLinear);
    }
    skyU.uGlow.value = S.ghostOn > 0.5 ? 0.5 : 1;
    skyU.uSpaceSun.value = S.view === 1 ? 1 : 0;
    // at dusk everything on the crest is a silhouette against the glow
    const sil = 0.14 + 0.86 * dayness;
    for (const sm of silhouettes) {
      sm.m.color.copy(sm.base).multiplyScalar(sil);
      sm.m.envMapIntensity = 0.25 + 0.75 * dayness;
    }
    // birds: one crossing per lap, faded in and out at the ends
    {
      const u = S.lap;
      const vis = smooth(clamp01(u / 0.12)) * smooth(clamp01((1 - u) / 0.12));
      birdFlock.visible = land.visible && vis > 0.001;
      birdFlock.position.set(-24 + 48 * u, 4.3 + 0.5 * Math.sin(u * TAU), -11.5);
      for (const b of birds) {
        const f = Math.sin(TAU * (u * 30) + b.userData.ph);
        b.position.copy(b.userData.off);
        b.userData.wl.rotation.z = -0.55 * f;
        b.userData.wr.rotation.z = 0.55 * f;
        b.scale.setScalar(vis);
      }
    }
    skyU.uDay.value = dayness;
    skyU.uSpace.value = S.view === 0 ? 0 : 1;
    skyU.uStars.value = S.view === 2 ? 0.35 : 1;
    farMats[0].color.setRGB(0.1 + 0.02 * dayness, 0.055 + 0.13 * dayness, 0.09 + 0.2 * dayness, THREE.LinearSRGBColorSpace);
    farMats[1].color.setRGB(0.26 - 0.06 * dayness, 0.11 + 0.2 * dayness, 0.13 + 0.34 * dayness, THREE.LinearSRGBColorSpace);
    lakeU.uHor.value.setRGB(0.8 - 0.4 * dayness, 0.34 + 0.2 * dayness, 0.12 + 0.56 * dayness, THREE.LinearSRGBColorSpace);
    lakeU.uTop.value.setRGB(0.03 + 0.05 * dayness, 0.05 + 0.16 * dayness, 0.13 + 0.35 * dayness, THREE.LinearSRGBColorSpace);
    lakeU.uPhase.value = S.flow * TAU;
    // dusk leaves the land dim and warm; daylight opens it up
    const lr = 0.6 + 1.85 * dayness;
    apron.material.color.setRGB(0.012 * lr, 0.02 * lr, 0.012 * lr, THREE.LinearSRGBColorSpace);
    const lg = 1.5 + 1.0 * dayness;
    ground.material.color.setRGB(0.016 * lg * 1.25, 0.022 * lg, 0.012 * lg, THREE.LinearSRGBColorSpace);
    hills.material.color.setRGB(lr * (1.25 - 0.25 * dayness), lr, lr * (0.85 + 0.15 * dayness), THREE.LinearSRGBColorSpace);
    cam.head.rotation.x = el * DEG;

    if (land.visible) drawLcd();

    // --- the real sun + bent path ---------------------------------------
    ghost.visible = S.ghostOn > 0.5;
    ghostNow.el = disp(S.alt);
    dirAt(ghostNow.el, _v2);
    ghost.position.copy(EYE).addScaledVector(_v2, R_SUN);
    ghost.lookAt(EYE);
    if (ghost.visible) {
      // leaves the lens along the APPARENT direction, ends at the TRUE sun
      bentCurve.v0.copy(EYE);
      bentCurve.v1.copy(EYE).addScaledVector(_v, R_SUN * 0.55);
      bentCurve.v2.copy(ghost.position);
      const key = S.alt.toFixed(4);
      if (key !== bentKey) {
        bentKey = key;
        if (bentMesh) {
          land.remove(bentMesh, assumedMesh);
          bentMesh.geometry.dispose();
          assumedMesh.geometry.dispose();
        }
        bentMesh = new THREE.Mesh(new THREE.TubeGeometry(bentCurve, 64, 0.03, 6, false), bentMat);
        bentMesh.renderOrder = 6;
        assumedMesh = segment(EYE, sunPivot.position, 0.014, assumedMat);
        land.add(bentMesh, assumedMesh);
      }
      bentCurve.getPoint(0.6, bentAnchor.position);
      bentAnchor.position.y += 0.1;
    }
    if (bentMesh) {
      bentMesh.visible = ghost.visible;
      assumedMesh.visible = ghost.visible;
    }
    for (let i = 0; i < bentPackets.length; i++) {
      const p = bentPackets[i];
      p.visible = ghost.visible;
      // light travels sun -> lens
      const u = 1 - ((S.flow + i / bentPackets.length) % 1);
      if (ghost.visible) bentCurve.getPoint(u, p.position);
    }

    // --- wedge + dome ----------------------------------------------------
    const wedgeShow = S.wedgeOn > 0.5 || S.domeOn > 0.5;
    wedge.visible = wedgeShow;
    bigScreen.visible = tether.visible = S.lcdOn > 0.5;
    sunPivot.visible = S.domeOn < 0.5; // on the dome step the disc ON the dome is the sun
    for (let i = 0; i < 2; i++) {
      const e = wedgeEdges[i];
      e.visible = S.wedgeOn > 0.5;
      // the two vertical limbs of the drawn disc
      const ang = (el + (i ? 1 : -1) * (SUN_DRAWN / 2) * sunNow.squash) * DEG;
      _v2.set(0, Math.sin(ang), -Math.cos(ang));
      e.position.copy(EYE).addScaledVector(_v2, R_SUN / 2);
      e.quaternion.setFromUnitVectors(UP, _v2);
      e.scale.set(1, R_SUN, 1);
    }
    wedgeAnchor.position.copy(EYE).addScaledVector(_v, R_SUN * 0.16);

    dome.visible = S.domeOn > 0.5;
    domeDisc.visible = dome.visible;
    highRef.visible = dome.visible;
    highWedge.visible = dome.visible;
    {
      // distance along a direction to the flattened dome
      const toDome = (elDeg) => {
        const c = Math.cos(elDeg * DEG);
        const s = Math.sin(elDeg * DEG);
        return 1 / Math.sqrt((c * c) / (DOME_A * DOME_A) + (s * s) / (DOME_B * DOME_B));
      };
      const d = toDome(el);
      domeDisc.position.copy(EYE).addScaledVector(_v, d);
      domeDisc.lookAt(EYE);
      domeDisc.scale.setScalar(d * Math.tan(HALF_DRAWN));
      domeDisc.children[0].material.color.copy(sunColLinear);
      placeCone(wedge, dome.visible ? d : R_SUN, _v);
      const d0 = toDome(disp(0.28));
      dirAt(disp(0.28), _v2);
      lowRef.position.copy(EYE).addScaledVector(_v2, d0);
      lowRef.lookAt(EYE);
      lowRef.scale.setScalar(d0 * Math.tan(HALF_DRAWN));
      lowRef.visible = dome.visible;
      const dh = toDome(HIGH_EL);
      dirAt(HIGH_EL, _v2);
      highRef.position.copy(EYE).addScaledVector(_v2, dh);
      highRef.lookAt(EYE);
      highRef.scale.setScalar(dh * Math.tan(HALF_DRAWN));
      placeCone(highWedge, dh, _v2);
    }

    // --- slice packets -----------------------------------------------------
    for (const p of packets) {
      const bm = p.beam;
      const show = S.view === 1 && !(S.scatterOnly > 0.5 && bm.am === AM_NOON);
      p.mesh.visible = show;
      const u = (S.flow + p.phase) % 1; // along the whole drawn beam
      const s = (u - bm.airFrom) / (1 - bm.airFrom); // along the air part
      const sStar = p.budget / (TAU_PACKET[p.c] * bm.am); // where it gets scattered
      _v.copy(bm.start).lerp(bm.end, u);
      _v.y += p.lane;
      if (s > sStar && sStar < 1) {
        // scattered at sStar, flying off; travel measured in beam lengths
        const hit = bm.airFrom + sStar * (1 - bm.airFrom);
        _v.copy(bm.start).lerp(bm.end, hit);
        _v.y += p.lane;
        const away = (u - hit) * bm.len * 0.9;
        _v.addScaledVector(p.dir, away);
        p.mesh.scale.setScalar(Math.max(0.001, 1 - away / 1.1));
      } else {
        p.mesh.scale.setScalar(1);
      }
      p.mesh.position.copy(_v);
    }

    // --- molecule waves ----------------------------------------------------
    for (const ln of lanes) {
      const kx = TAU / ln.lam;
      const ph = TAU * ln.n * S.wave; // whole cycles per lap
      const pos = ln.geo.attributes.position;
      const arr = pos.array;
      const AMP = 0.26;
      for (let i = 0; i < pos.count; i++) {
        const x = ln.base[i * 3];
        arr[i * 3 + 1] = ln.base[i * 3 + 1] + AMP * Math.sin(kx * x - ph);
      }
      pos.needsUpdate = true;
      // the cloud is pushed by the wave passing through it (x = 0)
      const shake = Math.sin(-ph);
      ln.cloud.position.y = 0.08 * shake;
      ln.molecule.children[0].position.y = 0.025 * shake;
      ln.molecule.children[1].position.y = 0.025 * shake;
      // one ring per period, expanding at the wave's own speed
      const P = ln.rings.length;
      for (let kk = 0; kk < P; kk++) {
        const age = (S.wave * (ln.n / P) + kk / P) % 1; // 0..1 over P periods
        const r = 0.3 + age * P * ln.lam;
        const ring = ln.rings[kk];
        ring.scale.setScalar(r);
        const fade = clamp01(1 - (r - 0.3) / 2.1);
        ring.visible = fade > 0.01;
        ring.material.opacity = ln.ringOp * fade;
      }
    }
  }

  // glows, beams and ghost outlines never hide a callout
  group.traverse((o) => {
    const m = o.material;
    if (m && !Array.isArray(m) && (m.blending === THREE.AdditiveBlending || m.transparent)) o.userData.noOcclude = true;
  });

  set({});

  return {
    group,
    set,
    setLabels: labels.setLabels,
    parts: { bigScreen, land, slice, mol, sun: sunPivot, ghost, cam: cam.rig, camHead: cam.head, dome, wedge, lcd, earth, atmo, treeline },
    // tooling hooks for framing probes
    eye: EYE,
    sunAt: (trueAlt) => {
      const st = sunState(trueAlt, {});
      const el = disp(st.app);
      return { ...st, el, pos: EYE.clone().addScaledVector(dirAt(el, new THREE.Vector3()), R_SUN).toArray() };
    },
    optics: { AM_SET, SUN_SCALE, tau700: TAU_PACKET[0], tau450: TAU_PACKET[2] },
  };
}
