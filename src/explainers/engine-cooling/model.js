import * as THREE from 'three';
import { materials, studioPlinth, flowField } from '../../framework/parts.js';
import { beveledBox, tubeAlong, bladeRing, coil } from '../../framework/geometry.js';
import { clamp01, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A car engine's liquid cooling loop as a display rig: a transverse-free,
// longitudinal inline-four with its radiator, electric fan, pressurised
// expansion tank and cabin heater core, all on one studio plinth.
//
// FRAME: +X = the car's front (radiator end), +Z = the side every revealed
// camera looks from (the cutaway window faces +Z), Y up.
//
// PROPORTIONS — ONE scale, 1 unit = 300 mm (MM = 1/300); all constants below
// are millimetres:
//   engine   430 long x 220 wide x 585 tall (pan to cam cover) — a 1.6 L-class
//            inline-four, 80 mm bores at 90 mm pitch
//   radiator 600 x 400 x 30 mm crossflow core + two 40 mm side tanks
//            (about 1.5x the engine's length across, ~0.7x its height)
//   fan      320 mm puller fan on a shroud behind the core
//   tank     110 x 180 x 110 mm pressurised expansion tank, cap on top
//   heater   200 x 150 x 30 mm heater core + blower wheel behind the engine
//            (in a real car it sits behind the dashboard ~1 m back — moved in
//            so the whole loop fits one frame; disclosed)
//
// FLOW (packets ride centripetal Catmull-Rom paths, all ending at the pump):
//   engine    pump eye -> rim -> block jacket (3 lanes) -> head -> thermostat
//   bypass    thermostat chamber -> bypass hose -> pump      (shut thermostat)
//   radiator  thermostat -> upper hose -> hot tank -> 9 tube lanes -> cooled
//             tank -> lower hose -> pump                      (open thermostat)
//   heater    head rear -> heater core (3 U-lanes) -> return hose -> pump
// Packets are coloured by temperature on a blue -> white -> orange ramp.
//
// STATE SCALARS (one pose fn, `set(partial)`):
//   reveal   0 sealed / 1 cutaway (window in block+head, housings halved,
//            hoses ghosted, exhaust manifold off)
//   spin     whole-rig yaw (rad)
//   crank    crankshaft turns (pump x1.25, alternator x2 — whole crank turns
//            in multiples of 4 keep every pulley seamless)
//   fan      fan turns; blower: blower turns
//   flow     coolant phase (whole cycles per lap)
//   air      airflow phase (whole cycles per lap); airOn 0..1
//   temp     0 cold start .. 1 operating temperature (colours)
//   fire     0..1 strength of the per-cylinder heat flashes
//   open     thermostat valve 0 shut .. 1 fully open; melt 0..1 wax state
//   run, bypass, rad, heat  stream densities 0..1
//   heatAir  warm-air stream out of the heater core 0..1
//   ghostTanks 0/1 radiator side tanks see-through
//   level    expansion tank coolant level 0..1; press 0..1 pressure-valve
//            lift; vac 0..1 vacuum-valve opening

const MM = 1 / 300;
const FLOOR = 0.26;
const A = (x, y, z) => [x * MM, FLOOR + y * MM, z * MM];
const V = (x, y, z) => new THREE.Vector3(x * MM, FLOOR + y * MM, z * MM);

// --- engine -----------------------------------------------------------------
const BORES = [-135, -45, 45, 135]; // cylinder axes along X (front = +135)
const SLEEVE_R = 42;
const PAN_Y = [20, 120];
const CASE_Y = [120, 232];
const JACKET_Y = [232, 410];
const DECK_Y = [410, 422];
const HEAD_Y = [422, 530];
const COVER_Y = [530, 585];
const ENG_X = 215; // half-length
const ENG_Z = 110; // half-width of the block
const WIN_Z = 70; // jacket cavity half-depth (window panel sits outside it)
const PACK_Z = 66; // coolant packets ride just inside the removed wall

// --- front of engine: pump, belt -------------------------------------------
const PUMP = { y: 330, z: 55 };
const CRANK = { y: 170, z: 0 };
const ALT = { y: 290, z: -165 };
const R_CRANK = 60;
const R_PUMP = 48; // 60/48 = 1.25 -> pump turns 5 for every 4 crank turns
const R_ALT = 30; // 60/30 = 2
const BELT_X = 268;
const INLET = [238, 245, 138]; // water-inlet fitting under the pump

// --- thermostat (axis X) ------------------------------------------------------
const TH = { y: 480, z: 50 };
const TH_RING_X = 262;
const TH_TRAVEL = 9;

// --- radiator ----------------------------------------------------------------
const RAD_X = [415, 445]; // core back / front face
const RAD_Y = [60, 460];
const RAD_Z = 300; // core half-width; tanks beyond
const TANK_W = 40;
const FAN = { x: 376, y: 260, z: 0 };

// --- expansion tank ------------------------------------------------------------
// far (-Z) front corner: on the +Z side it stood between every cutaway camera
// and the head
const EXP = { x: 285, z: -285, y0: 430, y1: 610 };

// --- heater ---------------------------------------------------------------------
const HC = { x0: -345, x1: -315, y0: 300, y1: 450, z0: -40, z1: 160 };
const BLOWER = { x: -268, y: 372, z: 40 };

const UP = new THREE.Vector3(0, 1, 0);

// Diverging heat ramp: cold blue -> warm white -> hot orange.
const C_COLD = new THREE.Color(0x2f86ff);
const C_MID = new THREE.Color(0xeee6da);
const C_HOT = new THREE.Color(0xff5a22);
const C_AIR_COLD = new THREE.Color(0x7fdcff);
const C_AIR_HOT = new THREE.Color(0xffc28e);
function heatColor(h, out) {
  const x = clamp01(h);
  if (x < 0.5) return out.copy(C_COLD).lerp(C_MID, x / 0.5);
  return out.copy(C_MID).lerp(C_HOT, (x - 0.5) / 0.5);
}

// --- small geometry helpers (mm in, world out) -------------------------------
function slab(x0, x1, y0, y1, z0, z1, mat, bevel = 4) {
  const m = beveledBox((x1 - x0) * MM, (y1 - y0) * MM, (z1 - z0) * MM, mat, bevel * MM);
  m.position.set(((x0 + x1) / 2) * MM, FLOOR + ((y0 + y1) / 2) * MM, ((z0 + z1) / 2) * MM);
  m.receiveShadow = true;
  return m;
}
function xCyl(r, x0, x1, y, z, mat, seg = 40) {
  const g = new THREE.CylinderGeometry(r * MM, r * MM, (x1 - x0) * MM, seg);
  g.rotateZ(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.set(((x0 + x1) / 2) * MM, FLOOR + y * MM, z * MM);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function yCyl(r, y0, y1, x, z, mat, seg = 40) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r * MM, r * MM, (y1 - y0) * MM, seg), mat);
  m.position.set(x * MM, FLOOR + ((y0 + y1) / 2) * MM, z * MM);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function zCyl(r, z0, z1, x, y, mat, seg = 40) {
  const g = new THREE.CylinderGeometry(r * MM, r * MM, (z1 - z0) * MM, seg);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x * MM, FLOOR + y * MM, ((z0 + z1) / 2) * MM);
  m.castShadow = true;
  return m;
}
function hose(pts, r, mat) {
  const m = tubeAlong(
    pts.map((p) => A(...p)),
    r * MM,
    mat,
    { tubularSegments: 90, radialSegments: 18 },
  );
  m.receiveShadow = true;
  return m;
}
function curveOf(pts, closed = false) {
  return new THREE.CatmullRomCurve3(
    pts.map((p) => V(...p)),
    closed,
    'centripetal',
  );
}

// Shape in a local XY plane, wound so its normal faces +Z.
function faceGeo(pts) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    area += x0 * y1 - x1 * y0;
  }
  const p = area < 0 ? [...pts].reverse() : pts;
  return new THREE.ShapeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y))));
}

// A turned part as BOTH a full solid and a half-section with the +Z half
// removed (cut faces in the local z = 0 plane). outer/inner: [[r, a], …] mm,
// `a` running along the axis. axis 'x' is centred on (y, z) = at; axis 'y' on
// (x, z) = at.
function revolved({ outer, inner, axis, at, mat, innerMat, cutMat, seg = 48 }) {
  const v2 = (pts) => pts.map(([r, a]) => new THREE.Vector2(Math.max(r, 0.01) * MM, a * MM));
  const orient = (g) => (axis === 'x' ? g.rotateZ(-Math.PI / 2) : g);
  const place = (o) => {
    if (axis === 'x') o.position.set(0, FLOOR + at[0] * MM, at[1] * MM);
    else o.position.set(at[0] * MM, FLOOR, at[1] * MM);
    return o;
  };
  const full = place(new THREE.Group());
  const fm = new THREE.Mesh(orient(new THREE.LatheGeometry(v2(outer), seg)), mat);
  fm.castShadow = true;
  full.add(fm);

  const cut = place(new THREE.Group());
  const half = (pts, m) => {
    const mesh = new THREE.Mesh(orient(new THREE.LatheGeometry(v2(pts), seg / 2, Math.PI / 2, Math.PI)), m);
    mesh.castShadow = true;
    cut.add(mesh);
  };
  half(outer, mat);
  // the bore is seen from the axis side — whichever way the lathe wound its
  // normals, it must render from there
  if (inner) {
    const im = innerMat.clone();
    im.side = THREE.DoubleSide;
    half(inner, im);
  }
  // the wall section, both sides of the axis
  const ring = inner ? [...outer, ...[...inner].reverse()] : [...outer, [0, outer.at(-1)[1]], [0, outer[0][1]]];
  for (const sgn of [1, -1]) {
    const pts = ring.map(([r, a]) =>
      axis === 'x' ? [a * MM, sgn * r * MM] : [sgn * r * MM, a * MM],
    );
    cut.add(new THREE.Mesh(faceGeo(pts), cutMat));
  }
  return { full, cut };
}

// The serpentine belt: rubber band around the three pulleys (convex hull of
// the pulley rims, resampled evenly), in the plane x = BELT_X.
function beltCurve(pulleys, pad) {
  const pts = [];
  for (const [y, z, r] of pulleys) {
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * TAU;
      pts.push([y + (r + pad) * Math.cos(a), z + (r + pad) * Math.sin(a)]);
    }
  }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  const hull = lower.concat(upper);
  const dense = [];
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(d / 5));
    for (let k = 0; k < n; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return new THREE.CatmullRomCurve3(
    dense.map(([y, z]) => V(BELT_X, y, z)),
    true,
    'centripetal',
  );
}

// Radiator core face: flat tubes (bright bands) with folded fins between.
function coreTexture(repU, repV) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#2b2f34';
  g.fillRect(0, 0, 64, 32);
  for (let x = 0; x < 64; x += 4) {
    g.fillStyle = '#8f969d';
    g.fillRect(x, 9, 2, 23);
    g.fillStyle = '#5d6369';
    g.fillRect(x + 2, 9, 1, 23);
  }
  g.fillStyle = '#b9bec4';
  g.fillRect(0, 0, 64, 9);
  g.fillStyle = '#dde1e5';
  g.fillRect(0, 2, 64, 3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repU, repV);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Coil spring along +X whose free end can be morphed to a compressed length.
function morphSpring({ turns, radius, wire, len0, len1, section = false }, mat) {
  const build = (len) => {
    const { mesh } = coil({ turns, radius: radius * MM, length: len * MM, wireRadius: wire * MM, segmentsPerTurn: 20 }, mat);
    const g = mesh.geometry;
    g.translate(0, (len * MM) / 2, 0); // base at 0, grows along +Y
    g.rotateZ(-Math.PI / 2); // -> +X
    return g;
  };
  const g0 = build(len0);
  const g1 = build(len1);
  g0.morphAttributes.position = [g1.getAttribute('position')];
  g0.morphAttributes.normal = [g1.getAttribute('normal')];
  if (section) {
    // sectioned like the rest of the cutaway: keep only the coils behind the
    // cut plane (z <= 0), so the pellet inside is not caged by wire. Compression
    // is axial, so the same index holds for the morph target.
    const pos = g0.getAttribute('position');
    const src = g0.getIndex().array;
    const keep = [];
    for (let i = 0; i < src.length; i += 3) {
      const z = (pos.getZ(src[i]) + pos.getZ(src[i + 1]) + pos.getZ(src[i + 2])) / 3;
      if (z <= 0) keep.push(src[i], src[i + 1], src[i + 2]);
    }
    g0.setIndex(keep);
  }
  const m = new THREE.Mesh(g0, mat);
  m.updateMorphTargets();
  m.castShadow = true;
  return m;
}

export function buildEngineCooling({ scene }) {
  const root = new THREE.Group();
  root.name = 'engine-cooling';
  scene.add(root);
  const rig = new THREE.Group(); // everything that yaws in the finale
  root.add(rig);

  // --- materials ----------------------------------------------------------------
  const tiled = (mat, rep, rough) => {
    for (const k of ['roughnessMap', 'normalMap']) {
      if (mat[k]) {
        mat[k] = mat[k].clone();
        mat[k].wrapS = mat[k].wrapT = THREE.RepeatWrapping;
        mat[k].repeat.set(rep, rep);
        mat[k].needsUpdate = true;
      }
    }
    if (rough != null) mat.roughness = rough;
    return mat;
  };
  const blockMat = tiled(materials.aluminum(0x9aa1a9), 5, 1.15);
  blockMat.metalness = 0.8;
  const headMat = tiled(materials.aluminum(0xa9afb6), 5, 1.1);
  headMat.metalness = 0.8;
  const innerCast = new THREE.MeshStandardMaterial({ color: 0xb4bac1, metalness: 0.35, roughness: 0.72 });
  const cutFace = new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 0.4, roughness: 0.5 });
  const coverMat = materials.paintedMetal(0x23262b);
  coverMat.clearcoat = 0.35;
  coverMat.clearcoatRoughness = 0.35;
  coverMat.roughness = 0.6;
  const panMat = materials.paintedMetal(0x191b1f);
  panMat.clearcoat = 0.2;
  panMat.roughness = 0.6;
  const alum = tiled(materials.aluminum(0xc3c8ce), 2, 1.0);
  const darkAlum = new THREE.MeshStandardMaterial({ color: 0x6d737a, metalness: 0.7, roughness: 0.45 });
  const steel = materials.steel(0xb3bac2);
  const rubberMat = materials.rubber(0x15171a);
  const hoseMat = materials.rubber(0x1b1d21);
  hoseMat.roughness = 0.8;
  hoseMat.transparent = true;
  const tankPoly = materials.polymer(0x202327);
  tankPoly.transparent = true;
  const coilMat = materials.polymer(0x16181b);
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a050, metalness: 0.85, roughness: 0.32 });
  const copper = new THREE.MeshStandardMaterial({ color: 0xc9773f, metalness: 0.8, roughness: 0.34, side: THREE.DoubleSide });
  const springMat = new THREE.MeshStandardMaterial({ color: 0x4d535b, metalness: 0.8, roughness: 0.35 });
  const waxMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.55, emissive: 0xffa040, emissiveIntensity: 0 });
  const sealMat = materials.rubber(0x2a2c30);
  const exhaustMat = materials.heatBluedSteel('u');
  exhaustMat.roughness = 0.45;
  const plasticTank = new THREE.MeshPhysicalMaterial({
    color: 0xf3efe4,
    roughness: 0.42,
    metalness: 0,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });
  const fluidMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.18,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    roughness: 0.2,
  });
  const tankFluidMat = fluidMat.clone();
  tankFluidMat.opacity = 0.72;
  tankFluidMat.emissiveIntensity = 0.12;
  const coreMat = new THREE.MeshStandardMaterial({ map: coreTexture(19, 40), metalness: 0.5, roughness: 0.55 });
  const heaterCoreMat = new THREE.MeshStandardMaterial({ map: coreTexture(7, 15), metalness: 0.5, roughness: 0.55 });

  const labels = calloutSets(['exterior', 'jacket', 'pump', 'cold', 'thermo', 'radiator', 'cap', 'heater']);

  // groups by reveal role
  const always = new THREE.Group();
  const dress = new THREE.Group(); // sealed only
  const cutaway = new THREE.Group(); // revealed only
  rig.add(always, dress, cutaway);

  // --- plinth -------------------------------------------------------------------
  const plinth = studioPlinth({ w: 3.3, d: 2.75 });
  plinth.position.x = 0.12;
  root.add(plinth);

  // ===================================================================== ENGINE
  // oil pan on two rubber mounts
  always.add(slab(-195, 195, PAN_Y[0], PAN_Y[1], -95, 95, panMat, 10));
  for (const x of [-150, 150]) always.add(slab(x - 25, x + 25, 0, PAN_Y[0], -45, 45, rubberMat, 4));
  // crankcase (full depth)
  always.add(slab(-ENG_X, ENG_X, CASE_Y[0], CASE_Y[1], -ENG_Z, ENG_Z, blockMat, 8));
  // jacket section: back wall, two end walls, floor — the +Z wall is the dress
  always.add(slab(-ENG_X, ENG_X, JACKET_Y[0], JACKET_Y[1], -ENG_Z, -WIN_Z, blockMat, 6));
  for (const s of [-1, 1]) {
    always.add(slab(s > 0 ? ENG_X - 25 : -ENG_X, s > 0 ? ENG_X : -ENG_X + 25, JACKET_Y[0], JACKET_Y[1], -ENG_Z, ENG_Z, blockMat, 6));
  }
  // the inside of the jacket, pale cast (a dark liner reads as a black hole)
  always.add(slab(-ENG_X + 25, ENG_X - 25, JACKET_Y[0], JACKET_Y[1], -WIN_Z - 2, -WIN_Z, innerCast, 1));
  always.add(slab(-ENG_X + 25, ENG_X - 25, JACKET_Y[0] - 4, JACKET_Y[0] + 2, -WIN_Z, WIN_Z, innerCast, 1));
  // deck + gasket line
  always.add(slab(-ENG_X, ENG_X, DECK_Y[0], DECK_Y[0] + 6, -ENG_Z, ENG_Z, blockMat, 2));
  always.add(slab(-ENG_X + 2, ENG_X - 2, DECK_Y[0] + 6, DECK_Y[1], -ENG_Z + 2, ENG_Z - 2, darkAlum, 1.5));
  // head: back wall, end walls, cam deck; +Z wall is the dress
  always.add(slab(-ENG_X, ENG_X, HEAD_Y[0], HEAD_Y[1], -105, -62, headMat, 6));
  for (const s of [-1, 1]) {
    always.add(slab(s > 0 ? ENG_X - 25 : -ENG_X, s > 0 ? ENG_X : -ENG_X + 25, HEAD_Y[0], HEAD_Y[1], -105, 105, headMat, 6));
  }
  always.add(slab(-ENG_X + 25, ENG_X - 25, 498, HEAD_Y[1], -62, 62, headMat, 2));
  always.add(slab(-ENG_X + 25, ENG_X - 25, HEAD_Y[0], HEAD_Y[0] + 4, -62, 62, innerCast, 1));
  always.add(slab(-ENG_X + 25, ENG_X - 25, HEAD_Y[0], 498, -64, -62, innerCast, 1));
  // cam cover, coil packs, oil cap
  const camCover = slab(-200, 200, COVER_Y[0], COVER_Y[1], -88, 88, coverMat, 16);
  always.add(camCover);
  for (const x of BORES) {
    always.add(slab(x - 22, x + 22, COVER_Y[1] - 4, COVER_Y[1] + 30, -24, 24, coilMat, 5));
    always.add(slab(x - 8, x + 8, COVER_Y[1] + 8, COVER_Y[1] + 26, 24, 40, coilMat, 3));
  }
  always.add(yCyl(20, COVER_Y[1] - 2, COVER_Y[1] + 14, 120, -55, coilMat, 28));

  // cylinder sleeves (each its own material for the firing flashes)
  const sleeveMats = [];
  const sleeves = BORES.map((x) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x8e949b, metalness: 0.35, roughness: 0.5, emissive: 0xff4a12, emissiveIntensity: 0 });
    sleeveMats.push(m);
    const s = yCyl(SLEEVE_R, JACKET_Y[0], JACKET_Y[1], x, 0, m, 40);
    cutaway.add(s);
    return s;
  });
  // combustion-chamber roofs + spark-plug tubes in the head cavity
  const chamberMats = [];
  BORES.forEach((x) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x8e949b, metalness: 0.35, roughness: 0.55, emissive: 0xff4a12, emissiveIntensity: 0 });
    chamberMats.push(m);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(36 * MM, 28, 12, 0, TAU, 0, Math.PI / 2), m);
    dome.position.set(x * MM, FLOOR + HEAD_Y[0] * MM, 0);
    dome.scale.y = 0.9;
    cutaway.add(dome);
    cutaway.add(yCyl(11, 452, 498, x, 0, innerCast, 20));
  });

  // coolant volumes (temperature-tinted, see-through)
  const jacketFluid = slab(-ENG_X + 25, ENG_X - 25, JACKET_Y[0] + 2, JACKET_Y[1] - 2, -WIN_Z + 1, 60, fluidMat, 2);
  const headFluid = slab(-ENG_X + 25, ENG_X - 25, HEAD_Y[0] + 4, 496, -60, 56, fluidMat, 2);
  for (const f of [jacketFluid, headFluid]) {
    f.castShadow = false;
    f.receiveShadow = false;
    f.renderOrder = 2;
    f.userData.noOcclude = true;
    cutaway.add(f);
  }

  // window cut faces: thin pale strips along the cut edges of the walls that
  // stay (end walls, deck, crankcase lip) so the section reads as machined
  for (const [y0, y1] of [JACKET_Y, [HEAD_Y[0], 498]]) {
    for (const x of [-ENG_X + 25, ENG_X - 25]) {
      const s = slab(x - 1, x + 1, y0, y1, WIN_Z, ENG_Z - 1, cutFace, 0.5);
      cutaway.add(s);
    }
  }

  // DRESS — the solid +Z walls, the exhaust manifold
  dress.add(slab(-ENG_X, ENG_X, JACKET_Y[0], JACKET_Y[1], WIN_Z, ENG_Z, blockMat, 6));
  dress.add(slab(-ENG_X, ENG_X, HEAD_Y[0], HEAD_Y[1], 62, 105, headMat, 6));
  // block ribs / bolt bosses on the sealed wall
  for (const x of [-180, -90, 0, 90, 180]) dress.add(slab(x - 8, x + 8, JACKET_Y[0] + 10, JACKET_Y[1] - 6, ENG_Z - 2, ENG_Z + 7, blockMat, 3));
  dress.add(slab(-195, 195, 452, 490, 105, 113, headMat, 3));
  BORES.forEach((x) => {
    const runner = hose(
      [
        [x, 470, 108],
        [x, 468, 140],
        [x * 0.7 + 20, 420, 172],
        [x * 0.35 + 30, 330, 182],
        [40, 262, 186],
      ],
      17,
      exhaustMat,
    );
    dress.add(runner);
  });
  dress.add(hose([[40, 268, 186], [40, 200, 188], [40, 120, 190], [44, 70, 192]], 24, exhaustMat));
  dress.add(xCyl(34, 14, 66, 268 + 0, 186, exhaustMat, 32));

  // intake (back side, always): four runners into a plenum + throttle body
  const plenumMat = materials.polymer(0x2c2f35);
  always.add(slab(-185, 185, 420, 498, -262, -196, plenumMat, 18));
  BORES.forEach((x) => {
    always.add(hose([[x, 476, -104], [x, 486, -140], [x * 0.92, 474, -205]], 16, plenumMat));
  });
  always.add(xCyl(30, 185, 228, 458, -228, alum, 32));
  always.add(xCyl(33, 226, 234, 458, -228, darkAlum, 32));

  // alternator
  always.add(xCyl(50, 130, 250, ALT.y, ALT.z, alum, 36));
  for (let i = 0; i < 6; i++) always.add(xCyl(51, 140 + i * 18, 146 + i * 18, ALT.y, ALT.z, darkAlum, 36));
  always.add(slab(140, 160, ALT.y + 40, CASE_Y[1] + 120, -ENG_Z - 60, -ENG_Z, darkAlum, 3));

  // --- pulleys + belt --------------------------------------------------------------
  // cylinder along X in a LOCAL frame (centred on the parent's origin)
  const xLocal = (r, x0, x1, mat, seg = 40) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r * MM, r * MM, (x1 - x0) * MM, seg).rotateZ(-Math.PI / 2), mat);
    m.position.x = ((x0 + x1) / 2) * MM;
    m.castShadow = true;
    return m;
  };
  const pulleyGroup = (r, w, at, holes) => {
    const g = new THREE.Group();
    g.position.set(BELT_X * MM, FLOOR + at.y * MM, at.z * MM);
    g.add(xLocal(r, -w / 2, w / 2, alum, 48));
    // flange lips either side of the belt groove
    g.add(xLocal(r + 2.5, -w / 2 - 1, -w / 2 + 1.5, alum, 48));
    g.add(xLocal(r + 2.5, w / 2 - 1.5, w / 2 + 1, alum, 48));
    // face holes (what makes the spin readable)
    for (let i = 0; i < holes; i++) {
      const a = (i / holes) * TAU + 0.3;
      const h = xLocal(r * 0.16, w / 2 - 0.5, w / 2 + 1.2, rubberMat, 18);
      h.position.y = Math.cos(a) * r * 0.55 * MM;
      h.position.z = Math.sin(a) * r * 0.55 * MM;
      g.add(h);
    }
    g.add(xLocal(r * 0.24, w / 2, w / 2 + 6, steel, 6));
    return g;
  };
  const crankPulley = pulleyGroup(R_CRANK, 22, CRANK, 5);
  const pumpPulley = pulleyGroup(R_PUMP, 18, PUMP, 4);
  const altPulley = pulleyGroup(R_ALT, 18, ALT, 3);
  always.add(crankPulley, pumpPulley, altPulley);
  // crank snout
  always.add(xCyl(18, ENG_X, BELT_X - 10, CRANK.y, CRANK.z, steel, 24));

  const belt = (() => {
    const curve = beltCurve(
      [
        [CRANK.y, CRANK.z, R_CRANK],
        [PUMP.y, PUMP.z, R_PUMP],
        [ALT.y, ALT.z, R_ALT],
      ],
      3.5,
    );
    const g = new THREE.TubeGeometry(curve, 420, 3.5 * MM, 8, true);
    g.translate(-BELT_X * MM, 0, 0);
    g.scale(2.6, 1, 1);
    g.translate(BELT_X * MM, 0, 0);
    const m = new THREE.Mesh(g, rubberMat);
    m.castShadow = true;
    return m;
  })();
  always.add(belt);

  // --- water pump ----------------------------------------------------------------------
  const pumpOuter = [
    [56, ENG_X],
    [56, ENG_X + 4],
    [52, ENG_X + 5],
    [52, 248],
    [40, 253],
    [15, 255],
    [15, 259],
  ];
  const pumpInner = [
    [47, ENG_X + 1],
    [47, 245],
    [36, 249],
    [11, 251],
  ];
  const pumpBody = revolved({ outer: pumpOuter, inner: pumpInner, axis: 'x', at: [PUMP.y, PUMP.z], mat: alum, innerMat: innerCast, cutMat: cutFace });
  dress.add(pumpBody.full);
  cutaway.add(pumpBody.cut);
  // shaft
  always.add(xCyl(7, 222, BELT_X, PUMP.y, PUMP.z, steel, 16));
  // impeller: backplate + 8 backward-curved vanes, spinning on X
  const impeller = new THREE.Group();
  impeller.position.set(0, FLOOR + PUMP.y * MM, PUMP.z * MM);
  {
    const back = xCyl(44, 220, 223, 0, 0, brass, 48);
    back.position.y = 0;
    impeller.add(back);
    const vanes = [];
    for (let i = 0; i < 8; i++) {
      const pts = [];
      const N = 10;
      const side = [];
      for (let k = 0; k <= N; k++) {
        const t = k / N;
        const r = 12 + 31 * t;
        const th = (i / 8) * TAU - 0.95 * t;
        pts.push([r * Math.cos(th), r * Math.sin(th)]);
        const th2 = th + 1.6 / r;
        side.push([r * Math.cos(th2), r * Math.sin(th2)]);
      }
      const shape = [...pts, ...side.reverse()].map(([a, b]) => new THREE.Vector2(a * MM, b * MM));
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(shape), { depth: 16 * MM, bevelEnabled: false });
      // shape XY -> world YZ, extrude Z -> world +X
      g.rotateY(Math.PI / 2);
      g.translate(223 * MM, 0, 0);
      vanes.push(g);
    }
    const vm = new THREE.Mesh(mergeGeometries(vanes), brass);
    vm.castShadow = true;
    impeller.add(vm);
    const nose = xCyl(12, 223, 241, 0, 0, brass, 24);
    nose.position.y = 0;
    impeller.add(nose);
  }
  cutaway.add(impeller);
  // inlet fitting under the pump, where the three return hoses meet
  always.add(hose([[238, 288, 72], [238, 262, 100], [238, 250, 124], INLET], 15, alum));
  always.add(slab(INLET[0] - 18, INLET[0] + 18, INLET[1] - 18, INLET[1] + 18, INLET[2] - 10, INLET[2] + 18, alum, 6));

  // --- thermostat housing ----------------------------------------------------------------
  const thOuter = [
    [46, ENG_X],
    [46, ENG_X + 6],
    [40, ENG_X + 7],
    [40, 282],
    [24, 295],
    [18, 300],
    [18, 328],
    [21, 331],
    [21, 336],
    [18, 338],
  ];
  const thInner = [
    [36, ENG_X + 1],
    [36, 280],
    [20, 293],
    [15, 298],
    [15, 338],
  ];
  const thBody = revolved({ outer: thOuter, inner: thInner, axis: 'x', at: [TH.y, TH.z], mat: alum, innerMat: innerCast, cutMat: cutFace });
  dress.add(thBody.full);
  cutaway.add(thBody.cut);
  // bypass spigot under the housing
  always.add(hose([[238, TH.y - 36, TH.z + 6], [240, TH.y - 50, TH.z + 22], [244, TH.y - 60, TH.z + 34]], 10, alum));

  // the thermostat itself (always inside the housing; shows once halved)
  const thermo = new THREE.Group();
  thermo.position.set(0, FLOOR + TH.y * MM, TH.z * MM);
  cutaway.add(thermo);
  const ringGeo = new THREE.LatheGeometry(
    [
      [22, -1.6],
      [36, -1.6],
      [36, 1.6],
      [22, 1.6],
      [22, -1.6],
    ].map(([r, a]) => new THREE.Vector2(r * MM, (TH_RING_X + a) * MM)),
    48,
  ).rotateZ(-Math.PI / 2);
  const ringMesh = new THREE.Mesh(ringGeo, steel);
  thermo.add(ringMesh);
  // bridge (pin anchor) on the radiator side, yoke (spring seat) on the engine side
  const strap = (pts) => {
    const m = tubeAlong(pts.map(([x, r]) => [x * MM, r * MM, 0]), 2.4 * MM, steel, { tubularSegments: 40, radialSegments: 8 });
    thermo.add(m);
    return m;
  };
  strap([[TH_RING_X + 1, 28], [TH_RING_X + 12, 20], [TH_RING_X + 19, 4], [TH_RING_X + 19, -4], [TH_RING_X + 12, -20], [TH_RING_X + 1, -28]]);
  strap([[TH_RING_X - 1, 30], [TH_RING_X - 12, 26], [234, 15], [234, -15], [TH_RING_X - 12, -26], [TH_RING_X - 1, -30]]);
  {
    const seat = new THREE.Mesh(
      new THREE.RingGeometry(10 * MM, 16 * MM, 32).rotateY(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x9aa1a8, metalness: 0.8, roughness: 0.4, side: THREE.DoubleSide }),
    );
    seat.position.x = 235 * MM;
    thermo.add(seat);
  }
  // fixed pin from the bridge into the pellet
  const pin = xCyl(2.4, 246, TH_RING_X + 19, 0, 0, steel, 12);
  pin.position.y = 0;
  thermo.add(pin);
  // moving: valve disc + pellet (wax inside) — translate -X as it opens
  const valve = new THREE.Group();
  thermo.add(valve);
  {
    const disc = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          [0.1, TH_RING_X - 5],
          [25, TH_RING_X - 4.5],
          [25, TH_RING_X - 2],
          [23, TH_RING_X - 1.7],
          [9, TH_RING_X - 1],
          [0.1, TH_RING_X - 1],
        ].map(([r, a]) => new THREE.Vector2(r * MM, a * MM)),
        48,
      ).rotateZ(-Math.PI / 2),
      brass,
    );
    disc.castShadow = true;
    valve.add(disc);
    // pellet: half-section copper cup with the wax charge inside
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(9.5 * MM, 9.5 * MM, 24 * MM, 32, 1, false, Math.PI / 2, Math.PI).rotateZ(-Math.PI / 2),
      copper,
    );
    cup.position.x = (TH_RING_X - 5 - 12) * MM;
    valve.add(cup);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(9.5 * MM, 24, Math.PI / 2, Math.PI).rotateY(-Math.PI / 2), copper);
    cap.position.x = (TH_RING_X - 5 - 24) * MM;
    valve.add(cap);
  }
  const wax = new THREE.Mesh(
    new THREE.CylinderGeometry(7.6 * MM, 7.6 * MM, 18 * MM, 28, 1, false, Math.PI / 2, Math.PI).rotateZ(-Math.PI / 2),
    waxMat,
  );
  const waxPivot = new THREE.Group(); // scales from the pellet's closed end
  waxPivot.position.x = (TH_RING_X - 5 - 23) * MM;
  wax.position.x = 9 * MM;
  waxPivot.add(wax);
  valve.add(waxPivot);
  // wax face (the cut through the charge)
  const waxFace = new THREE.Mesh(new THREE.PlaneGeometry(18 * MM, 15.2 * MM), waxMat);
  waxFace.position.x = 9 * MM;
  waxPivot.add(waxFace);
  // open pitch + thin wire: the wax charge must read BETWEEN the coils
  const thSpring = morphSpring({ section: true, turns: 4.5, radius: 15, wire: 1.3, len0: TH_RING_X - 5 - 236, len1: TH_RING_X - 5 - TH_TRAVEL - 236 }, springMat);
  thSpring.position.set(236 * MM, 0, 0);
  thermo.add(thSpring);

  // ===================================================================== RADIATOR
  const radiator = new THREE.Group();
  always.add(radiator);
  const core = slab(RAD_X[0], RAD_X[1], RAD_Y[0], RAD_Y[1], -RAD_Z, RAD_Z, coreMat, 1);
  radiator.add(core);
  // top/bottom side rails
  for (const y of [RAD_Y[0] - 6, RAD_Y[1]]) radiator.add(slab(RAD_X[0] - 2, RAD_X[1] + 2, y, y + 6, -RAD_Z, RAD_Z, darkAlum, 1.5));
  const tankMeshes = [];
  for (const s of [-1, 1]) {
    const z0 = s > 0 ? RAD_Z : -RAD_Z - TANK_W;
    const t = slab(RAD_X[0] - 6, RAD_X[1] + 6, RAD_Y[0] - 22, RAD_Y[1] + 22, z0, z0 + TANK_W, tankPoly, 12);
    t.userData.noOcclude = false;
    radiator.add(t);
    tankMeshes.push(t);
    // crimp seam
    radiator.add(slab(RAD_X[0] - 8, RAD_X[1] + 8, RAD_Y[0] - 24, RAD_Y[1] + 24, s > 0 ? RAD_Z - 2 : -RAD_Z - 4, s > 0 ? RAD_Z + 4 : -RAD_Z + 2, darkAlum, 1.5));
    // rubber feet
    radiator.add(slab(410, 450, 0, RAD_Y[0] - 22, z0 + 5, z0 + TANK_W - 5, rubberMat, 4));
  }
  // spigots: hot in (top of -Z tank), cooled out (bottom of +Z tank)
  radiator.add(xCyl(17, 388, RAD_X[0] - 4, 448, -RAD_Z - TANK_W / 2, tankPoly, 28));
  radiator.add(xCyl(17, 388, RAD_X[0] - 4, 92, RAD_Z + TANK_W / 2, tankPoly, 28));

  // fan shroud: plate with a round hole, ring lip, motor on three struts
  {
    const sh = new THREE.Shape();
    const zA = (RAD_Z - 4) * MM;
    const y0 = (RAD_Y[0] + 4) * MM;
    const y1 = (RAD_Y[1] - 4) * MM;
    // shape x = -world z, shape y = world y (rotateY(+90°) maps x -> -z)
    sh.moveTo(-zA, y0);
    sh.lineTo(zA, y0);
    sh.lineTo(zA, y1);
    sh.lineTo(-zA, y1);
    sh.lineTo(-zA, y0);
    const hole = new THREE.Path();
    hole.absarc(0, FAN.y * MM, 168 * MM, 0, TAU, true);
    sh.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 6 * MM, bevelEnabled: false, curveSegments: 48 });
    g.rotateY(Math.PI / 2);
    const plate = new THREE.Mesh(g, materials.polymer(0x1a1c1f));
    plate.position.set(402 * MM, FLOOR, 0);
    plate.castShadow = true;
    radiator.add(plate);
    const lip = new THREE.Mesh(
      new THREE.CylinderGeometry(170 * MM, 170 * MM, 40 * MM, 64, 1, true).rotateZ(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.75, side: THREE.DoubleSide }),
    );
    lip.position.set(385 * MM, FLOOR + FAN.y * MM, FAN.z * MM);
    radiator.add(lip);
    radiator.add(xCyl(46, 330, 372, FAN.y, FAN.z, darkAlum, 36));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + Math.PI / 2;
      const st = slab(360, 368, -6, 6, 40, 172, darkAlum, 2);
      st.position.set(364 * MM, 0, 0);
      const pivot = new THREE.Group();
      pivot.position.set(0, FLOOR + FAN.y * MM, FAN.z * MM);
      pivot.rotation.x = a;
      st.position.y = 0;
      st.position.z = 106 * MM;
      pivot.add(st);
      radiator.add(pivot);
    }
  }
  const fan = new THREE.Group();
  fan.position.set(FAN.x * MM, FLOOR + FAN.y * MM, FAN.z * MM);
  {
    const ringFan = bladeRing(
      { blades: 7, hubR: 48 * MM, span: 112 * MM, chord: 82 * MM, chordTip: 96 * MM, camber: 0.12, twist: 0.75, twistTip: 0.38 },
      materials.polymer(0x2a2d32),
    );
    const spinner = new THREE.Group();
    spinner.rotation.y = Math.PI / 2; // ring axis +Z -> +X
    spinner.add(ringFan.group);
    fan.add(spinner);
    fan.userData.spinner = ringFan.group;
    const hub = xCyl(50, -14, 14, 0, 0, materials.polymer(0x232529), 36);
    hub.position.y = 0;
    fan.add(hub);
  }
  radiator.add(fan);

  // ===================================================================== HOSES
  const upperPts = [
    [338, TH.y, TH.z],
    [356, 490, 26],
    [368, 500, -80],
    [374, 492, -215],
    [380, 465, -298],
    [392, 448, -RAD_Z - TANK_W / 2],
  ];
  const lowerPts = [
    [392, 92, RAD_Z + TANK_W / 2],
    [362, 94, 316],
    [326, 112, 286],
    [292, 160, 222],
    [262, 222, 162],
    [INLET[0] + 6, INLET[1], INLET[2] + 16],
  ];
  const bypassPts = [
    [244, TH.y - 60, TH.z + 34],
    [252, 395, 104],
    [256, 320, 124],
    [246, 270, 136],
    [INLET[0] + 4, INLET[1] + 18, INLET[2] + 2],
  ];
  const heaterFeedPts = [
    [-238, 470, 90],
    [-262, 478, 128],
    [-300, 466, 186],
    [-330, 432, 210],
    [-330, 432, 192],
  ];
  const heaterRetPts = [
    [-330, 322, 192],
    [-330, 316, 214],
    [-316, 250, 218],
    [-262, 158, 190],
    [-120, 138, 152],
    [90, 138, 152],
    [186, 160, 150],
    [222, 214, 146],
    [INLET[0] - 16, INLET[1], INLET[2] + 6],
  ];
  // tank bottom -> down the far side, under the crank pulley, into the lower hose
  const expPts = [
    [EXP.x, EXP.y0 - 10, EXP.z],
    [EXP.x + 4, 330, EXP.z + 12],
    [EXP.x + 14, 160, EXP.z + 50],
    [EXP.x + 20, 86, -120],
    [EXP.x + 20, 86, 80],
    [EXP.x + 16, 122, 186],
    [EXP.x + 10, 146, 214],
  ];
  const hoseMeshes = [
    hose(upperPts, 19, hoseMat),
    hose(lowerPts, 19, hoseMat),
    hose(bypassPts, 10, hoseMat),
    hose(heaterFeedPts, 11, hoseMat),
    hose(heaterRetPts, 11, hoseMat),
    hose(expPts, 9, hoseMat),
  ];
  for (const h of hoseMeshes) always.add(h);
  // clamps
  const clamp = (p, r, axis) => {
    const g = new THREE.TorusGeometry((r + 2.5) * MM, 2.2 * MM, 8, 32);
    if (axis === 'x') g.rotateY(Math.PI / 2);
    else if (axis === 'y') g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, steel);
    m.position.set(...A(...p));
    always.add(m);
  };
  clamp([334, TH.y, TH.z], 19, 'x');
  clamp([395, 448, -RAD_Z - TANK_W / 2], 19, 'x');
  clamp([395, 92, RAD_Z + TANK_W / 2], 19, 'x');
  // heater spigot out of the back of the head
  always.add(xCyl(11, -238, -ENG_X, 470, 90, alum, 20));

  // ============================================================ EXPANSION TANK + CAP
  const expTank = new THREE.Group();
  always.add(expTank);
  const expBody = slab(EXP.x - 55, EXP.x + 55, EXP.y0, EXP.y1, EXP.z - 55, EXP.z + 55, plasticTank, 18);
  expBody.castShadow = false;
  expBody.renderOrder = 4;
  expBody.userData.noOcclude = true;
  expTank.add(expBody);
  const expFluid = new THREE.Mesh(new THREE.BoxGeometry(98 * MM, 1, 98 * MM), tankFluidMat);
  expFluid.renderOrder = 3;
  expFluid.userData.noOcclude = true;
  expTank.add(expFluid);
  // MIN / MAX ticks on the near face
  for (const y of [478, 572]) expTank.add(slab(EXP.x - 30, EXP.x + 30, y - 1.5, y + 1.5, EXP.z + 55, EXP.z + 57, coilMat, 0.5));
  // bracket over to the top of the radiator's hot-side tank
  expTank.add(slab(EXP.x + 55, 432, 548, 560, -RAD_Z - 32, -RAD_Z - 8, darkAlum, 2));
  expTank.add(slab(420, 432, RAD_Y[1] + 20, 560, -RAD_Z - 32, -RAD_Z - 8, darkAlum, 2));
  expTank.add(yCyl(14, EXP.y0 - 14, EXP.y0 + 2, EXP.x, EXP.z, plasticTank, 20));
  // neck + cap (full when sealed, halved when revealed)
  const neck = revolved({
    outer: [[22, 604], [22, 629], [25, 630], [25, 633]],
    inner: [[18, 604], [18, 633]],
    axis: 'y',
    at: [EXP.x, EXP.z],
    mat: plasticTank,
    innerMat: plasticTank,
    cutMat: new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.5 }),
  });
  dress.add(neck.full);
  cutaway.add(neck.cut);
  const capOuter = [
    [33, 632],
    [33, 660],
    [29, 665],
    [0.1, 666],
  ];
  const capInner = [
    [29, 633],
    [29, 657],
    [0.1, 660],
  ];
  const capMat = materials.polymer(0x1f62b8);
  capMat.roughness = 0.55;
  const capBody = revolved({ outer: capOuter, inner: capInner, axis: 'y', at: [EXP.x, EXP.z], mat: capMat, innerMat: materials.polymer(0x174a8c), cutMat: cutFace });
  dress.add(capBody.full);
  cutaway.add(capBody.cut);
  // grip ridges (full ring sealed, back half revealed)
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU;
    const r = slab(-2, 2, 636, 659, -1.5, 1.5, capMat, 0.8);
    r.position.set((EXP.x + Math.cos(a) * 33.5) * MM, r.position.y, (EXP.z + Math.sin(a) * 33.5) * MM);
    r.rotation.y = -a;
    (Math.sin(a) < -0.05 ? always : dress).add(r);
  }
  // valves inside the cap
  const capValves = new THREE.Group();
  capValves.position.set(EXP.x * MM, 0, EXP.z * MM); // children carry FLOOR themselves
  cutaway.add(capValves);
  const seal = new THREE.Group();
  capValves.add(seal);
  {
    const disc = yCyl(21, 633, 637, 0, 0, sealMat, 36);
    seal.add(disc);
    const plate = yCyl(18, 637, 639.5, 0, 0, steel, 36);
    seal.add(plate);
  }
  const capSpring = (() => {
    const len0 = 657 - 639.5;
    const len1 = len0 - 4;
    const build = (len) => {
      const { mesh } = coil({ turns: 4, radius: 12 * MM, length: len * MM, wireRadius: 1.3 * MM, segmentsPerTurn: 20 }, springMat);
      const g = mesh.geometry;
      g.translate(0, (-len * MM) / 2, 0); // top at 0, hangs down
      return g;
    };
    const g0 = build(len0);
    const g1 = build(len1);
    g0.morphAttributes.position = [g1.getAttribute('position')];
    g0.morphAttributes.normal = [g1.getAttribute('normal')];
    const m = new THREE.Mesh(g0, springMat);
    m.updateMorphTargets();
    m.position.y = FLOOR + 657 * MM;
    return m;
  })();
  capValves.add(capSpring);
  const vacValve = new THREE.Group();
  capValves.add(vacValve);
  vacValve.add(yCyl(6.5, 629.5, 631.5, 0, 0, brass, 24));
  vacValve.add(yCyl(1.4, 631.5, 641, 0, 0, steel, 10));
  // overflow nipple + drain tube down the tank's side
  const ventPts = [
    [EXP.x + 22, 622, EXP.z],
    [EXP.x + 44, 622, EXP.z],
    [EXP.x + 62, 610, EXP.z],
    [EXP.x + 66, 560, EXP.z],
    [EXP.x + 66, 470, EXP.z + 6],
  ];
  always.add(hose(ventPts, 4.5, hoseMat));

  // ===================================================================== HEATER
  const bladeMat = materials.polymer(0x9aa2ab); // pale, so the spinning wheel reads against the dark gap
  const heater = new THREE.Group();
  always.add(heater);
  heater.add(slab(HC.x0, HC.x1, HC.y0, HC.y1, HC.z0, HC.z1 - 25, heaterCoreMat, 1));
  heater.add(slab(HC.x0 - 4, HC.x1 + 4, HC.y0 - 8, HC.y1 + 8, HC.z1 - 25, HC.z1, materials.polymer(0x202327), 8));
  heater.add(slab(HC.x0 - 4, HC.x1 + 4, HC.y0 - 8, HC.y1 + 8, HC.z0 - 10, HC.z0, darkAlum, 3));
  heater.add(zCyl(11, HC.z1 - 5, HC.z1 + 34, -330, 432, alum, 20));
  heater.add(zCyl(11, HC.z1 - 5, HC.z1 + 34, -330, 322, alum, 20));
  for (const z of [HC.z0 + 10, HC.z1 - 15]) heater.add(yCyl(5, 0, HC.y0 - 8, -330, z, darkAlum, 12));
  // blower wheel: 28 forward-curved blades between two end rings, axis Z
  const blower = new THREE.Group();
  blower.position.set(...A(BLOWER.x, BLOWER.y, BLOWER.z));
  heater.add(blower);
  {
    const geos = [];
    const bl = new THREE.BoxGeometry(2.2 * MM, 13 * MM, 104 * MM);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      const g = bl.clone();
      g.rotateZ(0.5);
      g.translate(0, 31 * MM, 0);
      g.rotateZ(a);
      geos.push(g);
    }
    const wheel = new THREE.Mesh(mergeGeometries(geos), bladeMat);
    wheel.castShadow = true;
    blower.add(wheel);
    for (const z of [-54, 54]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(36 * MM, 3 * MM, 8, 40), bladeMat);
      ring.position.z = z * MM;
      blower.add(ring);
    }
    const hubDisc = new THREE.Mesh(new THREE.CylinderGeometry(36 * MM, 36 * MM, 3 * MM, 36).rotateX(Math.PI / 2), darkAlum);
    hubDisc.position.z = -54 * MM; // closed end on the motor side; the open end faces the camera
    blower.add(hubDisc);
  }
  heater.add(zCyl(30, BLOWER.z - 100, BLOWER.z - 58, BLOWER.x, BLOWER.y, darkAlum, 28));
  heater.add(yCyl(6, 0, BLOWER.y - 30, BLOWER.x, BLOWER.z - 80, darkAlum, 12));

  // ===================================================================== FLOW
  const streams = new THREE.Group();
  cutaway.add(streams);
  const SREF = 9.5; // world units of travel per flow cycle (sets each stream's whole-cycle multiplier)
  const golden = (i) => (i * 0.6180339887) % 1;
  function makeStream(curves, count, size, heatFn) {
    const field = flowField(count, size * MM, { opacity: 0.95 });
    field.mesh.renderOrder = 6;
    field.mesh.userData.noOcclude = true;
    streams.add(field.mesh);
    const L = curves.reduce((a, c) => a + c.getLength(), 0) / curves.length;
    const m = Math.max(1, Math.round(SREF / L));
    return { field, curves, count, heatFn, m, seeds: Array.from({ length: count }, (_, i) => golden(i)) };
  }
  // where a lane runs through a heat exchanger, as a fraction of its length
  function span(curve, test) {
    let a = 1;
    let b = 0;
    for (let i = 0; i <= 400; i++) {
      const u = i / 400;
      if (test(curve.getPointAt(u))) {
        a = Math.min(a, u);
        b = Math.max(b, u);
      }
    }
    return [a, b];
  }

  const pumpRun = [
    [INLET[0] - 2, INLET[1] + 4, INLET[2] - 4],
    [238, 262, 104],
    [236, 290, 74],
    [234, PUMP.y, PUMP.z + 4],
    [228, PUMP.y + 40, PUMP.z - 10],
    [208, 350, 62],
    [190, 318, PACK_Z],
  ];
  const engineCurves = [-50, 0, 50].map((dy, lane) => {
    const dh = [-20, 0, 20][lane];
    const pts = [...pumpRun];
    const xs = [150, 95, 45, 0, -45, -95, -150];
    xs.forEach((x, k) => pts.push([x, 318 + dy + (k % 2 ? 14 : -14), PACK_Z]));
    pts.push([-178, 372 + dy * 0.4, PACK_Z], [-180, 416, PACK_Z - 2], [-160, 462 + dh, 58]);
    pts.push([-60, 462 + dh, 58], [60, 464 + dh, 58], [160, 466 + dh, 58], [200, 478, 54], [226, TH.y, TH.z], [240, TH.y, TH.z]);
    return curveOf(pts);
  });
  const engineStream = makeStream(engineCurves, 33, 15, (u, lane, temp) => {
    const s = win(u, 0.16, 0.86);
    return (1 - temp) * (0.06 + 0.16 * s) + temp * (0.22 + 0.73 * s);
  });

  const bypassCurve = curveOf([
    [240, TH.y, TH.z],
    [238, TH.y - 26, TH.z + 4],
    ...bypassPts,
    [INLET[0], INLET[1] + 4, INLET[2] - 2],
  ]);
  const bypassStream = makeStream([bypassCurve], 9, 14, (u, lane, temp) => (1 - temp) * 0.22 + temp * 0.95);

  const LANES = 9;
  const radCurves = [];
  const radSpans = [];
  for (let k = 0; k < LANES; k++) {
    const y = 100 + (k * 320) / (LANES - 1);
    const pts = [
      [240, TH.y, TH.z],
      [252, TH.y + 27, TH.z],
      [266, TH.y + 14, TH.z],
      [290, TH.y, TH.z],
      ...upperPts.slice(0, -1),
      [400, 448, -RAD_Z - TANK_W / 2],
      [438, 446, -RAD_Z - 22],
      [452, y + 6, -RAD_Z - 14],
      [452, y, -RAD_Z + 6],
      [452, y, RAD_Z - 6],
      [452, y - 6, RAD_Z + 14],
      [438, 96, RAD_Z + 22],
      [400, 92, RAD_Z + TANK_W / 2],
      ...lowerPts.slice(1),
      [INLET[0], INLET[1] + 4, INLET[2] - 2],
    ];
    const c = curveOf(pts);
    radCurves.push(c);
    radSpans.push(span(c, (p) => p.x > 449 * MM && Math.abs(p.z) < (RAD_Z - 4) * MM));
  }
  const radStream = makeStream(radCurves, 63, 15, (u, lane) => {
    const [a, b] = radSpans[lane];
    if (u < a) return 0.95;
    if (u > b) return 0.22;
    return 0.95 - 0.73 * ((u - a) / (b - a));
  });

  const heaterCurves = [];
  const heaterSpans = [];
  for (let l = 0; l < 3; l++) {
    const yt = 438 - l * 20;
    const yb = 312 + l * 20;
    const pts = [
      [-160, 466, 58],
      [-200, 470, 76],
      [-226, 470, 90],
      ...heaterFeedPts.slice(0, -1),
      [-330, 432, 178],
      [-350, yt, 150],
      [-350, yt, -20],
      [-350, (yt + yb) / 2, -32],
      [-350, yb, -20],
      [-350, yb, 150],
      [-330, 322, 178],
      ...heaterRetPts,
      [INLET[0], INLET[1] + 4, INLET[2] - 2],
    ];
    const c = curveOf(pts);
    heaterCurves.push(c);
    heaterSpans.push(span(c, (p) => p.x < -348 * MM));
  }
  const heaterStream = makeStream(heaterCurves, 30, 14, (u, lane) => {
    const [a, b] = heaterSpans[lane];
    if (u < a) return 0.93;
    if (u > b) return 0.66;
    return 0.93 - 0.27 * ((u - a) / (b - a));
  });

  const ventCurve = curveOf([[EXP.x + 4, 634, EXP.z], ...ventPts]);
  const ventStream = makeStream([ventCurve], 6, 9, () => 0.9);

  // air: through the radiator (front -> back) and out of the heater core
  const AIR_N = 35;
  // air reads as thin cyan streaks, never as the coolant's fat triangles
  const airField = flowField(AIR_N, 20 * MM, { opacity: 0.85 });
  airField.mesh.renderOrder = 6;
  airField.mesh.geometry.dispose();
  airField.mesh.geometry = new THREE.ConeGeometry(2.2 * MM, 38 * MM, 6);
  airField.mesh.userData.noOcclude = true;
  streams.add(airField.mesh);
  const airLanes = Array.from({ length: AIR_N }, (_, i) => ({
    y: 95 + ((i * 7) % 7) * 0 + (Math.floor(i / 5) + 0.5) * (330 / 7) + 18 * Math.sin(i * 2.3),
    z: -250 + (i % 5) * 125 + 30 * Math.sin(i * 1.7),
    seed: golden(i * 3 + 1),
  }));
  const HAIR_N = 18;
  const hairField = flowField(HAIR_N, 15 * MM, { opacity: 0.85 });
  hairField.mesh.renderOrder = 6;
  hairField.mesh.userData.noOcclude = true;
  streams.add(hairField.mesh);
  const hairLanes = Array.from({ length: HAIR_N }, (_, i) => ({
    y: 318 + (Math.floor(i / 6) + 0.5) * 38 + 8 * Math.sin(i * 2.1),
    z: HC.z0 + 14 + (i % 6) * 28 + 6 * Math.sin(i * 1.3),
    seed: golden(i * 5 + 2),
  }));

  // ===================================================================== LABELS
  const anchor = (p) => {
    const o = new THREE.Object3D();
    o.position.set(...A(...p));
    rig.add(o);
    return o;
  };
  // exterior (sealed hero)
  labels.add('exterior', anchor([445, 400, 120]), 'Radiator', [0, 0, 0], 40, 46);
  labels.add('exterior', anchor([EXP.x, 600, EXP.z + 40]), 'Expansion tank', [0, 0, 0], 70, 40);
  labels.add('exterior', anchor([356, 492, 26]), 'Upper hose', [0, 0, 0], 100, 40);
  labels.add('exterior', anchor([330, 112, 288]), 'Lower hose', [0, 0, 0], -40, 44);
  labels.add('exterior', anchor([BELT_X + 6, PUMP.y, PUMP.z + 30]), 'Water pump', [0, 0, 0], -100, 52);
  // jacket
  labels.add('jacket', anchor([110, 270, 60]), 'Water jacket', [0, 0, 0], -60, 50);
  labels.add('jacket', anchor([-45, 395, 36]), 'Cylinder wall', [0, 0, 0], 80, 50);
  labels.add('jacket', anchor([20, 488, 56]), 'Passages in the head', [0, 0, 0], 60, 44);
  // pump
  labels.add('pump', anchor([238, PUMP.y + 30, PUMP.z - 8]), 'Impeller', [0, 0, 0], 70, 46);
  labels.add('pump', anchor([BELT_X, 250, 70]), 'Drive belt', [0, 0, 0], -20, 50);
  labels.add('pump', anchor([BELT_X + 12, CRANK.y - 30, 30]), 'Crankshaft pulley', [0, 0, 0], -60, 40);
  // cold start
  labels.add('cold', anchor([262, TH.y + 28, TH.z - 6]), 'Thermostat — shut', [0, 0, 0], 70, 46);
  labels.add('cold', anchor([251, 408, 101]), 'Bypass hose', [0, 0, 0], -20, 52);
  labels.add('cold', anchor([447, 430, -110]), 'Radiator: no flow', [0, 0, 0], 60, 44);
  // thermostat macro
  // thermostat callouts ride the moving valve/pellet (thermo-local mm), each
  // on a point the macro camera sees past the spring coils and the ring
  const tAnchor = (parent, x, y, z) => {
    const o = new THREE.Object3D();
    o.position.set(x * MM, y * MM, z * MM);
    parent.add(o);
    return o;
  };
  labels.add('thermo', tAnchor(valve, 244, -3, 0.6), 'Wax pellet', [0, 0, 0], -60, 84);
  labels.add('thermo', tAnchor(valve, TH_RING_X - 3.5, 9, 23), 'Valve', [0, 0, 0], 62, 84);
  labels.add('thermo', tAnchor(thermo, 240, -15, -1), 'Return spring', [0, 0, 0], -28, 70);
  // radiator
  labels.add('radiator', anchor([448, 448, -RAD_Z - 20]), 'Hot coolant in', [0, 0, 0], 100, 40);
  labels.add('radiator', anchor([447, 300, 60]), 'Flat tubes + fins', [0, 0, 0], 30, 56);
  labels.add('radiator', anchor([540, 400, 170]), 'Cooling air', [0, 0, 0], 40, 44);
  labels.add('radiator', anchor([448, 96, RAD_Z + 20]), 'Cooled coolant out', [0, 0, 0], -30, 46);
  // cap
  labels.add('cap', anchor([EXP.x + 20, 652, EXP.z - 4]), 'Pressure cap', [0, 0, 0], 60, 50);
  labels.add('cap', anchor([EXP.x + 10, 646, EXP.z - 2]), 'Spring valve', [0, 0, 0], 10, 70);
  labels.add('cap', anchor([EXP.x - 4, 630, EXP.z - 2]), 'Vacuum valve', [0, 0, 0], -30, 70);
  labels.add('cap', anchor([EXP.x + 40, 548, EXP.z + 55]), 'Coolant level', [0, 0, 0], -40, 50);
  // heater
  labels.add('heater', anchor([HC.x1 + 1, 430, 20]), 'Heater core', [0, 0, 0], 120, 46);
  labels.add('heater', anchor([BLOWER.x, BLOWER.y + 39, BLOWER.z - 10]), 'Blower', [0, 0, 0], 70, 46);
  labels.add('heater', anchor([-392, 336, 118]), 'Warm air to the cabin', [0, 0, 0], -35, 52);

  // ===================================================================== STATE
  const state = {
    reveal: 0,
    spin: 0,
    crank: 0,
    fan: 0,
    blower: 0,
    flow: 0,
    air: 0,
    airOn: 0,
    temp: 1,
    fire: 0,
    open: 0.5,
    melt: 0.7,
    run: 0,
    bypass: 0,
    rad: 0,
    heat: 0,
    heatAir: 0,
    ghostTanks: 0,
    level: 0.6,
    press: 0,
    vac: 0,
    pscale: 1,
  };

  const _c = new THREE.Color();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const AIR_DIR = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(-1, 0, 0));

  function placeStream(st, density, revealed) {
    const op = revealed ? clamp01(density) : 0;
    const on = op > 0.01;
    st.field.mesh.visible = on;
    st.field.material.opacity = 0.95 * op;
    for (let i = 0; i < st.count; i++) {
      const lane = i % st.curves.length;
      const curve = st.curves[lane];
      const u = (((state.flow * st.m + st.seeds[i]) % 1) + 1) % 1;
      curve.getPointAt(u, _p);
      curve.getTangentAt(u, _t);
      _q.setFromUnitVectors(UP, _t);
      const sc = win(u, 0, 0.025) * (1 - win(u, 0.975, 1)) * state.pscale;
      heatColor(st.heatFn(u, lane, state.temp), _c);
      st.field.set(i, _p, _q, sc, _c);
    }
    st.field.commit();
  }

  function placeAir(revealed) {
    const op = revealed ? clamp01(state.airOn) : 0;
    airField.mesh.visible = op > 0.01;
    airField.material.opacity = 0.6 * op;
    airLanes.forEach((ln, i) => {
      const u = (((state.air + ln.seed) % 1) + 1) % 1;
      const x = 560 - u * 280;
      _p.set(x * MM, FLOOR + ln.y * MM, ln.z * MM);
      const k = clamp01((RAD_X[1] - x) / (RAD_X[1] - RAD_X[0]));
      _c.copy(C_AIR_COLD).lerp(C_AIR_HOT, k);
      const sc = win(u, 0, 0.08) * (1 - win(u, 0.86, 1));
      airField.set(i, _p, AIR_DIR, sc, _c);
    });
    airField.commit();

    const oh = revealed ? clamp01(state.heatAir) : 0;
    hairField.mesh.visible = oh > 0.01;
    hairField.material.opacity = 0.8 * oh;
    hairLanes.forEach((ln, i) => {
      const u = (((state.air + ln.seed) % 1) + 1) % 1;
      const x = BLOWER.x - 10 - u * 190;
      _p.set(x * MM, FLOOR + ln.y * MM, ln.z * MM);
      const k = clamp01((HC.x1 - x) / (HC.x1 - HC.x0));
      _c.copy(C_AIR_COLD).lerp(C_AIR_HOT, k);
      const sc = win(u, 0, 0.1) * (1 - win(u, 0.84, 1));
      hairField.set(i, _p, AIR_DIR, sc, _c);
    });
    hairField.commit();
  }

  const waxCold = new THREE.Color(0xf2efe6);
  const waxHot = new THREE.Color(0xe8902c);
  const showGroup = (g, on) => {
    g.visible = on;
    g.traverse((o) => {
      if (o.isMesh) o.userData.noOcclude = !on || o.userData.keepNoOcclude || o.material?.transparent === true;
    });
  };
  // mark meshes that must never occlude labels even when visible
  for (const m of [jacketFluid, headFluid, expBody, expFluid]) m.userData.keepNoOcclude = true;

  let lastRevealed = null;
  function apply() {
    rig.rotation.y = state.spin;
    const revealed = state.reveal > 0.5;
    if (revealed !== lastRevealed) {
      showGroup(dress, !revealed);
      showGroup(cutaway, revealed);
      lastRevealed = revealed;
    }
    // hoses go see-through in the cutaway so the packets inside them read
    hoseMat.opacity = revealed ? 0.3 : 1;
    hoseMat.depthWrite = !revealed;
    for (const h of hoseMeshes) h.userData.noOcclude = revealed;
    const g = state.ghostTanks > 0.5 && revealed;
    tankPoly.opacity = g ? 0.22 : 1;
    tankPoly.depthWrite = !g;
    tankPoly.clearcoat = g ? 0 : 0.15;
    for (const t of tankMeshes) t.userData.noOcclude = g;

    // rotating parts (raw angles, never wrapped)
    crankPulley.rotation.x = -state.crank * TAU;
    pumpPulley.rotation.x = -state.crank * 1.25 * TAU;
    impeller.rotation.x = -state.crank * 1.25 * TAU;
    altPulley.rotation.x = -state.crank * 2 * TAU;
    fan.userData.spinner.rotation.z = state.fan * TAU;
    blower.rotation.z = -state.blower * TAU;

    // firing order 1-3-4-2: each cylinder flashes once per two crank turns
    const order = [0, 3, 1, 2]; // bore index (front=3) -> firing slot
    sleeveMats.forEach((m, i) => {
      const slot = order[i];
      const ph = ((((state.crank - slot * 0.5) / 2) % 1) + 1) % 1;
      const flash = Math.exp(-ph * 7) * state.fire;
      m.emissiveIntensity = 0.06 * state.temp * state.fire + 0.9 * flash;
      chamberMats[i].emissiveIntensity = 0.08 * state.temp * state.fire + 1.3 * flash;
    });

    // coolant volumes tint with temperature
    heatColor(0.08 + 0.6 * state.temp, _c);
    fluidMat.color.copy(_c);
    fluidMat.emissive.copy(_c);
    heatColor(0.12 + 0.85 * state.temp, _c);
    tankFluidMat.color.copy(_c);
    tankFluidMat.emissive.copy(_c);

    // thermostat
    const o = clamp01(state.open);
    valve.position.x = -TH_TRAVEL * o * MM;
    thSpring.morphTargetInfluences[0] = o;
    const mlt = clamp01(state.melt);
    waxMat.color.copy(waxCold).lerp(waxHot, mlt);
    waxMat.emissiveIntensity = 0.45 * mlt;
    waxPivot.scale.x = 1 + 0.09 * mlt;

    // cap + tank
    seal.position.y = 4 * clamp01(state.press) * MM;
    capSpring.morphTargetInfluences[0] = clamp01(state.press);
    vacValve.position.y = -4 * clamp01(state.vac) * MM;
    const lvl = 0.25 + 0.6 * clamp01(state.level);
    const h = lvl * (EXP.y1 - EXP.y0 - 8) * MM;
    expFluid.scale.y = h;
    expFluid.position.set(EXP.x * MM, FLOOR + (EXP.y0 + 4) * MM + h / 2, EXP.z * MM);

    // streams (positions update even while hidden — pure function of state)
    placeStream(engineStream, state.run, revealed);
    placeStream(bypassStream, state.bypass, revealed);
    placeStream(radStream, state.rad, revealed);
    placeStream(heaterStream, state.heat, revealed);
    placeStream(ventStream, win(state.press, 0.5, 0.9), revealed);
    placeAir(revealed);
  }
  apply();

  return {
    group: root,
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    setLabels: labels.setLabels,
    parts: {
      rig,
      dress,
      cutaway,
      sleeves,
      impeller,
      crankPulley,
      pumpPulley,
      altPulley,
      belt,
      fan,
      blower,
      thermostat: thermo,
      valve,
      wax,
      radiator,
      core,
      expTank,
      seal,
      vacValve,
      heater,
      streams,
    },
  };
}
