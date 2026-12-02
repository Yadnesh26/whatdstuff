import * as THREE from 'three';
import { materials, rod, disc } from '../../framework/parts.js';
import { beveledBox, tubeAlong, coil, lathe } from '../../framework/geometry.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A classic agitator TOP LOADER and a FRONT LOADER, side by side on the studio
// floor (no plinth — they stand where they would in a laundry row, fronts
// aligned). Both are the same machine underneath — a perforated drum spinning
// inside a sealed tub — with the drum's axis turned ninety degrees.
//
// PROPORTIONS (US 27" class, one model unit = 0.45 m):
//   width   686 mm -> 1.52 (both)
//   top loader   body 915 mm -> 2.03, console top 1090 mm -> 2.42, depth 686 -> 1.52
//                basket ~560 mm dia x 500 mm deep -> r 0.62 x 1.12
//   front loader 990 mm tall -> 2.2, depth 790 mm -> 1.76
//                drum ~540 mm dia -> r 0.6, ~440 mm deep -> 0.98, axis ~500 mm up -> 1.12
//
// MECHANISM (researched): Front loader — horizontal axis, three lifters carry
// the load up the wall and gravity drops it (~50 rpm wash), water only in the
// bottom of the drum (~10-15 gal / load); spins ~1,200-1,300 rpm, ~500 g at a
// 0.27 m drum wall. Hangs on two springs + two friction dampers.
// Classic top loader — vertical axis, so turning the basket only carries the
// load round; a central agitator oscillates back and forth (basket held still)
// and the load rolls over: down the post, out along the floor, up the wall.
// That needs the clothes floating, so the tub fills to cover them (~30-40 gal).
// Spin: a clutch locks basket + agitator together, ~660-700 rpm, ~150 g at a
// 0.28 m basket wall. The whole tub hangs from four spring rods anchored at the
// cabinet's top corners; a liquid-filled balance ring rides the basket rim.
//
// STATE SCALARS (one pose fn, `set({...})`):
//   reveal    0 sealed cabinets -> 1 cabinets ghosted, tubs translucent
//   axisVis   0..1 axis lines + gravity arrows
//   flow      phase clock for droplets / slosh — whole cycles per lap
//   tlBasket  top-loader basket angle (rad) — whole turns per lap
//   tlAgit    agitator angle ON TOP of the basket (rad) — sin of whole strokes
//   tlRoll    rollover phase (cycles) — whole cycles per lap
//   tlRest    1 = load lies on the basket floor and rides round with it
//   tlSpin    1 = load pinned to the basket wall (spin)
//   tlFill    0..1 water column height
//   flDrum    front-loader drum angle (rad) — whole turns per lap
//   flSpin    1 = load pinned to the drum wall (spin)
//   flFill    0..1 water segment level
//   sprayVis  0..1 spin-cycle droplets in both machines
//   shake     0..1 out-of-balance tub excursion (rides each drum angle)

// --- one-scale layout --------------------------------------------------------
const HALF_W = 0.76;
const FRONT_Z = 0.8; // both fronts on one line, like an installed laundry row
const TL_X = -1.05;
const FL_X = 1.05;

// top loader
const TL_TOP = 2.03; // the deck the lid sits in
const TL_BACK = FRONT_Z - 1.52; // -0.72
const TL_CZ = (FRONT_Z + TL_BACK) / 2; // 0.04 — basket centre in depth
const CONSOLE_Z0 = TL_BACK;
const CONSOLE_Z1 = -0.55;
const CONSOLE_TOP = 2.42;
const OPENING_R = 0.5;
const TL_TUB_R = 0.68; // inner
const TL_TUB_OUT = 0.71;
const TL_TUB_Y0 = 0.62;
const TL_TUB_Y1 = 1.93;
const BASKET_R = 0.62;
const BASKET_Y0 = 0.72;
const BASKET_Y1 = 1.84;
const TL_WATER_FULL = 1.66; // water top when tlFill = 1 — just over the load
const ROLL_RC = 0.39; // rollover loop: centre radius / half-width / centre y / half-height
const ROLL_AR = 0.14;
const ROLL_YC = 1.24;
const ROLL_AY = 0.3;

// front loader
const FL_H = 2.2;
const FL_BACK = FRONT_Z - 1.76; // -0.96
const AXIS_Y = 1.12;
const FL_TUB_Z = 0.02;
const DRUM_R = 0.6;
const DRUM_LEN = 0.98;
const FL_TUB_R = 0.66;
const FL_TUB_OUT = 0.69;
const FL_TUB_LEN = 1.1;
const MOUTH_R = 0.42;
const DOOR_HOLE_R = 0.44;
const BEZEL_R = 0.5;
const FL_WATER_LEVEL = 0.33; // fraction of the tub diameter at flFill = 1
const CARRY_R = DRUM_R - 0.14;
const ANG_PICKUP = -1.95;
const ANG_RELEASE = 0.92;
const CARRY_END = 0.58;

// Fixed cutaways (the walls never rotate — their perforation pattern slides
// instead, so the opening stays facing the camera while the drum turns).
// Top loader: a wedge out of the basket + tub facing the front (+Z).
const TL_GAP = 1.9;
// Front loader: a slot down the right-hand side of drum + tub, phi measured in
// the XY plane from +X — the side the lifters carry the load up.
const FL_GAP0 = -0.7;
const FL_GAP1 = 1.05;
// CylinderGeometry rotated +90deg about X puts theta at phi + PI/2
const FL_THETA_START = FL_GAP1 + Math.PI / 2;
const FL_THETA_LEN = TAU - (FL_GAP1 - FL_GAP0);
const inTlGap = (theta) => Math.abs(Math.atan2(Math.sin(theta), Math.cos(theta))) < TL_GAP / 2 + 0.06;
const inFlGap = (phi) => {
  const p = Math.atan2(Math.sin(phi), Math.cos(phi));
  return p > FL_GAP0 - 0.06 && p < FL_GAP1 + 0.06;
};

const ACCENT = 0x5fd0d8;
const GRAVITY = 0xffb454;

// Deterministic jitter — same garments every render, so captures compare.
let seedN = 24680;
const rnd = () => {
  seedN = (seedN * 16807) % 2147483647;
  return seedN / 2147483647;
};

// Staggered perforations as an alphaMap with alphaTest: REAL cutouts in the
// depth buffer, so the far wall shows through the holes.
function perforationMap(repU, repV) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#000000';
  const n = 5;
  const s = 128 / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = ((i + (j % 2 ? 0.5 : 0)) * s + s * 0.5) % 128;
      ctx.beginPath();
      ctx.arc(x, j * s + s * 0.5, s * 0.19, 0, TAU);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repU, repV);
  tex.anisotropy = 8;
  return tex;
}

function stainless(repU, repV) {
  const m = materials.brushedSteel(0xc9cfd6);
  // maps off: the brushed grain smears into glare bands on a big curved wall
  m.roughnessMap = null;
  m.normalMap = null;
  m.roughness = 0.52;
  m.side = THREE.DoubleSide;
  if (repU) {
    m.alphaMap = perforationMap(repU, repV);
    m.alphaTest = 0.45;
  }
  return m;
}

// Front-loader water: circular segment of the tub section filled to `level`
// (0..1 of the diameter), FIXED point count so two levels morph into each other.
function waterShape(level) {
  const R = FL_TUB_R;
  const s = Math.max(-0.995, Math.min(0.995, (-R + 2 * R * level) / R));
  const a = Math.asin(s);
  const start = Math.PI - a;
  const end = TAU + a;
  const N = 72;
  const M = 10;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const ang = start + (end - start) * (i / N);
    pts.push(new THREE.Vector2(Math.cos(ang) * R, Math.sin(ang) * R));
  }
  const p0 = pts[pts.length - 1];
  const p1 = pts[0];
  for (let i = 1; i < M; i++) {
    const t = i / M;
    pts.push(new THREE.Vector2(p0.x + (p1.x - p0.x) * t, p0.y + (p1.y - p0.y) * t));
  }
  const shape = new THREE.Shape();
  shape.setFromPoints(pts);
  return shape;
}

// rounded rectangle Shape centred on (cx, cy)
function roundRect(cx, cy, w, h, r) {
  const s = new THREE.Shape();
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  s.moveTo(x0 + r, y0);
  s.lineTo(x0 + w - r, y0);
  s.absarc(x0 + w - r, y0 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x0 + w, y0 + h - r);
  s.absarc(x0 + w - r, y0 + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x0 + r, y0 + h);
  s.absarc(x0 + r, y0 + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x0, y0 + r);
  s.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

// A lumpy soft bundle that reads as folded cloth (two octaves of displacement).
const GARMENT_COLORS = [0xe6e8ea, 0x5b86c4, 0x2f4570, 0xc2543f, 0xd8c9a3, 0x6f7580, 0xb8c4cc, 0x8a5f6e];
function makeGarment(i, size) {
  const geo = new THREE.IcosahedronGeometry(size, 3);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const [p1, p2, p3] = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k);
    const n = v.clone().normalize();
    const bump =
      1 +
      0.15 * Math.sin(n.x * 3.1 + p1) +
      0.11 * Math.sin(n.y * 2.6 + p2) +
      0.09 * Math.sin(n.z * 3.7 + p3) +
      0.08 * Math.sin(n.x * 6.7 + n.y * 5.3 + p1 * 2) +
      0.06 * Math.sin(n.y * 7.9 + n.z * 6.1 + p2 * 2);
    pos.setXYZ(k, v.x * bump, v.y * bump * 0.72, v.z * bump * 1.18);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshPhysicalMaterial({
    color: GARMENT_COLORS[i % GARMENT_COLORS.length],
    metalness: 0,
    roughness: 0.95,
    sheen: 0.4,
    sheenRoughness: 0.8,
  });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.scale.setScalar(0.85 + rnd() * 0.4);
  return m;
}

function waterMaterial() {
  // plain transparent water — NEVER transmission: it sits inside ghosted tubs
  return new THREE.MeshPhysicalMaterial({
    color: 0x49b6e8,
    metalness: 0,
    roughness: 0.18,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function fadeGlow(color, intensity) {
  const m = materials.glow(color, intensity);
  m.transparent = true;
  m.opacity = 0;
  m.depthWrite = false;
  return m;
}

// A droplet pool: streaks flung from the load out to the tub wall.
function makeSpray(parent, count) {
  const geo = new THREE.SphereGeometry(0.02, 10, 8);
  const out = [];
  for (let i = 0; i < count; i++) {
    const d = new THREE.Mesh(geo, fadeGlow(0xd6f0ff, 1.5));
    parent.add(d);
    out.push({ mesh: d, seed: i / count, u: rnd() });
  }
  return out;
}

const UP = new THREE.Vector3(0, 1, 0);
const vDir = new THREE.Vector3();
const quat = new THREE.Quaternion();
// aim a +Y, origin-at-base mesh from a to b, scaling it to the gap
function aim(mesh, a, b, lengthScale = 1) {
  vDir.subVectors(b, a);
  const len = vDir.length();
  mesh.position.copy(a);
  quat.setFromUnitVectors(UP, vDir.normalize());
  mesh.quaternion.copy(quat);
  mesh.scale.set(1, len * lengthScale, 1);
}

export function buildWasherComparison({ scene }) {
  const group = new THREE.Group();
  scene.add(group);

  // --- shared materials --------------------------------------------------------
  const bodyMat = materials.paintedMetal(0xeff1f2); // white enamel cabinets
  bodyMat.roughness = 0.5;
  bodyMat.clearcoat = 0.55;
  bodyMat.clearcoatRoughness = 0.28;
  const trimMat = materials.polymer(0x2a2e33); // base frames — stay opaque
  const panelMat = materials.polymer(0x2a2e33); // console fascia — ghosts
  const knobMat = materials.polymer(0x14161a);
  const chromeMat = materials.chrome(0xc9ced4);
  chromeMat.roughness = 0.22;
  const displayMat = materials.glow(ACCENT, 0.8);
  const tubMat = materials.polymer(0x2f343a);
  tubMat.side = THREE.DoubleSide;
  const lightPlasticMat = materials.polymer(0xd9dde1);
  const steelMat = materials.aluminum(0xb3b9c0);
  steelMat.roughness = 0.7;
  const springMat = materials.brushedSteel(0xb7bdc4);
  springMat.roughness = 0.62;
  const damperMat = materials.polymer(0x3c4148);
  const rubberMat = materials.rubber(0x1b1d20);
  rubberMat.side = THREE.DoubleSide;
  const motorMat = materials.paintedMetal(0x4a5058);
  motorMat.roughness = 0.6;
  const copperMat = materials.aluminum(0xc98c52);
  copperMat.roughness = 0.75;

  const shellMats = []; // cabinet panels — ghost on reveal
  const shellHide = []; // cabinet metal bits — hidden on reveal (metal can't ghost)
  const tubMats = []; // outer tubs — translucent on reveal
  const glassMats = [];

  const labels = calloutSets(['exterior', 'axis', 'front', 'top', 'water', 'spin']);

  // Glowing axis line (+ end beads) and a gravity arrow — the step-2 argument.
  const axisMats = [];
  const axisMeshes = []; // hidden outright at 0 — GTAO draws opacity-0 meshes
  function axisLine(parent, a, b) {
    const mat = fadeGlow(ACCENT, 1.8);
    axisMats.push(mat);
    const line = rod(0.014, 1, mat, 10);
    aim(line, new THREE.Vector3(...a), new THREE.Vector3(...b));
    parent.add(line);
    axisMeshes.push(line);
    for (const p of [a, b]) {
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 10), mat);
      bead.position.set(...p);
      parent.add(bead);
      axisMeshes.push(bead);
    }
  }
  function gravityArrow(parent, top, length) {
    const mat = fadeGlow(GRAVITY, 1.6);
    axisMats.push(mat);
    const shaft = rod(0.022, length - 0.12, mat, 12);
    shaft.rotation.x = Math.PI; // grows downward from `top`
    shaft.position.set(...top);
    parent.add(shaft);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 16), mat);
    head.rotation.x = Math.PI;
    head.position.set(top[0], top[1] - length + 0.07, top[2]);
    parent.add(head);
    axisMeshes.push(shaft, head);
  }

  // ============================================================================
  //  TOP LOADER (left)
  // ============================================================================
  const tl = (() => {
    const g = new THREE.Group();
    g.position.x = TL_X;
    group.add(g);

    const cab = new THREE.Group();
    g.add(cab);

    const base = beveledBox(1.52, 0.08, 1.5, trimMat, 0.015);
    base.position.set(0, 0.04, TL_CZ);
    base.receiveShadow = true;
    cab.add(base);

    const bodyH = TL_TOP - 0.08 - 0.04;
    for (const sx of [-1, 1]) {
      const side = beveledBox(0.032, bodyH, 1.5, bodyMat, 0.01);
      side.position.set(sx * (HALF_W - 0.016), 0.08 + bodyH / 2, TL_CZ);
      cab.add(side);
      shellMats.push(side);
    }
    const front = beveledBox(1.52 - 0.06, bodyH, 0.032, bodyMat, 0.01);
    front.position.set(0, 0.08 + bodyH / 2, FRONT_Z - 0.016);
    cab.add(front);
    shellMats.push(front);
    const back = beveledBox(1.52 - 0.06, bodyH, 0.03, bodyMat, 0.01);
    back.position.set(0, 0.08 + bodyH / 2, TL_BACK + 0.015);
    cab.add(back);
    shellMats.push(back);
    const kick = beveledBox(1.44, 0.12, 0.02, panelMat, 0.006);
    kick.position.set(0, 0.16, FRONT_Z + 0.004);
    cab.add(kick);
    shellMats.push(kick);

    // Top deck: one plate with a REAL circular opening into the basket.
    // Shape (x, y) -> world (x, -z) after the -90deg X rotation.
    const deckShape = roundRect(0, -(FRONT_Z + TL_BACK) / 2, 1.52, 1.52, 0.04);
    const hole = new THREE.Path();
    hole.absarc(0, -TL_CZ, OPENING_R, 0, TAU, true);
    deckShape.holes.push(hole);
    const deck = new THREE.Mesh(
      new THREE.ExtrudeGeometry(deckShape, { depth: 0.045, bevelEnabled: false, curveSegments: 48 }),
      bodyMat,
    );
    deck.rotation.x = -Math.PI / 2;
    deck.position.y = TL_TOP - 0.045;
    deck.castShadow = true;
    cab.add(deck);
    shellMats.push(deck);

    // the opening's moulded rim, then the lid over it
    const rim = new THREE.Mesh(new THREE.TorusGeometry(OPENING_R, 0.025, 10, 56), lightPlasticMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, TL_TOP - 0.02, TL_CZ);
    cab.add(rim);
    shellMats.push(rim);

    const lidZ0 = CONSOLE_Z1 + 0.02;
    const lidZ1 = FRONT_Z - 0.06;
    // glass-window lid (a common modern design): a frame with a REAL hole and
    // a tinted pane, so the agitation reads even with the machine sealed
    const lidMid = (lidZ0 + lidZ1) / 2;
    const lidD = lidZ1 - lidZ0;
    const lidShape = roundRect(0, -lidMid, 1.38, lidD, 0.03);
    lidShape.holes.push(roundRect(0, -(lidMid - 0.03), 1.0, lidD * 0.66, 0.06));
    const lid = new THREE.Mesh(
      new THREE.ExtrudeGeometry(lidShape, { depth: 0.04, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 12 }),
      bodyMat,
    );
    lid.rotation.x = -Math.PI / 2;
    lid.position.y = TL_TOP + 0.008;
    lid.castShadow = true;
    cab.add(lid);
    shellMats.push(lid);
    const lidGlass = materials.glass(0xb8cad8, 0.16);
    lidGlass.userData.base = 0.16;
    glassMats.push(lidGlass);
    const pane = beveledBox(1.03, 0.012, lidD * 0.68, lidGlass, 0.004);
    pane.position.set(0, TL_TOP + 0.03, lidMid - 0.03);
    cab.add(pane);
    const lidPull = beveledBox(0.34, 0.03, 0.05, knobMat, 0.01);
    lidPull.position.set(0, TL_TOP + 0.03, lidZ1 + 0.01);
    cab.add(lidPull);
    shellMats.push(lidPull);
    for (const sx of [-1, 1]) {
      const hinge = beveledBox(0.12, 0.035, 0.05, knobMat, 0.01);
      hinge.position.set(sx * 0.48, TL_TOP + 0.02, lidZ0 - 0.005);
      cab.add(hinge);
      shellMats.push(hinge);
    }

    // backsplash console: dial, display, buttons on its angled front face
    const consoleD = CONSOLE_Z1 - CONSOLE_Z0;
    const consoleH = CONSOLE_TOP - TL_TOP;
    const con = beveledBox(1.52, consoleH, consoleD, bodyMat, 0.03);
    con.position.set(0, TL_TOP + consoleH / 2, (CONSOLE_Z0 + CONSOLE_Z1) / 2);
    cab.add(con);
    shellMats.push(con);
    const fascia = beveledBox(1.4, consoleH * 0.66, 0.02, panelMat, 0.008);
    fascia.position.set(0, TL_TOP + consoleH * 0.5, CONSOLE_Z1 + 0.006);
    cab.add(fascia);
    shellMats.push(fascia);
    const dial = disc(0.1, 0.04, knobMat, 32);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(-0.36, TL_TOP + consoleH * 0.5, CONSOLE_Z1 + 0.03);
    cab.add(dial);
    shellMats.push(dial);
    const dialMark = beveledBox(0.014, 0.055, 0.012, chromeMat, 0.004);
    dialMark.position.set(-0.36, TL_TOP + consoleH * 0.5 + 0.055, CONSOLE_Z1 + 0.052);
    cab.add(dialMark);
    shellHide.push(dialMark);
    const disp = beveledBox(0.3, 0.08, 0.012, displayMat, 0.004);
    disp.position.set(0.12, TL_TOP + consoleH * 0.52, CONSOLE_Z1 + 0.02);
    cab.add(disp);
    shellMats.push(disp);
    for (let i = 0; i < 3; i++) {
      const b = beveledBox(0.06, 0.05, 0.016, knobMat, 0.006);
      b.position.set(0.4 + i * 0.1, TL_TOP + consoleH * 0.5, CONSOLE_Z1 + 0.02);
      cab.add(b);
      shellMats.push(b);
    }

    // --- tub assembly: everything that hangs (and sways) ------------------------
    const tub = new THREE.Group();
    tub.position.set(0, 0, TL_CZ);
    g.add(tub);

    const tubH = TL_TUB_Y1 - TL_TUB_Y0;
    const tubWall = new THREE.Mesh(
      new THREE.CylinderGeometry(TL_TUB_OUT, TL_TUB_OUT, tubH, 56, 1, true, TL_GAP / 2, TAU - TL_GAP),
      tubMat,
    );
    tubWall.position.y = TL_TUB_Y0 + tubH / 2;
    tubWall.castShadow = true;
    tub.add(tubWall);
    tubMats.push(tubWall);
    const tubFloor = new THREE.Mesh(new THREE.CylinderGeometry(TL_TUB_OUT, TL_TUB_OUT * 0.92, 0.05, 56), tubMat);
    tubFloor.position.y = TL_TUB_Y0 - 0.025;
    tub.add(tubFloor);
    tubMats.push(tubFloor);
    // tub ring: the annular cover that narrows the top down to the opening
    const tubRingGeo = new THREE.RingGeometry(OPENING_R + 0.02, TL_TUB_OUT, 56);
    tubRingGeo.rotateX(-Math.PI / 2);
    const tubRing = new THREE.Mesh(tubRingGeo, tubMat);
    tubRing.position.y = TL_TUB_Y1;
    tub.add(tubRing);
    tubMats.push(tubRing);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      if (inTlGap(Math.PI / 2 - a)) continue; // theta from +Z of (cos a, sin a)
      const rib = beveledBox(0.02, tubH * 0.86, 0.035, tubMat, 0.006);
      rib.position.set(Math.cos(a) * (TL_TUB_OUT + 0.012), TL_TUB_Y0 + tubH / 2, Math.sin(a) * (TL_TUB_OUT + 0.012));
      rib.rotation.y = -a;
      tub.add(rib);
      tubMats.push(rib);
    }

    // basket: the perforated stainless drum — turns only to spin
    const basket = new THREE.Group();
    tub.add(basket);
    const basketH = BASKET_Y1 - BASKET_Y0;
    // the wall is STATIC (in the tub, not the basket) so the cutaway stays put;
    // its holes slide via the alphaMap offset in pose()
    const basketWallMat = stainless((28 * (TAU - TL_GAP)) / TAU, 8);
    const basketWall = new THREE.Mesh(
      new THREE.CylinderGeometry(BASKET_R, BASKET_R, basketH, 72, 1, true, TL_GAP / 2, TAU - TL_GAP),
      basketWallMat,
    );
    basketWall.position.y = BASKET_Y0 + basketH / 2;
    basketWall.castShadow = true;
    tub.add(basketWall);
    const basketFloor = disc(BASKET_R, 0.03, stainless(), 64);
    basketFloor.position.y = BASKET_Y0;
    basket.add(basketFloor);
    // liquid-filled balance ring on the rim (sloshes against an uneven load)
    const balanceRing = new THREE.Mesh(
      new THREE.TorusGeometry(BASKET_R - 0.05, 0.055, 14, 64),
      materials.polymer(0x3a4047),
    );
    balanceRing.rotation.x = Math.PI / 2;
    balanceRing.position.y = BASKET_Y1 + 0.02;
    basket.add(balanceRing);

    // agitator: finned skirt + tall post with a spiral (dual-action) top
    const agitator = new THREE.Group();
    tub.add(agitator);
    const agMat = materials.polymer(0xe4e7ea);
    agMat.roughness = 0.45;
    agMat.side = THREE.DoubleSide;
    const agBody = lathe(
      [
        [0.0, BASKET_Y0 + 0.02],
        [0.42, BASKET_Y0 + 0.02],
        [0.42, BASKET_Y0 + 0.05],
        [0.33, BASKET_Y0 + 0.11],
        [0.2, BASKET_Y0 + 0.22],
        [0.145, BASKET_Y0 + 0.36],
        [0.125, 1.3],
        [0.11, 1.7],
        [0.09, 1.77],
        [0.0, 1.79],
      ],
      agMat,
      48,
    );
    agitator.add(agBody);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const fin = beveledBox(0.26, 0.15, 0.04, agMat, 0.012);
      fin.position.set(Math.cos(a) * 0.29, BASKET_Y0 + 0.13, Math.sin(a) * 0.29);
      fin.rotation.y = -a;
      fin.rotation.z = -0.32;
      agitator.add(fin);
    }
    for (let k = 0; k < 3; k++) {
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const u = i / 24;
        const a = (k / 3) * TAU + u * TAU * 0.9;
        const r = 0.15 - 0.03 * u;
        pts.push([Math.cos(a) * r, 1.06 + u * 0.5, Math.sin(a) * r]);
      }
      agitator.add(tubeAlong(pts, 0.018, agMat, { tubularSegments: 48, radialSegments: 8 }));
    }
    // the cap pokes through the waterline (as real ones do); three grip ribs
    // on it make the twist readable through the glass lid
    const capMat = materials.polymer(0x8a949e);
    const agCap = disc(0.1, 0.03, capMat, 28);
    agCap.position.y = 1.79;
    agitator.add(agCap);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      const grip = beveledBox(0.17, 0.035, 0.03, capMat, 0.01);
      grip.position.set(Math.cos(a) * 0.05, 1.815, Math.sin(a) * 0.05);
      grip.rotation.y = -a;
      agitator.add(grip);
    }

    // drive under the tub: shaft, clutch/gearcase, motor (moves with the tub)
    const shaft = rod(0.035, BASKET_Y0 - 0.5, steelMat, 14);
    shaft.position.y = 0.5;
    tub.add(shaft);
    const gearcase = beveledBox(0.5, 0.17, 0.42, motorMat, 0.03);
    gearcase.position.y = 0.47;
    tub.add(gearcase);
    const clutch = disc(0.16, 0.05, steelMat, 32);
    clutch.position.y = 0.58;
    tub.add(clutch);
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.2, 32), motorMat);
    motor.position.set(0, 0.28, 0);
    motor.castShadow = true;
    tub.add(motor);
    const winding = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.03, 10, 40), copperMat);
    winding.rotation.x = Math.PI / 2;
    winding.position.set(0, 0.28, 0);
    tub.add(winding);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const fin = beveledBox(0.02, 0.17, 0.05, motorMat, 0.005);
      fin.position.set(Math.cos(a) * 0.2, 0.28, Math.sin(a) * 0.2);
      fin.rotation.y = -a;
      tub.add(fin);
    }

    // clothes + water + spray
    const garments = [];
    for (let i = 0; i < 8; i++) {
      const m = makeGarment(i, 0.11);
      tub.add(m);
      garments.push({ mesh: m, seed: i / 8, az: (i / 8) * TAU + rnd() * 0.4, k: i % 4 });
    }
    const waterMat = waterMaterial();
    // a pie with the same front wedge cut out, so the cutaway shows the water's
    // cut faces. Shape -Y maps to world +Z after the rotation, so the gap is
    // centred on phi = -PI/2 in shape space.
    const pie = new THREE.Shape();
    pie.moveTo(0, 0);
    const wr = TL_TUB_R - 0.01;
    for (let i = 0; i <= 64; i++) {
      const ph = -Math.PI / 2 + TL_GAP / 2 + (i / 64) * (TAU - TL_GAP);
      pie.lineTo(Math.cos(ph) * wr, Math.sin(ph) * wr);
    }
    pie.closePath();
    const waterGeo = new THREE.ExtrudeGeometry(pie, { depth: 1, bevelEnabled: false, curveSegments: 1 });
    waterGeo.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.y = TL_TUB_Y0;
    tub.add(water);
    const spray = makeSpray(tub, 34);

    // four suspension rods: cabinet top corners -> spring cups at the tub base
    const rods = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const anchor = new THREE.Vector3(sx * 0.66, 1.97, TL_CZ + sz * 0.64);
      const local = new THREE.Vector3(sx * 0.53, TL_TUB_Y0 + 0.06, sz * 0.53);
      const ear = beveledBox(0.1, 0.05, 0.1, tubMat, 0.012);
      ear.position.copy(local);
      tub.add(ear);
      tubMats.push(ear);
      const r = rod(0.011, 1, springMat, 10);
      g.add(r);
      const cup = rod(0.045, 1, damperMat, 16);
      g.add(cup);
      const mount = beveledBox(0.08, 0.04, 0.08, trimMat, 0.01);
      mount.position.copy(anchor);
      g.add(mount);
      rods.push({ rod: r, cup, anchor, local });
    }

    // axis + gravity (step 2)
    axisLine(g, [0, 0.42, TL_CZ], [0, 2.32, TL_CZ]);
    gravityArrow(g, [0.42, 1.78, FRONT_Z + 0.12], 0.84);

    // --- callouts ----------------------------------------------------------------
    // on the lid's front pull — the straight-on camera sits below the lid surface
    labels.add('exterior', cab, 'Glass lid — loads from the top', [0.3, TL_TOP + 0.04, 0.45], 55, 70);
    labels.add('exterior', cab, 'Control console', [0.2, TL_TOP + 0.3, CONSOLE_Z1 + 0.02], 75, 64);
    labels.add('axis', g, 'Vertical axis', [0, 2.32, TL_CZ], 80, 46);
    labels.add('axis', g, 'Gravity: along the axis', [0.42, 1.3, FRONT_Z + 0.12], 135, 40);
    labels.add('top', agitator, 'Agitator — twists back and forth', [0, 1.62, 0.1], 62, 110);
    // on the (static, axisymmetric) skirt surface — a fin anchor would swing away
    labels.add('top', tub, 'Fins push the load outward', [0.04, BASKET_Y0 + 0.09, 0.37], -20, 80);
    labels.add('top', tub, 'Water covers the whole load', [0.42, TL_WATER_FULL, -0.42], 50, 50);
    labels.add('water', tub, 'Top loader: 30–40 gal (~130 L)', [0.55, TL_WATER_FULL, 0.25], 75, 80);
    labels.add('spin', tub, '~700 rpm ≈ 150 g', [0.2, BASKET_Y1 + 0.06, BASKET_R - 0.08], 110, 70);
    labels.add('spin', g, 'Suspension rod (×4)', [0.64, 1.75, TL_CZ + 0.62], 160, 40);
    labels.add('spin', tub, 'Motor + clutch', [0.17, 0.38, 0.12], -150, 50);

    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const tmp = new THREE.Vector3();

    function pose(state) {
      const basketA = state.tlBasket;
      basket.rotation.y = basketA;
      basketWallMat.alphaMap.offset.x = -(basketA / TAU) * 28;
      agitator.rotation.y = basketA + state.tlAgit;

      // the tub sways on its rods — excursion rides the basket angle
      const ex = state.shake * 0.02;
      tub.position.set(Math.cos(basketA) * ex, 0, TL_CZ + Math.sin(basketA) * ex);
      for (const r of rods) {
        vA.copy(r.anchor);
        vB.copy(r.local).add(tub.position);
        aim(r.rod, vA, vB);
        tmp.copy(vB).lerp(vA, 0.2);
        aim(r.cup, vB, tmp); // spring cup: the bottom fifth of the rod
      }

      // water column
      const f = clamp01(state.tlFill);
      water.scale.y = Math.max(0.001, f * (TL_WATER_FULL - TL_TUB_Y0));
      water.visible = f > 0.002;
      waterMat.opacity = Math.min(1, f * 4) * 0.42;

      // load: rollover -> resting on the floor -> pinned to the wall
      const rest = clamp01(state.tlRest);
      const spin = clamp01(state.tlSpin);
      garments.forEach((gm, i) => {
        // rollover: down at the post, out along the floor, up the wall, back in
        const th = Math.PI + (state.tlRoll + gm.seed) * TAU;
        let r = ROLL_RC + ROLL_AR * Math.cos(th);
        let y = ROLL_YC + ROLL_AY * Math.sin(th);
        // the load drifts a little with each stroke, lagging the agitator
        let az = gm.az + state.tlAgit * 0.3 + state.tlBasket;
        // resting heap on the floor, riding round with the basket
        const rr = 0.3 + 0.16 * (gm.k % 2);
        const ry = BASKET_Y0 + 0.24 + 0.1 * Math.floor(gm.k / 2);
        r += (rr - r) * rest;
        y += (ry - y) * rest;
        // pinned to the wall
        const pr = BASKET_R - 0.09;
        const py = BASKET_Y0 + 0.2 + gm.k * 0.2;
        r += (pr - r) * spin;
        y += (py - y) * spin;
        if (rest > 0.5 || spin > 0.5) az = gm.az + state.tlBasket;
        gm.mesh.position.set(Math.cos(az) * r, y, Math.sin(az) * r);
        gm.mesh.rotation.set(gm.seed * 2.1, -az, th * (1 - Math.max(rest, spin)));
      });

      const vis = clamp01(state.sprayVis);
      spray.forEach((s) => {
        const t = (state.flow * 2 + s.seed) % 1;
        const az = state.tlBasket + s.seed * TAU;
        const travel = smooth(t);
        const r = BASKET_R - 0.06 + (TL_TUB_R - BASKET_R + 0.06) * travel;
        s.mesh.position.set(Math.cos(az) * r, BASKET_Y0 + 0.15 + s.u * 0.85, Math.sin(az) * r);
        s.mesh.rotation.set(0, -az, 0);
        s.mesh.scale.set(1 + 2.4 * travel, 0.85, 0.85);
        s.mesh.material.opacity = vis * clamp01(win(t, 0, 0.1) * (1 - win(t, 0.72, 1)));
        s.mesh.visible = vis > 0;
      });
    }

    return { pose, parts: { basket, agitator, tub, water, garment: garments[0].mesh } };
  })();

  // ============================================================================
  //  FRONT LOADER (right)
  // ============================================================================
  const fl = (() => {
    const g = new THREE.Group();
    g.position.x = FL_X;
    group.add(g);
    const cab = new THREE.Group();
    g.add(cab);
    const depth = FRONT_Z - FL_BACK;
    const cz = (FRONT_Z + FL_BACK) / 2;

    const base = beveledBox(1.52, 0.08, depth - 0.02, trimMat, 0.015);
    base.position.set(0, 0.04, cz);
    base.receiveShadow = true;
    cab.add(base);
    const bodyH = FL_H - 0.08;
    const top = beveledBox(1.52, 0.04, depth, bodyMat, 0.012);
    top.position.set(0, FL_H - 0.02, cz);
    cab.add(top);
    shellMats.push(top);
    for (const sx of [-1, 1]) {
      const side = beveledBox(0.032, bodyH - 0.04, depth - 0.02, bodyMat, 0.01);
      side.position.set(sx * (HALF_W - 0.016), 0.08 + (bodyH - 0.04) / 2, cz);
      cab.add(side);
      shellMats.push(side);
    }
    const back = beveledBox(1.45, bodyH - 0.04, 0.03, bodyMat, 0.01);
    back.position.set(0, 0.08 + (bodyH - 0.04) / 2, FL_BACK + 0.015);
    cab.add(back);
    shellMats.push(back);

    // front panel with a REAL hole for the door
    const fh = bodyH - 0.04;
    const fp = roundRect(0, 0.08 + fh / 2, 1.488, fh, 0.03);
    const doorHole = new THREE.Path();
    doorHole.absarc(0, AXIS_Y, DOOR_HOLE_R, 0, TAU, true);
    fp.holes.push(doorHole);
    const frontPanel = new THREE.Mesh(
      new THREE.ExtrudeGeometry(fp, { depth: 0.03, bevelEnabled: false, curveSegments: 48 }),
      bodyMat,
    );
    frontPanel.position.z = FRONT_Z - 0.03;
    frontPanel.castShadow = true;
    cab.add(frontPanel);
    shellMats.push(frontPanel);

    // control band: drawer left, display + dial right
    const bandY = 1.98;
    const drawer = beveledBox(0.5, 0.2, 0.03, materials.polymer(0x3a4046), 0.008);
    drawer.position.set(-0.43, bandY, FRONT_Z + 0.006);
    cab.add(drawer);
    shellMats.push(drawer);
    const drawerHandle = beveledBox(0.2, 0.026, 0.03, knobMat, 0.008);
    drawerHandle.position.set(-0.43, bandY - 0.04, FRONT_Z + 0.03);
    cab.add(drawerHandle);
    shellMats.push(drawerHandle);
    const strip = beveledBox(0.78, 0.22, 0.03, panelMat, 0.008);
    strip.position.set(0.31, bandY, FRONT_Z - 0.002);
    cab.add(strip);
    shellMats.push(strip);
    const dial = disc(0.085, 0.035, knobMat, 32);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(0.52, bandY, FRONT_Z + 0.03);
    cab.add(dial);
    shellMats.push(dial);
    const dialMark = beveledBox(0.012, 0.05, 0.012, chromeMat, 0.004);
    dialMark.position.set(0.52, bandY + 0.05, FRONT_Z + 0.05);
    cab.add(dialMark);
    shellHide.push(dialMark);
    const disp = beveledBox(0.26, 0.07, 0.012, displayMat, 0.004);
    disp.position.set(0.18, bandY + 0.03, FRONT_Z + 0.016);
    cab.add(disp);
    shellMats.push(disp);
    for (let i = 0; i < 3; i++) {
      const b = beveledBox(0.05, 0.045, 0.016, knobMat, 0.006);
      b.position.set(0.08 + i * 0.09, bandY - 0.05, FRONT_Z + 0.016);
      cab.add(b);
      shellMats.push(b);
    }
    const kick = beveledBox(1.44, 0.16, 0.02, panelMat, 0.006);
    kick.position.set(0, 0.18, FRONT_Z + 0.004);
    cab.add(kick);
    shellMats.push(kick);

    // door: bezel, chrome ring, glass bowl, handle
    const door = new THREE.Group();
    door.position.set(0, AXIS_Y, FRONT_Z - 0.01);
    cab.add(door);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(BEZEL_R - 0.05, 0.055, 16, 64), materials.polymer(0x33383e));
    bezel.castShadow = true;
    door.add(bezel);
    shellMats.push(bezel);
    const chromeRing = new THREE.Mesh(new THREE.TorusGeometry(BEZEL_R - 0.05, 0.014, 12, 64), chromeMat);
    chromeRing.position.z = 0.045;
    door.add(chromeRing);
    shellHide.push(chromeRing);
    const glassMat = materials.glass(0xcfe0f0, 0.18);
    glassMat.userData.base = 0.18;
    glassMats.push(glassMat);
    const bowlGeo = new THREE.SphereGeometry(0.6, 40, 20, 0, TAU, 0, 0.63);
    bowlGeo.translate(0, -0.6 * Math.cos(0.63), 0);
    bowlGeo.scale(1, 0.9, 1);
    const bowl = new THREE.Mesh(bowlGeo, glassMat);
    bowl.rotation.x = -Math.PI / 2; // dome bulges back into the drum
    door.add(bowl);
    const handle = beveledBox(0.06, 0.2, 0.06, knobMat, 0.015);
    handle.position.set(BEZEL_R - 0.03, 0, 0.03);
    door.add(handle);
    shellMats.push(handle);

    // --- tub assembly --------------------------------------------------------------
    const tub = new THREE.Group();
    tub.position.set(0, AXIS_Y, FL_TUB_Z);
    g.add(tub);
    const tubWall = new THREE.Mesh(
      new THREE.CylinderGeometry(FL_TUB_OUT, FL_TUB_OUT, FL_TUB_LEN, 56, 1, true, FL_THETA_START, FL_THETA_LEN),
      tubMat,
    );
    tubWall.rotation.x = Math.PI / 2;
    tubWall.castShadow = true;
    tub.add(tubWall);
    tubMats.push(tubWall);
    const tubBack = new THREE.Mesh(new THREE.CylinderGeometry(FL_TUB_OUT, FL_TUB_OUT * 0.9, 0.05, 56), tubMat);
    tubBack.rotation.x = Math.PI / 2;
    tubBack.position.z = -FL_TUB_LEN / 2 - 0.02;
    tub.add(tubBack);
    tubMats.push(tubBack);
    const tubFront = new THREE.Mesh(
      new THREE.CylinderGeometry(DOOR_HOLE_R + 0.02, FL_TUB_OUT, 0.1, 56, 1, true),
      tubMat,
    );
    tubFront.rotation.x = Math.PI / 2;
    tubFront.position.z = FL_TUB_LEN / 2 + 0.05;
    tub.add(tubFront);
    tubMats.push(tubFront);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      if (inFlGap(a)) continue;
      const rib = beveledBox(0.02, 0.035, FL_TUB_LEN * 0.86, tubMat, 0.006);
      rib.position.set(Math.cos(a) * (FL_TUB_OUT + 0.012), Math.sin(a) * (FL_TUB_OUT + 0.012), 0);
      rib.rotation.z = a;
      tub.add(rib);
      tubMats.push(rib);
    }
    // door boot: the rubber seal between tub mouth and cabinet front
    const bootLen = FRONT_Z - 0.03 - (FL_TUB_Z + FL_TUB_LEN / 2 + 0.1);
    const boot = new THREE.Mesh(
      new THREE.CylinderGeometry(DOOR_HOLE_R + 0.01, DOOR_HOLE_R + 0.04, bootLen, 48, 1, true),
      rubberMat,
    );
    boot.rotation.x = Math.PI / 2;
    boot.position.z = FL_TUB_LEN / 2 + 0.1 + bootLen / 2;
    tub.add(boot);
    const bootFold = new THREE.Mesh(new THREE.TorusGeometry(DOOR_HOLE_R + 0.045, 0.03, 12, 48), rubberMat);
    bootFold.position.z = FL_TUB_LEN / 2 + 0.1 + bootLen * 0.45;
    tub.add(bootFold);

    // drum
    const drum = new THREE.Group();
    tub.add(drum);
    // static wall with the side slot; holes slide via the alphaMap offset
    const drumWallMat = stainless((26 * FL_THETA_LEN) / TAU, 7);
    const drumWall = new THREE.Mesh(
      new THREE.CylinderGeometry(DRUM_R, DRUM_R, DRUM_LEN, 72, 1, true, FL_THETA_START, FL_THETA_LEN),
      drumWallMat,
    );
    drumWall.rotation.x = Math.PI / 2;
    drumWall.castShadow = true;
    tub.add(drumWall);
    const drumSolid = stainless();
    const drumBack = new THREE.Mesh(new THREE.CylinderGeometry(DRUM_R, DRUM_R * 0.98, 0.03, 64), drumSolid);
    drumBack.rotation.x = Math.PI / 2;
    drumBack.position.z = -DRUM_LEN / 2 - 0.015;
    drum.add(drumBack);
    const drumLip = new THREE.Mesh(new THREE.CylinderGeometry(MOUTH_R, DRUM_R, 0.09, 64, 1, true), drumSolid);
    drumLip.rotation.x = Math.PI / 2;
    drumLip.position.z = DRUM_LEN / 2 + 0.045;
    drum.add(drumLip);
    const lifterShape = new THREE.Shape();
    lifterShape.moveTo(-0.085, 0);
    lifterShape.lineTo(0.085, 0);
    lifterShape.lineTo(0.03, -0.13);
    lifterShape.lineTo(-0.03, -0.13);
    lifterShape.closePath();
    const lifterGeo = new THREE.ExtrudeGeometry(lifterShape, {
      depth: DRUM_LEN * 0.9,
      bevelEnabled: true,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      bevelSegments: 2,
    });
    lifterGeo.translate(0, 0, -DRUM_LEN * 0.45);
    const lifterMat = materials.polymer(0x5d656f); // dark against the stainless, so the ridges read
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      const lifter = new THREE.Mesh(lifterGeo, lifterMat);
      lifter.castShadow = true;
      lifter.position.set(Math.cos(a) * DRUM_R, Math.sin(a) * DRUM_R, 0);
      lifter.rotation.z = a - Math.PI / 2;
      drum.add(lifter);
    }
    // spider + direct-drive rotor on the back
    const spiderHub = disc(0.11, 0.07, steelMat, 24);
    spiderHub.rotation.x = Math.PI / 2;
    spiderHub.position.z = -DRUM_LEN / 2 - 0.05;
    drum.add(spiderHub);
    const rotor = new THREE.Group();
    rotor.position.z = -FL_TUB_LEN / 2 - 0.12;
    tub.add(rotor);
    const rotorPot = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.09, 48), steelMat);
    rotorPot.rotation.x = Math.PI / 2;
    rotor.add(rotorPot);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const slot = beveledBox(0.05, 0.2, 0.02, motorMat, 0.008);
      slot.position.set(Math.cos(a) * 0.24, Math.sin(a) * 0.24, -0.05);
      slot.rotation.z = a - Math.PI / 2;
      rotor.add(slot);
    }

    // concrete counterweight across the top front of the tub
    const concrete = new THREE.MeshPhysicalMaterial({ color: 0xa8a49a, metalness: 0, roughness: 0.96 });
    const cw = beveledBox(0.9, 0.16, 0.32, concrete, 0.03);
    cw.position.set(0, FL_TUB_OUT + 0.08, FL_TUB_LEN / 2 - 0.2);
    tub.add(cw);

    // clothes + water + spray
    const garments = [];
    for (let i = 0; i < 8; i++) {
      const m = makeGarment(i, 0.12); // full palette incl. the pale ones, so the load reads in the drum
      tub.add(m);
      garments.push({ mesh: m, seed: i / 8, z: -0.3 + (i % 4) * 0.2 + (rnd() - 0.5) * 0.1 });
    }
    const extrudeOpts = { depth: FL_TUB_LEN * 0.94, bevelEnabled: false, curveSegments: 1 };
    const waterGeo = new THREE.ExtrudeGeometry(waterShape(0.02), extrudeOpts);
    waterGeo.translate(0, 0, -FL_TUB_LEN * 0.47);
    const waterHigh = new THREE.ExtrudeGeometry(waterShape(FL_WATER_LEVEL), extrudeOpts);
    waterHigh.translate(0, 0, -FL_TUB_LEN * 0.47);
    waterGeo.morphAttributes.position = [
      new THREE.Float32BufferAttribute(waterHigh.attributes.position.array.slice(), 3),
    ];
    waterHigh.dispose();
    const waterMat = waterMaterial();
    const water = new THREE.Mesh(waterGeo, waterMat);
    tub.add(water);
    const spray = makeSpray(tub, 34);

    // suspension: two springs above, two friction dampers below
    const springs = [];
    for (const sx of [-1, 1]) {
      const anchor = new THREE.Vector3(sx * 0.64, FL_H - 0.1, FL_TUB_Z + 0.12);
      const sp = coil({ turns: 11, radius: 0.045, length: 1, wireRadius: 0.012 }, springMat);
      sp.mesh.geometry.translate(0, 0.5, 0);
      g.add(sp.mesh);
      springs.push({ mesh: sp.mesh, anchor, local: new THREE.Vector3(sx * 0.56, 0.38, 0.12) });
    }
    const dampers = [];
    for (const sx of [-1, 1]) {
      const baseP = new THREE.Vector3(sx * 0.52, 0.1, FL_TUB_Z - 0.06);
      const outer = rod(0.034, 1, damperMat, 16);
      g.add(outer);
      const inner = rod(0.017, 1, steelMat, 12);
      g.add(inner);
      dampers.push({ outer, inner, base: baseP, local: new THREE.Vector3(sx * 0.34, -0.6, -0.06) });
    }

    // axis + gravity (step 2): the gravity arrow crosses the axis at a right angle
    axisLine(g, [0, AXIS_Y, -0.86], [0, AXIS_Y, FRONT_Z + 0.26]);
    gravityArrow(g, [0, AXIS_Y + 0.44, FRONT_Z + 0.12], 0.84);

    // --- callouts ----------------------------------------------------------------
    labels.add('exterior', cab, 'Door — loads from the front', [0.32, AXIS_Y + 0.3, FRONT_Z + 0.02], 30, 66);
    labels.add('exterior', cab, 'Rubber door seal', [-0.26, AXIS_Y - 0.33, FRONT_Z - 0.06], -60, 60);
    labels.add('axis', g, 'Horizontal axis — points at you', [0, AXIS_Y, FRONT_Z + 0.26], -35, 56);
    labels.add('axis', g, 'Gravity: across the axis', [0, AXIS_Y + 0.44, FRONT_Z + 0.12], 15, 80);
    // static, on the carry path just inside the door mouth (r < MOUTH_R), so
    // the straight-on camera sees it — a label riding one lifter spends most
    // of each turn hidden behind the drum lip
    labels.add('front', tub, 'Lifters carry the load up', [Math.cos(0.1) * 0.39, Math.sin(0.1) * 0.39, 0.2], 20, 70);
    labels.add('front', tub, 'Dropped back through the water', [-0.05, 0.05, 0.3], 70, 80);
    labels.add('front', tub, 'Water: just the bottom', [0.36, -FL_TUB_R * 0.55, 0.45], -40, 60);
    labels.add('water', tub, 'Front loader: 10–15 gal (~50 L)', [0.3, -FL_TUB_R * 0.4, 0.45], -50, 70);
    labels.add('spin', tub, '~1,300 rpm ≈ 500 g', [0.38, 0.36, 0.4], 40, 70);

    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const tq = new THREE.Quaternion();

    function pose(state) {
      const a = state.flDrum;
      drum.rotation.z = a;
      drumWallMat.alphaMap.offset.x = -(a / TAU) * 26;
      rotor.rotation.z = a; // direct drive, 1:1
      const ex = state.shake * 0.016;
      tub.position.set(Math.cos(a) * ex, AXIS_Y + Math.sin(a) * ex, FL_TUB_Z);
      for (const s of springs) {
        vA.copy(s.anchor);
        vB.copy(s.local).applyQuaternion(tq).add(tub.position);
        aim(s.mesh, vA, vB);
      }
      for (const d of dampers) {
        vA.copy(d.base);
        vB.copy(d.local).add(tub.position);
        aim(d.outer, vA, vB, 0.62);
        aim(d.inner, vA, vB);
      }

      const f = clamp01(state.flFill);
      water.morphTargetInfluences[0] = f;
      waterMat.opacity = Math.min(1, f * 4) * 0.55;
      water.visible = f > 0.002;
      water.rotation.z = Math.sin(state.flow * TAU) * 0.08 * f;

      const turns = a / TAU;
      const mix = clamp01(state.flSpin);
      garments.forEach((gm) => {
        const pinAng = a + gm.seed * TAU;
        const pinR = DRUM_R - 0.1;
        const px = Math.cos(pinAng) * pinR;
        const py = Math.sin(pinAng) * pinR;
        const p = (((turns + gm.seed) % 1) + 1) % 1;
        let tx;
        let ty;
        if (p < CARRY_END) {
          const u = smooth(p / CARRY_END) * 0.25 + (p / CARRY_END) * 0.75;
          const ang = ANG_PICKUP + (ANG_RELEASE - ANG_PICKUP) * u;
          tx = Math.cos(ang) * CARRY_R;
          ty = Math.sin(ang) * CARRY_R;
        } else {
          const u = (p - CARRY_END) / (1 - CARRY_END);
          const rx = Math.cos(ANG_RELEASE) * CARRY_R;
          const ry = Math.sin(ANG_RELEASE) * CARRY_R;
          const cx = rx - Math.sin(ANG_RELEASE) * 0.34;
          const cy = ry + Math.cos(ANG_RELEASE) * 0.34;
          const exx = Math.cos(ANG_PICKUP) * CARRY_R;
          const eyy = Math.sin(ANG_PICKUP) * CARRY_R;
          const k = 1 - u;
          tx = k * k * rx + 2 * k * u * cx + u * u * exx;
          ty = k * k * ry + 2 * k * u * cy + u * u * eyy;
        }
        gm.mesh.position.set(tx + (px - tx) * mix, ty + (py - ty) * mix, gm.z);
        gm.mesh.rotation.z = a + gm.seed * TAU;
        gm.mesh.rotation.x = gm.seed * 2.1;
      });

      const vis = clamp01(state.sprayVis);
      spray.forEach((s) => {
        const t = (state.flow * 2 + s.seed) % 1;
        const ang = a + s.seed * TAU;
        const travel = smooth(t);
        const r = DRUM_R - 0.08 + (FL_TUB_R - DRUM_R + 0.08) * travel;
        s.mesh.position.set(Math.cos(ang) * r, Math.sin(ang) * r, -0.4 + s.u * 0.8);
        s.mesh.rotation.set(0, 0, ang);
        s.mesh.scale.set(1 + 2.4 * travel, 0.85, 0.85);
        s.mesh.material.opacity = vis * clamp01(win(t, 0, 0.1) * (1 - win(t, 0.72, 1)));
        s.mesh.visible = vis > 0;
      });
    }

    return { pose, parts: { drum, rotor, tub, water, garment: garments[0].mesh } };
  })();

  // ============================================================================
  //  POSE
  // ============================================================================
  const state = {
    reveal: 0,
    axisVis: 0,
    flow: 0,
    tlBasket: 0,
    tlAgit: 0,
    tlRoll: 0,
    tlRest: 0,
    tlSpin: 0,
    tlFill: 0,
    flDrum: 0,
    flSpin: 0,
    flFill: 0,
    sprayVis: 0,
    shake: 0,
  };

  // remember each ghosting material's clearcoat so reveal can zero/restore it
  for (const list of [shellMats, tubMats]) {
    for (const m of list) {
      const mat = m.material;
      if ('clearcoat' in mat && mat.userData.coat === undefined) mat.userData.coat = mat.clearcoat;
    }
  }

  function apply() {
    const r = clamp01(state.reveal);
    tl.pose(state);
    fl.pose(state);

    const av = clamp01(state.axisVis);
    for (const m of axisMats) m.opacity = av * 0.95;
    for (const m of axisMeshes) m.visible = av > 0.01;

    for (const m of shellMats) {
      const mat = m.material;
      mat.transparent = r > 0.02;
      mat.opacity = 1 - r * 0.9;
      mat.depthWrite = r < 0.4;
      if ('clearcoat' in mat) mat.clearcoat = r > 0.5 ? 0 : mat.userData.coat;
    }
    for (const m of shellHide) m.visible = r < 0.5;
    for (const gm of glassMats) gm.opacity = gm.userData.base * (1 - r);
    for (const m of tubMats) {
      const mat = m.material;
      mat.transparent = r > 0.02;
      mat.opacity = 1 - r * 0.8;
      mat.depthWrite = r < 0.4;
      if ('clearcoat' in mat) mat.clearcoat = r > 0.5 ? 0 : mat.userData.coat;
    }
  }
  apply();

  return {
    group,
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    setLabels: labels.setLabels,
    parts: {
      tlBasket: tl.parts.basket,
      agitator: tl.parts.agitator,
      tlTub: tl.parts.tub,
      tlWater: tl.parts.water,
      tlGarment: tl.parts.garment,
      flDrum: fl.parts.drum,
      flTub: fl.parts.tub,
      flWater: fl.parts.water,
      flGarment: fl.parts.garment,
    },
  };
}
