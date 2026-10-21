import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { materials } from '../../framework/parts.js';
import { bladeRing } from '../../framework/geometry.js';
import { clamp01, smooth, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// The 2026 Tesla Roadster (reveal car, McGregor TX, Oct 15 2026) on a copy of
// the demo ramp: a pale deck with LED edges that rises through vertical and
// curls over into a ceiling, held up by a blue steel tower.
//
// SCALE: built in metres, then the whole scene is scaled by SCALE so the
// ~12 m ramp fits the stage's shadow/fog volume. Car-local frame: nose +x,
// up +y, z lateral, origin on the ground midway between the axles.
//   car 4.36 L × 2.0 W × 1.06 H · wheelbase 2.8 · tyre Ø0.69 (side-profile
//   ratios read off reveal photos: overhangs 0.84 front / 0.72 rear,
//   roof peak ~64% back from the nose, chopped Kamm tail)
//   four rear fans Ø0.34 under four brass thruster nozzles, full-width tail bar
//   sealed floor x ±1.0 × z ±0.95 ≈ 3.8 m² between the wheels
// Ramp profile (arc length s, ramp-space XY, deck 3 m wide):
//   A flat run-in   s <= 0          (x = s, y = 0)
//   B arc R 5.0     0 .. 7.854      up to vertical at x = 5
//   C vertical      .. 8.854        1 m straight
//   D arc R 5.0     .. 16.708       over the top to inverted at y = 11
//   E ceiling       .. 22.208       heading -x
// R 5 m is the tightest bend this car's 0.84 m front overhang clears.
//
// ONE pose function: set({...}) — see `state` below. The timelines own the
// cumulative angles (wheel, fan, flow) so every lap closes on whole turns.

export const SCALE = 0.32;
const R1 = 5.0;
const HC = 1.0;
const R2 = 5.0;
const LB = (Math.PI / 2) * R1;
const S_B = 0;
const S_C = S_B + LB;
const S_D = S_C + HC;
const S_E = S_D + (Math.PI / 2) * R2;
const LEN_E = 5.5;
const S_END = S_E + LEN_E;
const S_START = -12;
const DECK_W = 3.0;
const DECK_T = 0.3;

export const S0 = -6.5; // parked at the start line
export const S_WALL = S_C + HC / 2; // centred on the vertical straight
export const S_HANG = S_E + 2.7; // hanging from the ceiling
export const X_LAND = -2.8; // touchdown point after the drop

const WHEEL_R = 0.345;
const AXLE = 1.4;
const TRACK = 0.84;
const CG_Y = 0.45;

// ---- ramp centreline --------------------------------------------------------
// point + tangent angle at arc length s (extends linearly past both ends)
export function rampAt(s, out = { x: 0, y: 0, th: 0 }) {
  if (s <= S_B) {
    out.x = s;
    out.y = 0;
    out.th = 0;
  } else if (s <= S_C) {
    const a = (s - S_B) / R1; // 0..pi/2
    out.x = R1 * Math.sin(a);
    out.y = R1 - R1 * Math.cos(a);
    out.th = a;
  } else if (s <= S_D) {
    out.x = R1;
    out.y = R1 + (s - S_C);
    out.th = Math.PI / 2;
  } else if (s <= S_E) {
    const a = (s - S_D) / R2; // 0..pi/2
    out.x = R1 - R2 + R2 * Math.cos(a);
    out.y = R1 + HC + R2 * Math.sin(a);
    out.th = Math.PI / 2 + a;
  } else {
    out.x = R1 - R2 - (s - S_E);
    out.y = R1 + HC + R2;
    out.th = Math.PI;
  }
  return out;
}

// ---- body loft ---------------------------------------------------------------
// Faceted, flat-shaded loft along x. Each station is a half section from the
// floor centre round to the roof centre; it is mirrored to a closed ring.
//   [x, yFloor, z1,y1 (tub/lower), z2,y2 (rocker), z3,y3 (beltline),
//    z4,y4 (top edge), yTop]
// Wheel arches are cut by raising y1/y2 at the stations around each axle.
const ST = [
  [2.24, 0.34, 0.5, 0.34, 0.7, 0.38, 0.7, 0.44, 0.5, 0.47, 0.46],
  [2.12, 0.24, 0.6, 0.24, 0.9, 0.3, 0.92, 0.52, 0.74, 0.6, 0.56],
  [1.86, 0.15, 0.62, 0.15, 0.97, 0.21, 0.99, 0.66, 0.8, 0.8, 0.62],
  [1.7, 0.13, 0.62, 0.57, 0.99, 0.57, 1.0, 0.74, 0.82, 0.86, 0.64],
  [1.55, 0.12, 0.62, 0.72, 1.0, 0.72, 1.0, 0.82, 0.83, 0.9, 0.65],
  [1.4, 0.12, 0.62, 0.77, 1.0, 0.77, 1.0, 0.86, 0.84, 0.92, 0.66],
  [1.25, 0.12, 0.62, 0.72, 1.0, 0.72, 1.0, 0.82, 0.84, 0.9, 0.69],
  [1.1, 0.11, 0.62, 0.57, 0.99, 0.57, 1.0, 0.74, 0.84, 0.87, 0.72],
  [0.94, 0.1, 0.62, 0.1, 0.98, 0.2, 0.99, 0.68, 0.84, 0.84, 0.76],
  [0.5, 0.1, 0.62, 0.1, 0.97, 0.21, 0.99, 0.69, 0.74, 0.95, 0.95],
  [-0.4, 0.1, 0.62, 0.1, 0.97, 0.21, 0.99, 0.71, 0.66, 1.03, 1.06],
  [-0.94, 0.1, 0.62, 0.1, 1.0, 0.22, 1.0, 0.75, 0.62, 0.98, 1.0],
  [-1.1, 0.11, 0.62, 0.57, 1.02, 0.57, 1.02, 0.78, 0.66, 0.93, 0.95],
  [-1.25, 0.12, 0.62, 0.72, 1.02, 0.72, 1.02, 0.84, 0.7, 0.9, 0.9],
  [-1.4, 0.12, 0.62, 0.77, 1.02, 0.77, 1.02, 0.88, 0.72, 0.88, 0.88],
  [-1.55, 0.13, 0.62, 0.72, 1.01, 0.72, 1.01, 0.85, 0.74, 0.87, 0.86],
  [-1.7, 0.14, 0.62, 0.57, 1.0, 0.57, 1.0, 0.82, 0.76, 0.86, 0.85],
  [-1.86, 0.19, 0.62, 0.19, 0.98, 0.27, 0.99, 0.8, 0.78, 0.84, 0.84],
  [-2.12, 0.28, 0.6, 0.28, 0.95, 0.34, 0.96, 0.78, 0.8, 0.82, 0.82],
];
const GLASS_TOP = [-0.94, 1.12]; // canopy over windscreen + roof
const GLASS_SIDE = [-0.9, 0.86]; // side windows

function halfSection(r) {
  const [, yb, z1, y1, z2, y2, z3, y3, z4, y4, y5] = r;
  return [
    [0, yb],
    [0.5, yb],
    [z1, y1],
    [z2, y2],
    [z3, y3],
    [z4, y4],
    [0, y5],
  ];
}

// segment k (between half points k and k+1) → material slot
// 0 body · 1 glass · 2 dark band · 3 floor
function segSlot(k, x) {
  if (k <= 1) return 3;
  if (k === 2) return 2;
  if (k === 4) return x > GLASS_SIDE[0] && x < GLASS_SIDE[1] ? 1 : 0;
  if (k === 5) return x > GLASS_TOP[0] && x < GLASS_TOP[1] ? 1 : 0;
  return 0;
}

function bodyGeometry() {
  // ring: half points 0..6 on +z, then 5..1 mirrored on -z (12 verts)
  const ringOf = (r) => {
    const h = halfSection(r);
    const pts = h.map(([z, y]) => [z, y]);
    for (let k = 5; k >= 1; k--) pts.push([-h[k][0], h[k][1]]);
    return pts;
  };
  // which half-segment each ring edge belongs to
  const edgeSeg = [0, 1, 2, 3, 4, 5, 5, 4, 3, 2, 1, 0];
  const pos = [];
  const groups = [[], [], [], []];
  const rings = ST.map(ringOf);
  const n = rings[0].length;
  const quad = (a, b, c, d, slot) => {
    // flat facets: own vertices per quad so normals stay crisp
    const base = pos.length / 3;
    for (const p of [a, b, c, d]) pos.push(...p);
    groups[slot].push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  };
  for (let i = 0; i < ST.length - 1; i++) {
    const xa = ST[i][0];
    const xb = ST[i + 1][0];
    const xm = (xa + xb) / 2;
    for (let j = 0; j < n; j++) {
      const j2 = (j + 1) % n;
      const A = [xa, rings[i][j][1], rings[i][j][0]];
      const B = [xa, rings[i][j2][1], rings[i][j2][0]];
      const C = [xb, rings[i + 1][j][1], rings[i + 1][j][0]];
      const D = [xb, rings[i + 1][j2][1], rings[i + 1][j2][0]];
      quad(A, B, C, D, segSlot(edgeSeg[j], xm));
    }
  }
  // nose cap (tail is left open for the fascia)
  {
    const r = rings[0];
    const x = ST[0][0];
    const cy = r.reduce((a, p) => a + p[1], 0) / n;
    const base = pos.length / 3;
    pos.push(x + 0.02, cy, 0);
    for (const p of r) pos.push(x, p[1], p[0]);
    for (let j = 0; j < n; j++) groups[0].push(base, base + 1 + ((j + 1) % n), base + 1 + j);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const idx = [];
  groups.forEach((g, slot) => {
    geo.addGroup(idx.length, g.length, slot);
    idx.push(...g);
  });
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ---- small geometry helpers ----------------------------------------------------
function beamGeo(a, b, r) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const len = va.distanceTo(vb);
  const g = new THREE.BoxGeometry(r * 2, len, r * 2);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    vb.clone().sub(va).normalize(),
  );
  g.applyQuaternion(q);
  const m = va.clone().add(vb).multiplyScalar(0.5);
  g.translate(m.x, m.y, m.z);
  return g;
}

// deck ribbon along the ramp between s0..s1, with proper UVs (u along s)
function ribbon(s0, s1, z0, z1, off, thick, { top = true, bottom = true, sides = true } = {}) {
  const pos = [];
  const uv = [];
  const idx = [];
  const p = { x: 0, y: 0, th: 0 };
  const samples = [];
  const step = 0.12;
  for (let s = s0; s < s1; s += step) samples.push(s);
  samples.push(s1);
  // cross-section corners (n offset, z): top-left, top-right, bottom-right, bottom-left
  const corners = [
    [off, z0],
    [off, z1],
    [off - thick, z1],
    [off - thick, z0],
  ];
  const faces = [];
  if (top) faces.push([0, 1]);
  if (sides) faces.push([1, 2]);
  if (bottom) faces.push([2, 3]);
  if (sides) faces.push([3, 0]);
  for (const [ca, cb] of faces) {
    const base = pos.length / 3;
    samples.forEach((s, i) => {
      rampAt(s, p);
      const nx = -Math.sin(p.th);
      const ny = Math.cos(p.th);
      for (const c of [corners[ca], corners[cb]]) {
        pos.push(p.x + nx * c[0], p.y + ny * c[0], c[1]);
        uv.push((s - s0) / 3, c[1] / 3);
      }
      if (i > 0) {
        const a = base + (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
  }
  // end caps
  for (const [s, flip] of [
    [s0, true],
    [s1, false],
  ]) {
    rampAt(s, p);
    const nx = -Math.sin(p.th);
    const ny = Math.cos(p.th);
    const base = pos.length / 3;
    for (const c of corners) {
      pos.push(p.x + nx * c[0], p.y + ny * c[0], c[1]);
      uv.push(0, 0);
    }
    if (flip) idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function deckTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#cfcdc6';
  g.fillRect(0, 0, 256, 256);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 9000; i++) {
    const v = 180 + rnd() * 50;
    g.fillStyle = `rgba(${v},${v - 2},${v - 6},0.35)`;
    g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // panel seams every metre of deck
  g.fillStyle = 'rgba(90,90,88,0.45)';
  g.fillRect(0, 0, 256, 2);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// The stage's GTAO/DoF passes re-render everything with scene.overrideMaterial
// to build depth/normals; a translucent overlay drawn there becomes a solid
// wall (smoke turned into a dark box). Skip the draw while an override is
// active — the same trick as framework/vehicle.js noAO, extended to sprites.
function skipAO(root) {
  root.traverse((o) => {
    if (!o.isMesh && !o.isSprite) return;
    o.userData.noOcclude = true;
    o.onBeforeRender = (r, scene, cam, geo) => {
      if (!scene.overrideMaterial) return;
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

// x-ray force arrow: tail at the origin, pointing +y, length set at runtime
function forceArrow(color, emissive) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: 0.6,
    roughness: 0.35,
    transparent: true,
    opacity: 0.96,
    depthTest: false,
    depthWrite: false,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 16), mat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 24), mat);
  for (const m of [shaft, head]) {
    m.renderOrder = 20;
    m.userData.noOcclude = true;
    g.add(m);
  }
  const tip = new THREE.Group();
  const mid = new THREE.Group();
  g.add(tip, mid);
  g.visible = false;
  return {
    g,
    tip,
    mid,
    setLength(L) {
      const s = Math.max(0.01, L - 0.42);
      shaft.scale.y = s;
      shaft.position.y = s / 2;
      head.position.y = s + 0.21;
      tip.position.y = L;
      mid.position.y = L * 0.5;
    },
  };
}

export function buildRoadster({ scene }) {
  const root = new THREE.Group();
  root.scale.setScalar(SCALE);
  root.position.x = 2.6 * SCALE;
  scene.add(root);

  // ---- materials -----------------------------------------------------------
  const paint = new THREE.MeshPhysicalMaterial({
    color: 0xe7e6e1,
    roughness: 0.34,
    metalness: 0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.16,
    flatShading: true,
  });
  paint.userData.coat = 0.6;
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x8a6630,
    metalness: 0.7,
    roughness: 0.14,
    flatShading: true,
  });
  const bandMat = new THREE.MeshPhysicalMaterial({
    color: 0x1b1c1f,
    roughness: 0.5,
    metalness: 0.1,
    flatShading: true,
  });
  const floorMat = new THREE.MeshPhysicalMaterial({ color: 0x131417, roughness: 0.62, flatShading: true });
  const ghostMats = [paint, bandMat, floorMat];
  const carbon = new THREE.MeshPhysicalMaterial({ color: 0x1a1b1e, roughness: 0.45, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.7 });
  const brass = new THREE.MeshPhysicalMaterial({ color: 0xb98a4a, metalness: 1, roughness: 0.32 });
  const steelMat = materials.steel(0x8d949e);
  const tyreMat = materials.rubber(0x161719);
  const coverMat = new THREE.MeshPhysicalMaterial({ color: 0x26282c, metalness: 0.35, roughness: 0.42 });
  const ringMat = new THREE.MeshPhysicalMaterial({ color: 0xc4c8ce, metalness: 0.9, roughness: 0.28 });
  const wingMat = new THREE.MeshPhysicalMaterial({ color: 0x6a5238, metalness: 0.55, roughness: 0.22 });
  const skirtMat = new THREE.MeshPhysicalMaterial({ color: 0x5b6069, roughness: 0.5, metalness: 0.2, emissive: 0x1a1d22 });
  const seatMat = new THREE.MeshPhysicalMaterial({ color: 0x24262a, roughness: 0.8 });
  const copvMat = new THREE.MeshPhysicalMaterial({ color: 0x2b2d31, roughness: 0.38, metalness: 0.3, clearcoat: 0.4 });
  const fanMat = new THREE.MeshPhysicalMaterial({ color: 0x3a3d43, metalness: 0.7, roughness: 0.35 });
  const tailLight = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff0000, emissiveIntensity: 2.4 });
  const headLight = new THREE.MeshStandardMaterial({ color: 0x777777, emissive: 0xffffff, emissiveIntensity: 2.6 });
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x888888, emissive: 0xf4f7ff, emissiveIntensity: 2.4 });
  const deckMat = new THREE.MeshPhysicalMaterial({ map: deckTexture(), roughness: 0.82, metalness: 0 });
  const deckBack = new THREE.MeshPhysicalMaterial({ color: 0x55575c, roughness: 0.7, metalness: 0.3 });
  const truss = materials.paintedMetal(0x2c5cae);
  truss.roughness = 0.5;
  truss.clearcoat = 0.2;

  // ---- ramp ----------------------------------------------------------------
  const ramp = new THREE.Group();
  root.add(ramp);
  const hw = DECK_W / 2;
  // the deck is three pieces so the stretch around the vertical wall can turn
  // see-through: the 'below' step looks at the car's floor THROUGH the deck
  // (the stage camera cannot look up from underneath)
  const W0 = S_C - 2.4;
  const W1 = S_D + 2.4;
  const deckWinMat = deckMat.clone();
  const deckWinUnder = new THREE.Mesh(ribbon(W0, W1, -hw, hw, -DECK_T, 0.001, { top: false, sides: false, bottom: true }), deckBack);
  for (const [a, b, m] of [
    [S_START, W0, deckMat],
    [W0, W1, deckWinMat],
    [W1, S_END, deckMat],
  ]) {
    const piece = new THREE.Mesh(ribbon(a, b, -hw, hw, 0, DECK_T, { bottom: false }), m);
    piece.receiveShadow = true;
    piece.castShadow = true;
    ramp.add(piece);
    if (m === deckMat) ramp.add(new THREE.Mesh(ribbon(a, b, -hw, hw, -DECK_T, 0.001, { top: false, sides: false, bottom: true }), deckBack));
  }
  ramp.add(deckWinUnder);
  for (const sz of [-1, 1]) {
    const z0 = sz * (hw - 0.09);
    const led = new THREE.Mesh(ribbon(S_START + 0.4, S_END - 0.05, Math.min(z0, z0 + sz * 0.05), Math.max(z0, z0 + sz * 0.05), 0.012, 0.012), ledMat);
    ramp.add(led);
  }
  // asphalt pad under it all
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(24, 0.06, 9),
    new THREE.MeshPhysicalMaterial({ color: 0x1d1e21, roughness: 0.9 }),
  );
  pad.position.set(-2.6, -0.032, 0);
  pad.receiveShadow = true;
  ramp.add(pad);

  // steel: tower behind the wall, gantry over the ceiling, posts under the arc
  let steel;
  {
    const geos = [];
    const TZ = 1.9;
    const TX0 = R1 + 0.6;
    const TX1 = R1 + 2.0;
    const TOP = R1 + HC + R2 + DECK_T + 0.25;
    for (const x of [TX0, TX1]) for (const z of [-TZ, TZ]) geos.push(beamGeo([x, 0, z], [x, TOP + 0.6, z], 0.1));
    for (let y = 0.8; y < TOP; y += 1.6) {
      geos.push(beamGeo([TX0, y, -TZ], [TX0, y, TZ], 0.06));
      geos.push(beamGeo([TX1, y, -TZ], [TX1, y, TZ], 0.06));
      geos.push(beamGeo([TX0, y, -TZ], [TX1, y, -TZ], 0.06));
      geos.push(beamGeo([TX0, y, TZ], [TX1, y, TZ], 0.06));
      if (y + 1.6 < TOP + 0.6) {
        geos.push(beamGeo([TX0, y, -TZ], [TX1, y + 1.6, -TZ], 0.045));
        geos.push(beamGeo([TX0, y, TZ], [TX1, y + 1.6, TZ], 0.045));
        geos.push(beamGeo([TX1, y, -TZ], [TX1, y + 1.6, TZ], 0.045));
      }
    }
    // gantry girders over the curl and the ceiling, with hangers to the deck back
    const GY = TOP + 0.6;
    const GX = R1 - R2 - LEN_E - 0.1;
    for (const z of [-TZ, TZ]) {
      geos.push(beamGeo([TX1, GY, z], [GX, GY, z], 0.09));
      geos.push(beamGeo([TX1, GY - 0.7, z], [GX + 1.5, GY - 0.7, z], 0.06));
      for (let x = GX + 0.3; x < TX1; x += 1.3) {
        geos.push(beamGeo([x, GY, z], [x, GY - 0.7, z], 0.045));
        geos.push(beamGeo([x, GY, z], [x + 1.3, GY - 0.7, z], 0.035));
      }
    }
    for (let x = GX + 0.3; x < TX1; x += 1.3) geos.push(beamGeo([x, GY, -TZ], [x, GY, TZ], 0.05));
    // hangers to the deck back along D and E
    const p = { x: 0, y: 0, th: 0 };
    for (let s = S_D + 1.2; s < S_END - 0.2; s += 1.4) {
      rampAt(s, p);
      const bx = p.x + Math.sin(p.th) * DECK_T;
      const by = p.y - Math.cos(p.th) * DECK_T;
      for (const z of [-1.1, 1.1]) geos.push(beamGeo([bx, by, z], [bx, GY - 0.7, z * 1.6], 0.05));
    }
    // posts under the rising arc
    for (let s = 1.0; s < S_C + 0.5; s += 1.05) {
      rampAt(s, p);
      const bx = p.x + Math.sin(p.th) * DECK_T;
      const by = p.y - Math.cos(p.th) * DECK_T;
      for (const z of [-1.2, 1.2]) {
        geos.push(beamGeo([bx, 0, z], [bx, by, z], 0.06));
        if (bx < TX0) geos.push(beamGeo([bx, by, z], [TX0, by, z], 0.045));
      }
    }
    steel = new THREE.Mesh(mergeGeometries(geos), truss);
    steel.castShadow = true;
    steel.receiveShadow = true;
    ramp.add(steel);
  }

  // ---- car ---------------------------------------------------------------
  const car = new THREE.Group(); // pose: position + pitch about z
  root.add(car);
  const rig = new THREE.Group(); // body on its springs (landing squash)
  car.add(rig);

  const body = new THREE.Mesh(bodyGeometry(), [paint, glassMat, bandMat, floorMat]);
  body.castShadow = true;
  body.receiveShadow = true;
  rig.add(body);

  // rear fascia: tail outline with four fan holes
  const TAIL = halfSection(ST[ST.length - 1]);
  const XT = ST[ST.length - 1][0];
  const FAN_Y = 0.44;
  const FAN_R = 0.165;
  const FAN_Z = [-0.63, -0.21, 0.21, 0.63];
  {
    const shape = new THREE.Shape();
    const ring = [...TAIL];
    for (let k = 5; k >= 1; k--) ring.push([-TAIL[k][0], TAIL[k][1]]);
    ring.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)));
    shape.closePath();
    for (const z of FAN_Z) {
      const h = new THREE.Path();
      h.absarc(z, FAN_Y, FAN_R, 0, TAU, true);
      shape.holes.push(h);
    }
    const fascia = new THREE.Mesh(new THREE.ShapeGeometry(shape, 24), carbon);
    fascia.rotation.y = -Math.PI / 2;
    fascia.position.x = XT;
    rig.add(fascia);
    // white upper band under the tail bar, like the reveal car
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 1.86), paint);
    band.position.set(XT - 0.005, 0.69, 0);
    rig.add(band);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 1.9), tailLight);
    bar.position.set(XT - 0.01, 0.765, 0);
    rig.add(bar);
  }

  // four ducted fans behind the fascia, plus the plenum feeding them
  const fans = [];
  const fanBladeMat = fanMat.clone();
  for (const z of FAN_Z) {
    const g = new THREE.Group();
    g.position.set(XT + 0.08, FAN_Y, z);
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(FAN_R + 0.008, FAN_R + 0.008, 0.36, 32, 1, true), carbon);
    shroud.material = carbon;
    shroud.rotation.z = Math.PI / 2;
    shroud.position.x = 0.1;
    carbon.side = THREE.DoubleSide;
    g.add(shroud);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(FAN_R + 0.006, 0.012, 10, 40), ringMat);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = -0.075;
    g.add(lip);
    const spin = new THREE.Group();
    const { group: blades } = bladeRing(
      { blades: 9, hubR: 0.05, span: 0.11, chord: 0.07, camber: 0.05, twist: 0.9, twistTip: 0.5, hubDepth: 0.06, hubMaterial: darkMat },
      fanBladeMat,
    );
    spin.add(blades);
    spin.rotation.y = -Math.PI / 2; // ring axis +z → -x (exhaust out the back)
    g.add(spin);
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 20), steelMat);
    motor.rotation.z = Math.PI / 2;
    motor.position.x = 0.12;
    g.add(motor);
    for (const a of [0, TAU / 3, (2 * TAU) / 3]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.02, FAN_R - 0.06, 0.012), darkMat);
      strut.position.set(0.1, Math.cos(a) * (FAN_R / 2 + 0.03), Math.sin(a) * (FAN_R / 2 + 0.03));
      strut.rotation.x = -a;
      g.add(strut);
    }
    rig.add(g);
    fans.push({ g, spin });
  }
  const PLEN_X0 = -0.82;
  const PLEN_X1 = XT + 0.28;
  const plenum = new THREE.Mesh(
    new THREE.BoxGeometry(PLEN_X0 - PLEN_X1, 0.3, 1.36),
    new THREE.MeshPhysicalMaterial({ color: 0x1e2024, roughness: 0.5, metalness: 0.2, transparent: true, opacity: 1 }),
  );
  plenum.position.set((PLEN_X0 + PLEN_X1) / 2, 0.36, 0);
  rig.add(plenum);
  // floor inlet grille into the plenum
  const inlet = new THREE.Group();
  inlet.position.set(-0.86, 0.098, 0);
  rig.add(inlet);
  for (let i = 0; i < 9; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.012, 0.02), ringMat);
    slat.position.z = -0.56 + i * 0.14;
    inlet.add(slat);
  }
  const inletDark = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 1.2), darkMat);
  inletDark.rotation.x = Math.PI / 2;
  inletDark.position.y = 0.004;
  inlet.add(inletDark);

  // cabin: two moulded seats, yoke, COPV gas bottles behind the seats
  for (const z of [-0.38, 0.38]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.46), seatMat);
    seat.position.set(-0.15, 0.24, z);
    rig.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.46), seatMat);
    back.position.set(-0.48, 0.5, z);
    back.rotation.z = 0.45;
    rig.add(back);
  }
  {
    const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 8, 24, Math.PI), carbon);
    yoke.position.set(0.42, 0.62, 0.38);
    yoke.rotation.set(0, Math.PI / 2, Math.PI);
    rig.add(yoke);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 10), steelMat);
    col.position.set(0.6, 0.55, 0.38);
    col.rotation.z = 1.1;
    rig.add(col);
  }
  // transverse carbon-wrapped bottles (the thrusters' compressed air)
  for (const [x, y, r] of [
    [-0.98, 0.66, 0.13],
    [-0.74, 0.74, 0.11],
  ]) {
    const copv = new THREE.Mesh(new THREE.CapsuleGeometry(r, 1.2 - 2 * r, 6, 20), copvMat);
    copv.rotation.x = Math.PI / 2;
    copv.position.set(x, y, 0);
    rig.add(copv);
  }

  // active rear wing on two swan-neck struts
  const wing = new THREE.Group();
  wing.position.set(-1.92, 1.16, 0);
  rig.add(wing);
  {
    const sh = new THREE.Shape();
    sh.moveTo(0.2, 0);
    sh.quadraticCurveTo(0.1, 0.035, -0.2, 0.01);
    sh.lineTo(-0.2, -0.005);
    sh.quadraticCurveTo(0.05, -0.01, 0.2, 0);
    const wg = new THREE.ExtrudeGeometry(sh, { depth: 1.9, bevelEnabled: false });
    wg.translate(0, 0, -0.95);
    const plane = new THREE.Mesh(wg, wingMat);
    plane.rotation.z = -0.12;
    plane.castShadow = true;
    wing.add(plane);
    for (const z of [-0.95, 0.95]) {
      const end = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.015), wingMat);
      end.position.set(-0.02, -0.03, z);
      wing.add(end);
    }
    for (const z of [-0.42, 0.42]) {
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.02), carbon);
      neck.position.set(0.1, -0.15, z);
      neck.rotation.z = -0.35;
      wing.add(neck);
    }
  }

  // front light blade + fender thruster ports
  {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 1.42), headLight);
    blade.position.set(2.2, 0.405, 0);
    rig.add(blade);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 1.3), darkMat);
    intake.position.set(2.15, 0.3, 0);
    rig.add(intake);
  }

  // ten cold-gas nozzles (demo car): 4 down by the wheels, 2 fender, 4 rear
  const nozzles = [];
  const addNozzle = (group, pos, dir) => {
    const d = new THREE.Vector3(...dir);
    const n = new THREE.Group();
    n.position.set(...pos);
    n.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.06, 20, 1, true), brass);
    ring.material.side = THREE.DoubleSide;
    n.add(ring);
    const throat = new THREE.Mesh(new THREE.CircleGeometry(0.035, 20), darkMat);
    throat.rotation.x = Math.PI / 2;
    throat.position.y = 0.02;
    n.add(throat);
    // plume: cone growing out along -y (= dir)
    const plumeMat = new THREE.MeshBasicMaterial({ color: 0xeef4ff, transparent: true, opacity: 0, depthWrite: false });
    const pg = new THREE.CylinderGeometry(0.03, 0.2, 1, 20, 1, true);
    pg.translate(0, -0.5, 0);
    const plume = new THREE.Mesh(pg, plumeMat);
    plume.userData.noOcclude = true;
    plume.visible = false;
    n.add(plume);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    const cg = new THREE.CylinderGeometry(0.02, 0.07, 1, 16, 1, true);
    cg.translate(0, -0.5, 0);
    const core = new THREE.Mesh(cg, coreMat);
    core.userData.noOcclude = true;
    core.visible = false;
    n.add(core);
    rig.add(n);
    nozzles.push({ group, n, plume, core, ring });
  };
  for (const x of [0.92, -1.92]) for (const z of [-0.86, 0.86]) addNozzle('down', [x, 0.16, z], [0, -1, 0]);
  for (const z of [-1, 1]) addNozzle('side', [1.84, 0.5, z * 0.985], [0, 0, z]);
  for (const z of [-0.63, -0.21, 0.21, 0.63]) addNozzle('rear', [XT - 0.03, 0.62, z], [-1, 0, 0]);

  // wheels: tyre + aero disc cover (outer face) with a bright lip
  const wheels = [];
  const tyreProfile = [
    [0.25, -0.15],
    [0.31, -0.155],
    [WHEEL_R - 0.006, -0.13],
    [WHEEL_R, -0.06],
    [WHEEL_R, 0.06],
    [WHEEL_R - 0.006, 0.13],
    [0.31, 0.155],
    [0.25, 0.15],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const tyreGeo = new THREE.LatheGeometry(tyreProfile, 56);
  for (const x of [AXLE, -AXLE]) {
    for (const sz of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(x, WHEEL_R, sz * TRACK);
      const spin = new THREE.Group();
      g.add(spin);
      const tyre = new THREE.Mesh(tyreGeo, tyreMat);
      tyre.rotation.x = Math.PI / 2;
      tyre.castShadow = true;
      spin.add(tyre);
      const cover = new THREE.Mesh(new THREE.CircleGeometry(0.25, 48), coverMat);
      cover.position.z = sz * 0.152;
      if (sz < 0) cover.rotation.y = Math.PI;
      spin.add(cover);
      const lip = new THREE.Mesh(new THREE.RingGeometry(0.235, 0.25, 48), ringMat);
      lip.position.z = sz * 0.153;
      if (sz < 0) lip.rotation.y = Math.PI;
      spin.add(lip);
      // five split spokes pressed into the disc so rotation reads
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU;
        for (const off of [-0.07, 0.07]) {
          const slot = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.012), darkMat);
          slot.position.set(Math.cos(a + off) * 0.15, Math.sin(a + off) * 0.15, sz * 0.153);
          slot.rotation.z = a + off;
          if (sz < 0) slot.rotation.y = Math.PI;
          spin.add(slot);
        }
      }
      const inner = new THREE.Mesh(new THREE.CircleGeometry(0.25, 32), darkMat);
      inner.position.z = -sz * 0.15;
      if (sz > 0) inner.rotation.y = Math.PI;
      spin.add(inner);
      car.add(g);
      wheels.push(spin);
    }
  }

  // skirts: two side, front and rear — sealed region x ±1.0, z ±0.95
  const SK_H = 0.2;
  const SK_UP = 0.12;
  const skirts = { side: [], ends: [] };
  for (const sz of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2.04, SK_H, 0.025), skirtMat);
    m.position.set(0, SK_H / 2, sz * 0.95);
    m.castShadow = true;
    rig.add(m);
    skirts.side.push(m);
  }
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.025, SK_H, 1.92), skirtMat);
    m.position.set(sx * 1.0, SK_H / 2, 0);
    rig.add(m);
    skirts.ends.push(m);
  }

  // low-pressure region between floor and deck
  const regionMat = new THREE.MeshBasicMaterial({ color: 0x3d8bff, transparent: true, opacity: 0, depthWrite: false });
  const region = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.09, 1.86), regionMat);
  region.position.set(0, 0.052, 0);
  region.userData.noOcclude = true;
  region.renderOrder = 5;
  rig.add(region);

  // ---- smoke streams (car-local) -------------------------------------------
  // Same technique as the race-car explainer: a faint additive streamline per
  // stream, tinted by pressure, plus a queue of stretched smoke streaks riding
  // it. Streaks leave the start at equal time intervals, so they bunch where
  // the air is slow and string out where it is fast. Control points are
  // [x, y, z, speed, cp]: speed relative to the outside air, cp the pressure
  // (−1 the pumped-down box … 0 atmospheric … + just behind a fan).
  const N_PER = 26;
  const WARM = new THREE.Color(0xff8a2a);
  const COLD = new THREE.Color(0x2f7dff);
  const NEUTRAL = new THREE.Color(0x9db3cb); // mid blue-grey: reads on the white deck AND the dark studio
  function pressureColor(cp, out) {
    if (cp >= 0) return out.copy(NEUTRAL).lerp(WARM, Math.min(1, cp));
    return out.copy(NEUTRAL).lerp(COLD, Math.min(1, -cp));
  }
  function makeStream(P) {
    const curve = new THREE.CatmullRomCurve3(
      P.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      false,
      'centripetal',
    );
    const L = curve.getLength();
    const M = 400;
    const lens = curve.getLengths(M);
    const uCtl = P.map((_, i) => lens[Math.round((i / (P.length - 1)) * M)] / L);
    const along = (k) => (u) => {
      for (let i = 0; i < P.length - 1; i++) {
        if (u <= uCtl[i + 1]) {
          const t = (u - uCtl[i]) / Math.max(1e-6, uCtl[i + 1] - uCtl[i]);
          return P[i][k] + (P[i + 1][k] - P[i][k]) * smooth(t);
        }
      }
      return P[P.length - 1][k];
    };
    const fAt = along(3);
    const cpAt = along(4);
    // travel time along the stream at the local speed
    const tau = new Float64Array(M + 1);
    for (let j = 0; j < M; j++) tau[j + 1] = tau[j] + L / M / ((fAt(j / M) + fAt((j + 1) / M)) / 2);
    const T = tau[M];
    const uAt = (phi) => {
      const target = phi * T;
      let lo = 0;
      let hi = M;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (tau[mid] <= target) lo = mid;
        else hi = mid;
      }
      return (lo + (target - tau[lo]) / Math.max(1e-9, tau[hi] - tau[lo])) / M;
    };
    return { curve, fAt, cpAt, uAt };
  }

  // the inlet slot → up into the plenum → one fan → out the tail
  const fanFor = (z) => FAN_Z.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a));
  const intoFan = (zIn) => {
    const fz = fanFor(zIn * 1.3);
    return [
      [-0.86, 0.085, zIn, 1.5, -1],
      [-1.02, 0.22, zIn * 0.95, 1.4, -0.95],
      [-1.55, 0.36, fz, 1.2, -0.85],
      [XT + 0.16, FAN_Y, fz, 1.5, -0.7],
      [XT - 0.18, FAN_Y, fz, 2.6, 0.55],
      [XT - 0.9, FAN_Y + 0.03, fz * 1.08, 1.7, 0.18],
      [XT - 1.7, FAN_Y + 0.08, fz * 1.15, 1.1, 0],
    ];
  };
  // sealed mode: the only air that gets in squeezes under the skirts
  const sealedDefs = [];
  for (const sz of [-1, 1]) {
    for (const x of [0.78, 0.36, -0.06, -0.48]) {
      const zIn = sz * (0.18 + 0.32 * clamp01((x + 0.5) / 1.3));
      sealedDefs.push(
        makeStream([
          [x + 0.05, 0.1, sz * 1.32, 0.7, 0],
          [x, 0.012, sz * 1.0, 1.7, -0.3],
          [x - 0.02, 0.006, sz * 0.9, 2.5, -0.7],
          [(x - 0.86) / 2 + 0.12, 0.045, sz * 0.62, 0.7, -1],
          ...intoFan(zIn),
        ]),
      );
    }
  }
  for (const z of [-0.72, -0.26, 0.26, 0.72]) {
    sealedDefs.push(
      makeStream([
        [1.34, 0.1, z, 0.7, 0],
        [1.03, 0.012, z, 1.7, -0.3],
        [0.95, 0.006, z * 0.98, 2.5, -0.7],
        [0.42, 0.045, z * 0.85, 0.65, -1],
        [-0.34, 0.05, z * 0.72, 0.75, -1],
        ...intoFan(z * 0.62),
      ]),
    );
  }
  for (const z of [-0.45, 0.45]) {
    sealedDefs.push(
      makeStream([
        [-1.3, 0.09, z, 0.7, 0],
        [-1.03, 0.012, z, 1.7, -0.3],
        [-0.96, 0.006, z, 2.5, -0.7],
        [-0.8, 0.05, z * 0.9, 1.0, -1],
        ...intoFan(z * 0.85).slice(1),
      ]),
    );
  }
  // open-ended mode: air streams in under the lifted front skirt and through
  const openDefs = [];
  for (const z of [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75]) {
    const head = [
      [3.0, 0.1, z, 1.0, 0],
      [2.0, 0.07, z, 1.2, -0.2],
      [1.1, 0.05, z, 1.7, -0.6],
      [0.2, 0.05, z, 1.8, -0.75],
      [-0.6, 0.05, z * 0.95, 1.7, -0.7],
    ];
    const tail =
      Math.abs(z) < 0.5
        ? intoFan(z * 0.8)
        : [
            [-1.35, 0.07, z * 0.88, 1.4, -0.4],
            [XT - 0.1, 0.14, z * 0.9, 1.1, -0.1],
            [XT - 1.3, 0.26, z, 1.0, 0],
          ];
    openDefs.push(makeStream([...head, ...tail]));
  }

  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const ZAX = new THREE.Vector3(0, 0, 1);
  const _m4 = new THREE.Matrix4();
  const _s3 = new THREE.Vector3();
  const _c3 = new THREE.Color();
  const streakGeo = new THREE.SphereGeometry(1, 8, 6);
  function smokeSet(defs, { radius = 0.009, dot = 0.021, lineOpacity = 0.5 } = {}) {
    const g = new THREE.Group();
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const mesh = new THREE.InstancedMesh(streakGeo, dotMat, defs.length * N_PER);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    for (let i = 0; i < defs.length * N_PER; i++) mesh.setColorAt(i, _c3.set(0xffffff));
    g.add(mesh);
    const lineMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    for (const d of defs) {
      const SEG = 160;
      const geo = new THREE.TubeGeometry(d.curve, SEG, radius, 5, false);
      const n = geo.attributes.position.count;
      // RGBA: a 4-component colour attribute switches on per-vertex alpha, so
      // both ends fade out instead of darkening against the white deck
      const col = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const u = Math.floor(i / 6) / SEG;
        pressureColor(d.cpAt(u), _c3);
        const e = Math.min(1, u / 0.08, (1 - u) / 0.12);
        col.set([_c3.r, _c3.g, _c3.b, Math.max(0, e)], i * 4);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
      const line = new THREE.Mesh(geo, lineMat);
      line.frustumCulled = false;
      line.renderOrder = 5;
      g.add(line);
    }
    g.visible = false;
    rig.add(g);
    return { g, mesh, dotMat, lineMat, defs, dot, lineOpacity };
  }
  const sealedSmoke = smokeSet(sealedDefs);
  const openSmoke = smokeSet(openDefs);
  function poseSmoke(set, phase, amount) {
    set.g.visible = amount > 0.001;
    if (!set.g.visible) return;
    set.dotMat.opacity = 0.92 * amount;
    set.lineMat.opacity = set.lineOpacity * amount;
    let k = 0;
    set.defs.forEach((d, di) => {
      for (let i = 0; i < N_PER; i++, k++) {
        let phi = (i / N_PER + phase + di * 0.371) % 1;
        if (phi < 0) phi += 1;
        const u = d.uAt(phi);
        d.curve.getPointAt(u, _p);
        d.curve.getTangentAt(u, _t);
        const f = d.fAt(u);
        const e = Math.min(1, u / 0.06, (1 - u) / 0.1);
        const sc = set.dot * Math.max(0, e);
        _q.setFromUnitVectors(ZAX, _t);
        _s3.set(sc, sc, sc * (1.6 + 2.4 * f));
        _m4.compose(_p, _q, _s3);
        set.mesh.setMatrixAt(k, _m4);
        set.mesh.setColorAt(k, pressureColor(d.cpAt(u), _c3));
      }
    });
    set.mesh.instanceMatrix.needsUpdate = true;
    set.mesh.instanceColor.needsUpdate = true;
  }

  // atmosphere at work: outside air at full pressure (warm) is shoved round the
  // car — over the roof side and past the nose — through the hairline gap under
  // the skirts into the pumped-down box (blue), then straight out of the fans.
  // Near side (+z) only: the 'pressure' step looks from +z with that skirt cut away.
  const atmosDefs = [];
  for (const x of [0.55, -0.45]) {
    atmosDefs.push(
      makeStream([
        [x + 0.3, 2.0, 0.2, 0.4, 0.8],
        [x + 0.2, 1.5, 0.6, 0.5, 0.8],
        [x + 0.1, 1.05, 1.18, 0.65, 0.7],
        [x, 0.45, 1.24, 0.85, 0.55],
        [x, 0.1, 1.12, 1.2, 0.3],
        [x, 0.012, 1.0, 1.9, -0.3],
        [x - 0.02, 0.006, 0.9, 2.6, -0.7],
        [(x - 0.86) / 2 + 0.12, 0.045, 0.62, 0.7, -1],
        ...intoFan(0.18 + 0.32 * clamp01((x + 0.5) / 1.3)),
      ]),
    );
  }
  // over the nose and in under the front skirt — kept on the camera side of
  // the body (z > 1.05) so the curl into the cut-away skirt gap stays in view
  for (const [z, lift] of [
    [1.12, 0],
    [1.3, 0.35],
  ]) {
    atmosDefs.push(
      makeStream([
        [1.6 + lift, 2.0 + lift * 0.3, z * 0.6, 0.4, 0.8],
        [2.55 + lift * 0.4, 1.35, z * 0.85, 0.5, 0.8],
        [2.75, 0.88, z, 0.6, 0.7],
        [2.25, 0.58, z, 0.8, 0.55],
        [1.7, 0.3, 1.1, 1.1, 0.3],
        [1.15, 0.06, 1.02, 1.6, 0],
        [1.0, 0.008, 0.9, 2.6, -0.7],
        [0.42, 0.045, 0.7, 0.65, -1],
        [-0.34, 0.05, 0.55, 0.75, -1],
        ...intoFan(0.4),
      ]),
    );
  }
  // round the tail and in under the rear corner of the box
  atmosDefs.push(
    makeStream([
      [-1.4, 2.0, 0.7, 0.4, 0.8],
      [-2.45, 1.5, 0.95, 0.5, 0.8],
      [-2.95, 0.95, 1.12, 0.6, 0.7],
      [-2.3, 0.58, 1.12, 0.8, 0.55],
      [-1.75, 0.3, 1.1, 1.1, 0.3],
      [-1.15, 0.06, 1.02, 1.6, 0],
      [-0.96, 0.008, 0.88, 2.6, -0.7],
      [-0.8, 0.05, 0.6, 1.0, -1],
      ...intoFan(0.5).slice(1),
    ]),
  );
  const atmosSmoke = smokeSet(atmosDefs, { radius: 0.017, dot: 0.032, lineOpacity: 0.75 });

  // smoke puffs (ramp space) for release + touchdown
  const smokeTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  function puffCloud(n, seed) {
    let s = seed;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const mat = new THREE.SpriteMaterial({ map: smokeTex, color: 0xe9edf2, transparent: true, opacity: 0, depthWrite: false });
    const g = new THREE.Group();
    const items = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Sprite(mat);
      m.userData.noOcclude = true;
      g.add(m);
      items.push({ m, a: rnd() * TAU, r: 0.4 + rnd() * 1.6, sz: 0.35 + rnd() * 0.5, h: rnd() });
    }
    g.visible = false;
    root.add(g);
    return { g, mat, items };
  }
  const groundPuff = puffCloud(34, 3);
  const ceilPuff = puffCloud(26, 9);

  // ---- forces (ramp space for weight, car space for suction) ---------------
  const weightArrow = forceArrow(0xff7a62, 0x6a2418);
  root.add(weightArrow.g);
  const suctionArrow = forceArrow(0xe8c36a, 0x7a5a18);
  car.add(suctionArrow.g);
  suctionArrow.g.rotation.z = Math.PI; // points car-local -y
  const G_LEN = 1.6; // metres of arrow per g

  for (const o of [weightArrow.g, suctionArrow.g, region, sealedSmoke.g, openSmoke.g, atmosSmoke.g, groundPuff.g, ceilPuff.g]) skipAO(o);
  for (const nz of nozzles) {
    skipAO(nz.plume);
    skipAO(nz.core);
  }

  // ---- callouts --------------------------------------------------------------
  const labels = calloutSets(['exterior', 'problem', 'floor', 'below', 'pressure', 'climb', 'modes', 'demo']);
  const anchor = (pos, parent = rig) => {
    const a = new THREE.Object3D();
    a.position.set(...pos);
    parent.add(a);
    return a;
  };
  labels.add('exterior', wing, 'Active rear wing', [-0.05, 0.03, 0.5], 75, 60);
  labels.add('exterior', rig, 'Full-width tail light', [XT - 0.02, 0.765, 0.75], -15, 70);
  labels.add('exterior', rig, 'Fan outlets', [XT - 0.02, FAN_Y - 0.1, FAN_Z[1]], -60, 60);
  labels.add('exterior', rig, 'Gold-tint canopy', [0.0, 1.05, 0.0], 80, 55);
  labels.add('exterior', ramp, 'Demo ramp', [R1 - 0.05, R1 + 0.5, 0.6], 20, 60);

  labels.add('problem', weightArrow.tip, 'Weight · 1 g', [0, 0, 0], -20, 50);
  labels.add('problem', ramp, 'Deck overhead', [-4.6, R1 + HC + R2 - 0.02, 0.6], 60, 50);

  labels.add('floor', rig, 'Suction fans ×4', [XT - 0.02, FAN_Y, FAN_Z[2]], 100, 70);
  labels.add('floor', rig, 'Skirt', [0.4, 0.06, 0.98], -40, 55);
  labels.add('floor', rig, 'Air out the back', [XT - 0.6, FAN_Y + 0.04, FAN_Z[3] * 1.12], -110, 50);

  labels.add('below', rig, 'Skirt seals the edge', [-0.3, 0.02, -0.95], -60, 50);
  labels.add('below', rig, 'Air squeezes in under it', [0.78, 0.02, 1.02], 60, 50);
  labels.add('below', rig, 'Low pressure inside', [0.35, 0.02, 0.1], 20, 70);
  labels.add('below', inlet, 'Floor inlet to the fans', [0, -0.08, -0.35], -30, 60);
  labels.add('below', rig, 'Out through the fans', [XT - 0.95, FAN_Y + 0.03, FAN_Z[3] * 1.08], -20, 50);

  labels.add('pressure', region, 'Low pressure', [0, -0.02, 0.6], -30, 45);
  labels.add('pressure', rig, 'Outside air at full pressure', [0.75, 1.5, 0.6], 150, 45);
  labels.add('pressure', rig, 'Forced in under the skirt', [1.0, 0.01, 0.92], 40, 50);
  labels.add('pressure', suctionArrow.mid, 'Suction · up to 2 g', [0, 0, 0], 100, 40);
  labels.add('pressure', weightArrow.tip, 'Weight · 1 g', [0, 0, 0], -100, 35);

  labels.add('climb', suctionArrow.mid, 'Suction', [0, 0, 0], 20, 30);
  labels.add('climb', weightArrow.tip, 'Weight', [0, 0, 0], 200, 35);

  labels.add('modes', rig, 'Side skirts stay down', [0.2, 0.06, 0.98], -50, 50);
  labels.add('modes', rig, 'Front skirt lifts', [1.03, 0.12, 0.0], 60, 60);
  labels.add('modes', rig, 'Rear skirt lifts', [-0.97, 0.12, 0.0], 110, 60);

  const demoNozzle = nozzles.find((n) => n.group === 'down' && n.n.position.z > 0 && n.n.position.x > 0);
  labels.add('demo', demoNozzle.n, 'Cold-gas thrusters', [0, 0, 0], 210, 40);

  // ---- state + pose ------------------------------------------------------------
  const state = {
    s: S0, // ramp arc length of the car centre
    flight: -1, // <0: on the ramp; 0..1: the drop from S_HANG to X_LAND
    wheel: 0, // wheel angle (rad), owned by the timeline
    fan: 0, // fan angle (rad)
    flow: 0, // flow phase (whole numbers per lap)
    sealed: 0, // sealed-mode leak stream amount
    open: 0, // open-mode through-flow amount
    skirtSide: 1,
    skirtEnds: 1,
    ghost: 1, // body opacity (1 = solid)
    pressure: 0,
    atmos: 0,
    arrows: false, // false | 'weight' | 'both'
    suction: 2, // g shown by the suction arrow
    thrust: { down: 0, side: 0, rear: 0 },
    puffCeil: 0,
    puffGround: 0,
    bump: 0,
    cutaway: 0, // hide the near side skirt so the sealed gap shows
    xray: 0, // deck around the wall see-through + tower hidden ('below' step)
  };

  const _r = { x: 0, y: 0, th: 0 };
  const _r2 = { x: 0, y: 0, th: 0 };
  const _v = new THREE.Vector3();

  function placeOnRamp(s) {
    // both axles on the deck: the car rides the chord between them
    rampAt(s - AXLE, _r);
    rampAt(s + AXLE, _r2);
    const fx = _r2.x - _r.x;
    const fy = _r2.y - _r.y;
    car.position.set((_r.x + _r2.x) / 2, (_r.y + _r2.y) / 2, 0);
    car.rotation.set(0, 0, Math.atan2(fy, fx));
  }

  // the drop: CG from under the ceiling to touchdown, pitching through 180°
  const hangCG = new THREE.Vector3();
  const landCG = new THREE.Vector3(X_LAND, CG_Y, 0);
  {
    rampAt(S_HANG, _r);
    hangCG.set(_r.x, _r.y - CG_Y, 0);
  }
  function placeInFlight(t) {
    const fall = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
    const shaped = 0.15 * smooth(t) + 0.85 * fall;
    const cx = hangCG.x + (landCG.x - hangCG.x) * smooth(t) - 0.6 * Math.sin(Math.PI * t);
    const cy = hangCG.y + (landCG.y - hangCG.y) * shaped;
    const th = Math.PI + Math.PI * smooth((t - 0.18) / 0.62);
    car.rotation.set(0, 0, th);
    _v.set(0, CG_Y, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), th);
    car.position.set(cx - _v.x, cy - _v.y, 0);
  }

  function setGhost(o) {
    const solid = o >= 0.999;
    for (const m of ghostMats) {
      m.transparent = !solid;
      m.opacity = m === paint ? o : o * 0.5;
      m.depthWrite = solid;
      if (m.userData.coat !== undefined) m.clearcoat = solid ? m.userData.coat : 0;
    }
    glassMat.visible = o > 0.6;
    for (const m of [seatMat, copvMat]) {
      m.transparent = !solid;
      m.opacity = solid ? 1 : 0.3;
      m.depthWrite = solid;
    }
    plenum.material.transparent = !solid;
    plenum.material.opacity = solid ? 1 : 0.35;
    plenum.material.depthWrite = solid;
  }

  function puff(cloud, p, cx, cy, dirY) {
    cloud.g.visible = p > 0.001 && p < 0.999;
    if (!cloud.g.visible) return;
    cloud.mat.opacity = 0.55 * Math.sin(Math.PI * p) ** 0.7;
    for (const it of cloud.items) {
      const r = it.r * (0.35 + 0.9 * p);
      it.m.position.set(cx + Math.cos(it.a) * r, cy + dirY * (0.15 + it.h * 0.6 * p), Math.sin(it.a) * r * 0.9);
      it.m.scale.setScalar(2.2 * it.sz * (0.5 + 1.1 * p));
    }
  }

  function apply() {
    const s = state;
    if (s.flight >= 0) placeInFlight(s.flight);
    else placeOnRamp(s.s);
    rig.position.y = -0.05 * s.bump;

    for (const w of wheels) w.rotation.z = -s.wheel;
    for (const f of fans) f.spin.rotation.z = s.fan;

    for (const m of skirts.side) m.position.y = SK_H / 2 + 0.004 + SK_UP * (1 - s.skirtSide);
    skirts.side[1].visible = s.cutaway < 0.5;
    for (const m of skirts.ends) m.position.y = SK_H / 2 + 0.004 + SK_UP * (1 - s.skirtEnds);

    setGhost(s.ghost);
    const xr = s.xray > 0.5;
    deckWinMat.transparent = xr;
    deckWinMat.opacity = xr ? 0.1 : 1;
    deckWinMat.depthWrite = !xr;
    deckWinUnder.visible = !xr;
    steel.visible = !xr;
    regionMat.opacity = 0.8 * s.pressure * (0.85 + 0.15 * Math.sin(s.flow * TAU * 2));
    region.visible = s.pressure > 0.001;

    poseSmoke(sealedSmoke, s.flow, s.sealed);
    poseSmoke(openSmoke, s.flow, s.open);
    poseSmoke(atmosSmoke, s.flow, s.atmos);

    // forces
    car.updateMatrixWorld(true);
    weightArrow.g.visible = !!s.arrows;
    suctionArrow.g.visible = s.arrows === 'both';
    if (s.arrows) {
      // weight: tail at the CG (nose side), straight down in world space
      _v.set(0.6, CG_Y, 0);
      car.localToWorld(_v);
      root.worldToLocal(_v);
      weightArrow.g.position.copy(_v);
      weightArrow.g.position.z = 1.25;
      weightArrow.g.rotation.set(0, 0, Math.PI);
      weightArrow.setLength(G_LEN);
      // suction: a push from outside the roof into the deck
      const L = G_LEN * s.suction;
      suctionArrow.g.position.set(-0.6, 1.12 + L, 0);
      suctionArrow.setLength(L);
    }

    // thrusters
    const flick = 0.9 + 0.1 * Math.sin(s.fan * 3.1);
    for (const nz of nozzles) {
      const a = s.thrust[nz.group] || 0;
      const on = a > 0.001;
      nz.plume.visible = nz.core.visible = on;
      if (!on) continue;
      const len = (nz.group === 'down' ? 4.6 : 3.2) * a * flick;
      nz.plume.scale.set(1.2 + 1.6 * a, len, 1.2 + 1.6 * a);
      nz.core.scale.set(1.6, len * 0.6, 1.6);
      nz.plume.material.opacity = 0.6 * a;
      nz.core.material.opacity = 0.95 * a;
    }

    rampAt(S_HANG, _r);
    puff(ceilPuff, s.puffCeil, _r.x, _r.y - 0.2, -1);
    puff(groundPuff, s.puffGround, X_LAND, 0.15, 1);
  }
  apply();

  return {
    group: root,
    state,
    parts: { car, rig, body, wheels, fans: fans.map((f) => f.spin), skirts, ramp, nozzles, region },
    set(partial) {
      if (partial.thrust) partial = { ...partial, thrust: { down: 0, side: 0, rear: 0, ...partial.thrust } };
      Object.assign(state, partial);
      apply();
    },
    setLabels: labels.setLabels,
  };
}
