import * as THREE from 'three';
import { studioPlinth } from '../../framework/parts.js';
import { beveledBox, tubeAlong } from '../../framework/geometry.js';
import { calloutSets } from '../../framework/callouts.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';

// A stem-style true-wireless earbud and its open charging case, presented as
// a studio product shot: the sealed bud floating beside the case, then the
// shell ghosted, then each job it does run as its own loop.
//
// MECHANISM (researched — iFixit AirPods Pro teardown: coin-cell battery in
// the head with the driver behind it, inner "ear-facing" microphone, H1/H2
// system-in-package with antenna connector on the stem board; Electronics360 /
// IHS teardown: bud cell ~44 mAh, case pack 3.81 V 519 mAh; Lumafield CT of
// the 2nd gen; Bose/Apple patents: case Hall-effect lid sensor + well magnets
// + pogo contacts at the stem tip; Qualcomm TWS whitepaper: relay vs
// eavesdrop; Bluetooth BR/EDR: 2.4 GHz, 79 x 1 MHz channels, 1,600 hops/s):
//
//  - The phone sends compressed audio as 2.4 GHz radio. The antenna and the
//    audio/radio chip ride the stem's logic board; the chip buffers packets,
//    decodes them and drives the speaker through an amplifier.
//  - The speaker is a dynamic driver: a magnet + steel cup/pole piece leave a
//    narrow ring gap; a voice coil sits in that gap glued to a dome. Current
//    one way pushes the coil out, the other way pulls it in.
//  - The silicone tip SEALS the canal, so the dome compresses a closed pocket
//    of ~2 cm^3. In a sealed cavity much smaller than the wavelength the
//    pressure is uniform and set by volume change: dp = gamma*P0*dV/V. 100 dB
//    (2.8 Pa peak) in 2 cm^3 with ~5e-5 m^2 of effective dome area needs
//    ~0.8 um of travel — "about one micrometre". (Our calculation; no
//    published measurement found. Disclosed in the plan.)
//  - ANC: outer mic hears ambient noise (feedforward), chip plays it
//    inverted, inner mic hears the residue (feedback).
//  - Case: magnets beside each well pull the bud down onto two spring pins;
//    they meet two contacts at the stem tip. A Hall sensor at the rim sees
//    the lid magnet leave when the lid opens.
//
// HONEST EXAGGERATIONS (said in the step hints): driver/dome travel is drawn
// hundreds of times larger; the lifted driver is drawn ~1.9x; the canal is an
// abstract tube (no anatomy — house rule); radio rings and packets are drawn.
//
// PROPORTIONS (1 unit = 20 mm). Bud 30.9 x 24 x 21.8 mm -> 1.53 tall
// (head top 0.45 to stem tip -1.08), head ellipsoid 0.48/0.45/0.40, stem
// r 0.12 (~5 mm), tip OD 0.58 (11.6 mm), driver 10 mm -> r 0.25, coin cell
// 12 x 5.4 mm -> r 0.30 x 0.27. Case 60.6 x 45.2 x 21.7 mm -> 3.03 x 2.26 x
// 1.09 (base 1.30 + lid 0.96). Ratios: case width / bud height = 1.98
// (real 1.96); stem / bud height = 0.59.
//
// STATE — one object, one apply(). pin() resets EVERY scalar to DEFAULTS
// before merging, so no step inherits another's mid-lap pose. Pose programs
// (overview, inside, radio, driver, seal, anc, dock) are pure functions of
// the lap fraction u with u=0 and u=1 identical.

// --- layout ------------------------------------------------------------------
const PLINTH_H = 0.22;
const HA = 0.48; // head ellipsoid radii (x, y, z)
const HB_ = 0.45;
const HC = 0.4;
const STEM_Z = -0.06;
const STEM_BOT = -1.08;
const N_LOCAL = new THREE.Vector3(0.22, 0.12, 1).normalize(); // nozzle axis

const DRV_Y = 0.2; // driver centre along the nozzle axis (core space)
const DRV_S = 0.25; // driver radius in world units (driver drawn in R=1 units)
const LIFT_SCALE = 1.9;

const CW = 3.03; // case
const CD = 1.09;
const CHB = 1.45; // base height
const CHL = 0.81; // lid height
const WELL_X = 0.85; // bud origin offset from case centre
const HOLE_X = 0.91; // stem hole (bud origin + stem offset)
const SEAT_Y = CHB + 0.42;
const CUP_FLOOR = SEAT_Y + STEM_BOT - 0.005; // 0.785
const LID_OPEN = (-100 * Math.PI) / 180;

const CASE_POS = new THREE.Vector3(-0.85, PLINTH_H, -0.2);
const HOME = new THREE.Vector3(1.25, PLINTH_H + 1.3, 0.3);
const HOME_YAW = 1.35; // nozzle points +x, away from the case
const HOME_TILT = 0.12;
const SEAT = CASE_POS.clone().add(new THREE.Vector3(WELL_X, SEAT_Y, 0));
const HOVER = 0.95;
const LIFT_WORLD = HOME.clone().add(new THREE.Vector3(1.0, 0.55, 0.25));

const CANAL_S0 = 0.47; // canal tube mouth (core space, along the nozzle)
const CANAL_S1 = 1.72; // closed end
const CANAL_R = 0.265;
const AIR_S0 = 0.74; // air pocket starts at the tip face

const ACCENT = 0x8fb8ff;
const NOISE_COL = 0xffa25a;
const ANTI_COL = 0x7fb6ff;

const DEFAULTS = {
  reveal: 0, // bud shell ghosted, internals shown
  caseGhost: 0, // case shell ghosted, case internals shown
  caseOn: 1, // case + partner bud shown (hidden for the bud close-ups)
  place: 'home', // 'home' (floating beside the case) | 'case'
  dock: 0, // case mode: 0 hovering above the well, 1 seated
  settle: 0, // case mode: small vertical offset (magnet snap overshoot)
  spin: 0, // turntable yaw added to the home pose
  bob: 0, // hover bob phase (radians)
  lift: 0, // driver lifted out of the head
  cut: 0, // driver front half removed
  cone: 0, // driver excursion (driver units, R = 1)
  current: 0, // coil current sign/strength for the tint
  canal: 0, // canal tube shown
  press: 0, // air pressure in the canal, -1..1
  radio: 0,
  radioU: 0,
  anc: 0,
  ancU: 0,
  charge: 0,
  chargeU: 0,
  level: 0, // bud battery glow while charging
  chip: 0, // chip glow
};

// ---------------------------------------------------------------------------
//  helpers
// ---------------------------------------------------------------------------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// duplicate every interior point so the lathe keeps a hard edge there
function sharp(profile) {
  const out = [];
  profile.forEach((p, i) => {
    out.push(p);
    if (i > 0 && i < profile.length - 1) out.push(p);
  });
  return out;
}

function latheMesh(profile, material, segs = 64, phiStart = 0, phiLength = TAU) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(pts, segs, phiStart, phiLength), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Section cap for a half-lathe kept on x >= 0: the profile polygon and its
// mirror, laid in the x = 0 plane.
function capMesh(profile, material) {
  const a = new THREE.Shape(profile.map(([r, y]) => new THREE.Vector2(r, y)));
  const b = new THREE.Shape(profile.map(([r, y]) => new THREE.Vector2(-r, y)));
  const geo = new THREE.ShapeGeometry([a, b]);
  geo.rotateY(-Math.PI / 2);
  return new THREE.Mesh(geo, material);
}

// Solid of revolution split into a kept back half (x >= 0, with section caps)
// and a removable front half (x <= 0). `closed` = profile is a closed polygon.
function splitSolid(profile, material, capMat, closed = true, segs = 40) {
  const sp = closed ? sharp(profile) : profile;
  const back = new THREE.Group();
  back.add(latheMesh(sp, material, segs, 0, Math.PI));
  if (closed) back.add(capMesh(profile, capMat));
  const front = latheMesh(sp, material, segs, Math.PI, Math.PI);
  return { back, front };
}

// rounded-rectangle outline (centred) in the shape's XY plane
function roundRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

// a shell extruded UP from y = 0 to y = height, footprint w x d (x, z)
function caseSlab(w, d, r, height, bevel, material, holes = []) {
  const shape = roundRect(w - 2 * bevel, d - 2 * bevel, r - bevel);
  for (const [hx, hz, hr] of holes) {
    const p = new THREE.Path();
    // shape y maps to world -z after the rotation below
    p.absarc(hx, -hz, hr + bevel, 0, TAU, true);
    shape.holes.push(p);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height - 2 * bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 5,
    curveSegments: 40,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// instanced glowing dots, faded by scale (instancing has no per-dot alpha)
function dotField(count, color, size, opacity = 0.95) {
  const geo = new THREE.SphereGeometry(size, 10, 8);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.userData.noOcclude = true;
  mesh.userData.alwaysClear = true;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  function set(i, pos, scale) {
    m.compose(pos, q, s.setScalar(Math.max(0.0001, scale)));
    mesh.setMatrixAt(i, m);
  }
  function commit() {
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, mat, set, commit, count };
}

// hide/show a group AND keep hidden meshes from greying callouts out (the
// label occluder pass only checks each mesh's own .visible)
function show(obj, on) {
  obj.visible = on;
  obj.traverse((o) => {
    if (o.isMesh) o.userData.noOcclude = !on || o.userData.alwaysClear === true;
  });
}

const fx = (o) => {
  o.traverse((m) => {
    if (m.isMesh) {
      m.userData.noOcclude = true;
      m.userData.alwaysClear = true;
      m.castShadow = false;
    }
  });
  return o;
};

// ---------------------------------------------------------------------------
export function buildWirelessEarbuds({ scene }) {
  const group = new THREE.Group();
  scene.add(group);
  const plinth = studioPlinth({ w: 5.6, h: PLINTH_H, d: 2.7 });
  plinth.position.x = 0.15;
  group.add(plinth);

  // ==========================================================================
  //  MATERIALS — extruded/lathed geometry carries ad-hoc UVs: map-free unless
  //  the map is drawn for that exact geometry
  // ==========================================================================
  const whiteShell = (coat) =>
    new THREE.MeshPhysicalMaterial({
      color: 0xf3f3f0,
      metalness: 0,
      roughness: 0.3,
      clearcoat: coat,
      clearcoatRoughness: 0.22,
    });
  const SHELL_COAT = 0.55;
  const shellMat = whiteShell(SHELL_COAT); // hero bud (ghosts)
  const partnerMat = whiteShell(SHELL_COAT); // partner bud (never ghosts)
  const CASE_COAT = 0.45;
  const caseMat = whiteShell(CASE_COAT);
  caseMat.roughness = 0.34;
  const caseInnerMat = new THREE.MeshPhysicalMaterial({ color: 0xeceae6, roughness: 0.55 });
  const tipMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9dbdc,
    roughness: 0.62,
    sheen: 0.6,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0xffffff),
  });
  const partnerTipMat = tipMat.clone();

  const grilleTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#26292e';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#0b0c0e';
    for (let y = 4; y < h; y += 11) {
      for (let x = (y / 11) % 2 ? 9 : 4; x < w; x += 11) {
        c.beginPath();
        c.arc(x, y, 3.4, 0, TAU);
        c.fill();
      }
    }
  });
  const ovalAlpha = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff';
    c.beginPath();
    c.ellipse(w / 2, h / 2, w * 0.46, h * 0.4, 0, 0, TAU);
    c.fill();
  });
  const grilleMat = new THREE.MeshStandardMaterial({ map: grilleTex, roughness: 0.6, metalness: 0.2 });
  const ovalGrilleMat = new THREE.MeshStandardMaterial({
    map: grilleTex,
    alphaMap: ovalAlpha,
    alphaTest: 0.5,
    roughness: 0.6,
    metalness: 0.2,
  });
  const contactMat = new THREE.MeshPhysicalMaterial({
    color: 0xe0c27a,
    metalness: 1,
    roughness: 0.3,
    side: THREE.DoubleSide,
  });

  // internals
  const battMat = new THREE.MeshPhysicalMaterial({
    color: 0xc2c7cd,
    metalness: 1,
    roughness: 0.34,
    emissive: 0x6fe3a0,
    emissiveIntensity: 0,
  });
  const pcbMat = new THREE.MeshStandardMaterial({ color: 0x1f5a45, roughness: 0.55, metalness: 0.15 });
  const chipMat = new THREE.MeshStandardMaterial({
    color: 0x16181c,
    roughness: 0.4,
    emissive: ACCENT,
    emissiveIntensity: 0,
  });
  const smdMat = new THREE.MeshStandardMaterial({ color: 0x8c7a5a, roughness: 0.5 });
  const antennaMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2c27a,
    metalness: 1,
    roughness: 0.28,
    emissive: ACCENT,
    emissiveIntensity: 0,
  });
  const flexMat = new THREE.MeshStandardMaterial({ color: 0xc98a2a, roughness: 0.5, metalness: 0.1 });
  const micMat = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.45, metalness: 0.4 });

  // driver (DoubleSide: section caps + half lathes are seen from both sides)
  const ds = (m) => {
    m.side = THREE.DoubleSide;
    return m;
  };
  const frameMat = ds(new THREE.MeshPhysicalMaterial({ color: 0x2b2e34, roughness: 0.6 }));
  const cupMat = ds(new THREE.MeshPhysicalMaterial({ color: 0x4a4f57, metalness: 1, roughness: 0.42 }));
  const magnetMat = ds(new THREE.MeshPhysicalMaterial({ color: 0xb9bfc7, metalness: 1, roughness: 0.3 }));
  const plateMat = ds(new THREE.MeshPhysicalMaterial({ color: 0x8b929b, metalness: 1, roughness: 0.36 }));
  const coilMat = ds(
    new THREE.MeshPhysicalMaterial({
      color: 0xc9783f,
      metalness: 1,
      roughness: 0.32,
      emissive: 0x000000,
      emissiveIntensity: 1,
    }),
  );
  const domeMat = ds(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6dfcf,
      roughness: 0.32,
      metalness: 0,
      clearcoat: 0.3,
      clearcoatRoughness: 0.3,
    }),
  );
  const surroundMat = ds(new THREE.MeshPhysicalMaterial({ color: 0x9a9488, roughness: 0.5 }));
  // section faces: a touch lighter so the cut reads as a cut
  const capOf = (m, lift = 0.12) => {
    const c = m.clone();
    c.color = m.color.clone().lerp(new THREE.Color(0xffffff), lift);
    c.side = THREE.DoubleSide;
    return c;
  };

  // case internals
  const caseBattMat = new THREE.MeshPhysicalMaterial({ color: 0x5d7088, roughness: 0.5, metalness: 0.2 });
  const caseMagMat = new THREE.MeshPhysicalMaterial({ color: 0x9aa1aa, metalness: 1, roughness: 0.35 });
  const linerMat = new THREE.MeshStandardMaterial({ color: 0x3a3d43, roughness: 0.85, side: THREE.DoubleSide });
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffb347, emissiveIntensity: 0 });

  // ==========================================================================
  //  BUD EXTERIOR (built twice: hero + mirrored partner)
  // ==========================================================================
  const qN = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), N_LOCAL);

  // outer-mic grille: a patch of the head ellipsoid around direction GD
  const GD = new THREE.Vector3(0.15, 0.25, -1);
  const gk = 1 / Math.sqrt((GD.x / HA) ** 2 + (GD.y / HB_) ** 2 + (GD.z / HC) ** 2);
  const GRILLE_P = GD.clone().multiplyScalar(gk); // on the surface
  const GRILLE_N = new THREE.Vector3(GRILLE_P.x / HA ** 2, GRILLE_P.y / HB_ ** 2, GRILLE_P.z / HC ** 2).normalize();
  const gu = new THREE.Vector3(GRILLE_P.x / HA, GRILLE_P.y / HB_, GRILLE_P.z / HC); // unit-sphere dir
  const gTheta = Math.acos(gu.y);
  const gPhi = Math.atan2(gu.z / Math.sin(gTheta), -gu.x / Math.sin(gTheta));

  const STEM_PROFILE = [
    [0.0001, STEM_BOT],
    [0.07, STEM_BOT],
    [0.098, STEM_BOT + 0.007],
    [0.112, STEM_BOT + 0.024],
    [0.116, STEM_BOT + 0.05],
    [0.12, -0.6],
    [0.125, -0.3],
    [0.125, -0.15],
    [0.0001, -0.15],
  ];
  const NOZZLE_PROFILE = [
    [0.0001, 0.28],
    [0.148, 0.28],
    [0.15, 0.5],
    [0.15, 0.672],
    [0.142, 0.68],
    [0.0001, 0.68],
  ];
  const TIP_PROFILE = [
    [0.152, 0.4],
    [0.19, 0.4],
    [0.245, 0.44],
    [0.282, 0.5],
    [0.29, 0.56],
    [0.276, 0.63],
    [0.24, 0.685],
    [0.19, 0.715],
    [0.16, 0.722],
    [0.152, 0.715],
    [0.152, 0.4],
  ];

  function buildExterior(shell, tip) {
    const bud = new THREE.Group();
    const head = new THREE.Mesh(new THREE.SphereGeometry(1, 72, 48), shell);
    head.scale.set(HA, HB_, HC);
    head.castShadow = true;
    head.receiveShadow = true;
    bud.add(head);

    const stem = latheMesh(STEM_PROFILE, shell, 48);
    stem.position.z = STEM_Z;
    stem.scale.z = 0.9;
    bud.add(stem);

    const core = new THREE.Group();
    core.quaternion.copy(qN);
    bud.add(core);
    const nozzle = latheMesh(NOZZLE_PROFILE, shell, 48);
    core.add(nozzle);
    const nozGrille = new THREE.Mesh(new THREE.CircleGeometry(0.138, 40), grilleMat);
    nozGrille.geometry.rotateX(-Math.PI / 2);
    nozGrille.position.y = 0.681;
    core.add(nozGrille);
    const tipMesh = latheMesh(TIP_PROFILE, tip, 64);
    core.add(tipMesh);

    const outerGrille = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 12, gPhi - 0.2, 0.4, gTheta - 0.15, 0.3),
      ovalGrilleMat,
    );
    outerGrille.scale.set(HA * 1.004, HB_ * 1.004, HC * 1.004);
    bud.add(outerGrille);

    // two charging contacts on the stem tip: centre dot + ring
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.036, 0.054, 40), contactMat);
    ring.geometry.rotateX(Math.PI / 2);
    ring.position.y = STEM_BOT - 0.0008;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.018, 24), contactMat);
    dot.geometry.rotateX(Math.PI / 2);
    dot.position.y = STEM_BOT - 0.0008;
    stem.add(ring, dot);

    return { bud, head, stem, core, nozzle, nozGrille, tipMesh, outerGrille, contacts: [ring, dot] };
  }

  // --- hero ------------------------------------------------------------------
  const hero = buildExterior(shellMat, tipMat);
  const bud = hero.bud;
  group.add(bud);
  const core = hero.core;

  // ==========================================================================
  //  BUD INTERNALS (hero only)
  // ==========================================================================
  const internals = new THREE.Group();
  bud.add(internals);
  const coreInt = new THREE.Group();
  coreInt.quaternion.copy(qN);
  internals.add(coreInt);

  // coin cell behind the driver
  const battery = latheMesh(
    sharp([
      [0.0001, -0.205],
      [0.29, -0.205],
      [0.3, -0.195],
      [0.3, 0.03],
      [0.29, 0.045],
      [0.27, 0.05],
      [0.27, 0.065],
      [0.0001, 0.065],
    ]),
    battMat,
    56,
  );
  coreInt.add(battery);
  const battBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.302, 0.302, 0.07, 56, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x23324a, roughness: 0.6, side: THREE.DoubleSide }),
  );
  battBand.position.y = -0.09;
  coreInt.add(battBand);

  // inner (ear-facing) microphone in front of the driver, inside the nozzle
  const innerMic = beveledBox(0.055, 0.03, 0.05, micMat, 0.008);
  innerMic.position.set(0.112, 0.335, 0);
  innerMic.userData.alwaysClear = true; // tiny: must not grey the driver's label
  coreInt.add(innerMic);

  // logic board down the stem, chip on its +x face, antenna strip in front
  const board = beveledBox(0.016, 0.62, 0.15, pcbMat, 0.004);
  board.position.set(0, -0.62, -0.05);
  internals.add(board);
  const chip = beveledBox(0.03, 0.14, 0.11, chipMat, 0.006);
  chip.position.set(-0.021, -0.5, -0.07); // on the board's -x face (faces the camera)
  internals.add(chip);
  for (const [y, z, h] of [
    [-0.66, -0.08, 0.05],
    [-0.73, -0.02, 0.035],
    [-0.38, -0.03, 0.04],
    [-0.83, -0.07, 0.04],
  ]) {
    const s = beveledBox(0.014, h, 0.03, smdMat, 0.003);
    s.position.set(-0.014, y, z);
    internals.add(s);
  }
  const antenna = beveledBox(0.008, 0.5, 0.036, antennaMat, 0.002);
  antenna.position.set(-0.07, -0.7, -0.012);
  internals.add(antenna);
  const ANT_C = new THREE.Vector3(-0.07, -0.7, -0.012);
  // voice mic at the stem tip
  const voiceMic = beveledBox(0.04, 0.03, 0.05, micMat, 0.006);
  voiceMic.position.set(0, -1.0, STEM_Z);
  internals.add(voiceMic);

  // flex from the board up into the head, to the battery and driver
  const flex = tubeAlong(
    [
      [0, -0.31, -0.05],
      [0, -0.22, -0.13],
      [-0.03, -0.12, -0.22],
      [-0.05, -0.02, -0.25],
    ],
    0.009,
    flexMat,
    { radialSegments: 6, tubularSegments: 30 },
  );
  internals.add(flex);

  // ==========================================================================
  //  DRIVER — split solids so the front half can come away for the cutaway.
  //  Drawn in R = 1 units, scaled by DRV_S. Axis = local +Y (dome up).
  // ==========================================================================
  const driver = new THREE.Group(); // pose: seated <-> lifted
  bud.add(driver);
  const drvFixed = new THREE.Group();
  const cone = new THREE.Group(); // coil + dome (moves by S.cone)
  const surround = new THREE.Group(); // moves half as far
  driver.add(drvFixed, cone, surround);
  const fronts = [];
  function addSplit(parent, profile, mat, closed = true) {
    const { back, front } = splitSolid(profile, mat, capOf(mat), closed);
    parent.add(back, front);
    fronts.push(front);
    return back;
  }
  const frameBack = addSplit(drvFixed, [
    [0.84, -0.3],
    [1.0, -0.3],
    [1.0, 0.2],
    [0.84, 0.2],
  ], frameMat);
  const cupBack = addSplit(drvFixed, [
    [0.0001, -0.3],
    [0.72, -0.3],
    [0.72, 0.02],
    [0.64, 0.02],
    [0.64, -0.24],
    [0.0001, -0.24],
  ], cupMat);
  const magnetBack = addSplit(drvFixed, [
    [0.0001, -0.24],
    [0.47, -0.24],
    [0.47, -0.04],
    [0.0001, -0.04],
  ], magnetMat);
  const plateBack = addSplit(drvFixed, [
    [0.0001, -0.04],
    [0.5, -0.04],
    [0.5, 0.02],
    [0.0001, 0.02],
  ], plateMat);
  // basket spokes joining frame to cup (back half only shows in the cut)
  // voice coil: stacked half-tori read as winding
  const coilGeoB = new THREE.TorusGeometry(0.57, 0.024, 8, 32, Math.PI);
  coilGeoB.rotateX(-Math.PI / 2);
  coilGeoB.rotateY(-Math.PI / 2);
  const coilGeoF = new THREE.TorusGeometry(0.57, 0.024, 8, 32, Math.PI);
  coilGeoF.rotateX(-Math.PI / 2);
  coilGeoF.rotateY(Math.PI / 2);
  const coilBack = new THREE.Group();
  const coilFront = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const y = -0.13 + i * 0.044;
    const b = new THREE.Mesh(coilGeoB, coilMat);
    b.position.y = y;
    coilBack.add(b);
    const f = new THREE.Mesh(coilGeoF, coilMat);
    f.position.y = y;
    coilFront.add(f);
  }
  cone.add(coilBack, coilFront);
  fronts.push(coilFront);
  // former the coil is wound on, up to the dome
  addSplit(cone, [
    [0.555, -0.14],
    [0.565, -0.14],
    [0.565, 0.21],
    [0.555, 0.21],
  ], domeMat);
  const domeBack = addSplit(
    cone,
    [
      [0.0001, 0.43],
      [0.2, 0.415],
      [0.38, 0.37],
      [0.5, 0.3],
      [0.57, 0.21],
    ],
    domeMat,
    false,
  );
  addSplit(
    surround,
    [
      [0.57, 0.21],
      [0.62, 0.245],
      [0.71, 0.27],
      [0.8, 0.245],
      [0.84, 0.2],
    ],
    surroundMat,
    false,
  );

  // the dome, its former and the surround are thin membranes: they must not
  // grey out labels on the driver they belong to
  for (const g of [cone, surround]) {
    g.traverse((o) => {
      if (o.isMesh && o.material !== coilMat) o.userData.alwaysClear = true;
    });
  }

  // seat + lifted poses (lifted orientation solved in WORLD at the home pose
  // so the section faces the step camera, then taken into bud space)
  const qSeat = qN.clone();
  const posSeat = N_LOCAL.clone().multiplyScalar(DRV_Y);
  const qHome = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, HOME_YAW, HOME_TILT, 'YXZ'));
  const qHomeInv = qHome.clone().invert();
  const A = new THREE.Vector3(0.12, 1, 0.38).normalize(); // dome axis, world
  const toCam = new THREE.Vector3(0.25, 0.25, 1).normalize();
  const Ns = toCam.clone().addScaledVector(A, -toCam.dot(A)).normalize(); // section normal
  const dX = Ns.clone().negate();
  const dZ = new THREE.Vector3().crossVectors(dX, A);
  const qLiftW = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(dX, A, dZ));
  const qLift = qHomeInv.clone().multiply(qLiftW);
  const posLift = LIFT_WORLD.clone().sub(HOME).applyQuaternion(qHomeInv);

  // ==========================================================================
  //  CANAL — an abstract sealed tube standing in for the ear canal
  // ==========================================================================
  const canal = new THREE.Group();
  core.add(canal);
  const tubeMat = new THREE.MeshPhysicalMaterial({
    color: 0xcfdcf0,
    roughness: 0.18,
    metalness: 0,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(CANAL_R, CANAL_R, CANAL_S1 - CANAL_S0, 56, 1, true),
    tubeMat,
  );
  tube.position.y = (CANAL_S0 + CANAL_S1) / 2;
  canal.add(tube);
  const endCap = new THREE.Mesh(
    new THREE.CircleGeometry(CANAL_R, 48),
    new THREE.MeshPhysicalMaterial({
      color: 0xd9c6c0,
      roughness: 0.5,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  endCap.geometry.rotateX(-Math.PI / 2);
  endCap.position.y = CANAL_S1;
  canal.add(endCap);
  const rimMat = new THREE.MeshBasicMaterial({ color: 0xbfd2ee, transparent: true, opacity: 0.5, depthWrite: false });
  for (const y of [CANAL_S0, CANAL_S1]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(CANAL_R, 0.004, 6, 72), rimMat);
    r.rotation.x = Math.PI / 2;
    r.position.y = y;
    canal.add(r);
  }
  const airMat = new THREE.MeshBasicMaterial({
    color: ACCENT,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const air = new THREE.Mesh(
    new THREE.CylinderGeometry(CANAL_R - 0.012, CANAL_R - 0.012, CANAL_S1 - AIR_S0, 48, 1, false),
    airMat,
  );
  air.position.y = (AIR_S0 + CANAL_S1) / 2;
  canal.add(air);
  const pressRings = [];
  const PR_N = 7;
  const prMat = new THREE.MeshBasicMaterial({ color: 0xdfeaff, transparent: true, opacity: 0.75, depthWrite: false });
  for (let i = 0; i < PR_N; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(CANAL_R - 0.016, 0.006, 6, 64), prMat);
    r.rotation.x = Math.PI / 2;
    r.userData.s0 = AIR_S0 + ((i + 1) / (PR_N + 1)) * (CANAL_S1 - AIR_S0);
    canal.add(r);
    pressRings.push(r);
  }
  fx(canal);
  const sealAnchor = new THREE.Object3D();
  sealAnchor.position.set(CANAL_R, CANAL_S0 + 0.08, 0);
  canal.add(sealAnchor);
  const airAnchor = new THREE.Object3D();
  airAnchor.position.set(0, 1.3, CANAL_R * 0.4);
  canal.add(airAnchor);

  // ==========================================================================
  //  RADIO — rings converging on the antenna, packets to the chip
  // ==========================================================================
  const radio = new THREE.Group();
  bud.add(radio);
  const RING_N = 4;
  const HOP_COLS = [0x8fb8ff, 0x9fe8ff, 0xb7a6ff, 0x8ff0d0];
  const radioRings = [];
  for (let i = 0; i < RING_N; i++) {
    const m = new THREE.MeshBasicMaterial({
      color: ACCENT,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const r = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 96), m);
    r.geometry.rotateX(-Math.PI / 2);
    r.position.copy(ANT_C);
    radio.add(r);
    radioRings.push(r);
  }
  const pktCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.75, -0.62, 0.35),
    new THREE.Vector3(-0.38, -0.68, 0.16),
    new THREE.Vector3(-0.09, -0.72, -0.012),
    new THREE.Vector3(-0.05, -0.64, -0.05),
    new THREE.Vector3(-0.04, -0.5, -0.07),
  ]);
  const PKT_N = 6;
  const pktMat = new THREE.MeshBasicMaterial({
    color: 0xd8e8ff,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pktGeo = new THREE.BoxGeometry(0.075, 0.045, 0.045);
  const pkts = [];
  for (let i = 0; i < PKT_N; i++) {
    const p = new THREE.Mesh(pktGeo, pktMat);
    radio.add(p);
    pkts.push(p);
  }
  // the chip's buffer: a short queue of packets held in reserve above it
  const bufMats = [];
  const bufAnchor = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0xbcd6ff, transparent: true, opacity: 0.9, depthWrite: false });
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.05), m);
    b.position.set(-0.038, -0.405 + i * 0.042, -0.07);
    bufAnchor.add(b);
    bufMats.push(m);
  }
  radio.add(bufAnchor);
  fx(radio);

  // ==========================================================================
  //  ANC — noise wave into the outer mic; noise, anti-noise and residue in
  //  the canal
  // ==========================================================================
  const anc = new THREE.Group();
  bud.add(anc);
  const ancIn = new THREE.Group();
  core.add(ancIn);
  const OUT_N = 56;
  const IN_N = 52;
  const outWave = dotField(OUT_N, NOISE_COL, 0.014);
  anc.add(outWave.mesh);
  const inNoise = dotField(IN_N, NOISE_COL, 0.011, 0.85);
  const inAnti = dotField(IN_N, ANTI_COL, 0.011, 0.9);
  const inSum = dotField(IN_N, 0xffffff, 0.012, 0.95);
  ancIn.add(inNoise.mesh, inAnti.mesh, inSum.mesh);
  // wave planes: transverse = world up, orthogonalised, at the home pose
  const upB = new THREE.Vector3(0, 1, 0).applyQuaternion(qHomeInv); // bud space
  const outPerp = upB.clone().addScaledVector(GRILLE_N, -upB.dot(GRILLE_N)).normalize();
  const qNInv = qN.clone().invert();
  const upC = upB.clone().applyQuaternion(qNInv); // core space
  const inPerp = upC.clone().setY(0).normalize(); // perpendicular to core +Y
  const outAnchor = new THREE.Object3D();
  outAnchor.position.copy(GRILLE_P).addScaledVector(GRILLE_N, 0.42);
  anc.add(outAnchor);
  const antiAnchor = new THREE.Object3D();
  antiAnchor.position.set(0, 1.25, 0).addScaledVector(inPerp, 0.09);
  ancIn.add(antiAnchor);
  const sumAnchor = new THREE.Object3D();
  sumAnchor.position.set(0, 1.6, 0);
  ancIn.add(sumAnchor);

  // charge path inside the bud: stem contacts -> board -> flex -> cell
  const budChargeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, STEM_BOT + 0.01, STEM_Z),
    new THREE.Vector3(-0.01, -0.95, -0.04),
    new THREE.Vector3(-0.014, -0.7, -0.03),
    new THREE.Vector3(-0.014, -0.4, -0.03),
    new THREE.Vector3(0, -0.24, -0.12),
    new THREE.Vector3(-0.04, -0.08, -0.24),
    new THREE.Vector3(-0.03, -0.02, -0.12),
  ]);
  const CH_N = 9;
  const budCharge = dotField(CH_N, 0x8ff0b0, 0.016);
  bud.add(budCharge.mesh);

  // ==========================================================================
  //  CASE
  // ==========================================================================
  const caseG = new THREE.Group();
  caseG.position.copy(CASE_POS);
  group.add(caseG);
  const caseShell = new THREE.Group();
  caseG.add(caseShell);
  const base = caseSlab(CW, CD, 0.5, CHB, 0.05, caseMat, [
    [-HOLE_X, 0, 0.145],
    [HOLE_X, 0, 0.145],
  ]);
  caseShell.add(base);
  const lid = new THREE.Group();
  lid.position.set(0, CHB, -CD / 2);
  lid.rotation.x = LID_OPEN;
  caseG.add(lid);
  const lidShell = caseSlab(CW, CD, 0.5, CHL, 0.11, caseMat);
  lidShell.position.z = CD / 2;
  lid.add(lidShell);
  // lid underside: two shallow pockets for the heads
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.CircleGeometry(1, 40), caseInnerMat);
    p.geometry.rotateX(Math.PI / 2);
    p.scale.set(0.5, 1, 0.38);
    p.position.set(sx * WELL_X * 0.95, -0.002, CD / 2);
    lid.add(p);
  }
  // hinge barrel
  const hinge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.7, 16),
    new THREE.MeshPhysicalMaterial({ color: 0xb8bec6, metalness: 1, roughness: 0.3 }),
  );
  hinge.rotation.z = Math.PI / 2;
  hinge.position.set(0, CHB, -CD / 2 + 0.06);
  caseG.add(hinge);
  // status light on the front face
  const led = new THREE.Mesh(new THREE.CircleGeometry(0.022, 20), ledMat);
  led.position.set(0, CHB - 0.32, CD / 2 + 0.002);
  caseG.add(led);

  // well liners + spring pins
  const pinMat = new THREE.MeshPhysicalMaterial({ color: 0xf0cf80, metalness: 1, roughness: 0.25, emissive: 0xffc860, emissiveIntensity: 0.35 });
  const liners = [];
  const pins = [];
  for (const sx of [-1, 1]) {
    const liner = latheMesh(
      [
        [0.0001, CUP_FLOOR],
        [0.142, CUP_FLOOR],
        [0.142, CHB - 0.004],
      ],
      linerMat,
      40,
    );
    liner.position.x = sx * HOLE_X;
    caseG.add(liner);
    liners.push(liner);
    for (const [dx, h] of [
      [0, 0.02],
      [0.05, 0.02],
    ]) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, h, 14), pinMat);
      pin.position.set(sx * HOLE_X + dx, CUP_FLOOR + h / 2, 0);
      caseG.add(pin);
      pins.push(pin);
    }
  }

  // internals: two-cell battery pack, board, well magnets, lid sensor
  const caseInt = new THREE.Group();
  caseG.add(caseInt);
  const cells = [];
  for (const sx of [-1, 1]) {
    const c = beveledBox(0.86, 0.3, 0.74, caseBattMat, 0.04);
    c.position.set(sx * 0.46, 0.3, 0);
    caseInt.add(c);
    cells.push(c);
  }
  const caseBoard = beveledBox(2.3, 0.025, 0.8, pcbMat, 0.008);
  caseBoard.position.set(0, 0.5, 0);
  caseInt.add(caseBoard);
  for (const [x, z, w] of [
    [0.25, 0.15, 0.16],
    [-0.15, -0.2, 0.12],
    [0.55, -0.12, 0.1],
  ]) {
    const s = beveledBox(w, 0.03, w * 0.8, chipMat, 0.008);
    s.position.set(x, 0.527, z);
    caseInt.add(s);
  }
  const wellMagnets = [];
  for (const sx of [-1, 1]) {
    const m = beveledBox(0.1, 0.24, 0.12, caseMagMat, 0.015);
    m.position.set(sx * (HOLE_X + 0.25), CHB - 0.3, 0.06);
    caseInt.add(m);
    wellMagnets.push(m);
  }
  const hallMat = new THREE.MeshStandardMaterial({ color: 0xd7dde6, roughness: 0.4, emissive: ACCENT, emissiveIntensity: 0.35 });
  const hallBoard = beveledBox(0.3, 0.16, 0.02, pcbMat, 0.005);
  hallBoard.position.set(0.25, CHB - 0.16, CD / 2 - 0.06);
  caseInt.add(hallBoard);
  const hall = beveledBox(0.11, 0.07, 0.035, hallMat, 0.008);
  hall.position.set(0.25, CHB - 0.15, CD / 2 - 0.04);
  caseInt.add(hall);
  const caseChargeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.46, 0.46, 0.15),
    new THREE.Vector3(0.6, 0.55, 0.15),
    new THREE.Vector3(0.8, 0.58, 0.08),
    new THREE.Vector3(HOLE_X, 0.64, 0.0),
    new THREE.Vector3(HOLE_X, CUP_FLOOR + 0.02, 0.0),
  ]);
  const caseCharge = dotField(7, 0x8ff0b0, 0.02);
  caseG.add(caseCharge.mesh);

  // --- partner bud (left well, mirrored, never ghosted) -----------------------
  const partner = buildExterior(partnerMat, partnerTipMat);
  partner.bud.scale.x = -1;
  partner.bud.rotation.y = Math.PI / 2;
  partner.bud.position.set(-WELL_X, SEAT_Y, 0);
  caseG.add(partner.bud);

  // ==========================================================================
  //  LABELS
  // ==========================================================================
  const labels = calloutSets(['exterior', 'internal', 'radio', 'driver', 'seal', 'anc', 'case']);
  const mk = (parent, p) => {
    const o = new THREE.Object3D();
    o.position.copy(p);
    parent.add(o);
    return o;
  };
  const tipFront = mk(core, new THREE.Vector3(0.2, 0.66, 0));
  const stemMid = mk(bud, new THREE.Vector3(0.11, -0.75, STEM_Z));
  const stemTip = mk(bud, new THREE.Vector3(0, STEM_BOT, STEM_Z));
  const grilleA = mk(bud, GRILLE_P);
  const caseFront = mk(caseG, new THREE.Vector3(0.25, 0.75, CD / 2));

  labels.add('exterior', tipFront, 'Silicone ear tip', [0, 0, 0], 40, 70);
  labels.add('exterior', stemMid, 'Stem', [0, 0, 0], -10, 70);
  labels.add('exterior', grilleA, 'Outer mic', [0, 0, 0], 120, 60);
  labels.add('exterior', stemTip, 'Charging contacts', [0, 0, 0], -30, 70);
  labels.add('exterior', caseFront, 'Charging case', [0, 0, 0], -60, 60);

  labels.add('internal', battery, 'Coin-cell battery', [-0.2, -0.1, 0], 160, 70);
  labels.add('internal', domeBack, 'Speaker driver', [0, 0.46, 0], 50, 80);
  labels.add('internal', chip, 'Audio + radio chip', [-0.016, 0, 0], -10, 80);
  labels.add('internal', antenna, 'Antenna', [-0.005, -0.15, 0], -40, 70);
  labels.add('internal', innerMic, 'Inner mic', [0, 0.015, 0], 5, 110);

  labels.add('radio', antenna, 'Antenna', [-0.005, -0.12, 0], -140, 70);
  labels.add('radio', chip, 'Chip unpacks the packets', [-0.016, 0.02, 0], -5, 100);
  const ringAnchor = mk(radio, ANT_C.clone().add(new THREE.Vector3(-0.62, 0.0, 0.62)));
  labels.add('radio', ringAnchor, '2.4 GHz radio', [0, 0, 0], 70, 60);

  labels.add('driver', magnetBack, 'Magnet', [-0.02, -0.14, 0.25], -75, 60);
  labels.add('driver', plateBack, 'Steel pole piece', [-0.02, -0.01, -0.3], 160, 70);
  labels.add('driver', coilBack, 'Voice coil', [-0.03, 0.03, 0.57], -5, 80);
  labels.add('driver', domeBack, 'Diaphragm', [-0.02, 0.43, -0.12], 60, 70);

  labels.add('seal', sealAnchor, 'Tip seals the canal', [0, 0, 0], 80, 60);
  labels.add('seal', airAnchor, 'Sealed air pocket', [0, 0, 0], 60, 60);
  labels.add('seal', domeBack, 'Diaphragm', [0, 0.46, 0], 120, 60);

  labels.add('anc', outAnchor, 'Noise outside', [0, 0.06, 0], 75, 55);
  labels.add('anc', grilleA, 'Outer mic', [0, 0, 0], -150, 60);
  labels.add('anc', antiAnchor, 'Flipped wave from the driver', [0, 0, 0], 55, 80);
  labels.add('anc', sumAnchor, 'Almost nothing left', [0, 0, 0], -50, 80);
  labels.add('anc', innerMic, 'Inner mic', [0, 0.015, 0], -100, 70);

  labels.add('case', wellMagnets[1], 'Magnet pulls the bud in', [0, 0.05, 0.06], 30, 80);
  labels.add('case', pins[2], 'Spring pins', [0, 0, 0], -40, 120);
  labels.add('case', cells[0], 'Case battery', [0, 0, 0.37], -120, 60);
  labels.add('case', hall, 'Lid sensor', [0, 0, 0.02], -60, 90);

  // ==========================================================================
  //  STATE
  // ==========================================================================
  const S = { ...DEFAULTS };
  const _v = new THREE.Vector3();
  const _w = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _qy = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0);
  const qTilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), HOME_TILT);
  const qCase = new THREE.Quaternion().setFromAxisAngle(Y, -Math.PI / 2);
  const coilWarm = new THREE.Color(0xff6a1a);
  const coilCool = new THREE.Color(0x2f7dff);
  const airHi = new THREE.Color(0xffc49a);
  const airLo = new THREE.Color(0x6f9cff);
  const hopCol = new THREE.Color();

  let ghostState = null;
  function setGhost(on) {
    shellMat.transparent = on;
    shellMat.opacity = on ? 0.1 : 1;
    shellMat.depthWrite = !on;
    shellMat.clearcoat = on ? 0 : SHELL_COAT;
    tipMat.transparent = on;
    tipMat.opacity = on ? 0.22 : 1;
    tipMat.depthWrite = !on;
    tipMat.sheen = on ? 0 : 0.6;
    shellMat.needsUpdate = true;
    tipMat.needsUpdate = true;
    for (const o of [hero.head, hero.stem, hero.nozzle, hero.tipMesh]) o.castShadow = !on;
    show(hero.nozGrille, !on);
    show(hero.outerGrille, !on);
    show(internals, on);
    show(driver, on);
  }
  let caseGhostState = null;
  let caseOnState = null;
  function setCaseGhost(on) {
    caseMat.transparent = on;
    caseMat.opacity = on ? 0.1 : 1;
    caseMat.depthWrite = !on;
    caseMat.clearcoat = on ? 0 : CASE_COAT;
    caseMat.needsUpdate = true;
    linerMat.transparent = on;
    linerMat.opacity = on ? 0.25 : 1;
    linerMat.depthWrite = !on;
    linerMat.needsUpdate = true;
    caseInnerMat.transparent = on;
    caseInnerMat.opacity = on ? 0.15 : 1;
    caseInnerMat.depthWrite = !on;
    caseInnerMat.needsUpdate = true;
    base.castShadow = !on;
    lidShell.castShadow = !on;
    show(caseInt, on);
  }

  function apply() {
    const ghost = S.reveal > 0.5;
    if (ghost !== ghostState) {
      setGhost(ghost);
      ghostState = ghost;
    }
    const cg = S.caseGhost > 0.5;
    const caseOn = S.caseOn > 0.5;
    if (cg !== caseGhostState || caseOn !== caseOnState) {
      if (cg !== caseGhostState) setCaseGhost(cg);
      show(caseG, caseOn);
      if (caseOn) show(caseInt, cg);
      caseGhostState = cg;
      caseOnState = caseOn;
    }

    // --- hero placement -------------------------------------------------------
    if (S.place === 'case') {
      const d = clamp01(S.dock);
      bud.position.copy(SEAT);
      bud.position.y += (1 - d) * HOVER + S.settle;
      bud.quaternion.copy(qCase);
    } else {
      bud.position.copy(HOME);
      bud.position.y += 0.03 * Math.sin(S.bob);
      _qy.setFromAxisAngle(Y, HOME_YAW + S.spin);
      bud.quaternion.copy(_qy).multiply(qTilt);
    }

    // --- driver ------------------------------------------------------------------
    const lf = smooth(S.lift);
    driver.position.lerpVectors(posSeat, posLift, lf);
    driver.quaternion.slerpQuaternions(qSeat, qLift, lf);
    driver.scale.setScalar(DRV_S * (1 + (LIFT_SCALE - 1) * lf));
    const cut = S.cut > 0.5;
    for (const f of fronts) show(f, ghost && !cut);
    cone.position.y = S.cone;
    surround.position.y = S.cone * 0.5;
    surround.scale.y = 1;
    const cur = THREE.MathUtils.clamp(S.current, -1, 1);
    coilMat.emissive.copy(cur >= 0 ? coilWarm : coilCool);
    coilMat.emissiveIntensity = Math.abs(cur) * 1.5;

    // --- canal ---------------------------------------------------------------------
    const canalOn = S.canal > 0.5;
    canal.visible = canalOn;
    {
      const p = THREE.MathUtils.clamp(S.press, -1, 1);
      airMat.color.copy(p >= 0 ? airHi : airLo);
      airMat.opacity = 0.06 + 0.16 * Math.abs(p);
      // uniform compression: displacement falls linearly to zero at the end
      const d0 = S.cone * DRV_S * 1.2;
      for (const r of pressRings) {
        const s = r.userData.s0;
        r.position.y = s + d0 * ((CANAL_S1 - s) / (CANAL_S1 - AIR_S0));
      }
    }

    // --- radio -------------------------------------------------------------------
    const radioOn = S.radio > 0.5;
    radio.visible = radioOn;
    chipMat.emissiveIntensity = Math.max(ghost ? 0.3 : 0, clamp01(S.chip) * 0.9);
    antennaMat.emissiveIntensity = radioOn ? 0.5 : ghost ? 0.3 : 0;
    {
      const u = S.radioU;
      const CYC = 4; // pulses per ring per lap (whole)
      radioRings.forEach((r, i) => {
        const ph = u * CYC + i / RING_N;
        const life = ph - Math.floor(ph); // 0 far -> 1 arrived
        const rad = 0.1 + 1.25 * (1 - life) ** 1.3;
        r.scale.set(rad, 1, rad);
        r.material.opacity = Math.sin(Math.PI * life) * 0.75;
        const idx = ((Math.floor(ph) % HOP_COLS.length) + HOP_COLS.length) % HOP_COLS.length;
        r.material.color.copy(hopCol.setHex(HOP_COLS[(idx + i) % HOP_COLS.length]));
      });
      pkts.forEach((p, i) => {
        const t = (u * 8 + i / PKT_N) % 1;
        pktCurve.getPointAt(t, p.position);
        const a = Math.min(1, t * 6, (1 - t) * 8);
        p.scale.setScalar(Math.max(0.0001, a));
      });
      // the queue fills as packets land and drains as the chip plays them
      const fill = (u * 8) % 1;
      bufMats.forEach((m, i) => {
        m.opacity = 0.35 + 0.6 * clamp01(Math.sin(Math.PI * (fill + i / 3)) ** 2);
      });
    }

    // --- ANC -----------------------------------------------------------------------
    const ancOn = S.anc > 0.5;
    anc.visible = ancOn;
    ancIn.visible = ancOn;
    {
      const u = S.ancU;
      const CYC = 7; // odd: verify samples 0.2 and 0.7 of the lap
      // outside: travelling toward the grille
      const L = 0.75;
      const kO = (TAU * 3) / L;
      for (let i = 0; i < OUT_N; i++) {
        const s = 0.06 + (i / (OUT_N - 1)) * L;
        const ph = kO * s + TAU * CYC * u;
        _v.copy(GRILLE_P)
          .addScaledVector(GRILLE_N, s)
          .addScaledVector(outPerp, 0.07 * Math.sin(ph));
        const fade = Math.min(1, (s - 0.06) / 0.12, (L + 0.06 - s) / 0.25);
        outWave.set(i, _v, fade);
      }
      outWave.commit();
      // inside: noise heading down the canal, its mirror, and the residue
      const s0 = AIR_S0 + 0.04;
      const s1 = CANAL_S1 - 0.04;
      const kI = (TAU * 2.5) / (s1 - s0);
      const A0 = 0.11;
      for (let i = 0; i < IN_N; i++) {
        const s = s0 + (i / (IN_N - 1)) * (s1 - s0);
        const ph = kI * s - TAU * CYC * u;
        const n = Math.sin(ph);
        _w.set(0, s, 0);
        _v.copy(_w).addScaledVector(inPerp, A0 * n);
        inNoise.set(i, _v, 1);
        _v.copy(_w).addScaledVector(inPerp, -A0 * n);
        inAnti.set(i, _v, 1);
        _v.copy(_w).addScaledVector(inPerp, 0.1 * A0 * Math.sin(ph + 0.9));
        inSum.set(i, _v, 1.15);
      }
      inNoise.commit();
      inAnti.commit();
      inSum.commit();
    }

    // --- charge ------------------------------------------------------------------------
    const ch = clamp01(S.charge);
    const chOn = ch > 0.01;
    budCharge.mesh.visible = chOn;
    caseCharge.mesh.visible = chOn;
    {
      const u = S.chargeU;
      for (let i = 0; i < CH_N; i++) {
        const t = (u + i / CH_N) % 1;
        budChargeCurve.getPointAt(t, _v);
        budCharge.set(i, _v, ch * Math.min(1, t * 8, (1 - t) * 8));
      }
      budCharge.commit();
      for (let i = 0; i < caseCharge.count; i++) {
        const t = (u + i / caseCharge.count) % 1;
        caseChargeCurve.getPointAt(t, _v);
        caseCharge.set(i, _v, ch * Math.min(1, t * 8, (1 - t) * 8));
      }
      caseCharge.commit();
    }
    ledMat.emissiveIntensity = ch * 1.6;
    battMat.emissiveIntensity = clamp01(S.level) * 0.35;
  }

  function pin(o = {}) {
    Object.assign(S, DEFAULTS, o);
    apply();
  }
  function set(o = {}) {
    Object.assign(S, o);
    apply();
  }

  // ==========================================================================
  //  POSE PROGRAMS — pure functions of the lap fraction u (u=0 === u=1)
  // ==========================================================================
  // a little music: whole cycles of each partial per lap
  const music = (u) => 0.6 * Math.sin(TAU * 16 * u) + 0.4 * Math.sin(TAU * 24 * u + 1.1);

  function overview(u) {
    set({ place: 'home', spin: u * TAU, bob: u * TAU * 2 });
  }
  function inside(u) {
    set({ place: 'home', bob: u * TAU * 2, spin: 0.22 * Math.sin(u * TAU), cone: 0.05 * music(u) });
  }
  function radioLoop(u) {
    // chip glow pulses as each packet lands (8 per lap)
    const land = (u * 8) % 1;
    set({
      place: 'home',
      bob: u * TAU,
      radioU: u,
      chip: 0.35 + 0.65 * Math.exp(-((land - 0.05) ** 2) / 0.01),
      cone: 0.05 * music(u),
    });
  }
  function driverLoop(u) {
    const w = Math.sin(TAU * 7 * u);
    set({ place: 'home', cone: 0.14 * w, current: Math.cos(TAU * 7 * u) });
  }
  function sealLoop(u) {
    const w = Math.sin(TAU * 7 * u);
    set({ place: 'home', cone: 0.2 * w, press: w, current: Math.cos(TAU * 7 * u) * 0.6 });
  }
  function ancLoop(u) {
    set({ place: 'home', ancU: u, cone: 0.04 * Math.sin(TAU * 7 * u), press: 0 });
  }
  function dock(u) {
    // hover -> slow approach -> magnet snap -> tiny settle -> charge -> lift
    let d = 0;
    let settle = 0;
    if (u < 0.08) d = 0;
    else if (u < 0.36) {
      const t = (u - 0.08) / 0.28;
      d = t < 0.7 ? 0.55 * smooth(t / 0.7) : 0.55 + 0.45 * ((t - 0.7) / 0.3) ** 2;
    } else if (u < 0.86) {
      d = 1;
      const k = (u - 0.36) / 0.06;
      if (k < 1) settle = -0.012 * Math.exp(-3 * k) * Math.sin(Math.PI * 2 * k);
    } else if (u < 0.98) d = 1 - smooth((u - 0.86) / 0.12);
    const charge = win(u, 0.38, 0.44) * (1 - win(u, 0.8, 0.85));
    set({
      place: 'case',
      dock: d,
      settle,
      charge,
      chargeU: (u * 10) % 1,
      level: win(u, 0.42, 0.82) * (1 - win(u, 0.86, 0.95)),
    });
  }
  function finale(u) {
    set({ place: 'home', spin: u * TAU, bob: u * TAU * 3 });
  }

  pin({});

  return {
    group,
    set,
    pin,
    overview,
    inside,
    radio: radioLoop,
    driver: driverLoop,
    seal: sealLoop,
    anc: ancLoop,
    dock,
    finale,
    setLabels: labels.setLabels,
    parts: { bud, driver, cone, internals, canal, caseG, lid, partner: partner.bud },
  };
}
