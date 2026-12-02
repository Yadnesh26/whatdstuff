import * as THREE from 'three';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, tubeAlong } from '../../framework/geometry.js';
import { TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import { noAO } from '../../framework/vehicle.js';

// A generic (unbranded) 12-lead ECG cart wired to an electrolytic tank — a
// clear tank of salt water, the classic physics stand-in for a torso.
//
// MECHANISM (researched — see story.js for sources): the heart's
// depolarisation wave makes it, for a few hundredths of a second at a time,
// an electric dipole whose direction and size sweep through the P, QRS and T
// "loops" each beat. Salt water (the body) conducts that field to the skin,
// where it is about 1 mV. Ag/AgCl electrodes turn ionic current into electron
// current (Ag + Cl- <-> AgCl + e-). A LEAD is a difference: I = LA-RA,
// II = LL-RA, III = LL-LA (so II = I + III), the augmented leads compare one
// limb with the average of the other two, and V1-V6 compare each chest
// electrode with Wilson's central terminal (mean of RA, LA, LL). Every lead is
// therefore the heart vector PROJECTED onto that lead's axis — which is
// exactly how the traces here are computed, so every trace on screen, on
// paper and in the air is the same vector seen from a different angle.
// Mains hum lands on every electrode equally (common mode); an
// instrumentation amplifier takes the difference and it cancels, and the
// right-leg electrode drives the inverted common mode back into the body.
// The paper runs 25 mm/s at 10 mm/mV: one 1 mm square = 0.04 s x 0.1 mV.
//
// PROPORTIONS — one scale, 1 unit = 0.4 m (2.5 u/m):
//   cart 1.2 W x 1.88 tall to tray (0.48 x 0.75 m), machine head
//   1.05 x 0.2 x 0.72 (42 x 8 x 29 cm), 10" screen 0.84 x 0.53,
//   paper 0.525 wide (210 mm, A4), so 100 mm of paper = 0.25 u
//   tank 0.85 W x 1.2 H x 0.5 D (34 x 48 x 20 cm), tab electrodes 0.1 (40 mm)
//
// SCALARS (one pose call, tick(u), u = lap fraction 0..1):
//   beats  whole heartbeats per lap (ODD — verify samples half a lap apart);
//          signal time per lap = beats x 0.8 s (75 BPM), so beats=5 is real
//          time over a 4 s lap and beats=1 is 5x slow motion
//   the R peak lands at u = 0.30 (one of the two review-capture instants)
//   paper  advances 20 mm per beat (25 mm/s) — texture is one lap = 100 mm
//   hum    50 Hz in signal time — always whole cycles per lap
// Flags pinned per step by pin(): reveal, field, insert, ein, noise, inside,
// ruler, frontal.

const BEAT_S = 0.8;
const R_PHASE = 0.218 / BEAT_S;
const frac = (x) => x - Math.floor(x);
const hash = (a) => frac(Math.sin(a * 127.1 + 311.7) * 43758.5453);

// --- the heart vector ---------------------------------------------------------
// Body coordinates = world axes: x = patient's left, y = up, z = anterior
// (the tank "faces" the camera). Gaussian lobes in time, each with a fixed
// direction — P, septal q, main R, terminal s, and an asymmetric T.
const LOBES = [
  { t: 0.09, s0: 0.022, s1: 0.022, v: [0.10, -0.13, 0.02] },
  { t: 0.200, s0: 0.007, s1: 0.007, v: [-0.12, 0.02, 0.22] },
  { t: 0.218, s0: 0.0095, s1: 0.0095, v: [0.75, -0.85, -0.10] },
  { t: 0.238, s0: 0.0085, s1: 0.0085, v: [-0.15, 0.30, -0.45] },
  { t: 0.44, s0: 0.055, s1: 0.04, v: [0.22, -0.24, 0.10] },
];
function heartVector(p, out) {
  out.set(0, 0, 0);
  const tau = p * BEAT_S;
  for (const L of LOBES) {
    for (const k of [-1, 0, 1]) {
      const d = tau + k * BEAT_S - L.t;
      const s = d < 0 ? L.s0 : L.s1;
      const g = Math.exp(-((d / s) ** 2));
      if (g > 1e-4) {
        out.x += L.v[0] * g;
        out.y += L.v[1] * g;
        out.z += L.v[2] * g;
      }
    }
  }
  return out;
}

// Lead axes: limb leads in the frontal plane, chest leads mostly horizontal.
// aV* carry their true 0.866 factor; chest leads sit closer to the heart.
const LEAD_AXES = {
  I: [1, 0, 0, 1],
  II: [0.5, -0.866, 0, 1],
  III: [-0.5, -0.866, 0, 1],
  aVR: [-0.866, 0.5, 0, 0.866],
  aVL: [0.866, 0.5, 0, 0.866],
  aVF: [0, -1, 0, 0.866],
  V1: [-0.26, 0, 0.97, 1.6],
  V2: [0.05, 0, 1, 1.6],
  V3: [0.42, -0.1, 0.9, 1.6],
  V4: [0.7, -0.15, 0.7, 1.6],
  V5: [0.9, -0.1, 0.4, 1.6],
  V6: [1, -0.05, 0.05, 1.6],
};
const _hv = new THREE.Vector3();
let PH0 = 0; // beat phase offset — set from `beats` so the R peak is at u = 0.3
const beatPhase = (tau) => frac(tau / BEAT_S + PH0);
function leadValue(name, tau) {
  const a = LEAD_AXES[name];
  heartVector(beatPhase(tau), _hv);
  return (_hv.x * a[0] + _hv.y * a[1] + _hv.z * a[2]) * a[3];
}

// --- geometry layout ------------------------------------------------------------
const Y0 = 0.26; // base plinth top
const CX = -0.85; // cart centre x
const HEAD_Y = 1.88; // machine head sits on the tray top
const HEAD_Z = 0.02;
const HW = 1.05;
const HH = 0.2;
const HD = 0.72;
const PAPER_W = 0.525; // 210 mm
const MM = 0.0025; // 1 mm in units
const TEX_MM = 100; // paper texture = one lap of paper

const TX = 1.05;
const PED_H = 0.95;
const TW = 0.425; // tank half extents
const TH = 0.6;
const TD = 0.25;
const TY = Y0 + PED_H + 0.03 + TH;
const WALL = 0.012;
const HEART = new THREE.Vector3(0.06, 0.2, -0.02); // tank-local
const WATER_TOP = TH - 0.07;

// electrode sites, tank-local. face 'f' = front (+z), 's' = patient's left side (+x)
const FRONT = TD + 0.004;
const SIDE = TW + 0.004;
const ELECTRODES = [
  { id: 'RA', p: [-0.32, 0.47, FRONT], f: 'f', clip: 0xf2f2f0 },
  { id: 'LA', p: [0.32, 0.47, FRONT], f: 'f', clip: 0x18191b },
  { id: 'LL', p: [0.28, -0.47, FRONT], f: 'f', clip: 0xd8262c },
  { id: 'RL', p: [-0.28, -0.47, FRONT], f: 'f', clip: 0x22a447 },
  // chest row sits just below the heart so the dipole stays in clear view
  // (and clear of the bottom corner of Einthoven's triangle, drawn around it)
  { id: 'V1', p: [-0.07, -0.2, FRONT], f: 'f', clip: 0xd8262c },
  { id: 'V2', p: [0.05, -0.2, FRONT], f: 'f', clip: 0xf2c418 },
  { id: 'V3', p: [0.17, -0.26, FRONT], f: 'f', clip: 0x22a447 },
  { id: 'V4', p: [0.29, -0.32, FRONT], f: 'f', clip: 0x2a62d8 },
  { id: 'V5', p: [SIDE, -0.32, 0.13], f: 's', clip: 0xf07a1a },
  { id: 'V6', p: [SIDE, -0.32, -0.03], f: 's', clip: 0x8a3ad0 },
];
const YOKE = new THREE.Vector3(0.36, 1.3, 0.56); // world
const CONNECTOR = new THREE.Vector3(CX + HW / 2, HEAD_Y + 0.1, HEAD_Z - 0.12); // world

// macro electrode insert (its own scale: pad radius 0.5 = ~20 mm)
const INS = new THREE.Vector3(1.05, 3.12, 0.25);

// paper path in head-local (y, z): printed paper starts at the head line
const PLATEN_Z = 0.28;
const PAPER_Y = 0.133;

// paper rows: lead, centre across the width (mm from the -x edge)
const PAPER_ROWS = [
  ['I', 32],
  ['II', 82],
  ['V2', 132],
  ['V5', 182],
];

function makeCanvasTex(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { c, g: c.getContext('2d'), tex };
}

// A glowing trace drawn as a ribbon of constant screen-ish thickness (offset
// along each point's normal so steep QRS strokes keep their width).
function makeTrace({ n, len, color, thick = 0.009, opacity = 1 }) {
  const pos = new Float32Array(n * 2 * 3);
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  const ys = new Float32Array(n);
  const group = new THREE.Group();
  group.add(mesh);
  // faint baseline
  const base = new THREE.Mesh(
    new THREE.PlaneGeometry(len, 0.0025),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }),
  );
  base.position.x = len / 2;
  group.add(base);
  // bright pen head at the newest sample
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(thick * 1.3, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
  );
  group.add(head);
  function set(fn) {
    for (let i = 0; i < n; i++) ys[i] = fn(i / (n - 1));
    const dx = len / (n - 1);
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(n - 1, i + 1);
      const tx = (i1 - i0) * dx;
      const ty = ys[i1] - ys[i0];
      const l = Math.hypot(tx, ty) || 1;
      const nx = (-ty / l) * thick * 0.5;
      const ny = (tx / l) * thick * 0.5;
      const x = i * dx;
      pos[i * 6] = x + nx;
      pos[i * 6 + 1] = ys[i] + ny;
      pos[i * 6 + 2] = 0;
      pos[i * 6 + 3] = x - nx;
      pos[i * 6 + 4] = ys[i] - ny;
      pos[i * 6 + 5] = 0;
    }
    geo.attributes.position.needsUpdate = true;
    head.position.set(len, ys[n - 1], 0.001);
  }
  return { group, set, mat };
}

// rod between two points
function rodBetween(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 10), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.scale.y = d.length();
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  return m;
}

// Skip a translucent mesh in the GTAO/DoF override passes only while it is
// actually see-through, so a ghosted shell does not darken the parts inside
// it — but still writes depth/AO when solid.
function ghostAware(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.onBeforeRender = (r, scene, cam, geo) => {
      if (!scene.overrideMaterial || !o.userData.ghost) return;
      o.userData._dc = geo.drawRange.count;
      geo.drawRange.count = 0;
    };
    o.onAfterRender = (r, scene, cam, geo) => {
      if (o.userData._dc === undefined) return;
      geo.drawRange.count = o.userData._dc;
      o.userData._dc = undefined;
    };
  });
}

export function buildEcg({ scene }) {
  const root = new THREE.Group();
  scene.add(root);

  root.add(studioPlinth({ w: 4.6, d: 2.5, color: 0x16181c }));

  // --- materials -------------------------------------------------------------
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: 0xe8e4dc,
    roughness: 0.45,
    metalness: 0,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
  });
  const shellDark = materials.polymer(0x2b2e34);
  shellDark.roughness = 0.6;
  const keyMat = new THREE.MeshPhysicalMaterial({ color: 0x3a3e45, roughness: 0.55 });
  const cartMat = materials.paintedMetal(0xc3c7cd);
  cartMat.roughness = 0.5;
  cartMat.clearcoat = 0.2;
  const cartDark = materials.polymer(0x25282d);
  const rubber = materials.rubber(0x141518);
  const steel = materials.brushedSteel(0xb9c0c8);
  steel.roughness = 0.45;
  const bezelMat = new THREE.MeshPhysicalMaterial({ color: 0x15171a, roughness: 0.4, clearcoat: 0.3, clearcoatRoughness: 0.2 });
  const boardMat = new THREE.MeshPhysicalMaterial({ color: 0x1d4f36, roughness: 0.45, metalness: 0.1 });
  const chipMat = new THREE.MeshPhysicalMaterial({ color: 0x1b1c1f, roughness: 0.4, metalness: 0.1 });
  const goldMat = new THREE.MeshPhysicalMaterial({ color: 0xd4a94a, roughness: 0.35, metalness: 1 });
  const wireMat = new THREE.MeshPhysicalMaterial({ color: 0x5a5e66, roughness: 0.55, metalness: 0, clearcoat: 0.3 });
  const trunkMat = new THREE.MeshPhysicalMaterial({ color: 0x3b3f46, roughness: 0.6 });
  const foamMat = new THREE.MeshPhysicalMaterial({ color: 0xf1f0ea, roughness: 0.92, sheen: 0.4, sheenColor: new THREE.Color(0xffffff) });
  const acrylic = new THREE.MeshPhysicalMaterial({
    color: 0xe6f2ff,
    roughness: 0.04,
    metalness: 0,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
  });
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x86c8ea,
    roughness: 0.1,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
  });
  const frameMat = materials.aluminum(0x8d939b);
  frameMat.roughness = 0.6;
  const accent = new THREE.Color(0x5cf2a0);

  const labels = calloutSets(['exterior', 'heart', 'electrode', 'leads', 'noise', 'inside', 'paper']);

  // =========================================================================
  // THE CART
  // =========================================================================
  const cart = new THREE.Group();
  cart.position.set(CX, 0, 0);
  root.add(cart);

  for (const [sx, sz] of [[-0.48, -0.3], [0.48, -0.3], [-0.48, 0.3], [0.48, 0.3]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 24), rubber);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(sx, Y0 + 0.07, sz);
    wheel.castShadow = true;
    cart.add(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.056, 16), steel);
    hub.rotation.z = Math.PI / 2;
    hub.position.copy(wheel.position);
    cart.add(hub);
    const fork = beveledBox(0.08, 0.12, 0.06, cartDark, 0.01);
    fork.position.set(sx, Y0 + 0.15, sz - 0.03);
    cart.add(fork);
  }
  const base = beveledBox(1.15, 0.08, 0.78, cartMat, 0.03);
  base.position.set(0, Y0 + 0.25, 0);
  cart.add(base);
  const column = beveledBox(0.16, HEAD_Y - 0.06 - (Y0 + 0.29), 0.12, cartMat, 0.03);
  column.position.set(0, (HEAD_Y - 0.06 + Y0 + 0.29) / 2, -0.26);
  cart.add(column);
  const shelf = beveledBox(0.92, 0.035, 0.56, cartDark, 0.012);
  shelf.position.set(0, 1.08, -0.02);
  cart.add(shelf);
  const lip = beveledBox(0.92, 0.07, 0.02, cartDark, 0.008);
  lip.position.set(0, 1.12, 0.26);
  cart.add(lip);
  // spare paper packs on the shelf
  const packMat = new THREE.MeshPhysicalMaterial({ color: 0xf3d6d8, roughness: 0.85 });
  for (let i = 0; i < 2; i++) {
    const pk = beveledBox(0.56, 0.07, 0.3, packMat, 0.01);
    pk.position.set(-0.1, 1.135 + i * 0.072, -0.05);
    cart.add(pk);
  }
  const tray = beveledBox(1.2, 0.06, 0.82, cartMat, 0.025);
  tray.position.set(0, HEAD_Y - 0.03, 0);
  cart.add(tray);
  const handle = tubeAlong(
    [[-0.5, HEAD_Y - 0.03, -0.4], [-0.5, HEAD_Y + 0.06, -0.5], [0.5, HEAD_Y + 0.06, -0.5], [0.5, HEAD_Y - 0.03, -0.4]],
    0.018,
    steel,
    { tension: 0.2 },
  );
  cart.add(handle);

  // =========================================================================
  // THE MACHINE HEAD (local origin: bottom centre)
  // =========================================================================
  const headG = new THREE.Group();
  headG.position.set(0, HEAD_Y, HEAD_Z);
  cart.add(headG);

  const shell = new THREE.Group();
  headG.add(shell);
  const body = beveledBox(HW, HH, HD, shellMat, 0.04);
  body.position.y = HH / 2;
  shell.add(body);
  const kbPlate = beveledBox(0.95, 0.014, 0.26, shellDark, 0.006);
  kbPlate.position.set(0, HH + 0.004, 0.19);
  shell.add(kbPlate);
  {
    const keyGeo = new THREE.BoxGeometry(0.056, 0.012, 0.046);
    const keys = new THREE.InstancedMesh(keyGeo, keyMat, 13 * 4);
    const m = new THREE.Matrix4();
    let k = 0;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 13; c++) {
        m.makeTranslation(-0.42 + c * 0.07 + (r % 2) * 0.012, HH + 0.016, 0.09 + r * 0.06);
        keys.setMatrixAt(k++, m);
      }
    }
    keys.castShadow = true;
    shell.add(keys);
  }
  const startKey = beveledBox(0.1, 0.014, 0.05, new THREE.MeshPhysicalMaterial({ color: 0x2c9a5a, roughness: 0.45 }), 0.006);
  startKey.position.set(0.4, HH + 0.017, 0.29);
  shell.add(startKey);
  // paper slot strip on the front face
  const slot = beveledBox(0.6, 0.022, 0.006, new THREE.MeshBasicMaterial({ color: 0x050506 }), 0.004);
  slot.position.set(0, PAPER_Y, HD / 2 + 0.001);
  shell.add(slot);
  // side vents
  for (let i = 0; i < 7; i++) {
    const v = beveledBox(0.004, 0.012, 0.18, shellDark, 0.002);
    v.position.set(-HW / 2 - 0.001, 0.06 + i * 0.016, -0.1);
    shell.add(v);
  }
  const shellMeshes = [];
  shell.traverse((o) => o.isMesh && shellMeshes.push(o));
  ghostAware(shell);

  // patient-cable socket on the +x face (faces the tank)
  const socket = beveledBox(0.03, 0.06, 0.12, new THREE.MeshPhysicalMaterial({ color: 0x6d737c, roughness: 0.4, metalness: 0.6 }), 0.01);
  socket.position.set(HW / 2 + 0.012, 0.1, -0.14);
  headG.add(socket);

  // --- screen (hinged at the rear) ------------------------------------------
  const screenPivot = new THREE.Group();
  screenPivot.position.set(0, HH, -0.24);
  screenPivot.rotation.x = -0.34;
  headG.add(screenPivot);
  const bezel = beveledBox(0.92, 0.62, 0.05, bezelMat, 0.02);
  bezel.position.set(0, 0.33, 0);
  screenPivot.add(bezel);
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 16), shellDark);
  hinge.rotation.z = Math.PI / 2;
  hinge.position.set(0, 0.01, 0);
  screenPivot.add(hinge);
  const scr = makeCanvasTex(768, 484);
  const display = new THREE.Mesh(
    new THREE.PlaneGeometry(0.84, 0.53),
    new THREE.MeshPhysicalMaterial({
      color: 0x000000,
      emissive: 0xffffff,
      emissiveMap: scr.tex,
      emissiveIntensity: 1.1,
      roughness: 0.15,
      clearcoat: 0.5,
      clearcoatRoughness: 0.1,
    }),
  );
  display.position.set(0, 0.34, 0.026);
  screenPivot.add(display);

  // --- printer: roll, platen, thermal head ------------------------------------
  const printer = new THREE.Group();
  headG.add(printer);
  const paperMatPlain = new THREE.MeshStandardMaterial({ color: 0xf6e4e5, roughness: 0.85, side: THREE.DoubleSide });
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, PAPER_W, 32), paperMatPlain);
  roll.rotation.z = Math.PI / 2;
  roll.position.set(0, 0.075, 0.03);
  printer.add(roll);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, PAPER_W + 0.02, 16), cartDark);
  core.rotation.z = Math.PI / 2;
  core.position.copy(roll.position);
  printer.add(core);
  const platen = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, PAPER_W + 0.04, 24), rubber);
  platen.rotation.z = Math.PI / 2;
  platen.position.set(0, PAPER_Y - 0.0205, PLATEN_Z);
  printer.add(platen);
  const printHead = beveledBox(0.6, 0.026, 0.036, new THREE.MeshPhysicalMaterial({ color: 0x2a2c30, roughness: 0.35, metalness: 0.3 }), 0.006);
  printHead.position.set(0, PAPER_Y + 0.016, PLATEN_Z);
  printer.add(printHead);
  // heating-element line on the head's underside
  const elemLine = new THREE.Mesh(
    new THREE.BoxGeometry(PAPER_W, 0.002, 0.004),
    new THREE.MeshBasicMaterial({ color: 0x7a3a1a, toneMapped: false }),
  );
  elemLine.position.set(0, PAPER_Y + 0.0025, PLATEN_Z);
  printer.add(elemLine);
  // the elements heating right now — one per printed row
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xffa040, toneMapped: false });
  const hotDots = PAPER_ROWS.map(() => {
    // drawn at the head's front edge, where the freshly blackened dot emerges
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 12, 8), dotMat);
    d.position.set(0, PAPER_Y + 0.004, PLATEN_Z + 0.02);
    printer.add(d);
    return d;
  });
  // inner (unprinted) paper: roll top -> under the head
  {
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(PAPER_W, PLATEN_Z - 0.03), paperMatPlain);
    inner.rotation.x = -Math.PI / 2 + Math.atan2(0.135 - PAPER_Y, PLATEN_Z - 0.03);
    inner.position.set(0, (0.135 + PAPER_Y) / 2, (0.03 + PLATEN_Z) / 2);
    printer.add(inner);
  }

  // printed paper ribbon: head line -> out of the slot -> over the edge -> down
  const paperTex = makeCanvasTex(500, 1050);
  paperTex.tex.wrapS = THREE.RepeatWrapping;
  paperTex.tex.wrapT = THREE.ClampToEdgeWrapping;
  const paperPath = (() => {
    const pts = [];
    const push = (y, z) => pts.push(new THREE.Vector2(y, z));
    for (let i = 0; i <= 24; i++) push(PAPER_Y, PLATEN_Z + (i / 24) * (0.6 - PLATEN_Z));
    const R = 0.1;
    for (let i = 1; i <= 16; i++) {
      const a = (i / 16) * (Math.PI / 2);
      push(PAPER_Y - R + Math.cos(a) * R, 0.6 + Math.sin(a) * R);
    }
    for (let i = 1; i <= 24; i++) {
      const s = i / 24;
      push(PAPER_Y - R - s * 0.62, 0.6 + R + 0.05 * s * s);
    }
    return pts;
  })();
  let paper;
  {
    const n = paperPath.length;
    const pos = [];
    const uv = [];
    const idx = [];
    let L = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) L += paperPath[i].distanceTo(paperPath[i - 1]);
      const u = L / (TEX_MM * MM);
      pos.push(-PAPER_W / 2, paperPath[i].x, paperPath[i].y, PAPER_W / 2, paperPath[i].x, paperPath[i].y);
      uv.push(u, 0, u, 1);
      if (i < n - 1) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    paper = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ map: paperTex.tex, roughness: 0.8, side: THREE.DoubleSide }),
    );
    paper.castShadow = true;
    printer.add(paper);
  }

  // the paper texture is always the real-time (5 beats a lap) phase
  function drawPaper(ruler) {
    const keep = PH0;
    PH0 = frac(R_PHASE - 0.5);
    const { g, c } = paperTex;
    const W = c.width; // along the paper (100 mm)
    const H = c.height; // across (210 mm)
    const px = W / TEX_MM;
    g.fillStyle = '#fbeeee';
    g.fillRect(0, 0, W, H);
    // minor 1 mm, major 5 mm
    for (let mm = 0; mm <= 210; mm++) {
      const y = H - mm * px;
      g.strokeStyle = mm % 5 === 0 ? 'rgba(214,80,92,0.75)' : 'rgba(230,140,150,0.45)';
      g.lineWidth = mm % 5 === 0 ? 1.3 : 0.6;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }
    for (let mm = 0; mm < TEX_MM; mm++) {
      const x = mm * px + 0.5;
      g.strokeStyle = mm % 5 === 0 ? 'rgba(214,80,92,0.75)' : 'rgba(230,140,150,0.45)';
      g.lineWidth = mm % 5 === 0 ? 1.3 : 0.6;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, H);
      g.stroke();
    }
    // traces: texture s holds lap time frac(-s); 5 beats per 100 mm
    g.strokeStyle = '#141416';
    g.lineWidth = 2.2;
    g.lineJoin = 'round';
    for (const [lead, mid] of PAPER_ROWS) {
      g.beginPath();
      for (let x = 0; x <= W; x++) {
        const s = x / W;
        const tau = frac(-s) * 5 * BEAT_S;
        const v = leadValue(lead, tau);
        const y = H - (mid + v * 10) * px;
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
      g.fillStyle = '#141416';
      g.font = 'bold 22px sans-serif';
      g.save();
      g.translate(W * 0.93, H - (mid - 12) * px);
      g.rotate(-Math.PI / 2);
      g.fillText(lead, 0, 0);
      g.restore();
    }
    if (ruler) {
      // R-to-R bracket on lead II: R peaks sit where frac(-s)*5 beats hits R
      const mid = 82;
      const rS = (k) => frac(-((k + R_PHASE - PH0) * BEAT_S) / (5 * BEAT_S));
      let s0 = rS(0);
      if (s0 < 0.3) s0 += 0.2;
      const s1 = s0 - 20 / TEX_MM; // next beat is 20 mm further toward the head
      const x0 = s0 * W;
      const x1 = s1 * W;
      const yb = H - (mid + 16) * px;
      g.strokeStyle = '#0b7a49';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x0, yb + 12);
      g.lineTo(x0, yb);
      g.lineTo(x1, yb);
      g.lineTo(x1, yb + 12);
      g.stroke();
      g.fillStyle = '#0b7a49';
      g.font = 'bold 26px sans-serif';
      g.save();
      g.translate((x0 + x1) / 2 + 10, yb - 8);
      g.rotate(-Math.PI / 2);
      g.fillText('0.8 s', 0, 0);
      g.restore();
    }
    paperTex.tex.needsUpdate = true;
    PH0 = keep;
  }

  // --- the board: patient side | isolation gap | system side -----------------
  const board = new THREE.Group();
  headG.add(board);
  const patientBoard = beveledBox(0.27, 0.012, 0.3, boardMat, 0.004);
  patientBoard.position.set(0.345, 0.035, -0.17);
  board.add(patientBoard);
  const sysBoard = beveledBox(0.66, 0.012, 0.3, boardMat, 0.004);
  sysBoard.position.set(-0.16, 0.035, -0.17);
  board.add(sysBoard);
  const chip = (w, d, x, z, mat = chipMat, h = 0.012) => {
    const c = beveledBox(w, h, d, mat, 0.003);
    c.position.set(x, 0.041 + h / 2, z);
    board.add(c);
    return c;
  };
  const glowChip = (color) =>
    new THREE.MeshPhysicalMaterial({ color: 0x1b1c1f, roughness: 0.4, emissive: color, emissiveIntensity: 0 });
  const inAmpMat = glowChip(0x5cf2a0);
  const adcMat = glowChip(0x5cf2a0);
  const rldMat = glowChip(0xffa040);
  const filtMat = glowChip(0x5cf2a0);
  const inAmp = chip(0.06, 0.06, 0.4, -0.2, inAmpMat);
  const rld = chip(0.04, 0.04, 0.4, -0.08, rldMat);
  const filt = chip(0.05, 0.04, 0.3, -0.08, filtMat);
  const adc = chip(0.075, 0.075, 0.29, -0.22, adcMat);
  // protection resistors near the socket
  for (let i = 0; i < 10; i++) chip(0.012, 0.024, 0.46, -0.3 + i * 0.016, new THREE.MeshPhysicalMaterial({ color: 0x2c2f35, roughness: 0.5 }), 0.006);
  for (let i = 0; i < 5; i++) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.022, 12), new THREE.MeshPhysicalMaterial({ color: 0x3a5f9a, roughness: 0.4 }));
    cap.position.set(0.25 + i * 0.022, 0.052, -0.04);
    board.add(cap);
  }
  // isolation barrier: digital isolator + transformer straddling the gap
  const isoMat = glowChip(0x9fd8ff);
  const isolator = chip(0.07, 0.04, 0.205, -0.22, isoMat);
  const xfmr = beveledBox(0.05, 0.035, 0.04, new THREE.MeshPhysicalMaterial({ color: 0x2b2b2e, roughness: 0.6 }), 0.006);
  xfmr.position.set(0.205, 0.06, -0.1);
  board.add(xfmr);
  const gapGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, 0.008, 0.3),
    new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0, toneMapped: false, depthWrite: false }),
  );
  gapGlow.position.set(0.207, 0.042, -0.17);
  board.add(gapGlow);
  const cpu = chip(0.11, 0.11, -0.05, -0.18);
  chip(0.06, 0.03, -0.2, -0.24);
  chip(0.06, 0.03, -0.2, -0.12);
  for (const [x, z] of [[-0.05, -0.18]]) {
    const lid = beveledBox(0.07, 0.003, 0.07, goldMat, 0.001);
    lid.position.set(x, 0.0545, z);
    board.add(lid);
  }
  // ribbon from socket to board
  const ribbon = beveledBox(0.06, 0.004, 0.1, new THREE.MeshPhysicalMaterial({ color: 0xc9873a, roughness: 0.5 }), 0.001);
  ribbon.position.set(0.49, 0.05, -0.14);
  board.add(ribbon);

  // =========================================================================
  // THE TANK — a clear box of salt water standing in for a body
  // =========================================================================
  const ped = studioPlinth({ w: 1.15, h: PED_H, d: 0.75, color: 0x1d2025 });
  ped.position.set(TX, Y0 + PED_H / 2, 0);
  root.add(ped);
  const tank = new THREE.Group();
  tank.position.set(TX, TY, 0);
  root.add(tank);
  const tankBase = beveledBox(TW * 2 + 0.04, 0.03, TD * 2 + 0.04, frameMat, 0.008);
  tankBase.position.y = -TH - 0.015;
  tank.add(tankBase);
  const glass = new THREE.Group();
  tank.add(glass);
  {
    const wall = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), acrylic);
      m.position.set(x, y, z);
      m.renderOrder = 3;
      glass.add(m);
    };
    wall(TW * 2, TH * 2, WALL, 0, 0, TD - WALL / 2);
    wall(TW * 2, TH * 2, WALL, 0, 0, -TD + WALL / 2);
    wall(WALL, TH * 2, TD * 2 - 2 * WALL, TW - WALL / 2, 0, 0);
    wall(WALL, TH * 2, TD * 2 - 2 * WALL, -TW + WALL / 2, 0, 0);
    // top rim
    for (const [w, d, x, z] of [
      [TW * 2 + 0.01, 0.02, 0, TD],
      [TW * 2 + 0.01, 0.02, 0, -TD],
      [0.02, TD * 2, TW, 0],
      [0.02, TD * 2, -TW, 0],
    ]) {
      const r = beveledBox(w, 0.018, d, frameMat, 0.005);
      r.position.set(x, TH, z);
      tank.add(r);
    }
    // vertical corner edges read the acrylic's thickness
    for (const [x, z] of [[TW, TD], [-TW, TD], [TW, -TD], [-TW, -TD]]) {
      const e = new THREE.Mesh(
        new THREE.BoxGeometry(0.012, TH * 2, 0.012),
        new THREE.MeshPhysicalMaterial({ color: 0xcfe4f2, roughness: 0.1, transparent: true, opacity: 0.45, depthWrite: false }),
      );
      e.position.set(x - Math.sign(x) * 0.006, 0, z - Math.sign(z) * 0.006);
      glass.add(e);
    }
  }
  const waterH = WATER_TOP + TH;
  const water = new THREE.Mesh(new THREE.BoxGeometry(TW * 2 - 2 * WALL - 0.004, waterH, TD * 2 - 2 * WALL - 0.004), waterMat);
  water.position.y = -TH + waterH / 2;
  water.renderOrder = 1;
  tank.add(water);
  const surf = new THREE.Mesh(
    new THREE.PlaneGeometry(TW * 2 - 2 * WALL, TD * 2 - 2 * WALL),
    new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  surf.rotation.x = -Math.PI / 2;
  surf.position.y = WATER_TOP;
  tank.add(surf);
  noAO(glass);
  noAO(water);
  noAO(surf);

  // --- the field: additive potential map on the frontal plane through the heart
  const PLANE_W = TW * 2 - 2 * WALL - 0.01;
  const PLANE_H = waterH - 0.01;
  const fieldU = {
    uP: { value: new THREE.Vector2() },
    uHeart: { value: new THREE.Vector2(HEART.x, HEART.y - (-TH + waterH / 2)) },
    uSize: { value: new THREE.Vector2(PLANE_W, PLANE_H) },
    uOn: { value: 0 },
    uHum: { value: 0 },
  };
  const fieldMat = new THREE.ShaderMaterial({
    uniforms: fieldU,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      varying vec2 vUv;
      void main() {
        vPos = position.xy;
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec2 uP;
      uniform vec2 uHeart;
      uniform float uOn;
      uniform float uHum;
      varying vec2 vPos;
      varying vec2 vUv;
      void main() {
        vec2 r = vPos - uHeart;
        float d2 = dot(r, r) + 0.0016;
        float phi = dot(uP, r) / (d2 * sqrt(d2)) * 0.01;
        float v = log(1.0 + abs(phi) * 80.0) / log(81.0);
        v = clamp(v, 0.0, 1.0);
        float band = smoothstep(0.82, 1.0, 0.5 + 0.5 * cos(v * 9.0 * 6.2832));
        vec3 warm = vec3(1.0, 0.42, 0.22);
        vec3 cool = vec3(0.25, 0.62, 1.0);
        vec3 c = phi > 0.0 ? warm : cool;
        float I = (0.5 * v + 0.9 * band * v) * uOn;
        float edge = smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.96, vUv.x)
                   * smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.97, vUv.y);
        vec3 col = c * I * edge + vec3(0.55, 0.42, 1.0) * uHum * 0.4 * edge;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const fieldPlane = new THREE.Mesh(new THREE.PlaneGeometry(PLANE_W, PLANE_H), fieldMat);
  fieldPlane.position.set(0, -TH + waterH / 2, HEART.z);
  fieldPlane.renderOrder = 2;
  tank.add(fieldPlane);
  noAO(fieldPlane);

  // --- the heart as a dipole -------------------------------------------------
  const heartG = new THREE.Group();
  heartG.position.copy(HEART);
  tank.add(heartG);
  const arrowG = new THREE.Group();
  heartG.add(arrowG);
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: 0.95 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 12), arrowMat);
  shaft.position.y = 0.5;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.07, 16), arrowMat);
  arrowG.add(shaft, tip);
  const posPole = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 14), new THREE.MeshBasicMaterial({ color: 0xff7a48, toneMapped: false }));
  const negPole = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 14), new THREE.MeshBasicMaterial({ color: 0x4aa0ff, toneMapped: false }));
  heartG.add(posPole, negPole);
  const heartCore = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  heartG.add(heartCore);
  noAO(heartG);

  // =========================================================================
  // ELECTRODES + LEADWIRES
  // =========================================================================
  const eMap = {};
  const studMat = materials.chrome(0xd0d4da);
  for (const e of ELECTRODES) {
    const g = new THREE.Group();
    g.position.set(...e.p);
    if (e.f === 's') g.rotation.y = Math.PI / 2;
    tank.add(g);
    const pad = beveledBox(0.1, 0.1, 0.008, foamMat, 0.004);
    pad.position.z = 0.004;
    g.add(pad);
    const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.016, 16), studMat);
    stud.rotation.x = Math.PI / 2;
    stud.position.z = 0.016;
    g.add(stud);
    const clip = beveledBox(0.036, 0.05, 0.026, new THREE.MeshPhysicalMaterial({ color: e.clip, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.3 }), 0.008);
    clip.position.set(0, -0.01, 0.034);
    g.add(clip);
    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(0.075, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    halo.position.z = 0.0095;
    g.add(halo);
    noAO(halo);
    g.updateMatrixWorld(true);
    eMap[e.id] = { ...e, g, halo, local: new THREE.Vector3(...e.p) };
  }
  root.updateMatrixWorld(true);
  const tankWorld = (v) => v.clone().add(new THREE.Vector3(TX, TY, 0));

  const wireCurves = {};
  for (const e of ELECTRODES) {
    const w = tankWorld(eMap[e.id].local);
    let pts;
    if (e.f === 'f') {
      const bottom = TY - TH + 0.03;
      const a = w.clone().add(new THREE.Vector3(0, -0.06, 0.035));
      const b = new THREE.Vector3(w.x, Math.max(bottom + 0.06, Math.min(w.y - 0.12, bottom + 0.3)), w.z + 0.03);
      const c = new THREE.Vector3(w.x * 0.7 + YOKE.x * 0.3, bottom - 0.02, w.z + 0.12);
      pts = [w.clone().add(new THREE.Vector3(0, -0.03, 0.035)), a, b, c, YOKE.clone().add(new THREE.Vector3(0.06, 0, 0))];
    } else {
      pts = [
        w.clone().add(new THREE.Vector3(0.035, -0.03, 0)),
        w.clone().add(new THREE.Vector3(0.07, -0.08, 0.02)),
        new THREE.Vector3(TX + TW + 0.08, w.y - 0.25, TD + 0.12),
        new THREE.Vector3(TX + 0.1, Y0 + PED_H + 0.0, TD + 0.3),
        YOKE.clone().add(new THREE.Vector3(0.06, 0, 0)),
      ];
    }
    const tube = tubeAlong(pts.map((p) => p.toArray()), 0.0075, wireMat, { tubularSegments: 90, radialSegments: 8 });
    root.add(tube);
    wireCurves[e.id] = tube.userData.curve;
  }
  const yoke = beveledBox(0.13, 0.07, 0.06, trunkMat, 0.02);
  yoke.position.copy(YOKE);
  root.add(yoke);
  // colour bands on the yoke so the ten wires read as a colour code
  ELECTRODES.forEach((e, i) => {
    const b = beveledBox(0.009, 0.05, 0.004, new THREE.MeshPhysicalMaterial({ color: e.clip, roughness: 0.5 }), 0.002);
    b.position.set(YOKE.x - 0.05 + i * 0.011, YOKE.y, YOKE.z + 0.031);
    root.add(b);
  });
  const trunk = tubeAlong(
    [
      [YOKE.x - 0.065, YOKE.y, YOKE.z],
      [0.05, 1.08, 0.62],
      [-0.12, 1.32, 0.42],
      [-0.2, 1.75, 0.08],
      [CONNECTOR.x + 0.05, CONNECTOR.y, CONNECTOR.z],
      [CONNECTOR.x + 0.02, CONNECTOR.y, CONNECTOR.z],
    ],
    0.016,
    trunkMat,
    { tubularSegments: 120, radialSegments: 12 },
  );
  root.add(trunk);

  // =========================================================================
  // LEADS: Einthoven's triangle + chest sight-lines
  // =========================================================================
  const leadsG = new THREE.Group();
  tank.add(leadsG);
  const triZ = FRONT + 0.03;
  // Einthoven's ideal: an EQUILATERAL triangle centred on the heart (lead
  // axes I 0°, II +60°, III +120°), each corner wired to its own limb pad.
  const TRI_S = 0.56;
  const triTopY = HEART.y + (TRI_S * Math.sqrt(3)) / 6;
  const tri = {
    RA: new THREE.Vector3(HEART.x - TRI_S / 2, triTopY, triZ),
    LA: new THREE.Vector3(HEART.x + TRI_S / 2, triTopY, triZ),
    LL: new THREE.Vector3(HEART.x, triTopY - (TRI_S * Math.sqrt(3)) / 2, triZ),
  };
  const triMat = new THREE.MeshBasicMaterial({ color: 0x9fe8c4, transparent: true, opacity: 0.8, toneMapped: false, depthWrite: false });
  const sides = [
    { name: 'I', a: tri.RA, b: tri.LA },
    { name: 'II', a: tri.RA, b: tri.LL },
    { name: 'III', a: tri.LA, b: tri.LL },
  ];
  const posBar = new THREE.MeshBasicMaterial({ color: 0x5cf2a0, toneMapped: false });
  const negBar = new THREE.MeshBasicMaterial({ color: 0xff8a5c, toneMapped: false });
  const tieMat = new THREE.MeshBasicMaterial({ color: 0x9fe8c4, transparent: true, opacity: 0.3, toneMapped: false, depthWrite: false });
  for (const id of ['RA', 'LA', 'LL']) {
    const pad = new THREE.Vector3(eMap[id].local.x, eMap[id].local.y, triZ);
    leadsG.add(rodBetween(tri[id], pad, 0.0025, tieMat));
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), triMat);
    knot.position.copy(tri[id]);
    leadsG.add(knot);
  }
  for (const s of sides) {
    leadsG.add(rodBetween(s.a, s.b, 0.006, triMat));
    s.dir = new THREE.Vector3().subVectors(s.b, s.a).normalize();
    s.mid = new THREE.Vector3().addVectors(s.a, s.b).multiplyScalar(0.5);
    s.bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 12), posBar);
    s.bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), s.dir);
    s.bar.position.copy(s.mid);
    leadsG.add(s.bar);
    s.anchor = new THREE.Object3D();
    s.anchor.position.copy(s.mid);
    leadsG.add(s.anchor);
  }
  const wct = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), new THREE.MeshBasicMaterial({ color: 0x9fd8ff, toneMapped: false }));
  wct.position.copy(HEART);
  leadsG.add(wct);
  const sightMat = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.4, toneMapped: false, depthWrite: false });
  for (const id of ['V1', 'V2', 'V3', 'V4', 'V5', 'V6']) {
    const p = eMap[id].local.clone();
    p.add(eMap[id].f === 's' ? new THREE.Vector3(0.01, 0, 0) : new THREE.Vector3(0, 0, 0.01));
    leadsG.add(rodBetween(HEART, p, 0.003, sightMat));
  }
  noAO(leadsG);

  // live traces for I / II / III beside the tank
  const TRACE_LEN = 0.72;
  const leadTraces = ['I', 'II', 'III'].map((name, i) => {
    const t = makeTrace({ n: 360, len: TRACE_LEN, color: 0x5cf2a0 });
    t.group.position.set(TX + TW + 0.2, TY + 0.38 - i * 0.32, 0.05);
    root.add(t.group);
    noAO(t.group);
    labels.add('leads', t.group, name, [0, 0.03, 0], 150, 18);
    return { name, ...t };
  });

  // =========================================================================
  // NOISE: two inputs drowning in hum -> the difference
  // =========================================================================
  const noiseG = new THREE.Group();
  root.add(noiseG);
  const NOISE_X = -0.2;
  const NOISE_LEN = 0.74;
  const noiseTr = [
    makeTrace({ n: 700, len: NOISE_LEN, color: 0xc8b6ff, thick: 0.006 }),
    makeTrace({ n: 700, len: NOISE_LEN, color: 0xc8b6ff, thick: 0.006 }),
    makeTrace({ n: 700, len: NOISE_LEN, color: 0x5cf2a0, thick: 0.009 }),
  ];
  noiseTr.forEach((t, i) => {
    t.group.position.set(NOISE_X, 2.86 - i * 0.3, 0.1);
    noiseG.add(t.group);
  });
  noAO(noiseG);
  const rlG = new THREE.Group();
  root.add(rlG);
  const rlPackets = [];
  const rlMat = new THREE.MeshBasicMaterial({ color: 0xffa040, toneMapped: false });
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 8), rlMat);
    rlG.add(m);
    rlPackets.push(m);
  }
  noAO(rlG);

  // =========================================================================
  // INSIDE: samples on a trace above the board
  // =========================================================================
  const sampleG = new THREE.Group();
  // floats beside the head, turned square-on to the step-6 camera
  sampleG.position.set(-0.12, HEAD_Y + 0.15, 0.18);
  sampleG.rotation.y = 0.725;
  root.add(sampleG);
  const SAMPLE_LEN = 0.33;
  const SAMPLE_WIN = 0.2; // seconds shown
  const sampleTr = makeTrace({ n: 300, len: SAMPLE_LEN, color: 0x5cf2a0, thick: 0.003, opacity: 0.5 });
  sampleG.add(sampleTr.group);
  const NS = Math.round(SAMPLE_WIN * 500) + 2;
  const sampleDots = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.0024, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    NS,
  );
  sampleDots.frustumCulled = false;
  sampleG.add(sampleDots);
  noAO(sampleG);

  // =========================================================================
  // MACRO INSERT: one electrode, cut in half
  // =========================================================================
  const insert = new THREE.Group();
  insert.position.copy(INS);
  root.add(insert);
  // back half of a disc (theta pi/2..3pi/2 is z <= 0) plus its flat cut face;
  // `zf` stacks nested parts' faces just in front of the ones around them
  const half = (r, h, y, mat, faceMat, zf = 0.0005) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 48, 1, false, Math.PI / 2, Math.PI), mat);
    m.position.y = y + h / 2;
    g.add(m);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2 * r, h), faceMat || mat);
    face.position.set(0, y + h / 2, zf);
    g.add(face);
    insert.add(g);
    return g;
  };
  const skinMat = new THREE.MeshPhysicalMaterial({ color: 0xd9a38c, roughness: 0.7, sheen: 0.4, sheenColor: new THREE.Color(0xffd8c8) });
  const skinCut = new THREE.MeshPhysicalMaterial({ color: 0xc27f6c, roughness: 0.75 });
  const skin = beveledBox(1.25, 0.16, 0.62, skinMat, 0.02);
  skin.position.set(0, -0.08, -0.31);
  insert.add(skin);
  const skinFace = new THREE.Mesh(new THREE.PlaneGeometry(1.21, 0.15), skinCut);
  skinFace.position.set(0, -0.08, 0.0012);
  insert.add(skinFace);
  const gelMat = new THREE.MeshPhysicalMaterial({ color: 0x6fa8d6, roughness: 0.15, transparent: true, opacity: 0.5, depthWrite: false });
  const gelFace = new THREE.MeshPhysicalMaterial({ color: 0x7fb6e2, roughness: 0.3, transparent: true, opacity: 0.42, depthWrite: false, emissive: 0x1d4a70, emissiveIntensity: 0.6 });
  half(0.33, 0.13, 0, gelMat, gelFace);
  const foamCut = new THREE.MeshPhysicalMaterial({ color: 0xdedcd4, roughness: 0.95 });
  // foam backing: a ring around the gel, then a cap over everything
  {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.13, 48, 1, true, Math.PI / 2, Math.PI), foamMat);
    ring.position.y = 0.065;
    insert.add(ring);
    for (const sx of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.13), foamCut);
      f.position.set(sx * 0.425, 0.065, 0.001);
      insert.add(f);
    }
  }
  half(0.52, 0.05, 0.155, foamMat, foamCut);
  // Ag/AgCl eyelet on top of the gel, stud through the foam, clip on the stud
  const agcl = new THREE.MeshPhysicalMaterial({ color: 0x8f8d86, roughness: 0.75, metalness: 0.3 });
  half(0.17, 0.025, 0.13, agcl, agcl, 0.0012);
  // satin nickel-silver: a true metal reads black against the dark studio
  const silver = new THREE.MeshPhysicalMaterial({ color: 0xc9cdd3, metalness: 0.55, roughness: 0.32 });
  half(0.05, 0.12, 0.155, silver, silver, 0.0016);
  half(0.08, 0.05, 0.255, silver, silver, 0.0016);
  const clipMat = new THREE.MeshPhysicalMaterial({ color: 0xf2c418, roughness: 0.4, clearcoat: 0.4 });
  half(0.13, 0.08, 0.3, clipMat, clipMat, 0.002);
  const insWire = tubeAlong([[0.12, 0.34, -0.05], [0.4, 0.36, -0.05], [0.7, 0.42, -0.05]], 0.03, wireMat);
  insert.add(insWire);
  // ions: Cl- rise through the gel; electrons leave up the stud and wire
  const clMat = new THREE.MeshBasicMaterial({ color: 0x7dff9a, toneMapped: false });
  const eMat = new THREE.MeshBasicMaterial({ color: 0xffe066, toneMapped: false });
  const ions = [];
  for (let i = 0; i < 13; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 8), clMat);
    m.userData = { x: (hash(i) - 0.5) * 0.48, z: 0.004 + hash(i + 40) * 0.01, ph: i / 13 };
    insert.add(m);
    ions.push(m);
  }
  const electrons = [];
  for (let i = 0; i < 11; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), eMat);
    m.userData = { ph: i / 11 };
    insert.add(m);
    electrons.push(m);
  }
  const eCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.14, 0.02),
    new THREE.Vector3(0, 0.27, 0.02),
    new THREE.Vector3(0.1, 0.345, 0.0),
    new THREE.Vector3(0.4, 0.37, 0.0),
    new THREE.Vector3(0.7, 0.425, 0.0),
  ]);

  // =========================================================================
  // CALLOUTS
  // =========================================================================
  labels.add('exterior', display, 'ECG cart', [0.3, 0.2, 0], 40, 50);
  const paperAnchor = new THREE.Object3D();
  paperAnchor.position.set(0.15, PAPER_Y - 0.4, 0.705);
  printer.add(paperAnchor);
  labels.add('exterior', paperAnchor, 'Thermal printout', [0, 0, 0], -20, 60);
  labels.add('exterior', trunk, 'Patient cable', [0.06, 1.12, 0.6], -60, 50);
  labels.add('exterior', eMap.V4.g, 'Electrode', [0, 0, 0.02], 20, 70);
  labels.add('exterior', tank, 'Salt water: the body', [0.25, 0.62, 0], 50, 50);

  labels.add('heart', heartCore, 'Heart: a flipping battery', [0, 0, 0], 30, 120);
  labels.add('heart', eMap.LA.g, 'About 1 mV at the skin', [0, 0, 0.02], 30, 60);
  labels.add('heart', fieldPlane, 'Field through salt water', [0.3, -0.35, 0], -20, 90);

  labels.add('electrode', insert, 'Ag/AgCl snap', [0.15, 0.142, 0.01], 20, 110);
  labels.add('electrode', insert, 'Electrolyte gel', [0.26, 0.06, 0.01], -15, 150);
  labels.add('electrode', insert, 'Skin', [0.5, -0.08, 0.01], -10, 80);
  labels.add('electrode', insert, 'Cl⁻ ions in', [-0.18, 0.07, 0.01], -150, 60);
  labels.add('electrode', insert, 'Electrons out', [0.55, 0.41, 0], 40, 50);

  for (const id of ['RA', 'LA', 'LL']) labels.add('leads', eMap[id].g, id, [0, 0, 0.02], id === 'RA' ? 150 : id === 'LA' ? 30 : -30, 40);
  for (const s of sides) labels.add('leads', s.anchor, `Lead ${s.name}`, [0, 0, 0], s.name === 'I' ? 90 : s.name === 'II' ? -150 : -10, 45);
  labels.add('leads', wct, 'Central terminal', [0, 0, 0], 95, 120);
  labels.add('leads', eMap.V5.g, 'V1–V6 chest leads', [0, 0, 0.02], -60, 70);

  labels.add('noise', noiseTr[0].group, 'RA input: hum + heart', [NOISE_LEN, 0.05, 0], 20, 40);
  labels.add('noise', noiseTr[1].group, 'LA input: same hum', [NOISE_LEN, 0.05, 0], 20, 40);
  labels.add('noise', noiseTr[2].group, 'Difference: heart only', [NOISE_LEN * 0.35, 0.03, 0], 70, 40);
  labels.add('noise', inAmp, 'Instrumentation amp', [0, 0.01, 0], -50, 80);
  labels.add('noise', eMap.RL.g, 'Right-leg drive', [0, 0, 0.02], -100, 60);

  labels.add('inside', adc, '24-bit converter', [0, 0.01, 0], 70, 90);
  labels.add('inside', filt, 'Filters 0.05–150 Hz', [0, 0.01, 0], 20, 80);
  labels.add('inside', gapGlow, 'Isolation gap', [0, 0.004, 0.06], -50, 80);
  labels.add('inside', sampleDots, '500 samples a second', [SAMPLE_LEN * 0.5, 0.02, 0], 70, 50);

  const pa = (z, x) => {
    const o = new THREE.Object3D();
    o.position.set(x, PAPER_Y + 0.001, z);
    printer.add(o);
    return o;
  };
  labels.add('paper', printHead, 'Thermal print head', [0.2, 0.015, 0], 60, 60);
  labels.add('paper', pa(0.5, 0.12), '1 mm = 0.04 s', [0, 0, 0], -15, 80);
  labels.add('paper', pa(0.55, 0.06), '5 mm = 0.2 s', [0, 0, 0], -30, 70);
  labels.add('paper', pa(0.52, -0.08), '10 mm = 1 mV', [0, 0, 0], -60, 60);

  // =========================================================================
  // STATE + POSE
  // =========================================================================
  const S = {};
  const DEFAULTS = { reveal: 0, field: 0, insert: 0, ein: 0, noise: 0, inside: 0, ruler: 0, beats: 5 };
  let rulerDrawn = null;

  function pin(state = {}) {
    Object.assign(S, DEFAULTS, state);
    PH0 = frac(R_PHASE - frac(0.3 * S.beats));
    const g = S.reveal > 0.5;
    shellMat.transparent = g;
    shellMat.opacity = g ? 0.1 : 1;
    shellMat.depthWrite = !g;
    shellMat.clearcoat = g ? 0 : 0.25;
    shellMat.needsUpdate = true;
    for (const m of [shellDark, keyMat]) {
      m.transparent = g;
      m.opacity = g ? 0.12 : 1;
      m.depthWrite = !g;
      m.needsUpdate = true;
    }
    for (const o of shellMeshes) {
      o.userData.ghost = g;
      o.userData.noOcclude = g;
      o.castShadow = !g;
    }
    slot.visible = !g;
    fieldPlane.visible = S.field > 0 || S.noise > 0;
    heartG.visible = S.field > 0 || S.ein > 0;
    leadsG.visible = S.ein > 0;
    for (const t of leadTraces) t.group.visible = S.ein > 0;
    noiseG.visible = S.noise > 0;
    for (const m of rlPackets) m.visible = S.noise > 0;
    sampleG.visible = S.inside > 0;
    gapGlow.material.opacity = S.inside > 0 ? 0.9 : 0;
    insert.visible = S.insert > 0;
    if (rulerDrawn !== (S.ruler > 0)) {
      rulerDrawn = S.ruler > 0;
      drawPaper(rulerDrawn);
    }
  }

  const _w = new THREE.Vector3();
  const _r = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);

  function drawScreen(tau) {
    const { g, c } = scr;
    const W = c.width;
    const H = c.height;
    g.fillStyle = '#05080a';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#5cf2a0';
    g.font = 'bold 26px sans-serif';
    g.fillText('HR 75', 18, 34);
    g.font = '18px sans-serif';
    g.fillStyle = '#8fb8a6';
    g.fillText('25 mm/s   10 mm/mV   0.05–150 Hz', 150, 32);
    const cols = [['I', 'II', 'III', 'aVR', 'aVL', 'aVF'], ['V1', 'V2', 'V3', 'V4', 'V5', 'V6']];
    const top = 54;
    const rowH = (H - top - 10) / 6;
    const colW = W / 2;
    const WIN = 2.0;
    g.lineWidth = 2;
    g.strokeStyle = '#5cf2a0';
    cols.forEach((col, ci) => {
      col.forEach((lead, ri) => {
        const y0 = top + rowH * (ri + 0.6);
        const x0 = ci * colW + 44;
        const w = colW - 60;
        g.fillStyle = '#7fa898';
        g.font = '15px sans-serif';
        g.fillText(lead, ci * colW + 8, y0 + 5);
        g.beginPath();
        for (let i = 0; i <= 120; i++) {
          const x = i / 120;
          const v = leadValue(lead, tau - (1 - x) * WIN);
          const yy = y0 - v * rowH * 0.42;
          if (i === 0) g.moveTo(x0 + x * w, yy);
          else g.lineTo(x0 + x * w, yy);
        }
        g.stroke();
      });
    });
    scr.tex.needsUpdate = true;
  }

  function tick(u) {
    const beats = S.beats;
    const tau = u * beats * BEAT_S; // signal seconds
    heartVector(beatPhase(tau), _hv);

    drawScreen(tau);
    paperTex.tex.offset.x = -u * (beats / 5);

    // thermal head: the elements under each row's pen position glow
    PAPER_ROWS.forEach(([lead, mid], i) => {
      const v = leadValue(lead, tau);
      hotDots[i].position.x = -PAPER_W / 2 + (mid + v * 10) * MM;
    });

    // dipole
    if (heartG.visible) {
      const hv = _w.copy(_hv);
      if (S.ein > 0) hv.z = 0; // frontal-plane view for the triangle
      const mag = hv.length();
      const L = (0.36 * mag) / 1.15;
      const show = L > 0.012;
      arrowG.visible = show;
      posPole.visible = negPole.visible = show;
      if (show) {
        const dir = hv.clone().normalize();
        arrowG.quaternion.setFromUnitVectors(Y, dir);
        arrowG.position.copy(dir).multiplyScalar(-L / 2);
        shaft.scale.y = Math.max(0.001, L - 0.06);
        shaft.position.y = (L - 0.06) / 2;
        tip.position.y = L - 0.035;
        posPole.position.copy(dir).multiplyScalar(L / 2 + 0.02);
        negPole.position.copy(dir).multiplyScalar(-L / 2 - 0.02);
        const sc = Math.min(1, mag / 0.4) * 0.6 + 0.4;
        posPole.scale.setScalar(sc);
        negPole.scale.setScalar(sc);
      }
    }
    fieldU.uP.value.set(_hv.x, _hv.y).multiplyScalar(S.field > 0 ? 1 : 0);
    fieldU.uOn.value = S.field > 0 ? 1 : 0;
    fieldU.uHum.value = S.noise > 0 ? 0.5 + 0.5 * Math.sin(TAU * 13 * u) : 0;

    // electrode halos: the potential the dipole puts at each site
    const halosOn = S.field > 0;
    for (const e of ELECTRODES) {
      const em = eMap[e.id];
      if (!halosOn) {
        em.halo.material.opacity = 0;
        continue;
      }
      _r.copy(em.local).sub(HEART);
      const d = _r.length();
      const phi = (_hv.dot(_r) / (d * d * d)) * 0.2;
      const a = Math.min(1, Math.abs(phi));
      em.halo.material.color.set(phi > 0 ? 0xff7a48 : 0x4aa0ff);
      em.halo.material.opacity = 0.15 + 0.85 * a;
    }

    // Einthoven
    if (S.ein > 0) {
      for (const s of sides) {
        const v = leadValue(s.name, tau);
        const len = Math.max(0.002, Math.abs(v) * 0.42);
        s.bar.scale.y = len;
        s.bar.material = v >= 0 ? posBar : negBar;
      }
      for (const t of leadTraces) {
        t.set((x) => leadValue(t.name, tau - (1 - x) * 2.0) * 0.12);
      }
    }

    // noise
    if (S.noise > 0) {
      const WIN = 0.8;
      const hum = (tt) => Math.sin(TAU * 50 * tt) * 0.075 + Math.sin(TAU * 150 * tt + 0.7) * 0.012;
      noiseTr[0].set((x) => {
        const tt = tau - (1 - x) * WIN;
        return hum(tt) - 0.5 * leadValue('I', tt) * 0.06;
      });
      noiseTr[1].set((x) => {
        const tt = tau - (1 - x) * WIN;
        return hum(tt) + 0.5 * leadValue('I', tt) * 0.06;
      });
      noiseTr[2].set((x) => leadValue('I', tau - (1 - x) * WIN) * 0.14);
      const rlc = wireCurves.RL;
      rlPackets.forEach((m, i) => {
        const q = frac(u * 3 + i / 7);
        rlc.getPointAt(1 - q, m.position); // yoke -> electrode
      });
      inAmpMat.emissiveIntensity = 0.6 + 0.4 * Math.sin(TAU * 3 * u);
      rldMat.emissiveIntensity = 0.6 + 0.4 * Math.sin(TAU * 3 * u + 1.5);
    } else {
      inAmpMat.emissiveIntensity = 0;
      rldMat.emissiveIntensity = 0;
    }

    // inside: sample dots at a true 500 per second
    if (S.inside > 0) {
      sampleTr.set((x) => leadValue('II', tau - (1 - x) * SAMPLE_WIN) * 0.1);
      const m4 = new THREE.Matrix4();
      const t0 = tau - SAMPLE_WIN;
      const k0 = Math.ceil(t0 * 500);
      for (let i = 0; i < NS; i++) {
        const tk = (k0 + i) / 500;
        const x = (tk - t0) / SAMPLE_WIN;
        if (x > 1) {
          m4.makeScale(0, 0, 0);
        } else {
          m4.makeTranslation(x * SAMPLE_LEN, leadValue('II', tk) * 0.1, 0.002);
        }
        sampleDots.setMatrixAt(i, m4);
      }
      sampleDots.instanceMatrix.needsUpdate = true;
      adcMat.emissiveIntensity = 0.5 + 0.5 * Math.sin(TAU * 5 * u);
      filtMat.emissiveIntensity = 0.4;
      isoMat.emissiveIntensity = 0.7;
    } else {
      adcMat.emissiveIntensity = 0;
      filtMat.emissiveIntensity = 0;
      isoMat.emissiveIntensity = 0;
    }

    // macro insert
    if (S.insert > 0) {
      for (const m of ions) {
        const q = frac(u * 3 + m.userData.ph);
        m.position.set(m.userData.x * (1 - 0.6 * q), -0.02 + q * 0.15, m.userData.z);
        const f = q > 0.88 ? 1 - (q - 0.88) / 0.12 : Math.min(1, q / 0.08);
        m.scale.setScalar(Math.max(0.001, f));
      }
      for (const m of electrons) {
        const q = frac(u * 3 + m.userData.ph);
        eCurve.getPointAt(q, m.position);
        const f = q < 0.06 ? q / 0.06 : q > 0.94 ? (1 - q) / 0.06 : 1;
        m.scale.setScalar(Math.max(0.001, f));
      }
    }
  }

  pin({});
  tick(0.3);

  return {
    group: root,
    pin,
    tick,
    setLabels: labels.setLabels,
    parts: { cart, headG, shell, screenPivot, printer, paper, board, tank, heartG, leadsG, noiseG, sampleG, insert, yoke, trunk },
  };
}
