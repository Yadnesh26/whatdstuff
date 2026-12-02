import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, lathe, tubeAlong } from '../../framework/geometry.js';
import { buildCar, noAO, rng } from '../../framework/vehicle.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A rain-wet night street in miniature, and the renderer's-eye view of how a
// game like GTA 6 draws the neon sign that appears in the puddle.
//
// Two layers:
//   · STREET  — the "finished product": road, kerb, pavement, an art-deco shop
//     front with a generic neon sign (sun + palm, no brand), a parked car, a
//     streetlamp, a palm. The puddle is a REAL planar mirror (three.js
//     Reflector), so the sign genuinely appears in it.
//   · OVERLAY — the teaching diagram: a virtual camera with its pixel grid,
//     rays, a surface normal, BVH boxes, the view frustum.
//
// THE RAY GEOMETRY IS EXACT, not drawn by eye. The bounce point P sits in the
// puddle and S is the sign's centre. Mirror S through the road plane to S';
// the virtual camera C is placed on the line S'→P extended past P, so the ray
// C→P reflects (angle in = angle out about the +y normal) precisely onto S.
// The finale's pixel image is produced by actually tracing rays against the
// street's meshes with a THREE.Raycaster at build time — the grid in the last
// step is a real (tiny) ray-traced picture of this scene.
//
// SCALE: 1 unit ≈ 3.3 m. The car is the shared sedan from framework/vehicle.js
// (4.6 m) at ×0.3 → 1.38 u long; shop door ≈ 0.78 u ≈ 2.6 m tall.
//
// ONE pose function, set({ mode, u }), drives everything. `mode` (pinned in
// onEnter) only picks what is VISIBLE; `u` (0→1 per lap) drives all motion.
// The puddle ripples run from `u` in every mode, so every step moves.

const PLINTH_H = 0.26;
const Y0 = PLINTH_H;
const RY = Y0 + 0.03; // road surface
const PY = Y0 + 0.075; // pavement surface
const KZ = -0.35; // kerb line (road side)
const FZ = -0.98; // building front face
const ROAD_X = 1.85;
const ROAD_Z1 = 1.2;
const BLD_H = 2.0;

// the sign
const SIGN_X = 0.35;
const SIGN_Y = 1.55;
const SIGN_W = 0.74;
const SIGN_H = 0.46;
const TUBE_Z = FZ + 0.075; // plane the neon tubes sit in

// the puddle
const PUD_X = 0.5;
const PUD_Z = 0.58;
const PUD_RX = 0.47;
const PUD_RZ = 0.28;

// the exact bounce
const P = new THREE.Vector3(0.55, RY, 0.62);
const S = new THREE.Vector3(SIGN_X, SIGN_Y, TUBE_Z);
const S_MIRROR = new THREE.Vector3(S.x, 2 * RY - S.y, S.z);
const C = P.clone().addScaledVector(P.clone().sub(S_MIRROR), 0.6);

// the virtual camera
const VFOV = 60;
const ASPECT = 1.6;
const GRID_D = 0.3; // pixel grid distance in front of the lens
const GRID_D_RUN = 0.62; // the finale slides the grid out along the frustum so its picture reads
const COLS = 16;
const ROWS = 10;
const TILT = THREE.MathUtils.degToRad(22); // SSR step: tilt down until the sign leaves frame
const FRUSTUM_FAR = 2.0;

// the rough-asphalt bounce point (outside the puddle)
const Q = new THREE.Vector3(1.28, RY, 0.42);

const NEON_PINK = 0xff2f9a;
const NEON_CYAN = 0x34e8ff;
const RAY_WHITE = new THREE.Color(0xcfe8ff);
const RAY_PINK = new THREE.Color(0xff3fa0);
const HIT_CYAN = new THREE.Color(0x7df9ff);
const MISS_RED = new THREE.Color(0xff2a1a);
const BOX_NEUTRAL = new THREE.Color(0x9fb4c8);
const SSR_AMBER = new THREE.Color(0xffb347);

const UP = new THREE.Vector3(0, 1, 0);
const frac = (x) => x - Math.floor(x);
const bump = (u, a, b) => {
  const t = (u - a) / (b - a);
  return t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t);
};

// ───────────────────────────── procedural textures ─────────────────────────

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Asphalt: aggregate speckle + a couple of tar-sealed cracks. The roughness
// map darkens (= wetter, glossier) in a soft halo around the puddle and in a
// band along the kerb gutter, where water actually collects.
function asphaltMaps() {
  const R = rng(11);
  const W = 1024;
  const H = 430; // ≈ the road's 3.7 : 1.55 aspect
  const map = canvasTex(W, H, (g) => {
    g.fillStyle = '#26282d';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 26000; i++) {
      const v = 30 + R() * 46;
      g.fillStyle = `rgba(${v},${v},${v + 3},${0.35 + R() * 0.5})`;
      const s = R() < 0.9 ? 1.2 : 2.4;
      g.fillRect(R() * W, R() * H, s, s);
    }
    g.strokeStyle = 'rgba(12,12,14,0.85)';
    g.lineWidth = 2.2;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      let x = R() * W;
      let y = R() * H;
      g.moveTo(x, y);
      for (let s = 0; s < 14; s++) {
        x += (R() - 0.3) * 34;
        y += (R() - 0.5) * 22;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  });
  const toU = (x) => ((x + ROAD_X) / (2 * ROAD_X)) * W;
  const toV = (z) => ((z - KZ) / (ROAD_Z1 - KZ)) * H;
  const rough = canvasTex(
    W,
    H,
    (g) => {
      g.fillStyle = 'rgb(150,150,150)';
      g.fillRect(0, 0, W, H);
      const wet = (x, z, rx, rz, a) => {
        const gr = g.createRadialGradient(toU(x), toV(z), 0, toU(x), toV(z), rx);
        gr.addColorStop(0, `rgba(55,55,55,${a})`);
        gr.addColorStop(1, 'rgba(55,55,55,0)');
        g.save();
        g.translate(toU(x), toV(z));
        g.scale(1, rz / rx);
        g.translate(-toU(x), -toV(z));
        g.fillStyle = gr;
        g.fillRect(0, 0, W, H);
        g.restore();
      };
      wet(PUD_X, PUD_Z, 300, 210, 0.9);
      wet(-1.2, 0.5, 220, 150, 0.6);
      // gutter band along the kerb
      const gb = g.createLinearGradient(0, 0, 0, 70);
      gb.addColorStop(0, 'rgba(60,60,60,0.9)');
      gb.addColorStop(1, 'rgba(60,60,60,0)');
      g.fillStyle = gb;
      g.fillRect(0, 0, W, 70);
      for (let i = 0; i < 3000; i++) {
        const v = 110 + R() * 80;
        g.fillStyle = `rgba(${v},${v},${v},0.5)`;
        g.fillRect(R() * W, R() * H, 2, 2);
      }
    },
    false,
  );
  // canvas row 0 is the TOP of the texture; the road top face maps v=1 → −z
  // side after rotation, so flip once to put row 0 at the kerb.
  for (const t of [map, rough]) {
    t.flipY = false;
  }
  return { map, rough };
}

function pavementMap() {
  return canvasTex(1024, 168, (g, w, h) => {
    const R = rng(23);
    g.fillStyle = '#8b8d90';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const v = 110 + R() * 50;
      g.fillStyle = `rgba(${v},${v},${v},0.35)`;
      g.fillRect(R() * w, R() * h, 1.5, 1.5);
    }
    g.strokeStyle = 'rgba(40,40,44,0.55)';
    g.lineWidth = 2;
    const n = 14;
    for (let i = 1; i < n; i++) {
      g.beginPath();
      g.moveTo((i / n) * w, 0);
      g.lineTo((i / n) * w, h);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(0, h / 2);
    g.lineTo(w, h / 2);
    g.stroke();
  });
}

// Feathered palm frond: a spine with diagonal leaflets, cut out by alphaTest.
function frondMap() {
  return canvasTex(512, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#3d6b2f';
    g.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const x = 14 + (i / 46) * (w - 30);
      const len = (h / 2 - 6) * Math.pow(Math.sin(Math.PI * Math.min(1, (x / w) * 1.04)), 0.6);
      g.lineWidth = 5;
      g.strokeStyle = i % 3 ? '#3f6e31' : '#4c7c38';
      for (const sgn of [-1, 1]) {
        g.beginPath();
        g.moveTo(x, h / 2);
        g.quadraticCurveTo(x + len * 0.35, h / 2 + sgn * len * 0.6, x + len * 0.55, h / 2 + sgn * len);
        g.stroke();
      }
    }
    g.lineWidth = 6;
    g.strokeStyle = '#5a7a3a';
    g.beginPath();
    g.moveTo(0, h / 2);
    g.lineTo(w, h / 2);
    g.stroke();
  });
}

// ───────────────────────────── overlay primitives ──────────────────────────

const unitCyl = (r) => {
  const geo = new THREE.CylinderGeometry(r, r, 1, 10, 1, true);
  geo.translate(0, 0.5, 0);
  return geo;
};

function rayMat(color) {
  return new THREE.MeshBasicMaterial({
    color: color.clone(),
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

// A ray drawn from `a` toward `b`, `t` of the way, with a bright head while
// it is still travelling. Transform is always written; visibility gates.
function makeRay(color, radius = 0.0075) {
  const mat = rayMat(color);
  const group = new THREE.Group();
  const shaft = new THREE.Mesh(unitCyl(radius), mat);
  const headMat = rayMat(color);
  const head = new THREE.Mesh(new THREE.SphereGeometry(radius * 2.4, 14, 10), headMat);
  group.add(shaft, head);
  const d = new THREE.Vector3();
  const base = color.clone();
  function set(a, b, t, opacity = 1, tint = null) {
    d.subVectors(b, a);
    const len = Math.max(1e-4, d.length());
    d.divideScalar(len);
    const k = clamp01(t);
    shaft.position.copy(a);
    shaft.quaternion.setFromUnitVectors(UP, d);
    shaft.scale.set(1, Math.max(1e-4, len * k), 1);
    head.position.copy(a).addScaledVector(d, len * k);
    const c = tint ?? base;
    mat.color.copy(c).multiplyScalar(1.6);
    headMat.color.copy(c).multiplyScalar(2.6);
    mat.opacity = opacity;
    headMat.opacity = opacity;
    group.visible = k > 0.001 && opacity > 0.01;
    head.visible = k < 0.999;
  }
  return { group, set, mat };
}

// Wireframe box with tube edges + a faint fill. setState(color, strength).
function makeBVHBox(box3) {
  const group = new THREE.Group();
  const size = box3.getSize(new THREE.Vector3());
  const ctr = box3.getCenter(new THREE.Vector3());
  group.position.copy(ctr);
  const edgeMat = rayMat(BOX_NEUTRAL);
  const fillMat = new THREE.MeshBasicMaterial({
    color: BOX_NEUTRAL.clone(),
    transparent: true,
    opacity: 0.04,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  group.add(new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), fillMat));
  const hx = size.x / 2;
  const hy = size.y / 2;
  const hz = size.z / 2;
  const geo = unitCyl(0.0055);
  const edge = (a, b) => {
    const m = new THREE.Mesh(geo, edgeMat);
    const d = b.clone().sub(a);
    m.position.copy(a);
    m.quaternion.setFromUnitVectors(UP, d.clone().normalize());
    m.scale.set(1, d.length(), 1);
    group.add(m);
  };
  const v = (x, y, z) => new THREE.Vector3(x * hx, y * hy, z * hz);
  for (const y of [-1, 1]) {
    edge(v(-1, y, -1), v(1, y, -1));
    edge(v(-1, y, 1), v(1, y, 1));
    edge(v(-1, y, -1), v(-1, y, 1));
    edge(v(1, y, -1), v(1, y, 1));
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) edge(v(x, -1, z), v(x, 1, z));
  const tmp = new THREE.Color();
  function setState(color, strength) {
    tmp.copy(color);
    edgeMat.color.copy(tmp).multiplyScalar(0.25 + 1.6 * strength);
    fillMat.color.copy(tmp);
    fillMat.opacity = 0.02 + 0.07 * strength;
  }
  setState(BOX_NEUTRAL, 0.3);
  return { group, setState, box: box3, size, ctr };
}

// ───────────────────────────── the build ───────────────────────────────────

export function buildReflections({ scene }) {
  const group = new THREE.Group();
  scene.add(group);
  group.add(studioPlinth({ w: 3.9, h: PLINTH_H, d: 2.6 }));

  const street = new THREE.Group();
  group.add(street);
  const overlay = new THREE.Group();
  group.add(overlay);

  const labels = calloutSets(['street', 'primary', 'bounce', 'bvh', 'rough', 'ssr', 'run']);

  // ── road ────────────────────────────────────────────────────────────────
  const { map: asphaltMap, rough: asphaltRough } = asphaltMaps();
  const asphalt = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: asphaltMap,
    roughness: 0.95,
    roughnessMap: asphaltRough,
    metalness: 0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.22,
  });
  const roadSide = materials.polymer(0x141518);
  roadSide.roughness = 0.9;
  const roadW = 2 * ROAD_X;
  const roadD = ROAD_Z1 - KZ;
  const roadGeo = new THREE.PlaneGeometry(roadW, roadD);
  roadGeo.rotateX(-Math.PI / 2);
  const road = new THREE.Mesh(roadGeo, asphalt);
  road.position.set(0, RY, (KZ + ROAD_Z1) / 2);
  road.receiveShadow = true;
  street.add(road);
  const roadBase = new THREE.Mesh(new THREE.BoxGeometry(roadW, RY - Y0 - 0.001, roadD), roadSide);
  roadBase.position.set(0, (RY + Y0) / 2 - 0.0005, (KZ + ROAD_Z1) / 2);
  street.add(roadBase);

  // worn lane paint along the far edge
  const paint = new THREE.MeshStandardMaterial({
    color: 0xd8d2bd,
    roughness: 0.7,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  for (let x = -ROAD_X + 0.12; x < ROAD_X - 0.2; x += 0.46) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.028), paint);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(x + 0.13, RY + 0.0008, 1.06);
    dash.userData.noOcclude = true;
    street.add(dash);
  }

  // manhole cover
  const ironMat = materials.darkMetal(0x2a2c30);
  ironMat.roughness = 0.55;
  const manhole = lathe(
    [
      [0, 0],
      [0.13, 0],
      [0.135, 0.004],
      [0, 0.004],
    ],
    ironMat,
    40,
  );
  manhole.position.set(-1.25, RY - 0.001, 0.8);
  street.add(manhole);
  for (let i = 1; i <= 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.033 * i, 0.0035, 6, 40), ironMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(-1.25, RY + 0.004, 0.8);
    street.add(ring);
  }

  // ── pavement + kerb ──────────────────────────────────────────────────────
  const paveMat = new THREE.MeshStandardMaterial({ map: pavementMap(), roughness: 0.82 });
  const paveD = KZ - FZ;
  const pavement = new THREE.Mesh(new THREE.BoxGeometry(roadW, PY - Y0, paveD), [
    roadSide,
    roadSide,
    paveMat,
    roadSide,
    roadSide,
    roadSide,
  ]);
  pavement.position.set(0, (PY + Y0) / 2, (KZ + FZ) / 2);
  pavement.receiveShadow = true;
  street.add(pavement);
  const kerbMat = materials.polymer(0x9a9c9f);
  kerbMat.roughness = 0.75;
  const kerb = beveledBox(roadW, PY - RY + 0.006, 0.07, kerbMat, 0.012);
  kerb.position.set(0, (PY + RY) / 2 + 0.002, KZ + 0.03);
  kerb.receiveShadow = true;
  street.add(kerb);

  // storm drain in the kerb face
  const drainMat = materials.darkMetal(0x1c1d20);
  const drain = beveledBox(0.26, 0.03, 0.012, drainMat, 0.004);
  drain.position.set(1.05, RY + 0.017, KZ + 0.068);
  street.add(drain);
  for (let i = 0; i < 6; i++) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.02, 0.004), materials.polymer(0x050506));
    slot.position.set(1.05 - 0.1 + i * 0.04, RY + 0.017, KZ + 0.075);
    street.add(slot);
  }

  // ── the building ─────────────────────────────────────────────────────────
  const stucco = materials.polymer(0xc4887a);
  stucco.roughness = 0.88;
  stucco.clearcoat = 0;
  const cream = materials.polymer(0xe9dcc8);
  cream.roughness = 0.8;
  const tealTile = materials.polymer(0x24565c);
  tealTile.roughness = 0.45;
  const frameMat = materials.aluminum(0xb7bcc2);
  frameMat.roughness = 0.45;

  const building = new THREE.Group();
  street.add(building);
  const body = beveledBox(roadW, BLD_H, 0.24, stucco, 0.015);
  body.position.set(0, PY + BLD_H / 2, FZ - 0.12);
  body.receiveShadow = true;
  building.add(body);
  const baseBand = beveledBox(roadW - 0.02, 0.13, 0.02, tealTile, 0.006);
  baseBand.position.set(0, PY + 0.065, FZ + 0.006);
  building.add(baseBand);
  // cornice + deco ribs
  const cornice = beveledBox(roadW + 0.04, 0.07, 0.3, cream, 0.012);
  cornice.position.set(0, PY + BLD_H + 0.02, FZ - 0.11);
  building.add(cornice);
  for (const [y, d] of [
    [PY + BLD_H - 0.09, 0.022],
    [PY + BLD_H - 0.14, 0.016],
    [PY + BLD_H - 0.18, 0.012],
  ]) {
    const rib = beveledBox(roadW - 0.02, 0.018, d, cream, 0.005);
    rib.position.set(0, y, FZ + d / 2);
    building.add(rib);
  }
  // pilasters
  for (const x of [-0.82, 1.32]) {
    const pil = beveledBox(0.1, BLD_H - 0.2, 0.03, cream, 0.008);
    pil.position.set(x, PY + 0.13 + (BLD_H - 0.33) / 2, FZ + 0.012);
    building.add(pil);
  }
  // upper windows
  const darkGlass = new THREE.MeshPhysicalMaterial({
    color: 0x0d1418,
    roughness: 0.06,
    metalness: 0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.08,
  });
  const litGlass = new THREE.MeshPhysicalMaterial({
    color: 0x0d1418,
    roughness: 0.08,
    metalness: 0,
    emissive: 0xffc98f,
    emissiveIntensity: 0.18,
  });
  [-1.45, -0.55, 0.35, 0.95, 1.6].forEach((x, i) => {
    const fr = beveledBox(0.34, 0.27, 0.025, cream, 0.006);
    fr.position.set(x, PY + 1.72, FZ + 0.008);
    building.add(fr);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.21), i === 1 ? litGlass : darkGlass);
    gl.position.set(x, PY + 1.72, FZ + 0.022);
    building.add(gl);
  });

  // shop front: window, door, awning (grouped — it is one BVH child)
  const shop = new THREE.Group();
  building.add(shop);
  const shopGlass = new THREE.MeshPhysicalMaterial({
    color: 0x0b1215,
    roughness: 0.05,
    metalness: 0,
    clearcoat: 0.5,
    clearcoatRoughness: 0.06,
    emissive: 0xffd6a8,
    emissiveIntensity: 0.07,
  });
  const WIN_X0 = -0.1;
  const WIN_X1 = 1.12;
  const WIN_Y0 = PY + 0.15;
  const WIN_Y1 = PY + 0.74;
  const winGlass = new THREE.Mesh(new THREE.PlaneGeometry(WIN_X1 - WIN_X0, WIN_Y1 - WIN_Y0), shopGlass);
  winGlass.position.set((WIN_X0 + WIN_X1) / 2, (WIN_Y0 + WIN_Y1) / 2, FZ + 0.012);
  shop.add(winGlass);
  const mullion = (w, h, x, y) => {
    const m = beveledBox(w, h, 0.03, frameMat, 0.006);
    m.position.set(x, y, FZ + 0.016);
    shop.add(m);
  };
  mullion(WIN_X1 - WIN_X0 + 0.04, 0.03, (WIN_X0 + WIN_X1) / 2, WIN_Y0);
  mullion(WIN_X1 - WIN_X0 + 0.04, 0.03, (WIN_X0 + WIN_X1) / 2, WIN_Y1);
  for (const x of [WIN_X0, (WIN_X0 + WIN_X1) / 2, WIN_X1]) mullion(0.03, WIN_Y1 - WIN_Y0, x, (WIN_Y0 + WIN_Y1) / 2);
  // door
  const DOOR_X = -0.46;
  const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.66), shopGlass);
  doorGlass.position.set(DOOR_X, PY + 0.36, FZ + 0.012);
  shop.add(doorGlass);
  mullion(0.03, 0.74, DOOR_X - 0.155, PY + 0.37);
  mullion(0.03, 0.74, DOOR_X + 0.155, PY + 0.37);
  mullion(0.34, 0.03, DOOR_X, PY + 0.74);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 10), frameMat);
  handle.position.set(DOOR_X + 0.1, PY + 0.38, FZ + 0.04);
  shop.add(handle);
  // awning: a sloped teal canvas with a scalloped valance
  const canvasMat = materials.polymer(0x1f6d75);
  canvasMat.roughness = 0.92;
  canvasMat.side = THREE.DoubleSide;
  const AWN_W = WIN_X1 - WIN_X0 + 0.16;
  const AWN_D = 0.26;
  const AWN_TOP = PY + 0.88;
  const awnPivot = new THREE.Group();
  awnPivot.position.set((WIN_X0 + WIN_X1) / 2, AWN_TOP, FZ + 0.01);
  awnPivot.rotation.x = 0.36;
  shop.add(awnPivot);
  const awn = new THREE.Mesh(new THREE.BoxGeometry(AWN_W, 0.012, AWN_D), canvasMat);
  awn.position.z = AWN_D / 2;
  awn.castShadow = true;
  awnPivot.add(awn);
  const valShape = new THREE.Shape();
  valShape.moveTo(-AWN_W / 2, 0);
  valShape.lineTo(AWN_W / 2, 0);
  valShape.lineTo(AWN_W / 2, -0.04);
  const scallops = 9;
  for (let i = scallops; i > 0; i--) {
    const x1 = -AWN_W / 2 + ((i - 1) / scallops) * AWN_W;
    const xm = -AWN_W / 2 + ((i - 0.5) / scallops) * AWN_W;
    valShape.quadraticCurveTo(xm, -0.085, x1, -0.04);
  }
  valShape.lineTo(-AWN_W / 2, 0);
  const valance = new THREE.Mesh(new THREE.ShapeGeometry(valShape, 6), canvasMat);
  valance.position.set(0, -0.006, AWN_D);
  valance.rotation.x = -0.36;
  awnPivot.add(valance);

  // ── the neon sign (generic: a striped setting sun + a palm) ─────────────
  const sign = new THREE.Group();
  sign.position.set(SIGN_X, SIGN_Y, FZ);
  building.add(sign);
  const boardMat = materials.polymer(0x111216);
  boardMat.roughness = 0.5;
  const board = beveledBox(SIGN_W, SIGN_H, 0.025, boardMat, 0.01);
  board.position.z = 0.04;
  sign.add(board);
  const steel = materials.brushedSteel(0x9ba2aa);
  for (const [x, y] of [
    [-0.3, 0.17],
    [0.3, 0.17],
    [-0.3, -0.17],
    [0.3, -0.17],
  ]) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.035, 10), steel);
    st.rotation.x = Math.PI / 2;
    st.position.set(x, y, 0.015);
    sign.add(st);
  }
  const neonMat = (hex, intensity) =>
    new THREE.MeshStandardMaterial({
      color: 0x220811,
      emissive: hex,
      emissiveIntensity: intensity,
      roughness: 0.35,
    });
  const pinkNeon = neonMat(NEON_PINK, 9);
  const cyanNeon = neonMat(NEON_CYAN, 3.4);
  const NZ = TUBE_Z - FZ; // tube plane, sign-local
  const TUBE_R = 0.0085;
  const neonTubes = [];
  // sun: outline arc + three horizontal stripes cut by the horizon
  const sunC = new THREE.Vector2(-0.1, -0.06);
  const sunR = 0.16;
  const arc = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI;
    arc.push([sunC.x + Math.cos(a) * sunR, sunC.y + Math.sin(a) * sunR, NZ]);
  }
  arc.push([sunC.x - sunR, sunC.y, NZ]);
  const sunTube = tubeAlong(arc, TUBE_R, pinkNeon, { tubularSegments: 120, radialSegments: 10, tension: 0.2 });
  sign.add(sunTube);
  neonTubes.push(sunTube);
  for (const [dy, inset] of [
    [0.045, 0.012],
    [0.085, 0.04],
    [0.12, 0.085],
  ]) {
    const half = Math.sqrt(Math.max(0, sunR * sunR - dy * dy)) - inset * 0.2 - 0.012;
    const s = tubeAlong(
      [
        [sunC.x - half, sunC.y + dy, NZ],
        [sunC.x + half, sunC.y + dy, NZ],
      ],
      TUBE_R * 0.8,
      pinkNeon,
      { tubularSegments: 8, radialSegments: 10 },
    );
    sign.add(s);
    neonTubes.push(s);
  }
  // horizon line under the sun
  const horizon = tubeAlong(
    [
      [-0.32, sunC.y - 0.03, NZ],
      [0.32, sunC.y - 0.03, NZ],
    ],
    TUBE_R * 0.8,
    cyanNeon,
    { tubularSegments: 8, radialSegments: 10 },
  );
  sign.add(horizon);
  neonTubes.push(horizon);
  // palm: curved trunk + five fronds
  const palmBase = new THREE.Vector2(0.17, sunC.y - 0.03);
  const trunkPts = [
    [palmBase.x, palmBase.y, NZ],
    [palmBase.x + 0.02, palmBase.y + 0.09, NZ],
    [palmBase.x + 0.055, palmBase.y + 0.18, NZ],
    [palmBase.x + 0.085, palmBase.y + 0.25, NZ],
  ];
  const trunk = tubeAlong(trunkPts, TUBE_R, cyanNeon, { tubularSegments: 40, radialSegments: 10 });
  sign.add(trunk);
  neonTubes.push(trunk);
  const top = new THREE.Vector2(palmBase.x + 0.085, palmBase.y + 0.25);
  for (const [ang, len, droop] of [
    [2.7, 0.12, 0.05],
    [2.1, 0.1, 0.02],
    [1.25, 0.09, 0.0],
    [0.55, 0.11, 0.035],
    [0.05, 0.12, 0.06],
  ]) {
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const s = i / 6;
      pts.push([
        top.x + Math.cos(ang) * len * s,
        top.y + Math.sin(ang) * len * s - droop * s * s,
        NZ,
      ]);
    }
    const fr = tubeAlong(pts, TUBE_R * 0.75, cyanNeon, { tubularSegments: 24, radialSegments: 8 });
    sign.add(fr);
    neonTubes.push(fr);
  }

  // ── streetlamp ───────────────────────────────────────────────────────────
  const lampMat = materials.paintedMetal(0x24282d);
  lampMat.clearcoat = 0;
  lampMat.roughness = 0.55;
  const lamp = new THREE.Group();
  lamp.position.set(1.62, PY, -0.52);
  street.add(lamp);
  const pole = lathe(
    [
      [0.055, 0],
      [0.05, 0.04],
      [0.03, 0.07],
      [0.022, 0.2],
      [0.018, 1.35],
      [0, 1.36],
    ],
    lampMat,
    24,
  );
  lamp.add(pole);
  const armTube = tubeAlong(
    [
      [0, 1.3, 0],
      [-0.02, 1.4, 0.05],
      [-0.08, 1.44, 0.16],
      [-0.16, 1.42, 0.27],
    ],
    0.012,
    lampMat,
    { tubularSegments: 30, radialSegments: 10 },
  );
  lamp.add(armTube);
  const head = lathe(
    [
      [0, 0.06],
      [0.03, 0.058],
      [0.075, 0.02],
      [0.08, 0],
      [0, 0],
    ],
    lampMat,
    28,
  );
  head.position.set(-0.16, 1.36, 0.27);
  lamp.add(head);
  const lampGlow = new THREE.Mesh(
    new THREE.CircleGeometry(0.068, 28),
    new THREE.MeshStandardMaterial({ color: 0x221a10, emissive: 0xffc78a, emissiveIntensity: 4.2 }),
  );
  lampGlow.rotation.x = Math.PI / 2;
  lampGlow.position.set(-0.16, 1.358, 0.27);
  lamp.add(lampGlow);

  // fire hydrant
  const hydrantMat = materials.paintedMetal(0xb3261e);
  hydrantMat.clearcoat = 0.2;
  hydrantMat.roughness = 0.5;
  const hydrant = lathe(
    [
      [0.04, 0],
      [0.04, 0.012],
      [0.03, 0.02],
      [0.03, 0.11],
      [0.036, 0.115],
      [0.034, 0.13],
      [0.02, 0.15],
      [0.008, 0.165],
      [0, 0.166],
    ],
    hydrantMat,
    24,
  );
  hydrant.position.set(0.98, PY, -0.5);
  street.add(hydrant);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 12), hydrantMat);
  nozzle.rotation.z = Math.PI / 2;
  nozzle.position.set(0.98, PY + 0.09, -0.5);
  street.add(nozzle);

  // ── palm tree ────────────────────────────────────────────────────────────
  const palm = new THREE.Group();
  palm.position.set(-1.46, PY, -0.66);
  street.add(palm);
  const barkMat = materials.polymer(0x7a6248);
  barkMat.roughness = 0.95;
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.03, 0.5, 0.03),
    new THREE.Vector3(0.1, 1.0, 0.07),
    new THREE.Vector3(0.2, 1.55, 0.1),
  ]);
  const SEGS = 22;
  for (let i = 0; i < SEGS; i++) {
    const t0 = i / SEGS;
    const t1 = (i + 1) / SEGS;
    const a = trunkCurve.getPointAt(t0);
    const b = trunkCurve.getPointAt(t1);
    const r0 = 0.052 - 0.018 * t0;
    const r1 = 0.052 - 0.018 * t1;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1 * 0.86, r0 * 1.06, a.distanceTo(b), 14), barkMat);
    seg.position.copy(a).add(b).multiplyScalar(0.5);
    seg.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
    seg.castShadow = true;
    palm.add(seg);
  }
  const crown = trunkCurve.getPointAt(1);
  const frondMat = new THREE.MeshStandardMaterial({
    map: frondMap(),
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.75,
  });
  const fronds = [];
  for (let i = 0; i < 9; i++) {
    const az = (i / 9) * TAU + 0.3;
    const len = 0.52 + (i % 3) * 0.05;
    const lift = 0.12 + (i % 2) * 0.05;
    const geo = new THREE.PlaneGeometry(1, 1, 18, 1);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const s = pos.getX(k) + 0.5; // 0 → 1 along the frond
      const w = pos.getY(k); // −0.5 → 0.5 across
      const along = s * len;
      const y = lift * s - 0.55 * s * s * len;
      const halfW = 0.11;
      // leaflets fold down along the spine (a shallow V)
      pos.setXYZ(k, along, y - Math.abs(w) * 0.05, w * halfW * 2);
    }
    geo.computeVertexNormals();
    const fr = new THREE.Mesh(geo, frondMat);
    fr.position.copy(crown);
    fr.rotation.y = az;
    fr.castShadow = true;
    palm.add(fr);
    fronds.push(fr);
  }
  const nutMat = materials.polymer(0x4a3a22);
  for (let i = 0; i < 4; i++) {
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), nutMat);
    const a = (i / 4) * TAU;
    nut.position.copy(crown).add(new THREE.Vector3(Math.cos(a) * 0.035, -0.04, Math.sin(a) * 0.035));
    palm.add(nut);
  }

  // ── parked car (shared sedan kit) ────────────────────────────────────────
  const car = buildCar({ paintColor: 0x5a0f22, interior: false });
  car.root.scale.setScalar(0.3);
  car.root.rotation.y = Math.PI / 2;
  car.root.position.set(-0.62, RY, -0.02);
  street.add(car.root);

  // ── the puddle: a real planar mirror ────────────────────────────────────
  const pudShape = new THREE.Shape();
  const PN = 64;
  for (let i = 0; i <= PN; i++) {
    const a = (i / PN) * TAU;
    const r = 1 + 0.11 * Math.sin(3 * a + 0.7) + 0.06 * Math.sin(5 * a + 2.1) + 0.03 * Math.sin(9 * a);
    const x = Math.cos(a) * PUD_RX * r;
    const y = Math.sin(a) * PUD_RZ * r;
    if (i === 0) pudShape.moveTo(x, y);
    else pudShape.lineTo(x, y);
  }
  const puddle = new Reflector(new THREE.ShapeGeometry(pudShape, 48), {
    color: 0x8c8f96,
    textureWidth: 1024,
    textureHeight: 1024,
    clipBias: 0.003,
    multisample: 4,
  });
  puddle.rotation.x = -Math.PI / 2;
  puddle.position.set(PUD_X, RY + 0.0015, PUD_Z);
  street.add(puddle);
  // wet darkening halo around it
  const halo = new THREE.Mesh(
    new THREE.ShapeGeometry(pudShape, 48),
    new THREE.MeshBasicMaterial({ color: 0x050608, transparent: true, opacity: 0.38, depthWrite: false }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.scale.set(1.22, 1.3, 1);
  halo.position.set(PUD_X, RY + 0.0008, PUD_Z);
  halo.userData.noOcclude = true;
  halo.userData.noTrace = true;
  street.add(halo);

  // Mirror pass hygiene: skip during the AO/DoF override passes, never show
  // the teaching overlay in the water, and let the SSR step pull the sign out
  // of the reflection while leaving it lit on the wall.
  let hideSignInMirror = false;
  const reflectorRender = puddle.onBeforeRender;
  puddle.onBeforeRender = function (renderer, sc, cam, ...rest) {
    if (sc.overrideMaterial) return;
    const ov = overlay.visible;
    const sg = sign.visible;
    overlay.visible = false;
    if (hideSignInMirror) sign.visible = false;
    reflectorRender.call(this, renderer, sc, cam, ...rest);
    overlay.visible = ov;
    sign.visible = sg;
  };

  // raindrop ripples (always running — the motion every step shares)
  const rippleMat = () =>
    new THREE.MeshBasicMaterial({
      color: 0xdfe8f2,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  const ripples = [
    [PUD_X - 0.22, PUD_Z - 0.05],
    [PUD_X + 0.2, PUD_Z + 0.1],
    [PUD_X - 0.02, PUD_Z + 0.13],
  ].map(([x, z]) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 56), rippleMat());
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, RY + 0.0035, z);
    street.add(m);
    return m;
  });
  for (const r of ripples) {
    r.userData.noOcclude = true;
    r.userData.noTrace = true;
  }

  // ── the virtual camera ───────────────────────────────────────────────────
  // camPivot holds the base orientation (bisecting the directions to P and S
  // so both start in frame); vcam tilts inside it for the SSR step.
  const camPivot = new THREE.Object3D();
  camPivot.position.copy(C);
  const dirP = P.clone().sub(C).normalize();
  const dirS = S.clone().sub(C).normalize();
  const look = C.clone().add(dirP.clone().add(dirS).normalize());
  camPivot.lookAt(look); // Object3D.lookAt points +z; flip to camera convention below
  camPivot.rotateY(Math.PI);
  overlay.add(camPivot);
  const vcam = new THREE.PerspectiveCamera(VFOV, ASPECT, 0.05, 6);
  camPivot.add(vcam);

  const gizmoMat = materials.darkMetal(0x2b2f36);
  gizmoMat.roughness = 0.4;
  const gizmo = new THREE.Group();
  vcam.add(gizmo);
  const camBody = beveledBox(0.15, 0.1, 0.16, gizmoMat, 0.018);
  camBody.position.z = 0.1;
  gizmo.add(camBody);
  const lensBarrel = lathe(
    [
      [0.032, 0],
      [0.04, 0.005],
      [0.042, 0.05],
      [0.036, 0.055],
      [0, 0.055],
    ],
    gizmoMat,
    28,
  );
  lensBarrel.rotation.x = -Math.PI / 2;
  lensBarrel.position.z = 0.02;
  gizmo.add(lensBarrel);
  const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.004, 8, 32), rayMat(RAY_WHITE));
  lensRing.position.z = -0.036;
  gizmo.add(lensRing);

  // pixel grid
  const tanV = Math.tan(THREE.MathUtils.degToRad(VFOV / 2));
  const tanH = tanV * ASPECT;
  const GRID_H = 2 * GRID_D * tanV;
  const GRID_W = 2 * GRID_D * tanH;
  const CELL = 32;
  const gridCanvas = document.createElement('canvas');
  gridCanvas.width = COLS * CELL;
  gridCanvas.height = ROWS * CELL;
  const gctx = gridCanvas.getContext('2d');
  const gridTex = new THREE.CanvasTexture(gridCanvas);
  gridTex.colorSpace = THREE.SRGBColorSpace;
  gridTex.anisotropy = 8;
  const gridMat = new THREE.MeshBasicMaterial({
    map: gridTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(GRID_W, GRID_H), gridMat);
  grid.position.z = -GRID_D;
  vcam.add(grid);
  const cellAnchor = new THREE.Object3D();
  grid.add(cellAnchor);
  const gridEdgeAnchor = new THREE.Object3D();
  gridEdgeAnchor.position.set(GRID_W * 0.5, GRID_H * 0.5, 0);
  grid.add(gridEdgeAnchor);

  // cell colour buffer: [r,g,b] 0..255 per cell; drawn only when it changes
  const cells = new Float32Array(COLS * ROWS * 3);
  let lastSig = '';
  const BASE_CELL = [16, 20, 30];
  function clearCells() {
    for (let i = 0; i < COLS * ROWS; i++) cells.set(BASE_CELL, i * 3);
  }
  function drawGrid() {
    let sig = '';
    for (let i = 0; i < cells.length; i += 7) sig += (cells[i] | 0).toString(36);
    sig += cells.length;
    if (sig === lastSig) return;
    lastSig = sig;
    gctx.clearRect(0, 0, gridCanvas.width, gridCanvas.height);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i = (r * COLS + c) * 3;
        const R = cells[i] | 0;
        const G = cells[i + 1] | 0;
        const B = cells[i + 2] | 0;
        const lum = (R + G + B) / 765;
        const a = 0.42 + 0.58 * Math.min(1, lum * 4);
        gctx.fillStyle = `rgba(${R},${G},${B},${a.toFixed(3)})`;
        gctx.fillRect(c * CELL + 1.5, r * CELL + 1.5, CELL - 3, CELL - 3);
      }
    }
    gctx.strokeStyle = 'rgba(200,225,255,0.55)';
    gctx.lineWidth = 3;
    gctx.strokeRect(1.5, 1.5, gridCanvas.width - 3, gridCanvas.height - 3);
    gridTex.needsUpdate = true;
  }
  clearCells();
  drawGrid();

  // frustum: four edge rays from the lens + faint faces (unit depth, scaled)
  const corners = [
    new THREE.Vector3(-tanH, -tanV, -1),
    new THREE.Vector3(tanH, -tanV, -1),
    new THREE.Vector3(tanH, tanV, -1),
    new THREE.Vector3(-tanH, tanV, -1),
  ];
  const frustumEdges = corners.map(() => makeRay(RAY_WHITE, 0.0035));
  for (const e of frustumEdges) vcam.add(e.group);
  const fPos = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    fPos.push(0, 0, 0, a.x, a.y, a.z, b.x, b.y, b.z);
  }
  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  const frustumFaceMat = new THREE.MeshBasicMaterial({
    color: 0x9fc4ff,
    transparent: true,
    opacity: 0.05,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const frustumFaces = new THREE.Mesh(fGeo, frustumFaceMat);
  vcam.add(frustumFaces);
  // the TOP face is "the edge of the screen" the SSR march runs into — tinted
  // amber like the march so the viewer can see what it hits
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, ...corners[2].toArray(), ...corners[3].toArray()], 3),
  );
  const topFaceMat = new THREE.MeshBasicMaterial({
    color: 0xffb347,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const topFace = new THREE.Mesh(topGeo, topFaceMat);
  vcam.add(topFace);
  const frustumTopAnchor = new THREE.Object3D();
  frustumTopAnchor.position.set(0, tanV * 1.25, -1.25);
  vcam.add(frustumTopAnchor);

  // ── rays ─────────────────────────────────────────────────────────────────
  const primary = makeRay(RAY_WHITE);
  const reflected = makeRay(RAY_WHITE);
  overlay.add(primary.group, reflected.group);

  // surface normal at P
  const normalMat = rayMat(new THREE.Color(0xffffff));
  const normal = new THREE.Group();
  normal.position.copy(P);
  const nShaft = new THREE.Mesh(unitCyl(0.005), normalMat);
  nShaft.scale.y = 0.3;
  const nTip = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.045, 14), normalMat);
  nTip.position.y = 0.32;
  normal.add(nShaft, nTip);
  overlay.add(normal);
  const normalAnchor = new THREE.Object3D();
  normalAnchor.position.set(0, 0.34, 0);
  normal.add(normalAnchor);
  // hit marker ring on the puddle
  const hitRing = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.026, 28), rayMat(RAY_WHITE));
  hitRing.rotation.x = -Math.PI / 2;
  hitRing.position.copy(P).add(new THREE.Vector3(0, 0.004, 0));
  overlay.add(hitRing);

  // anchors for callouts on rays (fixed points on the exact paths)
  const anchorAt = (v) => {
    const o = new THREE.Object3D();
    o.position.copy(v);
    overlay.add(o);
    return o;
  };
  const primaryMid = anchorAt(C.clone().lerp(P, 0.55));
  const reflectedMid = anchorAt(P.clone().lerp(S, 0.6));
  const pAnchor = anchorAt(P.clone().add(new THREE.Vector3(0, 0.01, 0)));
  const qAnchor = anchorAt(Q.clone().add(new THREE.Vector3(0, 0.01, 0)));
  const tracedAnchor = anchorAt(P.clone().lerp(S, 0.88));

  // ── build-time ray tracing against the real street meshes ──────────────
  group.updateMatrixWorld(true);
  vcam.updateMatrixWorld(true);
  vcam.updateProjectionMatrix();
  const traceables = [];
  street.traverse((o) => {
    if (o.isMesh && !o.userData.noTrace) traceables.push(o);
  });
  traceables.push(group.children[0]); // the plinth
  const rc = new THREE.Raycaster();
  const BACKDROP = new THREE.Color(0x0c0e13);
  const inSign = (o) => {
    for (let p = o; p; p = p.parent) if (p === sign) return true;
    return false;
  };
  function surfaceColor(hit) {
    // at 16×10 pixels a cell that lands on the sign board is dominated by the
    // neon around it — shade it as the glow, not as the black board
    if (inSign(hit.object) && hit.object.material === boardMat) {
      return new THREE.Color(NEON_PINK).multiplyScalar(0.95);
    }
    const m = Array.isArray(hit.object.material)
      ? hit.object.material[hit.face?.materialIndex ?? 0]
      : hit.object.material;
    if (m.emissive && m.emissiveIntensity > 1) {
      return m.emissive.clone().multiplyScalar(1.15);
    }
    const c = m.color ? m.color.clone() : new THREE.Color(0.2, 0.2, 0.2);
    if (m.map === asphaltMap) c.setRGB(0.03, 0.032, 0.038);
    if (m === paveMat) c.setRGB(0.12, 0.12, 0.125);
    return c.multiplyScalar(0.42);
  }
  function trace(origin, dir, depth = 0) {
    rc.set(origin, dir);
    rc.far = 8;
    const hits = rc.intersectObjects(traceables, false);
    // a ray that escapes the set is drawn as a short stub, not a spear into the void
    if (!hits.length) return { end: origin.clone().addScaledVector(dir, 0.9), color: BACKDROP.clone() };
    const h = hits[0];
    if (h.object === puddle && depth === 0) {
      const r = dir.clone().reflect(UP);
      const o2 = h.point.clone().addScaledVector(UP, 0.002);
      const second = trace(o2, r, 1);
      return { end: h.point.clone(), bounce: second.end, color: second.color.multiplyScalar(0.8) };
    }
    return { end: h.point.clone(), color: surfaceColor(h) };
  }
  const worldToLocal = (v) => group.worldToLocal(v.clone());
  const localToWorld = (v) => group.localToWorld(v.clone());
  // all traces happen in local space (the group sits at the origin at build)
  const cellTrace = [];
  const ndc = new THREE.Vector3();
  const camWorld = new THREE.Vector3();
  vcam.getWorldPosition(camWorld);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      ndc.set(((c + 0.5) / COLS) * 2 - 1, 1 - ((r + 0.5) / ROWS) * 2, 0.5).unproject(vcam);
      const dir = ndc.sub(camWorld).normalize();
      const res = trace(camWorld.clone(), dir);
      cellTrace.push({
        end: worldToLocal(res.end),
        bounce: res.bounce ? worldToLocal(res.bounce) : null,
        color: res.color,
        r,
        c,
      });
    }
  }
  // the finale draws every other cell's ray (8 × 5 = 40 rays)
  const fanCells = cellTrace.filter((t) => t.r % 2 === 1 && t.c % 2 === 1);
  const fan = fanCells.map((t) => {
    const hit = t.bounce ? RAY_PINK.clone().lerp(t.color, 0.3) : RAY_WHITE.clone();
    const a = makeRay(RAY_WHITE, 0.0032);
    const b = makeRay(hit, 0.0045);
    overlay.add(a.group, b.group);
    return { t, a, b, hitTint: t.color.clone().multiplyScalar(1.4).lerp(RAY_WHITE, 0.25) };
  });

  // rough vs smooth bundles
  const R = rng(7);
  const jitter = (dir, spreadDeg) => {
    const s = THREE.MathUtils.degToRad(spreadDeg);
    const ax = new THREE.Vector3(1, 0, 0).cross(dir).normalize();
    const ay = dir.clone().cross(ax).normalize();
    const a = R() * TAU;
    const m = Math.sqrt(R()) * Math.tan(s);
    return dir
      .clone()
      .addScaledVector(ax, Math.cos(a) * m)
      .addScaledVector(ay, Math.sin(a) * m)
      .normalize();
  };
  const reflDir = (from, at) => at.clone().sub(from).normalize().reflect(UP);
  const smoothDirs = [];
  const roughDirs = [];
  const dP = reflDir(C, P);
  const dQ = reflDir(C, Q);
  for (let i = 0; i < 6; i++) smoothDirs.push(jitter(dP, 2.5));
  for (let i = 0; i < 11; i++) roughDirs.push(jitter(dQ, 26));
  const lift = (v) => v.clone().addScaledVector(UP, 0.002);
  const bundle = (origin, dirs, color) =>
    dirs.map((d) => {
      const res = trace(localToWorld(lift(origin)), d, 1);
      const ray = makeRay(color, 0.0042);
      overlay.add(ray.group);
      return { ray, end: worldToLocal(res.end) };
    });
  const smoothBundle = bundle(P, smoothDirs, RAY_WHITE);
  const roughBundle = bundle(Q, roughDirs, RAY_WHITE);
  const primaryQ = makeRay(RAY_WHITE);
  overlay.add(primaryQ.group);

  // SSR march dots along the reflected ray, and the dead-end cap
  const MARCH = 22;
  const marchMat = rayMat(SSR_AMBER);
  const marchDots = [];
  for (let i = 0; i < MARCH; i++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 10), marchMat);
    d.position.copy(P).lerp(S, (i + 1) / (MARCH + 1));
    overlay.add(d);
    marchDots.push(d);
  }
  const capMat = rayMat(MISS_RED);
  const deadEnd = new THREE.Group();
  for (const s of [1, -1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.012, 0.012), capMat);
    bar.rotation.z = s * Math.PI / 4;
    deadEnd.add(bar);
  }
  overlay.add(deadEnd);
  const traced = makeRay(RAY_PINK, 0.009);
  overlay.add(traced.group);
  // where SSR gives up in the tilted-down pose (for its callout)
  vcam.rotation.x = -TILT;
  group.updateMatrixWorld(true);
  let giveUp = P.clone();
  for (const d of marchDots) {
    const pr = d.position.clone().applyMatrix4(group.matrixWorld).project(vcam);
    if (Math.abs(pr.x) > 1 || Math.abs(pr.y) > 1) break;
    giveUp = d.position.clone();
  }
  vcam.rotation.x = 0;
  group.updateMatrixWorld(true);
  const giveUpAnchor = anchorAt(giveUp);

  // ── BVH boxes (computed from the real parts) ─────────────────────────────
  const boxOf = (...objs) => {
    const b = new THREE.Box3();
    for (const o of objs) b.expandByObject(o);
    return b;
  };
  const pad = (b, p) => b.expandByScalar(p);
  const bvhSign = pad(boxOf(sign), 0.025);
  const bvhShop = pad(boxOf(shop), 0.02);
  const bvhLamp = pad(boxOf(lamp, hydrant), 0.025);
  const bvhRight = pad(boxOf(sign, shop, lamp, hydrant, body), 0.05);
  const bvhLeft = pad(boxOf(car.body, palm), 0.04);
  const bvhRoot = pad(bvhRight.clone().union(bvhLeft), 0.06);
  const boxes = {
    root: makeBVHBox(bvhRoot),
    left: makeBVHBox(bvhLeft),
    right: makeBVHBox(bvhRight),
    shop: makeBVHBox(bvhShop),
    lamp: makeBVHBox(bvhLamp),
    sign: makeBVHBox(bvhSign),
  };
  const bvhGroup = new THREE.Group();
  for (const b of Object.values(boxes)) bvhGroup.add(b.group);
  overlay.add(bvhGroup);
  const boxAnchor = (b, fx, fy, fz) => {
    const o = new THREE.Object3D();
    o.position.set((b.size.x / 2) * fx, (b.size.y / 2) * fy, (b.size.z / 2) * fz);
    b.group.add(o);
    return o;
  };

  // everything in the overlay: AO-exempt and never a label occluder
  noAO(overlay);
  for (const r of ripples) {
    r.onBeforeRender = (rr, sc, cam, geo) => {
      if (!sc.overrideMaterial) return;
      r.userData._dc = geo.drawRange.count;
      geo.drawRange.count = 0;
    };
    r.onAfterRender = (rr, sc, cam, geo) => {
      if (r.userData._dc === undefined) return;
      geo.drawRange.count = r.userData._dc;
      r.userData._dc = undefined;
    };
  }

  // ── callouts ─────────────────────────────────────────────────────────────
  labels.add('street', sign, 'Neon sign', [0.3, 0.2, 0.08], 40, 46);
  labels.add('street', puddle, 'Puddle', [0.32, -0.05, 0.01], -20, 52);
  labels.add('street', road, 'Wet asphalt', [1.3, 0.01, 0.0], -35, 40);
  labels.add('street', car.root, 'Parked car', [0, 1.5, 0], 70, 40);

  labels.add('primary', gizmo, 'Virtual camera = your screen', [0.07, 0.06, 0.12], 60, 44);
  labels.add('primary', cellAnchor, 'One pixel', [0, 0, 0], 75, 52);
  labels.add('primary', primaryMid, 'Primary ray', [0, 0, 0], 20, 48);
  labels.add('primary', pAnchor, 'Hits the puddle', [0, 0, 0], -30, 46);

  labels.add('bounce', normalAnchor, 'Surface normal', [0, 0, 0], 30, 40);
  labels.add('bounce', reflectedMid, 'Reflected ray', [0, 0, 0], 15, 52);
  labels.add('bounce', cellAnchor, "Pixel takes the sign's colour", [0, 0, 0], 65, 60);
  labels.add('bounce', pAnchor, 'Angle in = angle out', [0, 0, 0], -25, 50);

  labels.add('bvh', boxAnchor(boxes.root, 1, 1, -1), 'Box around everything', [0, 0, 0], 20, 40);
  labels.add('bvh', boxAnchor(boxes.left, 0.7, 1, 1), 'Missed: skip all inside', [0, 0, 0], 55, 46);
  labels.add('bvh', boxAnchor(boxes.right, 1, 0.1, 1), 'Hit: look inside', [0, 0, 0], -10, 44);
  labels.add('bvh', boxAnchor(boxes.sign, 1, 1, 1), 'Only these triangles tested', [0, 0, 0], 210, 64);

  labels.add('rough', pAnchor, 'Smooth water: tight bounce', [0, 0, 0], -40, 50);
  labels.add('rough', qAnchor, 'Rough asphalt: wide cone', [0, 0, 0], -20, 46);
  labels.add('rough', gridEdgeAnchor, 'Noisy pixels → denoised', [0, 0, 0], 60, 40);

  labels.add('ssr', frustumTopAnchor, 'Edge of the screen', [0, 0, 0], 70, 40);
  labels.add('ssr', giveUpAnchor, 'Screen-space ray gives up', [0, 0, 0], -10, 56);
  labels.add('ssr', tracedAnchor, 'Traced ray finds the sign', [0, 0, 0], 20, 50);

  labels.add('run', gridEdgeAnchor, 'Every pixel, one ray', [0, 0, 0], 18, 64);
  labels.add('run', puddle, 'Neon in the puddle', [0.32, -0.05, 0.01], -20, 52);

  // ── pose ─────────────────────────────────────────────────────────────────
  const state = { mode: 'street', u: 0 };
  const projV = new THREE.Vector3();
  const pinkCell = [255, 70, 168];

  function projectToCell(local) {
    projV.copy(localToWorld(local)).project(vcam);
    const c = Math.floor(((projV.x + 1) / 2) * COLS);
    const r = Math.floor((1 - (projV.y + 1) / 2) * ROWS);
    const inside = projV.z < 1 && Math.abs(projV.x) <= 1 && Math.abs(projV.y) <= 1;
    return { c: THREE.MathUtils.clamp(c, 0, COLS - 1), r: THREE.MathUtils.clamp(r, 0, ROWS - 1), inside, y: projV.y };
  }
  function placeCellAnchor(c, r) {
    cellAnchor.position.set(((c + 0.5) / COLS - 0.5) * GRID_W, (0.5 - (r + 0.5) / ROWS) * GRID_H, 0.002);
  }
  const setCell = (c, r, rgb, k = 1) => {
    if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return;
    const i = (r * COLS + c) * 3;
    for (let j = 0; j < 3; j++) cells[i + j] = BASE_CELL[j] + (rgb[j] - BASE_CELL[j]) * k;
  };
  const toRGB = (col) => {
    const c = col.clone().convertLinearToSRGB();
    return [Math.min(255, c.r * 255), Math.min(255, c.g * 255), Math.min(255, c.b * 255)];
  };
  // the reflection patch the puddle makes in the virtual camera's picture
  const patch = cellTrace.filter((t) => t.bounce && t.color.r > 0.5 && t.color.g < 0.5);

  function setFrustum(len, faceOpacity, edgeOpacity) {
    for (let i = 0; i < 4; i++) {
      frustumEdges[i].set(new THREE.Vector3(), corners[i].clone().multiplyScalar(len), 1, edgeOpacity);
    }
    frustumFaces.scale.setScalar(len);
    frustumFaceMat.opacity = faceOpacity;
    frustumFaces.visible = faceOpacity > 0.002;
    topFace.scale.setScalar(len);
    topFaceMat.opacity = faceOpacity * 2.6;
    topFace.visible = frustumFaces.visible;
  }

  function hideAll() {
    for (const r of [primary, reflected, primaryQ, traced]) r.group.visible = false;
    for (const f of fan) {
      f.a.group.visible = false;
      f.b.group.visible = false;
    }
    for (const b of [...smoothBundle, ...roughBundle]) b.ray.group.visible = false;
    for (const d of marchDots) d.visible = false;
    deadEnd.visible = false;
    normal.visible = false;
    hitRing.visible = false;
    bvhGroup.visible = false;
  }

  function pose() {
    const { mode, u } = state;
    group.updateMatrixWorld(true);

    // ripples: three drops per lap, phase-offset, whole cycles → seamless
    ripples.forEach((m, i) => {
      const ph = frac(u + i / 3);
      const r = 0.012 + 0.12 * Math.sqrt(ph);
      m.scale.set(r, r, 1);
      m.material.opacity = 0.3 * Math.pow(1 - ph, 1.6) * Math.min(1, ph * 12);
    });

    // camera tilt: only the SSR step tilts; always written
    const tilt = mode === 'ssr' ? -TILT * (win(u, 0.0, 0.18) - win(u, 0.85, 1.0)) : 0;
    vcam.rotation.x = tilt;
    vcam.updateMatrixWorld(true);

    overlay.visible = mode !== 'street';
    hideSignInMirror = false;
    pinkNeon.emissiveIntensity = 9;
    cyanNeon.emissiveIntensity = 3.4;
    hideAll();
    clearCells();
    // the grid is a frustum cross-section: at any distance a ray crosses the
    // same cell, so the finale can slide it out (and scale it) to be legible
    const gd = mode === 'run' ? GRID_D_RUN : GRID_D;
    grid.position.z = -gd;
    grid.scale.setScalar(gd / GRID_D);
    setFrustum(gd, 0, 0.55);

    const target = projectToCell(P);
    placeCellAnchor(target.c, target.r);

    if (mode === 'primary') {
      // the pixel lights, the ray leaves through it and lands on the puddle
      const lit = win(u, 0.04, 0.14) * (1 - win(u, 0.9, 1));
      setCell(target.c, target.r, [235, 240, 255], lit);
      const t = win(u, 0.14, 0.62);
      const fade = 1 - win(u, 0.86, 0.98);
      primary.set(C, P, t, fade);
      hitRing.visible = u > 0.6 && fade > 0.02;
      hitRing.scale.setScalar(1 + 0.5 * bump(u, 0.6, 0.8));
    } else if (mode === 'bounce' || mode === 'bvh') {
      const isBvh = mode === 'bvh';
      const fade = 1 - win(u, 0.88, 0.98);
      // bvh: the primary is already there; the box tests run before the
      // reflected ray is allowed to fly
      const tP = isBvh ? 1 : win(u, 0.02, 0.15);
      const tR = isBvh ? win(u, 0.5, 0.7) : win(u, 0.16, 0.34);
      const back = isBvh ? win(u, 0.7, 0.8) : win(u, 0.38, 0.52); // colour returning
      const tint = RAY_WHITE.clone().lerp(RAY_PINK, back);
      primary.set(C, P, tP, fade, tint);
      reflected.set(P, S, tR, fade, tint);
      normal.visible = !isBvh && fade > 0.02 && u > 0.12;
      hitRing.visible = fade > 0.02 && tP > 0.99;
      setCell(target.c, target.r, [235, 240, 255], win(u, 0.0, 0.05) * fade);
      if (back > 0) setCell(target.c, target.r, [235, 240, 255].map((v, j) => v + (pinkCell[j] - v) * back), fade);
      const glowUp = isBvh ? bump(u, 0.68, 0.86) : bump(u, 0.36, 0.58);
      pinkNeon.emissiveIntensity *= 1 + 0.35 * glowUp;
      cyanNeon.emissiveIntensity *= 1 + 0.35 * glowUp;
      if (isBvh) {
        bvhGroup.visible = true;
        const settle = 1 - win(u, 0.88, 0.98);
        const test = (a, b) => bump(u, a, b);
        const hitState = (box, a, b) => {
          const on = win(u, a, b) * settle;
          box.setState(BOX_NEUTRAL.clone().lerp(HIT_CYAN, on), 0.3 + 0.7 * on + 0.4 * test(a, b));
        };
        const missState = (box, a, b) => {
          const on = win(u, a, b) * settle;
          const col = BOX_NEUTRAL.clone().lerp(MISS_RED, Math.min(1, on * 1.4));
          box.setState(col, 0.34 + 0.6 * test(a, b) + 0.1 * on);
        };
        hitState(boxes.root, 0.06, 0.16);
        missState(boxes.left, 0.2, 0.32);
        hitState(boxes.right, 0.2, 0.32);
        missState(boxes.shop, 0.34, 0.46);
        missState(boxes.lamp, 0.34, 0.46);
        hitState(boxes.sign, 0.34, 0.46);
      }
    } else if (mode === 'rough') {
      const fade = 1 - win(u, 0.88, 0.98);
      const tP = win(u, 0.02, 0.12);
      primary.set(C, P, tP, fade);
      primaryQ.set(C, Q, tP, fade);
      const tB = win(u, 0.12, 0.28);
      for (const b of smoothBundle) b.ray.set(P, b.end, tB, 0.85 * fade);
      for (const b of roughBundle) b.ray.set(Q, b.end, tB, 0.75 * fade);
      // the picture: speckled while each pixel has one ray, smooth once the
      // denoiser has blended neighbours and past frames
      const show = win(u, 0.16, 0.24) * fade;
      const clean = win(u, 0.55, 0.7);
      const frame = Math.floor(u * 12); // the noise re-rolls 12× per lap
      const nr = rng(1000 + frame);
      const noisy = new Map();
      for (const t of patch) noisy.set(t.r * COLS + t.c, nr());
      for (const t of cellTrace) {
        const n = noisy.get(t.r * COLS + t.c);
        if (n === undefined) {
          // asphalt reflection: dim smear with a few fireflies when noisy
          const fire = nr() < 0.06 ? 1 : 0;
          const base = [26, 28, 36];
          const hot = [180, 60, 130];
          const k = fire * (1 - clean);
          setCell(t.c, t.r, base.map((v, j) => v + (hot[j] - v) * k), show);
          continue;
        }
        const keep = n < 0.5 ? 0.15 : 0.8 + 0.4 * (n - 0.5);
        const lvl = keep + (0.85 - keep) * clean;
        setCell(t.c, t.r, pinkCell.map((v, j) => BASE_CELL[j] + (v - BASE_CELL[j]) * lvl), show);
      }
    } else if (mode === 'ssr') {
      setFrustum(FRUSTUM_FAR, 0.055, 0.55);
      primary.set(C, P, 1, 1);
      hitRing.visible = true;
      const fade = 1 - win(u, 0.84, 0.96);
      // SSR march: dots step along the reflected ray, but only while the
      // point they test is still inside the picture
      const march = win(u, 0.18, 0.29);
      let lastIn = -1;
      for (let i = 0; i < MARCH; i++) {
        const proj = projectToCell(marchDots[i].position);
        const shown = (i + 1) / MARCH <= march + 1e-6;
        if (proj.inside && lastIn === i - 1) lastIn = i;
        marchDots[i].visible = shown && lastIn >= i && fade > 0.02;
      }
      marchMat.opacity = fade;
      const gaveUp = march > 0.999 || (lastIn >= 0 && (lastIn + 1) / MARCH < march);
      deadEnd.visible = gaveUp && lastIn >= 0 && fade > 0.02 && u < 0.86;
      if (deadEnd.visible) {
        deadEnd.position.copy(marchDots[lastIn].position);
        deadEnd.lookAt(localToWorld(C));
      }
      // the reflection vanishes once SSR gives up, and comes back when the
      // traced ray lands on the real sign
      const tTr = win(u, 0.4, 0.56);
      traced.set(P, S, tTr, fade);
      hideSignInMirror = gaveUp && tTr < 0.999;
      // the picture: the patch is pink unless the reflection is lost
      const visible = !hideSignInMirror;
      for (const t of patch) setCell(t.c, t.r, pinkCell, visible ? 0.85 : 0);
    } else if (mode === 'run') {
      setFrustum(GRID_D_RUN, 0, 0.5);
      const fadeRays = 1 - win(u, 0.74, 0.9);
      const fadeGrid = 1 - win(u, 0.9, 0.99);
      const n = fan.length;
      fan.forEach((f, i) => {
        const t0 = 0.04 + 0.5 * (i / n);
        const ta = win(u, t0, t0 + 0.07);
        const tb = win(u, t0 + 0.07, t0 + 0.14);
        const lit = f.t.bounce ? f.hitTint : RAY_WHITE;
        f.a.set(C, f.t.end, ta, 0.42 * fadeRays, ta > 0.999 && !f.t.bounce ? lit : null);
        if (f.t.bounce) f.b.set(f.t.end, f.t.bounce, tb, 0.75 * fadeRays, f.hitTint);
      });
      // raster fill of the full grid with the real traced colours
      cellTrace.forEach((t, j) => {
        const k = win(u, 0.04 + 0.6 * (j / cellTrace.length), 0.04 + 0.6 * (j / cellTrace.length) + 0.03);
        setCell(t.c, t.r, toRGB(t.color.clone().multiplyScalar(1.6)), k * fadeGrid);
      });
    }
    drawGrid();
  }

  function set(next) {
    Object.assign(state, next);
    pose();
  }
  set({});

  return {
    group,
    set,
    setLabels: labels.setLabels,
    parts: { street, overlay, puddle, sign, vcam, grid, car: car.root, palm, lamp, boxes },
    debug: { C, P, S, Q, cellTrace, patch },
  };
}
