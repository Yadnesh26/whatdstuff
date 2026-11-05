import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { materials } from '../../framework/parts.js';
import { clamp01, smooth, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import { buildRoadsterCar, WHEEL_R, AXLE, CG_Y, XT, FAN_Y, FAN_Z, SK_H, SK_UP } from './car.js';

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
  const C = buildRoadsterCar();
  const { paint, glassMat, bandMat, floorMat, carbon, darkMat, steelMat, ringMat } = C.mats;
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

  // ---- car (shared builder: ./car.js) -----------------------------------------
  const { car, rig, body, fans, plenum, inlet, wing, nozzles, wheels, skirts } = C;
  root.add(car);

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

  const setGhost = (o) => C.setGhost(o);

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
