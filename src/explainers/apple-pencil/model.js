import * as THREE from 'three';
import { materials, rod, studioPlinth } from '../../framework/parts.js';
import { beveledBox, lathe, tubeAlong, coil } from '../../framework/geometry.js';
import { calloutSets } from '../../framework/callouts.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';

// An Apple Pencil Pro writing on an iPad Pro, presented as a studio product
// shot: the sealed stylus drawing a line, then the shell ghosted to show the
// parts, then each feature run as its own loop.
//
// MECHANISM (researched — Apple marketing + Kodeco tutorial: "iPad Pro scans
// for a touch at 120 times per second, but when the Pencil is near the screen
// the scan rate doubles to 240"; Apple HIG: hover detected up to 12 mm above
// the display on M2+ iPad Pro; WWDC19 "Introducing PencilKit": the Pencil
// "generates a second hit and touchpoint on the surface" and the iPad uses
// trigonometry on the pair for altitude and azimuth; iFixit Pencil teardown:
// spring-loaded tip whose three conductive ticks meet three on a fixed sensor
// board, 0.329 Wh cell, ~1 g logic board folded in half; iFixit iPad Pro 11"
// guide: Pencil 2 wireless charging coil, alignment magnets, capacitive grid
// flex for taps; Apple Pencil Pro launch copy: squeeze sensor, haptic engine,
// gyroscope barrel roll):
//
//  - The PENCIL is the transmitter. Its tip electrode drives a signal into the
//    iPad's ordinary touch grid; the crossings nearest the tip pick it up
//    strongest. A finger or palm only BLOCKS the grid's own field; it sends
//    nothing. That asymmetry is the whole of palm rejection's starting point.
//  - A SECOND electrode a little way up the cone transmits too. Its spot on
//    the glass lands offset from the tip's toward the barrel, by
//    e·cos(altitude): the spacing gives tilt, the direction gives azimuth.
//  - PRESSURE is measured in the Pencil, not the screen: the nib slides into
//    the body against a spring and a sensor reads the travel. The number goes
//    to the iPad over Bluetooth. (Sensor type is not published — Apple's
//    patents describe sensing the tip's displacement; disclosed as such.)
//  - The flat side carries magnets and a charging coil; the iPad edge has the
//    matching coil and magnets. Attaching is what charges AND pairs it.
//
// HONEST EXAGGERATIONS (said out loud in the copy): the nib's travel is drawn
// ~50x (it is a fraction of a millimetre); the grid is drawn at ~2x the real
// electrode pitch so individual crossings can be seen; the second electrode's
// exact axial position is an estimate.
//
// NO ANATOMY (house rule): the palm is a heat-map contact patch on the grid,
// and taps/squeezes are drawn as rings and arrows on the barrel.
//
// PROPORTIONS (1 unit = 80 mm). Pencil Pro 166 x 8.9 mm -> 2.075 x 0.111
// (R 0.0556), flat side milled to 0.72 R. Nib ~11 mm -> 0.14, tapered body
// cone to 0.36. iPad Pro 11" 249.7 x 177.5 x 5.3 mm -> 3.12 x 2.22 x 0.066,
// bezel ~6.4 mm -> 0.08. Ratios: pencil length / iPad length = 0.665 (real
// 0.665); pencil diameter / iPad thickness = 1.68 (real 1.68).
//
// STATE — one object, one apply(). pin() resets EVERY scalar to DEFAULTS
// before merging, so no step inherits another's mid-lap pose. The pose
// helpers write(), hold(), barrel(), charge() are the only things the
// timelines call, and each is a pure function of its lap fraction u.

// --- layout -----------------------------------------------------------------
const PLINTH_H = 0.24;
const IP_L = 3.12; // iPad long axis along X
const IP_W = 2.22; // short axis along Z
const IP_R = 0.15; // corner radius
const BODY_T = 0.058; // aluminium enclosure
const GLASS_T = 0.008; // cover glass
const IP_T = BODY_T + GLASS_T; // 0.066
const TOP = PLINTH_H + IP_T; // world y of the writing surface
const BEZEL = 0.08;
const SCR_L = IP_L - 2 * BEZEL; // 2.96
const SCR_W = IP_W - 2 * BEZEL; // 2.06
// the magnetic connector on the near long edge (+z): a notch in the
// enclosure, closed by a removable strip of edge wall
const NOTCH_X = 0.75;
const NOTCH_D = 0.075;
const WALL = 0.015;
const EDGE_Z = IP_W / 2;

const PL = 2.075; // pencil length
const PR = 0.0556; // pencil radius
const FLAT_D = 0.04; // flat side's distance from the axis (0.72 R)
const NIB_L = 0.14;
const CONE_END = 0.36;
const RING_Y = 0.205; // second electrode (centre)
const TRAVEL = 0.022; // nib travel at full press (drawn ~50x)
const HOVER = 0.15; // 12 mm

// writing path (prolate cycloid: three cursive loops)
const X0 = -0.6;
const Z0 = -0.12;
const PATH_A = 1.2;
const PATH_R = 0.1;
// the short wave the macro steps draw (signal, tilt, pressure), so a close
// camera keeps the tip in frame
const XP0 = -0.06;
const ZP0 = 0.0;

const ALT0 = (56 * Math.PI) / 180;
const AZ0 = (28 * Math.PI) / 180;
const ROLL0 = 0;

// touch grid: drawn at ~2x the real pitch
const GP = 0.1;
const NCOL = 29;
const NROW = 20;
const GX0 = -((NCOL - 1) * GP) / 2;
const GZ0 = -((NROW - 1) * GP) / 2;

const ACCENT = 0x9fd8ff;
const STROKE_N = 300;

const DEFAULTS = {
  reveal: 0, // pencil shell ghosted
  grid: 0, // screen dimmed, touch grid shown
  slotOpen: 0, // iPad edge wall removed over the coil/magnets
  bare: 0, // hide every internal part except the charging hardware
  tipX: X0,
  tipZ: Z0,
  lift: 0.06,
  alt: ALT0,
  az: AZ0,
  roll: ROLL0,
  press: 0,
  jitter: 0,
  dock: 0,
  stroke: 0, // drawn fraction of the path
  strokeFade: 1,
  variant: 'plain',
  rings: 0, // signal rings radiating from the tip
  spots: 0, // two-spot tilt markers
  flow: 0, // generic phase (mod 1)
  palm: 0,
  palmReject: 0,
  hoverMark: 0,
  tap: 0, // tap ring phase (0 = none)
  tapGlow: 0,
  squeeze: 0,
  haptic: 0,
  gyro: 0,
  palette: 0,
  brush: 0, // brush-shape hover preview
  packets: 0, // Bluetooth packets
  charge: 0,
  card: 0,
};

// rounded-rectangle outline in the shape's XY plane, optionally with a
// rectangular notch bitten out of the -y edge (which becomes world +z)
function roundRect(path, w, h, r, notch = null) {
  const x = -w / 2;
  const y = -h / 2;
  path.moveTo(x + r, y);
  if (notch) {
    path.lineTo(-notch.x, y);
    path.lineTo(-notch.x, y + notch.d);
    path.lineTo(notch.x, y + notch.d);
    path.lineTo(notch.x, y);
  }
  path.lineTo(x + w - r, y);
  path.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  path.lineTo(x + w, y + h - r);
  path.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  path.lineTo(x + r, y + h);
  path.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(x, y + r);
  path.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return path;
}

// flat extruded slab in the XZ plane, spanning y = 0 .. thickness exactly
function slab(w, d, thickness, r, material, bevel = 0.003, notch = null) {
  const shape = roundRect(new THREE.Shape(), w, d, r, notch);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// flat rounded rect lying on XZ with UVs normalised to its own bounds
function flatPanel(w, d, r, material) {
  const geo = new THREE.ShapeGeometry(roundRect(new THREE.Shape(), w, d, r), 10);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / d + 0.5);
  }
  geo.rotateX(-Math.PI / 2);
  return new THREE.Mesh(geo, material);
}

// writing path, s in [0,1] -> {x, z}
function pathAt(s, variant, out = { x: 0, z: 0 }) {
  if (variant === 'tilt') {
    // shading sweeps ACROSS the lean: the side of the nib is dragged
    // sideways, so its long contact patch paints a broad band
    const k = 0.36 * s - 0.12;
    const w = 0.025 * Math.sin(TAU * s);
    out.x = 0.12 - Math.sin(AZ0) * k + Math.cos(AZ0) * w;
    out.z = 0.0 + Math.cos(AZ0) * k + Math.sin(AZ0) * w;
    return out;
  }
  if (variant === 'press' || variant === 'signal') {
    out.x = XP0 + 0.36 * s;
    out.z = ZP0 - 0.035 * Math.sin(TAU * s);
    return out;
  }
  const th = TAU * 3 * s;
  out.x = X0 + PATH_A * s - PATH_R * Math.sin(th);
  // loops at the far side, arches toward the writer: cursive l's
  out.z = Z0 + PATH_R * (1 - Math.cos(th));
  return out;
}

// per-variant pen programs, all functions of path fraction s — the stroke
// widths are baked from the SAME functions that pose the pencil, so the line
// on the glass always agrees with what the pencil did
const pressOf = {
  plain: (s) => 0.5 + 0.25 * Math.sin(TAU * 3 * s + 0.6),
  signal: (s) => 0.5 + 0.25 * Math.sin(TAU * 2 * s),
  palm: (s) => 0.5 + 0.25 * Math.sin(TAU * 3 * s + 0.6),
  finale: (s) => 0.5 + 0.25 * Math.sin(TAU * 3 * s + 0.6),
  tilt: () => 0.4,
  press: (s) => 0.08 + 0.92 * Math.sin(Math.PI * 2 * s) ** 2,
};
const TILT_HI = (72 * Math.PI) / 180;
const TILT_LO = (28 * Math.PI) / 180;
const altOf = {
  tilt: (s) => TILT_HI + (TILT_LO - TILT_HI) * smooth(s),
};
function widthOf(variant, s) {
  if (variant === 'tilt') {
    const a = altOf.tilt(s);
    // a pencil laid over shades with the side of the nib: the mark widens as
    // the altitude falls
    return 0.016 + 0.13 * clamp01((TILT_HI - a) / (TILT_HI - TILT_LO)) ** 1.3;
  }
  if (variant === 'press') return 0.006 + 0.045 * pressOf.press(s);
  return 0.022 + 0.02 * pressOf[variant](s);
}

function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function roundRectPath(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export function buildApplePencil({ scene }) {
  const group = new THREE.Group();
  scene.add(group);
  group.add(studioPlinth({ w: 3.7, h: PLINTH_H, d: 2.75 }));

  // ==========================================================================
  //  MATERIALS
  // ==========================================================================
  // extruded/lathed geometry carries ad-hoc UVs — map-free materials only
  const alloyMat = new THREE.MeshPhysicalMaterial({
    color: 0x3c3f45, // space black anodised aluminium
    metalness: 1,
    roughness: 0.52,
  });
  const linerMat = new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.92 });
  const coverMat = new THREE.MeshPhysicalMaterial({
    color: 0x07080a,
    metalness: 0,
    // a 0.4 clearcoat threw a broad white glare across the grid shots
    roughness: 0.3,
    clearcoat: 0.15,
    clearcoatRoughness: 0.35,
  });
  const screenTex = canvasTex(1536, 1068, (c, w, h) => {
    // a drawing app's blank page: warm paper, faint dot grid, slim toolbar
    c.fillStyle = '#e4e1d9';
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(80,90,110,0.16)';
    for (let y = 70; y < h; y += 34) for (let x = 20; x < w; x += 34) c.fillRect(x, y, 3, 3);
    c.fillStyle = '#d3d0c8';
    c.fillRect(0, 0, w, 46);
    const tools = ['#2b3a55', '#6b7280', '#c2410c', '#15803d', '#1d4ed8'];
    tools.forEach((col, i) => {
      c.fillStyle = col;
      c.beginPath();
      c.arc(w / 2 - 120 + i * 60, 23, 12, 0, TAU);
      c.fill();
    });
  });
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0x0a0b0d,
    // 0.2 put a broad key-light hotspot across the grid shots
    roughness: 0.42,
    metalness: 0,
    emissive: 0xffffff,
    emissiveMap: screenTex,
    emissiveIntensity: 0.74,
  });

  // the Pencil Pro's matte white body. Low clearcoat so it can ghost.
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: 0xe9e9e6,
    metalness: 0,
    roughness: 0.48,
    clearcoat: 0.12,
    clearcoatRoughness: 0.5,
  });
  const nibMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9dbde,
    metalness: 0,
    roughness: 0.58,
  });
  const goldMat = new THREE.MeshPhysicalMaterial({ color: 0xe6c887, metalness: 1, roughness: 0.32 });
  const copperMat = new THREE.MeshPhysicalMaterial({
    color: 0xd08a5a,
    metalness: 1,
    roughness: 0.36,
    emissive: 0x000000,
  });
  const steelMat = materials.steel(0xa7aeb8);
  steelMat.roughness = 0.42;
  const coreMat = new THREE.MeshPhysicalMaterial({
    color: 0xc3cad3,
    metalness: 1,
    roughness: 0.3,
    emissive: 0x000000,
  });
  const ringElMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9a35c,
    metalness: 1,
    roughness: 0.34,
    emissive: 0x000000,
    side: THREE.DoubleSide,
  });
  const pcbMat = new THREE.MeshStandardMaterial({ color: 0x1a2a3c, roughness: 0.6, metalness: 0.15 });
  const chipMat = materials.polymer(0x15171b);
  const gyroMat = new THREE.MeshStandardMaterial({ color: 0x24272d, roughness: 0.5, emissive: 0x000000 });
  const hapticMat = new THREE.MeshPhysicalMaterial({
    color: 0x9aa1aa,
    metalness: 1,
    roughness: 0.4,
    emissive: 0x000000,
  });
  const batteryMat = new THREE.MeshPhysicalMaterial({ color: 0x2e4a6e, metalness: 0.1, roughness: 0.55 });
  const ferriteMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.8 });
  const magnetMat = new THREE.MeshPhysicalMaterial({ color: 0x5c6068, metalness: 1, roughness: 0.38 });
  const flexTex = canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#b8742a';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#e6b06a';
    for (let y = 10; y < h; y += 32) for (let x = 8; x < w; x += 32) c.fillRect(x, y, 22, 22);
  });
  const flexMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: flexTex,
    roughness: 0.5,
    metalness: 0.2,
    emissive: 0xffa040,
    emissiveIntensity: 0,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });

  // glows: unlit, additive, never write depth (they fade to 0)
  const glow = (color, opacity = 1) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

  // ==========================================================================
  //  iPAD
  // ==========================================================================
  const ipad = new THREE.Group();
  ipad.position.y = PLINTH_H;
  group.add(ipad);

  const body = slab(IP_L, IP_W, BODY_T, IP_R, alloyMat, 0.004, { x: NOTCH_X, d: NOTCH_D });
  ipad.add(body);
  const cover = slab(IP_L - 0.006, IP_W - 0.006, GLASS_T, IP_R - 0.003, coverMat, 0.002);
  cover.position.y = BODY_T;
  ipad.add(cover);

  // the strip of edge wall over the connector; removed to show the coil
  const edgeStrip = beveledBox(NOTCH_X * 2, BODY_T - 0.004, WALL + 0.004, alloyMat, 0.002);
  edgeStrip.position.set(0, BODY_T / 2, EDGE_Z - WALL / 2 + 0.002);
  ipad.add(edgeStrip);
  // the pocket behind it: dark floor and back wall, never a bare metal hole
  const pocket = new THREE.Group();
  ipad.add(pocket);
  const pocketFloor = new THREE.Mesh(new THREE.BoxGeometry(NOTCH_X * 2, 0.004, NOTCH_D), linerMat);
  pocketFloor.position.set(0, 0.002, EDGE_Z - NOTCH_D / 2);
  pocket.add(pocketFloor);
  const pocketBack = new THREE.Mesh(new THREE.BoxGeometry(NOTCH_X * 2, BODY_T, 0.004), linerMat);
  pocketBack.position.set(0, BODY_T / 2, EDGE_Z - NOTCH_D + 0.002);
  pocket.add(pocketBack);

  // iPad-side charging coil: a flat racetrack spiral standing in the pocket,
  // facing out through the edge
  function racetrack(len, hgt, turns, pitch, wire, mat) {
    const pts = [];
    const seg = 28;
    for (let t = 0; t < turns; t++) {
      const inset = t * pitch;
      const a = len / 2 - inset;
      const b = hgt / 2 - inset;
      const r = Math.max(0.004, b * 0.9);
      // one loop of a stadium, emitted as straight runs + arcs
      for (let i = 0; i <= seg; i++) {
        const k = i / seg;
        const ang = -Math.PI / 2 + k * Math.PI;
        pts.push([a - r + Math.cos(ang) * r, Math.sin(ang) * b, 0]);
      }
      for (let i = 0; i <= seg; i++) {
        const k = i / seg;
        const ang = Math.PI / 2 + k * Math.PI;
        pts.push([-(a - r) + Math.cos(ang) * r, Math.sin(ang) * b, 0]);
      }
    }
    return tubeAlong(pts, wire, mat, { tubularSegments: turns * 120, radialSegments: 6, tension: 0.2 });
  }
  const ipadCoilMat = copperMat.clone();
  const ipadCoil = racetrack(0.5, 0.042, 5, 0.0042, 0.0013, ipadCoilMat);
  ipadCoil.position.set(0, BODY_T / 2 - 0.002, EDGE_Z - 0.032);
  pocket.add(ipadCoil);
  const ipadFerrite = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.046, 0.004), ferriteMat);
  ipadFerrite.position.set(0, BODY_T / 2 - 0.002, EDGE_Z - 0.038);
  pocket.add(ipadFerrite);
  const ipadMagnets = [];
  for (const mx of [-0.53, 0.6]) {
    const m = beveledBox(0.17, 0.04, 0.012, magnetMat, 0.002);
    m.position.set(mx, BODY_T / 2 - 0.002, EDGE_Z - 0.03);
    pocket.add(m);
    ipadMagnets.push(m);
  }

  // display
  const screen = flatPanel(SCR_L, SCR_W, 0.1, screenMat);
  screen.position.y = IP_T + 0.0006;
  ipad.add(screen);

  // --- touch grid (shown only in the grid steps) -----------------------------
  const gridGroup = new THREE.Group();
  gridGroup.position.y = IP_T + 0.0009;
  ipad.add(gridGroup);
  const driveMat = new THREE.MeshBasicMaterial({ color: 0x3a8fb8, transparent: true, opacity: 0.55, depthWrite: false });
  const senseMat = new THREE.MeshBasicMaterial({ color: 0x6fc0d8, transparent: true, opacity: 0.4, depthWrite: false });
  const rowGeo = new THREE.PlaneGeometry(SCR_L - 0.06, 0.007).rotateX(-Math.PI / 2);
  const colGeo = new THREE.PlaneGeometry(0.007, SCR_W - 0.06).rotateX(-Math.PI / 2);
  const rows = new THREE.InstancedMesh(rowGeo, driveMat, NROW);
  const cols = new THREE.InstancedMesh(colGeo, senseMat, NCOL);
  const _m = new THREE.Matrix4();
  for (let k = 0; k < NROW; k++) rows.setMatrixAt(k, _m.makeTranslation(0, 0, GZ0 + k * GP));
  for (let j = 0; j < NCOL; j++) cols.setMatrixAt(j, _m.makeTranslation(GX0 + j * GP, 0.0002, 0));
  gridGroup.add(rows, cols);
  const nodeMat = glow(0xffffff, 1);
  const nodeGeo = new THREE.CircleGeometry(0.042, 18).rotateX(-Math.PI / 2);
  const nodes = new THREE.InstancedMesh(nodeGeo, nodeMat, NCOL * NROW);
  nodes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(NCOL * NROW * 3), 3);
  nodes.position.y = 0.0005;
  nodes.frustumCulled = false;
  gridGroup.add(nodes);
  for (const o of [rows, cols, nodes]) o.userData.noOcclude = true;

  // --- the stroke --------------------------------------------------------------
  const strokePos = new Float32Array(STROKE_N * 2 * 3);
  const strokeIdx = [];
  for (let i = 0; i < STROKE_N - 1; i++) {
    const a = i * 2;
    strokeIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const strokeGeo = new THREE.BufferGeometry();
  strokeGeo.setAttribute('position', new THREE.BufferAttribute(strokePos, 3));
  strokeGeo.setIndex(strokeIdx);
  const strokeMat = new THREE.MeshBasicMaterial({
    color: 0x1d2f4f,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const stroke = new THREE.Mesh(strokeGeo, strokeMat);
  stroke.position.y = IP_T + 0.0016;
  stroke.frustumCulled = false;
  stroke.userData.noOcclude = true;
  ipad.add(stroke);
  // bake each variant's ribbon once — widths are pure functions of s
  const baked = {};
  function bakeStroke(variant) {
    const arr = new Float32Array(STROKE_N * 2 * 3);
    const p = { x: 0, z: 0 };
    const q = { x: 0, z: 0 };
    for (let i = 0; i < STROKE_N; i++) {
      const s = i / (STROKE_N - 1);
      pathAt(s, variant, p);
      pathAt(Math.min(1, s + 0.002), variant, q);
      if (s >= 1) {
        pathAt(s - 0.002, variant, q);
        q.x = 2 * p.x - q.x;
        q.z = 2 * p.z - q.z;
      }
      let tx = q.x - p.x;
      let tz = q.z - p.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      // tilt shading is the side of the nib: its contact patch stretches
      // along the pencil's azimuth, so the band is offset along it rather
      // than across the path
      let nx = -tz;
      let nz = tx;
      if (variant === 'tilt') {
        nx = Math.cos(AZ0);
        nz = Math.sin(AZ0);
      }
      const hw = widthOf(variant, s) / 2;
      arr.set([p.x + nx * hw, 0, p.z + nz * hw, p.x - nx * hw, 0, p.z - nz * hw], i * 6);
    }
    baked[variant] = arr;
  }
  for (const v of ['plain', 'signal', 'tilt', 'press', 'palm', 'finale']) bakeStroke(v);
  let bakedVariant = '';

  // --- on-glass overlays ---------------------------------------------------------
  const overlay = new THREE.Group();
  overlay.position.y = IP_T + 0.002;
  ipad.add(overlay);
  const ringGeo = new THREE.RingGeometry(0.93, 1, 72).rotateX(-Math.PI / 2);
  const sigRings = [];
  for (let i = 0; i < 4; i++) {
    const r = new THREE.Mesh(ringGeo, glow(ACCENT, 0));
    r.userData.noOcclude = true;
    overlay.add(r);
    sigRings.push(r);
  }
  const spotTip = new THREE.Mesh(ringGeo, glow(ACCENT, 1));
  const spotRing = new THREE.Mesh(ringGeo, glow(0xffb45a, 0.9));
  spotTip.scale.setScalar(0.07);
  spotRing.scale.setScalar(0.07);
  const spanGeo = new THREE.PlaneGeometry(1, 0.006).rotateX(-Math.PI / 2);
  const spotSpan = new THREE.Mesh(spanGeo, glow(0xf2f5f8, 0.75));
  const spotSpanAnchor = new THREE.Object3D();
  overlay.add(spotTip, spotRing, spotSpan, spotSpanAnchor);
  // hover marker: preview ring under the tip + a 12 mm gap gauge
  const hoverRing = new THREE.Mesh(ringGeo, glow(ACCENT, 0));
  hoverRing.scale.setScalar(0.035);
  const gaugeMat = glow(0xf2f5f8, 0);
  const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 1, 6), gaugeMat);
  const gaugeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.002, 16), gaugeMat);
  const gaugeAnchor = new THREE.Object3D();
  overlay.add(hoverRing, gauge, gaugeCap, gaugeAnchor);
  // palm patch anchor (the patch itself is drawn by the grid nodes)
  const palmAnchor = new THREE.Object3D();
  const palmRing = new THREE.Mesh(ringGeo, glow(0x9aa3ad, 0));
  overlay.add(palmAnchor, palmRing);
  // brush-shape hover preview (rotates with barrel roll)
  const brushGeo = new THREE.ShapeGeometry(roundRect(new THREE.Shape(), 0.17, 0.042, 0.018)).rotateX(-Math.PI / 2);
  const brushMat = new THREE.MeshBasicMaterial({ color: 0x2b3a55, transparent: true, opacity: 0, depthWrite: false });
  const brushPreview = new THREE.Mesh(brushGeo, brushMat);
  overlay.add(brushPreview);
  // squeeze tool palette
  const paletteGroup = new THREE.Group();
  const palColors = [0x1d2f4f, 0xc2410c, 0x15803d, 0x1d4ed8, 0xa21caf, 0xeab308];
  const palDiscGeo = new THREE.CircleGeometry(0.03, 24).rotateX(-Math.PI / 2);
  const palBackMat = new THREE.MeshBasicMaterial({ color: 0xf7f6f2, transparent: true, opacity: 0, depthWrite: false });
  const palBack = new THREE.Mesh(
    new THREE.ShapeGeometry(roundRect(new THREE.Shape(), 0.5, 0.11, 0.05)).rotateX(-Math.PI / 2),
    palBackMat,
  );
  paletteGroup.add(palBack);
  const palDiscs = palColors.map((c, i) => {
    const d = new THREE.Mesh(palDiscGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false }));
    d.position.set(-0.2 + i * 0.08, 0.0005, 0);
    paletteGroup.add(d);
    return d;
  });
  overlay.add(paletteGroup);
  // pairing card
  const cardTex = canvasTex(768, 200, (c, w, h) => {
    roundRectPath(c, 4, 4, w - 8, h - 8, 46);
    c.fillStyle = '#f6f5f1';
    c.fill();
    // pencil glyph
    c.save();
    c.translate(70, h / 2);
    c.rotate(-0.5);
    c.fillStyle = '#c9cbcf';
    c.fillRect(-48, -9, 96, 18);
    c.beginPath();
    c.moveTo(48, -9);
    c.lineTo(68, 0);
    c.lineTo(48, 9);
    c.fill();
    c.restore();
    c.fillStyle = '#1f2937';
    c.font = '600 46px system-ui, sans-serif';
    c.fillText('Apple Pencil Pro', 160, 92);
    c.font = '400 34px system-ui, sans-serif';
    c.fillStyle = '#4b5563';
    c.fillText('Connected · Charging', 160, 146);
    c.fillStyle = '#16a34a';
    roundRectPath(c, w - 150, h / 2 - 22, 100, 44, 12);
    c.fill();
  });
  const cardMat = new THREE.MeshBasicMaterial({ map: cardTex, transparent: true, opacity: 0, depthWrite: false });
  const card = flatPanel(0.95, 0.25, 0.08, cardMat);
  card.position.set(0, 0.0008, EDGE_Z - BEZEL - 0.2);
  card.userData.noOcclude = true;
  overlay.add(card);
  overlay.traverse((o) => {
    if (o.isMesh) o.userData.noOcclude = true;
  });

  // ==========================================================================
  //  PENCIL  (local frame: tip at origin, axis +Y, flat side facing +Z)
  // ==========================================================================
  const pencil = new THREE.Group();
  group.add(pencil);

  // shell: one lathe from the nib seat to the cap, then the flat milled in
  // by pushing every vertex past the plane back onto it — it ramps in and out
  // the way the real milled flat does, no cut faces anywhere
  const prof = [];
  prof.push([0.0205, NIB_L - 0.002]);
  for (let y = NIB_L; y <= CONE_END + 1e-6; y += 0.01) {
    // float drift can step y a hair past CONE_END, and a negative base to a
    // fractional power is NaN
    const k = Math.min(1, (y - NIB_L) / (CONE_END - NIB_L));
    prof.push([0.0255 + (PR - 0.0255) * (1 - (1 - k) ** 1.7), y]);
  }
  for (let y = CONE_END + 0.01; y <= PL - 0.02; y += 0.012) prof.push([PR, y]);
  for (let i = 1; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    prof.push([PR - 0.014 + Math.cos(a) * 0.014, PL - 0.02 + Math.sin(a) * 0.02]);
  }
  prof.push([0.02, PL]);
  prof.push([0, PL]);
  const shellGeo = new THREE.LatheGeometry(
    prof.map(([r, y]) => new THREE.Vector2(r, y)),
    96,
  );
  {
    const pos = shellGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const amt = win(y, 0.42, 0.54) * (1 - win(y, PL - 0.13, PL - 0.05));
      const d = PR - (PR - FLAT_D) * amt;
      if (pos.getZ(i) > d) pos.setZ(i, d);
    }
    shellGeo.computeVertexNormals();
  }
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.castShadow = true;
  pencil.add(shell);

  // the nib assembly slides along +Y into the body under pressure
  const nibGroup = new THREE.Group();
  pencil.add(nibGroup);
  const nib = lathe(
    [
      [0, 0],
      [0.006, 0.0012],
      [0.0095, 0.005],
      [0.012, 0.016],
      [0.0215, NIB_L - 0.01],
      [0.0225, NIB_L],
      [0.0195, NIB_L + 0.03],
      [0, NIB_L + 0.03],
    ],
    nibMat,
    48,
  );
  nibGroup.add(nib);
  // conductive core: the tip electrode, running up the nib to the plunger
  const core = rod(0.0028, 0.225, coreMat, 10);
  core.position.y = 0.01;
  nibGroup.add(core);
  const plunger = rod(0.016, 0.006, steelMat, 24);
  plunger.position.y = 0.232;
  nibGroup.add(plunger);
  const ticksMov = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.003, 0.012), goldMat);
    const a = (i / 3) * TAU;
    t.position.set(Math.cos(a) * 0.01, 0.2395, Math.sin(a) * 0.01);
    t.rotation.y = -a;
    ticksMov.add(t);
  }
  nibGroup.add(ticksMov);

  const internals = new THREE.Group();
  pencil.add(internals);

  // second electrode: a short conductive ring up inside the cone
  const ringEl = new THREE.Mesh(new THREE.CylinderGeometry(0.0285, 0.026, 0.03, 40, 1, true), ringElMat);
  ringEl.position.y = RING_Y;
  internals.add(ringEl);

  // force sensor: spring between the plunger and the fixed sensor board
  const springGroup = new THREE.Group();
  springGroup.position.y = 0.2405;
  internals.add(springGroup);
  const spring = coil({ turns: 6, radius: 0.0115, length: 0.064, wireRadius: 0.0016 }, steelMat).mesh;
  spring.position.y = 0.032;
  springGroup.add(spring);
  const sensorBoard = rod(0.03, 0.006, pcbMat, 32);
  sensorBoard.position.y = 0.306;
  internals.add(sensorBoard);
  for (let i = 0; i < 3; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.003, 0.012), goldMat);
    const a = (i / 3) * TAU;
    t.position.set(Math.cos(a) * 0.01, 0.305, Math.sin(a) * 0.01);
    t.rotation.y = -a;
    internals.add(t);
  }

  // folded logic board: two thin boards joined by a flex fold
  const board = new THREE.Group();
  internals.add(board);
  for (const z of [-0.013, 0.011]) {
    const b = beveledBox(0.07, 0.33, 0.004, pcbMat, 0.0015);
    b.position.set(0, 0.52, z);
    board.add(b);
  }
  const fold = new THREE.Mesh(
    new THREE.TorusGeometry(0.012, 0.0018, 6, 16, Math.PI),
    materials.polymer(0x6b4a1e),
  );
  fold.rotation.set(0, Math.PI / 2, -Math.PI / 2);
  fold.position.set(0, 0.685, -0.001);
  board.add(fold);
  const btChip = beveledBox(0.034, 0.034, 0.005, chipMat, 0.0015);
  btChip.position.set(0, 0.43, 0.0155);
  board.add(btChip);
  const mcu = beveledBox(0.03, 0.03, 0.005, chipMat, 0.0015);
  mcu.position.set(0, 0.52, 0.0155);
  board.add(mcu);
  const gyro = beveledBox(0.018, 0.018, 0.004, gyroMat, 0.001);
  gyro.position.set(0.008, 0.61, 0.015);
  board.add(gyro);
  for (let i = 0; i < 6; i++) {
    const p = beveledBox(0.006, 0.004, 0.003, materials.polymer(0x8a7a5c), 0.0008);
    p.position.set(-0.024 + (i % 2) * 0.048, 0.47 + Math.floor(i / 2) * 0.06, 0.0145);
    board.add(p);
  }

  const haptic = rod(0.024, 0.07, hapticMat, 28);
  haptic.position.y = 0.72;
  internals.add(haptic);

  const battery = rod(0.029, 0.92, batteryMat, 32);
  battery.position.set(0, 0.81, -0.005);
  internals.add(battery);
  const batteryCaps = [];
  for (const y of [0.81, 1.73]) {
    const cap = rod(0.0292, 0.006, steelMat, 32);
    cap.position.set(0, y - (y > 1 ? 0.006 : 0), -0.005);
    internals.add(cap);
    batteryCaps.push(cap);
  }

  // charging coil + ferrite + magnets, all tucked just under the flat
  const pencilCoilMat = copperMat.clone();
  const pencilCoil = racetrack(0.5, 0.044, 5, 0.0042, 0.0012, pencilCoilMat);
  pencilCoil.rotation.z = Math.PI / 2; // long axis along the pencil (Y)
  pencilCoil.position.set(0, 1.05, FLAT_D - 0.004);
  internals.add(pencilCoil);
  const ferrite = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.54, 0.003), ferriteMat);
  ferrite.position.set(0, 1.05, FLAT_D - 0.0085);
  internals.add(ferrite);
  const pencilMagnets = [];
  for (const y of [0.51, 1.64]) {
    const m = beveledBox(0.036, 0.17, 0.008, magnetMat, 0.0015);
    m.position.set(0, y, FLAT_D - 0.006);
    internals.add(m);
    pencilMagnets.push(m);
  }

  // touch + squeeze sensor flex, wrapped inside the barrel (clear of the flat)
  const flex = new THREE.Mesh(
    new THREE.CylinderGeometry(0.051, 0.051, 0.52, 48, 1, true, (52 * Math.PI) / 180, (256 * Math.PI) / 180),
    flexMat,
  );
  flex.position.y = 0.68;
  flex.userData.noOcclude = true;
  internals.add(flex);

  // Bluetooth antenna near the cap
  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.047, 0.047, 0.14, 32, 1, true, Math.PI * 0.75, Math.PI * 0.5),
    new THREE.MeshPhysicalMaterial({ color: 0xe6c887, metalness: 1, roughness: 0.3, side: THREE.DoubleSide }),
  );
  antenna.position.y = 1.85;
  internals.add(antenna);

  // tap rings and squeeze arrows (drawn effects, never a hand)
  const tapRingGeo = new THREE.RingGeometry(0.9, 1, 48).rotateX(Math.PI / 2);
  const tapRings = [0, 1].map(() => {
    const r = new THREE.Mesh(tapRingGeo, glow(0xffc070, 0));
    r.position.y = 0.6;
    r.userData.noOcclude = true;
    pencil.add(r);
    return r;
  });
  const sqMat = glow(0xffc070, 0);
  const sqArrows = [-1, 1].map((sgn) => {
    const a = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.04, 14), sqMat);
    a.rotation.z = sgn * (Math.PI / 2);
    a.position.set(sgn * 0.11, 0.78, 0);
    a.userData.noOcclude = true;
    pencil.add(a);
    return a;
  });

  const bareHide = [board, haptic, battery, ...batteryCaps, flex, antenna, sensorBoard, springGroup, ringEl];

  // ==========================================================================
  //  EFFECTS IN WORLD SPACE
  // ==========================================================================
  // Bluetooth packets: board -> iPad, along a bowed path
  const PKT_N = 7;
  const pktMat = glow(ACCENT, 1);
  const packets = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 10, 8), pktMat, PKT_N);
  packets.frustumCulled = false;
  packets.userData.noOcclude = true;
  group.add(packets);
  const pktCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3());
  // the iPad's radio sits at its far corner — back right in every camera
  const PKT_DEST = new THREE.Vector3(1.35, TOP + 0.01, -0.95);
  const pktAnchor = new THREE.Object3D();
  group.add(pktAnchor);

  // docked pose (world): flat side against the iPad's +z edge, lying on the
  // plinth, tip toward -x
  const DOCK_POS = new THREE.Vector3(-PL / 2, PLINTH_H + PR, EDGE_Z + FLAT_D + 0.004);
  const DOCK_Q = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 0, -1),
    ),
  );

  // magnetic field lines across the gap at each magnet pair, and flux loops
  // linking the two coils — all built in the docked world frame
  const chargeGroup = new THREE.Group();
  group.add(chargeGroup);
  const fieldMat = glow(0xc7a6ff, 0);
  const AXIS_Y = PLINTH_H + PR;
  for (const mx of [-0.53, 0.6]) {
    for (let i = 0; i < 5; i++) {
      const dx = -0.07 + i * 0.035;
      const dy = (i - 2) * 0.006;
      const z0 = EDGE_Z - 0.03;
      const z1 = EDGE_Z + 0.012;
      const bow = 0.012 + Math.abs(i - 2) * 0.01;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(mx + dx, AXIS_Y + dy, z0),
        new THREE.Vector3(mx + dx * 1.6, AXIS_Y + dy + Math.sign(dy || 1) * bow, (z0 + z1) / 2),
        new THREE.Vector3(mx + dx, AXIS_Y + dy, z1),
      );
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.0016, 5, false), fieldMat);
      chargeGroup.add(m);
    }
  }
  const fluxMat = glow(ACCENT, 0);
  const fluxCurves = [];
  for (const [ax, az] of [
    [0.2, 0.05],
    [0.27, 0.065],
    [0.34, 0.08],
  ]) {
    const pts = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * TAU;
      pts.push(new THREE.Vector3(Math.cos(a) * ax, AXIS_Y - 0.008, EDGE_Z - 0.01 + Math.sin(a) * az));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    fluxCurves.push(curve);
    chargeGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.0018, 5, true), fluxMat));
  }
  const FLUX_DOTS = 8;
  const fluxDotMat = glow(0xe8f6ff, 0);
  const fluxDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.007, 8, 6), fluxDotMat, FLUX_DOTS * 3);
  fluxDots.frustumCulled = false;
  chargeGroup.add(fluxDots);
  chargeGroup.traverse((o) => {
    if (o.isMesh) o.userData.noOcclude = true;
  });

  // ==========================================================================
  //  POSE
  // ==========================================================================
  const S = { ...DEFAULTS };
  const _v = new THREE.Vector3();
  const _w = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _qa = new THREE.Quaternion();
  const _qt = new THREE.Quaternion();
  const _qr = new THREE.Quaternion();
  const _axis = new THREE.Vector3();
  const _col = new THREE.Color();
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const TIP_COL = new THREE.Color(0.55, 0.85, 1.0);
  const RING_COL = new THREE.Color(1.0, 0.66, 0.28);
  const PALM_HOT = new THREE.Color(1.0, 0.48, 0.32);
  const PALM_DEAD = new THREE.Color(0.42, 0.45, 0.5);
  const INK = new THREE.Color(0x1d2f4f);
  const INK_LIGHT = new THREE.Color(0xdfeaf7);
  const SHADE = new THREE.Color(0x3a3f48);
  let pressLabel = null;
  let lastPress = '';

  function setGhost(on) {
    shellMat.transparent = on;
    shellMat.opacity = on ? 0.1 : 1;
    shellMat.depthWrite = !on;
    shellMat.clearcoat = on ? 0 : 0.12;
    nibMat.transparent = on;
    nibMat.opacity = on ? 0.28 : 1;
    nibMat.depthWrite = !on;
    shell.castShadow = !on;
    shellMat.needsUpdate = true;
    nibMat.needsUpdate = true;
    internals.visible = on;
    core.visible = on;
    plunger.visible = on;
    ticksMov.visible = on;
    // hidden meshes still occlude callouts unless flagged
    internals.traverse((o) => {
      if (o.isMesh && o !== flex) o.userData.noOcclude = !on;
    });
  }
  let ghostState = null;

  function apply() {
    // --- reveal states -------------------------------------------------------
    const ghost = S.reveal > 0.5;
    if (ghost !== ghostState) {
      setGhost(ghost);
      ghostState = ghost;
    }
    const gridOn = S.grid > 0.5;
    gridGroup.visible = gridOn;
    screenMat.emissiveIntensity = gridOn ? 0.13 : 0.74;
    // the charging step strips the pencil down to its coil, ferrite and
    // magnets: from any angle that sees both coils, the battery and the
    // sensor flex sit squarely in front of the pencil's
    const bare = S.bare > 0.5;
    for (const o of bareHide) {
      o.visible = !bare;
      o.traverse((m) => {
        if (m.isMesh && m !== flex) m.userData.noOcclude = bare || !ghost;
      });
    }
    // stripped bare, the shell carries the whole silhouette alone — at the
    // usual 0.1 the docking pencil read as loose bars floating over the glass
    if (ghost) {
      // ...and once docked it thins again so the coils read through it
      shellMat.opacity = bare ? 0.3 - 0.16 * smooth(clamp01(S.dock)) : 0.1;
      nibMat.opacity = bare ? 0.45 : 0.28;
    }
    const open = S.slotOpen > 0.5;
    edgeStrip.visible = !open;
    edgeStrip.userData.noOcclude = open;
    pocket.visible = open;

    // --- pencil pose -------------------------------------------------------------
    // writing pose: tip contact point, then altitude/azimuth/roll about it
    _qr.setFromAxisAngle(Y, S.roll);
    _qt.setFromAxisAngle(Z, -(Math.PI / 2 - S.alt));
    _qa.setFromAxisAngle(Y, -S.az);
    _q.copy(_qa).multiply(_qt).multiply(_qr);
    _axis.set(0, 1, 0).applyQuaternion(_q);
    const t = clamp01(S.press) * TRAVEL;
    // the nib stays on the glass; the body comes down over it
    _v.set(S.tipX, TOP + S.lift, S.tipZ).addScaledVector(_axis, -t);
    const d = clamp01(S.dock);
    if (d > 0) {
      _w.copy(DOCK_POS);
      _v.lerp(_w, d);
      _v.y += Math.sin(Math.PI * d) * 0.35;
      _q.slerp(DOCK_Q, d);
    }
    if (S.jitter > 0) {
      _w.set(1, 0, 0).applyQuaternion(_q);
      _v.addScaledVector(_w, S.jitter);
    }
    pencil.position.copy(_v);
    pencil.quaternion.copy(_q);
    nibGroup.position.y = t;
    springGroup.scale.y = (0.064 - t) / 0.064;
    pencil.updateMatrixWorld(true);

    // --- grid signal ---------------------------------------------------------------
    // tip spot = straight under the nib; second spot = straight under the
    // ring electrode, i.e. tip + e·cos(alt) along the azimuth
    const tipW = pencil.localToWorld(_v.set(0, t, 0));
    const tx = tipW.x;
    const tz = tipW.z;
    const tipH = Math.max(0, tipW.y - TOP);
    const ringW = pencil.localToWorld(_w.set(0, RING_Y, 0));
    const rx = ringW.x;
    const rz = ringW.z;
    const heard = d > 0.02 ? 0 : Math.exp(-tipH / 0.12);
    // palm patch rides with the hand: behind and right of the tip
    const px = tx + 0.62;
    const pz = tz + 0.33;
    const palm = clamp01(S.palm);
    const rej = clamp01(S.palmReject);
    if (gridOn) {
      const twoSpots = S.spots > 0.5;
      const sg = 0.075;
      const pulse = S.rings > 0.5 ? 0.82 + 0.18 * Math.cos(S.flow * TAU * 4) : 1;
      _col.copy(PALM_HOT).lerp(PALM_DEAD, rej);
      let i = 0;
      for (let k = 0; k < NROW; k++) {
        for (let j = 0; j < NCOL; j++) {
          const nx = GX0 + j * GP;
          const nz = GZ0 + k * GP;
          const d1 = (nx - tx) ** 2 + (nz - tz) ** 2;
          const a1 = heard * pulse * Math.exp(-d1 / (2 * sg * sg));
          const d2 = (nx - rx) ** 2 + (nz - rz) ** 2;
          const a2 = twoSpots ? heard * 0.85 * Math.exp(-d2 / (2 * sg * sg)) : 0;
          // the palm: a big soft elliptical patch, rotated with the hand
          const ux = nx - px;
          const uz = nz - pz;
          const e = (ux / 0.3) ** 2 + (uz / 0.2) ** 2;
          const a3 = palm * 0.85 * Math.exp(-e * 1.6) * (e < 1.6 ? 1 : 0);
          const r = 1.3 * TIP_COL.r * a1 + RING_COL.r * a2 + _col.r * a3;
          const g = 1.3 * TIP_COL.g * a1 + RING_COL.g * a2 + _col.g * a3;
          const b = 1.3 * TIP_COL.b * a1 + RING_COL.b * a2 + _col.b * a3;
          const v = Math.max(a1, a2, a3);
          const sc = v > 0.02 ? 0.45 + 0.55 * Math.min(1, v) : 0;
          _m.makeScale(sc, sc, sc);
          _m.setPosition(nx, 0, nz);
          nodes.setMatrixAt(i, _m);
          nodes.instanceColor.setXYZ(i, r, g, b);
          i++;
        }
      }
      nodes.instanceMatrix.needsUpdate = true;
      nodes.instanceColor.needsUpdate = true;
    }

    // signal rings radiating from the tip, four per lap
    for (let i = 0; i < sigRings.length; i++) {
      const ring = sigRings[i];
      const on = S.rings > 0.5;
      ring.visible = on;
      if (!on) continue;
      const ph = (S.flow * 4 + i / sigRings.length) % 1;
      ring.position.set(tx, 0, tz);
      ring.scale.setScalar(0.03 + ph * 0.32);
      ring.material.opacity = heard * (1 - ph) ** 1.5 * 0.85;
    }

    // two-spot tilt markers
    const spotsOn = S.spots > 0.5;
    spotTip.visible = spotRing.visible = spotSpan.visible = spotsOn;
    if (spotsOn) {
      spotTip.position.set(tx, 0, tz);
      spotRing.position.set(rx, 0, rz);
      const len = Math.hypot(rx - tx, rz - tz);
      spotSpan.position.set((tx + rx) / 2, 0, (tz + rz) / 2);
      spotSpan.scale.set(Math.max(0.001, len), 1, 1);
      spotSpan.rotation.y = -Math.atan2(rz - tz, rx - tx);
      spotSpanAnchor.position.copy(spotSpan.position);
    }

    // hover marker: the gap gauge and the landing preview
    const hm = clamp01(S.hoverMark) * smooth(clamp01(tipH / 0.04));
    hoverRing.visible = gauge.visible = gaugeCap.visible = hm > 0.01;
    hoverRing.position.set(tx, 0, tz);
    hoverRing.material.opacity = hm * 0.9;
    gaugeMat.opacity = hm * 0.85;
    gauge.scale.y = Math.max(0.001, tipH);
    gauge.position.set(tx - 0.05, tipH / 2, tz);
    gaugeCap.position.set(tx - 0.05, tipH, tz);
    gaugeAnchor.position.set(tx - 0.05, tipH * 0.5, tz);
    // the gauge's callout only exists while there is a gap to measure. Hide
    // its ANCHOR, never the callout itself: the callout's own visibility
    // belongs to setLabels (and to the video exporter's per-shot labels[]),
    // and CSS2DRenderer hides every child of an invisible parent anyway
    gaugeAnchor.visible = hm > 0.01;

    // palm patch outline + anchor
    palmAnchor.position.set(px, 0, pz);
    palmRing.visible = palm > 0.01 && rej > 0.01;
    palmRing.position.set(px, 0, pz);
    palmRing.scale.set(0.38, 1, 0.27);
    palmRing.material.opacity = palm * rej * 0.7;

    // brush preview turns with the barrel
    brushMat.opacity = clamp01(S.brush) * 0.8;
    brushPreview.visible = S.brush > 0.01;
    brushPreview.position.set(tx, 0.0004, tz);
    brushPreview.rotation.y = -S.az - S.roll;

    // tool palette
    const pal = clamp01(S.palette);
    paletteGroup.visible = pal > 0.01;
    paletteGroup.position.set(tx + 0.02, 0.0006, tz + 0.2);
    paletteGroup.scale.setScalar(0.6 + 0.4 * smooth(pal));
    palBackMat.opacity = pal * 0.95;
    for (const dd of palDiscs) dd.material.opacity = pal;

    // --- stroke ---------------------------------------------------------------------
    if (bakedVariant !== S.variant) {
      strokePos.set(baked[S.variant] ?? baked.plain);
      strokeGeo.attributes.position.needsUpdate = true;
      strokeGeo.computeBoundingSphere();
      bakedVariant = S.variant;
    }
    const n = Math.floor(clamp01(S.stroke) * (STROKE_N - 1));
    strokeGeo.setDrawRange(0, n * 6);
    stroke.visible = n > 0 && S.strokeFade > 0.001;
    const base = S.variant === 'tilt' ? SHADE : INK;
    strokeMat.color.copy(gridOn ? INK_LIGHT : base);
    strokeMat.opacity = clamp01(S.strokeFade) * (S.variant === 'tilt' ? 0.62 : 1);

    // --- barrel effects ---------------------------------------------------------------
    const tp = S.tap;
    for (let i = 0; i < tapRings.length; i++) {
      const ph = tp > 0 ? clamp01(tp - i * 0.25) : 0;
      const r = tapRings[i];
      r.visible = ph > 0 && ph < 1;
      r.scale.setScalar(PR * (1.05 + ph * 1.6));
      r.material.opacity = (1 - ph) * 0.9;
    }
    flexMat.emissiveIntensity = Math.max(clamp01(S.tapGlow), clamp01(S.squeeze)) * 0.9;
    sqMat.opacity = clamp01(S.squeeze);
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      sqArrows[i].visible = S.squeeze > 0.01;
      sqArrows[i].position.x = sgn * (0.12 - 0.04 * clamp01(S.squeeze));
    }
    hapticMat.emissive.setHex(0xffb060).multiplyScalar(clamp01(S.haptic) * 0.9);
    gyroMat.emissive.setHex(0x9fd8ff).multiplyScalar(clamp01(S.gyro) * 1.6);

    // --- Bluetooth packets -------------------------------------------------------------
    const pk = S.packets > 0.5;
    packets.visible = pk;
    if (pk) {
      const src = pencil.localToWorld(_v.set(0, 0.43, 0.016));
      pktCurve.v0.copy(src);
      pktCurve.v2.copy(PKT_DEST);
      pktCurve.v1.copy(src).lerp(PKT_DEST, 0.5);
      pktCurve.v1.y += 0.45;
      pktAnchor.position.copy(pktCurve.getPoint(0.22));
      const pr = clamp01(S.press);
      for (let i = 0; i < PKT_N; i++) {
        const ph = (S.flow * 3 + i / PKT_N) % 1;
        pktCurve.getPoint(ph, _w);
        const sc = (0.6 + 0.6 * pr) * Math.sin(Math.PI * ph);
        _m.makeScale(sc, sc, sc);
        _m.setPosition(_w);
        packets.setMatrixAt(i, _m);
      }
      packets.instanceMatrix.needsUpdate = true;
    }
    if (pressLabel) {
      const txt = `Pressure ${Math.round(clamp01(S.press) * 100)} %`;
      if (txt !== lastPress) {
        lastPress = txt;
        pressLabel.setText(txt);
      }
    }

    // --- charging -------------------------------------------------------------------------
    const ch = clamp01(S.charge);
    chargeGroup.visible = ch > 0.01;
    fieldMat.opacity = ch * 0.8;
    fluxMat.opacity = ch * 0.55;
    fluxDotMat.opacity = ch;
    if (ch > 0.01) {
      let idx = 0;
      for (const c of fluxCurves) {
        for (let i = 0; i < FLUX_DOTS; i++) {
          c.getPointAt((S.flow * 2 + i / FLUX_DOTS) % 1, _w);
          _m.makeTranslation(_w.x, _w.y, _w.z);
          fluxDots.setMatrixAt(idx++, _m);
        }
      }
      fluxDots.instanceMatrix.needsUpdate = true;
    }
    const coilHot = ch * (0.7 + 0.3 * Math.cos(S.flow * TAU * 6));
    ipadCoilMat.emissive.setHex(0xff9050).multiplyScalar(coilHot * 0.7);
    pencilCoilMat.emissive.setHex(0xff9050).multiplyScalar(coilHot * 0.7);
    cardMat.opacity = clamp01(S.card);
    card.visible = S.card > 0.01;
  }

  function pin(o = {}) {
    Object.assign(S, DEFAULTS, o);
    apply();
  }
  function set(o = {}) {
    Object.assign(S, o);
    apply();
  }

  // ---------------------------------------------------------------------------
  //  Pose programs — each a pure function of the lap fraction u, with u=0 and
  //  u=1 identical
  // ---------------------------------------------------------------------------
  const _p0 = { x: 0, z: 0 };
  const _p1 = { x: 0, z: 0 };
  function write(u, variant = 'plain') {
    const uu = clamp01(u);
    const palmMode = variant === 'palm';
    const A = palmMode ? 0.3 : 0.1; // touch down
    const B = 0.78; // last of the line
    const C = 0.86; // lifted clear
    const liftH = palmMode ? HOVER : 0.06;
    const altFn = altOf[variant];
    const pressFn = pressOf[variant] ?? pressOf.plain;
    const alt0 = altFn ? altFn(0) : ALT0;
    const alt1 = altFn ? altFn(1) : ALT0;
    let s;
    let lift;
    let alt;
    let press = 0;
    let x;
    let z;
    if (uu < A) {
      s = 0;
      lift = palmMode ? HOVER * (1 - win(uu, 0.16, A)) : liftH * (1 - smooth(uu / A));
      alt = alt0;
    } else if (uu < B) {
      s = (uu - A) / (B - A);
      lift = 0;
      alt = altFn ? altFn(s) : ALT0 + 0.035 * Math.sin(TAU * s);
      press = pressFn(s) * win(uu, A, A + 0.025) * (1 - win(uu, B - 0.025, B));
    } else if (uu < C) {
      s = 1;
      lift = liftH * smooth((uu - B) / (C - B));
      alt = alt1;
    } else {
      s = 1;
      const k = smooth((uu - C) / (1 - C));
      lift = liftH + 0.05 * Math.sin(Math.PI * k);
      alt = alt1 + (alt0 - alt1) * k;
      pathAt(1, variant, _p1);
      pathAt(0, variant, _p0);
      x = _p1.x + (_p0.x - _p1.x) * k;
      z = _p1.z + (_p0.z - _p1.z) * k;
    }
    if (x === undefined) {
      pathAt(s, variant, _p0);
      x = _p0.x;
      z = _p0.z;
    }
    const o = {
      variant,
      tipX: x,
      tipZ: z,
      lift,
      alt,
      press,
      stroke: uu < A ? 0 : uu < B ? s : 1,
      strokeFade: 1 - win(uu, 0.88, 0.98),
      flow: uu,
    };
    if (palmMode) {
      o.palm = win(uu, 0.06, 0.12) * (1 - win(uu, 0.9, 0.97));
      // already heard from 12 mm up, so the patch is written off at once
      o.palmReject = win(uu, 0.12, 0.18);
    }
    set(o);
  }

  // planted tip, gentle sway — for the anatomy and signal steps
  const HOLD_X = 0.12;
  const HOLD_Z = 0.0;
  function hold(u) {
    const uu = clamp01(u);
    set({
      tipX: HOLD_X,
      tipZ: HOLD_Z,
      lift: 0,
      alt: ALT0 + 0.03 * Math.sin(TAU * uu),
      az: AZ0 + 0.04 * Math.sin(TAU * uu + 1),
      press: 0.35 + 0.1 * Math.sin(TAU * 2 * uu),
      stroke: 0,
      flow: uu,
    });
  }

  // hovering at 12 mm: double tap, squeeze, haptic reply, barrel roll
  const bump = (uu, a, b) => (uu > a && uu < b ? Math.sin((Math.PI * (uu - a)) / (b - a)) : 0);
  function barrel(u) {
    const uu = clamp01(u);
    // two taps, each a ring that runs out over 0.08 of the lap
    const tapPh = uu >= 0.03 && uu < 0.11 ? (uu - 0.03) / 0.08 : uu >= 0.11 && uu < 0.19 ? (uu - 0.11) / 0.08 : 0;
    const tapGlow = bump(uu, 0.03, 0.1) + bump(uu, 0.11, 0.18);
    const hap = Math.max(bump(uu, 0.19, 0.23), bump(uu, 0.34, 0.4));
    const rollK = smooth(win(uu, 0.55, 0.88));
    set({
      tipX: HOLD_X,
      tipZ: HOLD_Z,
      lift: HOVER,
      alt: (48 * Math.PI) / 180,
      az: AZ0,
      roll: ROLL0 + TAU * rollK,
      tap: tapPh,
      tapGlow,
      squeeze: bump(uu, 0.23, 0.37),
      haptic: hap,
      jitter: hap * 0.004 * Math.sin(uu * TAU * 220),
      gyro: bump(uu, 0.52, 0.91),
      palette: win(uu, 0.31, 0.37) * (1 - win(uu, 0.86, 0.93)),
      brush: 1,
      hoverMark: 0,
      flow: uu,
    });
  }

  // fly to the edge, snap on, charge + pair, fly back
  function charge(u) {
    const uu = clamp01(u);
    let dk = 0;
    if (uu >= 0.12 && uu < 0.38) {
      const k = (uu - 0.12) / 0.26;
      // drift in, hesitate, then the magnets take it the last stretch
      dk = k < 0.7 ? 0.82 * smooth(k / 0.7) : 0.82 + 0.18 * ((k - 0.7) / 0.3) ** 2;
    } else if (uu >= 0.38 && uu < 0.8) dk = 1;
    else if (uu >= 0.8) dk = 1 - smooth((uu - 0.8) / 0.2);
    pathAt(0, 'plain', _p0);
    set({
      tipX: _p0.x,
      tipZ: _p0.z,
      lift: 0.06,
      dock: dk,
      charge: win(uu, 0.4, 0.46) * (1 - win(uu, 0.76, 0.8)),
      card: win(uu, 0.43, 0.49) * (1 - win(uu, 0.76, 0.8)),
      flow: uu,
    });
  }

  // ==========================================================================
  //  CALLOUTS
  // ==========================================================================
  const labels = calloutSets(['exterior', 'internal', 'signal', 'tilt', 'press', 'palm', 'barrel', 'charge']);

  labels.add('exterior', nib, 'Replaceable nib', [0.012, 0.05, 0], -30, 80);
  // anchored high and led upward: on the page hero the title owns the
  // left of the frame down to mid-height
  labels.add('exterior', shell, 'Flat side — magnets inside', [0, 1.5, FLAT_D], 50, 80);
  labels.add('exterior', screen, 'iPad Pro display', [0.9, 0, -0.75], 70, 60);

  labels.add('internal', sensorBoard, 'Force sensor', [0.03, 0, 0], 10, 100);
  labels.add('internal', btChip, 'Logic board · Bluetooth', [0.017, 0, 0], 20, 96);
  labels.add('internal', battery, 'Battery', [0.029, 0.5, 0], 25, 90);
  labels.add('internal', pencilCoil, 'Charging coil', [0.1, 0, 0], 60, 80);
  labels.add('internal', pencilMagnets[1], 'Magnet', [0, 0, 0.004], 80, 70);
  labels.add('internal', flex, 'Touch sensor flex', [-0.05, 0.12, 0], 150, 70);

  labels.add('signal', core, 'Tip electrode — transmitting', [0, 0.03, 0], -20, 100);
  labels.add('signal', gridGroup, 'Touch grid under the glass', [0.45, 0, -0.45], 95, 55);
  labels.add('signal', overlay, 'Crossings that hear it', [HOLD_X, 0, HOLD_Z + 0.1], -60, 80);

  labels.add('tilt', ringEl, 'Second electrode', [0.028, 0, 0], 30, 90);
  labels.add('tilt', spotTip, 'Tip signal', [0, 0, 0], -120, 70);
  labels.add('tilt', spotRing, 'Second-electrode signal', [0, 0, 0], -30, 90);
  labels.add('tilt', spotSpanAnchor, 'Spacing = tilt', [0, 0, 0], -70, 70);

  labels.add('press', nib, 'Nib slides in', [0.012, 0.06, 0], -30, 86);
  labels.add('press', springGroup, 'Spring', [0.012, 0.03, 0], 20, 96);
  pressLabel = labels.add('press', sensorBoard, 'Pressure 0 %', [0.03, 0, 0], 40, 110);
  labels.add('press', pktAnchor, 'To the iPad by Bluetooth', [0, 0, 0], 80, 60);

  labels.add('palm', palmAnchor, 'Palm — silent, ignored', [0, 0, 0], -40, 80);
  labels.add('palm', nibGroup, 'Tip — transmitting', [0, 0.02, 0], 40, 80);
  labels.add('palm', gaugeAnchor, 'Heard from 12 mm up', [0, 0, 0], 150, 60);

  labels.add('barrel', flex, 'Tap + squeeze sensor', [0.05, 0.05, 0], 30, 90);
  labels.add('barrel', haptic, 'Haptic engine', [0.024, 0.035, 0], -20, 100);
  labels.add('barrel', gyro, 'Gyroscope', [0.009, 0, 0], 60, 110);
  labels.add('barrel', brushPreview, 'Brush preview turns with the roll', [0, 0, 0], -50, 70);

  labels.add('charge', ipadMagnets[1], 'Magnets', [0, 0.02, 0.006], 60, 70);
  labels.add('charge', ipadCoil, 'iPad charging coil', [0.1, 0.02, 0], 60, 80);
  labels.add('charge', pencilCoil, 'Pencil charging coil', [0.15, 0, 0], 15, 120);
  labels.add('charge', card, 'Paired + charging', [0.3, 0, 0], 80, 80);

  // ==========================================================================
  pin({});

  return {
    group,
    set,
    pin,
    write,
    hold,
    barrel,
    charge,
    setLabels: labels.setLabels,
    parts: {
      pencil,
      shell,
      nibGroup,
      internals,
      ipad,
      gridGroup,
      stroke,
      chargeGroup,
    },
  };
}
