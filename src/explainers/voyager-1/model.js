import * as THREE from 'three';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, lathe, tubeAlong } from '../../framework/geometry.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// "How Voyager 1 still talks to Earth", staged as three sets that share the
// origin (one visible per step; the camera move hides the swap):
//
//   probe  Voyager 1 itself, floating, its 3.7 m dish aimed at a hero-scale
//          Earth (with the Sun beside it). Modes: idle (faint wavefronts),
//          power (one RTG cut open), aim (drift + thruster puff), beam.
//   strip  a long display plinth with the Sun→Voyager distance drawn TO SCALE
//          (objects enlarged): planet orbits, heliopause, light-hour ticks,
//          a 24 h dial, and radio pulses crossing it. Modes: down, trip.
//   dsn    a 70 m Deep Space Network dish catching the beam, with the noisy
//          signal turning into clean bits beside it.
//
// Reference facts (full list with sources in story.js):
//  - Voyager bus: decagonal, 1.78 m across, 0.47 m tall. HGA 3.66 m Cassegrain
//    (subreflector on struts), X-band ~22 W, 160 bit/s, ~0.5° beam.
//  - 3 MHW-RTGs end to end on a boom, each ~0.4 m across the fins x 0.58 m
//    long; 24 PuO2 spheres per heat source; SiGe thermocouples around it.
//  - 13 m magnetometer Astromast (sensors at 7 m and the tip); two 10 m
//    plasma-wave whips; science boom ~2.3 m to the scan platform.
//  - one light-day = 173.1 AU; Neptune 30.1 AU; heliopause crossing 121.6 AU.
//  - DSN 70 m: Cassegrain, f ≈ 27 m (f/D ≈ 0.39), subreflector ~8 m.
//
// Scales (each set self-consistent; sets never on screen together):
//  - probe: 0.42 units per metre. Earth/Sun hero-scaled and pulled in to
//    4 units; ANGLES are exaggerated ~25x uniformly, so the true ratios hold:
//    the beam's half-power width at Earth (1.5 AU) vs the Earth–Sun gap (1 AU)
//    is drawn 0.90 vs 0.60.
//  - strip: 4.80 units = 173 AU, linear. 1 light-hour = 0.2 units.
//  - dsn: 1 unit = 30 m.
//
// Loops (setPhase(u), u 0→1 per lap). Everything advances whole cycles:
//  - Earth spins exactly once per lap.
//  - wavefronts/bit tiles travel the beam once per lap (identical tiles).
//  - RTG heat waves and current dots: 3 cycles per lap (odd — verify samples
//    at 20%/70%, and an even count aliases there).
//  - drift: 0 → 3.2° → thruster puff → back to 0 by u = 0.9, rest to the wrap.
//  - strip dial: whole turns (1 or 2) per lap, pulses hidden at the wrap.
//  - dsn ray packets: 3 laps; waveform scrolls exactly one pattern period.

const ACCENT = 0xe0a84a;
const RADIO = 0x8fd0ff;
const HEAT = 0xff7a2e;
const D2R = Math.PI / 180;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

// ---------------------------------------------------------------------------
// shared bits
// ---------------------------------------------------------------------------

// deterministic RNG — review captures must be byte-stable between runs
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function glowMat(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function emissiveMat(color, intensity = 2.4, base = 0x111111) {
  return new THREE.MeshStandardMaterial({
    color: base,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 0.6,
  });
}

// unit cylinder (height 1 along +Y, centred) stretched between two points
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 10);
const _dir = new THREE.Vector3();
function stretch(mesh, a, b) {
  _dir.subVectors(b, a);
  const len = _dir.length();
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  if (len > 1e-6) mesh.quaternion.setFromUnitVectors(Y_AXIS, _dir.multiplyScalar(1 / len));
  mesh.scale.set(mesh.userData.r ?? 1, Math.max(len, 1e-4), mesh.userData.r ?? 1);
}
function strut(a, b, r, mat) {
  const m = new THREE.Mesh(UNIT_CYL, mat);
  m.userData.r = r;
  m.castShadow = true;
  stretch(m, a, b);
  return m;
}

// cylinder along +Z starting at z=0 (radiusTop at the +Z end)
function zCyl(rTop, rBot, len, mat, seg = 24, open = false) {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, seg, 1, open);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, len / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

// The stage's GTAO depth prepass draws every mesh opaque — a translucent beam
// becomes a dark wedge. Skip transparent meshes during that prepass only
// (same trick as starlink / seasons).
function skipTransparentInPrepass(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.onBeforeRender = function (r, sc, c, geo) {
      if (!sc.overrideMaterial || !this.material.transparent) return;
      this.userData.savedRange = [geo.drawRange.start, geo.drawRange.count];
      geo.setDrawRange(0, 0);
    };
    o.onAfterRender = function (r, sc, c, geo) {
      const d = this.userData.savedRange;
      if (!d) return;
      geo.setDrawRange(d[0], d[1]);
      this.userData.savedRange = null;
    };
  });
}

// Hide/show a set — and keep hidden sets' meshes out of the label occlusion
// raycast (label-layout only checks each mesh's OWN .visible flag).
function showSet(group, on) {
  group.visible = on;
  group.traverse((o) => {
    if (!o.isMesh && !o.isLine && !o.isLineSegments) return;
    if (o.userData.alwaysNoOcclude === undefined) o.userData.alwaysNoOcclude = !!o.userData.noOcclude;
    o.userData.noOcclude = !on || o.userData.alwaysNoOcclude;
  });
}
function noOcclude(obj) {
  obj.traverse((o) => {
    if (o.isMesh || o.isLine) o.userData.noOcclude = true;
  });
  return obj;
}

const frac = (x) => ((x % 1) + 1) % 1;
// 0 at the ends, 1 in the middle — for things that fade in and out of a run
const bell = (f) => Math.sin(Math.PI * clamp01(f));

function earthTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#2a5f9e');
  g.addColorStop(0.5, '#1f4f8f');
  g.addColorStop(1, '#2a5f9e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  const r = rng(7);
  // continents: clusters of soft blobs
  const lands = [
    [90, 80, 60], [130, 160, 40], [250, 70, 70], [270, 150, 45], [380, 90, 80], [420, 175, 35],
  ];
  for (const [cx, cy, s] of lands) {
    for (let i = 0; i < 26; i++) {
      const x = cx + (r() - 0.5) * s * 1.6;
      const y = cy + (r() - 0.5) * s;
      const rad = s * (0.18 + r() * 0.3);
      ctx.fillStyle = r() > 0.35 ? '#4f7a3a' : '#8a7a4e';
      ctx.beginPath();
      ctx.ellipse(x, y, rad, rad * 0.7, r() * 3, 0, TAU);
      ctx.fill();
    }
  }
  // ice caps
  ctx.fillStyle = '#e8eef5';
  ctx.fillRect(0, 0, 512, 14);
  ctx.fillRect(0, 242, 512, 14);
  // cloud streaks
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 60; i++) {
    const y = 20 + r() * 216;
    ctx.beginPath();
    ctx.ellipse(r() * 512, y, 20 + r() * 50, 3 + r() * 5, (r() - 0.5) * 0.4, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeEarth(radius) {
  const mat = new THREE.MeshStandardMaterial({
    map: earthTexture(),
    roughness: 0.7,
    metalness: 0,
    emissive: 0x1b3d6e,
    emissiveIntensity: 0.35,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), mat);
  m.rotation.z = 23.4 * D2R;
  const spin = new THREE.Group();
  spin.add(m);
  // the spin group turns; the tilted mesh rides it
  return { group: spin, mesh: m };
}

// warm-white sun: emissive carries the glow (bloom), no halo sprites (GTAO
// stamps a dark square behind any sprite)
function makeSun(radius) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x221a10,
    emissive: new THREE.Color(1, 0.8, 0.5),
    emissiveIntensity: 3.0,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 40, 28), mat);
}

function recordTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(110, 100, 10, 128, 128, 128);
  g.addColorStop(0, '#f4d27a');
  g.addColorStop(0.6, '#c99a3c');
  g.addColorStop(1, '#8f6a22');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(90,60,15,0.35)';
  for (let r = 18; r < 126; r += 3) {
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, TAU);
    ctx.stroke();
  }
  // the cover's diagrams, engraved: record + stylus (top-left), pulsar map
  // (bottom-left), hydrogen atoms (top-right)
  ctx.strokeStyle = 'rgba(70,45,10,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(80, 80, 26, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(80, 80, 5, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(60, 60);
  ctx.lineTo(98, 70);
  ctx.stroke();
  const pc = [84, 176];
  const r = rng(11);
  for (let i = 0; i < 14; i++) {
    const a = r() * TAU;
    const len = 18 + r() * 34;
    ctx.beginPath();
    ctx.moveTo(pc[0], pc[1]);
    ctx.lineTo(pc[0] + Math.cos(a) * len, pc[1] + Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(170, 76, 7, 0, TAU);
  ctx.arc(196, 76, 7, 0, TAU);
  ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Triangular lattice boom along +Y from 0 to len (Astromast / boom truss).
function lattice(len, r, mat, bay = 0.05, diagonals = false) {
  const g = new THREE.Group();
  const corners = [0, 1, 2].map((k) => {
    const a = (k / 3) * TAU + Math.PI / 2;
    return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
  });
  corners.forEach((c) => {
    g.add(strut(c, c.clone().setY(len), r * 0.16, mat));
  });
  const bays = Math.max(1, Math.floor(len / bay));
  const per = diagonals ? 6 : 3;
  const inst = new THREE.InstancedMesh(UNIT_CYL, mat, bays * per);
  inst.frustumCulled = false;
  inst.castShadow = true;
  const tmp = new THREE.Mesh();
  let n = 0;
  for (let b = 0; b < bays; b++) {
    const y = (b + 0.5) * (len / bays);
    for (let k = 0; k < 3; k++) {
      const a = corners[k].clone().setY(y);
      const c = corners[(k + 1) % 3].clone().setY(y);
      tmp.userData.r = r * 0.09;
      stretch(tmp, a, c);
      tmp.updateMatrix();
      inst.setMatrixAt(n++, tmp.matrix);
      if (diagonals) {
        const d = corners[(k + 1) % 3].clone().setY(y + len / bays);
        stretch(tmp, a, d);
        tmp.updateMatrix();
        inst.setMatrixAt(n++, tmp.matrix);
      }
    }
  }
  g.add(inst);
  return g;
}

// ===========================================================================
// SET 1 — the probe
// ===========================================================================
const S = 0.42; // units per metre
const BUS_R = 0.89 * S;
const BUS_H = 0.47 * S;
const BUS_APO = BUS_R * Math.cos(18 * D2R);
const BUS_SIDE = 2 * BUS_R * Math.sin(18 * D2R);
const DISH_R = 1.83 * S;
const DISH_F = 1.21 * S;
const DISH_Z0 = BUS_H / 2 + 0.07;
const dishZ = (r) => DISH_Z0 + (r * r) / (4 * DISH_F);
const DISH_DEPTH = dishZ(DISH_R) - DISH_Z0;
const SUB_Z = DISH_Z0 + DISH_F * 0.86;
const FEED_TOP = DISH_Z0 + 0.13;

export const CRAFT_POS = new THREE.Vector3(0, 1.75, 0);
const EARTH_DIST = 4.0;
const EARTH_DIR = new THREE.Vector3(1, 0.08, -0.62).normalize();
const ROLL = -20 * D2R;
const SUN_GAP = 0.6; // drawn Earth–Sun gap (angles x25, see header)
const BEAM_R = 0.45; // half-power beam radius at Earth, same exaggeration
const DRIFT = 5 * D2R;
const TRACKER_FACE = 3;
const TRACKER_TILT = -0.15; // tipped slightly toward the dish side

const RTG_L = 0.58 * S;
const RTG_RB = 0.05;
const RTG_RF = 0.088;
const RTG_WEDGE = 110 * D2R;

function buildRTG({ cut, mats }) {
  const g = new THREE.Group();
  const L = RTG_L;
  const prof = [
    [0, -L / 2 - 0.012],
    [0.028, -L / 2 - 0.01],
    [0.045, -L / 2 - 0.003],
    [RTG_RB, -L / 2 + 0.01],
    [RTG_RB, L / 2 - 0.01],
    [0.045, L / 2 + 0.003],
    [0.028, L / 2 + 0.01],
    [0, L / 2 + 0.012],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const full = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), mats.case);
  full.castShadow = true;
  g.add(full);
  const out = { group: g, full, fins: [] };
  // six radiator fins
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU + Math.PI / 6;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.004, L * 0.92, RTG_RF - RTG_RB + 0.004), mats.case);
    fin.position.set(Math.sin(a) * (RTG_RB + RTG_RF) * 0.5, 0, Math.cos(a) * (RTG_RB + RTG_RF) * 0.5);
    fin.rotation.y = a;
    fin.castShadow = true;
    g.add(fin);
    const inWedge = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < RTG_WEDGE / 2;
    out.fins.push({ fin, inWedge });
  }
  // end flanges
  [-1, 1].forEach((s) => {
    const fl = new THREE.Mesh(new THREE.TorusGeometry(RTG_RB, 0.006, 8, 40), mats.flange);
    fl.rotation.x = Math.PI / 2;
    fl.position.y = s * (L / 2 - 0.012);
    g.add(fl);
  });
  if (!cut) return out;

  // --- the cut-away twin (only one RTG gets this) --------------------------
  const cutCase = new THREE.Mesh(
    new THREE.LatheGeometry(prof, 40, RTG_WEDGE / 2, TAU - RTG_WEDGE),
    mats.caseCut,
  );
  cutCase.castShadow = true;
  g.add(cutCase);
  out.cutCase = cutCase;
  const inner = new THREE.Group();
  g.add(inner);
  out.inner = inner;
  // graphite sleeve around the fuel (also cut open)
  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, L * 0.86, 32, 1, true, RTG_WEDGE / 2, TAU - RTG_WEDGE),
    mats.graphite,
  );
  inner.add(sleeve);
  // 24 plutonium-238 oxide spheres: 8 layers of 3
  const fuel = new THREE.Group();
  const pellets = [];
  for (let l = 0; l < 8; l++) {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + l * 0.6;
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 14, 10), mats.fuel);
      p.position.set(Math.sin(a) * 0.011, -0.088 + l * 0.025, Math.cos(a) * 0.011);
      fuel.add(p);
      pellets.push(p);
    }
  }
  inner.add(fuel);
  out.fuel = fuel;
  // SiGe thermocouples: radial legs between hot core and cold case, the two
  // leg types alternating dark / silver
  const rows = 9;
  const around = 14;
  const tc = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0036, 0.008, 0.016), mats.thermo, rows * around);
  const tmp = new THREE.Object3D();
  const col = new THREE.Color();
  let n = 0;
  for (let rI = 0; rI < rows; rI++) {
    for (let k = 0; k < around; k++) {
      const a = (k / around) * TAU;
      tmp.position.set(Math.sin(a) * 0.036, -0.092 + rI * 0.023, Math.cos(a) * 0.036);
      tmp.rotation.set(0, a, 0);
      tmp.updateMatrix();
      tc.setMatrixAt(n, tmp.matrix);
      tc.setColorAt(n, col.setHex((k + rI) % 2 ? 0xb9bec6 : 0x4a4d55));
      n++;
    }
  }
  inner.add(tc);
  out.thermo = tc;
  // heat waves: open shells expanding from the core to the case
  out.waves = [0, 1, 2].map(() => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, L * 0.86, 40, 1, true), glowMat(0xffa04a, 0));
    w.userData.noOcclude = true;
    inner.add(w);
    return w;
  });
  return out;
}

function buildProbe(labels) {
  const set = new THREE.Group();
  set.name = 'probeSet';

  // ---- base attitude: +Z (dish boresight) at Earth, local Y roughly up -----
  const fz = EARTH_DIR.clone();
  const fx = new THREE.Vector3().crossVectors(Y_AXIS, fz).normalize();
  const fy = new THREE.Vector3().crossVectors(fz, fx);
  const qBase = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(fx, fy, fz));
  qBase.multiply(new THREE.Quaternion().setFromAxisAngle(Z_AXIS, ROLL));

  const attitude = new THREE.Group();
  attitude.position.copy(CRAFT_POS);
  attitude.quaternion.copy(qBase);
  set.add(attitude);
  const body = new THREE.Group();
  attitude.add(body);

  // ---- materials ------------------------------------------------------------
  const blanket = materials.polymer(0x17181b);
  blanket.roughness = 0.88;
  const kapton = materials.paintedMetal(0xc08a2c);
  kapton.metalness = 0.65;
  kapton.roughness = 0.38;
  kapton.clearcoat = 0.25;
  const silver = materials.aluminum(0xc3c8cf);
  silver.roughness = 0.55;
  const white = new THREE.MeshPhysicalMaterial({
    color: 0xe7e4dc,
    roughness: 0.6,
    metalness: 0.0,
    clearcoat: 0.08,
    clearcoatRoughness: 0.5,
    side: THREE.DoubleSide,
  });
  const whiteSolid = white.clone();
  whiteSolid.side = THREE.FrontSide;
  const grey = materials.paintedMetal(0x8a8f96);
  grey.roughness = 0.55;
  grey.clearcoat = 0.1;
  const dark = materials.paintedMetal(0x2e3034);
  dark.roughness = 0.6;
  dark.clearcoat = 0.1;
  const fiberglass = materials.polymer(0xd9cfaa);
  fiberglass.roughness = 0.6;

  // ---- bus: ten-sided box ----------------------------------------------------
  const shape = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * TAU;
    const p = [Math.cos(a) * (BUS_R - 0.008), Math.sin(a) * (BUS_R - 0.008)];
    if (k === 0) shape.moveTo(...p);
    else shape.lineTo(...p);
  }
  shape.closePath();
  const busGeo = new THREE.ExtrudeGeometry(shape, {
    depth: BUS_H - 0.016,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    bevelSegments: 2,
    curveSegments: 1,
  });
  busGeo.translate(0, 0, -(BUS_H - 0.016) / 2);
  const bus = new THREE.Mesh(busGeo, blanket);
  bus.castShadow = true;
  body.add(bus);

  // bay faces: kapton, blanket, silver louvers
  const faceKinds = ['gold', 'louver', 'louver', 'black', 'gold', 'gold', 'gold', 'black', 'gold', 'black'];
  const RECORD_FACE = 5; // the bay that faces the hero camera
  const faces = [];
  faceKinds.forEach((kind, i) => {
    const fg = new THREE.Group();
    fg.rotation.z = ((i + 0.5) / 10) * TAU;
    body.add(fg);
    faces.push(fg);
    const panelMat = kind === 'gold' ? kapton : kind === 'louver' ? silver : blanket;
    const panel = beveledBox(0.008, BUS_SIDE * 0.84, BUS_H * 0.74, panelMat, 0.003);
    panel.position.x = BUS_APO + 0.006;
    fg.add(panel);
    if (kind === 'louver') {
      for (let s = 0; s < 7; s++) {
        const slat = beveledBox(0.004, BUS_SIDE * 0.74, 0.012, silver, 0.0015);
        slat.position.set(BUS_APO + 0.013, 0, -BUS_H * 0.3 + s * (BUS_H * 0.6) / 6);
        slat.rotation.y = 0.5;
        fg.add(slat);
      }
    }
  });

  // golden record on the camera-facing bay (its kapton panel shows around it)
  const recMat = new THREE.MeshPhysicalMaterial({ map: recordTexture(), metalness: 0.85, roughness: 0.32 });
  const record = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.004, 48), recMat);
  record.rotation.z = -Math.PI / 2;
  record.position.x = BUS_APO + 0.016;
  faces[RECORD_FACE].add(record);

  // hub up to the dish
  body.add(zCyl(0.07, 0.09, DISH_Z0 - BUS_H / 2 + 0.01, grey, 24));
  body.children[body.children.length - 1].position.z = BUS_H / 2 - 0.005;

  // ---- high-gain antenna ----------------------------------------------------
  const dish = new THREE.Group();
  body.add(dish);
  const prof = [];
  for (let i = 0; i <= 28; i++) {
    const r = (i / 28) * DISH_R;
    prof.push(new THREE.Vector2(r, (r * r) / (4 * DISH_F)));
  }
  const reflGeo = new THREE.LatheGeometry(prof, 96);
  reflGeo.rotateX(Math.PI / 2);
  const reflector = new THREE.Mesh(reflGeo, white);
  reflector.position.z = DISH_Z0;
  reflector.castShadow = true;
  dish.add(reflector);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(DISH_R, 0.01, 8, 120), whiteSolid);
  rim.position.z = DISH_Z0 + DISH_DEPTH;
  dish.add(rim);
  // back ribs
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU;
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const r = 0.1 + (i / 8) * (DISH_R - 0.11);
      pts.push([Math.cos(a) * r, Math.sin(a) * r, dishZ(r) - 0.014]);
    }
    dish.add(tubeAlong(pts, 0.007, grey, { tubularSegments: 24, radialSegments: 6 }));
  }
  // feed horn at the vertex
  const feed = zCyl(0.034, 0.05, FEED_TOP - DISH_Z0, grey, 24);
  feed.position.z = DISH_Z0;
  dish.add(feed);
  // subreflector on four struts
  const subProf = [
    [0, -0.03], [0.05, -0.025], [0.09, -0.012], [0.11, 0], [0.11, 0.012], [0.06, 0.016], [0, 0.017],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const subGeo = new THREE.LatheGeometry(subProf, 48);
  subGeo.rotateX(Math.PI / 2);
  const sub = new THREE.Mesh(subGeo, whiteSolid);
  sub.position.z = SUB_Z;
  sub.castShadow = true;
  dish.add(sub);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + Math.PI / 4;
    const r0 = 0.5 * DISH_R;
    const A = new THREE.Vector3(Math.cos(a) * r0, Math.sin(a) * r0, dishZ(r0));
    const B = new THREE.Vector3(Math.cos(a) * 0.1, Math.sin(a) * 0.1, SUB_Z);
    dish.add(strut(A, B, 0.006, grey));
  }
  // low-gain antenna on the subreflector's back
  const lga = zCyl(0.045, 0.012, 0.05, whiteSolid, 24);
  lga.position.z = SUB_Z + 0.016;
  dish.add(lga);
  // sun sensor on the dish rim (camera side), looking along the boresight
  const SS_A = Math.PI - ROLL + 0.55;
  const sunSensor = new THREE.Group();
  sunSensor.position.set(Math.cos(SS_A) * (DISH_R + 0.035), Math.sin(SS_A) * (DISH_R + 0.035), dishZ(DISH_R) + 0.012);
  const ssBox = beveledBox(0.036, 0.03, 0.03, dark, 0.004);
  sunSensor.add(ssBox);
  const ssLens = zCyl(0.009, 0.009, 0.006, materials.chrome(0x9fb4c8), 16);
  ssLens.position.z = 0.015;
  sunSensor.add(ssLens);
  dish.add(sunSensor);
  dish.add(
    strut(
      new THREE.Vector3(Math.cos(SS_A) * (DISH_R - 0.01), Math.sin(SS_A) * (DISH_R - 0.01), dishZ(DISH_R) - 0.005),
      sunSensor.position,
      0.006,
      grey,
    ),
  );

  // ---- star tracker (an upper bay), looking out sideways at Canopus ---------
  const tracker = new THREE.Group();
  tracker.position.x = BUS_APO + 0.012;
  tracker.rotation.y = TRACKER_TILT;
  faces[TRACKER_FACE].add(tracker);
  const trBase = beveledBox(0.03, 0.05, 0.05, dark, 0.004);
  trBase.position.x = 0.012;
  tracker.add(trBase);
  const trTube = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.07, 20), grey);
  trTube.rotation.z = -Math.PI / 2;
  trTube.position.x = 0.06;
  tracker.add(trTube);
  const trHood = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.03, 20, 1, true), blanket);
  trHood.rotation.z = -Math.PI / 2;
  trHood.position.x = 0.105;
  tracker.add(trHood);
  const trapEye = new THREE.Object3D();
  trapEye.position.x = 0.12;
  tracker.add(trapEye);

  // ---- hydrazine thruster clusters on the underside rim ---------------------
  const nozzleGeo = new THREE.LatheGeometry(
    [[0.004, 0], [0.005, -0.008], [0.008, -0.016], [0.011, -0.022]].map(([r, y]) => new THREE.Vector2(r, y)),
    16,
  );
  nozzleGeo.rotateX(Math.PI / 2); // bell (drawn down -Y) now opens toward -Z
  const thrusters = {};
  [0, 90, 180, 270].forEach((deg) => {
    const a = deg * D2R;
    const c = new THREE.Group();
    c.position.set(Math.cos(a) * (BUS_R - 0.05), Math.sin(a) * (BUS_R - 0.05), -BUS_H / 2 - 0.012);
    const blk = beveledBox(0.05, 0.05, 0.02, grey, 0.004);
    c.add(blk);
    [-1, 0, 1].forEach((s) => {
      const nz = new THREE.Mesh(nozzleGeo, dark);
      nz.position.set(-Math.sin(a) * s * 0.016, Math.cos(a) * s * 0.016, -0.01);
      c.add(nz);
    });
    body.add(c);
    thrusters[deg] = c;
  });
  const plumeGeo = new THREE.ConeGeometry(0.07, 0.38, 20, 1, true);
  plumeGeo.translate(0, -0.19, 0);
  plumeGeo.rotateX(Math.PI / 2); // apex at the nozzle, opening toward -Z... (cone apex is +Y)
  const makePlume = (cluster) => {
    const p = new THREE.Mesh(plumeGeo, glowMat(0xd9ecff, 0));
    p.position.z = -0.03;
    p.userData.noOcclude = true;
    cluster.add(p);
    // a bright core at the nozzle, so the puff reads even when it points at the camera
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), glowMat(0xeaf4ff, 0));
    core.position.z = -0.035;
    core.userData.noOcclude = true;
    cluster.add(core);
    p.userData.core = core;
    return p;
  };
  const plumeFix = makePlume(thrusters[0]); // fires to cancel the drift
  const plumeBrake = makePlume(thrusters[180]); // stops the return swing

  // ---- RTG boom --------------------------------------------------------------
  // fins a shade lighter than the bus blankets so they read against black space
  const rtgCase = materials.paintedMetal(0x51545b);
  rtgCase.roughness = 0.5;
  rtgCase.clearcoat = 0.1;
  const rtgMats = {
    case: rtgCase,
    caseCut: (() => {
      const m = rtgCase.clone();
      m.side = THREE.DoubleSide;
      return m;
    })(),
    flange: grey,
    graphite: (() => {
      const m = materials.polymer(0x1c1c1f);
      m.side = THREE.DoubleSide;
      m.roughness = 0.9;
      return m;
    })(),
    fuel: new THREE.MeshStandardMaterial({ color: 0x3a1204, emissive: HEAT, emissiveIntensity: 2.4, roughness: 0.6 }),
    thermo: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.42 }),
  };
  const rtgHot = rtgCase.clone();
  rtgHot.emissive = new THREE.Color(HEAT);
  rtgHot.emissiveIntensity = 0;
  const rtgHotCut = rtgHot.clone();
  rtgHotCut.side = THREE.DoubleSide;
  const RTG_DIR = new THREE.Vector3(-1, -0.12, -0.28).normalize();
  const rtgRootXY = new THREE.Vector3(RTG_DIR.x, RTG_DIR.y, 0).normalize().multiplyScalar(BUS_R - 0.02);
  const rtgRoot = rtgRootXY.clone().setZ(-0.02);
  const rtgBoomLen = 0.3;
  const rtgBoom = lattice(rtgBoomLen, 0.03, grey, 0.06, true);
  rtgBoom.position.copy(rtgRoot);
  rtgBoom.quaternion.setFromUnitVectors(Y_AXIS, RTG_DIR);
  body.add(rtgBoom);
  const rtgs = [];
  for (let i = 0; i < 3; i++) {
    const r = buildRTG({ cut: i === 2, mats: rtgMats });
    if (i === 2) {
      // the cut generator's case and fins warm visibly as each heat pulse arrives
      r.full.material = rtgHot;
      r.cutCase.material = rtgHotCut;
      r.fins.forEach((f) => (f.fin.material = rtgHot));
    }
    const c = rtgRoot.clone().addScaledVector(RTG_DIR, rtgBoomLen + RTG_L / 2 + 0.014 + i * (RTG_L + 0.028));
    r.group.position.copy(c);
    r.group.quaternion.setFromUnitVectors(Y_AXIS, RTG_DIR);
    r.group.rotateY(-0.12); // turn the cut-away's open wedge toward the step-2 camera
    body.add(r.group);
    rtgs.push(r);
    if (i < 2) {
      const a = c.clone().addScaledVector(RTG_DIR, RTG_L / 2);
      body.add(strut(a, a.clone().addScaledVector(RTG_DIR, 0.028), 0.02, grey));
    } else {
      const a = rtgRoot.clone().addScaledVector(RTG_DIR, rtgBoomLen);
      body.add(strut(a, a.clone().addScaledVector(RTG_DIR, 0.016), 0.022, grey));
    }
  }
  // power cable from the RTGs back to the bus
  const cStart = rtgRoot.clone().addScaledVector(RTG_DIR, rtgBoomLen + 0.004);
  const side = new THREE.Vector3().crossVectors(RTG_DIR, Z_AXIS).normalize().multiplyScalar(0.034);
  const cablePts = [
    cStart.clone().add(side),
    rtgRoot.clone().addScaledVector(RTG_DIR, rtgBoomLen * 0.5).add(side),
    rtgRoot.clone().addScaledVector(RTG_DIR, 0.02).add(side),
    rtgRootXY.clone().multiplyScalar(0.92).setZ(-0.05),
  ].map((v) => v.toArray());
  const cable = tubeAlong(cablePts, 0.006, materials.rubber(0x2a2420), { tubularSegments: 40, radialSegments: 8 });
  body.add(cable);
  const cableCurve = cable.userData.curve;
  const currentDots = [];
  const dotGeo = new THREE.SphereGeometry(0.009, 10, 8);
  for (let i = 0; i < 9; i++) {
    const d = new THREE.Mesh(dotGeo, glowMat(RADIO, 0.95));
    d.userData.noOcclude = true;
    body.add(d);
    currentDots.push(d);
  }

  // ---- science boom + scan platform ------------------------------------------
  const SCI_DIR = new THREE.Vector3(1, -0.1, -0.22).normalize();
  const sciRoot = new THREE.Vector3(SCI_DIR.x, SCI_DIR.y, 0).normalize().multiplyScalar(BUS_R - 0.02).setZ(-0.01);
  const sciLen = 0.92;
  const sciBoom = lattice(sciLen, 0.026, grey, 0.07, true);
  sciBoom.position.copy(sciRoot);
  sciBoom.quaternion.setFromUnitVectors(Y_AXIS, SCI_DIR);
  body.add(sciBoom);
  // instruments riding the boom
  const crs = beveledBox(0.07, 0.06, 0.05, kapton, 0.006);
  crs.position.copy(sciRoot).addScaledVector(SCI_DIR, 0.32).add(new THREE.Vector3(0, 0.05, 0));
  body.add(crs);
  const lecp = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 24), blanket);
  lecp.position.copy(sciRoot).addScaledVector(SCI_DIR, 0.55).add(new THREE.Vector3(0, -0.05, 0));
  body.add(lecp);
  const lecpCap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.008, 24), silver);
  lecpCap.position.copy(lecp.position).add(new THREE.Vector3(0, -0.034, 0));
  body.add(lecpCap);
  const platform = new THREE.Group();
  platform.position.copy(sciRoot).addScaledVector(SCI_DIR, sciLen + 0.06);
  body.add(platform);
  const plat = beveledBox(0.17, 0.08, 0.13, kapton, 0.008);
  platform.add(plat);
  const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 24), blanket);
  nac.position.set(-0.035, -0.12, 0.02);
  platform.add(nac);
  const nacRing = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.005, 8, 24), silver);
  nacRing.rotation.x = Math.PI / 2;
  nacRing.position.set(-0.035, -0.23, 0.02);
  platform.add(nacRing);
  const wac = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 20), blanket);
  wac.position.set(0.02, -0.09, 0.045);
  platform.add(wac);
  const iris = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.12, 32), kapton);
  iris.position.set(0.05, -0.09, -0.04);
  platform.add(iris);
  const irisMouth = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.004, 32), blanket);
  irisMouth.position.set(0.05, -0.152, -0.04);
  platform.add(irisMouth);

  // ---- magnetometer boom: 13 m Astromast --------------------------------------
  const MAG_DIR = new THREE.Vector3(-0.42, 0.88, -0.22).normalize();
  const magLen = 13 * S;
  const magRoot = new THREE.Vector3(MAG_DIR.x, MAG_DIR.y, 0).normalize().multiplyScalar(BUS_R - 0.03).setZ(0.0);
  const canister = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 24), kapton);
  canister.position.copy(magRoot).addScaledVector(MAG_DIR, 0.06);
  canister.quaternion.setFromUnitVectors(Y_AXIS, MAG_DIR);
  body.add(canister);
  const mag = lattice(magLen - 0.12, 0.016, fiberglass, 0.05, false);
  mag.position.copy(magRoot).addScaledVector(MAG_DIR, 0.12);
  mag.quaternion.setFromUnitVectors(Y_AXIS, MAG_DIR);
  body.add(mag);
  [7 * S, magLen].forEach((d) => {
    const sens = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 20), whiteSolid);
    sens.position.copy(magRoot).addScaledVector(MAG_DIR, d);
    sens.quaternion.setFromUnitVectors(Y_AXIS, MAG_DIR);
    body.add(sens);
  });

  // ---- plasma-wave antennas: two 10 m whips in a V ---------------------------
  const whipMat = materials.chrome(0xb8bec6);
  [-1, 1].forEach((s) => {
    const d = new THREE.Vector3(0.42 * s, -0.25, -1).normalize();
    const a = new THREE.Vector3(0.05 * s, -BUS_R * 0.6, -BUS_H / 2);
    body.add(strut(a, a.clone().addScaledVector(d, 10 * S), 0.0035, whipMat));
  });

  // ---- the far end: Earth and Sun (hero scale, see header) -------------------
  const earthPos = CRAFT_POS.clone().addScaledVector(EARTH_DIR, EARTH_DIST);
  const earth = makeEarth(0.075);
  earth.group.position.copy(earthPos);
  set.add(earth.group);
  const sunPos = earthPos.clone().addScaledVector(fy, SUN_GAP);
  const sun = makeSun(0.1);
  sun.position.copy(sunPos);
  set.add(sun);
  // target ring around Earth, beam footprint (both face the craft)
  const faceCraft = (o) => o.lookAt(CRAFT_POS);
  const target = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.004, 8, 64), glowMat(RADIO, 0.8));
  target.position.copy(earthPos);
  faceCraft(target);
  target.userData.noOcclude = true;
  set.add(target);
  const footprint = new THREE.Group();
  footprint.position.copy(earthPos);
  faceCraft(footprint);
  const fpRing = new THREE.Mesh(new THREE.RingGeometry(BEAM_R - 0.012, BEAM_R, 96), glowMat(RADIO, 0.7));
  const fpDisc = new THREE.Mesh(new THREE.CircleGeometry(BEAM_R - 0.012, 96), glowMat(RADIO, 0.08));
  footprint.add(fpRing, fpDisc);
  noOcclude(footprint);
  set.add(footprint);

  // ---- pointing aids (step 3) -------------------------------------------------
  const pointLine = new THREE.Mesh(UNIT_CYL, glowMat(RADIO, 0.8));
  pointLine.userData.r = 0.006;
  pointLine.userData.noOcclude = true;
  stretch(pointLine, new THREE.Vector3(0, 0, FEED_TOP), new THREE.Vector3(0, 0, EARTH_DIST));
  body.add(pointLine);
  const sunLine = new THREE.Mesh(UNIT_CYL, glowMat(0xffd9a0, 0.35));
  sunLine.userData.r = 0.004;
  sunLine.userData.noOcclude = true;
  set.add(sunLine);
  const canopusDir = new THREE.Vector3();
  {
    // Canopus sits where the tracker looks at the base attitude
    const tmpAtt = new THREE.Object3D();
    tmpAtt.position.copy(CRAFT_POS);
    tmpAtt.quaternion.copy(qBase);
    tmpAtt.updateMatrixWorld(true);
    const eye = new THREE.Vector3(0.12, 0, 0);
    const tip = new THREE.Vector3(0.5, 0, 0);
    // tracker frame: face 7 rotation, then tracker yaw
    const fRot = new THREE.Matrix4().makeRotationZ(((TRACKER_FACE + 0.5) / 10) * TAU);
    const tRot = new THREE.Matrix4().makeRotationY(TRACKER_TILT);
    const off = new THREE.Matrix4().makeTranslation(BUS_APO + 0.012, 0, 0);
    const m = new THREE.Matrix4().multiplyMatrices(fRot, off).multiply(tRot);
    eye.applyMatrix4(m).applyMatrix4(tmpAtt.matrixWorld);
    tip.applyMatrix4(m).applyMatrix4(tmpAtt.matrixWorld);
    canopusDir.subVectors(tip, eye).normalize();
  }
  const canopusPos = CRAFT_POS.clone().addScaledVector(canopusDir, 1.75);
  const canopus = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xdfe8ff, emissiveIntensity: 3 }),
  );
  canopus.position.copy(canopusPos);
  set.add(canopus);
  const starLine = new THREE.Mesh(UNIT_CYL, glowMat(0xdfe8ff, 0.3));
  starLine.userData.r = 0.004;
  starLine.userData.noOcclude = true;
  set.add(starLine);

  // ---- the beam (step 4): a cone from the dish, wavefronts, bit tiles -------
  const beamLen = EARTH_DIST - FEED_TOP;
  const beamGeo = new THREE.CylinderGeometry(BEAM_R, 0.02, beamLen, 48, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  beamGeo.translate(0, 0, FEED_TOP + beamLen / 2);
  const beam = new THREE.Mesh(beamGeo, glowMat(RADIO, 0.05));
  beam.userData.noOcclude = true;
  body.add(beam);
  const crestGeo = new THREE.RingGeometry(0.94, 1, 64);
  const crests = [];
  for (let k = 0; k < 8; k++) {
    const c = new THREE.Mesh(crestGeo, glowMat(RADIO, 0));
    c.userData.noOcclude = true;
    body.add(c);
    crests.push(c);
  }
  const BITS = [1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 0, 0, 1, 0, 1];
  const bitOn = new THREE.MeshStandardMaterial({ color: 0x2a1a05, emissive: ACCENT, emissiveIntensity: 2.0 });
  const bitOff = new THREE.MeshStandardMaterial({ color: 0x1a1d22, emissive: 0x2b3a4a, emissiveIntensity: 0.6 });
  const bitTiles = BITS.map((b) => {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.016), b ? bitOn : bitOff);
    body.add(t);
    return t;
  });

  // ---- labels ------------------------------------------------------------------
  const dishAnchor = new THREE.Object3D();
  // on the rim nearest the front (body angle π - ROLL is the base frame's -X)
  dishAnchor.position.set(DISH_R * Math.cos(Math.PI - ROLL), DISH_R * Math.sin(Math.PI - ROLL), dishZ(DISH_R));
  body.add(dishAnchor);
  labels.add('probe', dishAnchor, 'High-gain antenna · 3.7 m', [0, 0, 0], 35, 60);
  labels.add('probe', rtgs[2].group, 'Plutonium power (RTGs)', [0, RTG_L / 2 + 0.015, 0], -40, 55);
  const magAnchor = new THREE.Object3D();
  magAnchor.position.copy(magRoot).addScaledVector(MAG_DIR, 1.4);
  body.add(magAnchor);
  labels.add('probe', magAnchor, 'Magnetometer boom · 13 m', [0, 0, 0], 20, 50);
  labels.add('probe', record, 'Golden Record', [0, 0.004, 0], -25, 55);
  labels.add('probe', earth.group, 'Earth', [0, 0.09, 0], 40, 40);

  const cutR = rtgs[2];
  labels.add('power', cutR.fuel, 'Plutonium-238 fuel', [0, 0.02, 0], 40, 70);
  const tcAnchor = new THREE.Object3D();
  tcAnchor.position.set(Math.sin(0) * 0.036, -0.06, Math.cos(0) * 0.036);
  cutR.inner.add(tcAnchor);
  labels.add('power', tcAnchor, 'Thermocouples', [0, 0, 0], -35, 70);
  const finAnchor = cutR.fins.find((f) => !f.inWedge).fin;
  labels.add('power', finAnchor, 'Cooling fins', [0, 0.06, 0], 30, 60);
  const cableAnchor = new THREE.Object3D();
  cableCurve.getPointAt(0.55, cableAnchor.position);
  body.add(cableAnchor);
  labels.add('power', cableAnchor, 'Power to the bus', [0, 0, 0], -30, 55);

  labels.add('aim', sunSensor, 'Sun sensor', [0, 0.02, 0], 35, 55);
  labels.add('aim', trapEye, 'Star tracker', [0, 0, 0], -30, 55);
  labels.add('aim', thrusters[0], 'Thruster', [0, 0, -0.02], -40, 55);
  labels.add('aim', earth.group, 'Earth', [0, -0.09, 0], -35, 45);
  labels.add('aim', sun, 'Sun', [0, 0.11, 0], 35, 40);
  labels.add('aim', canopus, 'Canopus', [0, 0.04, 0], 30, 40);

  const bitAnchor = new THREE.Object3D();
  bitAnchor.position.set(0, 0, FEED_TOP + 1.35);
  body.add(bitAnchor);
  labels.add('beam', bitAnchor, '160 bits per second', [0, 0, 0], -35, 60);
  // two parallel bars: the beam's width on arrival vs the Earth–Sun gap
  const toCraft = CRAFT_POS.clone().sub(earthPos).normalize();
  const barSide = new THREE.Vector3().crossVectors(fy, toCraft).normalize();
  const compare = new THREE.Group();
  const bar = (a, b, color, r) => {
    const m = new THREE.Mesh(UNIT_CYL, glowMat(color, 0.9));
    m.userData.r = r;
    m.userData.noOcclude = true;
    stretch(m, a, b);
    compare.add(m);
    [a, b].forEach((p) => {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.008, 0.008), glowMat(color, 0.9));
      cap.position.copy(p);
      cap.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), barSide);
      cap.userData.noOcclude = true;
      compare.add(cap);
    });
  };
  const wA = earthPos.clone().addScaledVector(fy, -BEAM_R).addScaledVector(barSide, -0.2);
  const wB = earthPos.clone().addScaledVector(fy, BEAM_R).addScaledVector(barSide, -0.2);
  bar(wA, wB, RADIO, 0.006);
  const gA = earthPos.clone().addScaledVector(barSide, 0.2);
  const gB = sunPos.clone().addScaledVector(barSide, 0.2);
  bar(gA, gB, 0xffd9a0, 0.006);
  set.add(compare);
  const wAnchor = new THREE.Object3D();
  wAnchor.position.copy(wA).lerp(wB, 0.25);
  set.add(wAnchor);
  labels.add('beam', wAnchor, 'Beam width on arrival', [0, 0, 0], -40, 50);
  const gAnchor = new THREE.Object3D();
  gAnchor.position.copy(gA).lerp(gB, 0.5);
  set.add(gAnchor);
  labels.add('beam', gAnchor, 'Earth–Sun gap', [0, 0, 0], 20, 45);
  labels.add('beam', earth.group, 'Earth', [0, 0.09, 0], 40, 40);
  labels.add('beam', sun, 'Sun', [0, 0.11, 0], 35, 40);

  // ---- pose ----------------------------------------------------------------
  let mode = 'idle';
  let reveal = 0;
  const qDrift = new THREE.Quaternion();
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const lockCol = new THREE.Color(ACCENT);
  const offCol = new THREE.Color(RADIO);

  // drift → puff → return with a 2% settle; 0 again by u = 0.9
  function driftAngle(u) {
    // the puff peaks at u = 0.6 so the 60% review capture catches it
    if (u < 0.06) return 0;
    if (u < 0.52) return DRIFT * smooth((u - 0.06) / 0.46);
    if (u < 0.6) return DRIFT;
    if (u < 0.84) return DRIFT * (1 - smooth((u - 0.6) / 0.24));
    if (u < 0.92) return -0.02 * DRIFT * Math.sin(Math.PI * ((u - 0.84) / 0.08));
    return 0;
  }

  function applyVisibility() {
    const power = mode === 'power';
    const aim = mode === 'aim';
    const beamOn = mode === 'beam';
    const cutOpen = reveal > 0.5;
    rtgs.forEach((r) => {
      if (r.cutCase) {
        r.full.visible = !cutOpen;
        r.cutCase.visible = cutOpen;
        r.inner.visible = cutOpen;
        r.fins.forEach((f) => (f.fin.visible = !(cutOpen && f.inWedge)));
      }
    });
    currentDots.forEach((d) => (d.visible = power));
    pointLine.visible = aim;
    sunLine.visible = aim;
    starLine.visible = aim;
    canopus.visible = aim;
    target.visible = aim;
    plumeFix.visible = plumeBrake.visible = aim;
    plumeFix.userData.core.visible = plumeBrake.userData.core.visible = aim;
    beam.visible = beamOn;
    footprint.visible = beamOn;
    compare.visible = beamOn;
    bitTiles.forEach((t) => (t.visible = beamOn));
    crests.forEach((c) => (c.visible = beamOn || mode === 'idle'));
  }

  return {
    group: set,
    parts: { attitude, body, rtgs, dish, earth: earth.group, sun, beam, crests, bitTiles, plumeFix, plumeBrake },
    set({ mode: m = 'idle', reveal: r = 0 } = {}) {
      mode = m;
      reveal = r;
      applyVisibility();
    },
    phase(u) {
      earth.group.rotation.y = u * TAU;

      // attitude drift (only the aiming step drifts; everything else is rock steady)
      const th = mode === 'aim' ? driftAngle(u) : 0;
      qDrift.setFromAxisAngle(Y_AXIS, th);
      attitude.quaternion.copy(qBase).multiply(qDrift);
      attitude.updateMatrixWorld(true);
      const lock = clamp01(1 - Math.abs(th) / (0.25 * DRIFT));
      pointLine.material.color.copy(offCol).lerp(lockCol, lock);
      pointLine.material.opacity = 0.45 + 0.4 * lock;
      target.material.color.copy(offCol).lerp(lockCol, lock);
      target.scale.setScalar(1 + 0.12 * (1 - lock));
      const puff = bell((u - 0.55) / 0.1);
      const brake = bell((u - 0.79) / 0.06);
      plumeFix.material.opacity = 0.85 * puff;
      plumeFix.scale.setScalar(0.6 + 0.4 * puff);
      plumeFix.userData.core.material.opacity = 0.95 * puff;
      plumeBrake.material.opacity = 0.7 * brake;
      plumeBrake.scale.setScalar(0.5 + 0.4 * brake);
      plumeBrake.userData.core.material.opacity = 0.8 * brake;
      // guide lines from the sensors to their targets
      sunSensor.getWorldPosition(_a);
      stretch(sunLine, _a, sunPos);
      trapEye.getWorldPosition(_b);
      stretch(starLine, _b, canopusPos);

      // RTG: heat waves (3 per lap), fuel shimmer, current to the bus (3 laps)
      const cut = rtgs[2];
      cut.waves.forEach((w, j) => {
        const f = frac(u * 3 + j / 3);
        const rr = 0.027 + f * 0.022;
        w.scale.set(rr, 1, rr);
        w.material.opacity = 0.7 * bell(f);
      });
      // each pulse reaches the case at f = 1 (the wrap of its own cycle)
      let atCase = 0;
      for (let j = 0; j < 3; j++) {
        const f = frac(u * 3 + j / 3);
        atCase = Math.max(atCase, Math.exp(-(((f > 0.5 ? f - 1 : f) / 0.12) ** 2)));
      }
      rtgHot.emissiveIntensity = rtgHotCut.emissiveIntensity = 0.08 * atCase;
      rtgMats.fuel.emissiveIntensity = 2.3 + 0.18 * Math.sin(u * TAU * 3);
      currentDots.forEach((d, i) => {
        cableCurve.getPointAt(frac(u * 3 + i / currentDots.length), d.position);
      });

      // beam: wavefronts and bit tiles travel the beam once per lap
      const crestAmp = mode === 'idle' ? 0.14 : 0.45;
      crests.forEach((c, k) => {
        const f = frac(u + k / crests.length);
        const z = FEED_TOP + f * beamLen;
        const rad = 0.02 + (BEAM_R - 0.02) * f;
        c.position.set(0, 0, z);
        c.scale.setScalar(rad);
        c.material.opacity = crestAmp * win(f, 0, 0.06) * (1 - win(f, 0.88, 1));
      });
      bitTiles.forEach((t, i) => {
        const f = frac(u + i / bitTiles.length);
        t.position.set(0, 0, FEED_TOP + 0.05 + f * (beamLen - 0.4));
        const s = win(f, 0, 0.04) * (1 - win(f, 0.85, 1));
        t.scale.setScalar(Math.max(0.001, s));
      });
    },
  };
}

// ===========================================================================
// SET 2 — the distance strip (to scale)
// ===========================================================================
const STRIP_H = 0.2;
const AU = 4.8 / 173.1; // units per AU — one light-day spans the strip
const SUN_X = -2.45;
const xAU = (au) => SUN_X + au * AU;
const LIGHT_HOUR_AU = 173.1 / 24;
const EARTH_X = SUN_X + 0.085; // Earth's orbit (1 AU = 0.028) is drawn wider so it clears the Sun
const VOY_X = xAU(173.1);
const NEP_X = xAU(30.07);
const HELIO_X = xAU(121.6);
const TRACK_Y = STRIP_H + 0.12;
const TRACK_Z = 0.18;

function miniVoyager(white, dark, grey) {
  const g = new THREE.Group();
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), dark);
  bus.rotation.z = Math.PI / 2;
  g.add(bus);
  const prof = [];
  for (let i = 0; i <= 10; i++) {
    const r = (i / 10) * 0.11;
    prof.push(new THREE.Vector2(r, (r * r) / (4 * 0.075)));
  }
  const geo = new THREE.LatheGeometry(prof, 40);
  geo.rotateZ(Math.PI / 2); // opens toward -X... (lathe axis Y -> -X)
  const dish = new THREE.Mesh(geo, white);
  dish.position.x = -0.025;
  g.add(dish);
  const boom = new THREE.Mesh(UNIT_CYL, grey);
  boom.userData.r = 0.004;
  stretch(boom, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.02, -0.04, 0.16));
  g.add(boom);
  const boom2 = new THREE.Mesh(UNIT_CYL, grey);
  boom2.userData.r = 0.004;
  stretch(boom2, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.02, -0.03, -0.14));
  g.add(boom2);
  const mag = new THREE.Mesh(UNIT_CYL, grey);
  mag.userData.r = 0.002;
  stretch(mag, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.05, 0.3, -0.06));
  g.add(mag);
  return g;
}

function miniDSN(white, concrete, grey) {
  const g = new THREE.Group();
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 24), concrete);
  ped.position.y = 0.04;
  g.add(ped);
  const yoke = beveledBox(0.08, 0.08, 0.05, grey, 0.006);
  yoke.position.y = 0.11;
  g.add(yoke);
  const prof = [];
  for (let i = 0; i <= 12; i++) {
    const r = (i / 12) * 0.15;
    prof.push(new THREE.Vector2(r, (r * r) / (4 * 0.06)));
  }
  const geo = new THREE.LatheGeometry(prof, 48);
  const dish = new THREE.Mesh(geo, white);
  const tilt = new THREE.Group();
  tilt.position.y = 0.15;
  tilt.rotation.z = -55 * D2R; // boresight tipped toward +X (Voyager's end)
  tilt.add(dish);
  const sub = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 10), white);
  sub.position.y = 0.075;
  tilt.add(sub);
  g.add(tilt);
  g.userData.mouth = new THREE.Vector3(0.09, 0.2, 0);
  return g;
}

function buildStrip(labels) {
  const set = new THREE.Group();
  set.name = 'stripSet';
  const plinth = studioPlinth({ w: 5.7, d: 1.15, h: STRIP_H });
  plinth.position.x = 0.0;
  set.add(plinth);

  const white = new THREE.MeshPhysicalMaterial({ color: 0xe7e4dc, roughness: 0.6, metalness: 0, side: THREE.DoubleSide });
  const dark = materials.paintedMetal(0x2e3034);
  dark.clearcoat = 0.1;
  const grey = materials.paintedMetal(0x8a8f96);
  grey.clearcoat = 0.1;
  const concrete = materials.polymer(0x9a968e);

  // Sun and Earth
  const sun = makeSun(0.055);
  sun.position.set(SUN_X, TRACK_Y, 0);
  set.add(sun);
  const earth = makeEarth(0.028);
  earth.group.position.set(EARTH_X, TRACK_Y, TRACK_Z * 0.5);
  set.add(earth.group);

  // planet orbits as arcs lying on the plinth, centred on the Sun
  const planets = [
    ['Jupiter', 5.2, 0xd9b48a, 0.026],
    ['Saturn', 9.54, 0xe6d3a0, 0.022],
    ['Uranus', 19.2, 0x9ad6e0, 0.017],
    ['Neptune', 30.07, 0x5a7ee0, 0.017],
  ];
  const orbitMat = glowMat(0x9aa8bf, 0.35);
  let neptune = null;
  let neptuneArc = null;
  planets.forEach(([name, au, color, rad]) => {
    const R = au * AU;
    const span = Math.min(1.2, (0.5 / R) * 1.0);
    const arc = new THREE.Mesh(new THREE.TorusGeometry(R, 0.0035, 6, 96, span * 2), name === 'Neptune' ? glowMat(0x9aa8bf, 0.35) : orbitMat);
    arc.rotation.x = Math.PI / 2;
    arc.rotation.z = -span;
    arc.position.set(SUN_X, STRIP_H + 0.004, 0);
    arc.userData.noOcclude = true;
    set.add(arc);
    const p = new THREE.Mesh(
      new THREE.SphereGeometry(rad, 24, 16),
      new THREE.MeshStandardMaterial({ color, roughness: 0.6, emissive: color, emissiveIntensity: 0.25 }),
    );
    const a = -0.42 * Math.min(span, 0.9);
    p.position.set(SUN_X + Math.cos(a) * R, STRIP_H + rad + 0.01, Math.sin(a) * R);
    set.add(p);
    if (name === 'Neptune') {
      neptune = p;
      neptuneArc = arc;
    }
  });

  // heliopause: a faint curved curtain where the Sun's wind gives out
  const hR = 121.6 * AU;
  const hSpan = 0.16;
  const helioGeo = new THREE.CylinderGeometry(hR, hR, 0.5, 48, 1, true, Math.PI / 2 - hSpan, hSpan * 2);
  const helio = new THREE.Mesh(helioGeo, glowMat(0x7fb6ff, 0.1));
  helio.position.set(SUN_X, STRIP_H + 0.25, 0);
  helio.userData.noOcclude = true;
  set.add(helio);
  const helioEdge = new THREE.Mesh(new THREE.TorusGeometry(hR, 0.004, 6, 64, hSpan * 2), glowMat(0x7fb6ff, 0.6));
  helioEdge.rotation.x = Math.PI / 2;
  helioEdge.rotation.z = -hSpan;
  helioEdge.position.set(SUN_X, STRIP_H + 0.004, 0);
  set.add(helioEdge);

  // Voyager and the DSN, miniature
  const voy = miniVoyager(white, dark, grey);
  voy.position.set(VOY_X, TRACK_Y, TRACK_Z * 0.5);
  set.add(voy);
  const voyStand = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, TRACK_Y - STRIP_H, 8), grey);
  voyStand.position.set(VOY_X, (TRACK_Y + STRIP_H) / 2, TRACK_Z * 0.5);
  set.add(voyStand);
  const dsn = miniDSN(white, concrete, grey);
  dsn.position.set(SUN_X - 0.02, STRIP_H, -0.34);
  set.add(dsn);

  // light-hour ticks along the front edge
  const tickMat = glowMat(0xc9d2e0, 0.5);
  const tickMajor = glowMat(ACCENT, 0.85);
  for (let h = 0; h <= 24; h++) {
    const x = xAU(1 + h * LIGHT_HOUR_AU);
    const major = h % 6 === 0;
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.003, major ? 0.1 : 0.05), major ? tickMajor : tickMat);
    t.position.set(Math.min(x, VOY_X), STRIP_H + 0.002, 0.5 - (major ? 0.05 : 0.025));
    set.add(t);
  }
  const ruler = new THREE.Mesh(new THREE.BoxGeometry(VOY_X - EARTH_X, 0.002, 0.004), tickMat);
  ruler.position.set((VOY_X + EARTH_X) / 2, STRIP_H + 0.002, 0.5);
  set.add(ruler);

  // the track the pulses ride
  const track = new THREE.Mesh(UNIT_CYL, glowMat(RADIO, 0.18));
  track.userData.r = 0.0025;
  stretch(track, new THREE.Vector3(EARTH_X, TRACK_Y, TRACK_Z), new THREE.Vector3(VOY_X, TRACK_Y, TRACK_Z));
  track.userData.noOcclude = true;
  set.add(track);

  // pulses: a bead with a short tail
  function makePulse(color) {
    const g = new THREE.Group();
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 16), emissiveMat(color, 3.0));
    g.add(bead);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.002, 0.7, 16, 1, true), glowMat(color, 0.5));
    tail.rotation.z = Math.PI / 2;
    tail.position.x = 0.35;
    tail.userData.noOcclude = true;
    g.add(tail);
    g.userData.tail = tail;
    set.add(g);
    return g;
  }
  const down = makePulse(RADIO);
  const up = makePulse(ACCENT);

  // flashes at the two ends
  const flashGeo = new THREE.SphereGeometry(1, 24, 16);
  const voyFlash = new THREE.Mesh(flashGeo, glowMat(RADIO, 0));
  voyFlash.position.set(VOY_X - 0.03, TRACK_Y, TRACK_Z * 0.5);
  voyFlash.userData.noOcclude = true;
  set.add(voyFlash);
  const earthFlash = new THREE.Mesh(flashGeo, glowMat(RADIO, 0));
  earthFlash.position.set(EARTH_X, TRACK_Y, TRACK_Z * 0.5);
  earthFlash.userData.noOcclude = true;
  set.add(earthFlash);
  const dsnBeam = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 24, 1, true), glowMat(ACCENT, 0));
  dsnBeam.geometry.translate(0, -0.25, 0);
  dsnBeam.position.set(SUN_X + 0.08, STRIP_H + 0.22, -0.34);
  dsnBeam.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(EARTH_X + 0.3, TRACK_Y, TRACK_Z).sub(dsnBeam.position).normalize(),
  );
  dsnBeam.userData.noOcclude = true;
  set.add(dsnBeam);

  // the 24-hour dial
  const dial = new THREE.Group();
  dial.position.set(-0.35, STRIP_H + 0.62, -0.32);
  // the dial turns to face whichever strip camera is in use (set per mode below)
  set.add(dial);
  const DIAL_R = 0.3;
  const dialFace = new THREE.Mesh(new THREE.CylinderGeometry(DIAL_R, DIAL_R, 0.03, 64), materials.paintedMetal(0x1c1e22));
  dialFace.material.clearcoat = 0.3;
  dialFace.rotation.x = Math.PI / 2;
  dial.add(dialFace);
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(DIAL_R, 0.012, 10, 72), materials.chrome(0xc7cdd6));
  dial.add(bezel);
  for (let h = 0; h < 24; h++) {
    const a = (h / 24) * TAU;
    const major = h % 6 === 0;
    const tk = new THREE.Mesh(new THREE.BoxGeometry(major ? 0.014 : 0.007, major ? 0.06 : 0.03, 0.004), major ? tickMajor : tickMat);
    const rr = DIAL_R - (major ? 0.05 : 0.035);
    tk.position.set(Math.sin(a) * rr, Math.cos(a) * rr, 0.017);
    tk.rotation.z = -a;
    dial.add(tk);
  }
  const hand = new THREE.Group();
  hand.position.z = 0.022;
  dial.add(hand);
  const handBar = new THREE.Mesh(new THREE.BoxGeometry(0.014, DIAL_R * 0.82, 0.006), emissiveMat(ACCENT, 1.6, 0x3a2a08));
  handBar.position.y = DIAL_R * 0.41;
  hand.add(handBar);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 24), materials.chrome(0xc7cdd6));
  hub.rotation.x = Math.PI / 2;
  hub.position.z = 0.024;
  dial.add(hub);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62 - DIAL_R, 12), grey);
  post.position.set(-0.35, STRIP_H + (0.62 - DIAL_R) / 2, -0.32);
  set.add(post);
  // day lamps under the dial (round trip)
  const lamps = [-1, 1].map((s) => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 14), emissiveMat(ACCENT, 0.1, 0x2a2010));
    l.position.set(s * 0.1, -DIAL_R - 0.08, 0.0);
    dial.add(l);
    return l;
  });

  // labels
  labels.add('strip', sun, 'Sun', [0, 0.06, 0], 50, 45);
  labels.add('strip', earth.group, 'Earth', [0, 0.03, 0], -50, 45);
  labels.add('strip', neptune, 'Neptune · 4 light-hours out', [0, 0.02, 0], 55, 60);
  const helioAnchor = new THREE.Object3D();
  helioAnchor.position.set(HELIO_X, STRIP_H + 0.42, 0);
  set.add(helioAnchor);
  labels.add('strip', helioAnchor, 'Heliopause · 121 AU', [0, 0, 0], 45, 45);
  labels.add('strip', voy, 'Voyager 1 · 24 light-hours', [0, 0.05, 0], 40, 50);
  labels.add('strip', dial, 'Hours in transit', [DIAL_R * 0.7, DIAL_R * 0.7, 0.02], 30, 40);
  const tickAnchor = new THREE.Object3D();
  tickAnchor.position.set(xAU(1 + 18 * LIGHT_HOUR_AU), STRIP_H + 0.004, 0.5);
  set.add(tickAnchor);
  labels.add('strip', tickAnchor, 'Each tick: one light-hour', [0, 0, 0], -60, 50);

  labels.add('trip', dsn, 'Deep Space Network · ~20 kW', [0, 0.24, 0], 55, 55);
  const upAnchor = new THREE.Object3D();
  upAnchor.position.set(-0.6, TRACK_Y, TRACK_Z);
  set.add(upAnchor);
  labels.add('trip', upAnchor, 'Command · 16 bits per second', [0, 0, 0], 40, 60);
  labels.add('trip', voy, 'Voyager 1', [0, 0.05, 0], 40, 45);
  labels.add('trip', lamps[1], 'Two days, round trip', [0, -0.02, 0], -30, 45);

  let mode = 'down';
  const pulseAt = (p, x0, x1, s, dirSign) => {
    p.visible = s > 0 && s < 1;
    p.position.set(x0 + (x1 - x0) * clamp01(s), TRACK_Y, TRACK_Z);
    // tail trails behind the direction of travel
    p.userData.tail.position.x = 0.35 * dirSign;
    p.userData.tail.rotation.z = dirSign > 0 ? Math.PI / 2 : -Math.PI / 2;
  };
  const flash = (m, k, base = 0.06) => {
    m.material.opacity = 0.6 * k;
    m.scale.setScalar(base + 0.12 * k);
    m.visible = k > 0.002;
  };

  return {
    group: set,
    parts: { down, up, hand, dial, voy, dsn },
    set({ mode: m = 'down' } = {}) {
      mode = m;
      // one-way step is shot from the Sun end (front-left), round trip from the
      // Voyager end (front-right): face the dial at each
      dial.rotation.y = mode === 'trip' ? 0.7 : -0.95;
    },
    phase(u) {
      earth.group.rotation.y = u * TAU;
      if (mode === 'trip') {
        // up 0→0.45, down 0.45→0.9; the dial makes two whole turns
        const t = clamp01(u / 0.9);
        hand.rotation.z = -2 * TAU * t;
        pulseAt(up, EARTH_X, VOY_X, u / 0.45, -1);
        pulseAt(down, VOY_X, EARTH_X, (u - 0.45) / 0.45, 1);
        flash(voyFlash, Math.max(bell((u - 0.43) / 0.08), 0), 0.05);
        flash(earthFlash, bell((u - 0.88) / 0.08), 0.05);
        dsnBeam.material.opacity = 0.5 * Math.max(win(u, 0.95, 1), 1 - win(u, 0, 0.06));
        dsnBeam.visible = true;
        const fade = 1 - win(u, 0.94, 1);
        lamps.forEach((l) => (l.visible = true));
        lamps[0].material.emissiveIntensity = 0.1 + 2.6 * win(u, 0.43, 0.47) * fade;
        lamps[1].material.emissiveIntensity = 0.1 + 2.6 * win(u, 0.88, 0.92) * fade;
        neptuneArc.material.opacity = 0.35;
      } else {
        const t = clamp01(u / 0.85);
        hand.rotation.z = -TAU * t;
        up.visible = false;
        pulseAt(down, VOY_X, EARTH_X, t < 1 ? t : 1, 1);
        // launch flash rises before the wrap and decays after it
        flash(voyFlash, Math.max(win(u, 0.95, 1), 1 - win(u, 0, 0.06)), 0.05);
        flash(earthFlash, bell((u - 0.84) / 0.14), 0.05);
        dsnBeam.visible = false;
        lamps.forEach((l) => (l.visible = false));
        // Neptune's orbit lights up as the pulse crosses it (hour 20)
        const px = VOY_X + (EARTH_X - VOY_X) * t;
        neptuneArc.material.opacity = 0.35 + 0.6 * Math.exp(-(((px - NEP_X) / 0.12) ** 2)) * (t < 1 ? 1 : 0);
      }
    },
  };
}

// ===========================================================================
// SET 3 — a 70 m Deep Space Network antenna
// ===========================================================================
const DSN_R = 35 / 30; // 1 unit = 30 m
const DSN_F = 27 / 30;
const dsnZ = (r) => (r * r) / (4 * DSN_F);
const DSN_EL_Y = 1.32; // elevation axis height (above y=0)
const DSN_EL = 38 * D2R; // elevation angle
const DSN_POS = new THREE.Vector3(-0.35, 0, 0);
const DSN_AZ = -0.55;

function buildDSN(labels) {
  const set = new THREE.Group();
  set.name = 'dsnSet';
  const PAD_H = 0.16;
  const pad = studioPlinth({ w: 3.6, d: 2.4, h: PAD_H });
  set.add(pad);

  const concrete = materials.polymer(0xa8a39a);
  concrete.roughness = 0.92;
  const white = new THREE.MeshPhysicalMaterial({
    color: 0xe9e7e1,
    roughness: 0.55,
    metalness: 0.05,
    clearcoat: 0.1,
    clearcoatRoughness: 0.5,
    side: THREE.DoubleSide,
  });
  const whiteSolid = white.clone();
  whiteSolid.side = THREE.FrontSide;
  const steel = materials.paintedMetal(0xd6d6d2);
  steel.roughness = 0.6;
  steel.clearcoat = 0.1;
  const darkSteel = materials.paintedMetal(0x6b6f75);
  darkSteel.roughness = 0.6;
  darkSteel.clearcoat = 0.1;

  const ant = new THREE.Group();
  ant.position.copy(DSN_POS);
  ant.position.y = PAD_H;
  set.add(ant);

  // concrete pedestal
  const ped = lathe(
    [[0.5, 0], [0.5, 0.06], [0.42, 0.1], [0.4, 0.5], [0.44, 0.52], [0.44, 0.56], [0, 0.56]],
    concrete,
    48,
  );
  ant.add(ped);
  // alidade: turns in azimuth
  const az = new THREE.Group();
  az.position.y = 0.56;
  az.rotation.y = DSN_AZ;
  ant.add(az);
  const deck = beveledBox(1.3, 0.06, 0.7, darkSteel, 0.02);
  deck.position.y = 0.03;
  az.add(deck);
  const elY = DSN_EL_Y - 0.56;
  [-1, 1].forEach((s) => {
    // two A-frame towers carrying the elevation bearings
    const x = s * 0.56;
    const top = new THREE.Vector3(x, elY, 0);
    [[-0.3], [0.3]].forEach(([zz]) => {
      az.add(strut(new THREE.Vector3(x, 0.06, zz), top, 0.03, steel));
    });
    az.add(strut(new THREE.Vector3(x, 0.06, 0), top, 0.024, steel));
    for (let k = 1; k < 4; k++) {
      const y = 0.06 + (elY - 0.06) * (k / 4);
      const w = 0.3 * (1 - k / 4);
      az.add(strut(new THREE.Vector3(x, y, -w), new THREE.Vector3(x, y, w), 0.012, steel));
    }
    const bearing = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 24), darkSteel);
    bearing.rotation.z = Math.PI / 2;
    bearing.position.copy(top);
    az.add(bearing);
  });
  // elevation structure: the dish pivots on the bearings
  const el = new THREE.Group();
  el.position.y = elY;
  el.rotation.x = Math.PI / 2 - DSN_EL; // local +Y (boresight) tips toward +Z, the camera side
  az.add(el);
  // in `el`, the dish axis is +Y; vertex sits a little in front of the pivot
  const V0 = 0.22;
  const prof = [];
  for (let i = 0; i <= 32; i++) {
    const r = (i / 32) * DSN_R;
    prof.push(new THREE.Vector2(r, V0 + dsnZ(r)));
  }
  const refl = new THREE.Mesh(new THREE.LatheGeometry(prof, 128), white);
  refl.castShadow = true;
  el.add(refl);
  // panel seams: rings + radial lines as thin grey lines on the surface
  const seamMat = new THREE.LineBasicMaterial({ color: 0xa4a7ab, transparent: true, opacity: 0.6 });
  for (let k = 1; k <= 5; k++) {
    const r = (k / 6) * DSN_R;
    const pts = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * TAU;
      pts.push(new THREE.Vector3(Math.cos(a) * r, V0 + dsnZ(r) + 0.003, Math.sin(a) * r));
    }
    el.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), seamMat));
  }
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * TAU;
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const r = 0.2 * DSN_R + (i / 12) * 0.8 * DSN_R;
      pts.push(new THREE.Vector3(Math.cos(a) * r, V0 + dsnZ(r) + 0.003, Math.sin(a) * r));
    }
    el.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), seamMat));
  }
  const rim = new THREE.Mesh(new THREE.TorusGeometry(DSN_R, 0.014, 8, 128), whiteSolid);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = V0 + dsnZ(DSN_R);
  el.add(rim);
  // backing structure: a cone of trusses behind the reflector
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU;
    const outer = new THREE.Vector3(Math.cos(a) * DSN_R * 0.97, V0 + dsnZ(DSN_R * 0.97) - 0.02, Math.sin(a) * DSN_R * 0.97);
    const hubP = new THREE.Vector3(Math.cos(a) * 0.18, V0 - 0.18, Math.sin(a) * 0.18);
    el.add(strut(outer, hubP, 0.012, darkSteel));
  }
  const hub = lathe([[0.26, -0.05], [0.26, 0.2], [0.2, 0.24], [0, 0.24]], darkSteel, 32);
  hub.position.y = V0 - 0.24;
  el.add(hub);
  // the elevation wheel segments on each side
  [-1, 1].forEach((s) => {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.03, 8, 40, 1.4), darkSteel);
    wheel.rotation.y = Math.PI / 2;
    wheel.rotation.z = -0.2;
    wheel.position.set(s * 0.5, 0, 0);
    el.add(wheel);
  });
  // feed cone (holds the cooled receivers) at the vertex
  const feedCone = lathe([[0.16, 0], [0.15, 0.06], [0.085, 0.34], [0.07, 0.36], [0, 0.37]], whiteSolid, 32);
  feedCone.position.y = V0 + 0.0;
  el.add(feedCone);
  const feedTop = new THREE.Vector3(0, V0 + 0.37, 0);
  // quadripod + subreflector
  const SUB_Y = V0 + DSN_F * 0.86;
  const subProf = [[0, -0.05], [0.08, -0.04], [0.15, -0.02], [0.18, 0], [0.18, 0.03], [0, 0.04]];
  const subR = lathe(subProf, whiteSolid, 40);
  subR.position.y = SUB_Y;
  el.add(subR);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + Math.PI / 4;
    const r0 = 0.62 * DSN_R;
    el.add(
      strut(
        new THREE.Vector3(Math.cos(a) * r0, V0 + dsnZ(r0), Math.sin(a) * r0),
        new THREE.Vector3(Math.cos(a) * 0.12, SUB_Y + 0.02, Math.sin(a) * 0.12),
        0.016,
        steel,
      ),
    );
  }
  const apex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.1, 20), steel);
  apex.position.y = SUB_Y + 0.08;
  el.add(apex);

  // ---- incoming signal: rays from the sky → reflector → subreflector → feed --
  const rayMat = new THREE.LineBasicMaterial({ color: RADIO, transparent: true, opacity: 0.22, depthWrite: false });
  const rays = [];
  const NR = 10;
  for (let i = 0; i < NR; i++) {
    const a = (i / NR) * TAU + 0.3;
    const r = DSN_R * (0.45 + 0.4 * ((i * 7) % 3) / 2);
    const P1 = new THREE.Vector3(Math.cos(a) * r, V0 + dsnZ(r), Math.sin(a) * r);
    const P0 = P1.clone().setY(P1.y + 1.7);
    const P2 = new THREE.Vector3(Math.cos(a) * 0.12, SUB_Y - 0.03, Math.sin(a) * 0.12);
    const P3 = feedTop.clone();
    const pts = [P0, P1, P2, P3];
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), rayMat);
    line.userData.noOcclude = true;
    el.add(line);
    const lens = [P0.distanceTo(P1), P1.distanceTo(P2), P2.distanceTo(P3)];
    const total = lens[0] + lens[1] + lens[2];
    const packet = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), glowMat(RADIO, 0.95));
    packet.userData.noOcclude = true;
    el.add(packet);
    rays.push({ pts, lens, total, packet, off: i / NR });
  }

  // ---- noisy signal → clean bits, floating beside the dish ------------------
  const W_X0 = 0.95;
  const W_X1 = 1.95;
  const W_Y = 1.4;
  const W_Z = 0.55;
  const W_MID = (W_X0 + W_X1) / 2;
  const NS = 220;
  const P = 10; // bits in the pattern
  const VIS_BITS = 8; // bits visible across the strip
  const BIT_W = (W_X1 - W_X0) / VIS_BITS;
  const PATTERN = [1, 0, 1, 1, 0, 1, 0, 0, 1, 0];
  const NOISE = Array.from({ length: P * 16 }, (_, i) => {
    const r = rng(1000 + i);
    return (r() - 0.5) * 2;
  });
  const noisyGeo = new THREE.BufferGeometry();
  noisyGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3), 3));
  const cleanGeo = new THREE.BufferGeometry();
  cleanGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3), 3));
  const noisy = new THREE.Line(noisyGeo, new THREE.LineBasicMaterial({ color: RADIO, transparent: true, opacity: 0.9 }));
  const clean = new THREE.Line(cleanGeo, new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 1 }));
  noisy.frustumCulled = clean.frustumCulled = false;
  noOcclude(noisy);
  noOcclude(clean);
  set.add(noisy, clean);
  const decoder = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 10, 40), emissiveMat(ACCENT, 1.6, 0x3a2a08));
  decoder.position.set(W_MID, W_Y, W_Z);
  set.add(decoder);
  // a faint baseline under both halves
  const base = new THREE.Mesh(UNIT_CYL, glowMat(0xc9d2e0, 0.18));
  base.userData.r = 0.002;
  base.userData.noOcclude = true;
  stretch(base, new THREE.Vector3(W_X0, W_Y - 0.075, W_Z), new THREE.Vector3(W_X1, W_Y - 0.075, W_Z));
  set.add(base);
  // feed → waveform link
  // from the feed cone (the receiver) out to the start of the waveform
  set.updateMatrixWorld(true);
  const feedWorld = el.localToWorld(feedTop.clone());
  const linkCurve = new THREE.CatmullRomCurve3([
    feedWorld,
    new THREE.Vector3((feedWorld.x + W_X0) / 2, Math.max(feedWorld.y, W_Y) + 0.15, (feedWorld.z + W_Z) / 2 + 0.2),
    new THREE.Vector3(W_X0 - 0.04, W_Y, W_Z),
  ]);
  const link = new THREE.Mesh(new THREE.TubeGeometry(linkCurve, 40, 0.004, 6), glowMat(RADIO, 0.25));
  link.userData.noOcclude = true;
  set.add(link);
  const linkDots = [0, 1, 2, 3, 4].map(() => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), glowMat(RADIO, 0.9));
    d.userData.noOcclude = true;
    set.add(d);
    return d;
  });

  // labels
  const reflAnchor = new THREE.Object3D();
  reflAnchor.position.set(0.3, V0 + dsnZ(DSN_R * 0.97), -DSN_R * 0.93); // top rim
  el.add(reflAnchor);
  labels.add('dsn', reflAnchor, '70 m reflector', [0, 0, 0], 30, 50);
  labels.add('dsn', subR, 'Subreflector', [0.12, 0.02, 0], 15, 80);
  labels.add('dsn', feedCone, 'Receiver · a few kelvin', [0.0, 0.3, 0], -12, 90);
  labels.add('dsn', decoder, 'Error-correcting decoder', [0, -0.07, 0], -65, 45);

  const _p = new THREE.Vector3();
  return {
    group: set,
    parts: { ant, el, az, rays, noisy, clean },
    set() {},
    phase(u) {
      // packets ride each ray path, 3 laps per loop
      rays.forEach((ray) => {
        const f = frac(u * 3 + ray.off);
        let d = f * ray.total;
        let seg = 0;
        while (seg < 2 && d > ray.lens[seg]) d -= ray.lens[seg++];
        _p.lerpVectors(ray.pts[seg], ray.pts[seg + 1], d / ray.lens[seg]);
        ray.packet.position.copy(_p);
        ray.packet.scale.setScalar(0.6 + 0.6 * (seg === 2 ? 1 - d / ray.lens[2] : 1) * win(f, 0, 0.05));
      });
      // waveform: scroll exactly one pattern period per lap
      const scroll = u * P;
      const np = noisyGeo.attributes.position.array;
      const cp = cleanGeo.attributes.position.array;
      for (let i = 0; i < NS; i++) {
        const x = W_X0 + (i / (NS - 1)) * (W_X1 - W_X0);
        const b = (x - W_X0) / BIT_W - scroll; // pattern coordinate (moves right)
        const bi = (((Math.floor(b) % P) + P) % P);
        const bit = PATTERN[bi];
        const level = bit ? 0.085 : -0.085;
        const sub = (((Math.floor(b * 16) % (P * 16)) + P * 16) % (P * 16));
        const n = NOISE[sub] * 0.075;
        const left = x <= W_MID;
        np[i * 3] = Math.min(x, W_MID);
        np[i * 3 + 1] = W_Y + (left ? level * 0.55 + n : 0);
        np[i * 3 + 2] = W_Z;
        cp[i * 3] = Math.max(x, W_MID);
        cp[i * 3 + 1] = W_Y + (left ? 0 : level);
        cp[i * 3 + 2] = W_Z;
      }
      noisyGeo.attributes.position.needsUpdate = true;
      cleanGeo.attributes.position.needsUpdate = true;
      decoder.rotation.z = u * TAU;
      linkDots.forEach((d, i) => linkCurve.getPointAt(frac(u * 3 + i / linkDots.length), d.position));
    },
  };
}

// ===========================================================================
// assembly
// ===========================================================================
export function buildVoyager({ scene }) {
  const root = new THREE.Group();
  scene.add(root);
  const labels = calloutSets(['probe', 'power', 'aim', 'beam', 'strip', 'trip', 'dsn']);

  const probe = buildProbe(labels);
  const strip = buildStrip(labels);
  const dsn = buildDSN(labels);
  const sets = { probe, strip, dsn };
  Object.values(sets).forEach((s) => root.add(s.group));
  skipTransparentInPrepass(root);

  let u = 0;
  const handles = {
    group: root,
    parts: { probe: probe.parts, strip: strip.parts, dsn: dsn.parts },
    setLabels: labels.setLabels,
    // pin EVERYTHING a step depends on (pre-flight #4)
    set({ view = 'probe', mode = 'idle', reveal = 0 } = {}) {
      for (const [k, s] of Object.entries(sets)) showSet(s.group, k === view);
      probe.set({ mode: view === 'probe' ? mode : 'idle', reveal });
      strip.set({ mode: view === 'strip' ? mode : 'down' });
      handles.setPhase(u);
    },
    // every set is posed every frame: verify seeks steps without activating
    // them, so motion must never hide behind the current view
    setPhase(t) {
      u = frac(t);
      probe.phase(u);
      strip.phase(u);
      dsn.phase(u);
    },
  };
  handles.set({ view: 'probe' });
  return handles;
}
