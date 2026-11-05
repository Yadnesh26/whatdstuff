import * as THREE from 'three';
import { materials } from '../../framework/parts.js';
import { bladeRing, beveledBox, tubeAlong } from '../../framework/geometry.js';
import { TAU } from '../../framework/motion.js';

// The 2026 Tesla Roadster (reveal car, McGregor TX, Oct 15 2026), shared by
// tesla-roadster-fan-car and tesla-roadster-air-thrusters. Built in metres;
// each explainer scales its own scene root.
//
// Car-local frame: nose +x, up +y, z lateral, origin on the ground midway
// between the axles.
//   4.36 L × 2.0 W × 1.06 H · wheelbase 2.8 · tyre Ø0.69 (side-profile ratios
//   read off reveal photos: overhangs 0.84 front / 0.72 rear, roof peak ~64%
//   back from the nose, chopped Kamm tail) · four rear fans under four brass
//   thruster nozzles · full-width tail bar · ten cold-gas nozzles (demo car)
//
// Body: a loft through hand-placed half-sections, sub-sampled with a
// Catmull-Rom so the surfaces run smooth along the car, and built as one strip
// per section edge so every character line (rocker, beltline, canopy edge)
// stays a crisp crease. Wheel arches are cut by raising the lower section
// points around each axle; their interpolation never dips below linear, so a
// smoothed arch can't sink into the tyre.
//
// trim: 'two-seat' (Performance/Thrust: two seats, two transverse bottles) or
// 'rocket' (single seat; a ~400 L sphere where the passenger would sit plus a
// ~200 L bottle behind the cabin, piped to the rear nozzle manifold).

export const WHEEL_R = 0.345;
export const AXLE = 1.4;
export const TRACK = 0.84;
export const CG_Y = 0.45;

//   [x, yFloor, z1,y1 (tub/lower), z2,y2 (rocker), z3,y3 (beltline),
//    z4,y4 (top edge), yTop]
export const ST = [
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
export const XT = ST[ST.length - 1][0];
const GLASS_TOP = [-0.94, 1.12]; // canopy over windscreen + roof
const GLASS_SIDE = [-0.9, 0.86]; // side windows

export const FAN_Y = 0.44;
export const FAN_R = 0.165;
export const FAN_Z = [-0.63, -0.21, 0.21, 0.63];
export const SK_H = 0.2;
export const SK_UP = 0.12;

export function halfSection(r) {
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

// ---- smooth station interpolation ------------------------------------------
const SUB = 8; // sub-sections per station gap
const catm = (p0, p1, p2, p3, t) =>
  0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
const ARCH_Y = new Set([4, 6]); // y1, y2: the arch-cut points
function stationAt(i, t) {
  const n = ST.length;
  const a = ST[Math.max(0, i - 1)];
  const b = ST[i];
  const c = ST[Math.min(n - 1, i + 1)];
  const d = ST[Math.min(n - 1, i + 2)];
  const out = [];
  for (let k = 0; k < b.length; k++) {
    const lin = b[k] + (c[k] - b[k]) * t;
    if (k === 0) {
      out.push(lin); // x stays linear: stations are unevenly spaced
      continue;
    }
    const cr = catm(a[k], b[k], c[k], d[k], t);
    out.push(ARCH_Y.has(k) ? Math.max(lin, cr) : cr);
  }
  return out;
}
function stations() {
  const out = [];
  for (let i = 0; i < ST.length - 1; i++) for (let s = 0; s < SUB; s++) out.push(stationAt(i, s / SUB));
  out.push(ST[ST.length - 1]);
  return out;
}
// half section at any x along the car (for trims, door lines, decals)
export function sectionAtX(x) {
  for (let i = 0; i < ST.length - 1; i++) {
    const xa = ST[i][0];
    const xb = ST[i + 1][0];
    if (x <= xa && x >= xb) return halfSection(stationAt(i, (xa - x) / (xa - xb)));
  }
  return halfSection(x > ST[0][0] ? ST[0] : ST[ST.length - 1]);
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
  const ringOf = (r) => {
    const h = halfSection(r);
    const pts = h.map(([z, y]) => [z, y]);
    for (let k = 5; k >= 1; k--) pts.push([-h[k][0], h[k][1]]);
    return pts;
  };
  const edgeSeg = [0, 1, 2, 3, 4, 5, 5, 4, 3, 2, 1, 0];
  const S = stations();
  const rings = S.map(ringOf);
  const n = rings[0].length;
  const pos = [];
  const groups = [[], [], [], []];
  // one strip per ring edge: shared vertices along x (smooth), none across
  // edges (crisp creases at every character line)
  for (let j = 0; j < n; j++) {
    const j2 = (j + 1) % n;
    const base = pos.length / 3;
    for (let i = 0; i < S.length; i++) {
      const x = S[i][0];
      pos.push(x, rings[i][j][1], rings[i][j][0]);
      pos.push(x, rings[i][j2][1], rings[i][j2][0]);
    }
    for (let i = 0; i < S.length - 1; i++) {
      const a = base + 2 * i;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      const slot = segSlot(edgeSeg[j], (S[i][0] + S[i + 1][0]) / 2);
      groups[slot].push(a, b, c, b, d, c);
    }
  }
  // nose cap (tail is left open for the fascia)
  {
    const r = rings[0];
    const x = S[0][0];
    const cy = r.reduce((acc, p) => acc + p[1], 0) / n;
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

// point on the side of the body: half-section edge k at fraction t, outset a hair
function sidePoint(x, k, t, side, out = 0.006) {
  const h = sectionAtX(x);
  const z = h[k][0] + (h[k + 1][0] - h[k][0]) * t;
  const y = h[k][1] + (h[k + 1][1] - h[k][1]) * t;
  return [x, y, side * (z + out)];
}

export function buildRoadsterCar({ trim = 'two-seat' } = {}) {
  // ---- materials -----------------------------------------------------------
  const paint = new THREE.MeshPhysicalMaterial({
    color: 0xf2f1ec, // "Ano White"
    roughness: 0.3,
    metalness: 0,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
    sheen: 0.25,
    sheenColor: new THREE.Color(0xfff6e8),
    sheenRoughness: 0.6,
  });
  paint.userData.coat = 0.85;
  // smoked bronze glass: dark, tinted, glossy enough to carry the studio
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x22190f, // deep smoked bronze: dark, with a warm sheen from the studio
    metalness: 0.7,
    roughness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  });
  const bandMat = new THREE.MeshPhysicalMaterial({ color: 0x17181b, roughness: 0.42, metalness: 0.15, clearcoat: 0.3 });
  const floorMat = new THREE.MeshPhysicalMaterial({ color: 0x121316, roughness: 0.62 });
  const ghostMats = [paint, bandMat, floorMat];
  const carbon = new THREE.MeshPhysicalMaterial({ color: 0x1a1b1e, roughness: 0.38, metalness: 0.2, clearcoat: 0.5, clearcoatRoughness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.7 });
  const gapMat = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.7 });
  const brass = new THREE.MeshPhysicalMaterial({ color: 0xc4934e, metalness: 1, roughness: 0.28 });
  const steelMat = materials.steel(0x8d949e);
  const tyreMat = materials.rubber(0x151618);
  const coverMat = new THREE.MeshPhysicalMaterial({ color: 0x24262a, metalness: 0.55, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  const ringMat = new THREE.MeshPhysicalMaterial({ color: 0xc4c8ce, metalness: 0.95, roughness: 0.22 });
  const wingMat = new THREE.MeshPhysicalMaterial({ color: 0x5c4630, metalness: 0.5, roughness: 0.16, clearcoat: 0.8, clearcoatRoughness: 0.08 });
  const skirtMat = new THREE.MeshPhysicalMaterial({ color: 0x5b6069, roughness: 0.5, metalness: 0.2, emissive: 0x1a1d22 });
  const seatMat = new THREE.MeshPhysicalMaterial({ color: 0x24262a, roughness: 0.8 });
  const copvMat = new THREE.MeshPhysicalMaterial({ color: 0x2b2d31, roughness: 0.38, metalness: 0.3, clearcoat: 0.4 });
  const fanMat = new THREE.MeshPhysicalMaterial({ color: 0x3a3d43, metalness: 0.7, roughness: 0.35 });
  const tailLight = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff0000, emissiveIntensity: 2.4 });
  const headLight = new THREE.MeshStandardMaterial({ color: 0x777777, emissive: 0xffffff, emissiveIntensity: 2.6 });

  const car = new THREE.Group(); // pose: position + rotation
  const rig = new THREE.Group(); // body on its springs (landing squash)
  car.add(rig);

  const body = new THREE.Mesh(bodyGeometry(), [paint, glassMat, bandMat, floorMat]);
  body.castShadow = true;
  body.receiveShadow = true;
  rig.add(body);

  // ---- panel gaps: door cut + rear-quarter crease, both sides ---------------
  const trims = new THREE.Group();
  rig.add(trims);
  for (const side of [-1, 1]) {
    const door = [];
    for (let t = 0.1; t <= 0.96; t += 0.11) door.push(sidePoint(0.86, 3, t, side));
    for (let x = 0.86; x >= -0.84; x -= 0.17) door.push(sidePoint(x, 3, 0.97, side));
    for (let t = 0.96; t >= 0.1; t -= 0.11) door.push(sidePoint(-0.84, 3, t, side));
    trims.add(tubeAlong(door, 0.007, gapMat, { tubularSegments: 120, radialSegments: 5, tension: 0.15 }));
    // flush door handle
    const handle = beveledBox(0.16, 0.02, 0.012, bandMat, 0.005);
    handle.position.set(...sidePoint(-0.55, 3, 0.86, side, 0.01));
    trims.add(handle);
    // angular rear-quarter vent ahead of the rear wheel (dark inset)
    {
      const a = sidePoint(-0.9, 3, 0.15, side, 0.004);
      const b = sidePoint(-1.05, 3, 0.15, side, 0.004);
      const c = sidePoint(-0.98, 3, 0.62, side, 0.004);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
      g.setIndex(side > 0 ? [0, 2, 1] : [0, 1, 2]);
      g.computeVertexNormals();
      trims.add(new THREE.Mesh(g, bandMat));
    }
    // charging-port style flap line on the rear quarter
    const flap = [sidePoint(-1.75, 3, 0.55, side), sidePoint(-1.95, 3, 0.55, side), sidePoint(-1.95, 3, 0.85, side), sidePoint(-1.75, 3, 0.85, side), sidePoint(-1.75, 3, 0.55, side)];
    trims.add(tubeAlong(flap, 0.003, gapMat, { tubularSegments: 40, radialSegments: 4, tension: 0 }));
    // camera "mirror" pod on the A-pillar
    const stalk = beveledBox(0.12, 0.035, 0.03, bandMat, 0.008);
    const p = sidePoint(0.92, 4, 0.15, side, 0.03);
    stalk.position.set(...p);
    trims.add(stalk);
    const pod = beveledBox(0.1, 0.05, 0.04, paint, 0.012);
    pod.position.set(p[0] - 0.01, p[1] + 0.005, p[2] + side * 0.035);
    trims.add(pod);
  }

  // ---- front: light blade, intake, carbon splitter ---------------------------
  {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 1.42), headLight);
    blade.position.set(2.2, 0.405, 0);
    rig.add(blade);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 1.3), darkMat);
    intake.position.set(2.15, 0.3, 0);
    rig.add(intake);
    const sh = new THREE.Shape();
    sh.moveTo(1.86, -0.86);
    sh.lineTo(2.18, -0.72);
    sh.lineTo(2.32, -0.5);
    sh.lineTo(2.32, 0.5);
    sh.lineTo(2.18, 0.72);
    sh.lineTo(1.86, 0.86);
    sh.closePath();
    const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2 });
    sg.rotateX(Math.PI / 2); // shape xy → xz, extruded down
    const splitter = new THREE.Mesh(sg, carbon);
    splitter.position.y = 0.15;
    splitter.castShadow = true;
    rig.add(splitter);
  }

  // ---- rear: fascia with four fan holes, light bar, diffuser fins ------------
  const TAIL = halfSection(ST[ST.length - 1]);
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
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 1.86), paint);
    band.position.set(XT - 0.005, 0.69, 0);
    rig.add(band);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 1.9), tailLight);
    bar.position.set(XT - 0.01, 0.765, 0);
    rig.add(bar);
    for (const z of [-0.6, -0.3, 0, 0.3, 0.6]) {
      const fin = beveledBox(0.42, 0.16, 0.014, carbon, 0.005);
      fin.position.set(XT + 0.2, 0.18, z);
      rig.add(fin);
    }
  }

  // four ducted fans behind the fascia, plus the plenum feeding them
  const fans = [];
  carbon.side = THREE.DoubleSide;
  for (const z of FAN_Z) {
    const g = new THREE.Group();
    g.position.set(XT + 0.08, FAN_Y, z);
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(FAN_R + 0.008, FAN_R + 0.008, 0.36, 32, 1, true), carbon);
    shroud.rotation.z = Math.PI / 2;
    shroud.position.x = 0.1;
    g.add(shroud);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(FAN_R + 0.006, 0.012, 10, 40), ringMat);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = -0.075;
    g.add(lip);
    const spin = new THREE.Group();
    const { group: blades } = bladeRing(
      { blades: 9, hubR: 0.05, span: 0.11, chord: 0.07, camber: 0.05, twist: 0.9, twistTip: 0.5, hubDepth: 0.06, hubMaterial: darkMat },
      fanMat.clone(),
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

  // ---- cabin + gas bottles --------------------------------------------------
  const tanks = [];
  const pipeCurves = [];
  const pipeNet = [];
  const seatZ = trim === 'rocket' ? [-0.38] : [-0.38, 0.38];
  for (const z of seatZ) {
    const seat = beveledBox(0.55, 0.12, 0.46, seatMat, 0.04);
    seat.position.set(-0.15, 0.24, z);
    rig.add(seat);
    const back = beveledBox(0.1, 0.6, 0.46, seatMat, 0.04);
    back.position.set(-0.48, 0.5, z);
    back.rotation.z = 0.45;
    rig.add(back);
  }
  {
    const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 8, 24, Math.PI), carbon);
    yoke.position.set(0.42, 0.62, -0.38);
    yoke.rotation.set(0, Math.PI / 2, Math.PI);
    rig.add(yoke);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 10), steelMat);
    col.position.set(0.6, 0.55, -0.38);
    col.rotation.z = 1.1;
    rig.add(col);
  }
  if (trim === 'rocket') {
    // ~400 L sphere in the passenger seat + ~200 L bottle behind the cabin
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.45, 40, 28), copvMat);
    sphere.position.set(-0.12, 0.53, 0.42);
    sphere.castShadow = true;
    rig.add(sphere);
    tanks.push(sphere);
    const bottle = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.92, 8, 28), copvMat);
    bottle.rotation.x = Math.PI / 2;
    bottle.position.set(-0.98, 0.6, 0);
    rig.add(bottle);
    tanks.push(bottle);
    // ---- plumbing (illustrative routing; Tesla hasn't published it) ---------
    // tanks → a valve block on the floor behind the seat → one pipe per nozzle
    // group: forward under the floor to the corner and nose nozzles, back to
    // the rear manifold. Every curve runs FROM the source TO the nozzle, so a
    // packet riding u = 0 → 1 travels the way the air does.
    const HUB = [-0.62, 0.17, 0];
    const hub = beveledBox(0.24, 0.12, 0.34, steelMat, 0.025);
    hub.position.set(...HUB);
    rig.add(hub);
    const pipe = (group, z, pts, r = 0.02) => {
      const m = tubeAlong(pts, r, steelMat, { tubularSegments: 48, radialSegments: 10 });
      rig.add(m);
      pipeCurves.push(m.userData.curve);
      pipeNet.push({ group, z, curve: m.userData.curve, mesh: m });
    };
    // feeds from both tanks into the block
    pipe('feed', 0, [[-0.12, 0.09, 0.42], [-0.3, 0.12, 0.3], [-0.5, 0.16, 0.08], HUB], 0.026);
    pipe('feed', 0, [[-0.98, 0.4, 0], [-0.9, 0.2, 0], [-0.75, 0.17, 0], HUB], 0.026);
    for (const sz of [-1, 1]) {
      // front corner (down) nozzles
      pipe('down', sz, [HUB, [-0.2, 0.13, sz * 0.25], [0.5, 0.13, sz * 0.5], [0.88, 0.15, sz * 0.78], [0.92, 0.2, sz * 0.86]]);
      // rear corner (down) nozzles
      pipe('down', sz, [HUB, [-1.1, 0.15, sz * 0.3], [-1.7, 0.16, sz * 0.62], [-1.9, 0.2, sz * 0.86]]);
      // the nose pair, forward along the floor and up into the front fenders
      pipe('side', sz, [HUB, [0.1, 0.12, sz * 0.12], [1.2, 0.14, sz * 0.3], [1.62, 0.3, sz * 0.62], [1.8, 0.5, sz * 0.93]]);
    }
    // back to the rear manifold
    pipe('rear', 0, [HUB, [-1.2, 0.3, 0], [-1.7, 0.52, 0], [XT + 0.15, 0.62, 0]], 0.03);
    const manifold = beveledBox(0.08, 0.08, 1.4, steelMat, 0.02);
    manifold.position.set(XT + 0.1, 0.62, 0);
    rig.add(manifold);
    // a small solenoid valve just before every nozzle
    for (const [x, y, z] of [[0.9, 0.17, 0.82], [0.9, 0.17, -0.82], [-1.9, 0.18, 0.82], [-1.9, 0.18, -0.82], [1.78, 0.47, 0.88], [1.78, 0.47, -0.88]]) {
      const v = beveledBox(0.07, 0.06, 0.06, darkMat, 0.012);
      v.position.set(x, y, z);
      rig.add(v);
    }
  } else {
    for (const [x, y, r] of [
      [-0.98, 0.66, 0.13],
      [-0.74, 0.74, 0.11],
    ]) {
      const copv = new THREE.Mesh(new THREE.CapsuleGeometry(r, 1.2 - 2 * r, 6, 20), copvMat);
      copv.rotation.x = Math.PI / 2;
      copv.position.set(x, y, 0);
      rig.add(copv);
      tanks.push(copv);
    }
  }

  // ---- active rear wing on two swan-neck struts ------------------------------
  const wing = new THREE.Group();
  wing.position.set(-1.92, 1.16, 0);
  rig.add(wing);
  {
    const sh = new THREE.Shape();
    sh.moveTo(0.2, 0);
    sh.quadraticCurveTo(0.1, 0.035, -0.2, 0.01);
    sh.lineTo(-0.2, -0.005);
    sh.quadraticCurveTo(0.05, -0.01, 0.2, 0);
    const wg = new THREE.ExtrudeGeometry(sh, { depth: 1.9, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 });
    wg.translate(0, 0, -0.95);
    const plane = new THREE.Mesh(wg, wingMat);
    plane.rotation.z = -0.12;
    plane.castShadow = true;
    wing.add(plane);
    for (const z of [-0.95, 0.95]) {
      const end = beveledBox(0.44, 0.14, 0.015, wingMat, 0.005);
      end.position.set(-0.02, -0.03, z);
      wing.add(end);
    }
    // swan necks: struts that rise from the deck and hook over onto the wing top
    for (const z of [-0.42, 0.42]) {
      const neck = tubeAlong(
        [
          [0.22, -0.34, z],
          [0.18, -0.12, z],
          [0.12, 0.05, z],
          [0.04, 0.04, z],
        ],
        0.018,
        carbon,
        { tubularSegments: 24, radialSegments: 8 },
      );
      wing.add(neck);
    }
  }

  // ---- ten cold-gas nozzles (demo car): 4 down by the wheels, 2 fender, 4 rear
  const nozzles = [];
  const plumeTex = (() => {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.7)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 128);
    return new THREE.CanvasTexture(c);
  })();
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
    // plume: cone growing out along -y (= dir), fading toward its far end
    const plumeMat = new THREE.MeshBasicMaterial({ color: 0xcfe6ff, alphaMap: plumeTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const pg = new THREE.CylinderGeometry(0.03, 0.2, 1, 20, 1, true);
    pg.translate(0, -0.5, 0);
    const plume = new THREE.Mesh(pg, plumeMat);
    plume.userData.noOcclude = true;
    plume.visible = false;
    n.add(plume);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: plumeTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const cg = new THREE.CylinderGeometry(0.02, 0.07, 1, 16, 1, true);
    cg.translate(0, -0.5, 0);
    const core = new THREE.Mesh(cg, coreMat);
    core.userData.noOcclude = true;
    core.visible = false;
    n.add(core);
    rig.add(n);
    nozzles.push({ group, n, plume, core, ring, dir: d });
  };
  for (const x of [0.92, -1.92]) for (const z of [-0.86, 0.86]) addNozzle('down', [x, 0.16, z], [0, -1, 0]);
  for (const z of [-1, 1]) addNozzle('side', [1.84, 0.5, z * 0.985], [0, 0, z]);
  for (const z of FAN_Z) addNozzle('rear', [XT - 0.03, 0.62, z], [-1, 0, 0]);

  // ---- wheels: tyre with tread grooves + dished aero cover --------------------
  const wheels = [];
  const tyreProfile = [
    [0.25, -0.15],
    [0.31, -0.157],
    [WHEEL_R - 0.008, -0.135],
    [WHEEL_R, -0.06],
    [WHEEL_R, 0.06],
    [WHEEL_R - 0.008, 0.135],
    [0.31, 0.157],
    [0.25, 0.15],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const tyreGeo = new THREE.LatheGeometry(tyreProfile, 64);
  const grooveGeo = new THREE.TorusGeometry(WHEEL_R + 0.0005, 0.005, 6, 64);
  const dishGeo = new THREE.LatheGeometry(
    [
      [0.0, 0.0],
      [0.06, 0.004],
      [0.17, 0.016],
      [0.235, 0.008],
      [0.25, 0.0],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    48,
  );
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
      for (const gz of [-0.07, 0, 0.07]) {
        const groove = new THREE.Mesh(grooveGeo, darkMat);
        groove.position.z = gz;
        spin.add(groove);
      }
      const dish = new THREE.Mesh(dishGeo, coverMat);
      dish.rotation.x = sz > 0 ? Math.PI / 2 : -Math.PI / 2;
      dish.position.z = sz * 0.148;
      spin.add(dish);
      const lip = new THREE.Mesh(new THREE.RingGeometry(0.235, 0.25, 48), ringMat);
      lip.position.z = sz * 0.152;
      if (sz < 0) lip.rotation.y = Math.PI;
      spin.add(lip);
      // five split spokes pressed into the disc so rotation reads
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU;
        for (const off of [-0.07, 0.07]) {
          const slot = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.012), darkMat);
          slot.position.set(Math.cos(a + off) * 0.15, Math.sin(a + off) * 0.15, sz * (0.148 + 0.0165));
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

  // ---- skirts: two side, front and rear — sealed region x ±1.0, z ±0.95 ------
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

  // body opacity: 1 solid … ~0.1 x-ray. Clearcoat renders at full strength
  // regardless of opacity, so it is zeroed while ghosted; metal glass can't
  // ghost, so it hides.
  function setGhost(o, { keepTanks = false } = {}) {
    const solid = o >= 0.999;
    for (const m of ghostMats) {
      m.transparent = !solid;
      m.opacity = m === paint ? o : o * 0.5;
      m.depthWrite = solid;
      if (m.userData.coat !== undefined) m.clearcoat = solid ? m.userData.coat : 0;
    }
    gapMat.transparent = !solid;
    gapMat.opacity = solid ? 1 : 0.15;
    glassMat.visible = o > 0.6;
    for (const m of keepTanks ? [seatMat] : [seatMat, copvMat]) {
      m.transparent = !solid;
      m.opacity = solid ? 1 : 0.3;
      m.depthWrite = solid;
    }
    plenum.material.transparent = !solid;
    plenum.material.opacity = solid ? 1 : 0.35;
    plenum.material.depthWrite = solid;
  }

  return {
    car,
    rig,
    body,
    fans,
    plenum,
    inlet,
    wing,
    nozzles,
    wheels,
    skirts,
    tanks,
    pipeCurves,
    pipeNet,
    setGhost,
    mats: { paint, glassMat, bandMat, floorMat, carbon, darkMat, brass, steelMat, ringMat, seatMat, copvMat, wingMat, skirtMat, gapMat },
  };
}
