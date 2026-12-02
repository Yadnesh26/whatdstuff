import * as THREE from 'three';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, lathe, tubeAlong } from '../../framework/geometry.js';
import { clamp01, smooth, profileTable, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A teaching flow bench: a clear Venturi meter with six piezometer standpipes
// in front of a ruled board, and beside it a Reynolds column (header tank,
// bell-mouth entry, dye needle, vertical glass tube). The plinth stands in for
// the bench's sump and pump.
//
// THE PHYSICS IS COMPUTED, NOT KEYFRAMED:
//   · Bore follows a real hydraulics-bench meter: 26 mm inlet, 16 mm throat
//     → area ratio (26/16)² = 2.64. R1/R2 hold that ratio by construction.
//   · Tracers ride a VOLUME coordinate s (cumulative bore area along x), so a
//     speck moving uniformly in s automatically runs 2.64× faster through the
//     throat — continuity is the parametrisation, not a tuned speed.
//   · Column heights are Bernoulli + a small friction term, in mm of water:
//       h(x,q) = Hs(q) − v(x)²/2g − loss(x)·q²,  v_throat = 1.7 m/s at q = 1
//     giving Δh(inlet→throat) ≈ 127 mm and ≈ 17 mm never recovered at outlet.
//   · Reynolds column: 25 mm bore, ν = 1.0e-6 m²/s → Re = 2,300 at 9.2 cm/s.
//     Laminar bubble lines bend into the Hagen–Poiseuille parabola
//     u(r) = 2·ū·(1 − r²/R²): zero at the wall, twice the mean on the axis.
//
// SCALE: the Venturi is drawn at 1 u ≈ 118 mm of bore (pipe ~2× life size for
// legibility); the ruled board is its own scale, 1.40 u = 300 mm of water.
//
// Loop contract: every step drives setPhase(u), u∈[0,1). Every periodic term
// is sin/cos of an INTEGER multiple of TAU·u, and every advection runs a whole
// number of passes per lap (profileTable for the variable-flow programs), so
// u = 0 and u = 1 are the same pose.

// --- Venturi meter -------------------------------------------------------------
const PLINTH_H = 0.24;
const YA = 0.62; // pipe axis height
const ZP = 0.25; // pipe axis depth
const R1 = 0.11; // inlet bore radius (26 mm)
const R2 = (R1 * 16) / 26; // throat bore radius (16 mm)
const WALL = 0.012;
const X0 = -1.36; // inlet flange
const XA = -1.0; // converge start
const XB = -0.77; // throat start (~21° included cone)
const XC = -0.65; // throat end
const XD = -0.31; // diverge end (~14° included cone — long, for recovery)
const X1 = 0.14; // outlet flange
const TAPS = [-1.18, -0.885, -0.71, -0.52, -0.4, -0.05];
const TAP_THROAT = 2;

function rAt(x) {
  if (x <= XA) return R1;
  if (x <= XB) return R1 + (R2 - R1) * smooth((x - XA) / (XB - XA));
  if (x <= XC) return R2;
  if (x <= XD) return R2 + (R1 - R2) * ((x - XC) / (XD - XC));
  return R1;
}

// head (mm of water) at x for flow fraction q (q = 1 → 1.7 m/s in the throat)
const VT = 1.7;
const G2 = 2 * 9.81;
function headAt(x, q) {
  const v = q * VT * (R2 / rAt(x)) ** 2;
  const dyn = ((v * v) / G2) * 1000;
  const loss = q * q * (3 * ((x - X0) / (X1 - X0)) + 15 * clamp01((x - XC) / (XD - XC)));
  return 285 - 25 * q * q - dyn - loss;
}

// board: 0 mm at the pipe axis, 1.40 u per 300 mm
const KMM = 1.4 / 300;
const BOARD_BOT = YA + 0.2;
const BOARD_TOP = YA + 1.45;
const PIPE_TOP = YA + 1.52; // standpipe open tops
const BOARD_X0 = -1.45;
const BOARD_X1 = 0.21;
const BOARD_Z = 0.13;

// --- Reynolds column -------------------------------------------------------------
const XR = 1.25;
const ZR = 0.0;
const RT = 0.06; // bore (25 mm, drawn wider than the Venturi scale implies)
const Y_TUBE_BOT = 0.46;
const Y_TANK_BOT = 2.265;
const Y_TANK_TOP = 2.68;
const Y_NEEDLE = 2.3;
const Y_WIRE = 1.95;
const NU_D = 1e-6 / 0.025; // ν/D → v (m/s) = Re · NU_D

// --- small utilities -------------------------------------------------------------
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
const fract = (v) => v - Math.floor(v);

function glassMat(opacity = 0.14) {
  const m = materials.glass(0xe2f0ff, opacity);
  m.roughness = 0.05;
  return m;
}
function waterMat(color, opacity) {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: 0.15,
    transparent: true,
    opacity,
    depthWrite: false,
  });
}
function flatMat(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    color,
    toneMapped: false,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 1,
  });
}
function noShadow(o) {
  o.castShadow = false;
  o.receiveShadow = false;
  return o;
}

// arrow: tip at the group origin, pointing +y; shaft length via setLength
function makeArrow(mat, { radius = 0.0035, head = 0.022, headR = 0.011 } = {}) {
  const grp = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(headR, head, 14), mat);
  cone.position.y = -head / 2;
  const shaftGeo = new THREE.CylinderGeometry(radius, radius, 1, 8);
  shaftGeo.translate(0, -0.5, 0);
  const shaft = new THREE.Mesh(shaftGeo, mat);
  shaft.position.y = -head * 0.9;
  for (const m of [cone, shaft]) m.userData.noOcclude = true;
  grp.add(cone, shaft);
  grp.userData.setLength = (len) => {
    shaft.scale.y = Math.max(0.0001, len - head * 0.9);
  };
  return grp;
}

// lathe along +x: profile [[r, x], ...]
function latheX(profile, material, segments = 48) {
  const m = lathe(profile, material, segments);
  m.rotation.z = -Math.PI / 2;
  return m;
}

export function buildFluidRig({ scene }) {
  const group = new THREE.Group();
  scene.add(group);
  const labels = calloutSets(['exterior', 'still', 'continuity', 'bernoulli', 'wall', 'reynolds']);

  const steel = materials.brushedSteel(0xc4cad2);
  steel.roughness = 0.62;
  const darkPoly = materials.polymer(0x24272d);
  const frameAlu = materials.aluminum(0xaeb5bf);
  frameAlu.roughness = 0.75;
  const hoseRubber = materials.rubber(0x15171a);
  const redPoly = materials.polymer(0xc8392e);
  const bluePoly = materials.polymer(0x2a6fd0);
  const brass = materials.brushedSteel(0xc9a35a);
  brass.roughness = 0.45;

  const plinth = studioPlinth({ w: 3.9, d: 1.5, h: PLINTH_H });
  group.add(plinth);

  // ===========================================================================
  // VENTURI METER
  // ===========================================================================
  const venturi = new THREE.Group();
  group.add(venturi);

  const N_PROF = 120;
  const innerProf = [];
  const outerProf = [];
  for (let i = 0; i <= N_PROF; i++) {
    const x = X0 + ((X1 - X0) * i) / N_PROF;
    innerProf.push([rAt(x), x]);
    outerProf.push([rAt(x) + WALL, x]);
  }
  // closed wall profile: inner bore forward, outer skin back
  const wallProf = [...innerProf, ...outerProf.slice().reverse(), innerProf[0]];
  const pipeGlass = glassMat(0.07);
  const pipe = noShadow(latheX(wallProf, pipeGlass, 64));
  pipe.position.set(0, YA, ZP);
  pipe.renderOrder = 4;
  venturi.add(pipe);

  const pipeWaterMat = waterMat(0x3d9fe0, 0.13);
  const waterProf = [[0, X0], ...innerProf.map(([r, x]) => [r - 0.003, x]), [0, X1]];
  const pipeWater = noShadow(latheX(waterProf, pipeWaterMat, 48));
  pipeWater.position.set(0, YA, ZP);
  pipeWater.renderOrder = 1;
  venturi.add(pipeWater);

  // flanges, stubs, valves
  for (const xf of [X0, X1]) {
    const fl = latheX(
      [
        [R1 + WALL, xf - 0.025],
        [0.158, xf - 0.025],
        [0.162, xf - 0.02],
        [0.162, xf + 0.02],
        [0.158, xf + 0.025],
        [R1 + WALL, xf + 0.025],
      ],
      darkPoly,
      48,
    );
    fl.position.set(0, YA, ZP);
    venturi.add(fl);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + Math.PI / 6;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.066, 6), steel);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(xf, YA + Math.cos(a) * 0.137, ZP + Math.sin(a) * 0.137);
      venturi.add(bolt);
    }
  }
  const stubIn = new THREE.Mesh(new THREE.CylinderGeometry(R1 + WALL, R1 + WALL, 0.14, 40), steel);
  stubIn.rotation.z = Math.PI / 2;
  stubIn.position.set(X0 - 0.095, YA, ZP);
  venturi.add(stubIn);
  const stubOut = stubIn.clone();
  stubOut.position.x = X1 + 0.095;
  venturi.add(stubOut);

  // inlet ball valve (lever open, along the pipe)
  const ballBody = beveledBox(0.11, 0.17, 0.17, steel, 0.025);
  ballBody.position.set(X0 - 0.215, YA, ZP);
  venturi.add(ballBody);
  const ballStem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 12), steel);
  ballStem.position.set(X0 - 0.215, YA + 0.11, ZP);
  venturi.add(ballStem);
  const ballLever = beveledBox(0.2, 0.022, 0.04, redPoly, 0.009);
  ballLever.position.set(X0 - 0.16, YA + 0.14, ZP);
  venturi.add(ballLever);
  venturi.add(
    tubeAlong(
      [
        [X0 - 0.27, YA, ZP],
        [X0 - 0.36, YA, ZP],
        [X0 - 0.42, YA - 0.12, ZP],
        [X0 - 0.42, PLINTH_H - 0.02, ZP],
      ],
      0.055,
      hoseRubber,
      { radialSegments: 20 },
    ),
  );

  // outlet gate valve + handwheel (the flow control)
  const gateBody = beveledBox(0.12, 0.2, 0.17, steel, 0.025);
  gateBody.position.set(X1 + 0.22, YA, ZP);
  venturi.add(gateBody);
  const bonnet = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.12, 20), steel);
  bonnet.position.set(X1 + 0.22, YA + 0.16, ZP);
  venturi.add(bonnet);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.1, 10), steel);
  stem.position.set(X1 + 0.22, YA + 0.25, ZP);
  venturi.add(stem);
  const wheel = new THREE.Group();
  wheel.position.set(X1 + 0.22, YA + 0.29, ZP);
  venturi.add(wheel);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.011, 10, 40), redPoly);
  rim.rotation.x = Math.PI / 2;
  wheel.add(rim);
  for (let k = 0; k < 3; k++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.075, 8), redPoly);
    spoke.rotation.z = Math.PI / 2;
    spoke.position.x = 0.0375;
    const arm = new THREE.Group();
    arm.rotation.y = (k / 3) * TAU;
    arm.add(spoke);
    wheel.add(arm);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.024, 16), redPoly);
  wheel.add(hub);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.04, 10), darkPoly);
  knob.position.set(0.075, 0.025, 0);
  wheel.add(knob);
  venturi.add(
    tubeAlong(
      [
        [X1 + 0.28, YA, ZP],
        [X1 + 0.36, YA, ZP],
        [X1 + 0.42, YA - 0.12, ZP],
        [X1 + 0.42, PLINTH_H - 0.02, ZP],
      ],
      0.055,
      hoseRubber,
      { radialSegments: 20 },
    ),
  );

  // pedestals + clamp rings
  for (const xs of [-1.22, -0.02]) {
    const hPed = YA - R1 - WALL - PLINTH_H;
    const ped = beveledBox(0.1, hPed, 0.18, darkPoly, 0.015);
    ped.position.set(xs, PLINTH_H + hPed / 2, ZP);
    venturi.add(ped);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R1 + WALL + 0.008, 0.01, 10, 40), steel);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(xs, YA, ZP);
    venturi.add(ring);
  }

  // ruled board on two extrusion posts
  for (const xp of [BOARD_X0, BOARD_X1]) {
    const hp = BOARD_TOP + 0.04 - PLINTH_H;
    const post = beveledBox(0.05, hp, 0.05, frameAlu, 0.008);
    post.position.set(xp, PLINTH_H + hp / 2, BOARD_Z - 0.035);
    venturi.add(post);
  }
  const boardBack = beveledBox(BOARD_X1 - BOARD_X0 + 0.06, BOARD_TOP - BOARD_BOT + 0.06, 0.02, darkPoly, 0.008);
  boardBack.position.set((BOARD_X0 + BOARD_X1) / 2, (BOARD_TOP + BOARD_BOT) / 2, BOARD_Z);
  venturi.add(boardBack);
  const boardFace = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD_X1 - BOARD_X0, BOARD_TOP - BOARD_BOT),
    new THREE.MeshStandardMaterial({ map: scaleTexture(), roughness: 0.82, metalness: 0 }),
  );
  boardFace.position.set((BOARD_X0 + BOARD_X1) / 2, (BOARD_TOP + BOARD_BOT) / 2, BOARD_Z + 0.0105);
  boardFace.receiveShadow = true;
  venturi.add(boardFace);

  // standpipes + water columns
  // manometer water is dyed in real labs for exactly this reason: a clear
  // column vanishes against the board
  const colWaterMat = new THREE.MeshStandardMaterial({
    color: 0x1f7fd6,
    emissive: 0x0a3a70,
    emissiveIntensity: 0.7,
    roughness: 0.3,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const meniscusMat = new THREE.MeshStandardMaterial({ color: 0x0b3f78, roughness: 0.3 });
  const standGlass = glassMat(0.05);
  const columns = TAPS.map((x) => {
    const base = YA + rAt(x);
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.05, 20), steel);
    ferrule.position.set(x, base + WALL + 0.02, ZP);
    venturi.add(ferrule);
    const tubeH = PIPE_TOP - (base + WALL);
    const tube = noShadow(
      lathe(
        [
          [0.018, 0],
          [0.0235, 0],
          [0.0235, tubeH],
          [0.018, tubeH],
          [0.018, 0],
        ],
        standGlass,
        24,
      ),
    );
    tube.position.set(x, base + WALL, ZP);
    tube.renderOrder = 4;
    venturi.add(tube);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0035, 8, 24), steel);
    lip.rotation.x = Math.PI / 2;
    lip.position.set(x, PIPE_TOP, ZP);
    venturi.add(lip);
    const colGeo = new THREE.CylinderGeometry(0.0172, 0.0172, 1, 20);
    colGeo.translate(0, 0.5, 0);
    const col = noShadow(new THREE.Mesh(colGeo, colWaterMat));
    col.position.set(x, base, ZP);
    col.renderOrder = 2;
    col.userData.noOcclude = true; // callouts sit on the meniscus inside it
    venturi.add(col);
    const men = noShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0175, 0.0175, 0.007, 20), meniscusMat));
    men.position.set(x, base + 0.5, ZP);
    men.renderOrder = 3;
    men.userData.noOcclude = true;
    venturi.add(men);
    return { x, base, col, men };
  });

  // --- volume coordinate s(x): uniform motion in s IS continuity -------------
  const NS = 800;
  const cum = new Float64Array(NS + 1);
  for (let i = 0; i < NS; i++) {
    const xa = X0 + ((X1 - X0) * i) / NS;
    const xb = X0 + ((X1 - X0) * (i + 1)) / NS;
    cum[i + 1] = cum[i] + (rAt(xa) ** 2 + rAt(xb) ** 2) / 2;
  }
  const xOfS = (s) => {
    const target = clamp01(s) * cum[NS];
    let lo = 0;
    let hi = NS;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < target) lo = mid;
      else hi = mid;
    }
    const f = (target - cum[lo]) / Math.max(1e-12, cum[hi] - cum[lo]);
    return X0 + ((X1 - X0) * (lo + f)) / NS;
  };

  // tracer specks
  const NP = 110;
  const rnd = rng(7);
  const tracers = Array.from({ length: NP }, () => ({
    s0: rnd(),
    rho: 0.86 * Math.sqrt(rnd()),
    th: rnd() * TAU,
  }));
  const tracerMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.0075, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffc46a, emissive: 0x3a2408, roughness: 0.45 }),
    NP,
  );
  tracerMesh.frustumCulled = false;
  tracerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  venturi.add(tracerMesh);

  // dyed slug: rings at fixed volume fractions → constant volume by construction
  const SLUG_DS = 0.075;
  const SLUG_RINGS = 44;
  const SLUG_SEG = 32;
  const slugGeo = new THREE.BufferGeometry();
  const slugPos = new Float32Array(((SLUG_RINGS + 1) * (SLUG_SEG + 1) + 2) * 3);
  slugGeo.setAttribute('position', new THREE.BufferAttribute(slugPos, 3));
  {
    const idx = [];
    const row = SLUG_SEG + 1;
    for (let i = 0; i < SLUG_RINGS; i++) {
      for (let j = 0; j < SLUG_SEG; j++) {
        const a = i * row + j;
        idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
      }
    }
    const c0 = (SLUG_RINGS + 1) * row;
    const c1 = c0 + 1;
    for (let j = 0; j < SLUG_SEG; j++) {
      idx.push(c0, j + 1, j);
      idx.push(c1, SLUG_RINGS * row + j, SLUG_RINGS * row + j + 1);
    }
    slugGeo.setIndex(idx);
  }
  const slugMat = new THREE.MeshStandardMaterial({
    color: 0xe0378a,
    emissive: 0x3a0820,
    roughness: 0.5,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const slug = noShadow(new THREE.Mesh(slugGeo, slugMat));
  slug.frustumCulled = false;
  slug.renderOrder = 2;
  venturi.add(slug);
  const slugAnchor = new THREE.Object3D();
  slug.add(slugAnchor);

  function poseSlug(sS) {
    const row = SLUG_SEG + 1;
    const xc = xOfS(sS + SLUG_DS / 2);
    slug.position.set(xc, YA, ZP);
    for (let i = 0; i <= SLUG_RINGS; i++) {
      const x = xOfS(sS + (SLUG_DS * i) / SLUG_RINGS);
      const r = rAt(x) - 0.006;
      for (let j = 0; j <= SLUG_SEG; j++) {
        const a = (j / SLUG_SEG) * TAU;
        const k = (i * row + j) * 3;
        slugPos[k] = x - xc;
        slugPos[k + 1] = Math.cos(a) * r;
        slugPos[k + 2] = Math.sin(a) * r;
      }
    }
    const c0 = (SLUG_RINGS + 1) * row * 3;
    slugPos[c0] = xOfS(sS) - xc;
    slugPos[c0 + 1] = slugPos[c0 + 2] = 0;
    slugPos[c0 + 3] = xOfS(sS + SLUG_DS) - xc;
    slugPos[c0 + 4] = slugPos[c0 + 5] = 0;
    slugGeo.attributes.position.needsUpdate = true;
    slugGeo.computeVertexNormals();
    slugAnchor.position.set(0, -rAt(xc) * 0.5, rAt(xc) * 0.8); // camera-facing side
  }

  // still-water parcel with equal pressure on every face
  const parcel = new THREE.Group();
  parcel.position.set(-1.09, YA, ZP);
  venturi.add(parcel);
  const parcelMat = waterMat(0x9fdcff, 0.55);
  const cube = noShadow(beveledBox(0.07, 0.07, 0.07, parcelMat, 0.009));
  cube.renderOrder = 2;
  parcel.add(cube);
  const pArrowMat = flatMat(0x5fd8ff, 0.95); // cyan: reads against the cream tracers
  const pArrows = [];
  for (const d of [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ]) {
    const a = makeArrow(pArrowMat, { radius: 0.0065, head: 0.034, headR: 0.019 });
    const dir = new THREE.Vector3(...d);
    a.position.copy(dir).multiplyScalar(0.04);
    // arrow points +y by default → aim it INWARD (−dir)
    a.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate());
    a.userData.setLength(0.06);
    parcel.add(a);
    pArrows.push(a);
  }

  // Δh overlay: dashed reference at the inlet level + two brackets
  const dhGroup = new THREE.Group();
  venturi.add(dhGroup);
  const refMat = flatMat(0x4fc3f7);
  const refLine = new THREE.Group();
  dhGroup.add(refLine);
  for (let x = TAPS[0] - 0.02; x < TAPS[5] + 0.05; x += 0.04) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.0045, 0.002), refMat);
    dash.position.set(x, 0, 0);
    dash.userData.noOcclude = true;
    refLine.add(dash);
  }
  refLine.position.z = BOARD_Z + 0.013;
  function bracket(mat) {
    const g = new THREE.Group();
    const barGeo = new THREE.BoxGeometry(0.011, 1, 0.011);
    barGeo.translate(0, 0.5, 0);
    const bar = new THREE.Mesh(barGeo, mat);
    const t0 = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.009, 0.009), mat);
    const t1 = t0.clone();
    for (const m of [bar, t0, t1]) m.userData.noOcclude = true;
    g.add(bar, t0, t1);
    const mid = new THREE.Object3D();
    g.add(mid);
    g.userData.set = (y0, y1) => {
      g.position.y = y0;
      bar.scale.y = Math.max(0.001, y1 - y0);
      t0.position.y = 0;
      t1.position.y = y1 - y0;
      mid.position.y = (y1 - y0) / 2;
    };
    g.userData.mid = mid;
    return g;
  }
  const dhBracket = bracket(refMat);
  dhBracket.position.set(TAPS[TAP_THROAT] + 0.042, 0, ZP);
  dhGroup.add(dhBracket);
  const lossMat = flatMat(0xffb454);
  const lossBracket = bracket(lossMat);
  lossBracket.position.set(TAPS[5] + 0.042, 0, ZP);
  dhGroup.add(lossBracket);

  // ===========================================================================
  // REYNOLDS COLUMN
  // ===========================================================================
  const reynolds = new THREE.Group();
  group.add(reynolds);

  const postH = 2.98 - PLINTH_H;
  const rPost = beveledBox(0.07, postH, 0.07, frameAlu, 0.01);
  rPost.position.set(XR, PLINTH_H + postH / 2, -0.26);
  reynolds.add(rPost);
  for (const zr of [-0.17, 0.17]) {
    const rail = beveledBox(0.56, 0.03, 0.04, frameAlu, 0.008);
    rail.position.set(XR, Y_TANK_BOT - 0.016, zr);
    reynolds.add(rail);
  }
  const railTie = beveledBox(0.04, 0.03, 0.4, frameAlu, 0.008);
  railTie.position.set(XR, Y_TANK_BOT - 0.016, -0.04);
  railTie.position.x = XR - 0.25;
  reynolds.add(railTie);
  const railTie2 = railTie.clone();
  railTie2.position.x = XR + 0.25;
  reynolds.add(railTie2);
  const railBack = beveledBox(0.06, 0.03, 0.1, frameAlu, 0.008);
  railBack.position.set(XR, Y_TANK_BOT - 0.016, -0.22);
  reynolds.add(railBack);

  // header tank (open top) + its water
  const tankW = 0.5;
  const tankD = 0.42;
  const tankH = Y_TANK_TOP - Y_TANK_BOT;
  const tankGlass = glassMat(0.12);
  const tank = noShadow(new THREE.Mesh(new THREE.BoxGeometry(tankW, tankH, tankD), tankGlass));
  tank.position.set(XR, Y_TANK_BOT + tankH / 2, ZR);
  tank.renderOrder = 4;
  reynolds.add(tank);
  const tankWaterH = 2.6 - Y_TANK_BOT;
  const tankWater = noShadow(
    new THREE.Mesh(new THREE.BoxGeometry(tankW - 0.012, tankWaterH, tankD - 0.012), waterMat(0x58b2e8, 0.16)),
  );
  tankWater.position.set(XR, Y_TANK_BOT + tankWaterH / 2 + 0.003, ZR);
  tankWater.renderOrder = 1;
  reynolds.add(tankWater);
  // dark rim on the tank's top edges for definition
  for (const [w, d, x, z] of [
    [tankW + 0.02, 0.016, XR, ZR - tankD / 2],
    [tankW + 0.02, 0.016, XR, ZR + tankD / 2],
    [0.016, tankD, XR - tankW / 2, ZR],
    [0.016, tankD, XR + tankW / 2, ZR],
  ]) {
    const e = beveledBox(w, 0.016, d, darkPoly, 0.005);
    e.position.set(x, Y_TANK_TOP, z);
    reynolds.add(e);
  }

  // bell-mouth entry
  const bellProf = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    bellProf.push([RT + 0.006 + 0.09 * t * t, Y_TANK_BOT + 0.135 * Math.sin((t * Math.PI) / 2)]);
  }
  const bell = noShadow(lathe(bellProf, glassMat(0.2), 40));
  bell.position.set(XR, 0, ZR);
  bell.renderOrder = 4;
  reynolds.add(bell);

  // the glass tube and its water
  const tubeLen = Y_TANK_BOT - Y_TUBE_BOT;
  const rTube = noShadow(
    lathe(
      [
        [RT, 0],
        [RT + WALL, 0],
        [RT + WALL, tubeLen],
        [RT, tubeLen],
        [RT, 0],
      ],
      glassMat(0.14),
      48,
    ),
  );
  rTube.position.set(XR, Y_TUBE_BOT, ZR);
  rTube.renderOrder = 4;
  reynolds.add(rTube);
  const rWater = noShadow(new THREE.Mesh(new THREE.CylinderGeometry(RT - 0.003, RT - 0.003, tubeLen, 40), waterMat(0x58b2e8, 0.18)));
  rWater.position.set(XR, Y_TUBE_BOT + tubeLen / 2, ZR);
  rWater.renderOrder = 1;
  reynolds.add(rWater);
  for (const yc of [0.95, 1.75]) {
    const clampRing = new THREE.Mesh(new THREE.TorusGeometry(RT + WALL + 0.008, 0.01, 10, 36), darkPoly);
    clampRing.rotation.x = Math.PI / 2;
    clampRing.position.set(XR, yc, ZR);
    reynolds.add(clampRing);
    const arm = beveledBox(0.03, 0.03, 0.26 - RT - WALL, darkPoly, 0.006);
    arm.position.set(XR, yc, ZR - (0.26 + RT + WALL) / 2 + 0.01);
    reynolds.add(arm);
  }

  // outlet: fitting, pedestal, needle valve, return hose
  const fit = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 32), steel);
  fit.position.set(XR, Y_TUBE_BOT - 0.03, ZR);
  reynolds.add(fit);
  const ped = beveledBox(0.16, Y_TUBE_BOT - 0.07 - PLINTH_H, 0.16, darkPoly, 0.015);
  ped.position.set(XR, PLINTH_H + (Y_TUBE_BOT - 0.07 - PLINTH_H) / 2, ZR);
  reynolds.add(ped);
  const outPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 16), steel);
  outPipe.rotation.z = Math.PI / 2;
  outPipe.position.set(XR + 0.18, Y_TUBE_BOT - 0.03, ZR);
  reynolds.add(outPipe);
  const nValve = beveledBox(0.07, 0.08, 0.07, steel, 0.012);
  nValve.position.set(XR + 0.3, Y_TUBE_BOT - 0.03, ZR);
  reynolds.add(nValve);
  const nKnob = new THREE.Group();
  nKnob.position.set(XR + 0.3, Y_TUBE_BOT + 0.03, ZR);
  reynolds.add(nKnob);
  const nKnobCap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 18), bluePoly);
  nKnob.add(nKnobCap);
  const nKnobMark = beveledBox(0.03, 0.006, 0.008, materials.polymer(0xe8eaf0), 0.002);
  nKnobMark.position.set(0.015, 0.016, 0);
  nKnob.add(nKnobMark);
  reynolds.add(
    tubeAlong(
      [
        [XR + 0.33, Y_TUBE_BOT - 0.03, ZR],
        [XR + 0.42, Y_TUBE_BOT - 0.03, ZR],
        [XR + 0.46, Y_TUBE_BOT - 0.12, ZR],
        [XR + 0.46, PLINTH_H - 0.02, ZR],
      ],
      0.026,
      hoseRubber,
    ),
  );
  // supply hose up the back into the tank
  reynolds.add(
    tubeAlong(
      [
        [XR + 0.45, PLINTH_H - 0.02, -0.42],
        [XR + 0.45, 1.4, -0.42],
        [XR + 0.42, 2.5, -0.36],
        [XR + 0.3, 2.66, -0.16],
        [XR + 0.16, 2.6, -0.1],
      ],
      0.026,
      hoseRubber,
    ),
  );

  // dye bottle, arm, needle
  const armBar = beveledBox(0.04, 0.035, 0.27, frameAlu, 0.008);
  armBar.position.set(XR, 2.88, -0.13);
  reynolds.add(armBar);
  const bottleGlass = noShadow(
    lathe(
      [
        [0.0, 2.77],
        [0.055, 2.77],
        [0.06, 2.785],
        [0.06, 2.93],
        [0.03, 2.96],
        [0.022, 2.98],
      ],
      glassMat(0.18),
      32,
    ),
  );
  bottleGlass.position.set(XR, 0, ZR);
  bottleGlass.renderOrder = 4;
  reynolds.add(bottleGlass);
  const dyeColor = new THREE.Color(0xc8156c);
  const bottleDye = noShadow(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.05, 0.11, 28),
      new THREE.MeshStandardMaterial({ color: dyeColor, roughness: 0.3, transparent: true, opacity: 0.85, depthWrite: false }),
    ),
  );
  bottleDye.position.set(XR, 2.832, ZR);
  bottleDye.renderOrder = 2;
  reynolds.add(bottleDye);
  const bottleCap = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 18), darkPoly);
  bottleCap.position.set(XR, 2.99, ZR);
  reynolds.add(bottleCap);
  const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 2.77 - Y_NEEDLE, 10), steel);
  needle.position.set(XR, (2.77 + Y_NEEDLE) / 2, ZR);
  reynolds.add(needle);
  const needleKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.022, 14), brass);
  needleKnob.position.set(XR, 2.735, ZR);
  reynolds.add(needleKnob);
  const needleAnchor = new THREE.Object3D();
  needleAnchor.position.set(XR, 2.45, ZR);
  reynolds.add(needleAnchor);

  // bubble wire (hydrogen-bubble method) across the bore
  const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 2 * (RT + WALL) + 0.04, 6), steel);
  wire.rotation.z = Math.PI / 2;
  wire.position.set(XR, Y_WIRE, ZR);
  reynolds.add(wire);

  // three bubble lines, staggered a third of a lap apart
  const NBL = 3;
  const NBP = 71;
  const bubbleGeo = new THREE.SphereGeometry(0.006, 8, 6);
  const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, emissive: 0x2a3440, roughness: 0.2 });
  const bubbleLines = Array.from({ length: NBL }, () => {
    const m = new THREE.InstancedMesh(bubbleGeo, bubbleMat, NBP);
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.position.set(XR, Y_WIRE, ZR);
    reynolds.add(m);
    return m;
  });
  const LINE_RUN = 1.15; // centre-line travel over one line's life

  // dye thread (Eulerian samples down the axis) + turbulent cloud
  const NT = 300;
  const NC = 1300;
  const rnd2 = rng(23);
  const threadPts = Array.from({ length: NT }, (_, j) => ({
    y: Y_NEEDLE - (j / (NT - 1)) * (Y_NEEDLE - Y_TUBE_BOT - 0.02),
    rr: Math.sqrt(rnd2()),
    a0: rnd2() * TAU,
    k: (rnd2() < 0.5 ? -1 : 1) * (1 + Math.floor(rnd2() * 3)),
    ph: rnd2() * TAU,
  }));
  const cloudPts = Array.from({ length: NC }, () => ({
    s0: rnd2(),
    rr: Math.sqrt(rnd2()),
    a0: rnd2() * TAU,
    k: (rnd2() < 0.5 ? -1 : 1) * (1 + Math.floor(rnd2() * 3)),
    ph: rnd2() * TAU,
    sz: 0.7 + rnd2() * 1.1,
  }));
  const dyeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
  const threadMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0085, 8, 6), dyeMat, NT);
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, transparent: true, opacity: 0.42, depthWrite: false });
  const cloudMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0068, 7, 5), cloudMat, NC);
  for (const m of [threadMesh, cloudMesh]) {
    m.frustumCulled = false;
    m.renderOrder = 2;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.position.set(XR, 0, ZR);
    reynolds.add(m);
  }
  const diluted = new THREE.Color(0xe46aa4);
  const _c = new THREE.Color();
  for (let i = 0; i < NT; i++) threadMesh.setColorAt(i, dyeColor);
  for (let i = 0; i < NC; i++) cloudMesh.setColorAt(i, dyeColor);

  // a moving marker so the motion probe sees the Reynolds steps (instanced
  // meshes are invisible to its hash): the needle valve knob turns with flow
  const reAnchor = new THREE.Object3D();
  reAnchor.position.set(XR + RT + WALL, 1.45, ZR);
  reynolds.add(reAnchor);
  const wallAnchor = new THREE.Object3D();
  wallAnchor.position.set(XR + RT - 0.004, Y_WIRE - 0.03, ZR);
  reynolds.add(wallAnchor);
  const centreAnchor = new THREE.Object3D();
  centreAnchor.position.set(XR, Y_WIRE - 0.6, ZR);
  reynolds.add(centreAnchor);
  const wireAnchor = new THREE.Object3D();
  wireAnchor.position.set(XR + RT + WALL + 0.012, Y_WIRE, ZR);
  reynolds.add(wireAnchor);

  // ===========================================================================
  // CALLOUTS
  // ===========================================================================
  const throatAnchor = new THREE.Object3D();
  throatAnchor.position.set((XB + XC) / 2, YA - R2 - WALL, ZP);
  venturi.add(throatAnchor);
  const colsAnchor = new THREE.Object3D();
  colsAnchor.position.set(TAPS[4], PIPE_TOP, ZP);
  venturi.add(colsAnchor);
  const wheelAnchor = new THREE.Object3D();
  wheelAnchor.position.set(X1 + 0.22 + 0.075, YA + 0.29, ZP);
  venturi.add(wheelAnchor);
  const tubeAnchor = new THREE.Object3D();
  tubeAnchor.position.set(XR + RT + WALL, 1.25, ZR);
  reynolds.add(tubeAnchor);

  labels.add('exterior', throatAnchor, 'Venturi throat', [0, 0, 0], -60, 46);
  labels.add('exterior', colsAnchor, 'Piezometer columns', [0, 0, 0], 70, 40);
  labels.add('exterior', wheelAnchor, 'Outlet valve', [0, 0, 0], 20, 50);
  labels.add('exterior', tubeAnchor, 'Reynolds tube', [0, 0, 0], 10, 50);
  labels.add('exterior', needleAnchor, 'Dye needle', [0, 0, 0], 20, 70);

  labels.add('still', wheelAnchor, 'Outlet valve shut', [0, 0, 0], 20, 50);
  labels.add('still', columns[3].men, 'All columns level', [0.015, 0, 0], 55, 56);
  labels.add('still', parcel, 'Equal push on every side', [0, -0.03, 0], -70, 60);

  const slugLbl = labels.add('continuity', slugAnchor, 'Dyed slug of water', [0, 0, 0], -115, 64);
  labels.add('continuity', throatAnchor, 'Throat: 2.64× less area', [0, 0, 0], -25, 70);

  labels.add('bernoulli', columns[0].men, 'Inlet column', [0, 0, 0], 120, 40);
  labels.add('bernoulli', columns[TAP_THROAT].men, 'Throat column', [0, 0, 0], -120, 40);
  const dhLbl = labels.add('bernoulli', dhBracket.userData.mid, 'Pressure drop', [0, 0, 0], 15, 60);
  const lossLbl = labels.add('bernoulli', lossBracket.userData.mid, 'Lost to friction', [0, 0, 0], 20, 60);

  labels.add('wall', wireAnchor, 'Bubble wire', [0, 0, 0], 15, 56);
  labels.add('wall', wallAnchor, 'At the wall: speed 0', [0, 0, 0], -25, 70);
  labels.add('wall', centreAnchor, 'Centre: 2× average speed', [0, 0, 0], -10, 90);

  labels.add('reynolds', needleAnchor, 'Dye needle', [0, 0, 0], 20, 70);
  const reLbl = labels.add('reynolds', reAnchor, 'Reynolds number', [0, 0, 0], 0, 60);

  // ===========================================================================
  // PROGRAMS (all periodic in u)
  // ===========================================================================
  const cosRamp = (u) => 0.5 - 0.5 * Math.cos(TAU * u);
  // valve shut → still → reopen (still step)
  const qStill = (u) => {
    if (u < 0.08) return 1;
    if (u < 0.28) return 1 - smooth((u - 0.08) / 0.2);
    if (u < 0.78) return 0;
    if (u < 0.95) return smooth((u - 0.78) / 0.17);
    return 1;
  };
  const qBern = (u) => 0.35 + 0.65 * cosRamp(u);
  const PROGRAMS = {
    overview: { q: () => 1, laps: 3, re: () => 1500 },
    still: { q: qStill, laps: 2, re: () => 1500 },
    continuity: { q: () => 1, laps: 1, re: () => 1500 }, // one slow pass: slug in the throat at 30%, fat again by 60%
    bernoulli: { q: qBern, laps: 3, re: () => 1500 },
    wall: { q: () => 1, laps: 3, re: () => 800 },
    // phase-shifted so the 30% review pose sits on the laminar thread (Re ≈ 1,900)
    // and the 60% pose deep in turbulence (Re ≈ 4,000)
    reynolds: { q: () => 1, laps: 3, re: (u) => 1200 + 2900 * cosRamp(u - 0.137) },
    run: { q: (u) => 0.55 + 0.45 * cosRamp(u), laps: 3, re: (u) => 1200 + 2900 * cosRamp(u) },
  };
  for (const p of Object.values(PROGRAMS)) {
    p.adv = profileTable(p.q, p.laps); // venturi advection, whole passes per lap
    p.radv = profileTable((u) => p.re(u), 4); // reynolds cloud advection
  }

  const state = { mode: 'overview', u: 0 };
  let labelMode = false;
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();

  function apply() {
    const prog = PROGRAMS[state.mode] ?? PROGRAMS.overview;
    const u = state.u;
    const q = prog.q(u);
    const P = prog.adv.at(u) / TAU;

    // --- tracers ---
    for (let i = 0; i < NP; i++) {
      const t = tracers[i];
      const s = fract(t.s0 + P);
      const x = xOfS(s);
      const r = t.rho * (rAt(x) - 0.006);
      _p.set(x, YA + Math.cos(t.th) * r, ZP + Math.sin(t.th) * r);
      const fade = smooth(s / 0.03) * smooth((1 - s) / 0.03);
      _m.compose(_p, _q.identity(), _s.setScalar(Math.max(0.0001, fade)));
      tracerMesh.setMatrixAt(i, _m);
    }
    tracerMesh.instanceMatrix.needsUpdate = true;

    // --- slug (continuity only) ---
    const showSlug = state.mode === 'continuity';
    const sS = fract(P + 0.1);
    const slugVis = showSlug ? smooth(sS / 0.03) * smooth((0.915 - sS) / 0.03) : 0;
    poseSlug(Math.min(sS, 1 - SLUG_DS));
    slug.visible = slugVis > 0.01;
    slugMat.opacity = 0.62 * slugVis;
    if (labelMode === 'continuity') slugLbl.visible = slugVis > 0.6;

    // --- columns: Bernoulli + friction + a millimetre of real-world quiver ---
    const levels = columns.map((c, i) => {
      let h = headAt(c.x, q);
      if (state.mode === 'still' && u > 0.28) {
        // manometer ringing after the valve shuts: decays inside the hold
        const t = u - 0.28;
        h += (headAt(c.x, 1) - headAt(c.x, 0)) * 0.1 * Math.exp(-t * 16) * Math.sin(t * TAU * 7);
      }
      h += 1.2 * q * Math.sin(TAU * (7 + i) * u + i * 1.7);
      const y = YA + h * KMM;
      c.col.scale.y = Math.max(0.001, y - c.base);
      c.men.position.y = y;
      return { h, y };
    });

    // --- valve handwheel: two turns from open to shut ---
    wheel.rotation.y = -(1 - q) * TAU * 2;

    // --- still parcel ---
    const still = state.mode === 'still' ? smooth((0.25 - q) / 0.2) : 0;
    parcel.visible = still > 0.01;
    parcelMat.opacity = 0.55 * still;
    pArrowMat.opacity = 0.95 * still;
    const breathe = 0.062 * (0.94 + 0.06 * Math.sin(TAU * 4 * u));
    for (const a of pArrows) a.userData.setLength(breathe);

    // --- Δh overlay ---
    const showDh = state.mode === 'bernoulli';
    dhGroup.visible = showDh;
    const y1 = levels[0].y;
    refLine.position.y = y1;
    dhBracket.userData.set(levels[TAP_THROAT].y, y1);
    lossBracket.userData.set(levels[5].y, y1);
    if (showDh) {
      dhLbl.setText(`Pressure drop ${Math.round(levels[0].h - levels[TAP_THROAT].h)} mm`);
      lossLbl.setText(`Lost to friction ${Math.round(levels[0].h - levels[5].h)} mm`);
    }

    // --- Reynolds column ---
    const Re = prog.re(u);
    const vCm = Re * NU_D * 100;
    nKnob.rotation.y = (Re / 4100) * TAU * 0.75;
    reLbl.setText(`Re ${(Math.round(Re / 100) * 100).toLocaleString('en-US')} · ${vCm.toFixed(1)} cm/s`);

    // bubble lines (wall step)
    const showBubbles = state.mode === 'wall';
    wire.visible = showBubbles;
    for (let k = 0; k < NBL; k++) {
      const m = bubbleLines[k];
      m.visible = showBubbles;
      const ph = fract(u + k / NBL);
      const life = smooth(ph / 0.03) * smooth((0.97 - ph) / 0.1);
      const dc = ph * LINE_RUN;
      m.position.y = Y_WIRE - dc * 0.5; // hashed marker; points offset back
      for (let j = 0; j < NBP; j++) {
        const xr = ((j / (NBP - 1)) * 2 - 1) * (RT - 0.0015);
        const d = dc * (1 - (xr / RT) ** 2);
        _p.set(xr, -d + dc * 0.5, 0);
        _m.compose(_p, _q.identity(), _s.setScalar(Math.max(0.0001, life)));
        m.setMatrixAt(j, _m);
      }
      m.instanceMatrix.needsUpdate = true;
    }

    // dye thread (hidden while the bubble wire runs)
    const showDye = state.mode !== 'wall';
    threadMesh.visible = showDye;
    const span = Y_NEEDLE - Y_TUBE_BOT;
    // breakdown point climbs toward the needle as Re rises past 2,300
    const yBreak = Re < 2300 ? -10 : Y_TUBE_BOT + 0.05 + (span - 0.3) * smooth((Re - 2300) / 1700);
    const waver = smooth((Re - 1900) / 500);
    const swirl = (y, p, k) => p.a0 + TAU * p.k * u + 1.4 * Math.sin(y * 11 + TAU * k * u);
    for (let j = 0; j < NT; j++) {
      const p = threadPts[j];
      const y = p.y;
      const env = clamp01((Y_NEEDLE - y) / 1.1);
      let ox = waver * RT * 0.32 * env * Math.sin(y * 17 + TAU * 5 * u);
      let oz = waver * RT * 0.16 * env * Math.sin(y * 13 - TAU * 4 * u + 1.1);
      let oy = 0;
      let sc = 1;
      const m = y < yBreak ? smooth((yBreak - y) / 0.22) : 0;
      if (m > 0) {
        const a = swirl(y, p, 3);
        const r = m * RT * 0.85 * p.rr;
        ox = ox * (1 - m) + Math.cos(a) * r;
        oz = oz * (1 - m) + Math.sin(a) * r;
        oy = m * 0.025 * Math.sin(TAU * 6 * u + p.ph);
        sc = 1 + 0.5 * m;
      }
      _p.set(ox, y + oy, oz);
      _m.compose(_p, _q.identity(), _s.setScalar(sc));
      threadMesh.setMatrixAt(j, _m);
      threadMesh.setColorAt(j, _c.copy(dyeColor).lerp(diluted, 0.6 * m));
    }
    threadMesh.instanceMatrix.needsUpdate = true;
    threadMesh.instanceColor.needsUpdate = true;

    const showCloud = showDye && yBreak > Y_TUBE_BOT;
    cloudMesh.visible = showCloud;
    if (showCloud) {
      const R = prog.radv.at(u) / TAU;
      for (let i = 0; i < NC; i++) {
        const p = cloudPts[i];
        const y = Y_NEEDLE - fract(p.s0 + R) * (span - 0.02);
        const m = y < yBreak ? smooth((yBreak - y) / 0.3) : 0;
        const a = swirl(y, p, 2);
        // filaments, not a uniform fog: radius breathes along each eddy
        const r = RT * 0.9 * clamp01(p.rr + 0.28 * Math.sin(y * 19 + p.a0 * 3 + TAU * 2 * u));
        _p.set(Math.cos(a) * r, y, Math.sin(a) * r);
        _m.compose(_p, _q.identity(), _s.setScalar(Math.max(0.0001, m * p.sz)));
        cloudMesh.setMatrixAt(i, _m);
        cloudMesh.setColorAt(i, _c.copy(dyeColor).lerp(diluted, 0.35 + 0.4 * p.rr));
      }
      cloudMesh.instanceMatrix.needsUpdate = true;
      cloudMesh.instanceColor.needsUpdate = true;
    }
  }

  function setLabels(mode) {
    labelMode = mode;
    labels.setLabels(mode);
    apply();
  }

  apply();

  return {
    group,
    state,
    parts: { venturi, reynolds, columns: columns.map((c) => c.col), wheel, slug, parcel, tracerMesh, threadMesh, cloudMesh, bubbleLines },
    physics: { headAt, rAt, R1, R2, KMM },
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    setPhase(u) {
      state.u = u;
      apply();
    },
    setLabels,
  };
}

// cream piezometer scale: 10 mm ticks, numbered every 50 mm, 0 at the pipe axis
function scaleTexture() {
  const W = 1024;
  const H = Math.round((W * (BOARD_TOP - BOARD_BOT)) / (BOARD_X1 - BOARD_X0));
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#dcd7cb';
  g.fillRect(0, 0, W, H);
  const mmBot = (BOARD_BOT - YA) / KMM;
  const mmTop = (BOARD_TOP - YA) / KMM;
  const yOf = (mm) => H * (1 - (mm - mmBot) / (mmTop - mmBot));
  for (let mm = Math.ceil(mmBot / 10) * 10; mm <= mmTop; mm += 10) {
    const major = mm % 50 === 0;
    const y = yOf(mm);
    g.strokeStyle = major ? 'rgba(40,44,52,0.55)' : 'rgba(40,44,52,0.18)';
    g.lineWidth = major ? 2.2 : 1.2;
    g.beginPath();
    g.moveTo(major ? 0 : 18, y);
    g.lineTo(major ? W : W - 18, y);
    g.stroke();
    if (major) {
      g.fillStyle = 'rgba(30,34,40,0.8)';
      g.font = '600 22px "Segoe UI", sans-serif';
      g.textBaseline = 'bottom';
      g.textAlign = 'left';
      g.fillText(`${mm}`, 8, y - 3);
      g.textAlign = 'right';
      g.fillText(`${mm}`, W - 8, y - 3);
    }
  }
  g.fillStyle = 'rgba(30,34,40,0.55)';
  g.font = '600 18px "Segoe UI", sans-serif';
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.fillText('mm H₂O', 10, 8);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
