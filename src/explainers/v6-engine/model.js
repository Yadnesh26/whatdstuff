import * as THREE from 'three';
import { materials, rod, box, studioPlinth } from '../../framework/parts.js';
import { beveledBox, lathe, tubeAlong, boltCircle, gear } from '../../framework/geometry.js';
import { clamp01 } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A 60° V6 (proportions from the Toyota 2GR: 94 mm bore, 83 mm stroke,
// 105.5 mm bore pitch, 36.6 mm bank offset). One scale: 1 unit = 250 mm.
//
//   bore Ø 0.376 · stroke 0.332 (R 0.166) · rod 0.60 · bore pitch 0.422
//   bank offset 0.146 · deck 0.90 from the crank centre along each bank
//
// Crank axis along Z, front (timing chain, pulley) at +Z. Bank A (cylinders
// 1-3-5) leans −30° from vertical, bank B (2-4-6) leans +30°. Angles are
// measured CLOCKWISE seen from the front, the direction the crank turns.
//
// Kinematics. Cylinder n runs its own 720° four-stroke cycle offset by
// c = −30 + 120·(n−1), so the firing order is 1-2-3-4-5-6 at an even 120°.
// Its crankpin must sit at ψ = α − c in the crank's own frame (α = its bank
// angle) for its piston to reach TDC exactly when its cycle says so. That one
// line DERIVES the classic 60° V6 crank: pins at 0/−60, 120/60, 240/180 —
// three pairs 120° apart, each pair split 60° by a flying arm. Nothing about
// the crank layout is hand-placed.
//
// Loop: everything is periodic in 720° of crank (cams turn 360°, the chain
// advances a whole number of link pitches), so a 720° lap wraps invisibly.

const deg = (d) => (d * Math.PI) / 180;
const mod720 = (c) => ((c % 720) + 720) % 720;

const CRANK_Y = 0.86;
const R = 0.166;
const L = 0.6;
const PISTON_R = 0.18;
const BORE_R = 0.188;
const COMP_H = 0.12; // wrist pin → crown
const DECK = 0.9;
const PITCH = 0.422;
const OFFSET = 0.073; // half the 36.6 mm bank offset
const BANK = 30;
const BANK_LEN = 2 * PITCH + 0.46;
const CANT = deg(12); // valves lean outward → pent-roof chamber
const SEAT_Y = DECK + 0.03;
const CAM_Y = 1.2;
const CAM_DIST = (CAM_Y - SEAT_Y) / Math.cos(CANT);
const VALVE_X = 0.095;
const CAM_X = VALVE_X + CAM_DIST * Math.sin(CANT);
const CAM_BASE = 0.04;
const VALVE_LIFT = 0.04;
const CHAIN_Z = 0.8;

const INTAKE = [0, 195];
const EXHAUST = [525, 720];
const INTAKE_PEAK = (INTAKE[0] + INTAKE[1]) / 2;
const EXHAUST_PEAK = (EXHAUST[0] + EXHAUST[1]) / 2;
const POWER = [360, 540];

const CYL = [1, 2, 3, 4, 5, 6].map((n) => {
  const odd = n % 2 === 1;
  const alpha = odd ? -BANK : BANK;
  const pair = Math.floor((n - 1) / 2);
  const c = -30 + 120 * (n - 1);
  return {
    n,
    odd,
    alpha,
    pair,
    z: PITCH * (1 - pair) + (odd ? OFFSET : -OFFSET),
    c,
    psi: alpha - c,
    outSign: alpha > 0 ? 1 : -1, // bank-local +X points outboard on bank B only
  };
});

function pistonD(cycDeg) {
  const t = deg(cycDeg);
  const s = R * Math.sin(t);
  return R * Math.cos(t) + Math.sqrt(L * L - s * s);
}

function lift(cyc, [start, end]) {
  if (cyc < start || cyc > end) return 0;
  return VALVE_LIFT * Math.sin(Math.PI * ((cyc - start) / (end - start)));
}

// bank-local (x, y) → world, for a bank leaning alpha° clockwise from vertical
function bankPoint(alpha, x, y, z) {
  const a = deg(alpha);
  return new THREE.Vector3(
    x * Math.cos(a) + y * Math.sin(a),
    CRANK_Y - x * Math.sin(a) + y * Math.cos(a),
    z,
  );
}
function bankDir(alpha, x, y) {
  const a = deg(alpha);
  return new THREE.Vector3(x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a), 0);
}

// Andrew's monotone chain — the outline of a cloud of 2D points, CCW.
function hull2D(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}
function circlePts(cx, cy, r, n = 40) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}
// Extruded outline wrapping a set of circles — crank webs, cam lobes, the
// timing cover: anything whose real shape is "round ends joined by tangents".
function hullSlab(circles, depth, material, bevel = 0.008) {
  const pts = hull2D(circles.flatMap(([x, y, r]) => circlePts(x, y, r)));
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -(depth - 2 * bevel) / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  return mesh;
}
const zCyl = (r, len, material, seg = 24) => {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, material);
  m.castShadow = true;
  return m;
};

const chargeColors = {
  intake: new THREE.Color(0x5ec1ff),
  compressed: new THREE.Color(0x9fe0ff),
  burn: new THREE.Color(0xff8a3d),
  exhaust: new THREE.Color(0x8d939c),
  flash: new THREE.Color(0xffe6b0),
};
const STROKES = ['INTAKE', 'COMPRESSION', 'POWER', 'EXHAUST'];

export function buildV6({ scene }) {
  const group = new THREE.Group();
  scene.add(group);

  const shell = []; // outer castings — hidden (not faded: they're metal) on reveal
  const inner = []; // mechanism — shown on reveal
  const ghostish = (m) => {
    m.traverse((o) => {
      if (o.isMesh) o.userData.noOcclude = true;
    });
    return m;
  };

  // --- materials ------------------------------------------------------------
  const castAlum = (color, roughness = 0.8, metalness = 0.85) => {
    const m = materials.aluminum(color);
    m.roughness = roughness;
    m.metalness = metalness;
    m.envMapIntensity = 1.2;
    return m;
  };
  const glossPaint = (color) => {
    const m = materials.paintedMetal(color);
    m.clearcoat = 0.55;
    m.clearcoatRoughness = 0.24;
    return m;
  };
  const blockMat = materials.grimyAluminum(0x8d949e);
  const headMat = castAlum(0xa7aeb8, 0.72);
  const coverMat = glossPaint(0x1f2328);
  const panMat = glossPaint(0x2a2e35);
  const plenumMat = castAlum(0xb4bbc4, 0.66);
  const coilMat = materials.rubber(0x15171b);
  const boltMat = materials.steel(0xb2b8c0);
  // extruded parts (webs, lobes, gears) carry ad-hoc UVs → map-free metals
  const forged = new THREE.MeshPhysicalMaterial({ color: 0xaab2bc, metalness: 1, roughness: 0.34 });
  const journalMat = materials.chrome(0xd2d7dd);
  const camMat = new THREE.MeshPhysicalMaterial({ color: 0xb9c0c9, metalness: 1, roughness: 0.28 });
  const sprocketMat = new THREE.MeshPhysicalMaterial({ color: 0x8e959e, metalness: 1, roughness: 0.4 });
  const pistonMat = materials.brushedSteel(0xccd3dd);
  pistonMat.roughness = 0.55;
  const rodMat = materials.brushedSteel(0xb4bcc8);
  rodMat.roughness = 0.5;
  const steel = materials.steel();

  // --- plinth ---------------------------------------------------------------
  const plinth = studioPlinth({ w: 3.8, h: 0.26, d: 2.8 });
  group.add(plinth);

  // --- the two banks: rotated frames hung off the crank centre ---------------
  function makeBank(alpha) {
    const g = new THREE.Group();
    g.position.y = CRANK_Y;
    g.rotation.z = -deg(alpha);
    group.add(g);
    return g;
  }
  const bankA = makeBank(-BANK);
  const bankB = makeBank(BANK);
  const bankOf = (cyl) => (cyl.odd ? bankA : bankB);

  // ---------------------------------------------------------------------------
  // SHELL — the finished engine
  // ---------------------------------------------------------------------------
  for (const [bank, alpha] of [
    [bankA, -BANK],
    [bankB, BANK],
  ]) {
    const zMid = alpha < 0 ? OFFSET : -OFFSET;
    const out = alpha > 0 ? 1 : -1;
    const barrel = beveledBox(0.52, 0.62, BANK_LEN, blockMat, 0.03);
    barrel.position.set(0, 0.6, zMid);
    const head = beveledBox(0.72, 0.4, BANK_LEN, headMat, 0.04);
    head.position.set(0, 1.1, zMid);
    const gasket = box(0.725, 0.012, BANK_LEN + 0.004, materials.darkMetal(0x2a2d31));
    gasket.position.set(0, DECK + 0.004, zMid);
    const coverBase = beveledBox(0.66, 0.08, BANK_LEN - 0.06, coverMat, 0.03);
    coverBase.position.set(0, 1.34, zMid);
    bank.add(barrel, head, gasket, coverBase);
    shell.push(barrel, head, gasket, coverBase);
    // twin-cam humps — one over each camshaft
    for (const sx of [-1, 1]) {
      const hump = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, BANK_LEN - 0.3, 6, 24), coverMat);
      hump.rotation.x = Math.PI / 2;
      hump.position.set(sx * CAM_X, 1.37, zMid);
      hump.castShadow = true;
      bank.add(hump);
      shell.push(hump);
      // cover bolts along the outer lip
      for (let k = 0; k < 5; k++) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.022, 6), boltMat);
        b.position.set(sx * 0.3, 1.39, zMid - BANK_LEN / 2 + 0.1 + (k * (BANK_LEN - 0.2)) / 4);
        bank.add(b);
        shell.push(b);
      }
    }
    // port flanges: exhaust outboard, intake on the valley side
    for (const cyl of CYL.filter((c) => (c.alpha < 0) === (alpha < 0))) {
      for (const side of [out, -out]) {
        const fl = beveledBox(0.03, 0.15, 0.2, headMat, 0.01);
        fl.position.set(side * 0.37, 1.07, cyl.z);
        bank.add(fl);
        shell.push(fl);
      }
    }
    // head bolts along the deck, between the bores
    for (let k = 0; k < 4; k++) {
      for (const sx of [-1, 1]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6), boltMat);
        b.rotation.z = (sx * Math.PI) / 2;
        b.position.set(sx * 0.365, 1.22, zMid - 1.5 * PITCH + k * PITCH);
        bank.add(b);
        shell.push(b);
      }
    }
  }

  // coil-on-plug packs sitting in the channel between the cam humps
  const coils = [];
  for (const cyl of CYL) {
    const coilBody = beveledBox(0.085, 0.2, 0.12, coilMat, 0.02);
    coilBody.position.set(0, 1.5, cyl.z);
    const plugCap = beveledBox(0.06, 0.05, 0.07, materials.plastic(0x3a3f47), 0.012);
    plugCap.position.set(0, 1.62, cyl.z + 0.02);
    bankOf(cyl).add(coilBody, plugCap);
    shell.push(coilBody, plugCap);
    coils.push(coilBody);
  }
  for (const [bank, alpha] of [
    [bankA, -BANK],
    [bankB, BANK],
  ]) {
    const zs = CYL.filter((c) => (c.alpha < 0) === (alpha < 0)).map((c) => c.z);
    const loom = tubeAlong(
      [
        [0, 1.66, Math.max(...zs) + 0.25],
        [0, 1.66, zs[0]],
        [0, 1.66, zs[1]],
        [0, 1.66, zs[2]],
      ],
      0.016,
      materials.rubber(0x101215),
      { tubularSegments: 40 },
    );
    loom.castShadow = false;
    bank.add(loom);
    shell.push(loom);
  }

  // crankcase skirt + oil pan
  const crankcase = beveledBox(0.94, 0.5, 2 * (PITCH + OFFSET) + 0.46, blockMat, 0.04);
  crankcase.position.set(0, 0.88, 0);
  const panFlange = beveledBox(0.98, 0.035, 1.46, blockMat, 0.012);
  panFlange.position.set(0, 0.635, 0);
  const pan = beveledBox(0.9, 0.34, 1.38, panMat, 0.06);
  pan.position.set(0, 0.45, 0);
  const drain = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 6), boltMat);
  drain.rotation.x = Math.PI / 2;
  drain.position.set(0.18, 0.36, 0.695);
  group.add(crankcase, panFlange, pan, drain);
  shell.push(crankcase, panFlange, pan, drain);

  // camshaft centres (world) — the timing cover, sprockets and chain wrap them
  const camCentres = [];
  for (const alpha of [-BANK, BANK]) {
    for (const sx of [-1, 1]) {
      const p = bankPoint(alpha, sx * CAM_X, CAM_Y, 0);
      camCentres.push({ alpha, sx, x: p.x, y: p.y });
    }
  }

  // timing cover: one casting wrapping the crank and all four cam sprockets
  const timingCover = hullSlab(
    [[0, CRANK_Y, 0.2], ...camCentres.map((c) => [c.x, c.y, 0.17])],
    0.33,
    // extruded → ad-hoc UVs: the cast normal map would sample as giant blobs
    new THREE.MeshPhysicalMaterial({ color: 0x9ba2ac, metalness: 0.85, roughness: 0.48 }),
    0.03,
  );
  timingCover.position.z = 0.735;
  group.add(timingCover);
  shell.push(timingCover);
  // stiffening ribs + the crank seal boss, so the big casting isn't a slab
  const tcDetail = castAlum(0x939aa4, 0.7);
  for (const [x, y, w, a] of [[-0.42, 1.42, 0.9, 0.95], [0.42, 1.42, 0.9, -0.95], [0, 2.02, 0.7, 0]]) {
    const rib = beveledBox(w, 0.035, 0.03, tcDetail, 0.012);
    rib.rotation.z = a;
    rib.position.set(x, y, 0.915);
    group.add(rib);
    shell.push(rib);
  }
  const sealBoss = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 10, 36), tcDetail);
  sealBoss.position.set(0, CRANK_Y, 0.912);
  group.add(sealBoss);
  shell.push(sealBoss);
  const tcBolts = [];
  for (const [x, y] of [
    [-0.9, 1.78], [0.9, 1.78], [-0.55, 2.12], [0.55, 2.12], [-0.3, 1.0], [0.3, 1.0], [-0.62, 1.38], [0.62, 1.38],
  ]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 6), boltMat);
    b.rotation.x = Math.PI / 2;
    b.position.set(x * 0.98, y, 0.905);
    tcBolts.push(b);
    group.add(b);
    shell.push(b);
  }

  // intake plenum riding over the valley, a runner down to every intake port
  const plenum = beveledBox(0.6, 0.22, 1.25, plenumMat, 0.07);
  plenum.position.set(0, 2.52, 0);
  group.add(plenum);
  shell.push(plenum);
  for (const dz of [-0.36, 0, 0.36]) {
    const rib = beveledBox(0.5, 0.025, 0.03, plenumMat, 0.01);
    rib.position.set(0, 2.64, dz);
    group.add(rib);
    shell.push(rib);
  }
  const throttle = zCyl(0.11, 0.16, plenumMat, 32);
  throttle.position.set(0, 2.52, 0.7);
  const throttleBore = zCyl(0.085, 0.02, materials.darkMetal(0x16181b), 32);
  throttleBore.position.set(0, 2.52, 0.775);
  group.add(throttle, throttleBore);
  shell.push(throttle, throttleBore);
  for (const cyl of CYL) {
    const sx = cyl.outSign; // the bank's side of the engine
    const port = bankPoint(cyl.alpha, -cyl.outSign * 0.37, 1.07, cyl.z);
    const inward = bankDir(cyl.alpha, -cyl.outSign, 0);
    const approach = port.clone().addScaledVector(inward, 0.07);
    const runner = tubeAlong(
      [
        [sx * 0.12, 2.44, cyl.z],
        [sx * 0.15, 2.26, cyl.z],
        approach.toArray(),
        port.toArray(),
      ],
      0.042,
      plenumMat,
      { tubularSegments: 32 },
    );
    group.add(runner);
    shell.push(runner);
  }

  // exhaust manifolds: three short primaries per bank into one collector
  const heatBlued = materials.heatBluedSteel();
  for (const alpha of [-BANK, BANK]) {
    const sx = alpha > 0 ? 1 : -1;
    const zMid = alpha < 0 ? OFFSET : -OFFSET;
    const collectorTop = new THREE.Vector3(sx * 1.02, 1.22, zMid);
    for (const cyl of CYL.filter((c) => c.alpha === alpha)) {
      const port = bankPoint(alpha, sx * 0.38, 1.07, cyl.z);
      const n = bankDir(alpha, sx, 0);
      const p1 = port.clone().addScaledVector(n, 0.1);
      const p2 = port.clone().addScaledVector(n, 0.17);
      p2.y -= 0.2;
      p2.z += (zMid - cyl.z) * 0.35;
      const primary = tubeAlong(
        [port.toArray(), p1.toArray(), p2.toArray(), collectorTop.toArray()],
        0.045,
        heatBlued,
        { tubularSegments: 36 },
      );
      group.add(primary);
      shell.push(primary);
    }
    const collector = tubeAlong(
      [
        [sx * 1.02, 1.3, zMid],
        [sx * 1.03, 1.0, zMid - 0.08],
        [sx * 0.96, 0.66, zMid - 0.42],
        [sx * 0.92, 0.55, -1.12],
      ],
      0.068,
      heatBlued,
      { tubularSegments: 48 },
    );
    const outFlange = zCyl(0.1, 0.03, steel, 24);
    outFlange.position.set(sx * 0.92, 0.55, -1.12);
    group.add(collector, outFlange);
    shell.push(collector, outFlange);
  }

  // ---------------------------------------------------------------------------
  // CRANKSHAFT — six pins, three split pairs, counterweights, four mains
  // ---------------------------------------------------------------------------
  const crank = new THREE.Group();
  crank.position.y = CRANK_Y;
  group.add(crank);
  const pinPos = (psi) => [R * Math.sin(deg(psi)), R * Math.cos(deg(psi))];
  const pins = [];
  const counterweights = [];
  const flyingArms = [];
  for (const cyl of CYL) {
    const pin = zCyl(0.055, 0.092, journalMat, 24);
    const [px, py] = pinPos(cyl.psi);
    pin.position.set(px, py, cyl.z);
    crank.add(pin);
    inner.push(pin);
    pins.push(pin);
  }
  for (let k = 0; k < 3; k++) {
    const zc = PITCH * (1 - k);
    const odd = CYL[2 * k];
    const even = CYL[2 * k + 1];
    // outer webs: pin end + a counterweight sector opposite the pin
    for (const [cyl, dz] of [
      [odd, 0.143],
      [even, -0.143],
    ]) {
      const [px, py] = pinPos(cyl.psi);
      const cw = [];
      for (let a = -70; a <= 70; a += 10) {
        const ang = deg(cyl.psi + 180 + a);
        cw.push([Math.sin(ang) * 0.205, Math.cos(ang) * 0.205, 0.045]);
      }
      const web = hullSlab([[px, py, 0.085], [0, 0, 0.11], ...cw], 0.05, forged);
      web.position.z = zc + dz;
      crank.add(web);
      inner.push(web);
      counterweights.push(web);
    }
    // the flying arm: a thin web joining the two pins of the pair, 60° apart
    const [ax, ay] = pinPos(odd.psi);
    const [bx, by] = pinPos(even.psi);
    const arm = hullSlab([[ax, ay, 0.075], [bx, by, 0.075]], 0.056, forged);
    arm.position.z = zc;
    crank.add(arm);
    inner.push(arm);
    flyingArms.push(arm);
  }
  const mains = [];
  for (const [zc, len] of [
    [0.625, 0.07],
    [0.211, 0.086],
    [-0.211, 0.086],
    [-0.625, 0.07],
  ]) {
    const j = zCyl(0.075, len, journalMat, 28);
    j.position.z = zc;
    crank.add(j);
    inner.push(j);
    mains.push(j);
  }
  // the shaft's own spinning webs would grey its callouts half of every turn
  for (const o of crank.children) o.userData.noOcclude = true;
  const crankSprocket = gear({ teeth: 18, radius: 0.068, thickness: 0.026 }, sprocketMat);
  crankSprocket.position.z = CHAIN_Z;
  crank.add(crankSprocket);
  inner.push(crankSprocket);
  // snout + rear flange are always visible: they carry the pulley/flywheel
  const snout = zCyl(0.05, 0.42, journalMat, 20);
  snout.position.z = 0.86;
  const rearFlange = zCyl(0.1, 0.1, forged, 28);
  rearFlange.position.z = -0.71;
  crank.add(snout, rearFlange);

  // crank pulley — serpentine-belt grooves + a white timing mark so its
  // rotation reads even with the castings closed
  const groove = [];
  groove.push([0.05, -0.065], [0.165, -0.065]);
  for (let i = 0; i < 5; i++) {
    const y = -0.05 + i * 0.018;
    groove.push([0.172, y], [0.158, y + 0.009]);
  }
  groove.push([0.172, 0.04], [0.172, 0.05], [0.11, 0.065], [0.05, 0.065]);
  const pulley = lathe(groove, castAlum(0x6f767f, 0.7), 56);
  pulley.rotation.x = Math.PI / 2;
  pulley.position.z = 1.0;
  const pulleyBolt = zCyl(0.035, 0.04, boltMat, 6);
  pulleyBolt.position.z = 1.075;
  const mark = box(0.012, 0.05, 0.012, materials.plastic(0xf2f2ee));
  mark.position.set(0, 0.145, 1.068);
  crank.add(pulley, pulleyBolt, mark);
  const pulleyBolts = boltCircle(3, 0.08, 0.016, boltMat, 0.02);
  pulleyBolts.rotation.x = Math.PI / 2;
  pulleyBolts.position.z = 1.068;
  crank.add(pulleyBolts);

  // flywheel with starter ring gear at the back
  const flywheel = gear({ teeth: 96, radius: 0.46, thickness: 0.045, cutouts: 6, holeR: 0.06 }, sprocketMat);
  flywheel.position.z = -0.8;
  const flyBolts = boltCircle(6, 0.1, 0.018, boltMat, 0.02);
  flyBolts.rotation.x = Math.PI / 2;
  flyBolts.position.z = -0.77;
  crank.add(flywheel, flyBolts);

  // ---------------------------------------------------------------------------
  // CYLINDERS — piston, rod, valves, cams, plug, charge, ghost bore
  // ---------------------------------------------------------------------------
  const linerMat = new THREE.MeshStandardMaterial({
    color: 0xa9bed6,
    transparent: true,
    opacity: 0.13,
    roughness: 0.4,
    metalness: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const rimMat = materials.steel(0x8c939c);
  const intakeFace = materials.steel(0x7fc4ff);
  const exhaustFace = materials.steel(0xffab7a);
  const STEM_TOP = CAM_DIST - CAM_BASE;

  function makeValve(bank, x, z, sx, faceR, faceMat) {
    const v = new THREE.Group();
    const face = new THREE.Mesh(new THREE.CylinderGeometry(faceR, faceR, 0.01, 24), faceMat);
    const tulip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, faceR * 0.92, 0.035, 20), steel);
    tulip.position.y = 0.022;
    const stem = rod(0.011, STEM_TOP - 0.03, steel, 10);
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 18), camMat);
    bucket.position.y = STEM_TOP - 0.015;
    v.add(face, tulip, stem, bucket);
    v.rotation.z = -sx * CANT;
    const dir = new THREE.Vector3(sx * Math.sin(CANT), Math.cos(CANT), 0);
    const seat = new THREE.Vector3(x, SEAT_Y, z);
    bank.add(v);
    inner.push(v);
    return {
      group: v,
      setLift(l) {
        v.position.copy(seat).addScaledVector(dir, -l);
      },
    };
  }

  const lobeGeoMesh = hullSlab([[0, 0, CAM_BASE], [0, -(CAM_BASE + VALVE_LIFT - 0.02), 0.02]], 0.04, camMat, 0.004);
  function makeLobe(bank, sx, z) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * CAM_X, CAM_Y, z);
    const lobe = new THREE.Mesh(lobeGeoMesh.geometry, camMat);
    lobe.castShadow = true;
    pivot.add(lobe);
    bank.add(pivot);
    inner.push(pivot);
    const base = -sx * CANT;
    return { pivot, setSpin: (a) => (pivot.rotation.z = base + a) };
  }

  const cyls = CYL.map((cyl) => {
    const bank = bankOf(cyl);
    const z = cyl.z;

    const liner = new THREE.Mesh(
      new THREE.CylinderGeometry(BORE_R + 0.004, BORE_R + 0.004, 0.62, 40, 1, true),
      linerMat,
    );
    liner.position.set(0, 0.6, z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(BORE_R + 0.006, 0.007, 8, 48), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, DECK, z);
    bank.add(ghostish(liner), rim);
    inner.push(liner, rim);

    // piston: crown, ring lands, skirt, wrist pin along the crank axis
    const piston = new THREE.Group();
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(PISTON_R, PISTON_R, 0.12, 36), pistonMat);
    crown.position.y = COMP_H - 0.06;
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(PISTON_R - 0.004, PISTON_R - 0.01, 0.1, 36, 1, true),
      pistonMat,
    );
    skirt.material = pistonMat;
    skirt.position.y = -0.05;
    piston.add(crown, skirt);
    for (const ry of [0.1, 0.08, 0.06]) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(PISTON_R + 0.002, 0.005, 6, 40),
        materials.darkMetal(0x22262c),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ry;
      piston.add(ring);
    }
    piston.add(zCyl(0.032, 0.3, steel, 14));
    piston.traverse((o) => (o.castShadow = true));
    bank.add(piston);
    inner.push(piston);

    // connecting rod: I-beam shank, big end round the pin, small-end eye
    const conRod = new THREE.Group();
    const shank = box(0.045, L - 0.16, 0.022, rodMat);
    shank.position.y = L / 2;
    conRod.add(shank);
    for (const fz of [0.022, -0.022]) {
      const flange = box(0.06, L - 0.16, 0.012, rodMat);
      flange.position.set(0, L / 2, fz);
      conRod.add(flange);
    }
    conRod.add(zCyl(0.078, 0.07, rodMat, 24));
    for (const bx of [-0.06, 0.06]) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.07, 6), steel);
      bolt.position.set(bx, -0.03, 0);
      conRod.add(bolt);
    }
    const smallEnd = zCyl(0.045, 0.06, rodMat, 20);
    smallEnd.position.y = L;
    conRod.add(smallEnd);
    conRod.traverse((o) => (o.castShadow = true));
    conRod.position.z = z;
    bank.add(conRod);
    inner.push(conRod);

    // DOHC, four valves: intake pair on the valley side, exhaust outboard
    const inSx = -cyl.outSign;
    const exSx = cyl.outSign;
    const intakeValves = [-0.075, 0.075].map((dz) => makeValve(bank, inSx * VALVE_X, z + dz, inSx, 0.058, intakeFace));
    const exhaustValves = [-0.075, 0.075].map((dz) => makeValve(bank, exSx * VALVE_X, z + dz, exSx, 0.05, exhaustFace));
    const intakeLobes = [-0.075, 0.075].map((dz) => makeLobe(bank, inSx, z + dz));
    const exhaustLobes = [-0.075, 0.075].map((dz) => makeLobe(bank, exSx, z + dz));

    // spark plug down the middle, its tip flashes in the chamber
    const plug = rod(0.018, 0.4, materials.steel(0xe8e2d2), 12);
    plug.position.set(0, DECK + 0.02, z);
    const plugTip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 12), materials.glow(0xffc266, 0));
    plugTip.material.transparent = true;
    plugTip.material.opacity = 0;
    plugTip.material.depthWrite = false;
    plugTip.position.set(0, DECK + 0.012, z);
    bank.add(plug, ghostish(plugTip));
    inner.push(plug, plugTip);

    // the charge between crown and head
    const chargeGeo = new THREE.CylinderGeometry(PISTON_R * 0.94, PISTON_R * 0.94, 1, 32);
    chargeGeo.translate(0, 0.5, 0);
    const charge = new THREE.Mesh(
      chargeGeo,
      new THREE.MeshBasicMaterial({ color: 0x5ec1ff, transparent: true, opacity: 0, depthWrite: false }),
    );
    charge.position.z = z;
    bank.add(ghostish(charge));
    inner.push(charge);

    return {
      ...cyl,
      bank,
      piston,
      conRod,
      intakeValves,
      exhaustValves,
      intakeLobes,
      exhaustLobes,
      plugTip,
      charge,
    };
  });

  // camshafts: four of them, two per bank, sprockets at the front
  const camSprockets = [];
  for (const cc of camCentres) {
    const bank = cc.alpha < 0 ? bankA : bankB;
    const zMid = cc.alpha < 0 ? OFFSET : -OFFSET;
    const zBack = zMid - BANK_LEN / 2 + 0.06;
    const shaft = zCyl(0.026, CHAIN_Z - zBack, camMat, 16);
    shaft.position.set(cc.sx * CAM_X, CAM_Y, (CHAIN_Z + zBack) / 2);
    bank.add(shaft);
    inner.push(shaft);
    const spr = gear({ teeth: 36, radius: 0.13, thickness: 0.026, cutouts: 4, holeR: 0.03 }, sprocketMat);
    spr.position.set(cc.x, cc.y, CHAIN_Z);
    group.add(spr);
    inner.push(spr);
    camSprockets.push(spr);
  }

  // timing chain: one loop round the crank sprocket and all four cam
  // sprockets, links riding the outline at the crank sprocket's pitch speed
  const chainOutline = hull2D(
    [[0, CRANK_Y, 0.066], ...camCentres.map((c) => [c.x, c.y, 0.128])].flatMap(([x, y, r]) =>
      circlePts(x, y, r, 72),
    ),
  );
  const segLen = [];
  let chainLen = 0;
  for (let i = 0; i < chainOutline.length; i++) {
    const a = chainOutline[i];
    const b = chainOutline[(i + 1) % chainOutline.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segLen.push(l);
    chainLen += l;
  }
  const LINKS = Math.round(chainLen / 0.034);
  // per 720° lap the crank sprocket (pitch r ≈ 0.062) pulls 4π·r of chain;
  // round to whole link pitches so the lap wraps on an identical pose
  const LINKS_PER_LAP = Math.max(1, Math.round(((4 * Math.PI * 0.062) / chainLen) * LINKS));
  const linkMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.03, 0.012, 0.03),
    new THREE.MeshPhysicalMaterial({ color: 0x5d636b, metalness: 1, roughness: 0.45 }),
    LINKS,
  );
  linkMesh.castShadow = true;
  group.add(linkMesh);
  inner.push(linkMesh);
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);
  const _zAxis = new THREE.Vector3(0, 0, 1);
  function chainAt(s) {
    let d = (((s % 1) + 1) % 1) * chainLen;
    let i = 0;
    while (d > segLen[i] && i < segLen.length - 1) {
      d -= segLen[i];
      i++;
    }
    const a = chainOutline[i];
    const b = chainOutline[(i + 1) % chainOutline.length];
    const t = d / segLen[i];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[1] - a[1], b[0] - a[0])];
  }
  function poseChain(cycleDeg) {
    // hull is CCW; a clockwise crank drags the chain the other way
    const shift = -(cycleDeg / 720) * (LINKS_PER_LAP / LINKS);
    for (let i = 0; i < LINKS; i++) {
      const [x, y, ang] = chainAt(i / LINKS + shift);
      _p.set(x, y, CHAIN_Z);
      _q.setFromAxisAngle(_zAxis, ang);
      _m.compose(_p, _q, _s);
      linkMesh.setMatrixAt(i, _m);
    }
    linkMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------------------
  // GHOST INLINE-SIX — same bores, same spacing, laid in a row (compact step)
  // ---------------------------------------------------------------------------
  const ghostI6 = new THREE.Group();
  const I6_X = 1.5;
  const ghostMat = new THREE.MeshStandardMaterial({
    color: 0xffb08a,
    transparent: true,
    opacity: 0.2,
    roughness: 0.6,
    metalness: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ghostRimMat = new THREE.MeshBasicMaterial({ color: 0xffb08a, transparent: true, opacity: 0.6, depthWrite: false });
  for (let k = 0; k < 6; k++) {
    const zk = (2.5 - k) * PITCH;
    const bore = new THREE.Mesh(new THREE.CylinderGeometry(BORE_R, BORE_R, 0.62, 36, 1, true), ghostMat);
    bore.position.set(I6_X, 0.62, zk);
    ghostI6.add(bore);
    for (const y of [0.31, 0.93]) {
      const rimG = new THREE.Mesh(new THREE.TorusGeometry(BORE_R, 0.005, 6, 48), ghostRimMat);
      rimG.rotation.x = Math.PI / 2;
      rimG.position.set(I6_X, y, zk);
      ghostI6.add(rimG);
    }
  }
  const barMat = new THREE.MeshBasicMaterial({ color: 0xff6a3d });
  function dimBar(x, y, z0, z1) {
    const g = new THREE.Group();
    const bar = box(0.012, 0.012, z1 - z0, barMat);
    bar.position.set(x, y, (z0 + z1) / 2);
    g.add(bar);
    for (const zz of [z0, z1]) {
      const tick = box(0.012, 0.09, 0.012, barMat);
      tick.position.set(x, y, zz);
      g.add(tick);
    }
    g.traverse((o) => (o.castShadow = false));
    return g;
  }
  const I6_HALF = 2.5 * PITCH + BORE_R;
  const V6_HALF = PITCH + OFFSET + BORE_R;
  const i6Bar = dimBar(I6_X, 1.06, -I6_HALF, I6_HALF);
  const v6Bar = dimBar(0, 2.76, -V6_HALF, V6_HALF);
  ghostI6.add(i6Bar, v6Bar);
  ghostish(ghostI6);
  ghostI6.visible = false;
  group.add(ghostI6);

  // ---------------------------------------------------------------------------
  // CALLOUTS
  // ---------------------------------------------------------------------------
  const labels = calloutSets(['exterior', 'internal', 'cylinder', 'crank', 'firing', 'overlap', 'compact']);
  const c1 = cyls[0];
  const c4 = cyls[3];
  const bankBzMid = -OFFSET;

  labels.add('exterior', plenum, 'Intake plenum', [0.1, 0.11, -0.3], 70, 54);
  labels.add('exterior', coils[3], 'Ignition coils', [0, 0.1, 0], 40, 60);
  labels.add('exterior', bankB, 'Cam cover', [CAM_X + 0.08, 1.44, bankBzMid - 0.45], 20, 60);
  labels.add('exterior', group, 'Exhaust manifold', [1.03, 1.0, -0.15], -15, 58);
  labels.add('exterior', timingCover, 'Timing cover', [0.55, 1.55, 0.17], 30, 56);
  labels.add('exterior', pan, 'Oil pan', [0.3, -0.05, 0.69], -30, 54);
  labels.add('exterior', pulley, 'Crank pulley', [0.12, 0, 0.12], -60, 50);

  labels.add('internal', bankA, 'Bank A · 1-3-5', [-0.1, 1.45, CYL[2].z], 115, 50);
  labels.add('internal', bankB, 'Bank B · 2-4-6', [0.22, 1.3, -OFFSET], 50, 56);
  labels.add('internal', c4.piston, 'Piston', [PISTON_R, 0.04, 0], 0, 56);
  labels.add('internal', cyls[1].conRod, 'Connecting rod', [0.03, L * 0.45, 0], 15, 62);
  labels.add('internal', counterweights[2], 'Crankshaft', [0, -0.18, 0.03], -30, 60);
  labels.add('internal', camSprockets[3], 'Camshafts', [0.1, 0.05, 0], 30, 52);
  labels.add('internal', group, 'Timing chain', [0.5, 1.38, CHAIN_Z], -10, 52);

  const cylReadout = labels.add('cylinder', c1.bank, 'Cylinder 1', [-0.28, DECK + 0.02, c1.z], -35, 64);
  labels.add('cylinder', c1.intakeValves[1].group, 'Intake valves', [0, 0.12, 0], 55, 86);
  labels.add('cylinder', c1.exhaustValves[1].group, 'Exhaust valves', [0, 0.14, 0], -10, 96);
  labels.add('cylinder', c1.exhaustLobes[1].pivot, 'Cam lobe', [0, 0.03, 0.02], 15, 70);
  labels.add('cylinder', c1.bank, 'Spark plug', [0, DECK + 0.25, c1.z + 0.02], 95, 74);

  labels.add('crank', flyingArms[0], 'Split pins · 60° apart', [0, 0.1, 0.03], 75, 78);
  labels.add('crank', counterweights[3], 'Counterweight', [0, -0.15, 0.03], -30, 70);
  labels.add('crank', mains[1], 'Main journal', [0, -0.075, 0], -80, 66);
  labels.add('crank', flyingArms[1], 'Flying arm', [0, 0.05, 0.03], 100, 70);

  for (const set of ['firing', 'overlap']) {
    for (const c of cyls) {
      labels.add(set, c.bank, String(c.n), [c.outSign * 0.3, DECK + 0.48, c.z], c.odd ? 150 : 30, 30);
    }
  }
  const fireReadout = labels.add('firing', group, 'Spark', [0, 2.7, 0.55], 60, 56);
  const pushReadout = labels.add('overlap', group, 'Pushing now', [0, 2.7, 0.55], 60, 56);

  labels.add('compact', v6Bar.children[0], 'V6 · 34 cm of cylinders', [0, 0.01, 0.15], 75, 46);
  labels.add('compact', i6Bar.children[0], 'In a row · 62 cm', [0, 0.01, 0.6], -25, 60);

  // ---------------------------------------------------------------------------
  // STATE
  // ---------------------------------------------------------------------------
  let revealed = false;
  let emphasis = null;

  function setVisibleDeep(objs, v) {
    for (const o of objs) {
      o.visible = v;
      // per-mesh too: the label occluder ignores ancestor visibility
      o.traverse((m) => {
        if (m.isMesh) m.visible = v;
      });
    }
  }

  // 'crank' emphasis isolates the crankshaft: everything that isn't part of
  // it is hidden so the six pins and their 60° splits read unobstructed
  function applyVisibility() {
    setVisibleDeep(shell, !revealed);
    const isolate = emphasis === 'crank';
    setVisibleDeep(inner.filter((o) => o.parent === crank), revealed);
    setVisibleDeep(inner.filter((o) => o.parent !== crank), revealed && !isolate);
    if (!revealed) for (const c of cyls) c.charge.material.opacity = 0;
  }

  function setReveal(t) {
    revealed = clamp01(t) > 0.5;
    applyVisibility();
  }

  function chargeLook(c, cyc, spark) {
    const mat = c.charge.material;
    let op;
    if (cyc < 180) {
      mat.color.copy(chargeColors.intake);
      op = 0.5 * clamp01(cyc / 60);
    } else if (cyc < 345) {
      mat.color.lerpColors(chargeColors.intake, chargeColors.compressed, (cyc - 180) / 165);
      op = 0.5 + 0.25 * ((cyc - 180) / 165);
    } else if (cyc < 540) {
      mat.color.copy(chargeColors.burn);
      op = 0.85 - 0.35 * clamp01((cyc - 375) / 165);
    } else {
      mat.color.lerpColors(chargeColors.burn, chargeColors.exhaust, clamp01((cyc - 540) / 60));
      op = 0.5 * (1 - clamp01((cyc - 560) / 160));
    }
    if (spark > 0.2) {
      mat.color.lerpColors(chargeColors.burn, chargeColors.flash, spark);
      op = Math.max(op, 0.6 + spark * 0.35);
    }
    if (emphasis === 'power') {
      const pushing = cyc >= POWER[0] && cyc < POWER[1];
      if (pushing) {
        if (spark <= 0.2) mat.color.copy(chargeColors.burn);
        op = Math.max(op, 0.85);
      } else op *= 0.12;
    }
    mat.opacity = revealed ? op : 0;
  }

  function setCycle(cycleDeg) {
    const theta = cycleDeg;
    crank.rotation.z = -deg(theta);
    camSprockets.forEach((s) => (s.rotation.z = -deg(theta) / 2));
    if (revealed) poseChain(theta);

    let lastFired = cyls[0];
    let lastAge = Infinity;
    const pushing = [];

    for (const c of cyls) {
      const cyc = mod720(theta - c.c);
      const d = pistonD(cyc);
      c.piston.position.set(0, d, c.z);
      const t = deg(cyc);
      c.conRod.position.set(R * Math.sin(t), R * Math.cos(t), c.z);
      c.conRod.rotation.z = Math.asin((R * Math.sin(t)) / L);

      const inL = lift(cyc, INTAKE);
      const exL = lift(cyc, EXHAUST);
      for (const v of c.intakeValves) v.setLift(inL);
      for (const v of c.exhaustValves) v.setLift(exL);
      // cams at half crank speed, same direction; nose on the valve at peak
      const inSpin = -deg(theta - c.c - INTAKE_PEAK) / 2;
      const exSpin = -deg(theta - c.c - EXHAUST_PEAK) / 2;
      for (const l of c.intakeLobes) l.setSpin(inSpin);
      for (const l of c.exhaustLobes) l.setSpin(exSpin);

      const top = d + COMP_H;
      c.charge.position.y = top;
      c.charge.scale.y = Math.max(DECK + 0.025 - top, 0.02);

      const spark = cyc > 345 && cyc < 430 ? Math.sin(Math.PI * ((cyc - 345) / 85)) : 0;
      c.plugTip.material.opacity = revealed ? spark : 0;
      c.plugTip.material.emissiveIntensity = 1 + spark * 2.4;
      c.plugTip.scale.setScalar(0.6 + spark * 2.6);
      chargeLook(c, cyc, spark);

      const age = mod720(cyc - 360);
      if (age < lastAge) {
        lastAge = age;
        lastFired = c;
      }
      if (cyc >= POWER[0] && cyc < POWER[1]) pushing.push(c.n);

      if (c.n === 1) {
        cylReadout.setText(`Cylinder 1 · ${STROKES[Math.floor(cyc / 180)]} · ${Math.round(cyc)}°`);
      }
    }
    fireReadout.setText(`Spark · cylinder ${lastFired.n}`);
    pushReadout.setText(`Pushing now · ${pushing.sort((a, b) => a - b).join(' + ')}`);
  }

  setReveal(0);
  setCycle(100);

  return {
    group,
    setCycle,
    setReveal,
    setLabels: labels.setLabels,
    setEmphasis(mode) {
      emphasis = mode || null;
      applyVisibility();
    },
    setGhost(on) {
      ghostI6.visible = !!on;
    },
    parts: { crank, bankA, bankB, linkMesh, ghostI6, pistons: cyls.map((c) => c.piston) },
  };
}
