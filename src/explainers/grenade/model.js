import * as THREE from 'three';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, tubeAlong, coil } from '../../framework/geometry.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A generic M67-pattern fragmentation grenade with an M213-pattern pyrotechnic
// delay fuze, staged as a product shot. MECHANISM ONLY (see story.js scope
// note): the filler is "the charge", nothing finer.
//
// SCALE: 1 unit = 32 mm. Grenade-local origin = sphere centre.
//   body             64 mm steel sphere          R = 1.0, wall 0.09
//   overall height   ~90 mm with fuze + lever    -1.0 .. 1.54  (~2.6 units)
//   fuze head        ~19 mm across               r 0.29, y 0.99 .. 1.47
//   lever            runs over the head and down the +X side to ~12 deg
//   pin              through the head along Z at (-0.20, 1.40)
//
// FUZE GEOMETRY (all in the z = 0 plane, so the front-half cutaway shows it):
//   striker hinge (0.14, 1.33), arm 0.15 to the hammer head.
//     cocked  21 deg  -> head (0.28, 1.384) bearing on the lever's inside
//     struck 201 deg  -> head (0.00, 1.276) on the primer (top y 1.25)
//   it swings CCW, OVER the top of the head, shoving the lever up and off.
//   primer (0, 1.20..1.25) -> delay column (0, 1.20 .. 0.15) -> detonator
//   (0, 0.15 .. -0.28) hanging down inside the charge.
//
// CUTAWAY keeps the far (-Z) half of every turned part and lays flat section
// faces on z = 0. Metal is never ghosted: halves swap, outright.
//
// STATE: every lap scalar contributes ADDITIVELY to the derived pose (clip off,
// pin out, strike, burn, burst), so a step seeked without activation still
// moves (verify.mjs), and `pin()` zeroes the others for a clean frame. All
// transforms update unconditionally; only visibility reads the step flags.

const CY = 1.25; // world y of the sphere centre
const PLINTH_TOP = 0.2;
const R = 1.0;
const R_IN = 0.91;
const NECK_R = 0.36;
const NECK_TOP = 0.99;

const HINGE = new THREE.Vector2(0.14, 1.33);
const ARM = 0.15;
const A_COCKED = (21 * Math.PI) / 180;
const A_STRUCK = A_COCKED + Math.PI;
const PIVOT = new THREE.Vector2(-0.315, 1.47); // lever hook
const PIN_XY = [-0.2, 1.4];
const COL_TOP = 1.2;
const COL_BOT = 0.15;
const COL_W = 0.07;
const DET_BOT = -0.28;
const SHELL_MID = (R + R_IN) / 2;

// lap timing (fractions of each step's lap)
const STRIKE_LAND = 0.35; // strike-event fraction at which the hammer lands
const BURST_AT = 0.15;
const BURST_HOLD = 0.66;
const BURST_BACK = 0.94;

// pineapple comparison prop (world)
const PINE = new THREE.Vector3(3.1, 0, -1.9);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Turned solid around +Y from [[r, y], ...]. phi = null -> full; 'back' ->
// the far (-Z) half only.
function turned(profile, mat, { seg = 72, half = false } = {}) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const g = half
    ? new THREE.LatheGeometry(pts, Math.round(seg / 2), Math.PI / 2, Math.PI)
    : new THREE.LatheGeometry(pts, seg);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// Flat section face on z = 0 from an [x, y] polygon.
function section(poly, mat, z = 0.0006) {
  const s = new THREE.Shape();
  poly.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s), mat);
  m.position.z = z;
  m.receiveShadow = true;
  return m;
}

// Rectangular-section strip swept along a smooth path in the XY plane (the
// safety lever). `widthFn(s)` gives the Z width along the arc fraction s; the
// strip grows `thick` toward the path's left-hand normal (outward here).
function stripXY(points, widthFn, thick, mat, n = 140) {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    false,
    'centripetal',
  );
  const P = curve.getSpacedPoints(n);
  const pos = [];
  const idx = [];
  const ring = [];
  for (let i = 0; i <= n; i++) {
    const a = P[Math.max(0, i - 1)];
    const b = P[Math.min(n, i + 1)];
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const l = Math.hypot(tx, ty) || 1;
    const nx = -ty / l;
    const ny = tx / l;
    const w = widthFn(i / n) / 2;
    const p = P[i];
    ring.push([
      [p.x, p.y, -w], // A inner -z
      [p.x, p.y, w], // B inner +z
      [p.x + nx * thick, p.y + ny * thick, -w], // C outer -z
      [p.x + nx * thick, p.y + ny * thick, w], // D outer +z
    ]);
  }
  const face = (ia, ib) => {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) pos.push(...ring[i][ia], ...ring[i][ib]);
    for (let i = 0; i < n; i++) {
      const k = base + i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  };
  face(2, 3); // outer
  face(1, 0); // inner
  face(0, 2); // -z edge
  face(3, 1); // +z edge
  for (const i of [0, n]) {
    const base = pos.length / 3;
    pos.push(...ring[i][0], ...ring[i][1], ...ring[i][3], ...ring[i][2]);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const sphereArc = (r, a0, a1, steps) => {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
    out.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return out;
};

export function buildGrenade({ scene }) {
  const root = new THREE.Group();
  scene.add(root);

  // ---------------------------------------------------------------- materials
  const paint = materials.paintedMetal(0x4b5333);
  paint.clearcoat = 0.3;
  paint.clearcoatRoughness = 0.45;
  paint.roughness = 0.62;
  const bandPaint = materials.paintedMetal(0xc7a12c);
  bandPaint.clearcoat = 0.3;
  bandPaint.clearcoatRoughness = 0.45;
  bandPaint.roughness = 0.55;
  const leverPaint = materials.paintedMetal(0x6e7848);
  leverPaint.clearcoat = 0.25;
  leverPaint.clearcoatRoughness = 0.5;
  leverPaint.roughness = 0.58;
  leverPaint.side = THREE.DoubleSide;
  const fuzeMetal = materials.aluminum(0x868a83);
  fuzeMetal.roughness = 0.78;
  const wireSteel = materials.brushedSteel(0xc3c7cc);
  wireSteel.roughness = 0.42;
  const strikerSteel = materials.brushedSteel(0x6d7379);
  strikerSteel.roughness = 0.5;
  const springSteel = materials.brushedSteel(0x8d939a);
  springSteel.roughness = 0.45;
  const brass = new THREE.MeshPhysicalMaterial({ color: 0xb98d3e, metalness: 1, roughness: 0.38 });
  const cradleMat = materials.polymer(0x26282d);

  const steelSec = new THREE.MeshStandardMaterial({
    color: 0x8d9298,
    metalness: 0.5,
    roughness: 0.48,
    side: THREE.DoubleSide,
  });
  const fuzeSec = new THREE.MeshStandardMaterial({
    color: 0x7f837f,
    metalness: 0.45,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const chargeSec = new THREE.MeshStandardMaterial({
    color: 0xcdb98a,
    roughness: 0.85,
    metalness: 0,
    emissive: 0xff8a3a,
    emissiveIntensity: 0,
    side: THREE.DoubleSide,
  });
  const linerMat = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.9, metalness: 0 });
  const powderMat = new THREE.MeshStandardMaterial({ color: 0x3b3a37, roughness: 0.92, metalness: 0 });
  const ASH = new THREE.Color(0x8a837a);
  const POWDER = new THREE.Color(0x3b3a37);
  const ashMat = new THREE.MeshStandardMaterial({ color: ASH.clone(), roughness: 0.95, metalness: 0 });
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xff8a2a,
    emissiveIntensity: 2.4,
  });
  const primerGlow = new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xffc46a,
    emissiveIntensity: 0,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  });
  const detFill = new THREE.MeshStandardMaterial({
    color: 0x5a5852,
    roughness: 0.8,
    metalness: 0.1,
    emissive: 0xffb050,
    emissiveIntensity: 0,
  });
  const fireMat = new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xffa040,
    emissiveIntensity: 2.6,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const arrowMat = new THREE.MeshStandardMaterial({
    color: 0xe0a43a,
    emissive: 0xe0a43a,
    emissiveIntensity: 1.1,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });

  // ------------------------------------------------------------------ staging
  const plinth = studioPlinth({ w: 2.8, h: PLINTH_TOP, d: 2.0 });
  root.add(plinth);
  const cradle = turned(
    [
      [0, PLINTH_TOP],
      [0.64, PLINTH_TOP],
      [0.64, 0.235],
      [0.58, 0.27],
      [0.57, 0.395],
      [0.6, 0.415],
      [0.55, 0.43],
      [0.5, 0.405],
      [0.49, 0.25],
      [0.0, 0.25],
    ],
    cradleMat,
    { seg: 72 },
  );
  root.add(cradle);

  // the grenade (sways on step 1; zero elsewhere)
  const grenade = new THREE.Group();
  grenade.position.y = CY;
  root.add(grenade);

  // ---------------------------------------------------------------- the body
  const outer = sphereArc(R, -90, 68.9, 48);
  const inner = sphereArc(R_IN, 72.7, -90, 44);
  const bodyProfile = [
    [0, -R],
    ...outer.slice(1),
    [NECK_R, NECK_TOP - 0.012],
    [NECK_R - 0.01, NECK_TOP],
    [0.27, NECK_TOP],
    [0.27, 0.869],
    ...inner.slice(1, -1),
    [0, -R_IN],
  ];
  const bodyFull = turned(bodyProfile, paint, { seg: 96 });
  const bodyHalf = turned(bodyProfile, paint, { seg: 96, half: true });
  // yellow band just under the neck
  const band = sphereArc(R * 1.0015, 55, 61, 6);
  const bandFull = turned(band, bandPaint, { seg: 96 });
  const bandHalf = turned(band, bandPaint, { seg: 96, half: true });
  const wallPoly = (sgn) => bodyProfile.map(([r, y]) => [sgn * r, y]);
  const wallSec = new THREE.Group();
  wallSec.add(section(wallPoly(1), steelSec), section(wallPoly(-1), steelSec));
  // the charge, cut, with the fuze well up its middle
  const WELL = 0.075;
  // right neck -> clockwise down round the bottom -> up to the left neck
  const chargeOutline = [];
  const SWEEP = 180 + 2 * 72.4;
  for (let i = 0; i <= 90; i++) {
    const a = ((72.4 - SWEEP * (i / 90)) * Math.PI) / 180;
    chargeOutline.push([(R_IN - 0.004) * Math.cos(a), (R_IN - 0.004) * Math.sin(a)]);
  }
  const chargePoly = [
    [WELL, 0.78],
    [0.25, 0.78],
    ...chargeOutline,
    [-0.25, 0.78],
    [-WELL, 0.78],
    [-WELL, DET_BOT - 0.04],
    [WELL, DET_BOT - 0.04],
  ];
  const chargeFace = section(chargePoly, chargeSec, 0.0004);
  const cutBody = new THREE.Group();
  cutBody.add(bodyHalf, bandHalf, wallSec, chargeFace);
  const solidBody = new THREE.Group();
  solidBody.add(bodyFull, bandFull);
  const bodyGroup = new THREE.Group();
  bodyGroup.add(solidBody, cutBody);
  grenade.add(bodyGroup);

  // well contents (cut view): dark liner, tube walls, delay column, detonator
  const well = new THREE.Group();
  const liner = new THREE.Mesh(new THREE.PlaneGeometry(WELL * 2, COL_TOP - DET_BOT + 0.04), linerMat);
  liner.position.set(0, (COL_TOP + DET_BOT - 0.04) / 2, -0.03);
  well.add(liner);
  for (const sx of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.78 - DET_BOT + 0.02), fuzeSec);
    wall.position.set(sx * (WELL - 0.009), (0.78 + DET_BOT - 0.02) / 2, 0.0012);
    well.add(wall);
  }
  // unit-height column pieces, top edge at the origin, scaled in y
  const unitDown = (w) => {
    const g = new THREE.PlaneGeometry(w, 1);
    g.translate(0, -0.5, 0);
    return g;
  };
  const ashCol = new THREE.Mesh(unitDown(COL_W), ashMat);
  const powderCol = new THREE.Mesh(unitDown(COL_W), powderMat);
  const ember = new THREE.Mesh(new THREE.BoxGeometry(COL_W + 0.008, 0.035, 0.02), emberMat);
  ashCol.position.set(0, COL_TOP, 0.0016);
  powderCol.position.set(0, COL_TOP, 0.0016);
  ember.userData.noOcclude = true;
  well.add(ashCol, powderCol, ember);
  // detonator: brass cup, cut, with its fill
  const detCup = new THREE.Mesh(new THREE.PlaneGeometry(0.11, COL_BOT - DET_BOT), brass);
  detCup.position.set(0, (COL_BOT + DET_BOT) / 2, 0.0018);
  const detCore = new THREE.Mesh(new THREE.PlaneGeometry(0.072, COL_BOT - DET_BOT - 0.05), detFill);
  detCore.position.set(0, (COL_BOT + DET_BOT) / 2 - 0.005, 0.0024);
  well.add(detCup, detCore);
  grenade.add(well);

  // ---------------------------------------------------------------- fuze head
  const fuze = new THREE.Group(); // flies off on the burst
  grenade.add(fuze);
  const headProfile = [
    [0, 0.78],
    [0.25, 0.78],
    [0.25, NECK_TOP],
    [0.31, NECK_TOP],
    [0.31, 1.02],
    [0.29, 1.045],
    [0.29, 1.445],
    [0.27, 1.47],
    [0, 1.47],
  ];
  const headFull = turned(headProfile, fuzeMetal, { seg: 64 });
  const headHalf = turned(headProfile, fuzeMetal, { seg: 64, half: true });
  const headSec = new THREE.Group();
  headSec.add(
    section(
      [
        [-0.04, 0.78],
        [-0.25, 0.78],
        [-0.25, NECK_TOP],
        [-0.31, NECK_TOP],
        [-0.31, 1.02],
        [-0.29, 1.045],
        [-0.29, 1.445],
        [-0.27, 1.47],
        [-0.13, 1.47],
        [-0.13, COL_TOP],
        [-0.04, COL_TOP],
      ],
      fuzeSec,
    ),
    section(
      [
        [0.04, 0.78],
        [0.04, COL_TOP],
        [0.29, COL_TOP],
        [0.29, 1.045],
        [0.31, 1.02],
        [0.31, NECK_TOP],
        [0.25, NECK_TOP],
        [0.25, 0.78],
      ],
      fuzeSec,
    ),
  );
  // striker cavity back wall (so the cut shows a pocket, not a hole)
  const pocket = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.27), linerMat);
  pocket.position.set(0.08, COL_TOP + 0.135, -0.13);
  // lugs the lever hooks under
  const lug = beveledBox(0.06, 0.07, 0.2, new THREE.MeshStandardMaterial({ color: 0x868a83, metalness: 1, roughness: 0.62 }), 0.012);
  lug.position.set(-0.3, 1.44, 0);
  fuze.add(headFull, headHalf, headSec, pocket, lug);

  // primer
  const primer = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 24), brass);
  primer.position.set(0, COL_TOP + 0.025, -0.02);
  primer.castShadow = true;
  const primerFlash = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), primerGlow);
  primerFlash.position.set(0, COL_TOP + 0.05, 0.0);
  primerFlash.userData.noOcclude = true;
  fuze.add(primer, primerFlash);

  // striker: hinge pin, two torsion coils, arm + hammer head
  const hingePin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 16), wireSteel);
  hingePin.rotation.x = Math.PI / 2;
  hingePin.position.set(HINGE.x, HINGE.y, -0.01);
  fuze.add(hingePin);
  const springs = new THREE.Group();
  springs.position.set(HINGE.x, HINGE.y, 0);
  for (const zc of [0.085, -0.095]) {
    const { mesh } = coil({ turns: 3, radius: 0.036, length: 0.06, wireRadius: 0.009, segmentsPerTurn: 20 }, springSteel);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = zc;
    springs.add(mesh);
  }
  fuze.add(springs);
  const striker = new THREE.Group();
  striker.position.set(HINGE.x, HINGE.y, 0);
  const arm = beveledBox(ARM, 0.045, 0.12, strikerSteel, 0.012);
  arm.position.x = ARM / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.12, 20), strikerSteel);
  hub.rotation.x = Math.PI / 2;
  const hammer = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.14, 20), strikerSteel);
  hammer.rotation.x = Math.PI / 2;
  hammer.position.x = ARM;
  for (const m of [hub, hammer]) m.castShadow = true;
  striker.add(arm, hub, hammer);
  fuze.add(striker);

  // ------------------------------------------------------------ safety lever
  const leverPts = [
    [-0.315, 1.36],
    [-0.315, 1.47],
    [-0.28, 1.505],
    [-0.05, 1.505],
    [0.27, 1.505],
    [0.31, 1.47],
    [0.31, 1.3],
    [0.31, 1.15],
    [0.335, 1.05],
    [0.39, 0.99],
    ...sphereArc(R + 0.02, 67, 12, 10),
  ].map(([x, y]) => [x - PIVOT.x, y - PIVOT.y]);
  const leverWidth = (s) => {
    if (s < 0.1) return 0.5;
    if (s < 0.18) return 0.5 - 0.24 * smooth((s - 0.1) / 0.08);
    return 0.26 + 0.05 * win(s, 0.5, 0.72) - 0.04 * win(s, 0.9, 1);
  };
  const lever = new THREE.Group();
  lever.position.set(PIVOT.x, PIVOT.y, 0);
  lever.add(stripXY(leverPts, leverWidth, 0.035, leverPaint));
  for (const sz of [-1, 1]) {
    const ear = beveledBox(0.18, 0.15, 0.024, leverPaint, 0.008);
    ear.position.set(PIN_XY[0] - PIVOT.x, 1.445 - PIVOT.y, sz * 0.243);
    lever.add(ear);
  }
  fuze.add(lever);

  // ------------------------------------------------------ pin, ring and clip
  const pinGroup = new THREE.Group();
  const pinRod = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.66, 14), wireSteel);
  pinRod.rotation.x = Math.PI / 2;
  pinRod.position.set(PIN_XY[0], PIN_XY[1], 0.03);
  pinRod.castShadow = true;
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 10, 28), wireSteel);
  eye.rotation.y = Math.PI / 2;
  eye.position.set(PIN_XY[0], PIN_XY[1], 0.4);
  const ringPivot = new THREE.Group();
  ringPivot.position.set(PIN_XY[0], PIN_XY[1] - 0.03, 0.4);
  ringPivot.rotation.set(-0.72, 0.35, 0);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.022, 14, 72), wireSteel);
  ring.position.y = -0.27;
  ring.castShadow = true;
  ringPivot.add(ring);
  pinGroup.add(pinRod, eye, ringPivot);
  fuze.add(pinGroup);

  const clipPts = [];
  const CLIP_R = 0.305;
  const CLIP_Y = 1.07;
  for (let i = 0; i <= 28; i++) {
    const a = ((25 + (310 * i) / 28) * Math.PI) / 180;
    clipPts.push([CLIP_R * Math.cos(a), CLIP_Y, CLIP_R * Math.sin(a)]);
  }
  clipPts.push(
    [0.385, 1.09, -0.12],
    [0.405, 1.15, -0.06],
    [0.408, 1.17, 0],
    [0.405, 1.15, 0.06],
    [0.385, 1.09, 0.12],
  );
  const clip = tubeAlong(clipPts, 0.015, wireSteel, { closed: true, tubularSegments: 120, radialSegments: 10 });
  const clipGroup = new THREE.Group();
  clipGroup.add(clip);
  fuze.add(clipGroup);

  // grip arrow pressing the lever (step 2)
  const gripArrow = new THREE.Group();
  {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 14), arrowMat);
    shaft.position.y = 0.21 + 0.13;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.13, 18), arrowMat);
    head.rotation.z = Math.PI;
    head.position.y = 0.065;
    gripArrow.add(shaft, head);
    gripArrow.traverse((o) => (o.userData.noOcclude = true));
  }
  const GRIP_A = (34 * Math.PI) / 180;
  const gripN = new THREE.Vector3(Math.cos(GRIP_A), Math.sin(GRIP_A), 0);
  gripArrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), gripN);
  grenade.add(gripArrow);

  // --------------------------------------------------------------- the burst
  const rand = rng(67);
  const pineDir = new THREE.Vector3(PINE.x, 1.57 - CY, PINE.z).normalize();
  const fib = [];
  const NF = 560;
  for (let i = 0; i < NF; i++) {
    const y = 1 - (2 * (i + 0.5)) / NF;
    const r = Math.sqrt(1 - y * y);
    const th = i * 2.399963;
    const n = new THREE.Vector3(r * Math.cos(th), y, r * Math.sin(th));
    if (n.z > 0.02) continue; // the cut view keeps the far half
    if (n.y > 0.93) continue; // the neck
    if (n.dot(pineDir) > 0.93) continue; // keep the prop clear
    fib.push(n);
  }
  const chipGeo = (() => {
    const g = new THREE.CylinderGeometry(0.085, 0.078, 0.075, 6).toNonIndexed();
    g.rotateX(Math.PI / 2);
    const p = g.attributes.position;
    const jr = rng(11);
    const jit = new Map();
    for (let i = 0; i < p.count; i++) {
      const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
      if (!jit.has(k)) jit.set(k, [(jr() - 0.5) * 0.045, (jr() - 0.5) * 0.045]);
      const [dx, dy] = jit.get(k);
      p.setXYZ(i, p.getX(i) + dx, p.getY(i) + dy, p.getZ(i));
    }
    g.computeVertexNormals();
    // outer (+z) cap keeps its olive paint; torn edges and the inner face are bare steel
    const col = [];
    const olive = new THREE.Color(0x4b5333);
    const bare = new THREE.Color(0x3d4043);
    for (let i = 0; i < p.count; i += 3) {
      const outerCap = p.getZ(i) > 0.03 && p.getZ(i + 1) > 0.03 && p.getZ(i + 2) > 0.03;
      const c = outerCap ? olive : bare;
      for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  })();
  const chipMat = materials.paintedMetal(0xffffff);
  chipMat.vertexColors = true;
  chipMat.clearcoat = 0.15;
  chipMat.roughness = 0.55;
  chipMat.metalness = 0.55;
  const chips = new THREE.InstancedMesh(chipGeo, chipMat, fib.length);
  chips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  chips.frustumCulled = false;
  chips.castShadow = true;
  chips.userData.noOcclude = true;
  const chipData = fib.map((n) => {
    const q0 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    q0.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rand() * TAU));
    const axis = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    return {
      n,
      q0,
      axis,
      spin: 5 + rand() * 9,
      speed: 0.75 + rand() * 0.55,
      s: 0.8 + rand() * 0.45,
      sx: 0.55 + rand() * 0.9, // shard-like: long, thin, uneven
      sy: 0.45 + rand() * 0.6,
    };
  });
  grenade.add(chips);
  const fireball = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), fireMat);
  fireball.userData.noOcclude = true;
  grenade.add(fireball);
  // label rider for "the body becomes the fragments": follows one chip
  const want = new THREE.Vector3(0.3, 0.85, -0.4).normalize();
  const tracked = chipData.reduce((best, c) => (c.n.dot(want) > best.n.dot(want) ? c : best));
  tracked.speed = 0.72;
  const chipRider = new THREE.Object3D();
  grenade.add(chipRider);

  // ------------------------------------------------- the old "pineapple" prop
  const pine = new THREE.Group();
  pine.position.copy(PINE);
  root.add(pine);
  {
    const pPlinth = studioPlinth({ w: 1.5, h: PLINTH_TOP, d: 1.5 });
    pine.add(pPlinth);
    const pCradle = turned(
      [
        [0, PLINTH_TOP],
        [0.58, PLINTH_TOP],
        [0.58, 0.235],
        [0.52, 0.27],
        [0.51, 0.43],
        [0.54, 0.45],
        [0.49, 0.465],
        [0.44, 0.44],
        [0.43, 0.25],
        [0, 0.25],
      ],
      cradleMat,
    );
    pine.add(pCradle);
    // egg body with 8 x 6 grooved segments
    const PR = 0.89;
    const PH = 1.3;
    const prof = [];
    for (let i = 0; i <= 80; i++) {
      const y = -PH + (2 * PH * i) / 80;
      let r = PR * Math.sqrt(Math.max(0, 1 - (y / PH) ** 2));
      if (y > 1.08) r = Math.max(r, 0.3);
      prof.push(new THREE.Vector2(i === 0 || i === 80 ? 0 : r, y));
    }
    const pg = new THREE.LatheGeometry(prof, 128);
    const pp = pg.attributes.position;
    for (let i = 0; i < pp.count; i++) {
      const x = pp.getX(i);
      const y = pp.getY(i);
      const z = pp.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 1e-4) continue;
      const th = Math.atan2(x, z);
      const dc = Math.abs(((th / (Math.PI / 4) + 0.5) % 1 + 1) % 1 - 0.5) * (Math.PI / 4) * r;
      const dy = Math.abs((((y + PH) / 0.43) % 1) - 0.5) * 0.43;
      const ry = Math.abs(y) < 1.12 ? Math.exp(-(((0.215 - dy) / 0.035) ** 2)) : 0;
      const g = Math.max(Math.exp(-((dc / 0.035) ** 2)), ry) * (Math.abs(y) < 1.15 ? 1 : 0);
      const k = (r - 0.075 * g) / r;
      pp.setXYZ(i, x * k, y, z * k);
    }
    pg.computeVertexNormals();
    const pBody = new THREE.Mesh(pg, paint);
    pBody.castShadow = true;
    pBody.receiveShadow = true;
    pBody.position.y = 1.57;
    pine.add(pBody);
    const pFuze = turned(
      [
        [0, 1.57 + 1.2],
        [0.27, 1.57 + 1.2],
        [0.27, 1.57 + 1.62],
        [0.24, 1.57 + 1.66],
        [0, 1.57 + 1.66],
      ],
      fuzeMetal,
      { seg: 48 },
    );
    pine.add(pFuze);
    const pl = stripXY(
      [[-0.27, 3.17], [-0.27, 3.25], [0.0, 3.26], [0.25, 3.26], [0.3, 3.18], [0.3, 2.9], [0.34, 2.8], ...sphereArc(0.93, 62, 25, 6).map(([x, y]) => [x, 1.57 + y * 1.4])],
      () => 0.24,
      0.035,
      leverPaint,
    );
    pine.add(pl);
    const pRing = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.02, 12, 60), wireSteel);
    pRing.position.set(-0.28, 2.92, 0.52);
    pRing.rotation.set(0.6, 0.6, 0);
    pRing.castShadow = true;
    pine.add(pRing);
  }

  // ------------------------------------------------------------------ labels
  const labels = calloutSets(['exterior', 'locks', 'striker', 'timer', 'burst']);
  const leverSurf = (deg, out = 0.035) => {
    const a = (deg * Math.PI) / 180;
    return [(R + 0.02 + out) * Math.cos(a) - PIVOT.x, (R + 0.02 + out) * Math.sin(a) - PIVOT.y, 0.06];
  };
  labels.add('exterior', grenade, 'Steel body', [0.2, -0.45, 0.869], -30, 70);
  labels.add('exterior', fuze, 'Fuze', [0.05, 1.3, 0.285], 140, 62);
  labels.add('exterior', lever, 'Safety lever', leverSurf(38), 15, 66);
  labels.add('exterior', ring, 'Pull ring and pin', [0, -0.29, 0], -60, 50);
  labels.add('exterior', clipGroup, 'Safety clip', [0.408, 1.17, 0.0], 55, 62);

  labels.add('locks', clipGroup, 'Safety clip', [0.408, 1.17, 0.0], 70, 60);
  labels.add('locks', pinGroup, 'Safety pin', [PIN_XY[0], PIN_XY[1] + 0.02, 0.36], 120, 60);
  labels.add('locks', gripArrow, 'Your grip holds the lever', [0, 0.52, 0], 60, 56);
  labels.add('locks', lever, 'Safety lever', leverSurf(20), -40, 56);

  labels.add('striker', striker, 'Striker', [ARM * 0.55, 0.03, 0.06], 70, 66);
  labels.add('striker', springs, 'Striker spring', [0.0, -0.035, 0.11], -40, 60);
  labels.add('striker', fuze, 'Primer', [-0.03, COL_TOP + 0.03, 0.02], -140, 56);

  labels.add('timer', fuze, 'Primer', [-0.03, COL_TOP + 0.03, 0.02], 150, 50);
  labels.add('timer', well, 'Delay column', [COL_W / 2, 0.98, 0.002], 15, 76);
  const emberRider = new THREE.Object3D();
  well.add(emberRider);
  const burnReadout = labels.add('timer', emberRider, 'Burning · 0.0 s', [0, 0, 0], -15, 92);
  labels.add('timer', well, 'Detonator', [0.055, -0.08, 0.003], 10, 90);
  labels.add('timer', grenade, 'Explosive charge', [-0.48, -0.34, 0.001], -150, 46);
  labels.add('timer', grenade, 'Steel body', [SHELL_MID * Math.cos(-0.6), SHELL_MID * Math.sin(-0.6), 0.001], -20, 50);

  labels.add('burst', chipRider, 'Shell becomes the fragments', [0, 0, 0], -25, 54);
  labels.add('burst', pine, 'Old "pineapple" grooves: reportedly for grip', [0.62, 2.0, 0.5], 15, 50);

  // ------------------------------------------------------------------- pose
  const state = {
    sway: 0, // step 1
    locks: 0, // step 2
    strike: 0, // step 3
    burn: 0, // step 4
    burst: 0, // step 5
    run: 0, // step 6
    cut: 0,
    fired: 0, // 1 = striker already down, lever gone, pin gone
    burnBase: 0,
    compare: 0,
    grip: 0,
    noPin: 0, // pin + clip already pulled (cut-away steps)
  };

  // lap curves (each 0 at both ends of its own lap)
  const clipCurve = (u) => win(u, 0.06, 0.16) - win(u, 0.85, 0.96);
  const pinCurve = (u) => win(u, 0.22, 0.4) - win(u, 0.68, 0.82);
  const strikeCurve = (u) => {
    if (u < 0.27) return 0;
    if (u < 0.45) return (u - 0.27) / 0.18;
    if (u < 0.7) return 1;
    return 1 - smooth(clamp01((u - 0.7) / 0.27));
  };
  const runClip = (u) => win(u, 0.04, 0.12) - win(u, 0.86, 0.95);
  const runPin = (u) => win(u, 0.14, 0.28) - win(u, 0.74, 0.86);
  const runStrike = (u) => {
    if (u < 0.36) return 0;
    if (u < 0.52) return (u - 0.36) / 0.16;
    if (u < 0.62) return 1;
    return 1 - smooth(clamp01((u - 0.62) / 0.12));
  };
  const burnCurve = (u) => (u >= 0.98 ? 0 : clamp01((u - 0.04) / 0.82));

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _qt = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();

  function setShown(g, on) {
    g.visible = on;
    g.traverse((o) => {
      if (o.isMesh) o.userData.noOcclude = !on || o.userData.alwaysNoOcclude === true;
    });
  }
  root.traverse((o) => {
    if (o.isMesh && o.userData.noOcclude) o.userData.alwaysNoOcclude = true;
  });

  function apply() {
    const cut = state.cut > 0.5;
    grenade.rotation.y = 0.32 * Math.sin(TAU * state.sway) + 0.22 * Math.sin(TAU * state.run);

    // --- locks ---
    const clipOff = clamp01(clipCurve(state.locks) + runClip(state.run));
    const pinOut = clamp01(pinCurve(state.locks) + runPin(state.run));
    clipGroup.position.set(0.12 * win(clipOff, 0.45, 1), 0.55 * win(clipOff, 0, 0.5), 0.38 * win(clipOff, 0.45, 1));
    clipGroup.rotation.x = 0.35 * win(clipOff, 0.4, 1);
    pinGroup.position.z = 0.6 * pinOut;
    pinGroup.position.y = -0.05 * win(pinOut, 0.7, 1);

    // --- strike: striker swing + lever fling (event time f) ---
    const f = state.fired > 0.5 ? 1 : clamp01(strikeCurve(state.strike) + runStrike(state.run));
    const fs = clamp01(f / STRIKE_LAND);
    let a = A_COCKED + Math.PI * fs * fs; // spring: accelerates into the primer
    if (f > STRIKE_LAND) a = A_STRUCK - 0.05 * Math.sin(Math.min(1, (f - STRIKE_LAND) / 0.12) * Math.PI) * (1 - win(f, 0.35, 0.5));
    striker.rotation.z = a;
    springs.rotation.z = -0.5 * (a - A_COCKED);
    // lever is pushed while the hammer climbs to vertical, then flies free
    const push = clamp01((a - A_COCKED) / (Math.PI / 2 - A_COCKED));
    const FLY0 = Math.sqrt((Math.PI / 2 - A_COCKED) / Math.PI) * STRIKE_LAND;
    const q = clamp01((f - FLY0) / (1 - FLY0));
    lever.rotation.z = 0.42 * push + 4.4 * q;
    lever.position.set(PIVOT.x + 1.9 * q, PIVOT.y + 2.1 * q - 0.9 * q * q, 0.25 * q);
    setShown(lever, f < 0.985 && !(state.fired > 0.5));
    const flash = f > STRIKE_LAND ? Math.exp(-(f - STRIKE_LAND) * 9) : 0;
    primerGlow.emissiveIntensity = 4.5 * flash;
    primerGlow.opacity = flash > 0.02 ? 1 : 0;
    primerFlash.visible = flash > 0.02;
    primerFlash.scale.setScalar(0.7 + 1.6 * (1 - flash));
    const lit = f >= STRIKE_LAND;

    // --- burn ---
    const bu = state.burst;
    const burstTail = bu < BURST_BACK ? 0.1 * win(bu, 0, 0.1) : 0;
    const bf = clamp01(state.burnBase + burnCurve(state.burn) + burstTail);
    const yF = COL_TOP - (COL_TOP - COL_BOT) * bf;
    ashCol.scale.y = Math.max(1e-4, COL_TOP - yF);
    ashCol.visible = bf > 0.002;
    powderCol.position.y = yF;
    powderCol.scale.y = Math.max(1e-4, yF - COL_BOT);
    powderCol.visible = bf < 0.998;
    ember.position.set(0, yF, 0.004);
    ember.visible = lit && bf < 0.999;
    emberMat.emissiveIntensity = 2.2 + 0.4 * Math.sin(bf * 47);
    emberRider.position.set(COL_W / 2 + 0.004, yF, 0.004);
    const ru = state.burn;
    if (ru > 0.9 && ru < 0.98) ashMat.color.copy(ASH).lerp(POWDER, smooth((ru - 0.9) / 0.08));
    else ashMat.color.copy(ASH);
    const secs = 4.5 * bf;
    const txt = bf >= 0.999 ? 'Reaches the detonator · 4.5 s' : `Burning · ${secs.toFixed(1)} s`;
    if (burnReadout.userData.txt !== txt) {
      burnReadout.userData.txt = txt;
      burnReadout.setText(txt);
    }
    // detonator: a soft "arrived" glow at the end of step 4; the real flash on 5
    const arrive = win(ru, 0.86, 0.88) * (1 - win(ru, 0.9, 0.97));
    const detFlash = win(bu, 0.1, 0.115) * (1 - win(bu, 0.13, 0.16));
    detFill.emissiveIntensity = 1.4 * arrive + 3.2 * detFlash;
    chargeSec.emissiveIntensity = 1.1 * win(bu, 0.12, 0.145) * (1 - win(bu, 0.145, 0.17));

    // --- burst ---
    const burstOn = bu > BURST_AT && bu < BURST_BACK;
    let P = 0;
    if (bu > BURST_AT && bu <= BURST_HOLD) {
      const p = (bu - BURST_AT) / (BURST_HOLD - BURST_AT);
      P = 1 - (1 - p) ** 3;
    } else if (bu > BURST_HOLD && bu < BURST_BACK) {
      P = 1 - smooth((bu - BURST_HOLD) / (BURST_BACK - BURST_HOLD));
    }
    chipData.forEach((c, i) => {
      const d = 2.5 * c.speed * P;
      _p.copy(c.n).multiplyScalar(SHELL_MID + d);
      // world floor under this chip (cradle ring, plinth top, studio floor)
      const wx = _p.x;
      const wz = _p.z;
      const hr = Math.hypot(wx, wz);
      let floor = 0.03;
      if (Math.abs(wx) < 1.4 && Math.abs(wz) < 1.0) floor = PLINTH_TOP + 0.035;
      if (hr > 0.48 && hr < 0.64) floor = 0.465;
      _p.y = Math.max(_p.y, floor - CY);
      _qt.setFromAxisAngle(c.axis, c.spin * P);
      _q.copy(_qt).multiply(c.q0);
      _s.set(c.s * c.sx, c.s * c.sy, c.s);
      _m.compose(_p, _q, _s);
      chips.setMatrixAt(i, _m);
      if (c === tracked) chipRider.position.copy(_p);
    });
    chips.instanceMatrix.needsUpdate = true;
    chips.visible = burstOn;
    const fb = win(bu, BURST_AT, BURST_AT + 0.01) * (1 - win(bu, BURST_AT + 0.015, BURST_AT + 0.045));
    fireMat.opacity = 0.85 * fb;
    fireball.visible = fb > 0.01;
    fireball.scale.setScalar(0.5 + 1.6 * win(bu, BURST_AT, BURST_AT + 0.05));
    fuze.position.y = 7 * P;

    // --- visibility ---
    setShown(solidBody, !cut && !burstOn);
    setShown(cutBody, cut && !burstOn);
    setShown(well, cut && !burstOn);
    setShown(headFull, !cut);
    setShown(headHalf, cut);
    setShown(headSec, cut);
    setShown(pocket, cut);
    setShown(primer, cut);
    const pinGone = state.fired > 0.5 || state.noPin > 0.5;
    setShown(pinGroup, !pinGone);
    setShown(clipGroup, !pinGone);
    setShown(gripArrow, state.grip > 0.5);
    const press = 0.035 * (0.5 - 0.5 * Math.cos(TAU * 3 * state.locks));
    gripArrow.position.copy(gripN).multiplyScalar(R + 0.02 + 0.035 + 0.02 - press);
    setShown(pine, state.compare > 0.5);
  }
  apply();

  return {
    group: root,
    state,
    setLabels: labels.setLabels,
    pin(partial) {
      Object.assign(
        state,
        { sway: 0, locks: 0, strike: 0, burn: 0, burst: 0, run: 0, cut: 0, fired: 0, burnBase: 0, compare: 0, grip: 0, noPin: 0 },
        partial,
      );
      apply();
    },
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    // one step's lap: its own scalar, every other lap scalar zeroed, so a
    // lap is self-contained even when its onEnter did not re-run
    lap(key, t) {
      Object.assign(state, { sway: 0, locks: 0, strike: 0, burn: 0, burst: 0, run: 0 }, { [key]: t });
      apply();
    },
    parts: { grenade, body: bodyGroup, fuze, lever, striker, pin: pinGroup, clip: clipGroup, chips, pineapple: pine },
  };
}
