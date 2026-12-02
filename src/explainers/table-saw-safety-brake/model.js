import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, lathe, tubeAlong, coil, hexNut } from '../../framework/geometry.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A cabinet table saw with a skin-sensing brake (the active-injury-mitigation
// system popularised by SawStop; unbranded here).
//
// THE EVENT (ms after a fingertip first touches a tooth; sources in story.js):
//   < 0        a hand feeds a board into the blade; dry wood does not disturb
//              the 200 kHz signal the blade carries
//   0          skin touches a tooth; the body's capacitance drains the signal
//   ~0.003     it falls under the threshold
//   0.028      it has stayed under for 25 us: FIRE. A capacitor dumps a surge
//              through the fuse wire; the motor is cut
//   0.075      the wire melts and parts; the lever lets go
//   0.08-0.55  the ~150 lb spring swings the aluminium pawl across its gap
//   0.55-3.2   teeth bite into the pawl and bind; the blade stops (< 5 ms)
//   0.8-9      the blade's angular momentum swings the arbor block down
//              about its rear pivot; the blade drops below the table
//   200        a human reflex would only now be starting; the hand flinches
//
// EVERYTHING is one pure function of `state.ms` (as in airbag/), so each step
// is a time-warp of the same event and the lap's rewind is a scrub back.
//
// SCALE: 3 units = 1 m. Floor (plinth top) y = 0.26; table top TY = 2.84
// (34 in). Blade Ø0.762 (10 in), 36 teeth, 2.6 in above the table, 3/4 in
// board. Main table 1.5 x 2.06 (20 x 27 in) + two 10.5 in wings.
// Arbor block pivots at the rear (z -0.50) so the blade's spin, handed on to
// the block when the pawl locks, swings the arbor DOWN.
//
// DISCLOSED CHEATS: the fuse wire is drawn ~4x thicker than its 0.25 mm so it
// can be seen; the drive and sense plates are drawn larger than life; the
// blade's spin before the slow-motion window is shown as a motion-blur disc.

const S = 3;
const FLOOR = 0.26;
export const TY = FLOOR + 0.86 * S; // 2.84
const TOP_T = 0.06;
const SKIRT = 0.14;
const R = 0.381; // blade radius
const PLATE = 0.0066; // blade body thickness (2.2 mm)
const KERF = 0.0096; // carbide tip width (3.2 mm)
const EXPOSE = 0.2; // ~2.6 in above the table
export const AY = TY + EXPOSE - R; // arbor centre y at rest (2.659)
const PIV = new THREE.Vector3(0, 2.25, -0.5); // arbor-block pivot (world)
const BOARD_T = 0.057;
const BOARD_L = 1.4;
const BOARD_X0 = -0.35;
const FENCE_X = 0.45;
const V_FEED = 0.0009; // units per ms (0.3 m/s)
const TEETH = 36;
const OMEGA = (4000 / 60000) * TAU; // rad per ms
const DROP_MAX = 0.5; // rad the arbor block swings down (blade top ends ~1 in below the table)

// event times (ms)
export const MS_START = -800;
export const MS_END = 400;
const T_LOW = 0.0034;
const T_FIRE = 0.028;
const T_MELT = 0.075;
const T_REL = 0.08;
const T_HIT = 0.55;
const T_STOP = 3.2;
const T_REFLEX = 200;

// monotone cubic through (x, y) knots (Fritsch-Carlson), used by index.js
export function monoCubic(pts) {
  const n = pts.length;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const d = [];
  const m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / d[i];
      const b = m[i + 1] / d[i];
      const s = a * a + b * b;
      if (s > 9) {
        const tau = 3 / Math.sqrt(s);
        m[i] = tau * a * d[i];
        m[i + 1] = tau * b * d[i];
      }
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1]
    );
  };
}

// ---- event functions of ms ---------------------------------------------------------
// signal envelope on the blade (1 = normal)
function signalA(t) {
  if (t < 0) return 1;
  return 0.3 + 0.7 * Math.exp(-t / 0.004);
}
// blade spin angle (rad, relative to the arbor block)
function bladeAngle(t) {
  if (t <= T_HIT) return OMEGA * t;
  const d = T_STOP - T_HIT;
  const k = Math.min(t, T_STOP) - T_HIT;
  return OMEGA * T_HIT + OMEGA * (k - (k * k) / (2 * d)); // linear decel to 0
}
function bladeSpeed(t) {
  if (t <= T_HIT) return 1;
  return clamp01(1 - (t - T_HIT) / (T_STOP - T_HIT));
}
// arbor-block drop angle (rad)
function dropAngle(t) {
  if (t < 0.8) return 0;
  const k = clamp01((t - 0.8) / 8.2);
  const base = 1 - (1 - k) * (1 - k) * (1 - k); // decelerating swing
  const bounce = t > 9 ? -0.04 * Math.exp(-(t - 9) / 3) * Math.sin(((t - 9) / 6) * Math.PI) : 0;
  return DROP_MAX * (base + bounce);
}
// pawl swing: 0 parked, 1 at the teeth, then a little deeper as they bite
function pawlTravel(t) {
  if (t < T_REL) return 0;
  if (t < T_HIT) {
    const k = (t - T_REL) / (T_HIT - T_REL);
    return k * k;
  }
  return 1 + 0.9 * smooth((t - T_HIT) / (T_STOP - T_HIT));
}

// ---- small geometry helpers -----------------------------------------------------------
// closed polygon in the (z, y) plane, extruded along x and centred on x = 0
function profileX(zy, width, { holes = [], bevel = 0 } = {}) {
  const shape = new THREE.Shape(zy.map(([z, y]) => new THREE.Vector2(-z, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([z, y]) => new THREE.Vector2(-z, y))));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 24,
  });
  geo.translate(0, 0, -(width - 2 * bevel) / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}
// closed polygon in the (x, z) plane extruded UP along y from 0 to h
function profileY(xz, h, holes = []) {
  const shape = new THREE.Shape(xz.map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const hh of holes) shape.holes.push(new THREE.Path(hh.map(([x, z]) => new THREE.Vector2(x, -z))));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 12 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}
const rect = (x0, z0, x1, z1) => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];
// points on an arc of radius r about the origin in (z, y), phi from +y toward +z
const arcZY = (r, a0, a1, n = 24) => {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([r * Math.sin(a), r * Math.cos(a)]);
  }
  return out;
};
const cylX = (r, len, mat, seg = 32) => {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateZ(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
};
// 2-D convex hull (monotone chain) of [a, b] points
function hull(pts) {
  const p = pts.slice().sort((u, v) => u[0] - v[0] || u[1] - v[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildTableSaw({ scene, stage }) {
  const group = new THREE.Group();
  scene.add(group);
  const plinth = studioPlinth({ w: 4.4, h: FLOOR, d: 3.4 });
  group.add(plinth);

  // ---------------- materials ----------------
  // Surface-ground cast iron. NOT the brushed-steel preset: its streaks read
  // as motion blur on a big flat top and its fine normal map shimmers at the
  // grazing angles these shots look along. A real saw top is satin grey with
  // faint crosshatched grinding arcs and the odd darker oiled patch, so this
  // is colour + roughness only (no normal map), one texture spanning the
  // whole table (UVs here are world x/z, so no repeat seams), mipmapped and
  // max-anisotropy filtered so it holds still while the camera moves.
  const maxAniso = stage?.renderer?.capabilities?.getMaxAnisotropy?.() ?? 8;
  const TOP_SPAN = 3.4; // world units one texture covers (table + both wings)
  const grindTex = (size, isRough) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const k = size / 2048;
    const r = rng(23); // same seed: colour and roughness features coincide
    g.fillStyle = isRough ? '#646464' : '#878d94';
    g.fillRect(0, 0, size, size);
    // broad tonal blotches: oil film, handling, uneven grinding
    for (let i = 0; i < 46; i++) {
      const x = r() * size;
      const y = r() * size;
      const rad = (120 + r() * 420) * k;
      const dark = r() < 0.6;
      const a = 0.035 + r() * 0.05;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      const col = isRough ? (dark ? '90,90,90' : '128,128,128') : dark ? '120,126,134' : '196,200,205';
      gr.addColorStop(0, `rgba(${col},${a})`);
      gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // crosshatched grinding arcs: a rotary wheel swept across the top in two
    // passes leaves two families of overlapping large-radius arcs
    for (const side of [-1, 1]) {
      for (let i = 0; i < 520; i++) {
        const cx = side < 0 ? -0.42 * size : 1.42 * size;
        const cy = (-0.3 + r() * 1.6) * size;
        const rad = (0.62 + r() * 0.3) * size;
        const light = r() < 0.5;
        const a = 0.016 + r() * 0.03;
        g.strokeStyle = isRough
          ? light ? `rgba(150,150,150,${a})` : `rgba(80,80,80,${a})`
          : light ? `rgba(225,229,233,${a})` : `rgba(96,102,110,${a})`;
        g.lineWidth = (0.8 + r() * 2.2) * k;
        g.beginPath();
        const a0 = side < 0 ? -0.9 : Math.PI - 0.9;
        g.arc(cx, cy, rad, a0, a0 + 1.8);
        g.stroke();
      }
    }
    // a few fine handling scratches
    for (let i = 0; i < 70; i++) {
      const x = r() * size;
      const y = r() * size;
      const len = (20 + r() * 140) * k;
      const ang = r() * Math.PI;
      g.strokeStyle = isRough ? `rgba(150,150,150,0.12)` : `rgba(210,214,218,0.10)`;
      g.lineWidth = 0.7 * k + 0.3;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = isRough ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / TOP_SPAN, 1 / TOP_SPAN);
    t.offset.set(0.5, 0.5);
    t.anisotropy = maxAniso;
    return t;
  };
  const castIron = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: grindTex(2048, false),
    metalness: 0.78,
    // the studio HDRI's soft boxes otherwise wash the grazing views to white
    envMapIntensity: 0.6,
    roughness: 1,
    roughnessMap: grindTex(1024, true),
  });
  // shadow depth from the top's underside: no self-shadow acne crawling over
  // the flat top, while the board and hand still shadow it
  castIron.shadowSide = THREE.BackSide;
  const castRaw = materials.paintedMetal(0x4b5057);
  castRaw.clearcoat = 0;
  castRaw.roughness = 0.8;
  castRaw.metalness = 0.35;
  const cabinetMat = materials.paintedMetal(0x2f3439);
  cabinetMat.clearcoat = 0.35;
  cabinetMat.clearcoatRoughness = 0.35;
  const cabinetEdge = materials.paintedMetal(0x24282c);
  const railMat = materials.anisoSteel(0xc2c8cf, 0);
  railMat.roughness = 0.45;
  const darkPoly = materials.polymer(0x17191c);
  const fenceFace = materials.polymer(0xe4e2dc);
  fenceFace.roughness = 0.6;
  const steelMat = materials.brushedSteel(0xc4cad1);
  steelMat.roughness = 0.42;
  // plain ground steel: a brushed/anisotropic map streaks like motion blur and
  // makes a STOPPED blade read as spinning
  const bladeMat = new THREE.MeshPhysicalMaterial({ color: 0xb4bbc3, metalness: 1, roughness: 0.34 });
  const carbideMat = new THREE.MeshPhysicalMaterial({ color: 0x4a4d52, metalness: 0.7, roughness: 0.35 });
  const motorMat = materials.paintedMetal(0x3d4a44);
  motorMat.clearcoat = 0.4;
  const beltMat = materials.rubber(0x15161a);
  const yellowMat = materials.paintedMetal(0xf2b51d);
  yellowMat.clearcoat = 0.3;
  const redMat = materials.paintedMetal(0xc8281e);
  const greenMat = materials.paintedMetal(0x2f9a4a);
  const cartMat = materials.polymer(0x2a2d31);
  const pawlMat = materials.aluminum(0xc9ced4);
  pawlMat.roughness = 0.55;
  const pcbMat = new THREE.MeshPhysicalMaterial({ color: 0x1f5a36, roughness: 0.5, metalness: 0.1, clearcoat: 0.6 });
  const capMat = new THREE.MeshPhysicalMaterial({ color: 0x2752a8, roughness: 0.4, clearcoat: 0.5 });
  const copperMat = new THREE.MeshPhysicalMaterial({ color: 0xc77b4a, metalness: 1, roughness: 0.35 });
  const springMat = materials.chrome(0xb9c0c8);
  springMat.roughness = 0.25;
  const insulMat = materials.polymer(0xe8e4d8);
  const wireRed = new THREE.MeshPhysicalMaterial({ color: 0xb02a22, roughness: 0.5 });
  const wireBlk = new THREE.MeshPhysicalMaterial({ color: 0x1c1d20, roughness: 0.5 });
  const fuseMat = new THREE.MeshStandardMaterial({ color: 0xf1ece2, metalness: 0.3, roughness: 0.3, emissive: 0x000000 });
  const plateMat = new THREE.MeshPhysicalMaterial({ color: 0xc8925a, metalness: 1, roughness: 0.3, emissive: 0x2a6cff, emissiveIntensity: 0 });

  const woodTex = canvasTex(256, 1024, (g, w, h) => {
    g.fillStyle = '#d9b483';
    g.fillRect(0, 0, w, h);
    const r = rng(7);
    for (let i = 0; i < 160; i++) {
      const x = r() * w;
      const wd = 0.6 + r() * 2.4;
      g.strokeStyle = r() < 0.5 ? `rgba(170,118,62,${0.18 + r() * 0.25})` : `rgba(236,206,160,${0.15 + r() * 0.2})`;
      g.lineWidth = wd;
      g.beginPath();
      g.moveTo(x, 0);
      for (let y = 0; y <= h; y += 32) g.lineTo(x + Math.sin(y * 0.01 + i) * 3, y);
      g.stroke();
    }
  });
  const woodMat = new THREE.MeshPhysicalMaterial({ map: woodTex, roughness: 0.72, metalness: 0, clearcoat: 0.05 });
  const endGrainMat = new THREE.MeshPhysicalMaterial({ color: 0xc59a66, roughness: 0.85 });

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: 0xd29a7c,
    roughness: 0.52,
    metalness: 0,
    sheen: 0.5,
    sheenColor: new THREE.Color(0xff9c84),
    sheenRoughness: 0.45,
    clearcoat: 0.08,
    clearcoatRoughness: 0.5,
    emissive: new THREE.Color(0x3a0c06),
    emissiveIntensity: 0.25,
  });
  let tipSkin = skinMat; // replaced in the hand build: the touching fingertip glows on its own
  const DRAIN_BLUE = new THREE.Color(0.03, 0.22, 0.82);
  // nail plates carry vertex colours (lunula, pink bed, pale free edge)
  const nailMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.35,
    clearcoat: 0.35,
    clearcoatRoughness: 0.3,
  });
  const sleeveMat = new THREE.MeshPhysicalMaterial({ color: 0x2c3c58, roughness: 0.92, sheen: 0.8, sheenColor: new THREE.Color(0x5c7096), sheenRoughness: 0.6 });

  // ---------------- static frame: cabinet ----------------
  const frame = new THREE.Group();
  group.add(frame);
  const CW = 1.53;
  const CH = TY - SKIRT - TOP_T - FLOOR; // cabinet height
  const cab = { front: null, left: null };
  const addPanel = (w, h, d, x, y, z, mat = cabinetMat) => {
    const m = beveledBox(w, h, d, mat, 0.012);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    frame.add(m);
    return m;
  };
  const yC = FLOOR + 0.12 + CH / 2;
  // base flare
  const baseFlare = beveledBox(CW + 0.12, 0.12, CW + 0.12, cabinetEdge, 0.03);
  baseFlare.position.set(0, FLOOR + 0.06, 0);
  frame.add(baseFlare);
  const hC = CH - 0.12;
  const yP = FLOOR + 0.12 + hC / 2;
  addPanel(CW, hC, 0.03, 0, yP, -CW / 2 + 0.015); // back
  cab.right = addPanel(0.03, hC, CW, CW / 2 - 0.015, yP, 0); // right
  cab.left = addPanel(0.03, hC, CW, -CW / 2 + 0.015, yP, 0);
  cab.front = new THREE.Group();
  frame.add(cab.front);
  {
    const fp = beveledBox(CW, hC, 0.03, cabinetMat, 0.012);
    fp.position.set(0, yP, CW / 2 - 0.015);
    cab.front.add(fp);
    // height handwheel
    const wheel = new THREE.Group();
    wheel.position.set(0.0, TY - 0.62, CW / 2 + 0.03);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 12, 48), steelMat);
    wheel.add(rim);
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.17, 8), steelMat);
      sp.position.set(Math.cos((i * TAU) / 3) * 0.085, Math.sin((i * TAU) / 3) * 0.085, 0);
      sp.rotation.z = (i * TAU) / 3 + Math.PI / 2;
      wheel.add(sp);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.05, 20), steelMat);
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.09, 16), darkPoly);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0.15, 0.06, 0.05);
    wheel.add(knob);
    const shaft = cylX(0.012, 0.06, steelMat);
    shaft.rotation.set(0, Math.PI / 2, 0);
    shaft.position.z = -0.02;
    wheel.add(shaft);
    cab.front.add(wheel);
    // a vent grille of slots
    for (let i = 0; i < 7; i++) {
      const s = beveledBox(0.5, 0.018, 0.01, cabinetEdge, 0.004);
      s.position.set(0, FLOOR + 0.45 + i * 0.05, CW / 2 + 0.002);
      cab.front.add(s);
    }
  }
  // tilt wheel on the right side
  {
    const w = new THREE.Group();
    cab.tilt = w;
    w.position.set(CW / 2 + 0.03, TY - 0.75, 0.1);
    w.rotation.y = Math.PI / 2;
    w.add(new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.016, 12, 48), steelMat));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.04, 20), steelMat);
    hub.rotation.x = Math.PI / 2;
    w.add(hub);
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.15, 8), steelMat);
      sp.position.set(Math.cos((i * TAU) / 3) * 0.075, Math.sin((i * TAU) / 3) * 0.075, 0);
      sp.rotation.z = (i * TAU) / 3 + Math.PI / 2;
      w.add(sp);
    }
    frame.add(w);
  }
  // dust port at the back
  const port = lathe([[0, 0], [0.11, 0], [0.11, 0.12], [0.095, 0.12], [0.095, 0.01], [0, 0.01]], cabinetEdge, 40);
  port.rotation.x = -Math.PI / 2;
  port.position.set(-0.3, FLOOR + 0.5, -CW / 2);
  frame.add(port);

  // ---------------- table top ----------------
  const tableG = new THREE.Group();
  frame.add(tableG);
  const TZ0 = -1.03;
  const TZ1 = 1.03;
  const SL = 0.42; // miter-slot centre offset
  const SW = 0.057;
  const INS = { x0: -0.14, x1: 0.14, z0: -0.5, z1: 0.56 };
  const tableTopY = TY - TOP_T;
  const mkTop = (xz, holes = []) => {
    const m = new THREE.Mesh(profileY(xz, TOP_T, holes), castIron);
    m.position.y = tableTopY;
    m.castShadow = true;
    m.receiveShadow = true;
    tableG.add(m);
    return m;
  };
  mkTop(rect(-0.75, TZ0, -SL - SW / 2, TZ1));
  mkTop(rect(-SL + SW / 2, TZ0, SL - SW / 2, TZ1), [rect(INS.x0 - 0.004, INS.z0 - 0.004, INS.x1 + 0.004, INS.z1 + 0.004)]);
  mkTop(rect(SL + SW / 2, TZ0, 0.75, TZ1));
  for (const sx of [-SL, SL]) {
    const fl = beveledBox(SW, 0.02, TZ1 - TZ0, castRaw, 0.003);
    fl.position.set(sx, TY - 0.03, 0);
    tableG.add(fl);
  }
  // skirt around the main table + ribs underneath
  const skirtY = TY - TOP_T - SKIRT / 2;
  const sk = (w, d, x, z) => {
    const m = beveledBox(w, SKIRT, d, castRaw, 0.01);
    m.position.set(x, skirtY, z);
    tableG.add(m);
    return m;
  };
  sk(1.5, 0.05, 0, TZ1 - 0.025);
  sk(1.5, 0.05, 0, TZ0 + 0.025);
  const skirtRight = sk(0.05, TZ1 - TZ0, 0.725, 0);
  const skirtLeft = sk(0.05, TZ1 - TZ0, -0.725, 0);
  for (const z of [-0.75, 0.72]) {
    const rb = beveledBox(1.4, SKIRT * 0.7, 0.03, castRaw, 0.008);
    rb.position.set(0, TY - TOP_T - SKIRT * 0.35, z);
    tableG.add(rb);
  }
  // throat-plate insert with its blade slot
  const insert = new THREE.Mesh(
    profileY(rect(INS.x0, INS.z0, INS.x1, INS.z1), 0.012, [rect(-0.008, -0.45, 0.008, 0.5)]),
    darkPoly,
  );
  insert.position.y = TY - 0.012;
  insert.receiveShadow = true;
  tableG.add(insert);
  const insertLine = beveledBox(0.004, 0.002, 0.14, yellowMat, 0.001);
  insertLine.position.set(0, TY + 0.0005, 0.42);
  tableG.add(insertLine);
  // wings
  const mkWing = (x0, x1) => {
    const g = new THREE.Group();
    const top = new THREE.Mesh(profileY(rect(x0, TZ0, x1, TZ1), TOP_T), castIron);
    top.position.y = tableTopY;
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);
    const xo = x0 < 0 ? x0 + 0.025 : x1 - 0.025;
    for (const [w, d, x, z] of [
      [x1 - x0, 0.05, (x0 + x1) / 2, TZ1 - 0.025],
      [x1 - x0, 0.05, (x0 + x1) / 2, TZ0 + 0.025],
      [0.05, TZ1 - TZ0, xo, 0],
    ]) {
      const m = beveledBox(w, SKIRT, d, castRaw, 0.01);
      m.position.set(x, skirtY, z);
      g.add(m);
    }
    for (let i = 1; i < 4; i++) {
      const rb = beveledBox(x1 - x0 - 0.06, SKIRT * 0.6, 0.025, castRaw, 0.006);
      rb.position.set((x0 + x1) / 2, TY - TOP_T - SKIRT * 0.3, TZ0 + (i * (TZ1 - TZ0)) / 4);
      g.add(rb);
    }
    tableG.add(g);
    return g;
  };
  const wingL = mkWing(-1.55, -0.752);
  const wingR = mkWing(0.752, 1.55);

  // fence rails + rip fence
  const railF = beveledBox(3.3, 0.07, 0.07, railMat, 0.012);
  railF.position.set(0.05, TY - 0.07, TZ1 + 0.06);
  frame.add(railF);
  const scale = beveledBox(2.4, 0.004, 0.035, fenceFace, 0.001);
  scale.position.set(0.5, TY - 0.033, TZ1 + 0.06);
  frame.add(scale);
  const railB = beveledBox(3.3, 0.05, 0.05, railMat, 0.01);
  railB.position.set(0.05, TY - 0.06, TZ0 - 0.04);
  frame.add(railB);
  const fence = new THREE.Group();
  frame.add(fence);
  {
    const body = beveledBox(0.07, 0.09, TZ1 - TZ0 + 0.04, cabinetEdge, 0.012);
    body.position.set(FENCE_X + 0.035, TY + 0.045, 0);
    fence.add(body);
    for (const sx of [FENCE_X + 0.002, FENCE_X + 0.068]) {
      const f = beveledBox(0.004, 0.085, TZ1 - TZ0, fenceFace, 0.0015);
      f.position.set(sx, TY + 0.046, 0);
      fence.add(f);
    }
    const head = beveledBox(0.16, 0.12, 0.12, cabinetEdge, 0.02);
    head.position.set(FENCE_X + 0.04, TY - 0.01, TZ1 + 0.1);
    fence.add(head);
    const handle = beveledBox(0.04, 0.03, 0.2, redMat, 0.012);
    handle.position.set(FENCE_X + 0.04, TY + 0.07, TZ1 + 0.18);
    handle.rotation.x = -0.35;
    fence.add(handle);
  }

  // switch box + status light under the front rail (left)
  const switchBox = beveledBox(0.26, 0.16, 0.08, cabinetEdge, 0.02);
  switchBox.position.set(-0.58, TY - 0.22, TZ1 + 0.06);
  frame.add(switchBox);
  const paddle = beveledBox(0.22, 0.09, 0.03, redMat, 0.012);
  paddle.position.set(-0.58, TY - 0.25, TZ1 + 0.115);
  frame.add(paddle);
  const startBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 20), greenMat);
  startBtn.rotation.x = Math.PI / 2;
  startBtn.position.set(-0.64, TY - 0.18, TZ1 + 0.105);
  frame.add(startBtn);
  const ledMat = new THREE.MeshBasicMaterial({ color: 0x40ff70, toneMapped: false });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 12), ledMat);
  led.position.set(-0.5, TY - 0.17, TZ1 + 0.105);
  frame.add(led);
  const led2Mat = new THREE.MeshBasicMaterial({ color: 0x40ff70, toneMapped: false });
  const led2 = new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 12), led2Mat);
  led2.position.set(-0.47, TY - 0.17, TZ1 + 0.105);
  frame.add(led2);

  // pivot shaft on a post from the base + front trunnion
  {
    const pin = cylX(0.03, 0.37, castRaw, 24);
    pin.position.set(-0.24, PIV.y, PIV.z);
    frame.add(pin);
    const post = beveledBox(0.08, PIV.y - FLOOR - 0.12, 0.1, castRaw, 0.012);
    post.position.set(-0.4, (PIV.y + FLOOR + 0.12) / 2 - 0.02, PIV.z);
    frame.add(post);
    // front trunnion
    const fr = new THREE.Mesh(
      profileX(
        [
          [0.6, TY - 0.2],
          [0.84, TY - 0.2],
          [0.84, TY - 0.5],
          [0.72, TY - 0.62],
          [0.6, TY - 0.5],
        ],
        0.05,
        { bevel: 0.008 },
      ),
      castRaw,
    );
    fr.position.x = -0.18;
    frame.add(fr);
    // retraction bumper (rubber) the block lands on
    const bump = beveledBox(0.07, 0.05, 0.08, materials.rubber(0x8a1f1a), 0.015);
    bump.position.set(-0.075, 2.274, 0.135);
    frame.add(bump);
    const bumpPost = beveledBox(0.05, 0.27, 0.05, castRaw, 0.008);
    bumpPost.position.set(-0.075, 2.114, 0.135);
    frame.add(bumpPost);
  }

  // ---------------- arbor block (pivots at PIV) ----------------
  const arm = new THREE.Group();
  arm.position.copy(PIV);
  frame.add(arm);
  const AO = new THREE.Vector3(0, AY - PIV.y, 0 - PIV.z); // arbor in arm space
  const MO = new THREE.Vector3(0, 1.85 - PIV.y, 0 - PIV.z); // motor axis in arm space
  {
    const len = Math.hypot(AO.y, AO.z);
    const ang = Math.atan2(AO.y, AO.z);
    const bar = beveledBox(0.05, 0.11, len, castRaw, 0.015);
    bar.position.set(-0.09, AO.y / 2, AO.z / 2);
    bar.rotation.x = -ang;
    arm.add(bar);
    const bossP = cylX(0.075, 0.07, castRaw, 32);
    bossP.position.set(-0.09, 0, 0);
    arm.add(bossP);
    const bossA = cylX(0.07, 0.12, castRaw, 32);
    bossA.position.set(-0.075, AO.y, AO.z);
    arm.add(bossA);
    const web = beveledBox(0.03, 0.18, 0.3, castRaw, 0.01);
    web.position.set(-0.09, AO.y * 0.68 - 0.06, AO.z * 0.68);
    web.rotation.x = -ang;
    arm.add(web);
  }
  // ---------------- motor: hangs under the arbor, rides the block ----------------
  const motor = new THREE.Group();
  motor.position.copy(MO);
  arm.add(motor);
  {
    const body = cylX(0.19, 0.42, motorMat, 48);
    body.position.x = -0.42;
    motor.add(body);
    for (let i = 0; i < 9; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.008, 8, 48), motorMat);
      rib.rotation.y = Math.PI / 2;
      rib.position.x = -0.6 + i * 0.045;
      motor.add(rib);
    }
    const bellA = lathe([[0, 0], [0.18, 0], [0.19, 0.03], [0.19, 0.04]], castRaw, 48);
    bellA.rotation.z = Math.PI / 2;
    bellA.position.x = -0.17;
    motor.add(bellA);
    const bellB = lathe([[0.19, 0], [0.19, 0.02], [0.15, 0.06], [0.06, 0.08], [0, 0.08]], castRaw, 48);
    bellB.rotation.z = Math.PI / 2;
    bellB.position.x = -0.65;
    motor.add(bellB);
    const jb = beveledBox(0.14, 0.08, 0.12, motorMat, 0.015);
    jb.position.set(-0.42, 0.22, 0);
    motor.add(jb);
    const cond = tubeAlong([[-0.42, 0.26, 0], [-0.44, 0.3, 0.1], [-0.5, 0.2, 0.4], [-0.55, -0.2, 0.6]], 0.014, wireBlk);
    motor.add(cond);
  }
  const motorPulley = new THREE.Group();
  motorPulley.position.set(-0.14, MO.y, MO.z);
  arm.add(motorPulley);
  {
    const p = cylX(0.065, 0.04, steelMat, 40);
    motorPulley.add(p);
    for (let i = 0; i < 4; i++) {
      const h = cylX(0.012, 0.045, darkPoly, 12);
      h.position.set(0, Math.cos((i * TAU) / 4) * 0.035, Math.sin((i * TAU) / 4) * 0.035);
      motorPulley.add(h);
    }
    const shaft = cylX(0.018, 0.06, steelMat, 16);
    shaft.position.x = -0.04;
    motorPulley.add(shaft);
  }

  // belt: hull around the two pulleys, in the belt plane
  {
    const pts = [];
    const add = (cy, cz, r) => {
      for (let i = 0; i < 40; i++) pts.push([cz + Math.sin((i / 40) * TAU) * r, cy + Math.cos((i / 40) * TAU) * r]);
    };
    add(MO.y, MO.z, 0.068);
    add(AO.y, AO.z, 0.053);
    const hl = hull(pts);
    const curve = new THREE.CatmullRomCurve3(
      hl.map(([z, y]) => new THREE.Vector3(-0.14, y, z)),
      true,
      'catmullrom',
      0.1,
    );
    const belt = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.011, 8, true), beltMat);
    belt.scale.set(1, 1, 1);
    arm.add(belt);
  }

  // the arbor: everything that spins with the blade
  const arbor = new THREE.Group();
  arbor.position.copy(AO);
  arm.add(arbor);
  const spin = new THREE.Group();
  arbor.add(spin);
  {
    const shaft = cylX(0.024, 0.2, steelMat, 24);
    shaft.position.x = -0.06;
    spin.add(shaft);
    const pul = cylX(0.05, 0.04, steelMat, 40);
    pul.position.x = -0.14;
    spin.add(pul);
    for (let i = 0; i < 3; i++) {
      const h = cylX(0.009, 0.045, darkPoly, 12);
      h.position.set(-0.14, Math.cos((i * TAU) / 3) * 0.028, Math.sin((i * TAU) / 3) * 0.028);
      spin.add(h);
    }
    const flIn = cylX(0.062, 0.01, steelMat, 40);
    flIn.position.x = -PLATE / 2 - 0.005;
    spin.add(flIn);
    const flOut = cylX(0.058, 0.01, steelMat, 40);
    flOut.position.x = PLATE / 2 + 0.005;
    spin.add(flOut);
    const nut = hexNut(0.04, 0.022, steelMat);
    nut.rotation.z = -Math.PI / 2;
    nut.position.x = PLATE / 2 + 0.021;
    spin.add(nut);
  }
  // blade body: 36-tooth profile, rotation increases phi (top moves +z)
  const bladeG = new THREE.Group();
  spin.add(bladeG);
  {
    const D = TAU / TEETH;
    const outline = [];
    for (let k = 0; k < TEETH; k++) {
      const p0 = k * D;
      const pts = [
        [p0 + 0.0 * D, R - 0.012],
        [p0 + 0.7 * D, R - 0.002],
        [p0 + 0.74 * D, R - 0.006],
        [p0 + 0.77 * D, R - 0.032],
        [p0 + 0.84 * D, R - 0.04],
        [p0 + 0.93 * D, R - 0.034],
      ];
      for (const [a, r] of pts) outline.push([r * Math.sin(a), r * Math.cos(a)]);
    }
    const holes = [arcZY(0.024, 0, TAU, 24).slice(0, -1)];
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4 + 0.4;
      const c = [Math.sin(a) * 0.29, Math.cos(a) * 0.29];
      holes.push(arcZY(0.012, 0, TAU, 12).slice(0, -1).map(([z, y]) => [z + c[0], y + c[1]]));
    }
    const body = new THREE.Mesh(profileX(outline, PLATE, { holes }), bladeMat);
    body.castShadow = true;
    bladeG.add(body);
    // carbide tips: one merged instanced set
    const tipGeo = new THREE.BoxGeometry(KERF, 0.014, 0.008);
    const tips = new THREE.InstancedMesh(tipGeo, carbideMat, TEETH);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let k = 0; k < TEETH; k++) {
      const a = k * D + 0.69 * D;
      const r = R - 0.008;
      q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), a);
      m4.compose(new THREE.Vector3(0, r * Math.cos(a), r * Math.sin(a)), q, new THREE.Vector3(1, 1, 1));
      tips.setMatrixAt(k, m4);
    }
    tips.castShadow = true;
    bladeG.add(tips);
  }
  // motion blur ring + signal glow (do not spin)
  const blurMat = new THREE.MeshBasicMaterial({
    color: 0x9aa1aa,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    map: canvasTex(256, 16, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.35, 'rgba(255,255,255,0.65)');
      gr.addColorStop(0.75, 'rgba(255,255,255,1)');
      gr.addColorStop(1, 'rgba(255,255,255,0.2)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }),
  });
  // RingGeometry UV is planar; build a ring whose U runs radially instead
  const ringGeo = (r0, r1, seg = 96) => {
    const g = new THREE.RingGeometry(r0, r1, seg, 1);
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      uv.setXY(i, (r - r0) / (r1 - r0), 0.5);
    }
    g.rotateY(Math.PI / 2);
    return g;
  };
  const blur = new THREE.Group();
  arbor.add(blur);
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(ringGeo(R - 0.05, R + 0.002), blurMat);
    m.position.x = sx * (KERF / 2 + 0.001);
    m.renderOrder = 2;
    m.userData.noOcclude = true;
    blur.add(m);
  }
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0x4f9cff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const glow = new THREE.Group();
  arbor.add(glow);
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(ringGeo(0.065, R + 0.004), glowMat);
    m.position.x = sx * (PLATE / 2 + 0.0015);
    m.renderOrder = 3;
    m.userData.noOcclude = true;
    glow.add(m);
  }

  // sawdust (hook only): the rising rear teeth throw chips up and over the
  // blade toward the operator. A pure function of ms: chip i is reborn every
  // DUST_LIFE ms, and no chip is born after the bite, so the stream cuts off
  // dead while the chips already in the air finish their arcs.
  const DUST_N = 320;
  const DUST_LIFE = 50; // ms of event time (stylised speed, not the real ~40 m/s)
  const dustHb = TY + BOARD_T - AY;
  const dustE = new THREE.Vector3(0, TY + BOARD_T + 0.004, -Math.sqrt(R * R - dustHb * dustHb));
  const dustDir = new THREE.Vector3(0, -dustE.z / R, dustHb / R); // tooth tangent there
  const dustMat = new THREE.MeshStandardMaterial({ color: 0xe6c690, roughness: 0.85 });
  const dust = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0055, 0.0022, 0.004), dustMat, DUST_N);
  dust.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dust.frustumCulled = false;
  dust.userData.noOcclude = true;
  group.add(dust);
  const dustSeed = [];
  {
    const rnd = rng(77);
    for (let i = 0; i < DUST_N; i++) {
      dustSeed.push({
        b: (i / DUST_N) * DUST_LIFE + rnd() * 0.15,
        v: 0.014 + 0.007 * rnd(),
        sx: (rnd() - 0.5) * 0.0024,
        tilt: (rnd() + rnd() - 1) * 0.16, // a tight jet, not a fan
        rx: rnd() * TAU,
        ry: rnd() * TAU,
        w: 0.15 + 0.25 * rnd(),
        s: 0.6 + 0.8 * rnd(),
      });
    }
  }
  const _dm = new THREE.Matrix4();
  const _dq = new THREE.Quaternion();
  const _de = new THREE.Euler();
  const _dp = new THREE.Vector3();
  const _ds = new THREE.Vector3();
  const DUST_G = 0.00042; // units / ms^2
  function poseDust(t, on) {
    dust.visible = on;
    if (!on) return;
    for (let i = 0; i < DUST_N; i++) {
      const c = dustSeed[i];
      let birth = c.b + Math.floor((t - c.b) / DUST_LIFE) * DUST_LIFE;
      if (birth > T_HIT) birth -= Math.ceil((birth - T_HIT) / DUST_LIFE) * DUST_LIFE;
      const age = t - birth;
      if (age < 0 || age >= DUST_LIFE) {
        _dm.makeScale(0, 0, 0);
        dust.setMatrixAt(i, _dm);
        continue;
      }
      const vy = dustDir.y * Math.cos(c.tilt) - dustDir.z * Math.sin(c.tilt);
      const vz = dustDir.y * Math.sin(c.tilt) + dustDir.z * Math.cos(c.tilt);
      _dp.set(
        dustE.x + c.sx * age,
        dustE.y + c.v * vy * age - 0.5 * DUST_G * age * age,
        dustE.z + c.v * vz * age,
      );
      _de.set(c.rx + c.w * age, c.ry + 0.7 * c.w * age, 0);
      _dq.setFromEuler(_de);
      const k = c.s * (1 - smooth((age - DUST_LIFE * 0.75) / (DUST_LIFE * 0.25)));
      _ds.set(k, k, k);
      _dm.compose(_dp, _dq, _ds);
      dust.setMatrixAt(i, _dm);
    }
    dust.instanceMatrix.needsUpdate = true;
  }

  // drive + sense plates (fixed to the block, beside the blade, below the table)
  const plates = new THREE.Group();
  arbor.add(plates);
  const plateGeo = profileX([...arcZY(0.25, 1.75, 2.45, 18), ...arcZY(0.13, 2.45, 1.75, 18)], 0.008, { bevel: 0.002 });
  const drivePlate = new THREE.Mesh(plateGeo, plateMat);
  drivePlate.position.x = -(PLATE / 2 + 0.012);
  plates.add(drivePlate);
  const sensePlate = new THREE.Mesh(plateGeo, plateMat);
  sensePlate.position.x = PLATE / 2 + 0.012;
  plates.add(sensePlate);
  {
    // insulating standoffs + a bracket bridging under the blade to the block
    const mid = [0.19 * Math.sin(2.1), 0.19 * Math.cos(2.1)];
    for (const sx of [-1, 1]) {
      const so = cylX(0.012, 0.03, insulMat, 16);
      so.position.set(sx * (PLATE / 2 + 0.031), mid[1], mid[0]);
      plates.add(so);
    }
    // bracket arm: from the block down-front, hidden mostly by the plates
  }

  // riving knife (rides the block)
  {
    const outer = arcZY(R + 0.05, -0.5, -1.2, 16);
    const inner = arcZY(R + 0.014, -1.2, -0.5, 16);
    const prof = [...outer, [-0.395, 0.05], [-0.335, 0.05], ...inner];
    const kn = new THREE.Mesh(profileX(prof, 0.0075, { bevel: 0.001 }), steelMat);
    kn.castShadow = true;
    arbor.add(kn);
    const clamp = beveledBox(0.08, 0.05, 0.08, castRaw, 0.008);
    clamp.position.set(-0.045, 0.055, -0.36);
    arbor.add(clamp);
  }

  // ---------------- brake cartridge ----------------
  // local frame: +y points at the arbor, the blade rim sits at local y = -R;
  // teeth pass the pawl travelling toward local -z.
  const CART_BETA = Math.atan2(0.94, 0.35);
  const cart = new THREE.Group();
  cart.rotation.x = CART_BETA;
  arbor.add(cart);
  const GAP = 0.03; // ~1/8 in from the teeth
  const Y0 = -(R + GAP); // pawl face at rest
  const HB = -(R + 0.31); // housing floor
  const HW = 0.09;
  const housingR = new THREE.Group();
  const housingL = new THREE.Group();
  cart.add(housingR, housingL);
  {
    // put the arc in order from z=+0.15 to z=-0.14
    const arcPts = arcZY(R + 0.02, Math.PI - 0.37, Math.PI + 0.34, 20);
    const prof = [[-0.14, HB], [0.15, HB], ...arcPts];
    const sideGeo = profileX(prof, 0.012, { bevel: 0.003 });
    const sR = new THREE.Mesh(sideGeo, cartMat);
    sR.position.x = HW / 2 - 0.006;
    housingR.add(sR);
    const sL = new THREE.Mesh(sideGeo, cartMat);
    sL.position.x = -HW / 2 + 0.006;
    housingL.add(sL);
    // perimeter band (floor + two ends), split so the cut can drop the left half
    for (const [hg, sx] of [
      [housingR, 1],
      [housingL, -1],
    ]) {
      const floor = beveledBox(HW / 2, 0.012, 0.29, cartMat, 0.004);
      floor.position.set((sx * HW) / 4, HB + 0.006, 0.005);
      hg.add(floor);
      const endA = beveledBox(HW / 2, 0.21, 0.012, cartMat, 0.004);
      endA.position.set((sx * HW) / 4, HB + 0.105, 0.144);
      hg.add(endA);
      const endB = beveledBox(HW / 2, 0.24, 0.012, cartMat, 0.004);
      endB.position.set((sx * HW) / 4, HB + 0.12, -0.134);
      hg.add(endB);
    }
    // warning stripe on the outer face (right side faces the viewer in close-ups)
    const stripe = beveledBox(0.002, 0.03, 0.22, yellowMat, 0.001);
    stripe.position.set(HW / 2 + 0.0005, HB + 0.07, 0.0);
    housingR.add(stripe);
    const stripeL = stripe.clone();
    stripeL.position.x = -HW / 2 - 0.0005;
    housingL.add(stripeL);
    // mounting pins into the block
    for (const z of [-0.08, 0.09]) {
      const pin = cylX(0.012, 0.12, steelMat, 16);
      pin.position.set(-0.07, HB + 0.09, z);
      cart.add(pin);
    }
  }
  // internals
  const pawlPivot = new THREE.Vector3(0, -(R + 0.1), 0.16);
  const pawl = new THREE.Group();
  pawl.position.copy(pawlPivot);
  cart.add(pawl);
  {
    const face = arcZY(-Y0, Math.PI - 0.27, Math.PI + 0.27, 20).map(([z, y]) => [z - pawlPivot.z, y - pawlPivot.y]);
    // face runs z from +0.1 down to -0.1 (phi pi-0.27 -> pi+0.27)
    const prof = [
      ...face,
      [-0.105 - pawlPivot.z, Y0 - 0.1 - pawlPivot.y],
      [0.02 - pawlPivot.z, Y0 - 0.115 - pawlPivot.y],
      [0.03, -0.025],
      [0.03, 0.02],
      [0.1 - pawlPivot.z, Y0 - pawlPivot.y - 0.004],
    ];
    const body = new THREE.Mesh(profileX(prof, 0.05, { bevel: 0.003 }), pawlMat);
    body.castShadow = true;
    pawl.add(body);
    // crush-zone holes as dark plugs on the faces
    for (const [z, y] of [
      [-0.12, -0.0],
      [-0.2, 0.02],
    ]) {
      for (const sx of [-1, 1]) {
        const h = new THREE.Mesh(new THREE.CircleGeometry(0.012, 20), darkPoly);
        h.rotation.y = (sx * Math.PI) / 2;
        h.position.set(sx * 0.0255, y, z);
        pawl.add(h);
      }
    }
    const boss = cylX(0.02, 0.055, steelMat, 20);
    pawl.add(boss);
  }
  // the spring: from the housing floor up to the pawl's back
  const springBase = new THREE.Vector3(0, HB + 0.012, -0.02);
  const springC = coil({ turns: 7, radius: 0.026, length: 1, wireRadius: 0.0045, segmentsPerTurn: 20 }, springMat);
  const spring = springC.mesh;
  cart.add(spring);
  const springCup = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.008, 20), steelMat);
  springCup.position.copy(springBase);
  cart.add(springCup);
  const springTop = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.03, 0.012, 20), steelMat);
  cart.add(springTop);
  // the restraining lever + fuse wire + contact post + capacitor + PCB
  const leverPivot = new THREE.Vector3(0, -(R + 0.14), -0.1);
  const lever = new THREE.Group();
  lever.position.copy(leverPivot);
  cart.add(lever);
  {
    const arm1 = beveledBox(0.02, 0.15, 0.022, steelMat, 0.005);
    arm1.position.set(0, -0.065, 0);
    lever.add(arm1);
    const hook = beveledBox(0.02, 0.022, 0.045, steelMat, 0.005);
    hook.position.set(0, 0.012, 0.02);
    lever.add(hook);
    const b = cylX(0.012, 0.03, steelMat, 16);
    lever.add(b);
  }
  const fusePostPos = new THREE.Vector3(0, HB + 0.03, -0.06);
  const fusePost = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.04, 16), copperMat);
  fusePost.position.copy(fusePostPos);
  cart.add(fusePost);
  const fuseA = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 1, 10), fuseMat);
  const fuseB = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 1, 10), fuseMat);
  const fuseAnchor = new THREE.Object3D();
  cart.add(fuseAnchor);
  cart.add(fuseA, fuseB);
  const fuseGlowMat = new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const fuseGlow = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), fuseGlowMat);
  fuseGlow.userData.noOcclude = true;
  cart.add(fuseGlow);
  const pcb = beveledBox(0.008, 0.11, 0.22, pcbMat, 0.002);
  pcb.position.set(-0.028, HB + 0.075, 0.0);
  cart.add(pcb);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.07, 24), capMat);
  cap.castShadow = true;
  cap.position.set(0.0, HB + 0.05, 0.1);
  cart.add(cap);
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.004, 24), steelMat);
  capTop.position.set(0, HB + 0.087, 0.1);
  cart.add(capTop);
  const capGlowMat = new THREE.MeshBasicMaterial({ color: 0x8fc0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const capGlow = new THREE.Mesh(new THREE.SphereGeometry(0.034, 16, 12), capGlowMat);
  capGlow.position.copy(cap.position);
  capGlow.userData.noOcclude = true;
  cart.add(capGlow);
  // the capacitor's lead runs as a flat trace across the board to the post
  const traceMat = new THREE.MeshPhysicalMaterial({ color: 0x8a5a36, metalness: 0.6, roughness: 0.55 });
  const strap = tubeAlong(
    [
      [-0.0225, HB + 0.085, 0.1],
      [-0.0225, HB + 0.1, 0.04],
      [-0.0225, HB + 0.07, -0.03],
      [-0.0225, HB + 0.035, -0.06],
    ],
    0.0022,
    traceMat,
    { tubularSegments: 24 },
  );
  strap.scale.x = 0.35;
  cart.add(strap);
  // leads from the plates to the cartridge
  {
    const pm = [0.19 * Math.sin(2.1), 0.19 * Math.cos(2.1)];
    const toCart = (pt) => {
      // cartridge-local point -> arbor-local
      const v = new THREE.Vector3(...pt).applyAxisAngle(new THREE.Vector3(1, 0, 0), CART_BETA);
      return [v.x, v.y, v.z];
    };
    const end = toCart([0, HB + 0.02, 0.14]);
    const lead1 = tubeAlong([[-(PLATE / 2 + 0.03), pm[1], pm[0]], [-0.05, pm[1] - 0.1, pm[0] - 0.12], [-0.05, end[1] - 0.04, end[2] + 0.1], [-0.03, end[1], end[2]]], 0.006, wireRed, { tubularSegments: 40 });
    const lead2 = tubeAlong([[PLATE / 2 + 0.03, pm[1], pm[0]], [0.06, pm[1] - 0.12, pm[0] - 0.1], [0.06, end[1] - 0.05, end[2] + 0.1], [0.03, end[1], end[2]]], 0.006, wireBlk, { tubularSegments: 40 });
    arbor.add(lead1, lead2);
  }

  // ---------------- the board + the hand (ride together) ----------------
  const rider = new THREE.Group();
  group.add(rider);
  const boardG = new THREE.Group();
  rider.add(boardG);
  const by = TY + BOARD_T / 2;
  const mkStrip = (x0, x1) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(x1 - x0, BOARD_T, BOARD_L, 2, 0.004), [woodMat]);
    m.material = woodMat;
    m.position.set((x0 + x1) / 2, by, 0);
    m.castShadow = true;
    m.receiveShadow = true;
    boardG.add(m);
    return m;
  };
  mkStrip(BOARD_X0, -KERF / 2);
  mkStrip(KERF / 2, FENCE_X - 0.001);
  // the uncut web inside the kerf, from the rear (operator) end to the blade
  const kerfFill = new THREE.Mesh(new THREE.BoxGeometry(KERF + 0.0004, BOARD_T - 0.0005, 1), endGrainMat);
  kerfFill.position.set(0, by, 0);
  boardG.add(kerfFill);

  // the hand: right hand, palm down, fingers pointing -z, index on the kerf line.
  // Each finger is ONE swept surface (no capsule seams or ball knuckles): a
  // spine that bends smoothly at each joint, an elliptical section that is
  // flatter on the palm side, bulges at the joints and a fuller fingertip pad,
  // and its own painted skin map (knuckle wrinkles, palm-side creases, pinker
  // tips). Nails are curved plates lifted off the same surface.
  const hand = new THREE.Group();
  rider.add(hand);
  const handInner = new THREE.Group(); // reflex pose pivots at the wrist
  hand.add(handInner);
  const fingerTips = {};
  let nick;
  {
    const sstep = (x) => {
      const q = clamp01(x);
      return q * q * (3 - 2 * q);
    };
    const keyed = (keys, s) => {
      if (s <= keys[0][0]) return keys[0][1];
      for (let i = 1; i < keys.length; i++) {
        if (s <= keys[i][0]) {
          const q = sstep((s - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]));
          return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * q;
        }
      }
      return keys[keys.length - 1][1];
    };
    const mkSkin = (map) => {
      const m = skinMat.clone();
      m.color.set(0xffffff);
      m.map = map;
      return m;
    };
    const SKIN = '#d39b7e';
    // soft blotchy variation every skin map starts from
    const mottle = (g, W, H, rr, n) => {
      g.fillStyle = SKIN;
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < n; i++) {
        const x = rr() * W;
        const y = rr() * H;
        const rad = 3 + rr() * 14;
        const col = rr() < 0.55 ? '190,104,86' : '236,192,164';
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, `rgba(${col},${0.06 + rr() * 0.08})`);
        gr.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = gr;
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      // fine freckle/pore speckle
      for (let i = 0; i < n * 3; i++) {
        g.fillStyle = `rgba(150,84,66,${0.05 + rr() * 0.07})`;
        g.fillRect(rr() * W, rr() * H, 1, 1);
      }
    };

    // f: { r, L: [proximal, middle, distal], pitch: [at base, PIP, DIP] }
    const fingerShape = (f) => {
      const [l1, l2, l3] = f.L;
      const r = f.r;
      const J = [0, l1, l1 + l2];
      const Lt = l1 + l2 + l3;
      const bw = 0.75 * r; // how far each joint's bend is smoothed
      const ang = (s) => f.pitch.reduce((a, p, i) => a + p * sstep((s - J[i]) / bw + 0.5), 0);
      const rk = [
        [-0.7 * r, 1.02],
        [0, 1.0],
        [l1 * 0.55, 0.9],
        [J[1], 0.95],
        [J[1] + l2 * 0.5, 0.85],
        [J[2], 0.875],
        [J[2] + l3 * 0.45, 0.83],
        [Lt, 0.86],
      ];
      const capLen = 0.86 * r;
      const rootCap = 0.9 * r; // closed, rounded root (the thumb's shows)
      const s0 = -0.7 * r - rootCap;
      const s1 = Lt + capLen;
      // ring stations: cosine-spaced over the root cap, even along the
      // finger, then cosine-spaced over the tip cap
      const S = [];
      const N1 = 72;
      const N2 = 16;
      const sR = -0.7 * r;
      for (let i = 0; i < 8; i++) S.push(sR - rootCap * Math.cos((Math.PI / 2) * (i / 8)));
      for (let i = 0; i <= N1; i++) S.push(sR + ((Lt - sR) * i) / N1);
      for (let i = 1; i <= N2; i++) S.push(Lt + capLen * Math.sin((Math.PI / 2) * (i / N2)));
      // integrate the spine (finger-local: root near origin, pointing -z)
      const C = [];
      let y = 0;
      let z = -s0;
      for (let i = 0; i < S.length; i++) {
        C.push({ s: S[i], y, z, a: ang(S[i]) });
        if (i + 1 < S.length) {
          const ds = S[i + 1] - S[i];
          const am = ang(S[i] + ds / 2);
          y -= Math.sin(am) * ds;
          z -= Math.cos(am) * ds;
        }
      }
      const spineAt = (s) => {
        let i = 1;
        while (i < C.length - 1 && C[i].s < s) i++;
        const A = C[i - 1];
        const B = C[i];
        const q = B.s === A.s ? 0 : Math.min(1, Math.max(0, (s - A.s) / (B.s - A.s)));
        return { y: A.y + (B.y - A.y) * q, z: A.z + (B.z - A.z) * q, a: A.a + (B.a - A.a) * q };
      };
      const padK = (s) => sstep((s - (J[2] + l3 * 0.2)) / (l3 * 0.6));
      // surface point at station s, angle th (0 = +x side, PI/2 = back/nail side)
      const surf = (s, th, off = 0) => {
        const c = spineAt(s);
        const cap =
          s > Lt
            ? Math.sqrt(Math.max(0, 1 - ((s - Lt) / capLen) ** 2))
            : s < sR
              ? Math.sqrt(Math.max(0, 1 - ((sR - s) / rootCap) ** 2))
              : 1;
        const rr = r * keyed(rk, Math.min(s, Lt)) * cap;
        const sn = Math.sin(th);
        const half = sn >= 0 ? rr * 0.9 : rr * (0.8 + 0.12 * padK(s));
        const px = Math.cos(th) * (rr * 1.06 + off);
        const pu = sn * (half + off);
        // U (the back of the finger) = (0, cos a, -sin a)
        return new THREE.Vector3(px, c.y + pu * Math.cos(c.a), c.z - pu * Math.sin(c.a));
      };
      const M = 32;
      const pos = [];
      const uv = [];
      const idx = [];
      for (let i = 0; i < S.length; i++) {
        for (let j = 0; j <= M; j++) {
          const th = (j / M) * TAU;
          const p = surf(S[i], th);
          pos.push(p.x, p.y, p.z);
          uv.push(j / M, (S[i] - s0) / (s1 - s0));
        }
      }
      for (let i = 0; i < S.length - 1; i++) {
        for (let j = 0; j < M; j++) {
          const a = i * (M + 1) + j;
          const b = a + M + 1;
          idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      // index-buffer offset of the ring band that starts at station s
      const bandAt = (s) => {
        let i = 0;
        while (i < S.length - 2 && S[i] < s) i++;
        return i * M * 6;
      };
      const v = (s) => (s - s0) / (s1 - s0);
      const c = spineAt(Lt);
      return { geo, surf, spineAt, bandAt, v, J, Lt, l3, r, capLen, span: s1 - s0, tip: new THREE.Vector3(0, c.y, c.z), tipR: r * 0.86 * 1.06 };
    };

    // the finger's own skin map: u wraps the section (0.25 = back, 0.75 = palm
    // side), v runs root -> tip
    const fingerTex = (shp, seed) =>
      canvasTex(256, 512, (g, W, H) => {
        const rr = rng(seed);
        mottle(g, W, H, rr, 170);
        const px = (s) => shp.v(s) * H;
        const unit = H * (shp.r / shp.span); // px per finger radius
        // knuckle wrinkles on the back: PIP strong, DIP lighter. Faint and
        // irregular: drawn lines read as stripes the moment they are uniform
        for (const [s, n, strength] of [[shp.J[1], 6, 1], [shp.J[2], 4, 0.65]]) {
          const y0 = px(s);
          const red = g.createRadialGradient(W * 0.25, y0, 0, W * 0.25, y0, unit * 1.1);
          red.addColorStop(0, `rgba(196,104,92,${0.26 * strength})`);
          red.addColorStop(1, 'rgba(196,104,92,0)');
          g.fillStyle = red;
          g.fillRect(0, y0 - unit * 1.2, W, unit * 2.4);
          g.filter = 'blur(0.6px)';
          for (let k = 0; k < n; k++) {
            const yy = y0 + (k - (n - 1) / 2) * unit * (0.16 + rr() * 0.08) + (rr() - 0.5) * 2;
            const hw = W * (0.035 + 0.04 * Math.sin((Math.PI * (k + 0.5)) / n) + rr() * 0.02);
            const cx = W * (0.25 + (rr() - 0.5) * 0.03);
            g.strokeStyle = `rgba(128,66,52,${(0.12 + rr() * 0.1) * strength})`;
            g.lineWidth = 0.8 + rr() * 0.6;
            g.beginPath();
            g.moveTo(cx - hw, yy + 2);
            g.quadraticCurveTo(cx, yy - 2.5, cx + hw, yy + 2);
            g.stroke();
          }
          g.filter = 'none';
        }
        // flexion creases on the palm side: base, PIP (double), DIP
        for (const [s, n] of [[0, 1], [shp.J[1], 2], [shp.J[2], 1]]) {
          for (let k = 0; k < n; k++) {
            const yy = px(s) + (k - (n - 1) / 2) * unit * 0.28;
            g.strokeStyle = 'rgba(128,66,52,0.26)';
            g.lineWidth = 1.1;
            g.beginPath();
            g.moveTo(W * 0.6, yy + 1);
            g.quadraticCurveTo(W * 0.75, yy - 1.5, W * 0.9, yy + 1);
            g.stroke();
          }
        }
        // pinker fingertip (blood close under thin skin) and nail-fold
        const tipY = px(shp.Lt - shp.l3 * 0.45);
        const tg = g.createLinearGradient(0, tipY, 0, H);
        tg.addColorStop(0, 'rgba(214,112,100,0)');
        tg.addColorStop(1, 'rgba(214,112,100,0.3)');
        g.fillStyle = tg;
        g.fillRect(0, tipY, W, H - tipY);
      });

    // a curved nail plate lifted off the finger surface
    const nailOf = (shp) => {
      const sA = shp.Lt - shp.l3 * 0.6; // cuticle
      const sB = shp.Lt + shp.capLen * 0.38; // free edge
      const thW = 0.6;
      const NS = 14;
      const NT = 12;
      const pos = [];
      const col = [];
      const idx = [];
      const lunula = new THREE.Color(0xdfb3a6);
      const bed = new THREE.Color(0xd59484);
      const edge = new THREE.Color(0xe3c9bd);
      const tmp = new THREE.Color();
      const thick = shp.r * 0.07;
      for (let i = 0; i <= NS; i++) {
        const q = i / NS;
        for (let j = 0; j <= NT; j++) {
          const w = j / NT;
          const th = Math.PI / 2 + (w - 0.5) * 2 * thW;
          // U-shaped cuticle: the plate starts further toward the tip at its sides
          const e = Math.abs(w - 0.5) * 2;
          const s = sA + (sB - sA) * (0.28 * e * e + q * (1 - 0.28 * e * e));
          // the plate's border dips just under the skin at the cuticle and
          // side folds, so it grows out of the finger instead of sitting on it
          const fold = sstep(q / 0.2) * sstep(Math.min(w, 1 - w) / 0.22);
          const p = shp.surf(s, th, thick * (1.15 * fold - 0.15));
          pos.push(p.x, p.y, p.z);
          if (q < 0.22) tmp.copy(lunula).lerp(bed, sstep(q / 0.22));
          else if (q > 0.88) tmp.copy(bed).lerp(edge, sstep((q - 0.88) / 0.1));
          else tmp.copy(bed);
          col.push(tmp.r, tmp.g, tmp.b);
        }
      }
      for (let i = 0; i < NS; i++) {
        for (let j = 0; j < NT; j++) {
          const a = i * (NT + 1) + j;
          const b = a + NT + 1;
          idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return new THREE.Mesh(geo, nailMat);
    };

    // palm + back of the hand: a superellipsoid pillow, domed on the back,
    // narrowing to the wrist, with the knuckle ridge and the thumb's mound
    const FING = [
      { key: 'index', x: -0.086, r: 0.0265, L: [0.122, 0.07, 0.056], pitch: [0.1, 0.17, 0.13], yaw: -0.06, y: 0.077, seed: 31 },
      { key: 'middle', x: -0.029, r: 0.0275, L: [0.134, 0.08, 0.06], pitch: [0.12, 0.19, 0.12], yaw: 0.0, y: 0.079, seed: 32 },
      { key: 'ring', x: 0.029, r: 0.0258, L: [0.126, 0.076, 0.058], pitch: [0.13, 0.18, 0.12], yaw: 0.05, y: 0.076, seed: 33 },
      { key: 'pinky', x: 0.083, r: 0.0222, L: [0.098, 0.056, 0.05], pitch: [0.17, 0.2, 0.12], yaw: 0.13, y: 0.07, seed: 34 },
    ];
    const palmTex = canvasTex(256, 256, (g, W, H) => mottle(g, W, H, rng(30), 220));
    const palmSkin = mkSkin(palmTex);
    {
      // poles on the sides (x), not on top: a pole on the back of the hand
      // pinches into a visible star of creases
      const palmGeo = new THREE.SphereGeometry(1, 72, 48);
      palmGeo.rotateZ(Math.PI / 2);
      const p = palmGeo.attributes.position;
      const se = (v, e) => Math.sign(v) * Math.abs(v) ** e;
      for (let i = 0; i < p.count; i++) {
        const x = se(p.getX(i), 0.5);
        const y = p.getY(i);
        const z = se(p.getZ(i), 0.55);
        const zz = z * 0.155; // -0.155 knuckles .. +0.155 wrist
        const kz = (zz + 0.155) / 0.31;
        const halfW = 0.127 - 0.024 * kz * kz;
        const xx = x * halfW;
        const top = 0.041 + 0.013 * (1 - x * x) * (1 - 0.4 * kz);
        let yy = y > 0 ? se(y, 0.8) * top : se(y, 0.7) * 0.036;
        if (y > 0) {
          for (const f of FING) yy += 0.011 * y * Math.exp(-(((xx - f.x) / 0.021) ** 2) - (((zz + 0.128) / 0.032) ** 2));
        } else {
          // thenar mound below the thumb, heel of the hand toward the wrist
          yy -= 0.01 * -y * Math.exp(-(((xx + 0.075) / 0.05) ** 2) - (((zz - 0.06) / 0.07) ** 2));
        }
        p.setXYZ(i, xx, yy, zz);
      }
      palmGeo.computeVertexNormals();
      const palm = new THREE.Mesh(palmGeo, palmSkin);
      palm.position.set(0, 0.06, -0.005);
      palm.rotation.x = 0.05;
      palm.castShadow = true;
      handInner.add(palm);
    }

    const addDigit = (f, root) => {
      const shp = fingerShape(f);
      const tex = fingerTex(shp, f.seed);
      const skin = mkSkin(tex);
      const mesh = new THREE.Mesh(shp.geo, skin);
      mesh.castShadow = true;
      if (f.key === 'index') {
        // the fingertip gets its own material so only the tip shows the drain
        tipSkin = mkSkin(tex);
        const split = shp.bandAt(shp.Lt - shp.l3 * 0.3);
        shp.geo.addGroup(0, split, 0);
        shp.geo.addGroup(split, shp.geo.index.count - split, 1);
        mesh.material = [skin, tipSkin];
      }
      root.add(mesh);
      root.add(nailOf(shp));
      const tip = new THREE.Object3D();
      tip.position.copy(shp.tip);
      root.add(tip);
      fingerTips[f.key] = { obj: tip, r: shp.tipR };
      return shp;
    };
    for (const f of FING) {
      const root = new THREE.Group();
      root.position.set(f.x, f.y, -0.14);
      root.rotation.y = f.yaw;
      handInner.add(root);
      const shp = addDigit(f, root);
      if (f.key === 'index') {
        const nm = new THREE.MeshPhysicalMaterial({ color: 0x8a1410, roughness: 0.4, clearcoat: 0.6 });
        // on the blade-side flank of the tip, where the tooth touched: a short
        // cut running down the side, the way the tooth was travelling
        nick = new THREE.Mesh(new THREE.CapsuleGeometry(0.0018, 0.009, 4, 8), nm);
        const sN = shp.Lt + shp.capLen * 0.3;
        const thN = Math.PI + 0.45;
        nick.position.copy(shp.surf(sN, thN, 0.0004));
        const c = shp.spineAt(sN);
        const T = new THREE.Vector3(0, -Math.sin(c.a), -Math.cos(c.a));
        const U = new THREE.Vector3(0, Math.cos(c.a), -Math.sin(c.a));
        nick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), U.multiplyScalar(0.85).add(T.multiplyScalar(0.5)).normalize());
        nick.visible = false;
        root.add(nick);
      }
    }
    // thumb: lies along the side of the hand, rolled so its nail faces out
    // and up, curling gently in toward the index finger
    {
      const root = new THREE.Group();
      root.position.set(-0.092, 0.045, 0.0);
      root.rotation.set(0.04, 0.3, 0.95);
      handInner.add(root);
      addDigit({ key: 'thumb', r: 0.029, L: [0.07, 0.058, 0.05], pitch: [0.05, 0.22, 0.2], seed: 35 }, root);
    }
    // wrist + forearm into a sleeve, rising toward the operator
    const wrist = new THREE.Group();
    wrist.position.set(0.0, 0.065, 0.13);
    wrist.rotation.x = -0.36;
    handInner.add(wrist);
    // forearm: one lofted elliptical tube that starts sunk inside the heel of
    // the hand (rounded, closed) and widens toward the elbow, so the back of
    // the hand runs into the wrist without a seam or a bracelet ridge
    {
      const key = [
        // [z, half-width, half-height]
        [-0.075, 0.066, 0.03],
        [0.0, 0.086, 0.044],
        [0.07, 0.09, 0.049],
        [0.2, 0.099, 0.057],
        [0.45, 0.108, 0.065],
      ];
      const at = (z, c) => keyed(key.map((k) => [k[0], k[c]]), z);
      const Z = [];
      const zA = key[0][0];
      const capF = 0.04;
      for (let i = 0; i < 8; i++) Z.push([zA - capF * Math.cos((Math.PI / 2) * (i / 8)), Math.sin((Math.PI / 2) * (i / 8))]);
      for (let i = 0; i <= 40; i++) Z.push([zA + ((0.45 - zA) * i) / 40, 1]);
      const M = 40;
      const pos = [];
      const uvs = [];
      const idx = [];
      Z.forEach(([z, cap], i) => {
        const zz = Math.max(zA, z);
        const w = at(zz, 1) * cap;
        const h = at(zz, 2) * cap;
        for (let j = 0; j <= M; j++) {
          const th = (j / M) * TAU;
          const sn = Math.sin(th);
          // flatter on the palm side, a soft ridge of tendons on top
          const hh = sn >= 0 ? h * (1 + 0.04 * Math.cos(3 * th)) : h * 0.88;
          pos.push(Math.cos(th) * w, sn * hh, z);
          uvs.push(j / M, i / (Z.length - 1));
        }
      });
      for (let i = 0; i < Z.length - 1; i++) {
        for (let j = 0; j < M; j++) {
          const a = i * (M + 1) + j;
          const b = a + M + 1;
          idx.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const fore = new THREE.Mesh(g, palmSkin);
      fore.castShadow = true;
      wrist.add(fore);
    }
    // a loose work-shirt sleeve with soft folds, running back toward the
    // operator and fading out (the person is out of shot; a closed rounded
    // end read as a stuffed tube)
    {
      const pts = [];
      const NP = 48;
      const LEN = 0.95;
      for (let i = 0; i <= NP; i++) {
        const q = i / NP;
        const y = q * LEN;
        const r = 0.116 + 0.012 * sstep(q / 0.08) + 0.014 * sstep((q - 0.3) / 0.6);
        pts.push(new THREE.Vector2(r, y));
      }
      const sleeveGeo = new THREE.LatheGeometry(pts, 56);
      const p = sleeveGeo.attributes.position;
      const fr = rng(41);
      const folds = [...Array(7)].map(() => ({ y: 0.1 + fr() * 0.6, ph: fr() * TAU, a: 0.004 + fr() * 0.005, tilt: (fr() - 0.5) * 0.08 }));
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const rad = Math.hypot(x, z);
        if (rad < 1e-6) continue;
        const ph = Math.atan2(z, x);
        // compression folds: ridges that wander around the sleeve
        let d = 0;
        for (const f of folds) {
          const yy = y - f.y - f.tilt * Math.cos(ph);
          d += f.a * Math.exp(-((yy / 0.022) ** 2)) * (0.6 + 0.4 * Math.cos(ph * 2 + f.ph));
        }
        const k = (rad + d) / rad;
        p.setXYZ(i, x * k, y, z * k);
      }
      sleeveGeo.computeVertexNormals();
      sleeveGeo.rotateX(Math.PI / 2);
      sleeveGeo.translate(0, 0, 0.2);
      const fade = canvasTex(4, 128, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, '#fff');
        gr.addColorStop(0.5, '#fff');
        gr.addColorStop(0.95, '#000');
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
      });
      fade.colorSpace = THREE.NoColorSpace;
      fade.flipY = false;
      const sleeveFabric = sleeveMat.clone();
      sleeveFabric.alphaMap = fade;
      sleeveFabric.transparent = true;
      sleeveFabric.alphaTest = 0.02;
      sleeveFabric.side = THREE.DoubleSide;
      sleeveFabric.depthWrite = false;
      const sleeve = new THREE.Mesh(sleeveGeo, sleeveFabric);
      sleeve.scale.set(1.12, 0.82, 1);
      sleeve.castShadow = true;
      sleeve.userData.noOcclude = true;
      wrist.add(sleeve);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.116, 0.006, 8, 48), sleeveMat);
      cuff.position.z = 0.205;
      cuff.scale.set(1.12, 0.82, 1);
      wrist.add(cuff);
    }
  }
  // place the hand on the board: index fingertip on the kerf line
  hand.position.set(0, 0, 0);
  group.updateMatrixWorld(true);
  const tipW = new THREE.Vector3();
  fingerTips.index.obj.getWorldPosition(tipW);
  const HAND_X = 0.012 - tipW.x;
  hand.position.set(HAND_X, TY + BOARD_T + 0.0, 0);
  group.updateMatrixWorld(true);
  fingerTips.index.obj.getWorldPosition(tipW);
  // rider z at contact: fingertip sphere first touches the blade rim
  const rTip = fingerTips.index.r;
  const dx = Math.max(0, tipW.x - KERF / 2);
  const rEff = Math.sqrt(Math.max(1e-6, rTip * rTip - dx * dx));
  const dyTip = tipW.y - AY;
  const zTipContact = Math.sqrt((R + rEff) ** 2 - dyTip * dyTip);
  const Z_CONTACT = zTipContact - tipW.z; // rider offset at t = 0
  // board placed so the hand sits on its rear half
  boardG.position.z = 0.25 - BOARD_L / 2; // board's operator end 0.25 behind the palm
  // blade front at board mid-height (rider-independent)
  const hMid = TY + BOARD_T / 2 - AY;
  const zBladeFront = Math.sqrt(R * R - hMid * hMid);

  // ---------------- the HUD: clock + scope (DOM, top-right of the canvas) ----------------
  // A DOM readout rather than a sprite: sprites are re-rendered as quads by the
  // GTAO and depth-of-field passes (a dark square), and DOM text stays crisp.
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const hudEl = document.createElement('div');
  hudEl.className = 'tssb-hud';
  hudEl.dataset.plateHide = ''; // make-plates.mjs drops it from the clean card image
  Object.assign(hudEl.style, {
    position: 'absolute',
    top: '11%',
    right: '3.5%',
    width: 'clamp(170px, 21vw, 290px)',
    padding: '10px 14px 12px',
    borderRadius: '14px',
    background: 'rgba(12,14,18,0.78)',
    border: '2px solid #8fa3bf',
    color: '#f2f4f8',
    fontFamily: '"Segoe UI", Arial, sans-serif',
    textAlign: 'center',
    pointerEvents: 'none',
    zIndex: '3',
    boxSizing: 'border-box',
  });
  const hudTime = document.createElement('div');
  Object.assign(hudTime.style, { fontWeight: '700', fontSize: 'clamp(22px, 2.6vw, 38px)', lineHeight: '1.1', fontVariantNumeric: 'tabular-nums' });
  const hudPhase = document.createElement('div');
  Object.assign(hudPhase.style, { fontWeight: '700', fontSize: 'clamp(9px, 0.85vw, 12.5px)', letterSpacing: '0.06em', marginTop: '4px' });
  const scopeSvg = document.createElementNS(SVG_NS, 'svg');
  scopeSvg.setAttribute('viewBox', '0 0 260 96');
  Object.assign(scopeSvg.style, { width: '100%', height: 'auto', marginTop: '8px', display: 'block' });
  scopeSvg.innerHTML =
    '<text x="2" y="12" fill="#9fc4ff" font-size="11" font-weight="600" font-family="Segoe UI, Arial, sans-serif">BLADE SIGNAL · 200 kHz</text>' +
    '<line x1="0" y1="60" x2="260" y2="60" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>' +
    '<line x1="0" y1="40.8" x2="260" y2="40.8" stroke="#ff6b3d" stroke-width="1.6" stroke-dasharray="6 5"/>' +
    '<text x="258" y="36" fill="#ff6b3d" font-size="10" font-weight="600" text-anchor="end" font-family="Segoe UI, Arial, sans-serif">THRESHOLD</text>' +
    '<path class="tssb-trace" fill="none" stroke="#6fb1ff" stroke-width="2.2" stroke-linejoin="round"/>';
  const tracePath = scopeSvg.querySelector('.tssb-trace');
  hudEl.append(hudTime, hudPhase, scopeSvg);
  const hudHost = stage?.labelRenderer?.domElement;
  if (hudHost) hudHost.appendChild(hudEl);
  // the hook's impact flash: a warm burst centred on the touch point, the
  // instant the teeth bite (sells the bang the real cartridge makes)
  const flashEl = document.createElement('div');
  flashEl.dataset.plateHide = '';
  Object.assign(flashEl.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '2', opacity: '0', display: 'none' });
  if (hudHost) hudHost.appendChild(flashEl);
  scene.addEventListener?.('removed', () => {
    hudEl.remove();
    flashEl.remove();
  });
  function fmtMs(t) {
    if (t <= 0) return '0.000 ms';
    if (t < 1) return `${t.toFixed(3)} ms`;
    if (t < 10) return `${t.toFixed(2)} ms`;
    return `${Math.round(t)} ms`;
  }
  let hudKey = '';
  function drawHud(t, phase, accent, scope, override = null) {
    const timeTxt = override ?? fmtMs(t);
    const key = `${timeTxt}|${phase}|${scope}|${t.toFixed(4)}`;
    if (key === hudKey) return;
    hudKey = key;
    hudTime.textContent = timeTxt;
    hudPhase.textContent = phase;
    hudPhase.style.color = accent;
    hudEl.style.borderColor = accent;
    scopeSvg.style.display = scope ? 'block' : 'none';
    if (scope) {
      // last 40 us of the blade signal; envelope 1 = 32 px
      const W = 0.04;
      const N = 160;
      let d = '';
      for (let i = 0; i <= N; i++) {
        const sT = t - W + (W * i) / N;
        const y = 60 - 32 * signalA(sT) * Math.sin(TAU * 0.2 * (sT * 1000));
        d += `${i ? 'L' : 'M'}${((260 * i) / N).toFixed(1)} ${y.toFixed(1)}`;
      }
      tracePath.setAttribute('d', d);
    }
  }

  // ---------------- callouts ----------------
  const labels = calloutSets(['exterior', 'inside', 'sense', 'touch', 'cartridge', 'stop', 'nick']);
  const L = (set, parent, text, pos, dir, len) => labels.add(set, parent, text, pos, dir, len);
  const tipAnchor = new THREE.Object3D();
  tipAnchor.position.set(-fingerTips.index.r * 1.25, -fingerTips.index.r * 0.1, fingerTips.index.r * 0.2); // just outside the skin, blade side
  fingerTips.index.obj.add(tipAnchor);
  const bladeLab = L('exterior', arbor, 'Blade · 10 in, 4000 rpm', [0, R * Math.cos(-0.25), R * Math.sin(-0.25)], 70, 70);
  const knifeLab = L('exterior', arbor, 'Riving knife', [0, 0.3, -0.279], 90, 60);
  L('exterior', tipAnchor, 'Fingertip', [0, 0, 0], 220, 60);
  L('inside', motor, 'Motor', [-0.42, -0.19, 0.0], 250, 60);
  L('inside', arm, 'Drive belt', [-0.14, AO.y * 0.5, AO.z * 0.5 + 0.04], 210, 60);
  L('inside', arm, 'Arbor block (pivots)', [-0.09, 0.0, 0.0], 160, 60);
  L('inside', plates, 'Coupling plates', [-0.02, 0.19 * Math.cos(2.1), 0.19 * Math.sin(2.1)], 250, 60);
  L('inside', cart, 'Brake cartridge', [-0.05, HB + 0.1, 0], 120, 60);
  const senseLabs = [];
  senseLabs.push(L('sense', drivePlate, 'Drive plate · 200 kHz in', [-0.011, 0.2 * Math.cos(1.85), 0.2 * Math.sin(1.85)], 105, 90));
  senseLabs.push(L('sense', sensePlate, 'Sense plate', [0.011, 0.2 * Math.cos(2.35), 0.2 * Math.sin(2.35)], 340, 80));
  senseLabs.push(L('sense', arbor, 'Blade carries the signal', [0.006, -0.06, 0.33], 330, 70));
  // anchored at the touch point on the rim (the hand sweeps toward this close
  // camera during the approach, which would fling a fingertip-anchored pill)
  {
    const k = R / Math.hypot(dyTip, zTipContact);
    L('touch', arbor, 'Skin drains the signal', [-0.012, dyTip * k, zTipContact * k], 335, 60);
  }
  L('touch', arbor, 'Blade', [0, R * Math.cos(0.45), R * Math.sin(0.45)], 95, 60);
  L('cartridge', cap, 'Capacitor', [0, 0.03, 0], 330, 60);
  L('cartridge', fuseAnchor, 'Fuse wire · 0.25 mm', [0, 0, 0], 290, 80);
  L('cartridge', spring, 'Spring · ~150 lb', [0, 0, 0], 215, 90);
  L('cartridge', lever, 'Release lever', [0, -0.08, 0], 175, 90);
  L('cartridge', pawl, 'Aluminium pawl', [0, 0.03, -0.17], 135, 70);
  L('stop', pawl, 'Pawl in the teeth', [0, 0.03, -0.17], 200, 70);
  L('stop', arm, 'Arbor block drops', [-0.09, AO.y * 0.6, AO.z * 0.6], 250, 70);
  const nickLab = L('nick', tipAnchor, 'A nick, not a finger', [0, 0, 0], 60, 70);

  // ---------------- state + pose ----------------
  const state = {
    ms: MS_START,
    reveal: 0, // 1 = cabinet front/left + left wing hidden
    cut: 0, // 1 = cartridge opened from the right (+ right cabinet side hidden), 2 = left half hidden
    sig: 0, // 1 = blade-signal glow + scope shown
    impact: 0, // 1 = hook: blur until the bite, jolt + flash, clock freezes at the stop
    hudOn: 1,
    alpha: 1,
  };
  const hidable = [cab.front, cab.left, cab.right, cab.tilt, wingL, wingR, skirtLeft, skirtRight, housingR, housingL];
  const setNoOcc = (obj, on) => obj.traverse((o) => (o.userData.noOcclude = on || o.userData.keepNoOcc || false));
  // remember which meshes were noOcclude by design
  group.traverse((o) => {
    if (o.userData.noOcclude) o.userData.keepNoOcc = true;
  });

  let labelMode = false;
  const _p = new THREE.Vector3();
  const _q = new THREE.Vector3();
  function apply() {
    const t = state.ms;
    const reveal = state.reveal > 0.5;
    const cutOn = state.cut > 0.5 && state.cut < 1.5;
    const cutLeft = state.cut > 1.5;
    cab.front.visible = !reveal;
    cab.left.visible = !reveal;
    wingL.visible = !reveal;
    skirtLeft.visible = !reveal;
    // the cartridge is opened from the RIGHT (the arbor block hides its left face)
    housingR.visible = !cutOn;
    housingL.visible = !cutLeft;
    cab.right.visible = !cutOn;
    cab.tilt.visible = !cutOn;
    wingR.visible = !cutOn;
    skirtRight.visible = !cutOn;
    for (const h of hidable) setNoOcc(h, !h.visible);

    // ---- feed + hand ----
    const tc = Math.min(t, T_REFLEX);
    const zr = Z_CONTACT - V_FEED * tc - V_FEED * 40 * win(t, T_REFLEX, T_REFLEX + 60);
    // hook only: the cartridge firing jolts the whole saw (the bite, then the
    // arbor block slamming into its bumper at the end of the drop)
    const imp = state.impact > 0.5;
    let jy = 0;
    let jz = 0;
    if (imp && t > T_HIT) {
      const k = t - T_HIT;
      const e1 = Math.exp(-k / 2.2);
      jy = 0.016 * e1 * Math.sin((k / 1.5) * Math.PI);
      jz = -0.01 * e1 * Math.sin((k / 2.1) * Math.PI + 0.5);
      if (t > 9) jy -= 0.007 * Math.exp(-(t - 9) / 2) * Math.sin(((t - 9) / 1.4) * Math.PI);
    }
    frame.position.set(0, jy, jz);
    rider.position.y = jy;
    rider.position.z = zr + jz;
    // the reflex: hand lifts and pulls back toward the operator
    const fl = win(t, T_REFLEX, T_REFLEX + 110);
    handInner.position.set(0, 0.08 * fl, 0.1 * fl);
    handInner.rotation.x = 0.22 * fl;
    hand.position.z = 0;
    // kerf web: from the board's rear end up to where the blade has cut
    const tCut = Math.min(t, 1.0);
    const zCutWorld = zBladeFront;
    const zr2 = Z_CONTACT - V_FEED * tCut;
    const localFront = zCutWorld - zr2 - boardG.position.z; // board-local z of the cut front
    const z0 = Math.max(-BOARD_L / 2, localFront);
    const z1 = BOARD_L / 2 - 0.004;
    const lenK = Math.max(0.0005, z1 - z0);
    kerfFill.scale.z = lenK;
    kerfFill.position.z = (z0 + z1) / 2;
    kerfFill.visible = z1 - z0 > 0.002;
    nick.visible = t > T_FIRE;

    // ---- arbor block + blade ----
    const dA = dropAngle(t);
    arm.rotation.x = dA;
    spin.rotation.x = bladeAngle(t); // relative to the block: locked to the pawl once stopped
    motorPulley.rotation.x = (bladeAngle(t) * 0.053) / 0.068;
    const sp = bladeSpeed(t);
    // the slow-motion steps fade the blur into visible teeth before the touch;
    // the hook keeps the full-speed blur right up to the bite, so the stop is a hard cut
    const bl = imp ? 1 : t < -2 ? 1 - win(t, -14, -2) : 0;
    blurMat.opacity = 0.88 * bl * sp;
    blur.visible = blurMat.opacity > 0.01;
    poseDust(t, imp);

    // ---- signal ----
    const A = signalA(t);
    const sigOn = state.sig > 0.5;
    glow.visible = sigOn && t < 5;
    glowMat.opacity = 0.11 * A * (t < T_FIRE ? 1 : 1 - win(t, T_FIRE, 0.3));
    plateMat.emissiveIntensity = sigOn ? 1.6 * A : 0;
    const drain = sigOn && t >= 0 ? win(t, 0, 0.004) * (1 - win(t, 0.25, 0.6)) : 0;
    // a cool blue tint on the skin, not a white-out
    // lerp FROM the skin's own emissive so the tip is seamless at rest
    tipSkin.emissive.copy(skinMat.emissive).lerp(DRAIN_BLUE, drain);
    tipSkin.emissiveIntensity = 0.25 + 0.3 * drain;

    // ---- cartridge ----
    const surge = t >= T_FIRE ? 1 - win(t, T_MELT, 0.2) : 0;
    capGlowMat.opacity = 0.45 * surge;
    capGlow.visible = surge > 0.01;
    const heat = t >= T_FIRE ? win(t, T_FIRE, T_MELT) : 0;
    const cool = t > T_MELT ? 1 - win(t, T_MELT, 0.4) : 1;
    fuseMat.emissive.setRGB(3.2 * heat * cool, 1.4 * heat * heat * cool, 0.4 * heat * heat * heat * cool);
    fuseMat.color.setRGB(1 - 0.4 * heat, 0.95 - 0.5 * heat, 0.9 - 0.6 * heat);
    fuseGlowMat.opacity = 0.6 * heat * cool * (t > T_MELT ? 1 - smooth((t - T_MELT) / 0.15) : 1);
    fuseGlow.visible = fuseGlowMat.opacity > 0.01;
    const leverRot = t > T_MELT ? 0.55 * smooth((t - T_MELT) / 0.25) : 0;
    lever.rotation.x = leverRot;
    // fuse wire: lever tip -> post, splits at T_MELT and the halves recoil
    lever.updateMatrix();
    _p.set(0, -0.135, 0).applyMatrix4(lever.matrix);
    _q.copy(fusePostPos).add(new THREE.Vector3(0, 0.015, 0));
    const broken = t > T_MELT;
    const rec = broken ? smooth((t - T_MELT) / 0.15) : 0;
    const mid = _p.clone().lerp(_q, 0.5);
    const placeSeg = (m, a, b) => {
      const d = b.clone().sub(a);
      const len = d.length();
      m.position.copy(a).addScaledVector(d, 0.5);
      m.scale.set(1, Math.max(0.0005, len), 1);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    };
    const gapK = broken ? 0.18 + 0.5 * rec : 0;
    fuseAnchor.position.copy(mid);
    placeSeg(fuseA, _p, mid.clone().lerp(_p, gapK));
    placeSeg(fuseB, mid.clone().lerp(_q, gapK), _q);
    fuseGlow.position.copy(mid);
    // pawl
    const pt = pawlTravel(t);
    const swing = 0.19 * Math.min(pt, 1) + 0.15 * Math.max(0, pt - 1);
    pawl.rotation.x = swing;
    // spring: from its base cup to the pawl's back face
    pawl.updateMatrix();
    _p.set(0, Y0 - 0.115 - pawlPivot.y + 0.01, -0.02 - pawlPivot.z).applyMatrix4(pawl.matrix);
    const sb = springBase;
    const dir = _p.clone().sub(sb);
    const slen = dir.length();
    spring.position.copy(sb).addScaledVector(dir, 0.5);
    spring.scale.set(1, slen, 1);
    spring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    springTop.position.copy(_p);
    springTop.quaternion.copy(spring.quaternion);

    // the hook's blade/knife labels go once the blade has dropped out of sight
    // the nick's label only exists once there is a nick (and the approaching
    // hand starts behind this close camera, which would fling the pill)
    if (labelMode === 'nick') nickLab.visible = t > T_FIRE;
    // the plates are the subject only until the block drops them out of this tight shot
    if (labelMode === 'sense') for (const c of senseLabs) c.visible = t < 0.8;
    if (labelMode === 'exterior') {
      const gone = t > 2.5;
      bladeLab.visible = !gone;
      knifeLab.visible = !gone;
    }

    // ---- status light ----
    const fired = t >= T_FIRE;
    const blink = fired ? (Math.floor(t / 40) % 2 === 0 ? 1 : 0.15) : 1;
    ledMat.color.setRGB(fired ? 3 * blink : 0.25, fired ? 0.15 * blink : 2.2, fired ? 0.1 * blink : 0.45);
    led2Mat.color.setRGB(fired ? 3 * blink : 0.25, fired ? 0.15 * blink : 2.2, fired ? 0.1 * blink : 0.45);

    // ---- HUD ----
    hudEl.style.opacity = String(state.alpha);
    hudEl.style.display = state.hudOn > 0.5 ? 'block' : 'none';
    let phase = 'CUTTING WOOD · SIGNAL STEADY';
    let accent = '#8fa3bf';
    if (t >= 0 && t < T_FIRE) [phase, accent] = [t < T_LOW ? 'SKIN TOUCHES A TOOTH' : 'SIGNAL UNDER THRESHOLD', '#6fb1ff'];
    else if (t >= T_FIRE && t < T_REL) [phase, accent] = ['FIRE · FUSE WIRE MELTS', '#ff6b3d'];
    else if (t >= T_REL && t < T_HIT) [phase, accent] = ['SPRING SWINGS THE PAWL', '#ff6b3d'];
    else if (t >= T_HIT && t < T_STOP) [phase, accent] = ['TEETH BITE · BLADE STOPPING', '#ffb454'];
    else if (t >= T_STOP && t < 12) [phase, accent] = ['STOPPED · BLADE DROPPING', '#ffd27a'];
    else if (t >= 12 && t < T_REFLEX) [phase, accent] = ['BLADE BELOW THE TABLE', '#7ddfc4'];
    else if (t >= T_REFLEX) [phase, accent] = ['YOUR REFLEX STARTS NOW', '#c9a0ff'];
    // hook: the readout is the blade's rpm, slammed to 0 and stamped with the stop time
    if (imp) {
      if (t < 0) phase = 'CUTTING WOOD';
      else if (t < T_STOP) [phase, accent] = ['SKIN TOUCHES A TOOTH', '#ff5a36'];
      else [phase, accent] = [t < T_REFLEX ? 'STOPPED IN 3.2 ms' : 'STOPPED IN 3.2 ms · NOW YOU FLINCH', '#ff5a36'];
    }
    const rpmTxt = imp ? `${(Math.round((4000 * sp) / 10) * 10).toLocaleString('en-US')} rpm` : null;
    drawHud(t, phase, accent, sigOn, rpmTxt);
    hudPhase.style.fontSize = imp && t >= T_STOP ? 'clamp(11px, 1.15vw, 17px)' : 'clamp(9px, 0.85vw, 12.5px)';
    const flashK = imp && t >= T_HIT ? Math.exp(-(t - T_HIT) / 1.6) * state.alpha : 0;
    // a big portrait frame (the 1080x1920 short export) gets a bigger HUD on
    // the LEFT: the right corner belongs to the export's Follow popup. Phones
    // (narrow portrait) and desktop keep the normal top-right readout.
    const hw = hudHost?.clientWidth ?? 0;
    const hh = hudHost?.clientHeight ?? 0;
    const bigPortrait = hh > hw && hw > 700;
    const baseScale = bigPortrait ? Math.min(2, hw / 560) : 1;
    hudEl.style.left = bigPortrait ? '4%' : 'auto';
    hudEl.style.right = bigPortrait ? 'auto' : '3.5%';
    hudEl.style.top = bigPortrait ? '13%' : '11%';
    hudEl.style.transformOrigin = bigPortrait ? 'top left' : 'top right';
    const punch = imp && t >= T_HIT ? 1 + 0.14 * Math.exp(-(t - T_HIT) / 3) : 1;
    hudEl.style.transform = baseScale * punch !== 1 ? `scale(${(baseScale * punch).toFixed(3)})` : '';
    hudTime.style.color = imp && t >= T_STOP ? '#ff5a36' : '';
    if (flashK > 0.01 && stage?.camera && hudHost) {
      // centre on the touch point: project through the camera into the CANVAS
      // rect, then offset into the overlay host (the two are not the same box)
      _p.set(0, AY + dyTip, zTipContact).project(stage.camera);
      const cr = stage.renderer.domElement.getBoundingClientRect();
      const hr = hudHost.getBoundingClientRect();
      const fx = (cr.left - hr.left + (_p.x * 0.5 + 0.5) * cr.width).toFixed(0);
      const fy = (cr.top - hr.top + (-_p.y * 0.5 + 0.5) * cr.height).toFixed(0);
      flashEl.style.display = 'block';
      const rad = Math.round(cr.height * 0.8);
      flashEl.style.background = `radial-gradient(circle ${rad}px at ${fx}px ${fy}px, rgba(255,247,232,0.95) 0%, rgba(255,214,170,0.55) 14%, rgba(255,190,140,0.18) 38%, rgba(255,190,140,0) 70%)`;
      flashEl.style.opacity = (0.85 * flashK).toFixed(3);
    } else {
      flashEl.style.display = 'none';
    }
  }
  apply();

  return {
    group,
    state,
    parts: { blade: bladeG, spin, arm, pawl, lever, spring, hand, handInner, rider, board: boardG, cart, hudEl },
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    setLabels(mode) {
      labelMode = mode;
      labels.setLabels(mode);
      apply();
    },
    debug: { Z_CONTACT, tipW: tipW.clone(), zBladeFront },
  };
}
