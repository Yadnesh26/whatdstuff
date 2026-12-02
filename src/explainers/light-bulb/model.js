import * as THREE from 'three';
import { materials } from '../../framework/parts.js';
import { beveledBox } from '../../framework/geometry.js';
import { calloutSets } from '../../framework/callouts.js';
import { isExportRender } from '../../framework/stage.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';

// A light bulb built from a pile of sand, on one workbench: sand -> glass ->
// blown shell -> tungsten coil -> stem -> sealed -> argon -> base -> glow.
//
// MECHANISM (user brief's fact sheet, sourced to Wikipedia "Incandescent light
// bulb" + "Tungsten"):
//  - Soda-lime glass = silica sand + soda ash (flux, drags the melt point down
//    from silica's ~1,710 °C) + limestone (stabiliser); melted at ~1,500 °C.
//  - Shells are blown into a mould (hand-blown, later machine-blown on the
//    Ribbon Machine through holes in a moving ribbon of glass).
//  - 60 W / 120 V filament: tungsten wire 0.046 mm thick, 580 mm long
//    uncoiled, wound as a coiled coil (less heat loss and evaporation).
//  - The filament is clamped between two lead-in wires sealed through a glass
//    stem ("mount"); molybdenum support hooks from a glass button hold its
//    middle. The stem is fused into the neck.
//  - Air is pumped out through an exhaust tube in the stem; bulbs above ~25 W
//    are back-filled with mostly argon plus some nitrogen; the tube is sealed
//    by flame ("tipped off"). Small bulbs stay vacuum.
//  - The base: one lead to the bottom contact, the other to the screw shell,
//    the two kept apart by black glass insulation.
//  - Running filament ~1,730-3,030 °C by type; tungsten melts at 3,422 °C,
//    the highest of any metal; under 5% of the power leaves as visible light.
//
// HONEST LIBERTIES: the bulb is drawn about twice the worker's height (the
// brief's scale gag); the tungsten demo wire and the hair beside it are drawn
// at that same giant scale (their RATIO is real: hair ~1.5x the wire); the
// in-bulb coiled coil is drawn as a single visible coil.
//
// PROPORTIONS (1 u = 75 mm). A19 bulb 60 x 110 mm -> R 0.40, height 1.47;
// E26 base 26.5 mm -> shell R 0.172, 0.34 tall; neck R 0.158. Ratios: bulb
// height / diameter = 1.84 (real 1.83); base dia / bulb dia = 0.43 (real 0.44).
//
// STATE — enter(key) pins EVERY toggle and pose for a step; pose(key, u) is a
// pure function of the lap fraction u (0 and 1 give identical poses). Each
// step's timeline calls pose() with its OWN key, so a timeline seeked without
// activation (verify.mjs) still drives its own parts.

// --- layout -----------------------------------------------------------------
const TOP = 0.3; // workbench top
const NECK_R = 0.158;
const NECK_Y0 = 0.08;
const NECK_Y1 = 0.42;
const EQ_Y = 1.07;
const BULB_R = 0.4;
const TIP_Y = 1.47;
const SOCKET_ORIGIN = new THREE.Vector3(0, TOP + 0.1, 0);
const RIG_ORIGIN = new THREE.Vector3(0, TOP + 0.75, 0);
const FIL_Y = 1.0;
const FIL_A = 0.13;
const MOUNT_DOWN = -0.6; // stem parked below the neck (step 4 / start of 5)
const TUBE_TOP = 0.43;
const TUBE_LONG = -0.3; // exhaust tube bottom before tip-off
const TUBE_TIPPED = 0.03;
const PILE = new THREE.Vector3(-1.22, TOP, 0.22);
const PILE_R = 0.52;
const PILE_H = 0.33;
const SWITCH_POS = new THREE.Vector3(1.12, TOP, -0.12);

const HOT_STOPS = [
  [0, [0, 0, 0]],
  [0.3, [0.55, 0.06, 0.0]],
  [0.55, [1.0, 0.36, 0.05]],
  [0.8, [1.0, 0.62, 0.24]],
  [1, [1.0, 0.78, 0.45]], // ~2,700 K tungsten is warm white, not paper white
];

function hotColor(g, out) {
  const x = clamp01(g);
  for (let i = 1; i < HOT_STOPS.length; i++) {
    const [b, cb] = HOT_STOPS[i];
    const [a, ca] = HOT_STOPS[i - 1];
    if (x <= b) {
      const f = (x - a) / (b - a);
      return out.setRGB(ca[0] + (cb[0] - ca[0]) * f, ca[1] + (cb[1] - ca[1]) * f, ca[2] + (cb[2] - ca[2]) * f);
    }
  }
  return out.setRGB(1, 0.78, 0.45);
}

function bulbR(y) {
  if (y <= NECK_Y1) return NECK_R;
  if (y <= EQ_Y) {
    const t = (y - NECK_Y1) / (EQ_Y - NECK_Y1);
    return NECK_R + ((BULB_R - NECK_R) * (1 - Math.cos(Math.PI * t))) / 2;
  }
  const d = y - EQ_Y;
  return Math.sqrt(Math.max(0, BULB_R * BULB_R - d * d));
}

// Arc-length resample of a lathe profile r = fn(y) so the dome's fast-turning
// tip gets as many points as the long neck.
function resampleProfile(fn, y0, y1, n) {
  const M = 800;
  const raw = [];
  for (let i = 0; i <= M; i++) {
    const y = y0 + ((y1 - y0) * i) / M;
    raw.push([fn(y), y]);
  }
  const cum = [0];
  for (let i = 1; i <= M; i++) cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const out = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const s = (cum[M] * k) / (n - 1);
    while (j < M - 1 && cum[j + 1] < s) j++;
    const f = (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
    out.push([raw[j][0] + (raw[j + 1][0] - raw[j][0]) * f, raw[j][1] + (raw[j + 1][1] - raw[j][1]) * f]);
  }
  out[n - 1][0] = 0;
  return out;
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class FnCurve extends THREE.Curve {
  constructor(fn) {
    super();
    this.fn = fn;
  }
  getPoint(t, target = new THREE.Vector3()) {
    return this.fn(t, target);
  }
}

function wire(points, r, mat, segs = 64, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...p)),
    false,
    'centripetal',
  );
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, r, radial, false), mat);
  m.castShadow = true;
  return m;
}

function cyl(rTop, rBot, h, mat, seg = 32, open = false) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open);
  g.translate(0, h / 2, 0); // origin at the bottom
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

function latheMesh(profile, mat, seg = 48) {
  const m = new THREE.Mesh(
    new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg),
    mat,
  );
  m.castShadow = true;
  return m;
}

// Speckled granular texture: a base colour peppered with grain flecks.
function grainTexture(base, flecks, seed = 7) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  const rnd = mulberry(seed);
  for (let i = 0; i < 5200; i++) {
    ctx.fillStyle = flecks[Math.floor(rnd() * flecks.length)];
    const s = 1 + rnd() * 2.2;
    ctx.fillRect(rnd() * 256, rnd() * 256, s, s);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------------------
// The worker — a small procedural hard-hat mascot (user-approved, 2026-11-01).
// Feet at y=0, faces local +z, ~0.77 tall. "L" limbs sit at local +x.
function buildWorker() {
  const overalls = materials.polymer(0x2f69ad);
  overalls.roughness = 0.82;
  const shirt = materials.polymer(0xe9e4da);
  const glove = materials.polymer(0x3b3f45);
  const skin = materials.polymer(0xe0ae88);
  skin.roughness = 0.6;
  const boot = materials.polymer(0x4a3426);
  const hatMat = new THREE.MeshPhysicalMaterial({ color: 0xf4bf1e, roughness: 0.38, clearcoat: 0.3, clearcoatRoughness: 0.3 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.3 });

  const limb = (len, r, mat) => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 4, 12), mat);
    m.position.y = -len / 2;
    m.castShadow = true;
    return m;
  };

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.3;
  root.add(pelvis);
  const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.05, 4, 12), overalls);
  hips.rotation.z = Math.PI / 2;
  hips.scale.set(1, 1, 0.85);
  hips.castShadow = true;
  pelvis.add(hips);

  const legs = {};
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const hip = new THREE.Group();
    hip.position.set(s * 0.045, -0.01, 0);
    hip.add(limb(0.14, 0.034, overalls));
    const knee = new THREE.Group();
    knee.position.y = -0.13;
    knee.add(limb(0.13, 0.031, overalls));
    const b = beveledBox(0.066, 0.045, 0.1, boot, 0.018);
    b.position.set(0, -0.145, 0.016);
    knee.add(b);
    hip.add(knee);
    pelvis.add(hip);
    legs[side] = { hip, knee };
  }

  const torso = new THREE.Group();
  pelvis.add(torso);
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.07, 6, 16), shirt);
  chest.position.y = 0.13;
  chest.scale.set(1, 1, 0.82);
  chest.castShadow = true;
  torso.add(chest);
  const bib = beveledBox(0.12, 0.1, 0.03, overalls, 0.012);
  bib.position.set(0, 0.11, 0.06);
  torso.add(bib);
  const belly = new THREE.Mesh(new THREE.CapsuleGeometry(0.087, 0.03, 6, 16), overalls);
  belly.position.y = 0.06;
  belly.scale.set(1, 0.9, 0.84);
  torso.add(belly);
  for (const s of [1, -1]) {
    const strap = beveledBox(0.022, 0.13, 0.012, overalls, 0.005);
    strap.position.set(s * 0.045, 0.175, 0.066);
    strap.rotation.x = -0.18;
    torso.add(strap);
  }

  const head = new THREE.Group();
  head.position.y = 0.255;
  torso.add(head);
  const neck = cyl(0.03, 0.03, 0.05, skin, 12);
  head.add(neck);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.085, 28, 20), skin);
  skull.position.y = 0.09;
  skull.castShadow = true;
  head.add(skull);
  for (const s of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 10, 8), eyeMat);
    eye.position.set(s * 0.03, 0.098, 0.078);
    eye.scale.set(1, 1.3, 0.6);
    head.add(eye);
  }
  const hat = new THREE.Group();
  hat.position.y = 0.112;
  head.add(hat);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.094, 28, 14, 0, TAU, 0, Math.PI / 2), hatMat);
  dome.scale.set(1, 0.95, 1.08);
  dome.castShadow = true;
  hat.add(dome);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.112, 0.012, 32), hatMat);
  brim.scale.set(1, 1, 1.12);
  brim.position.set(0, 0.002, 0.012);
  brim.castShadow = true;
  hat.add(brim);
  const ridge = beveledBox(0.024, 0.02, 0.19, hatMat, 0.008);
  ridge.position.set(0, 0.086, 0.004);
  hat.add(ridge);

  const arms = {};
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(s * 0.1, 0.2, 0);
    shoulder.add(limb(0.115, 0.027, shirt));
    const elbow = new THREE.Group();
    elbow.position.y = -0.11;
    elbow.add(limb(0.11, 0.025, shirt));
    const hand = new THREE.Group();
    hand.position.y = -0.125;
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), glove);
    fist.castShadow = true;
    hand.add(fist);
    elbow.add(hand);
    shoulder.add(elbow);
    torso.add(shoulder);
    arms[side] = { shoulder, elbow, hand };
  }

  // Shovel rides the R hand, continuing the forearm.
  const shovel = new THREE.Group();
  const wood = materials.polymer(0x9a6a3c);
  wood.roughness = 0.6;
  const handle = cyl(0.011, 0.011, 0.36, wood, 10);
  handle.position.y = -0.3;
  shovel.add(handle);
  const steel = materials.polymer(0x7c838c);
  steel.metalness = 0.6;
  steel.roughness = 0.45;
  const blade = beveledBox(0.1, 0.12, 0.012, steel, 0.005);
  blade.position.set(0, -0.35, 0.01);
  blade.rotation.x = -0.35;
  shovel.add(blade);
  const bladeTip = new THREE.Object3D();
  bladeTip.position.set(0, -0.36, 0.04);
  shovel.add(bladeTip);
  arms.R.hand.add(shovel);
  shovel.visible = false;

  const L1 = 0.11;
  const L2 = 0.125;
  const _t = new THREE.Vector3();
  const _w = new THREE.Vector3();
  const _u = new THREE.Vector3();
  const _k = new THREE.Vector3();
  const _y = new THREE.Vector3();
  const _z = new THREE.Vector3();
  const _m = new THREE.Matrix4();

  // Two-bone IK: put the hand centre on a WORLD point, elbow toward `pole`
  // (torso frame). Elbows fold forward like a real arm.
  function reach(side, world, pole = [0, -1, -0.6]) {
    const { shoulder, elbow } = arms[side];
    root.updateMatrixWorld(true);
    _t.copy(world);
    torso.worldToLocal(_t);
    _t.sub(shoulder.position);
    const d = THREE.MathUtils.clamp(_t.length(), 0.03, L1 + L2 - 1e-4);
    const tdir = _t.normalize();
    const gamma = Math.acos(THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    const inner = Math.acos(THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
    _w.set(pole[0] * (side === 'L' ? 1 : -1), pole[1], pole[2]);
    _w.addScaledVector(tdir, -_w.dot(tdir)).normalize();
    _u.copy(tdir).multiplyScalar(Math.cos(gamma)).addScaledVector(_w, Math.sin(gamma)).normalize();
    _k.crossVectors(tdir, _u);
    if (_k.lengthSq() < 1e-8) _k.set(1, 0, 0);
    _k.normalize();
    _y.copy(_u).negate();
    _z.crossVectors(_k, _y);
    _m.makeBasis(_k, _y, _z);
    shoulder.quaternion.setFromRotationMatrix(_m);
    elbow.rotation.set(-(Math.PI - inner), 0, 0);
  }

  function arm(side, fwd, out = 0, bend = 0) {
    const { shoulder, elbow } = arms[side];
    shoulder.rotation.set(-fwd, 0, (side === 'L' ? 1 : -1) * out, 'XZY');
    elbow.rotation.set(-bend, 0, 0);
  }

  function reset() {
    pelvis.position.y = 0.3;
    torso.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    for (const s of ['L', 'R']) {
      legs[s].hip.rotation.set(0, 0, 0);
      legs[s].knee.rotation.set(0, 0, 0);
      arm(s, 0.05, 0.1, 0.1);
    }
    shovel.visible = false;
  }

  // hands on hips + breathing; u-periodic
  function idle(u, look = 0) {
    reset();
    const br = Math.sin(TAU * 3 * u);
    torso.position.y = 0.003 * br;
    head.rotation.set(0.04 * Math.sin(TAU * u), look + 0.18 * Math.sin(TAU * u), 0);
    for (const s of ['L', 'R']) arm(s, -0.25, 0.62, 1.75);
  }

  function walk(u, amount, cycles) {
    const a = amount * Math.sin(TAU * cycles * u);
    legs.L.hip.rotation.x = a;
    legs.R.hip.rotation.x = -a;
    legs.L.knee.rotation.x = Math.max(0, -a) * 1.2;
    legs.R.knee.rotation.x = Math.max(0, a) * 1.2;
    pelvis.position.y = 0.3 - 0.008 * Math.abs(Math.sin(TAU * cycles * u)) * (amount > 0 ? 1 : 0);
  }

  return { group: root, pelvis, torso, head, legs, arms, shovel, bladeTip, reach, arm, reset, idle, walk };
}

// ---------------------------------------------------------------------------
export function buildLightBulb({ scene }) {
  const root = new THREE.Group();
  scene.add(root);

  // --- shared materials ----------------------------------------------------
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf2f7ff,
    metalness: 0,
    roughness: 0.05,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 1.3,
  });
  const stemGlass = glassMat.clone();
  stemGlass.opacity = 0.34;
  stemGlass.color.set(0xe6efff);
  const leadMat = new THREE.MeshStandardMaterial({ color: 0xc98a5c, metalness: 0.75, roughness: 0.32 });
  const moly = new THREE.MeshStandardMaterial({ color: 0x9da3ab, metalness: 0.8, roughness: 0.35 });
  const filMat = new THREE.MeshStandardMaterial({ color: 0x56575c, metalness: 0.7, roughness: 0.35, emissive: 0x000000 });
  const darkSteel = materials.paintedMetal(0x3a3e45);
  darkSteel.clearcoat = 0.15;
  darkSteel.roughness = 0.55;
  const rubber = materials.rubber(0x1d1f23);
  const copper = new THREE.MeshStandardMaterial({ color: 0xc8845a, metalness: 0.85, roughness: 0.38 });
  const blackPoly = materials.polymer(0x24272c);

  // --- the workbench --------------------------------------------------------
  const benchMat = materials.wood(0xe7cfae);
  benchMat.roughness = 0.7;
  benchMat.clearcoat = 0.1;
  const bench = beveledBox(4.6, TOP, 2.3, benchMat, 0.04);
  bench.position.y = TOP / 2;
  bench.receiveShadow = true;
  root.add(bench);

  // --- the pile of sand (always on the bench — the set's anchor) -----------
  const sandTex = grainTexture('#d6b37a', ['#e9d3a6', '#b8925a', '#f3ead6', '#a07b48', '#cfa96c'], 3);
  sandTex.repeat.set(5, 2);
  const sandMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: sandTex, roughness: 0.97 });
  const pileGeo = new THREE.LatheGeometry(
    Array.from({ length: 24 }, (_, i) => {
      const r = PILE_R * (1 - i / 23);
      return new THREE.Vector2(r, PILE_H * (1 - Math.pow(r / PILE_R, 1.7)));
    }),
    64,
  );
  {
    const p = pileGeo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const a = Math.atan2(v.z, v.x);
      const h = v.y / PILE_H;
      const k = 1 + 0.06 * Math.sin(5 * a + 1.3) * Math.sin(Math.PI * h) + 0.03 * Math.sin(11 * a);
      p.setXYZ(i, v.x * k, v.y * (1 + 0.04 * Math.sin(7 * a)), v.z * k);
    }
    pileGeo.computeVertexNormals();
  }
  const pile = new THREE.Mesh(pileGeo, sandMat);
  pile.position.copy(PILE);
  pile.castShadow = pile.receiveShadow = true;
  root.add(pile);
  const clump = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 10), sandMat);
  clump.scale.set(1, 0.6, 1);
  clump.visible = false;
  root.add(clump);

  const labels = calloutSets(['sand', 'melt', 'blow', 'wire', 'stem', 'seal', 'argon', 'base', 'glow', 'tmelt', 'heat']);
  // grows RIGHT: leftward it lands on the unboxed hero paragraph (trap 13)
  labels.add('sand', pile, 'A pile of sand', [0.12, PILE_H * 0.7, 0.18], -25, 56);

  // --- the worker -----------------------------------------------------------
  const worker = buildWorker();
  root.add(worker.group);

  // =========================================================================
  // THE BULB ASSEMBLY (bulb-local: y=0 at the base's bottom contact, +y to
  // the dome tip). Neck-down in every step that shows it.
  const bulb = new THREE.Group();
  root.add(bulb);

  const bulbProfile = resampleProfile(bulbR, NECK_Y0, TIP_Y, 84);
  const envGlass = glassMat.clone();
  const envelope = latheMesh(bulbProfile, envGlass, 64);
  envelope.castShadow = false;
  envelope.renderOrder = 3;
  bulb.add(envelope);

  // the mount (stem) — glass flare, press, arbor, button, leads, supports
  const mount = new THREE.Group();
  bulb.add(mount);
  const flare = latheMesh(
    [[0.138, 0.1], [0.132, 0.13], [0.1, 0.18], [0.066, 0.25], [0.05, 0.33], [0.048, 0.43]],
    stemGlass,
    40,
  );
  flare.castShadow = false;
  flare.renderOrder = 2;
  mount.add(flare);
  const press = beveledBox(0.15, 0.09, 0.045, stemGlass, 0.015);
  press.position.y = 0.47;
  press.castShadow = false;
  press.renderOrder = 2;
  mount.add(press);
  const arbor = cyl(0.011, 0.011, 0.39, stemGlass, 12);
  arbor.position.y = 0.51;
  arbor.castShadow = false;
  mount.add(arbor);
  const buttonMat = stemGlass.clone();
  buttonMat.opacity = 0.6;
  const button = new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 12), buttonMat);
  button.position.y = 0.9;
  mount.add(button);

  const leadA = wire(
    [[-0.13, 1.0, 0], [-0.125, 0.96, 0], [-0.1, 0.8, 0], [-0.06, 0.56, 0], [-0.04, 0.47, 0], [-0.025, 0.36, 0.01], [-0.012, 0.2, 0.03], [-0.004, 0.08, 0.032], [0, 0.012, 0.028]],
    0.0055,
    leadMat,
    90,
  );
  const leadB = wire(
    [[0.13, 1.0, 0], [0.125, 0.96, 0], [0.1, 0.8, 0], [0.06, 0.56, 0], [0.04, 0.47, 0], [0.03, 0.36, 0], [0.05, 0.2, 0], [0.08, 0.11, 0], [0.09, 0.07, 0]],
    0.0055,
    leadMat,
    90,
  );
  // the side lead's tail: bent up to the shell rim once the base is coming,
  // a short tuck before that (a long free tail reads as a stray wire)
  const tailLong = wire([[0.09, 0.07, 0], [0.13, 0.06, 0], [0.166, 0.11, 0], [0.166, 0.3, 0], [0.17, 0.385, 0], [0.181, 0.402, 0]], 0.0055, leadMat, 50);
  const tailShort = wire([[0.09, 0.07, 0], [0.095, 0.03, 0], [0.097, 0.0, 0]], 0.0055, leadMat, 12);
  mount.add(leadA, leadB, tailLong, tailShort);

  const arcPoint = (th, v = new THREE.Vector3()) => v.set(FIL_A * Math.cos(th), FIL_Y, -0.9 * FIL_A * Math.sin(th));
  const supports = new THREE.Group();
  for (const th of [(2 * Math.PI) / 3, Math.PI / 3]) {
    const p = arcPoint(th);
    supports.add(
      wire([[0, 0.9, 0], [p.x * 0.45, 0.94, p.z * 0.45], [p.x * 0.92, 0.985, p.z * 0.92], [p.x * 1.02, 1.004, p.z * 1.02], [p.x * 1.08, 1.016, p.z * 1.08]], 0.0035, moly, 40, 6),
    );
  }
  mount.add(supports);

  // the filament: a coil wound round a horseshoe arc between the lead tips
  const filCurve = new FnCurve((t, v) => {
    const th = Math.PI * (1 - t);
    const cx = FIL_A * Math.cos(th);
    const cz = -0.9 * FIL_A * Math.sin(th);
    // tangent along increasing t (th decreasing)
    let tx = FIL_A * Math.sin(th);
    let tz = 0.9 * FIL_A * Math.cos(th);
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    // N = +y, B = T x N
    const bx = -tz;
    const bz = tx;
    const phi = TAU * 26 * t;
    const rc = 0.014 * Math.min(1, t * 14, (1 - t) * 14);
    return v.set(cx + rc * Math.sin(phi) * bx, FIL_Y + rc * Math.cos(phi), cz + rc * Math.sin(phi) * bz);
  });
  const filamentGroup = new THREE.Group();
  mount.add(filamentGroup);
  const filament = new THREE.Mesh(new THREE.TubeGeometry(filCurve, 560, 0.0052, 6, false), filMat);
  filamentGroup.add(filament);
  const bulbLight = new THREE.PointLight(0xffd9a0, 0, 4, 2);
  bulbLight.position.set(0, FIL_Y + 0.12, 0.02); // dome centre, clear of wires
  filamentGroup.add(bulbLight);

  // exhaust tube — glass, top fixed inside the flare, bottom tipped off later
  const tube = cyl(0.016, 0.016, 1, stemGlass, 12, true);
  tube.castShadow = false;
  mount.add(tube);
  const tubeTip = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 8), stemGlass);
  mount.add(tube, tubeTip);
  const tipGlowMat = new THREE.MeshStandardMaterial({ color: 0xff8a2a, emissive: 0xff6a10, emissiveIntensity: 0, transparent: true, opacity: 0, depthWrite: false });
  const tipGlow = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), tipGlowMat);
  mount.add(tipGlow);

  function setTube(bottomY, heat = 0) {
    tube.position.y = bottomY;
    tube.scale.y = TUBE_TOP - bottomY;
    tubeTip.position.y = bottomY;
    tipGlow.position.y = bottomY + 0.01;
    tipGlowMat.opacity = heat * 0.9;
    tipGlowMat.emissiveIntensity = 3 * heat;
  }

  // the base — screw shell, black-glass insulator, bottom contact
  const base = new THREE.Group();
  bulb.add(base);
  const shellMat = materials.aluminum(0xcfd2d6);
  shellMat.roughness = 0.75;
  const shellProfile = [[0.118, 0.046], [0.15, 0.05], [0.163, 0.058]];
  for (let y = 0.062; y <= 0.385; y += 0.006) {
    shellProfile.push([0.171 + 0.0075 * Math.sin((TAU * (y - 0.06)) / 0.048), y]);
  }
  shellProfile.push([0.176, 0.394], [0.18, 0.404], [0.168, 0.41]);
  const shell = latheMesh(shellProfile, shellMat, 64);
  shellMat.side = THREE.DoubleSide;
  base.add(shell);
  const insulMat = new THREE.MeshPhysicalMaterial({ color: 0x101114, roughness: 0.2, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.2 });
  const insul = latheMesh([[0.04, 0.012], [0.09, 0.014], [0.128, 0.022], [0.136, 0.038], [0.132, 0.058], [0.12, 0.064]], insulMat, 40);
  base.add(insul);
  const solderMat = new THREE.MeshStandardMaterial({ color: 0xb9bdc2, metalness: 0.85, roughness: 0.3 });
  const contact = latheMesh([[0, 0], [0.03, 0.002], [0.047, 0.011], [0.05, 0.021], [0.04, 0.026], [0.0, 0.027]], solderMat, 32);
  base.add(contact);
  const solderB = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 8), solderMat);
  solderB.position.set(0.181, 0.404, 0);
  solderB.scale.set(1, 0.6, 1.4);
  base.add(solderB);
  const flashMat = new THREE.MeshStandardMaterial({ color: 0xfff1c0, emissive: 0xffc860, emissiveIntensity: 0, transparent: true, opacity: 0, depthWrite: false });
  const flashA = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), flashMat);
  flashA.position.set(0, 0.0, 0.02);
  const flashB = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), flashMat);
  flashB.position.set(0.181, 0.402, 0);
  bulb.add(flashA, flashB);
  const baseRod = cyl(0.018, 0.018, 1, darkSteel, 12);
  root.add(baseRod);

  // the sealing flame — gas jets round the neck + the glowing seam
  const flame = new THREE.Group();
  bulb.add(flame);
  const burnerRing = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.016, 10, 48), darkSteel);
  burnerRing.rotation.x = Math.PI / 2;
  burnerRing.position.y = 0.11;
  flame.add(burnerRing);
  const jetMat = new THREE.MeshStandardMaterial({ color: 0x6fb8ff, emissive: 0x3d8dff, emissiveIntensity: 2.6, transparent: true, opacity: 0.75, depthWrite: false });
  const jets = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const j = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.11, 10, 1, true), jetMat);
    j.position.set(Math.cos(a) * 0.235, 0.11, Math.sin(a) * 0.235);
    j.lookAt(0, 0.11, 0);
    j.rotateX(Math.PI / 2);
    flame.add(j);
    jets.push(j);
  }
  const seamMat = new THREE.MeshStandardMaterial({ color: 0xff9a40, emissive: 0xff7a1a, emissiveIntensity: 0, transparent: true, opacity: 0, depthWrite: false });
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.014, 10, 48), seamMat);
  seam.rotation.x = Math.PI / 2;
  seam.position.y = 0.11;
  flame.add(seam);

  // air (blue) and argon (grey) particles inside the envelope
  const rnd = mulberry(42);
  const insidePoint = () => {
    const y = 0.62 + rnd() * 0.74;
    const r = rnd() * Math.max(0.02, bulbR(y) - 0.07);
    const a = rnd() * TAU;
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  };
  const airMat = new THREE.MeshStandardMaterial({ color: 0x5aa9ff, emissive: 0x2a6fd0, emissiveIntensity: 0.7, roughness: 0.4, transparent: true, opacity: 1 });
  const argonMat = new THREE.MeshStandardMaterial({ color: 0xc3c8d0, emissive: 0x3a3f48, emissiveIntensity: 0.4, roughness: 0.5, transparent: true, opacity: 1 });
  const dotGeo = new THREE.SphereGeometry(0.019, 12, 8);
  const N_DOTS = 19;
  const airDots = [];
  const argonDots = [];
  for (let i = 0; i < N_DOTS; i++) {
    const a = new THREE.Mesh(dotGeo, airMat);
    a.userData.home = insidePoint();
    a.userData.ph = [rnd(), rnd(), rnd()];
    bulb.add(a);
    airDots.push(a);
    const g = new THREE.Mesh(dotGeo, argonMat);
    g.userData.home = insidePoint();
    g.userData.ph = [rnd(), rnd(), rnd()];
    bulb.add(g);
    argonDots.push(g);
  }
  const TUBE_ENTRY = new THREE.Vector3(0, 0.56, 0.05);
  const TUBE_MOUTH = new THREE.Vector3(0, TUBE_TOP - 0.02, 0);
  const jostle = (d, u, out) => {
    const [a, b, c] = d.userData.ph;
    return out.copy(d.userData.home).add(
      new THREE.Vector3(0.028 * Math.sin(TAU * (3 * u + a)), 0.022 * Math.sin(TAU * (5 * u + b)), 0.028 * Math.sin(TAU * (4 * u + c))),
    );
  };

  labels.add('sand', envelope, 'Sand → light', [0.26, 1.25, 0.2], 30, 52);
  labels.add('stem', flare, 'Glass stem', [0.05, 0.26, 0.04], -20, 60);
  labels.add('stem', leadB, 'Lead-in wires', [0.1, 0.8, 0], 10, 70);
  labels.add('stem', supports, 'Support hooks', [0.06, 0.99, -0.1], 40, 66);
  labels.add('stem', filamentGroup, 'Coiled tungsten', [0.02, 1.02, -0.11], 70, 58);
  labels.add('seal', flame, 'Sealing flame', [0.24, 0.11, 0.1], 10, 70);
  labels.add('seal', envelope, 'Air: 21% oxygen', [0.22, 1.2, 0.18], 25, 50);
  labels.add('argon', mount, 'Exhaust tube', [0.016, 0.0, 0.0], -10, 70);
  labels.add('argon', envelope, 'Argon in', [0.25, 1.15, 0.18], 30, 50);
  labels.add('base', base, 'Screw shell', [0.18, 0.25, 0.02], 0, 60);
  labels.add('base', base, 'Bottom contact', [0.0, 0.0, 0.04], -40, 64);
  labels.add('glow', filamentGroup, 'Tungsten filament', [0.11, 1.0, -0.06], 35, 70);
  labels.add('glow', envelope, '2,000 °C+', [0.3, 1.32, 0.12], 20, 48);

  // the glow, one function: colour, emissive, glass tint, light
  const _hot = new THREE.Color();
  function setGlow(g) {
    const x = clamp01(g);
    hotColor(x, _hot);
    filMat.emissive.copy(_hot);
    filMat.emissiveIntensity = 2.6 * x; // > bloom threshold 2.2, < clip budget
    // body stays dark: the point light sits centimetres away and would blast
    // a light-coloured wire to clipped white on its own
    filMat.color.setRGB(0.34 * (1 - x), 0.34 * (1 - x), 0.36 * (1 - x));
    // No halo sprite: GTAO renders every visible quad into its depth pass and
    // stamps a dark square behind it. The glass itself carries a faint warm
    // emissive instead, plus the point light and bloom on the wire.
    const hv = smooth((x - 0.25) / 0.75);
    envGlass.emissive.copy(_hot);
    envGlass.emissiveIntensity = 0.1 * hv; // a hint only: more frosts the glass and hides the wire
    bulbLight.color.copy(_hot);
    bulbLight.intensity = 3.4 * x * x;
  }

  // =========================================================================
  // LAMP RIG: porcelain socket, cable, big knife switch
  const lamp = new THREE.Group();
  root.add(lamp);
  const porcelain = new THREE.MeshPhysicalMaterial({ color: 0xece8df, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.35 });
  const sockFoot = cyl(0.28, 0.3, 0.05, blackPoly, 40);
  sockFoot.position.set(0, TOP, 0);
  const sockBody = cyl(0.215, 0.235, 0.28, porcelain, 40);
  sockBody.position.set(0, TOP + 0.05, 0);
  const sockRim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.014, 10, 40), copper);
  sockRim.rotation.x = Math.PI / 2;
  sockRim.position.set(0, TOP + 0.33, 0);
  lamp.add(sockFoot, sockBody, sockRim);
  const cable = wire(
    [[0.22, TOP + 0.03, 0.05], [0.45, TOP + 0.024, 0.15], [0.72, TOP + 0.024, 0.12], [0.86, TOP + 0.03, -0.02], [0.9, TOP + 0.07, -0.08]],
    0.022,
    rubber,
    60,
  );
  const mains = wire(
    [[1.34, TOP + 0.07, -0.16], [1.5, TOP + 0.024, -0.3], [1.9, TOP + 0.024, -0.5], [2.32, TOP + 0.024, -0.6]],
    0.022,
    rubber,
    50,
  );
  lamp.add(cable, mains);

  const sw = new THREE.Group();
  sw.position.copy(SWITCH_POS);
  lamp.add(sw);
  const swBlock = beveledBox(0.46, 0.18, 0.2, blackPoly, 0.03);
  swBlock.position.y = 0.09;
  const slateMat = materials.polymer(0x3b4048);
  const slate = beveledBox(0.4, 0.03, 0.16, slateMat, 0.01);
  slate.position.y = 0.195;
  sw.add(swBlock, slate);
  for (const z of [-0.04, 0.04]) {
    for (const x of [0.15, -0.15]) {
      const post = beveledBox(0.04, 0.07, 0.025, copper, 0.006);
      post.position.set(x, 0.245, z);
      sw.add(post);
    }
  }
  const blade = new THREE.Group();
  blade.position.set(0.15, 0.262, 0);
  sw.add(blade);
  for (const z of [-0.04, 0.04]) {
    const bar = beveledBox(0.31, 0.014, 0.012, copper, 0.004);
    bar.position.set(-0.155, 0, z);
    blade.add(bar);
  }
  const cross = beveledBox(0.03, 0.02, 0.1, blackPoly, 0.006);
  cross.position.set(-0.3, 0.008, 0);
  blade.add(cross);
  const swHandle = cyl(0.016, 0.016, 0.075, blackPoly, 12);
  swHandle.position.set(-0.3, 0.012, 0);
  blade.add(swHandle);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), materials.polymer(0xb32b22));
  knob.position.set(-0.3, 0.095, 0);
  blade.add(knob);
  const SW_OPEN = -1.1;
  const _knob = new THREE.Vector3();

  // =========================================================================
  // CLAMP RIG + SPINDLE (steps 4-7): hold the bulb neck-down in the air
  const rig = new THREE.Group();
  root.add(rig);
  const rigFoot = cyl(0.16, 0.18, 0.04, darkSteel, 32);
  rigFoot.position.set(0, TOP, -0.62);
  const rigPost = cyl(0.028, 0.028, 1.36, darkSteel, 16);
  rigPost.position.set(0, TOP, -0.62);
  const rigArm = beveledBox(0.05, 0.05, 0.42, darkSteel, 0.012);
  rigArm.position.set(0, RIG_ORIGIN.y + 0.56, -0.41);
  const rigRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.02, 10, 48), rubber);
  rigRing.rotation.x = Math.PI / 2;
  rigRing.position.set(0, RIG_ORIGIN.y + 0.56, 0);
  rig.add(rigFoot, rigPost, rigArm, rigRing);

  const spindleMat = materials.polymer(0x6f767f);
  spindleMat.metalness = 0.5;
  spindleMat.roughness = 0.45;
  const spindle = cyl(0.045, 0.045, 1, spindleMat, 20, true);
  spindle.material.side = THREE.DoubleSide;
  const spindleCup = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 8, 24), spindleMat);
  spindleCup.rotation.x = Math.PI / 2;
  root.add(spindle, spindleCup);
  function setSpindle(topY, on) {
    spindle.visible = spindleCup.visible = on;
    spindle.position.set(0, TOP, 0);
    spindle.scale.y = Math.max(0.001, topY - TOP);
    spindleCup.position.set(0, topY, 0);
  }

  // =========================================================================
  // VACUUM PUMP + HOSE (step 6)
  const pump = new THREE.Group();
  root.add(pump);
  const pumpMat = materials.paintedMetal(0x2e5c4f);
  pumpMat.clearcoat = 0.3;
  pumpMat.roughness = 0.5;
  const pumpBody = beveledBox(0.42, 0.28, 0.32, pumpMat, 0.03);
  pumpBody.position.set(0.98, TOP + 0.14, -0.34);
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.26, 28), darkSteel);
  motor.rotation.z = Math.PI / 2;
  motor.position.set(1.32, TOP + 0.12, -0.34);
  motor.castShadow = true;
  const faceMat = new THREE.MeshStandardMaterial({ color: 0xf1efe9, roughness: 0.5 });
  const gaugeFace = new THREE.Mesh(new THREE.CircleGeometry(0.07, 32), faceMat);
  gaugeFace.position.set(0.98, TOP + 0.16, -0.177);
  const gaugeRim = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.008, 8, 32), darkSteel);
  gaugeRim.position.copy(gaugeFace.position);
  const needle = beveledBox(0.006, 0.06, 0.004, new THREE.MeshStandardMaterial({ color: 0xc22b20 }), 0.002);
  needle.geometry.translate(0, 0.026, 0);
  needle.position.set(0.98, TOP + 0.16, -0.172);
  const nozzle = cyl(0.03, 0.03, 0.05, darkSteel, 16);
  nozzle.position.set(0.86, TOP + 0.28, -0.3);
  pump.add(pumpBody, motor, gaugeFace, gaugeRim, needle, nozzle);
  const HOSE_END = new THREE.Vector3(0, RIG_ORIGIN.y + TUBE_LONG - 0.02, 0);
  const hose = wire(
    [[0.86, TOP + 0.33, -0.3], [0.82, TOP + 0.44, -0.27], [0.5, TOP + 0.42, -0.12], [0.16, TOP + 0.3, 0.0], [0.0, TOP + 0.32, 0.0], [0, HOSE_END.y - 0.04, 0]],
    0.022,
    rubber,
    70,
  );
  const hoseCollar = cyl(0.028, 0.028, 0.05, darkSteel, 16);
  const hoseGroup = new THREE.Group();
  hoseGroup.add(hose, hoseCollar);
  hoseCollar.position.set(0, HOSE_END.y - 0.05, 0);
  pump.add(hoseGroup);
  labels.add('argon', pumpBody, 'Air pumped out', [0, 0.16, 0.05], 30, 60);

  // =========================================================================
  // CRUCIBLE (step 1): hoppers of sand / soda ash / limestone over a crucible
  const melt = new THREE.Group();
  root.add(melt);
  const CRU_Y = TOP + 0.12;
  const standRing = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.018, 10, 40), darkSteel);
  standRing.rotation.x = Math.PI / 2;
  standRing.position.y = CRU_Y;
  melt.add(standRing);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    const leg = cyl(0.014, 0.014, 0.12, darkSteel, 8);
    leg.position.set(Math.cos(a) * 0.25, TOP, Math.sin(a) * 0.25);
    melt.add(leg);
  }
  const burner = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.016, 8, 32), darkSteel);
  burner.rotation.x = Math.PI / 2;
  burner.position.y = TOP + 0.03;
  melt.add(burner);
  const burnerFlames = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.07, 8, 1, true), jetMat);
    f.position.set(Math.cos(a) * 0.15, TOP + 0.075, Math.sin(a) * 0.15);
    melt.add(f);
    burnerFlames.push(f);
  }
  const clayMat = new THREE.MeshStandardMaterial({ color: 0x5a4a40, roughness: 0.85, emissive: 0x000000 });
  const crucible = latheMesh(
    [[0.0, 0.0], [0.2, 0.0], [0.24, 0.02], [0.3, 0.5], [0.312, 0.55], [0.29, 0.56], [0.275, 0.52], [0.2, 0.065], [0.0, 0.065]],
    clayMat,
    56,
  );
  crucible.position.y = CRU_Y;
  melt.add(crucible);
  const innerR = (h) => 0.2 + ((0.275 - 0.2) * (h - 0.065)) / (0.52 - 0.065);
  const mixTex = grainTexture('#cdb48a', ['#f4f2ec', '#9fa3a8', '#e2c48e', '#b29467', '#ffffff'], 11);
  mixTex.repeat.set(3, 1);
  const mixMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: mixTex, roughness: 0.95, transparent: true, opacity: 1, emissive: 0x000000 });
  const heap = new THREE.Mesh(
    new THREE.LatheGeometry([new THREE.Vector2(1, 0), new THREE.Vector2(0.6, 0.55), new THREE.Vector2(0.25, 0.9), new THREE.Vector2(0, 1)], 40),
    mixMat,
  );
  melt.add(heap);
  const liquidMat = new THREE.MeshStandardMaterial({ color: 0xff8a2a, emissive: 0xff5a10, emissiveIntensity: 2.6, roughness: 0.25, transparent: true, opacity: 0, depthWrite: false });
  const liquid = new THREE.Mesh(new THREE.CircleGeometry(1, 48), liquidMat);
  liquid.rotation.x = -Math.PI / 2;
  melt.add(liquid);

  // gantry + hoppers
  const gantryY = TOP + 1.32;
  for (const x of [-0.55, 0.55]) {
    const p = cyl(0.025, 0.025, gantryY - TOP, darkSteel, 12);
    p.position.set(x, TOP, -0.4);
    melt.add(p);
  }
  const beam = beveledBox(1.16, 0.05, 0.05, darkSteel, 0.012);
  beam.position.set(0, gantryY, -0.4);
  melt.add(beam);
  const HOPPERS = [
    { name: 'Silica sand', color: '#d8b57c', pos: [-0.13, 0, -0.07] },
    { name: 'Soda ash', color: '#f3f1ea', pos: [0.13, 0, -0.07] },
    { name: 'Limestone', color: '#a9adb3', pos: [0.0, 0, 0.11] },
  ];
  const SPOUT_Y = TOP + 0.95;
  const hopperMat = materials.polymer(0x8b939c);
  hopperMat.metalness = 0.55;
  hopperMat.roughness = 0.45;
  hopperMat.side = THREE.DoubleSide;
  const streams = [];
  const gates = [];
  HOPPERS.forEach((h, i) => {
    const g = new THREE.Group();
    g.position.set(h.pos[0], SPOUT_Y, h.pos[2]);
    melt.add(g);
    const funnel = latheMesh([[0.022, 0], [0.026, 0.04], [0.1, 0.2], [0.1, 0.27]], hopperMat, 32);
    g.add(funnel);
    const cMat = new THREE.MeshStandardMaterial({ color: h.color, roughness: 0.95 });
    const contents = new THREE.Mesh(new THREE.CircleGeometry(0.094, 28), cMat);
    contents.rotation.x = -Math.PI / 2;
    contents.position.y = 0.24;
    g.add(contents);
    const hanger = cyl(0.008, 0.008, gantryY - SPOUT_Y - 0.27, darkSteel, 6);
    hanger.position.y = 0.27;
    g.add(hanger);
    const gate = beveledBox(0.05, 0.008, 0.05, darkSteel, 0.003);
    gate.geometry.translate(0.025, 0, 0);
    gate.position.set(-0.025, -0.004, 0);
    g.add(gate);
    gates.push(gate);
    const grainMat = new THREE.MeshStandardMaterial({ color: h.color, roughness: 0.9 });
    const grains = [];
    for (let k = 0; k < 9; k++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 5), grainMat);
      d.userData.off = (k * 0.381 + i * 0.13) % 1;
      d.userData.jx = (mulberry(k + 10 * i)() - 0.5) * 0.02;
      g.add(d);
      grains.push(d);
    }
    streams.push(grains);
    const at = [[-0.08, 0.2, 0.04], [0.07, 0.16, 0.08], [0.07, 0.16, 0.08]][i];
    labels.add('melt', g, h.name, at, [150, 10, -20][i], [50, 70, 66][i]);
  });
  // static, not a live counter: the export matches labels by rendered text
  labels.add('melt', crucible, '1,500 °C', [0.17, 0.44, 0.3], -15, 70);

  const gatherPipe = new THREE.Group();
  melt.add(gatherPipe);
  const pipeMat = materials.polymer(0x8a9097);
  pipeMat.metalness = 0.7;
  pipeMat.roughness = 0.38;
  const gPipe = cyl(0.016, 0.016, 1.7, pipeMat, 12);
  gatherPipe.add(gPipe);
  const gobMat = new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff6a10, emissiveIntensity: 2.6, roughness: 0.3 });
  const gatherGob = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), gobMat);
  gatherPipe.add(gatherGob);
  gatherPipe.rotation.z = 0.32;

  // =========================================================================
  // MOULD (step 2): blowpipe + gob that inflates into the shell, neck-up
  const mould = new THREE.Group();
  root.add(mould);
  const MOULD_BASE_Y = TOP + 0.04;
  const mouldPlate = beveledBox(1.3, 0.04, 1.2, darkSteel, 0.012);
  mouldPlate.position.set(0, TOP + 0.02, -0.05);
  mould.add(mouldPlate);
  // the blown glass lives in a neck-up frame: bulb-local y maps downward
  const blowFrame = new THREE.Group();
  blowFrame.position.set(0, MOULD_BASE_Y + TIP_Y + 0.03, 0);
  blowFrame.rotation.z = Math.PI;
  mould.add(blowFrame);
  const MOULD_GAP = 0.03;
  const outerR = () => BULB_R + 0.12; // a cast-iron cylinder, bulb-shaped cavity
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x3d4148, metalness: 0.45, roughness: 0.62, side: THREE.DoubleSide });
  const cavityMat = new THREE.MeshStandardMaterial({ color: 0x23262b, metalness: 0.3, roughness: 0.75, side: THREE.BackSide });
  const halves = [];
  const mouldYs = resampleProfile(bulbR, NECK_Y0 + 0.02, TIP_Y, 60).map(([, y]) => y);
  mouldYs.push(TIP_Y + MOULD_GAP);
  for (const s of [1, -1]) {
    const hinge = new THREE.Group(); // pivot on the BACK edge (z = -RMAX)
    hinge.position.set(0, 0, -(BULB_R + 0.12));
    blowFrame.add(hinge);
    const half = new THREE.Group();
    half.position.set(0, 0, BULB_R + 0.12);
    hinge.add(half);
    const phiStart = s > 0 ? 0 : Math.PI;
    const outer = new THREE.Mesh(
      new THREE.LatheGeometry(mouldYs.map((y) => new THREE.Vector2(outerR(y), y)), 32, phiStart, Math.PI),
      ironMat,
    );
    const cavity = new THREE.Mesh(
      new THREE.LatheGeometry(mouldYs.map((y) => new THREE.Vector2(bulbR(Math.min(y, TIP_Y)) + 0.004, Math.min(y, TIP_Y))), 32, phiStart, Math.PI),
      cavityMat,
    );
    outer.castShadow = true;
    half.add(outer, cavity);
    // the flat cut faces in the yz plane: strips between cavity and outer wall
    const pos = [];
    const idx = [];
    mouldYs.forEach((y, i) => {
      const ri = bulbR(Math.min(y, TIP_Y)) + 0.004;
      const ro = outerR(y);
      pos.push(0, y, ri, 0, y, ro, 0, y, -ri, 0, y, -ro);
      if (i > 0) {
        const a = (i - 1) * 4;
        const b = i * 4;
        idx.push(a, b, a + 1, b, b + 1, a + 1, a + 2, a + 3, b + 2, b + 2, a + 3, b + 3);
      }
    });
    // a closing cap across the dome end
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    fg.setIndex(idx);
    fg.computeVertexNormals();
    const face = new THREE.Mesh(fg, ironMat);
    half.add(face);
    // annular caps at both ends so the wall reads solid, not a hollow shell
    for (const y of [mouldYs[0], mouldYs[mouldYs.length - 1]]) {
      const ri = bulbR(Math.min(y, TIP_Y)) + 0.004;
      const cap = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.001, ri), outerR(y), 32, 1, phiStart - Math.PI / 2, Math.PI), ironMat);
      cap.rotation.x = -Math.PI / 2;
      cap.position.y = y;
      half.add(cap);
    }
    // parting-line flanges along the cut edge + a clamp lug: reads "two-part"
    const lipMat = new THREE.MeshStandardMaterial({ color: 0x5b616b, metalness: 0.45, roughness: 0.5 });
    const H = mouldYs[mouldYs.length - 1] - mouldYs[0];
    for (const zs of [1, -1]) {
      const lip = beveledBox(0.05, H, 0.07, lipMat, 0.012);
      lip.position.set(s * 0.026, mouldYs[0] + H / 2, zs * (BULB_R + 0.12 + 0.03));
      half.add(lip);
    }
    const lug = beveledBox(0.07, 0.1, 0.09, lipMat, 0.015);
    lug.position.set(s * 0.06, mouldYs[0] + H * 0.45, BULB_R + 0.2);
    half.add(lug);
    halves.push({ hinge, s, half });
  }
  // blowpipe + the hot glass (morphs gob -> shell)
  const blowRig = new THREE.Group();
  blowFrame.add(blowRig);
  const bPipe = cyl(0.016, 0.016, 1.7, pipeMat, 12);
  bPipe.rotation.z = Math.PI;
  bPipe.position.y = NECK_Y0 + 0.02;
  blowRig.add(bPipe);
  const mouthpiece = cyl(0.03, 0.022, 0.08, materials.polymer(0x5b3a22), 12);
  mouthpiece.rotation.z = Math.PI;
  mouthpiece.position.y = NECK_Y0 - 1.62;
  blowRig.add(mouthpiece);
  const puffMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9fd0ff, emissiveIntensity: 1.2, transparent: true, opacity: 0, depthWrite: false });
  const puff = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.01, 8, 20), puffMat);
  puff.rotation.x = Math.PI / 2;
  blowRig.add(puff);
  const gobProfile = bulbProfile.map(([, y]) => {
    if (y <= NECK_Y1) return [0.085, y];
    const R = 0.21;
    const yy = NECK_Y1 + (y - NECK_Y1) * ((2 * R) / (TIP_Y - NECK_Y1));
    const yc = NECK_Y1 + R;
    let r = Math.sqrt(Math.max(0, R * R - (yy - yc) * (yy - yc)));
    if (yy < yc) r = Math.max(r, 0.085);
    return [r, yy];
  });
  gobProfile[gobProfile.length - 1][0] = 0;
  const hotGeo = new THREE.LatheGeometry(gobProfile.map(([r, y]) => new THREE.Vector2(r, y)), 64);
  const shellGeo = new THREE.LatheGeometry(bulbProfile.map(([r, y]) => new THREE.Vector2(r, y)), 64);
  hotGeo.computeVertexNormals();
  shellGeo.computeVertexNormals();
  hotGeo.morphAttributes.position = [shellGeo.attributes.position];
  hotGeo.morphAttributes.normal = [shellGeo.attributes.normal];
  const hotMat = new THREE.MeshStandardMaterial({
    color: 0xffa040,
    emissive: 0xff6a10,
    emissiveIntensity: 2.6,
    roughness: 0.12,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const hotGlass = new THREE.Mesh(hotGeo, hotMat);
  hotGlass.frustumCulled = false;
  hotGlass.updateMorphTargets();
  hotGlass.renderOrder = 3;
  blowRig.add(hotGlass);
  labels.add('blow', hotGlass, 'Molten glass', [0.2, 0.9, 0.2], 20, 56);
  labels.add('blow', halves[0].half, 'Two-part mould', [0.06, 0.5, BULB_R + 0.25], -20, 64);
  const blowLabel = new THREE.Object3D();
  blowLabel.position.set(0, -0.55, 0);
  blowRig.add(blowLabel);
  labels.add('blow', blowLabel, 'Blowpipe', [0, 0, 0], 15, 50);
  const _cool = new THREE.Color();
  const _orange = new THREE.Color(0xffa040);
  const _clear = new THREE.Color(0xf2f7ff);

  // =========================================================================
  // TUNGSTEN DEMO (step 3): spool -> straight wire -> coil -> coiled coil
  const wireDemo = new THREE.Group();
  root.add(wireDemo);
  const W_Y = TOP + 0.44;
  const W_Z = 0.1;
  const X0 = -1.0;
  const L0 = 1.75;
  const spoolWood = materials.wood(0xc08a58);
  const spool = new THREE.Group();
  spool.position.set(X0, TOP + 0.25, W_Z);
  wireDemo.add(spool);
  for (const z of [-0.09, 0.09]) {
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.025, 40), spoolWood);
    fl.rotation.x = Math.PI / 2;
    fl.position.z = z;
    fl.castShadow = true;
    spool.add(fl);
  }
  const wound = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.155, 40), new THREE.MeshStandardMaterial({ color: 0x6d7076, metalness: 0.8, roughness: 0.4 }));
  wound.rotation.x = Math.PI / 2;
  spool.add(wound);
  const spoolStand = beveledBox(0.22, 0.03, 0.3, darkSteel, 0.01);
  spoolStand.position.set(X0, TOP + 0.015, W_Z);
  wireDemo.add(spoolStand);
  for (const z of [-0.125, 0.125]) {
    const cheek = beveledBox(0.06, 0.25, 0.02, darkSteel, 0.006);
    cheek.position.set(X0, TOP + 0.14, W_Z + z);
    wireDemo.add(cheek);
  }
  const N1 = 60;
  const SEG = N1 * 18;
  const RAD = 6;
  const R1 = 0.03;
  const straightCurve = new FnCurve((s, v) => v.set(X0 + s * L0, W_Y, W_Z));
  const coil1Curve = new FnCurve((s, v) => {
    const ph = TAU * N1 * s;
    return v.set(X0 + s * 1.0, W_Y + R1 * Math.cos(ph) - R1, W_Z + R1 * Math.sin(ph));
  });
  const L2C = 0.5;
  const R2 = 0.085;
  const N2 = 6;
  const _A = new THREE.Vector3();
  const _T = new THREE.Vector3();
  const _R = new THREE.Vector3();
  const _B = new THREE.Vector3();
  const coil2Curve = new FnCurve((s, v) => {
    const ps = TAU * N2 * s;
    _A.set(X0 + s * L2C, W_Y + R2 * Math.cos(ps) - R2, W_Z + R2 * Math.sin(ps));
    _T.set(L2C, -R2 * TAU * N2 * Math.sin(ps), R2 * TAU * N2 * Math.cos(ps)).normalize();
    _R.set(0, Math.cos(ps), Math.sin(ps));
    _B.crossVectors(_T, _R);
    const ph = TAU * N1 * s;
    return v.copy(_A).addScaledVector(_R, 0.028 * Math.cos(ph)).addScaledVector(_B, 0.028 * Math.sin(ph));
  });
  const wGeo = new THREE.TubeGeometry(straightCurve, SEG, 0.006, RAD, false);
  const c1Geo = new THREE.TubeGeometry(coil1Curve, SEG, 0.006, RAD, false);
  const c2Geo = new THREE.TubeGeometry(coil2Curve, SEG, 0.006, RAD, false);
  wGeo.morphAttributes.position = [c1Geo.attributes.position, c2Geo.attributes.position];
  wGeo.morphAttributes.normal = [c1Geo.attributes.normal, c2Geo.attributes.normal];
  const tungMat = new THREE.MeshStandardMaterial({ color: 0x9a9da3, metalness: 0.85, roughness: 0.3 });
  const tWire = new THREE.Mesh(wGeo, tungMat);
  tWire.frustumCulled = false;
  tWire.castShadow = true;
  tWire.updateMorphTargets();
  wireDemo.add(tWire);
  const INDEX_PER_SEG = RAD * 6;
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.45, metalness: 0.0 });
  const hairPts = [];
  for (let i = 0; i <= 20; i++) {
    const x = -0.42 + (i / 20) * 0.98;
    hairPts.push([x, W_Y + 0.004 * Math.sin(i * 0.9), W_Z + 0.075 + 0.006 * Math.sin(i * 0.55)]);
  }
  const hair = wire(hairPts, 0.009, hairMat, 120, 8);
  wireDemo.add(hair);
  for (const x of [-0.34, 0.46]) {
    const pin = cyl(0.006, 0.006, W_Y - TOP - 0.008, darkSteel, 8);
    pin.position.set(x, TOP, W_Z + 0.075);
    const pinHead = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), darkSteel);
    pinHead.position.set(x, TOP + 0.004, W_Z + 0.075);
    wireDemo.add(pin, pinHead);
  }
  const wireAnchor = new THREE.Object3D();
  wireAnchor.position.set(X0 + 0.32, W_Y + 0.005, W_Z);
  wireDemo.add(wireAnchor);
  labels.add('wire', wireAnchor, 'Tungsten: 0.046 mm', [0, 0, 0], 75, 70);
  const hairAnchor = new THREE.Object3D();
  hairAnchor.position.set(0.3, W_Y, W_Z + 0.075);
  wireDemo.add(hairAnchor);
  labels.add('wire', hairAnchor, 'A human hair', [0, 0, 0], -30, 56);
  labels.add('wire', spool, '580 mm of wire', [0.05, 0.21, 0.09], 62, 72);

  // =========================================================================
  // TEMPERATURE GAUGE (step 9)
  const gauge = new THREE.Group();
  gauge.position.set(0.8, TOP, 0.12);
  gauge.rotation.y = -0.45;
  root.add(gauge);
  const G0 = 0.14;
  const G_PER = 1.38 / 3600;
  const board = beveledBox(0.2, 1.62, 0.04, blackPoly, 0.02);
  board.position.set(0, 0.06 + 0.81, -0.03);
  const gFoot = beveledBox(0.34, 0.05, 0.22, blackPoly, 0.015);
  gFoot.position.set(0, 0.025, -0.02);
  gauge.add(board, gFoot);
  const gTube = cyl(0.032, 0.032, 1.46, glassMat, 20);
  gTube.position.y = G0 - 0.02;
  gauge.add(gTube);
  const tickMat = new THREE.MeshStandardMaterial({ color: 0xd8dbe0, roughness: 0.5 });
  for (let t = 0; t <= 3500; t += 500) {
    const tick = beveledBox(t % 1000 === 0 ? 0.07 : 0.045, 0.008, 0.006, tickMat, 0.002);
    tick.position.set(-0.06, G0 + t * G_PER, 0.0);
    gauge.add(tick);
  }
  const markMat = new THREE.MeshStandardMaterial({ color: 0x9fe6ff, emissive: 0x5cc8ff, emissiveIntensity: 1.4 });
  const mark = beveledBox(0.17, 0.014, 0.012, markMat, 0.004);
  mark.position.set(0, G0 + 3422 * G_PER, 0.02);
  gauge.add(mark);
  const fillMat = new THREE.MeshStandardMaterial({ color: 0xffb060, emissive: 0xff6a20, emissiveIntensity: 1.9, roughness: 0.4 });
  const fill = cyl(0.022, 0.022, 1, fillMat, 16);
  fill.position.y = G0;
  gauge.add(fill);
  const fillTop = new THREE.Object3D();
  gauge.add(fillTop);
  labels.add('tmelt', mark, 'Tungsten melts: 3,422 °C', [0.08, 0, 0], 15, 46);
  labels.add('tmelt', fillTop, 'Filament: 2,000 °C+', [0.03, 0, 0], -20, 56);

  // =========================================================================
  // HEAT vs LIGHT (step 10): 2 yellow rays among 46 red heat waves (4% light)
  const heat = new THREE.Group();
  heat.position.set(0, SOCKET_ORIGIN.y + 1.07, 0);
  root.add(heat);
  const waveGeo = new THREE.TubeGeometry(
    new FnCurve((t, v) => v.set(t * 0.26, 0.022 * Math.sin(TAU * 2.5 * t), 0)),
    48,
    0.0065,
    6,
    false,
  );
  const rayGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.3, 10);
  rayGeo.rotateZ(-Math.PI / 2);
  rayGeo.translate(0.15, 0, 0);
  const rayTipGeo = new THREE.ConeGeometry(0.024, 0.06, 12);
  rayTipGeo.rotateZ(-Math.PI / 2);
  rayTipGeo.translate(0.33, 0, 0);
  const emitters = [];
  const N_EMIT = 48;
  const yellowDirs = [new THREE.Vector3(0.62, 0.32, 0.72).normalize(), new THREE.Vector3(0.9, 0.42, -0.1).normalize()];
  let yi = 0;
  for (let i = 0; i < N_EMIT; i++) {
    let d;
    const isLight = i === 7 || i === 31;
    if (isLight) d = yellowDirs[yi++].clone();
    else {
      const y = -0.25 + 1.15 * ((i + 0.5) / N_EMIT);
      const r = Math.sqrt(Math.max(0, 1 - Math.min(0.97, y) ** 2));
      const a = i * 2.39996;
      d = new THREE.Vector3(Math.cos(a) * r, Math.min(0.97, y), Math.sin(a) * r).normalize();
    }
    const mat = new THREE.MeshStandardMaterial({
      color: isLight ? 0xffe680 : 0xff4a2a,
      emissive: isLight ? 0xffd040 : 0xff2a10,
      emissiveIntensity: isLight ? 2.5 : 1.6,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const g = new THREE.Group();
    if (isLight) g.add(new THREE.Mesh(rayGeo, mat), new THREE.Mesh(rayTipGeo, mat));
    else g.add(new THREE.Mesh(waveGeo, mat));
    g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d);
    if (!isLight) g.rotateX(i * 0.7);
    heat.add(g);
    emitters.push({ g, d, mat, isLight, off: (i * 0.6180339) % 1 });
  }
  const lightAnchor = new THREE.Object3D();
  lightAnchor.position.copy(yellowDirs[0]).multiplyScalar(0.78);
  heat.add(lightAnchor);
  const heatAnchor = new THREE.Object3D();
  heatAnchor.position.set(0.3, 0.12, 0.28); // on the glass, clear of the worker
  heat.add(heatAnchor);
  labels.add('heat', lightAnchor, 'Light: under 5%', [0, 0, 0], 30, 50);
  labels.add('heat', heatAnchor, 'Heat: the rest', [0, 0, 0], -20, 56);

  // =========================================================================
  // POSES
  const _v = new THREE.Vector3();
  const _v2 = new THREE.Vector3();

  function placeWorker(x, z, yaw) {
    worker.group.position.set(x, TOP, z);
    worker.group.rotation.set(0, yaw, 0);
  }

  function placeBulb(mode) {
    bulb.position.copy(mode === 'rig' ? RIG_ORIGIN : SOCKET_ORIGIN);
  }

  function hideDots() {
    for (const d of airDots) d.visible = false;
    for (const d of argonDots) d.visible = false;
  }

  // -- the shovel swing (step 0) -------------------------------------------
  function shovelPose(u) {
    worker.reset();
    worker.shovel.visible = true;
    const dip = win(u, 0.06, 0.2) * (1 - win(u, 0.24, 0.34));
    const lift = win(u, 0.3, 0.52) * (1 - win(u, 0.62, 0.92));
    const flick = win(u, 0.5, 0.56) * (1 - win(u, 0.62, 0.74));
    const fwd = 0.62 - 0.12 * dip + 1.15 * lift;
    worker.torso.rotation.x = 0.28 * dip + 0.08 * lift;
    worker.legs.L.hip.rotation.x = -0.35 * dip;
    worker.legs.R.hip.rotation.x = -0.35 * dip;
    worker.legs.L.knee.rotation.x = 0.6 * dip;
    worker.legs.R.knee.rotation.x = 0.6 * dip;
    worker.pelvis.position.y = 0.3 - 0.04 * dip;
    worker.arm('R', fwd, 0.18, 0.12 + 0.25 * flick);
    worker.shovel.rotation.set(0.25 - 0.9 * flick, 0, 0);
    // the L hand grips the handle partway down
    worker.group.updateMatrixWorld(true);
    _v.set(0, -0.05, 0);
    worker.shovel.localToWorld(_v);
    worker.reach('L', _v, [0.4, -1, -0.4]);
    worker.head.rotation.set(0.15 * dip - 0.1 * lift, 0, 0);
  }

  // -- the walk-and-pull (step 3): the hand holds the wire's free end -------
  const HAND_START = X0 + 0.2;
  const HAND_END = 0.38;
  function wirePose(u) {
    const pull = win(u, 0.03, 0.28);
    const back = win(u, 0.85, 1.0);
    const handX = HAND_START + (HAND_END - HAND_START) * (pull - back);
    // worker faces -x and walks backwards with the end, then walks home
    placeWorker(handX + 0.2, W_Z - 0.115, -Math.PI / 2);
    worker.reset();
    const walking = Math.sin(Math.PI * clamp01((u - 0.03) / 0.25)) * (u < 0.3 ? 1 : 0) + Math.sin(Math.PI * clamp01((u - 0.85) / 0.15)) * (u > 0.84 ? 1 : 0);
    worker.walk(u, 0.4 * walking, 15);
    const holding = u < 0.31;
    if (holding) {
      _v.set(handX, W_Y, W_Z);
      worker.reach('L', _v, [0.3, -1, -0.3]);
      worker.arm('R', 0.15, 0.12, 0.3);
      worker.torso.rotation.x = -0.08 * pull;
    } else {
      worker.idle(u, 0.4);
      worker.walk(u, 0.4 * walking, 15);
    }
    // wire: grows with the hand, coils, coils again, reels back in
    const m1 = win(u, 0.33, 0.44) * (1 - win(u, 0.5, 0.62));
    const m2 = win(u, 0.5, 0.62);
    tWire.morphTargetInfluences[0] = m1;
    tWire.morphTargetInfluences[1] = m2;
    const lenFrac = clamp01((handX - X0) / L0);
    const grab = win(u, 0.0, 0.03);
    const reel = 1 - back;
    const frac = u < 0.3 ? lenFrac * grab : reel;
    tWire.geometry.setDrawRange(0, Math.floor(frac * SEG) * INDEX_PER_SEG);
    // keep a positional trace of the morph for verify's motion hash
    tWire.position.y = 0.0001 * (m1 + 2 * m2);
    spool.rotation.z = -TAU * 2 * (pull - back);
  }

  function crucibleT(u) {
    return 20 + 1480 * win(u, 0.22, 0.58) * (1 - win(u, 0.9, 1.0));
  }

  function pose(key, u) {
    switch (key) {
      case 'sand': {
        shovelPose(u);
        // the shovelful rides the blade, then flies onto the pile
        const carry = u > 0.24 && u < 0.55;
        const fly = clamp01((u - 0.55) / 0.13);
        clump.visible = u > 0.24 && u < 0.72;
        if (carry) {
          worker.group.updateMatrixWorld(true);
          worker.bladeTip.getWorldPosition(_v);
          clump.position.copy(_v);
          clump.scale.set(1, 0.6, 1);
        } else if (u >= 0.55) {
          // release point = blade at u=0.55 (pose it, read it, restore)
          shovelPose(0.55);
          worker.group.updateMatrixWorld(true);
          worker.bladeTip.getWorldPosition(_v2);
          shovelPose(u);
          _v.set(PILE.x, PILE.y + PILE_H + 0.02, PILE.z);
          clump.position.lerpVectors(_v2, _v, fly);
          clump.position.y += 0.18 * Math.sin(Math.PI * fly);
          const sq = 1 - win(u, 0.67, 0.72);
          clump.scale.set(1 + 0.6 * fly, 0.6 * (1 - 0.5 * fly), 1 + 0.6 * fly).multiplyScalar(Math.max(0.01, sq));
        }
        setGlow(0.92 + 0.02 * Math.sin(TAU * 5 * u));
        break;
      }
      case 'melt': {
        worker.idle(u, -0.3);
        const pour = win(u, 0.02, 0.06) * (1 - win(u, 0.3, 0.34));
        gates.forEach((g, i) => (g.rotation.z = -1.2 * pour * (1 - 0.1 * i)));
        streams.forEach((grains, i) => {
          grains.forEach((d) => {
            const ph = (u * 7 + d.userData.off) % 1;
            const top = -0.02;
            const fillY = CRU_Y + 0.065 + 0.04 - SPOUT_Y;
            d.position.set(d.userData.jx, top + (fillY - top) * ph * ph, d.userData.jx * 0.5);
            d.visible = pour > 0.25 && u > 0.03 && u < 0.33;
          });
          void i;
        });
        const filled = win(u, 0.03, 0.33);
        const melted = win(u, 0.36, 0.64);
        const gathered = win(u, 0.78, 0.9);
        const level = (0.36 * filled - 0.05 * melted) * (1 - gathered);
        const h = 0.065 + level;
        const r = innerR(h);
        heap.visible = filled > 0.001 && melted < 0.999;
        heap.position.y = CRU_Y + h;
        heap.scale.set(r, (0.06 * filled + 0.0001) * (1 - melted), r);
        mixMat.opacity = 1 - melted;
        const T = crucibleT(u);
        const hot = clamp01((T - 20) / 1480);
        mixMat.emissive.setRGB(0.9 * hot, 0.25 * hot, 0.02 * hot);
        liquid.visible = melted > 0.001 && level > 0.004;
        liquid.position.y = CRU_Y + h + 0.002;
        liquid.scale.setScalar(r);
        liquidMat.opacity = melted;
        clayMat.emissive.setRGB(0.62 * hot, 0.1 * hot, 0.0);
        burnerFlames.forEach((f, i) => {
          f.position.y = TOP + 0.075 + 0.006 * Math.sin(TAU * (5 * u + i * 0.37));
        });
        // the gather: pipe dips in, takes the melt as a gob, lifts away
        const dip = win(u, 0.7, 0.78);
        const rise = win(u, 0.88, 1.0);
        gatherPipe.visible = u > 0.66;
        gatherPipe.position.set(0.12 + 0.6 * rise, CRU_Y + 0.12 + 1.4 * (1 - dip) + 1.6 * rise, 0.02);
        gatherGob.scale.setScalar(Math.max(0.001, 0.1 * gathered));
        gatherGob.visible = gathered > 0.01;
        break;
      }
      case 'blow': {
        worker.idle(u, -0.5);
        const down = win(u, 0.0, 0.13);
        const close = win(u, 0.13, 0.23) * (1 - win(u, 0.4, 0.5));
        const blow = win(u, 0.24, 0.4);
        const cool = win(u, 0.5, 0.78);
        const lift = win(u, 0.8, 1.0);
        // neck-up frame: +y local is DOWN in the world, so lifting is -y
        blowRig.position.y = -2.6 * (1 - down) - 2.6 * lift;
        for (const { hinge, s } of halves) hinge.rotation.y = s * 1.25 * (1 - close);
        hotGlass.morphTargetInfluences[0] = blow;
        hotGlass.visible = true;
        _cool.copy(_orange).lerp(_clear, cool);
        hotMat.color.copy(_cool);
        hotMat.emissive.setRGB(1 * (1 - cool), 0.42 * (1 - cool), 0.06 * (1 - cool));
        hotMat.emissiveIntensity = 2.6 * (1 - cool);
        hotMat.opacity = 0.95 - 0.78 * cool;
        hotMat.roughness = 0.12 - 0.07 * cool;
        // the puff of breath travels down the pipe while blowing
        const pp = clamp01((u - 0.24) / 0.16);
        puff.position.y = NECK_Y0 - 1.5 + 1.45 * pp;
        puffMat.opacity = Math.sin(Math.PI * pp) * (u > 0.24 && u < 0.4 ? 0.9 : 0);
        break;
      }
      case 'wire':
        wirePose(u);
        break;
      case 'stem': {
        worker.idle(u, -0.4);
        const up = win(u, 0.0, 0.14) * (1 - win(u, 0.86, 1.0));
        const coil = win(u, 0.1, 0.26) * (1 - win(u, 0.8, 0.92));
        const off = MOUNT_DOWN - 0.25 * (1 - up);
        mount.position.y = off;
        filamentGroup.position.y = 0.55 * (1 - coil);
        filamentGroup.visible = coil > 0.001;
        setSpindle(RIG_ORIGIN.y + 0.1 + off, true);
        setTube(TUBE_LONG, 0);
        setGlow(0);
        break;
      }
      case 'seal': {
        worker.idle(u, -0.4);
        const inn = win(u, 0.04, 0.26) * (1 - win(u, 0.86, 1.0));
        const off = MOUNT_DOWN * (1 - inn);
        mount.position.y = off;
        filamentGroup.position.y = 0;
        setSpindle(RIG_ORIGIN.y + 0.1 + off, true);
        const fire = win(u, 0.26, 0.32) * (1 - win(u, 0.7, 0.8));
        flame.visible = true;
        jetMat.opacity = 0.75 * fire;
        jets.forEach((j, i) => {
          j.scale.y = 0.8 + 0.25 * Math.sin(TAU * (9 * u + i * 0.31));
        });
        const fused = win(u, 0.3, 0.55) * (1 - win(u, 0.78, 0.9));
        seamMat.opacity = 0.9 * fused;
        seamMat.emissiveIntensity = 2.8 * fused;
        airDots.forEach((d) => {
          d.visible = true;
          jostle(d, u, d.position);
        });
        airMat.opacity = 1;
        break;
      }
      case 'argon': {
        worker.idle(u, -0.2);
        mount.position.y = 0;
        filamentGroup.position.y = 0;
        // blue air out (0.05-0.4), grey argon in (0.42-0.72), tip-off
        // (0.76-0.86), then the scene resets to air (0.9-1.0)
        const reset = win(u, 0.9, 1.0);
        airDots.forEach((d, i) => {
          const t0 = 0.05 + 0.28 * ((i * 0.53) % 1);
          const k = clamp01((u - t0) / 0.1);
          jostle(d, u, _v);
          if (k <= 0) d.position.copy(_v);
          else if (k < 0.5) d.position.lerpVectors(_v, TUBE_ENTRY, k / 0.5);
          else if (k < 0.75) d.position.lerpVectors(TUBE_ENTRY, TUBE_MOUTH, (k - 0.5) / 0.25);
          else d.position.set(0, TUBE_MOUTH.y + (TUBE_LONG - TUBE_MOUTH.y) * ((k - 0.75) / 0.25), 0);
          const gone = k >= 1;
          d.visible = !gone || reset > 0;
          if (gone && reset > 0) d.position.copy(_v);
        });
        argonDots.forEach((d, i) => {
          const t0 = 0.42 + 0.22 * ((i * 0.61) % 1);
          const k = clamp01((u - t0) / 0.1);
          jostle(d, u, _v);
          if (k >= 1) d.position.copy(_v);
          else if (k > 0.5) d.position.lerpVectors(TUBE_ENTRY, _v, (k - 0.5) / 0.5);
          else if (k > 0.25) d.position.lerpVectors(TUBE_MOUTH, TUBE_ENTRY, (k - 0.25) / 0.25);
          else d.position.set(0, TUBE_LONG + (TUBE_MOUTH.y - TUBE_LONG) * (k / 0.25), 0);
          d.visible = k > 0;
        });
        // crossfade at the seam: argon fades out, air fades back in
        airMat.opacity = u > 0.9 ? reset : 1;
        argonMat.opacity = 1 - reset;
        const pinch = win(u, 0.76, 0.86) * (1 - reset);
        const heatT = win(u, 0.72, 0.78) * (1 - win(u, 0.84, 0.9));
        setTube(TUBE_LONG + (TUBE_TIPPED - TUBE_LONG) * pinch, heatT);
        hoseGroup.position.y = -0.1 * pinch;
        needle.rotation.z = 1.1 - 2.2 * win(u, 0.05, 0.4) + 1.6 * win(u, 0.42, 0.72) - 0.5 * reset;
        break;
      }
      case 'base': {
        worker.idle(u, -0.3);
        mount.position.y = 0;
        const up = win(u, 0.04, 0.28) * (1 - win(u, 0.86, 1.0));
        base.position.y = -0.65 * (1 - up);
        const by = RIG_ORIGIN.y + base.position.y;
        baseRod.visible = true;
        baseRod.position.set(0, TOP, 0);
        baseRod.scale.y = Math.max(0.001, by - TOP);
        const flash = win(u, 0.28, 0.32) * (1 - win(u, 0.36, 0.5));
        flashMat.opacity = 0.9 * flash;
        flashMat.emissiveIntensity = 3 * flash;
        break;
      }
      case 'glow': {
        // reach, flip, glow red -> orange -> white, shield the eyes, switch off
        const on = win(u, 0.1, 0.16) * (1 - win(u, 0.84, 0.9));
        blade.rotation.z = SW_OPEN * (1 - on);
        sw.updateMatrixWorld(true);
        knob.getWorldPosition(_knob);
        placeWorker(SWITCH_POS.x + 0.07, SWITCH_POS.z - 0.21, 0);
        worker.reset();
        worker.torso.rotation.x = 0.32;
        const reaching = u < 0.2 || u > 0.8;
        const shield = win(u, 0.42, 0.52) * (1 - win(u, 0.78, 0.86));
        if (reaching) worker.reach('R', _knob, [0, -1, -0.8]);
        else worker.arm('R', 0.2, 0.15, 0.4);
        worker.arm('L', 0.1, 0.12, 0.2);
        if (shield > 0.001 && !reaching) {
          worker.group.updateMatrixWorld(true);
          _v.set(0, 0.11, 0.1);
          worker.head.localToWorld(_v);
          _v2.copy(_v);
          worker.reach('L', _v2, [0.6, -1, 0.2]);
          worker.arms.L.shoulder.quaternion.slerp(new THREE.Quaternion(), 1 - shield);
        }
        worker.head.rotation.set(-0.15 * shield, 0.3 * shield, 0);
        const g = 0.3 * win(u, 0.16, 0.24) + 0.25 * win(u, 0.24, 0.38) + 0.45 * win(u, 0.38, 0.56);
        setGlow(g * (1 - win(u, 0.84, 0.96)));
        break;
      }
      case 'tmelt': {
        worker.idle(u, 0.6);
        setGlow(0.97 + 0.03 * Math.sin(TAU * 7 * u));
        const rise = win(u, 0.04, 0.36) * (1 - win(u, 0.86, 1.0));
        const probe = 2300 + 250 * Math.sin(Math.PI * clamp01((u - 0.36) / 0.3)) * (u > 0.36 && u < 0.66 ? 1 : 0);
        const T = rise * probe;
        fill.scale.y = Math.max(0.001, T * G_PER);
        fillTop.position.set(0, G0 + T * G_PER, 0);
        break;
      }
      case 'heat': {
        // warm the hands at the bulb
        placeWorker(0.62, 0.12, -Math.PI / 2 - 0.15);
        worker.reset();
        const rub = Math.sin(TAU * 7 * u);
        _v.set(0.43 + 0.012 * rub, TOP + 0.45, 0.17);
        worker.reach('L', _v, [0.4, -1, -0.5]);
        _v.set(0.43 - 0.012 * rub, TOP + 0.44, 0.07);
        worker.reach('R', _v, [0.4, -1, -0.5]);
        worker.head.rotation.set(0.05, 0, 0);
        setGlow(0.96 + 0.03 * Math.sin(TAU * 5 * u));
        for (const e of emitters) {
          const ph = (u * 3 + e.off) % 1;
          e.g.position.copy(e.d).multiplyScalar(0.44 + 0.85 * ph);
          e.mat.opacity = Math.sin(Math.PI * ph) * (e.isLight ? 1 : 0.85);
        }
        break;
      }
    }
  }

  // =========================================================================
  // STEP PINNING — every toggle, every pose scalar
  function enter(key) {
    const lampOn = ['sand', 'glow', 'tmelt', 'heat'].includes(key);
    const inRig = ['stem', 'seal', 'argon', 'base'].includes(key);
    lamp.visible = lampOn;
    melt.visible = key === 'melt';
    mould.visible = key === 'blow';
    wireDemo.visible = key === 'wire';
    rig.visible = ['seal', 'argon', 'base'].includes(key);
    pump.visible = key === 'argon';
    gauge.visible = key === 'tmelt';
    heat.visible = key === 'heat';
    clump.visible = false;
    flame.visible = key === 'seal';
    baseRod.visible = key === 'base';
    setSpindle(TOP + 0.2, key === 'stem' || key === 'seal');
    hideDots();
    airMat.opacity = 1;
    argonMat.opacity = 1;
    flashMat.opacity = 0;
    seamMat.opacity = 0;
    tipGlowMat.opacity = 0;
    hoseGroup.position.y = 0;

    bulb.visible = lampOn || inRig;
    placeBulb(lampOn ? 'socket' : 'rig');
    envelope.visible = key !== 'stem';
    mount.visible = true;
    mount.position.y = 0;
    filamentGroup.visible = true;
    filamentGroup.position.y = 0;
    base.visible = lampOn || key === 'base';
    tailLong.visible = lampOn || key === 'base';
    tailShort.visible = !tailLong.visible;
    base.position.y = 0;
    setTube(['stem', 'seal', 'argon'].includes(key) ? TUBE_LONG : TUBE_TIPPED, 0);
    setGlow(0);
    blade.rotation.z = lampOn && key !== 'glow' ? 0 : SW_OPEN;

    // worker placement for the steps whose pose() doesn't move them
    const spots = {
      sand: [PILE.x - 0.16, PILE.z - 0.5, 0.31],
      melt: [0.62, -0.02, -1.0],
      blow: [0.95, -0.2, -1.1],
      wire: [HAND_START + 0.2, W_Z - 0.115, -Math.PI / 2],
      stem: [0.5, -0.45, -0.9],
      seal: [0.58, -0.42, -0.95],
      argon: [0.62, -0.88, -0.55], // behind the hose: clear of the tube, the pump and the label
      base: [0.72, -0.62, -0.9],
      glow: [SWITCH_POS.x + 0.07, SWITCH_POS.z - 0.21, 0],
      tmelt: [-0.72, -0.42, 0.75],
      heat: [0.62, 0.12, -Math.PI / 2 - 0.15],
    };
    placeWorker(...spots[key]);
    worker.reset();
    labels.setLabels(false);
    pose(key, 0);
    syncOcclusion();
  }

  // label-layout tests each mesh's OWN .visible, never its ancestors', so the
  // meshes of hidden station groups (crucible, mould, gauge...) would still
  // grey out the active step's callouts (memory: label-occlusion-hidden-groups)
  function syncOcclusion() {
    const walk = (o, shown) => {
      const vis = shown && o.visible;
      if (o.isMesh) o.userData.noOcclude = !vis;
      for (const c of o.children) walk(c, vis);
    };
    walk(root, true);
  }

  // In the 9:16 export the callouts carry the brief's big on-screen words
  // (1,500 °C, 3,422 °C, under 5%) but render at desktop CSS size — ~1.5% of
  // a 1080 px frame. Scale THIS explainer's pills and leaders only; the export
  // CSS is shared and other shorts' approved output must not move.
  if (isExportRender()) {
    for (const arr of Object.values(labels.sets)) {
      for (const c of arr) {
        const tx = c.element.querySelector('.callout-text');
        Object.assign(tx.style, { fontSize: '44px', fontWeight: '700', padding: '4px 14px 10px', borderBottomWidth: '3px' });
        c.element.dataset.baseLen = String(Number(c.element.dataset.baseLen) * 1.7);
      }
    }
  }

  enter('sand');

  return {
    enter,
    pose,
    setLabels: labels.setLabels,
    parts: { bulb, envelope, mount, filament, base, worker: worker.group, crucible, mould, tWire, pump, gauge, heat, blade },
  };
}
