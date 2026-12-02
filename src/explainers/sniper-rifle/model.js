import * as THREE from 'three';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, tubeAlong, coil } from '../../framework/geometry.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import { panelFinishMaps, smudgeMap } from '../../framework/textures.js';

// A GENERIC precision bolt-action rifle in .308 Winchester on a bipod and rear
// monopod, with a 5-25x56 first-focal-plane scope. Conceptual physics only (see
// story.js SCOPE NOTE): nothing here is a build or modification reference.
//
// SCALE: 1 unit = 300 mm. Overall 1150 mm (3.83 u): barrel 610 mm (2.03 u)
// from the bolt face to the crown, 90 mm brake, receiver ~220 mm, scope 400 mm
// on a 34 mm tube with a 65 mm objective bell, 60 mm over the bore. Rifle-local
// frame: bore along +X (muzzle right), bolt face at x = 0, bore axis at y = 0;
// the camera lives on +Z, which is the rifle's RIGHT side (bolt handle,
// ejection port and windage turret face the viewer).
//
// SCALARS (all pinned by every step's onEnter, see index.js):
//  cyc    0..1  one complete shot + manual reload. 0.02 trigger, 0.026 striker
//               falls, 0.03 ignition, 0.032-0.09 bullet down the bore (2.4
//               turns of a 1-in-10" twist: the true ratio), 0.09-0.30 brake
//               gas + recoil, 0.36-0.42 bolt lift (lugs turn 90 deg, striker
//               re-cocks), 0.42-0.56 pull (case extracted, flicked out at
//               0.52), 0.60-0.74 push (next round stripped and chambered),
//               0.74-0.80 lock. cyc = 1 is the same picture as cyc = 0 (a
//               different, identical round is in the chamber).
//  reveal 0/1   receiver cut open + stock ghosted
//  bcut   0/1   barrel cut open (rifling, bullet, bore gas)
//  lift   0/1   the scope lifted off the rings and shown 2.4x enlarged
//  scut   0/1   scope cut open along its length
//  rays   0/1   traced ray bundle (only at the solved 17.3x configuration)
//  beads  0..1  light pulses running along the rays (whole laps)
//  zoom   5..25 magnification: zoom ring, cam sleeve, erector lenses, inset
//  clicks 0..125 elevation turret (0.1 mil each); tilts the erector tube
//  raise  0..12.5 mil the rifle has been raised (moves the inset's world)
//  inset  0/1   the through-the-eyepiece view
//  range  0..1  0 = rifle studio; >0 = the range diorama, value = lap phase
//  recoil 0/1   momentum arrows + eye-relief bracket

const DEG = Math.PI / 180;

// ---- rifle layout (rifle-local units) ---------------------------------------
const BORE_Y = 1.11; // world height of the bore axis
const RX = -0.42; // rifle shifted so it sits centred on the plinth
const MUZZLE_X = 2.03;
const BRAKE_X0 = 2.0;
const BRAKE_X1 = 2.3;
const BORE_R = 0.013;
const BRAKE_PORTS = [2.085, 2.155, 2.225];
const RECV_X0 = -0.62;
const RECV_X1 = 0.12;
const RECV_R = 0.058;
const RECV_IN = 0.048;
const BOLT_R = 0.0297;
const BOLT_TRAVEL = 0.27;
const RECOIL = 0.11;
const SCOPE_X = -0.185; // scope centre (rifle-local)
const SCOPE_H = 0.2; // scope axis above the bore
const FLOOR_Y = 0.26 - BORE_Y; // plinth top, rifle-local
const TWIST = 254 / 300; // 1 turn in 254 mm

// cartridge (.308 Win, 71 mm overall)
const CASE_L = 0.17;
const CASE_R = 0.02;
const BUL_R = 0.013;
const BUL_L = 0.105;
const BUL_BASE = 0.132; // bullet base, measured from the case head
const MAG_HEAD_X = -0.272; // top round's case head in the magazine
const MAG_TOP_Y = -0.05;

// ---- scope optics (scope-local units, axis along +X, objective at +X) --------
const S_HALF = 0.665;
const S_OBJ = 0.6;
const F_O = 0.52;
const S_FFP = S_OBJ - F_O; // 0.08: first focal plane = the reticle
const S_SFP = -0.44; // second focal plane
const F_E = 0.115;
const S_EYE = S_SFP - F_E; // -0.555: eyepiece (thin-lens equivalent)
const RELAY_L = S_FFP - S_SFP; // 0.52
const FA = 0.09; // erector group A focal length
const FB = 0.12; // erector group B focal length
const ER_PIVOT = -0.38; // erector tube pivots here (rear)
const ER_FRONT = 0.095;
const ER_R = 0.03;
const TURRET_X = 0.0;
const EYE_RELIEF = 0.3; // 90 mm
const LIFT_SCALE = 2.4;
// Lifted, the scope is turned 180 deg about Y so light runs left -> right (eye
// on screen-right, clear of the text panel). Its cut keeps the local +Z half,
// which that turn swings to the far side.
const SCOPE_KEEP = [270, 450];

// ---- ballistics: .308 Win 175 gr (G7 0.243) at 790 m/s, 60 mm sight height,
// 100 m zero, ICAO sea level, 4 m/s full-value crosswind. Point-mass solver
// output every 25 m from 0 to 1000 m (see story.js).
const TBL_T = [0, 0.0319, 0.0643, 0.0973, 0.1308, 0.1648, 0.1994, 0.2347, 0.2705, 0.307, 0.3441, 0.3819, 0.4204, 0.4596, 0.4996, 0.5403, 0.5818, 0.6242, 0.6674, 0.7115, 0.7565, 0.8025, 0.8494, 0.8974, 0.9465, 0.9967, 1.0481, 1.1007, 1.1546, 1.2097, 1.2663, 1.3243, 1.3839, 1.445, 1.5077, 1.5722, 1.6384, 1.7066, 1.7766, 1.8487, 1.9227];
const TBL_DROP = [-0.06, -0.029, -0.009, 0.001, 0, -0.012, -0.036, -0.071, -0.119, -0.18, -0.254, -0.342, -0.444, -0.561, -0.693, -0.842, -1.006, -1.189, -1.389, -1.607, -1.846, -2.104, -2.384, -2.685, -3.01, -3.359, -3.734, -4.135, -4.563, -5.021, -5.509, -6.03, -6.584, -7.174, -7.802, -8.47, -9.179, -9.932, -10.733, -11.583, -12.485];
const TBL_V = [790, 778, 765, 753, 740, 728, 716, 704, 691, 679, 667, 655, 643, 632, 620, 608, 596, 585, 573, 561, 550, 538, 527, 515, 504, 492, 481, 470, 459, 448, 436, 426, 415, 404, 393, 383, 372, 362, 352, 342, 334];
const TBL_DRIFT = [0, 0.001, 0.004, 0.009, 0.017, 0.026, 0.038, 0.053, 0.069, 0.089, 0.111, 0.135, 0.163, 0.193, 0.226, 0.263, 0.302, 0.345, 0.391, 0.441, 0.494, 0.552, 0.613, 0.678, 0.748, 0.822, 0.901, 0.985, 1.074, 1.168, 1.268, 1.373, 1.485, 1.603, 1.727, 1.858, 1.997, 2.143, 2.296, 2.458, 2.628];
const DIAL_UP = 12.485 / 1000; // rad: 12.5 mil
const DIAL_WIND = 2.628 / 1000; // rad: 2.6 mil
const tbl = (arr, m) => {
  const f = clamp01(m / 1000) * 40;
  const i = Math.min(39, Math.floor(f));
  return arr[i] + (arr[i + 1] - arr[i]) * (f - i);
};
const metresAt = (t) => {
  if (t <= 0) return 0;
  for (let i = 1; i < TBL_T.length; i++) {
    if (t <= TBL_T[i]) return (i - 1 + (t - TBL_T[i - 1]) / (TBL_T[i] - TBL_T[i - 1])) * 25;
  }
  return 1000;
};

// range diorama: 1000 m = 5.2 u along X; heights and drift 10 m per unit
// (stretched ~19x so a 12.5 m drop over a kilometre is visible at all)
const RG_X0 = -2.0;
const RG_SX = 5.2 / 1000;
const RG_SY = 0.1;
const LOS_Y = 1.55;
const RG_LAP_T = 9; // seconds per range lap (bullets fly in REAL time)
const SHOT_A = 0.05;
const SHOT_B = 0.45;
const FLIGHT = 1.9227 / RG_LAP_T;

const pulse = (u, a, b) => (u <= a || u >= b ? 0 : Math.sin(Math.PI * ((u - a) / (b - a))));

// ---- geometry helpers ---------------------------------------------------------
// lathe along +X from [[r, x], ...]; keeps the angular range psi0..psi1 (deg),
// psi measured in the YZ plane from +Z (toward the camera) toward +Y (up)
function latheX(pts, mat, psi0 = 0, psi1 = 360, segs = 48) {
  const full = psi1 - psi0 >= 360;
  const v = pts.map(([r, x]) => new THREE.Vector2(Math.max(r, 0), x));
  const n = Math.max(3, Math.round((segs * (psi1 - psi0)) / 360));
  const geo = new THREE.LatheGeometry(v, n, full ? 0 : -psi1 * DEG, full ? TAU : (psi1 - psi0) * DEG);
  geo.rotateZ(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// annular sector extruded along X (lugs, brake bridges, segmented rings)
function sector(r0, r1, psi0, psi1, x0, x1, mat) {
  const P = (r, psi) => new THREE.Vector2(-r * Math.cos(psi * DEG), r * Math.sin(psi * DEG));
  const s = new THREE.Shape();
  const N = Math.max(4, Math.round((psi1 - psi0) / 6));
  for (let i = 0; i <= N; i++) {
    const p = P(r1, psi0 + ((psi1 - psi0) * i) / N);
    if (i === 0) s.moveTo(p.x, p.y);
    else s.lineTo(p.x, p.y);
  }
  for (let i = N; i >= 0; i--) {
    const p = P(r0, psi0 + ((psi1 - psi0) * i) / N);
    s.lineTo(p.x, p.y);
  }
  const geo = new THREE.ExtrudeGeometry(s, { depth: x1 - x0, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);
  geo.translate(x0, 0, 0);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

// flat "cut steel" faces where a half-shell was sliced by the z = 0 plane
function sectionCaps(poly, mat) {
  const g = new THREE.Group();
  const shape = new THREE.Shape(poly.map(([r, x]) => new THREE.Vector2(x, r)));
  const geo = new THREE.ShapeGeometry(shape);
  const top = new THREE.Mesh(geo, mat);
  const bot = new THREE.Mesh(geo, mat);
  bot.scale.y = -1;
  top.position.z = bot.position.z = 0.0008;
  g.add(top, bot);
  return g;
}

// a turned wall: closed [outer fwd, inner back] profile in `mat`, a dark liner
// just inside it (so no concave metal mirror is ever on show), and an optional
// half-shell version (far half only) with section caps. Returns { full, half }.
function shell(outer, t, mat, liner, sectionMat, { cut = true, segs = 64, keep = [90, 270] } = {}) {
  const inner = outer.map(([r, x]) => [r - t, x]);
  const poly = [...outer, ...inner.slice().reverse()];
  const lin = inner.map(([r, x]) => [r - 0.0012, x]);
  const full = new THREE.Group();
  full.add(latheX(poly, mat, 0, 360, segs), latheX(lin, liner, 0, 360, segs));
  let half = null;
  if (cut) {
    half = new THREE.Group();
    half.add(latheX(poly, mat, keep[0], keep[1], segs), latheX(lin, liner, keep[0], keep[1], segs), sectionCaps(poly, sectionMat));
    half.visible = false;
  }
  return { full, half, poly };
}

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

// unit cylinder along +Y, stretched between two points each frame
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _m4 = new THREE.Matrix4();
const _sc = new THREE.Vector3();
function segMatrix(a, b, r, out) {
  _d.subVectors(b, a);
  const len = Math.max(1e-5, _d.length());
  _q.setFromUnitVectors(_up, _d.multiplyScalar(1 / len));
  _sc.set(r, len, r);
  _a.addVectors(a, b).multiplyScalar(0.5);
  return out.compose(_a, _q, _sc);
}

// ---- scale-ring textures --------------------------------------------------------
function turretTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#1d1f23';
  x.fillRect(0, 0, 1024, 128);
  x.fillStyle = '#e9ecef';
  x.strokeStyle = '#e9ecef';
  for (let i = 0; i < 100; i++) {
    const px = (i / 100) * 1024;
    const major = i % 10 === 0;
    const mid = i % 5 === 0;
    x.fillRect(px - (major ? 2 : 1), 0, major ? 4 : 2, major ? 48 : mid ? 34 : 22);
  }
  x.font = '600 44px "Segoe UI", Arial, sans-serif';
  x.textAlign = 'center';
  for (let i = 0; i < 10; i++) x.fillText(String(i), (i / 10) * 1024, 104);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function zoomTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = '#202226';
  x.fillRect(0, 0, 1024, 96);
  x.fillStyle = '#e9ecef';
  x.font = '600 40px "Segoe UI", Arial, sans-serif';
  x.textAlign = 'center';
  // numbers spread over the ring's 100 degrees of travel (see ZOOM_TURN)
  [5, 10, 15, 20, 25].forEach((n, i) => {
    const px = 512 - (i / 4) * (100 / 360) * 1024 + 140;
    x.fillText(String(n), px, 62);
    x.fillRect(px - 2, 72, 4, 18);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function buildSniperRifle({ scene, stage }) {
  const root = new THREE.Group();
  scene.add(root);
  const labels = calloutSets(['exterior', 'internal', 'fire', 'optics', 'zoom', 'turret', 'range', 'recoil']);
  let labelMode = false;

  // ---- materials ------------------------------------------------------------
  // Dark steel at metalness ~0.55 so the key/rim light still shapes it on the
  // dark studio backdrop (pure metal reads black here, see ak-47/model.js).
  const nitride = new THREE.MeshPhysicalMaterial({ color: 0x3b3f45, metalness: 0.55, roughness: 0.38, side: THREE.DoubleSide });
  const blackAnod = new THREE.MeshPhysicalMaterial({ color: 0x2b2e33, metalness: 0.45, roughness: 0.42, clearcoat: 0.2, clearcoatRoughness: 0.4, side: THREE.DoubleSide });
  // hard-anodised tube with handling marks in the coat (polish rung 2: the
  // smudge recipe; coat raised 0.25 -> 0.45 so the map has coat to modulate)
  const scopeMat = new THREE.MeshPhysicalMaterial({
    color: 0x2a2d32,
    metalness: 0.45,
    roughness: 0.4,
    clearcoat: 0.45,
    clearcoatRoughness: 0.24,
    clearcoatRoughnessMap: smudgeMap(),
    side: THREE.DoubleSide,
  });
  const liner = new THREE.MeshStandardMaterial({ color: 0x111214, metalness: 0, roughness: 0.92, side: THREE.DoubleSide });
  const sectionMat = new THREE.MeshPhysicalMaterial({ color: 0x6c7279, metalness: 0.3, roughness: 0.55, side: THREE.DoubleSide });
  const boltSteel = materials.brushedSteel(0xd4d8dd);
  boltSteel.roughness = 0.34;
  boltSteel.side = THREE.DoubleSide;
  const brass = new THREE.MeshPhysicalMaterial({ color: 0xd6ad5e, metalness: 1, roughness: 0.27, side: THREE.DoubleSide });
  const copper = new THREE.MeshPhysicalMaterial({ color: 0xc27b4f, metalness: 1, roughness: 0.3, side: THREE.DoubleSide });
  const stockMat = materials.polymer(0x8b7758, { detail: true, macro: true });
  stockMat.side = THREE.DoubleSide;
  // the riser is a beveled box (0..1 UVs per face): it must not share the
  // stock's shape-space panel maps, so it gets the plain polymer
  const riserMat = materials.polymer(0x8b7758, { detail: true, macro: true });
  riserMat.side = THREE.DoubleSide;
  const rubber = materials.rubber(0x1b1c1f);
  const fabric = new THREE.MeshPhysicalMaterial({ color: 0x6d6250, metalness: 0, roughness: 0.96, sheen: 0.6, sheenRoughness: 0.8, sheenColor: new THREE.Color(0x8a7e68) });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
  const coatedGlass = new THREE.MeshPhysicalMaterial({
    color: 0x0c1218,
    metalness: 0.2,
    roughness: 0.03,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    iridescence: 0.75,
    iridescenceIOR: 1.3,
    iridescenceThicknessRange: [220, 520],
  });
  const accent = new THREE.Color(0x62d0c4);
  const accentMat = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
  const warmMat = new THREE.MeshBasicMaterial({ color: 0xffa25a, toneMapped: false });
  const rayMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.84, 0.5), toneMapped: false });
  const addMat = (color, opacity = 1) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });

  // ---- staging ----------------------------------------------------------------
  const mainG = new THREE.Group();
  root.add(mainG);
  const plinth = studioPlinth({ w: 4.7, d: 1.8 });
  mainG.add(plinth);

  const rig = new THREE.Group(); // the rifle, rifle-local frame
  rig.position.set(RX, BORE_Y, 0);
  mainG.add(rig);
  const kick = new THREE.Group(); // everything that recoils
  rig.add(kick);

  // ---- stock (composite, one piece; ghosts on reveal) ----------------------------
  // side profile: slim fore-end, a distinct raked pistol grip with a notch
  // behind it, a high comb and a flat butt. Corner-cut twice (Chaikin) so the
  // silhouette carries fillets instead of polygon corners.
  const stockPts = [
    [1.4, -0.088], [1.43, -0.11], [1.43, -0.145], [1.4, -0.168],
    [0.25, -0.168], [0.05, -0.19], [-0.52, -0.19],
    [-0.56, -0.24], [-0.6, -0.34], [-0.64, -0.44], [-0.665, -0.51],
    [-0.69, -0.545], [-0.77, -0.545], [-0.79, -0.51],
    [-0.775, -0.41], [-0.78, -0.31], [-0.83, -0.245],
    [-0.98, -0.222], [-1.2, -0.268], [-1.44, -0.325],
    [-1.5, -0.36], [-1.5, 0.02],
    [-1.47, 0.045], [-1.18, 0.045], [-1.15, 0.0], [-1.13, -0.06],
    [-0.7, -0.06], [-0.66, -0.03], [0.14, -0.03], [0.18, -0.088],
  ];
  const chaikin = (pts, it) => {
    let a = pts;
    for (let k = 0; k < it; k++) {
      const b = [];
      for (let i = 0; i < a.length; i++) {
        const p = a[i];
        const q = a[(i + 1) % a.length];
        b.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
      }
      a = b;
    }
    return a;
  };
  const stockShape = new THREE.Shape(chaikin(stockPts, 2).map(([x, y]) => new THREE.Vector2(x, y)));
  const STOCK_D = 0.1;
  const stockGeo = new THREE.ExtrudeGeometry(stockShape, {
    depth: STOCK_D,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.028,
    bevelSegments: 6,
    curveSegments: 8,
  });
  stockGeo.translate(0, 0, -STOCK_D / 2);
  stockGeo.computeVertexNormals();
  // moulded-in stippled panels where the hands go (pistol grip, fore-end
  // underside), a darker tone, over a faint sprayed speckle. Shape coords.
  const stockFinish = panelFinishMaps({
    key: 'sniper-stock',
    bounds: [-1.52, -0.56, 1.45, 0.06],
    panels: [
      // pistol grip, both faces
      [[-0.585, -0.235], [-0.62, -0.33], [-0.66, -0.44], [-0.68, -0.495], [-0.75, -0.495], [-0.762, -0.44], [-0.758, -0.33], [-0.775, -0.26], [-0.74, -0.235]],
      // fore-end, a long strip under the support hand
      [[0.42, -0.152], [1.22, -0.152], [1.24, -0.135], [1.22, -0.112], [0.42, -0.112], [0.4, -0.132]],
    ],
  });
  stockMat.map = stockFinish.map;
  stockMat.normalMap = stockFinish.normalMap;
  stockMat.normalScale = new THREE.Vector2(0.9, 0.9);
  stockMat.needsUpdate = true;
  const stock = new THREE.Mesh(stockGeo, stockMat);
  stock.castShadow = true;
  stock.receiveShadow = true;
  kick.add(stock);

  // adjustable cheek riser on two posts + butt pad with spacers
  const riser = beveledBox(0.3, 0.045, 0.15, riserMat, 0.018);
  riser.position.set(-1.33, 0.1, 0);
  kick.add(riser);
  for (const px of [-1.24, -1.42]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.07, 14), boltSteel);
    post.position.set(px, 0.06, 0);
    kick.add(post);
  }
  const spacer = beveledBox(0.03, 0.4, 0.15, blackAnod, 0.01);
  spacer.position.set(-1.53, -0.16, 0);
  const pad = beveledBox(0.045, 0.43, 0.16, rubber, 0.02);
  pad.position.set(-1.567, -0.165, 0);
  kick.add(spacer, pad);

  // ---- barrel ---------------------------------------------------------------------
  const barrelR = (x) => {
    if (x < 0.12) return 0.047;
    if (x < 0.14) return 0.058;
    if (x < 0.4) return 0.052;
    if (x < 1.25) return 0.052 - ((x - 0.4) / 0.85) * 0.012;
    return 0.04 - ((x - 1.25) / 0.78) * 0.002;
  };
  const bOuter = [];
  for (let i = 0; i <= 60; i++) {
    const x = (i / 60) * MUZZLE_X;
    bOuter.push([barrelR(x), x]);
  }
  bOuter.push([0.03, MUZZLE_X]);
  const bInner = [
    [0.0205, 0], [0.0205, 0.13], [0.0155, 0.145], [0.0155, 0.17], [BORE_R, 0.19],
    [BORE_R, MUZZLE_X - 0.01], [0.016, MUZZLE_X],
  ];
  const barrelPoly = [[0.0205, 0], ...bOuter, ...bInner.slice().reverse()];
  const barrelFull = new THREE.Group();
  barrelFull.add(latheX(barrelPoly, nitride, 0, 360, 56));
  barrelFull.add(latheX(bInner.map(([r, x]) => [r - 0.001, x]), liner, 0, 360, 32));
  const barrelHalf = new THREE.Group();
  barrelHalf.add(latheX(barrelPoly, nitride, 90, 270, 40));
  barrelHalf.add(latheX(bInner.map(([r, x]) => [r - 0.001, x]), liner, 90, 270, 24));
  barrelHalf.add(sectionCaps(barrelPoly, sectionMat));
  barrelHalf.visible = false;
  kick.add(barrelFull, barrelHalf);

  // rifling: four lands spiralling once per 254 mm, drawn on the far half only
  const riflingMat = new THREE.MeshStandardMaterial({ color: 0x8c939b, metalness: 0.6, roughness: 0.4 });
  const rifling = new THREE.Group();
  for (let k = 0; k < 4; k++) {
    let run = [];
    const flush = () => {
      if (run.length > 2) rifling.add(tubeAlong(run, 0.0018, riflingMat, { tubularSegments: run.length * 2, radialSegments: 5 }));
      run = [];
    };
    for (let i = 0; i <= 600; i++) {
      const x = 0.19 + (i / 600) * (MUZZLE_X - 0.2);
      const psi = k * 90 + (x / TWIST) * 360;
      const pm = ((psi % 360) + 360) % 360;
      if (pm >= 92 && pm <= 268) {
        const r = BORE_R - 0.0004;
        run.push([x, r * Math.sin(psi * DEG), r * Math.cos(psi * DEG)]);
      } else flush();
    }
    flush();
  }
  rifling.visible = false;
  kick.add(rifling);

  // muzzle brake: rings joined by top/bottom bridges; the side ports are real holes
  const brake = new THREE.Group();
  const ringSpans = [[BRAKE_X0, 2.06], [2.11, 2.13], [2.18, 2.2], [2.25, BRAKE_X1]];
  for (const [x0, x1] of ringSpans) {
    const ringPoly = [[0.046, x0], [0.046, x1], [0.016, x1], [0.016, x0]];
    const ring = latheX(
      [[0.04, x0], [0.046, x0 + 0.004], [0.046, x1 - 0.004], [0.042, x1], [0.016, x1], [0.016, x0], [0.04, x0]],
      nitride,
    );
    ring.userData.poly = ringPoly;
    brake.add(ring);
  }
  for (const [x0, x1] of [[2.06, 2.11], [2.13, 2.18], [2.2, 2.25]]) {
    brake.add(sector(0.016, 0.046, 55, 125, x0, x1, nitride));
    brake.add(sector(0.016, 0.046, 235, 305, x0, x1, nitride));
  }
  kick.add(brake);

  // ---- receiver --------------------------------------------------------------------
  const recvFull = new THREE.Group();
  const recvProfile = (x0, x1) => [
    [RECV_R - 0.006, x0], [RECV_R, x0 + 0.006], [RECV_R, x1 - 0.006], [RECV_R - 0.006, x1],
    [RECV_IN, x1], [RECV_IN, x0],
  ];
  recvFull.add(latheX(recvProfile(-0.06, RECV_X1), nitride));
  recvFull.add(latheX(recvProfile(RECV_X0, -0.32), nitride));
  // middle section with the ejection port cut out of the upper right side
  recvFull.add(latheX([[RECV_R, -0.32], [RECV_R, -0.06], [RECV_IN, -0.06], [RECV_IN, -0.32], [RECV_R, -0.32]], nitride, 78, 345));
  recvFull.add(latheX([[RECV_IN - 0.001, RECV_X0], [RECV_IN - 0.001, RECV_X1]], liner, 0, 360, 40));
  const recvHalf = new THREE.Group();
  const recvPoly = recvProfile(RECV_X0, RECV_X1);
  recvHalf.add(latheX(recvPoly, nitride, 90, 270));
  recvHalf.add(latheX([[RECV_IN - 0.001, RECV_X0], [RECV_IN - 0.001, RECV_X1]], liner, 90, 270, 30));
  recvHalf.add(sectionCaps(recvPoly, sectionMat));
  recvHalf.visible = false;
  kick.add(recvFull, recvHalf);
  // lug abutments: a shoulder ring with two raceway gaps (left/right) the lugs
  // can only slide back through once the bolt is turned 90 degrees
  const shoulderFull = new THREE.Group();
  shoulderFull.add(sector(BOLT_R + 0.001, RECV_IN, 30, 150, -0.095, -0.06, nitride));
  shoulderFull.add(sector(BOLT_R + 0.001, RECV_IN, 210, 330, -0.095, -0.06, nitride));
  kick.add(shoulderFull);
  // recoil lug + bottom metal + trigger guard
  const recoilLug = beveledBox(0.02, 0.15, 0.12, nitride, 0.004);
  recoilLug.position.set(0.13, -0.06, 0);
  kick.add(recoilLug);
  const floorplate = beveledBox(0.33, 0.014, 0.1, blackAnod, 0.005);
  floorplate.position.set(-0.15, -0.197, 0);
  kick.add(floorplate);
  const guard = tubeAlong(
    [[-0.3, -0.205, 0], [-0.31, -0.27, 0], [-0.36, -0.3, 0], [-0.46, -0.3, 0], [-0.53, -0.27, 0], [-0.56, -0.235, 0]],
    0.012,
    blackAnod,
    { tubularSegments: 40, radialSegments: 10 },
  );
  kick.add(guard);
  const triggerG = new THREE.Group();
  triggerG.position.set(-0.4, -0.2, 0);
  triggerG.add(
    tubeAlong([[0, 0, 0], [-0.006, -0.035, 0], [0.004, -0.07, 0]], 0.0075, boltSteel, { tubularSegments: 16, radialSegments: 8 }),
  );
  kick.add(triggerG);

  // scope rail (picatinny) with cross slots
  const rail = beveledBox(0.8, 0.026, 0.07, blackAnod, 0.006);
  rail.position.set(-0.24, RECV_R + 0.01, 0);
  kick.add(rail);
  for (let i = 0; i < 23; i++) {
    const tooth = beveledBox(0.018, 0.012, 0.072, blackAnod, 0.003);
    tooth.position.set(-0.62 + i * 0.0333, RECV_R + 0.028, 0);
    kick.add(tooth);
  }
  // scope rings
  for (const rxp of [-0.5, 0.06]) {
    const base = beveledBox(0.06, 0.04, 0.09, blackAnod, 0.006);
    base.position.set(rxp, RECV_R + 0.045, 0);
    const post = beveledBox(0.05, 0.07, 0.03, blackAnod, 0.006);
    post.position.set(rxp, RECV_R + 0.09, 0);
    const band = latheX([[0.07, rxp - 0.025], [0.07, rxp + 0.025], [0.0575, rxp + 0.025], [0.0575, rxp - 0.025], [0.07, rxp - 0.025]], blackAnod);
    band.position.y = SCOPE_H;
    kick.add(base, post, band);
  }

  // ---- magazine (opaque: the stack inside is never on show) ----------------------
  const mag = beveledBox(0.285, 0.26, 0.09, blackAnod, 0.01);
  mag.position.set(-0.145, -0.205, 0);
  kick.add(mag);
  const magFloor = beveledBox(0.3, 0.025, 0.1, blackAnod, 0.008);
  magFloor.position.set(-0.145, -0.335, 0);
  kick.add(magFloor);

  // ---- bipod ------------------------------------------------------------------------
  const bipod = new THREE.Group();
  bipod.position.set(1.25, -0.215, 0);
  const bpBase = beveledBox(0.08, 0.035, 0.07, blackAnod, 0.008);
  bipod.add(bpBase);
  const LEG = (-0.215 - FLOOR_Y + 0.0) / (Math.cos(16 * DEG) * Math.cos(8 * DEG));
  for (const sz of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(0, -0.01, sz * 0.03);
    leg.rotation.set(sz * 16 * DEG, 0, 8 * DEG, 'XZY');
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, LEG * 0.55, 16), blackAnod);
    upper.position.y = -LEG * 0.275;
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, LEG * 0.5, 14), boltSteel);
    lower.position.y = -LEG * 0.72;
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 12), rubber);
    foot.scale.y = 0.75;
    foot.position.y = -LEG + 0.012;
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 12), blackAnod);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0, -LEG * 0.56, 0.012 * sz);
    for (const m of [upper, lower, foot, knob]) m.castShadow = true;
    leg.add(upper, lower, foot, knob);
    bipod.add(leg);
  }
  kick.add(bipod);

  // ---- rear support ------------------------------------------------------------------
  // rear monopod: an adjustable leg under the butt (recoils with the rifle)
  const monopod = new THREE.Group();
  monopod.position.set(-1.36, 0, 0);
  {
    const yTop = -0.33;
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 20), blackAnod);
    housing.position.y = yTop - 0.06;
    const wheel = latheX([[0.03, -0.012], [0.038, -0.006], [0.038, 0.006], [0.03, 0.012]], blackAnod, 0, 360, 28);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.y = yTop - 0.135;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, yTop - 0.15 - (FLOOR_Y + 0.03), 16), boltSteel);
    post.position.y = (yTop - 0.15 + FLOOR_Y + 0.03) / 2;
    const foot = latheX([[0, 0], [0.03, 0], [0.032, 0.008], [0.016, 0.03], [0, 0.03]], rubber, 0, 360, 24);
    foot.rotation.z = Math.PI / 2;
    foot.position.y = FLOOR_Y;
    for (const m of [housing, post]) m.castShadow = true;
    monopod.add(housing, wheel, post, foot);
  }
  kick.add(monopod);

  // ---- cartridges ---------------------------------------------------------------------
  const caseProfile = [
    [0, 0], [0.0195, 0], [0.02, 0.003], [0.0172, 0.006], [0.0172, 0.01], [0.0198, 0.012],
    [0.0192, 0.13], [0.0145, 0.145], [0.0145, CASE_L], [0.012, CASE_L],
  ];
  const bulletProfile = [
    [0, 0], [0.0095, 0], [BUL_R, 0.013], [BUL_R, 0.05], [0.0122, 0.066], [0.0098, 0.08],
    [0.0062, 0.093], [0.0025, 0.102], [0, BUL_L],
  ];
  const makeBullet = () => {
    const g = new THREE.Group();
    g.add(latheX(bulletProfile, copper, 0, 360, 28));
    // rifling engraving: shallow dark bands, set at the twist's helix angle
    const engr = new THREE.MeshStandardMaterial({ color: 0x6e3f26, metalness: 0.8, roughness: 0.5 });
    const helix = Math.atan((TAU * BUL_R) / TWIST);
    for (let k = 0; k < 4; k++) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.0016, 0.004), engr);
      const psi = k * 90 * DEG;
      band.position.set(0.032, (BUL_R + 0.0004) * Math.sin(psi), (BUL_R + 0.0004) * Math.cos(psi));
      band.rotation.x = -psi;
      band.rotateY(helix);
      g.add(band);
    }
    return g;
  };
  const makeCase = () => latheX(caseProfile, brass, 0, 360, 28);
  const makeRound = () => {
    const g = new THREE.Group();
    g.add(makeCase());
    const b = makeBullet();
    b.position.x = BUL_BASE;
    g.add(b);
    return g;
  };
  const caseA = makeCase(); // the round fired this lap (its bullet is `bullet`)
  const bullet = makeBullet();
  const roundB = makeRound(); // fed this lap
  const roundC = makeRound(); // rises to the top of the magazine
  kick.add(caseA, bullet, roundB, roundC);

  // ---- bolt -----------------------------------------------------------------------------
  const boltG = new THREE.Group();
  const boltRot = new THREE.Group();
  boltG.add(boltRot);
  boltRot.add(latheX([[0.006, 0.0], [BOLT_R - 0.002, 0.0], [BOLT_R, -0.004], [BOLT_R, -0.655], [0, -0.655]], boltSteel, 0, 360, 40));
  // two locking lugs at the bolt head, vertical when locked
  const lugs = new THREE.Group();
  const lugMat = boltSteel.clone();
  lugMat.emissive = new THREE.Color(0x62d0c4);
  lugMat.emissiveIntensity = 0;
  lugs.add(sector(BOLT_R - 0.002, RECV_IN - 0.002, 65, 115, -0.055, -0.006, lugMat));
  lugs.add(sector(BOLT_R - 0.002, RECV_IN - 0.002, 245, 295, -0.055, -0.006, lugMat));
  boltRot.add(lugs);
  const handle = tubeAlong(
    [[-0.645, 0, 0.02], [-0.652, -0.006, 0.07], [-0.67, -0.05, 0.11], [-0.688, -0.098, 0.12]],
    0.011,
    boltSteel,
    { tubularSegments: 24, radialSegments: 12 },
  );
  const knobBolt = latheX([[0, -0.03], [0.02, -0.026], [0.027, -0.01], [0.027, 0.012], [0.018, 0.03], [0, 0.034]], blackAnod, 0, 360, 24);
  knobBolt.rotation.z = Math.PI / 2;
  knobBolt.position.set(-0.69, -0.11, 0.12);
  boltRot.add(handle, knobBolt);
  // shroud + cocking piece (do not rotate with the bolt)
  boltG.add(latheX([[0.031, -0.655], [0.032, -0.7], [0.03, -0.77], [0.02, -0.795], [0, -0.8]], nitride, 0, 360, 32));
  const cockingPiece = latheX([[0.011, 0], [0.012, -0.004], [0.012, -0.03], [0.008, -0.036], [0, -0.036]], blackAnod, 0, 360, 20);
  boltG.add(cockingPiece);
  const pinTip = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.02, 10), boltSteel);
  pinTip.rotation.z = Math.PI / 2;
  boltG.add(pinTip);
  kick.add(boltG);

  // ---- shot effects ------------------------------------------------------------------------
  const boreGas = new THREE.Mesh(new THREE.CylinderGeometry(BORE_R * 0.92, BORE_R * 0.92, 1, 16, 1, true), addMat(0xff8a3a, 0.9));
  boreGas.rotation.z = -Math.PI / 2;
  boreGas.visible = false;
  kick.add(boreGas);
  const primerFlash = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), addMat(0xffd28a, 1));
  primerFlash.visible = false;
  kick.add(primerFlash);
  const muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.06, 18, 14), addMat(0xffb060, 1));
  muzzleFlash.visible = false;
  kick.add(muzzleFlash);

  // brake gas jets: instanced puffs leaving the side ports angled back and the front
  const GAS_N = 90;
  const gasMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), addMat(0xffffff, 1), GAS_N);
  gasMesh.frustumCulled = false;
  gasMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(GAS_N * 3), 3);
  const gasSeed = rng(7);
  const gasP = [];
  for (let i = 0; i < GAS_N; i++) {
    const front = i % 5 === 0;
    const side = i % 2 === 0 ? 1 : -1;
    const port = BRAKE_PORTS[i % 3];
    const spread = (gasSeed() - 0.5) * 0.5;
    const dir = front
      ? new THREE.Vector3(1, spread * 0.6, (gasSeed() - 0.5) * 0.4).normalize()
      : new THREE.Vector3(-0.55 + spread * 0.3, (gasSeed() - 0.5) * 0.45, side).normalize();
    gasP.push({
      o: new THREE.Vector3(front ? BRAKE_X1 : port, 0, front ? 0 : side * 0.04),
      dir,
      sp: 0.55 + gasSeed() * 0.8,
      d: gasSeed() * 0.25,
      s: 0.02 + gasSeed() * 0.03,
    });
  }
  kick.add(gasMesh);

  // ejected case flight (separate from caseA so caseA can hide cleanly)
  const _col = new THREE.Color();

  // ---- recoil-step overlays ------------------------------------------------------------------
  const arrowGeo = new THREE.ConeGeometry(1, 1, 24);
  const shaftGeo = new THREE.CylinderGeometry(1, 1, 1, 16);
  const makeArrow = (mat) => {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(shaftGeo, mat);
    shaft.scale.set(0.02, 0.28, 0.02);
    shaft.position.y = 0.14;
    const head = new THREE.Mesh(arrowGeo, mat);
    head.scale.set(0.05, 0.09, 0.05);
    head.position.y = 0.325;
    g.add(shaft, head);
    g.userData.tip = new THREE.Object3D();
    g.userData.tip.position.y = 0.36;
    g.add(g.userData.tip);
    return g;
  };
  const arrowFwd = makeArrow(accentMat);
  arrowFwd.rotation.z = -Math.PI / 2;
  arrowFwd.position.set(BRAKE_X1 + 0.06, 0, 0);
  const arrowBack = makeArrow(warmMat);
  arrowBack.rotation.z = Math.PI / 2;
  arrowBack.position.set(-1.62, -0.19, 0);
  kick.add(arrowFwd, arrowBack);
  // eye-relief bracket behind the eyepiece
  const relief = new THREE.Group();
  const rx0 = SCOPE_X - S_HALF;
  const rx1 = rx0 - EYE_RELIEF;
  const rLine = new THREE.Mesh(shaftGeo, accentMat);
  rLine.scale.set(0.008, EYE_RELIEF, 0.008);
  rLine.rotation.z = Math.PI / 2;
  rLine.position.set((rx0 + rx1) / 2, SCOPE_H, 0);
  relief.add(rLine);
  for (const xx of [rx0, rx1]) {
    const tick = new THREE.Mesh(shaftGeo, accentMat);
    tick.scale.set(0.008, 0.11, 0.008);
    tick.position.set(xx, SCOPE_H, 0);
    relief.add(tick);
  }
  const eyeDot = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12), accentMat);
  eyeDot.position.set(rx1, SCOPE_H, 0);
  relief.add(eyeDot);
  kick.add(relief);

  // ======================================================================================
  // SCOPE
  // ======================================================================================
  const scopeMount = new THREE.Group();
  scopeMount.position.set(SCOPE_X, SCOPE_H, 0);
  kick.add(scopeMount);
  const scope = new THREE.Group();
  scopeMount.add(scope);
  // lifted: the scope moves to its own display group over the plinth, enlarged
  // and turned 180 deg about Y; the rifle is hidden meanwhile
  const liftG = new THREE.Group();
  liftG.position.set(0.55, 1.3, 0);
  liftG.scale.setScalar(LIFT_SCALE);
  liftG.rotation.y = Math.PI;
  root.add(liftG);

  const cutParts = []; // { full, half }
  const addShell = (outer, t, mat = scopeMat) => {
    const s = shell(outer, t, mat, liner, sectionMat, { keep: SCOPE_KEEP });
    scope.add(s.full, s.half);
    cutParts.push(s);
    return s;
  };
  // objective bell + main tube
  addShell(
    [[0.104, S_HALF], [0.108, S_HALF - 0.008], [0.108, 0.635], [0.104, 0.58], [0.078, 0.47], [0.057, 0.4], [0.057, -0.36]],
    0.006,
  );
  // turret saddle
  addShell([[0.064, -0.075], [0.068, -0.068], [0.068, 0.068], [0.064, 0.075]], 0.009);
  // ocular housing
  addShell([[0.06, -0.462], [0.062, -0.5], [0.068, -0.6], [0.068, -S_HALF + 0.006], [0.064, -S_HALF]], 0.007);

  // zoom (power) ring: ridged band + throw lever + engraved scale; rotates
  const zoomRing = new THREE.Group();
  const ridges = [];
  for (let i = 0; i < 9; i++) {
    const x = -0.37 - i * 0.01;
    ridges.push([0.066, x], [0.0685, x - 0.005]);
  }
  const zrOuter = [[0.062, -0.362], ...ridges, [0.066, -0.458], [0.062, -0.462]];
  const zr = shell(zrOuter, 0.004, blackAnod, liner, sectionMat, { segs: 72, keep: SCOPE_KEEP });
  zoomRing.add(zr.full, zr.half);
  cutParts.push(zr);
  const zoomBandGeo = new THREE.CylinderGeometry(0.0665, 0.0665, 0.024, 72, 1, true);
  zoomBandGeo.rotateZ(Math.PI / 2);
  const zoomBand = new THREE.Mesh(zoomBandGeo, new THREE.MeshStandardMaterial({ map: zoomTexture(), roughness: 0.6, metalness: 0.2 }));
  zoomBand.position.x = -0.374;
  zoomRing.add(zoomBand);
  const lever = beveledBox(0.03, 0.03, 0.012, blackAnod, 0.005);
  lever.position.set(-0.43, 0.08, 0);
  zoomRing.add(lever);
  scope.add(zoomRing);
  // index dot on the ocular for the zoom scale
  const indexDot = new THREE.Mesh(new THREE.SphereGeometry(0.004, 10, 8), accentMat);
  indexDot.position.set(-0.47, 0.0, 0.0612);
  scope.add(indexDot);

  // elevation turret (top): body, knurled cap, engraved 10-mil-per-turn scale
  const elevBase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.054, 0.04, 40), scopeMat);
  elevBase.position.set(TURRET_X, 0.08, 0);
  scope.add(elevBase);
  const elev = new THREE.Group();
  elev.position.set(TURRET_X, 0.1, 0);
  const elevCap = latheX([[0, 0.085], [0.05, 0.085], [0.06, 0.08], [0.062, 0.07], [0.062, 0.0], [0, 0]], blackAnod, 0, 360, 40);
  elevCap.rotation.z = Math.PI / 2; // lathe along +X -> along +Y
  elev.add(elevCap);
  for (let i = 0; i < 36; i++) {
    const k = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.03, 0.006), blackAnod);
    const a = (i / 36) * TAU;
    k.position.set(Math.sin(a) * 0.063, 0.062, Math.cos(a) * 0.063);
    k.rotation.y = a;
    elev.add(k);
  }
  const elevBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0625, 0.0625, 0.032, 80, 1, true), new THREE.MeshStandardMaterial({ map: turretTexture(), roughness: 0.55, metalness: 0.2 }));
  elevBand.position.y = 0.02;
  elev.add(elevBand);
  scope.add(elev);
  const turretIndex = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.012, 0.004), accentMat);
  turretIndex.position.set(TURRET_X, 0.093, 0.054);
  scope.add(turretIndex);
  // windage (right, toward camera: hidden when cut) + side focus (left)
  const windage = new THREE.Group();
  const wBase = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.04, 36), scopeMat);
  wBase.position.y = 0.08;
  const wCap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 36), blackAnod);
  wCap.position.y = 0.12;
  windage.add(wBase, wCap);
  windage.rotation.x = Math.PI / 2;
  windage.position.x = TURRET_X;
  scope.add(windage);
  const sideFocus = new THREE.Group();
  const sfBase = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.04, 36), scopeMat);
  sfBase.position.y = 0.08;
  const sfWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.025, 48), blackAnod);
  sfWheel.position.y = 0.11;
  sideFocus.add(sfBase, sfWheel);
  sideFocus.rotation.x = -Math.PI / 2;
  sideFocus.position.x = TURRET_X;
  scope.add(sideFocus);

  // lenses -------------------------------------------------------------------
  const lens = (R, tc, te, mat) => {
    const pts = [];
    const N = 10;
    for (let i = 0; i <= N; i++) {
      const r = (R * i) / N;
      pts.push([r, -(te / 2 + ((tc - te) / 2) * (1 - (r / R) ** 2))]);
    }
    for (let i = N; i >= 0; i--) {
      const r = (R * i) / N;
      pts.push([r, te / 2 + ((tc - te) / 2) * (1 - (r / R) ** 2)]);
    }
    return latheX(pts, mat, 0, 360, 40);
  };
  const objective = new THREE.Group();
  const objFront = lens(0.096, 0.03, 0.008, coatedGlass);
  objFront.position.x = S_OBJ + 0.018;
  const objBack = lens(0.093, 0.014, 0.02, glassMat);
  objBack.position.x = S_OBJ - 0.012;
  const objCell = latheX([[0.104, S_OBJ - 0.03], [0.104, S_OBJ + 0.04], [0.095, S_OBJ + 0.04], [0.095, S_OBJ - 0.03], [0.104, S_OBJ - 0.03]], blackAnod);
  objective.add(objFront, objBack, objCell);
  scope.add(objective);
  const eyepiece = new THREE.Group();
  const eye1 = lens(0.052, 0.022, 0.006, glassMat);
  eye1.position.x = S_EYE + 0.02;
  const eye2 = lens(0.058, 0.026, 0.008, coatedGlass);
  eye2.position.x = S_EYE - 0.045;
  eyepiece.add(eye1, eye2);
  scope.add(eyepiece);

  // erector assembly: tilts about its rear pivot under the turret's push
  const erector = new THREE.Group();
  erector.position.x = ER_PIVOT;
  scope.add(erector);
  const E = (x) => x - ER_PIVOT; // scope-local x -> erector-local x
  const erTube = new THREE.Group();
  const etPoly = [[ER_R, E(ER_FRONT)], [ER_R, E(ER_PIVOT + 0.01)], [ER_R - 0.003, E(ER_PIVOT + 0.01)], [ER_R - 0.003, E(ER_FRONT)], [ER_R, E(ER_FRONT)]];
  // straight guide slot at psi = 0 (the kept half once flipped) for the lens-cell pins
  const etFull = new THREE.Group();
  etFull.add(latheX(etPoly, scopeMat, 6, 354, 40));
  const etHalf = new THREE.Group();
  etHalf.add(latheX(etPoly, scopeMat, 270, 354, 20), latheX(etPoly, scopeMat, 366, 450, 20), sectionCaps(etPoly, sectionMat));
  etHalf.visible = false;
  erTube.add(etFull, etHalf);
  cutParts.push({ full: etFull, half: etHalf });
  const pivotBall = new THREE.Mesh(new THREE.SphereGeometry(0.036, 24, 16), scopeMat);
  pivotBall.position.x = 0.0;
  pivotBall.scale.set(0.5, 1, 1);
  erTube.add(pivotBall);
  erector.add(erTube);
  // reticle: etched glass plate in the first focal plane, rides the erector
  const retCanvas = document.createElement('canvas');
  retCanvas.width = retCanvas.height = 256;
  {
    const x = retCanvas.getContext('2d');
    x.strokeStyle = '#0b0d10';
    x.lineWidth = 3;
    x.beginPath();
    x.moveTo(8, 128);
    x.lineTo(248, 128);
    x.moveTo(128, 8);
    x.lineTo(128, 248);
    x.stroke();
    for (let i = -10; i <= 10; i++) {
      const p = 128 + i * 11;
      x.fillStyle = '#0b0d10';
      x.fillRect(p - 1.5, 120, 3, 16);
      x.fillRect(120, p - 1.5, 16, 3);
    }
  }
  const retTex = new THREE.CanvasTexture(retCanvas);
  const reticle = new THREE.Mesh(
    new THREE.CircleGeometry(ER_R - 0.004, 40),
    new THREE.MeshPhysicalMaterial({ color: 0xdff2ff, map: retTex, transparent: true, opacity: 0.75, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }),
  );
  reticle.rotation.y = Math.PI / 2;
  reticle.position.x = E(S_FFP);
  erector.add(reticle);
  // erector lens groups in cells with guide pins (pins sit at psi = 180, -Z)
  const erGlass = new THREE.MeshPhysicalMaterial({ color: 0x9fe3ff, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide, emissive: 0x2a6f86, emissiveIntensity: 0.4 });
  const makeErLens = () => {
    const g = new THREE.Group();
    // fat biconvex profile (real erectors are thick cemented groups): the
    // side cut shows a lens edge-on, and a thin one reads as a ring
    g.add(lens(0.024, 0.034, 0.008, erGlass));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0245, 0.0022, 8, 40), boltSteel);
    rim.rotation.y = Math.PI / 2;
    g.add(rim);
    g.add(latheX([[ER_R - 0.004, -0.012], [ER_R - 0.004, 0.012], [0.024, 0.012], [0.024, -0.012], [ER_R - 0.004, -0.012]], blackAnod));
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.02, 10), boltSteel);
    pin.rotation.x = Math.PI / 2;
    pin.position.z = ER_R + 0.004;
    g.add(pin);
    return g;
  };
  const erA = makeErLens();
  const erB = makeErLens();
  erector.add(erA, erB);
  // cam sleeve: translucent tube with two helical slots that turn with the ring
  const camSleeve = new THREE.Group();
  const camMat = new THREE.MeshPhysicalMaterial({ color: 0x9fb4c4, metalness: 0.3, roughness: 0.45, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide });
  const camTube = latheX([[ER_R + 0.006, E(0.04)], [ER_R + 0.006, E(-0.33)]], camMat, 0, 360, 48);
  camSleeve.add(camTube);
  camSleeve.position.x = 0;
  erector.add(camSleeve);

  // zoom cam: lens positions as a function of magnification. At 17.3x the
  // positions are SOLVED (paraxial, image lands exactly on the SFP); the cam
  // curve elsewhere is a smooth stand-in, which is why rays are only drawn at
  // 17.3x (see index.js).
  const imgZ = (zA, zB) => {
    const sp1 = 1 / (1 / FA - 1 / zA);
    const zI = zA + sp1;
    const s2 = zB - zI;
    const sp2 = 1 / (1 / FB - 1 / s2);
    return { zF: zB + sp2, m: (-sp1 / zA) * (-sp2 / s2) };
  };
  const RAY_ZA = 0.04;
  let RAY_ZB;
  {
    let lo = RAY_ZA + 0.04;
    let hi = 0.3;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (imgZ(RAY_ZA, mid).zF > RELAY_L) lo = mid;
      else hi = mid;
    }
    RAY_ZB = (lo + hi) / 2;
  }
  const RAY_M = (-imgZ(RAY_ZA, RAY_ZB).m * F_O) / F_E; // ~17.3x
  const pOf = (z) => clamp01((z - 5) / 20);
  const P_RAY = pOf(RAY_M);
  const camZA = (p) =>
    p < P_RAY ? RAY_ZA + 0.07 * (1 - p / P_RAY) ** 2 : RAY_ZA + 0.01 * ((p - P_RAY) / (1 - P_RAY)) ** 2;
  const KB = Math.log((RAY_ZB - 0.107) / (0.45 - 0.107)) / Math.log(1 - P_RAY);
  const camZB = (p) => 0.107 + (0.45 - 0.107) * (1 - p) ** KB;
  const ZOOM_TURN = 70 * DEG; // sleeve + ring rotation over 5x -> 25x
  // the two cam slots, drawn in sleeve space so turning the sleeve slides them
  // under the fixed pins
  const slotMat = new THREE.MeshStandardMaterial({ color: 0xe3e8ec, metalness: 0.4, roughness: 0.35 });
  for (const camFn of [camZA, camZB]) {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const p = i / 40;
      const x = E(S_FFP - camFn(p));
      const ang = p * ZOOM_TURN; // psi in sleeve frame (pins sit at psi 0)
      const r = ER_R + 0.0065;
      pts.push([x, r * Math.sin(ang), r * Math.cos(ang)]);
    }
    camSleeve.add(tubeAlong(pts, 0.0024, slotMat, { tubularSegments: 60, radialSegments: 6 }));
  }

  // turret plunger (pushes the erector down) and the return spring under it
  const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 14), boltSteel);
  plunger.position.x = TURRET_X;
  scope.add(plunger);
  const springMesh = coil({ turns: 7, radius: 0.009, length: 1, wireRadius: 0.0018, segmentsPerTurn: 18 }, boltSteel).mesh;
  springMesh.position.x = TURRET_X;
  scope.add(springMesh);

  // rays: 3 rays from the edge of the field, traced paraxially through the
  // objective, the solved erector pair and the eyepiece
  const RAY_SEG = 7;
  const rayMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), rayMat, 3 * RAY_SEG);
  rayMesh.frustumCulled = false;
  const rayPolys = [];
  {
    const theta = (0.012 * 25) / RAY_M;
    const zA = RAY_ZA;
    const zB = RAY_ZB;
    const H = 0.082;
    const xOf = (z) => S_FFP - z; // light-path coordinate -> scope x
    for (const h of [H, 0, -H]) {
      let y = h;
      let u = -theta;
      const pts = [];
      pts.push(new THREE.Vector3(S_OBJ + 0.42, h + theta * 0.42, 0));
      pts.push(new THREE.Vector3(S_OBJ, y, 0));
      u -= y / F_O;
      y += u * F_O;
      pts.push(new THREE.Vector3(xOf(0), y, 0));
      y += u * zA;
      pts.push(new THREE.Vector3(xOf(zA), y, 0));
      u -= y / FA;
      y += u * (zB - zA);
      pts.push(new THREE.Vector3(xOf(zB), y, 0));
      u -= y / FB;
      y += u * (RELAY_L - zB);
      pts.push(new THREE.Vector3(xOf(RELAY_L), y, 0));
      y += u * F_E;
      pts.push(new THREE.Vector3(S_EYE, y, 0));
      u -= y / F_E;
      const dz = 0.16; // a short stub toward the eye
      y += u * dz;
      pts.push(new THREE.Vector3(S_EYE - dz, y, 0));
      rayPolys.push(pts);
    }
    let k = 0;
    for (const pts of rayPolys) {
      for (let i = 0; i < RAY_SEG; i++) rayMesh.setMatrixAt(k++, segMatrix(pts[i], pts[i + 1], 0.0016, _m4));
    }
    rayMesh.instanceMatrix.needsUpdate = true;
  }
  const raysG = new THREE.Group();
  raysG.add(rayMesh);
  // image arrows: upside-down at the first focal plane, upright at the second
  const imgArrow = (len, mat) => {
    const g = new THREE.Group();
    const s = new THREE.Mesh(shaftGeo, mat);
    s.scale.set(0.0035, Math.abs(len) * 0.75, 0.0035);
    s.position.y = (len * 0.75) / 2;
    const hd = new THREE.Mesh(arrowGeo, mat);
    hd.scale.set(0.009, Math.abs(len) * 0.3, 0.009);
    hd.position.y = len * 0.85;
    if (len < 0) hd.rotation.z = Math.PI;
    g.add(s, hd);
    return g;
  };
  const yFFP = rayPolys[1][2].y;
  const ySFP = rayPolys[1][5].y;
  const arrowFFP = imgArrow(yFFP * 1.0, accentMat);
  arrowFFP.position.set(S_FFP + 0.004, 0, 0.002);
  const arrowSFP = imgArrow(ySFP, accentMat);
  arrowSFP.position.set(S_SFP, 0, 0.002);
  raysG.add(arrowFFP, arrowSFP);
  // light beads travelling along the rays
  const BEADS = 4;
  const beadMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 10), addMat(0xfff1c8, 1), 3 * BEADS);
  beadMesh.frustumCulled = false;
  raysG.add(beadMesh);
  const rayLen = rayPolys.map((pts) => {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    return cum;
  });
  const pointOnRay = (r, f, out) => {
    const cum = rayLen[r];
    const L = cum[cum.length - 1] * f;
    let i = 1;
    while (i < cum.length - 1 && cum[i] < L) i++;
    const t = (L - cum[i - 1]) / (cum[i] - cum[i - 1]);
    return out.lerpVectors(rayPolys[r][i - 1], rayPolys[r][i], t);
  };
  scope.add(raysG);

  // exit pupil: the disc of light the eyepiece projects at the eye-relief plane
  // drawn as the beam it really is: a cylinder of light from the eyepiece to
  // the eye-relief plane whose width is the exit pupil, plus the disc there
  const pupilG = new THREE.Group();
  pupilG.position.x = -S_HALF - EYE_RELIEF;
  const pupilBeam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, EYE_RELIEF, 32, 1, true), addMat(0xffe7b0, 0.85));
  pupilBeam.rotation.z = Math.PI / 2;
  pupilBeam.position.x = EYE_RELIEF / 2;
  const pupil = new THREE.Mesh(new THREE.CircleGeometry(1, 40), addMat(0xfff1c8, 0.95));
  pupil.rotation.y = Math.PI / 2;
  const pupilRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 48), accentMat);
  pupilRing.rotation.y = Math.PI / 2;
  pupilRing.position.x = -0.001;
  pupilG.add(pupilBeam, pupil, pupilRing);
  scope.add(pupilG);

  // ---- through-the-eyepiece view (billboarded disc) ------------------------------------------
  const SIGHT = 512;
  const sightCanvas = document.createElement('canvas');
  sightCanvas.width = sightCanvas.height = SIGHT;
  const sctx = sightCanvas.getContext('2d');
  const sightTex = new THREE.CanvasTexture(sightCanvas);
  sightTex.colorSpace = THREE.SRGBColorSpace;
  const insetG = new THREE.Group();
  const insetDisc = new THREE.Mesh(new THREE.CircleGeometry(0.55, 64), new THREE.MeshBasicMaterial({ map: sightTex, toneMapped: false, transparent: true }));
  const insetBezel = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.6, 64), new THREE.MeshStandardMaterial({ color: 0x1c1e22, metalness: 0.4, roughness: 0.45 }));
  insetBezel.position.z = -0.001;
  insetG.add(insetDisc, insetBezel);
  const insetAnchor = new THREE.Object3D();
  insetAnchor.position.set(0.58, -0.3, 0);
  insetG.add(insetAnchor);
  root.add(insetG);
  insetG.visible = false;
  const hillR = rng(42);
  const hills = [];
  for (let i = 0; i <= 64; i++) hills.push(2 + hillR() * 5 + 3 * Math.sin(i * 0.7));
  const bushes = [];
  for (let i = 0; i < 26; i++) bushes.push({ x: (hillR() - 0.5) * 160, y: -2 - hillR() * 28, s: 0.6 + hillR() * 2.4 });
  let sightKey = '';
  function drawSight(zoom, tgtY) {
    const key = `${zoom.toFixed(2)}|${tgtY.toFixed(3)}`;
    if (key === sightKey) return;
    sightKey = key;
    const D = SIGHT;
    const C = D / 2;
    const k = D / (375 / zoom); // px per mil
    const X = (m) => C + m * k;
    const Y = (m) => C - (m + tgtY) * k; // world mil (target at 0) -> px
    const x = sctx;
    x.save();
    x.clearRect(0, 0, D, D);
    x.beginPath();
    x.arc(C, C, C - 1, 0, TAU);
    x.clip();
    const horizon = Y(-1.5);
    const sky = x.createLinearGradient(0, 0, 0, Math.max(1, horizon));
    sky.addColorStop(0, '#7ea6c9');
    sky.addColorStop(1, '#cfdbe2');
    x.fillStyle = sky;
    x.fillRect(0, 0, D, D);
    // distant ridge
    x.fillStyle = '#8b98a0';
    x.beginPath();
    x.moveTo(0, D);
    for (let i = 0; i <= 64; i++) x.lineTo(X(-200 + i * 6.25), Y(-1.5 + 0.8 + hills[i] * 0.22));
    x.lineTo(D, D);
    x.fill();
    const ground = x.createLinearGradient(0, horizon, 0, D);
    ground.addColorStop(0, '#7d7d5c');
    ground.addColorStop(1, '#5d6141');
    x.fillStyle = ground;
    x.fillRect(0, horizon, D, D - horizon);
    // bushes (nearer = lower in view and larger)
    x.fillStyle = '#4b5434';
    for (const b of bushes) {
      x.beginPath();
      x.ellipse(X(b.x), Y(b.y - 1.5), b.s * k * (1 + -b.y / 12), b.s * k * 0.5 * (1 + -b.y / 12), 0, 0, TAU);
      x.fill();
    }
    // target: 1.8 m board at 1000 m on two legs
    x.fillStyle = '#3b3a35';
    x.fillRect(X(-0.75), Y(-0.9), Math.max(1, 0.08 * k), 0.6 * k);
    x.fillRect(X(0.67), Y(-0.9), Math.max(1, 0.08 * k), 0.6 * k);
    x.fillStyle = '#f2efe6';
    x.fillRect(X(-0.9), Y(0.9), 1.8 * k, 1.8 * k);
    for (const [r, col] of [[0.75, '#1d1d1d'], [0.5, '#f2efe6'], [0.28, '#1d1d1d'], [0.1, '#e24b3b']]) {
      x.fillStyle = col;
      x.beginPath();
      x.arc(X(0), Y(0), r * k, 0, TAU);
      x.fill();
    }
    // reticle: first focal plane, so it is drawn in mils and grows with zoom
    x.strokeStyle = '#090a0c';
    x.fillStyle = '#090a0c';
    const lw = Math.max(1.3, 0.04 * k);
    x.lineWidth = lw;
    x.beginPath();
    x.moveTo(0, C);
    x.lineTo(D, C);
    x.moveTo(C, 0);
    x.lineTo(C, D);
    x.stroke();
    for (let i = -20; i <= 20; i++) {
      if (!i) continue;
      const big = i % 5 === 0;
      const h = (big ? 0.6 : 0.3) * k;
      x.fillRect(C + i * k - lw / 2, C - h / 2, lw, h);
      x.fillRect(C - h / 2, C - i * k - lw / 2, h, lw);
    }
    const post = Math.max(3, 0.25 * k);
    x.fillRect(C + 20 * k, C - post / 2, D, post);
    x.fillRect(0, C - post / 2, C - 20 * k, post);
    x.fillRect(C - post / 2, C + 20 * k, post, D);
    // vignette edge
    const vg = x.createRadialGradient(C, C, C * 0.82, C, C, C);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.85)');
    x.fillStyle = vg;
    x.fillRect(0, 0, D, D);
    x.restore();
    sightTex.needsUpdate = true;
  }
  const stopTick = stage?.onTick?.(() => {
    if (insetG.visible) insetG.quaternion.copy(stage.camera.quaternion);
  });

  // ======================================================================================
  // RANGE DIORAMA (step 7)
  // ======================================================================================
  const rangeG = new THREE.Group();
  rangeG.visible = false;
  root.add(rangeG);
  const rgPlinth = studioPlinth({ w: 7.2, d: 2.4 });
  rgPlinth.position.x = 0.15;
  rangeG.add(rgPlinth);
  // the mini rifle: a clone of the studio rifle, made BEFORE any callout exists
  const mini = new THREE.Group();
  // overlays never belong on the mini rifle; apply() re-shows the originals
  for (const o of [arrowFwd, arrowBack, relief, raysG, pupilG, erector, plunger, springMesh, roundC, monopod]) o.visible = false;
  const miniBody = kick.clone(true);
  monopod.visible = true;
  miniBody.traverse((o) => {
    if (o.isInstancedMesh) o.visible = false;
  });
  mini.add(miniBody);
  const MINI_S = 0.32;
  mini.scale.setScalar(MINI_S);
  // pivot at the bipod feet so dialling up tips the muzzle and drops the butt
  const FEET_X = 1.25 + Math.tan(8 * DEG) * (-0.215 - FLOOR_Y);
  const miniPivot = new THREE.Group();
  const muzzle0 = new THREE.Vector3(RG_X0, LOS_Y - SCOPE_H * MINI_S, 0);
  miniPivot.position.set(muzzle0.x + (FEET_X - MUZZLE_X) * MINI_S, muzzle0.y + FLOOR_Y * MINI_S, 0);
  mini.position.set(-FEET_X * MINI_S, -FLOOR_Y * MINI_S, 0);
  miniPivot.add(mini);
  rangeG.add(miniPivot);
  const benchMat = new THREE.MeshPhysicalMaterial({ color: 0x55585e, metalness: 0, roughness: 0.85 });
  const benchTop = miniPivot.position.y;
  const bench = beveledBox(0.3, benchTop - 0.26, 0.42, benchMat, 0.03);
  bench.position.set(miniPivot.position.x, (benchTop + 0.26) / 2, 0);
  rangeG.add(bench);
  const toeLocal = new THREE.Vector3(-1.46, -0.35, 0);
  const rearPostTop = 1.06;
  const rearX = miniPivot.position.x + (toeLocal.x - FEET_X) * MINI_S;
  const rearPost = beveledBox(0.14, rearPostTop - 0.26, 0.22, benchMat, 0.02);
  rearPost.position.set(rearX, (rearPostTop + 0.26) / 2, 0);
  rangeG.add(rearPost);
  const miniBag = beveledBox(0.1, 1, 0.12, fabric, 0.004);
  rangeG.add(miniBag);
  // target board at 1000 m, hinged at the top so a hit swings it
  const TGT_X = RG_X0 + 1000 * RG_SX;
  const tgtFrame = new THREE.Group();
  const tgtPostMat = new THREE.MeshPhysicalMaterial({ color: 0x4a4c50, metalness: 0.5, roughness: 0.5 });
  for (const sz of [-0.13, 0.13]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, LOS_Y + 0.12 - 0.26, 10), tgtPostMat);
    p.position.set(TGT_X, (LOS_Y + 0.12 + 0.26) / 2, sz);
    tgtFrame.add(p);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.28, 10), tgtPostMat);
  bar.rotation.x = Math.PI / 2;
  bar.position.set(TGT_X, LOS_Y + 0.12, 0);
  tgtFrame.add(bar);
  const tgtHinge = new THREE.Group();
  tgtHinge.position.set(TGT_X, LOS_Y + 0.12, 0);
  const faceC = document.createElement('canvas');
  faceC.width = faceC.height = 128;
  {
    const x = faceC.getContext('2d');
    x.fillStyle = '#f2efe6';
    x.fillRect(0, 0, 128, 128);
    for (const [r, col] of [[52, '#1d1d1d'], [36, '#f2efe6'], [20, '#1d1d1d'], [7, '#e24b3b']]) {
      x.fillStyle = col;
      x.beginPath();
      x.arc(64, 64, r, 0, TAU);
      x.fill();
    }
  }
  const faceTex = new THREE.CanvasTexture(faceC);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  const tgtMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.8, emissive: 0xffffff, emissiveIntensity: 0, emissiveMap: faceTex });
  const tgtBoard = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.2, 0.2), tgtMat);
  tgtBoard.material = [tgtPostMat, tgtMat, tgtPostMat, tgtPostMat, tgtPostMat, tgtPostMat];
  tgtBoard.material[1] = tgtMat;
  tgtBoard.material[0] = tgtMat;
  tgtBoard.position.y = -0.12;
  tgtHinge.add(tgtBoard);
  tgtFrame.add(tgtHinge);
  rangeG.add(tgtFrame);
  // 100 m ground marks
  for (let i = 1; i <= 10; i++) {
    const mk = beveledBox(0.025, 0.008, i === 10 ? 0.9 : 0.6, new THREE.MeshStandardMaterial({ color: 0x8d939a, roughness: 0.7 }), 0.003);
    mk.position.set(RG_X0 + i * 100 * RG_SX, 0.264, 0);
    rangeG.add(mk);
  }
  // line of sight
  const losMat = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false, transparent: true, opacity: 0.75 });
  const los = new THREE.Mesh(shaftGeo, losMat);
  rangeG.add(los);
  // trajectories: path A (aimed straight at the target), path B (dialled up + upwind)
  const scopeObjLocal = new THREE.Vector3(SCOPE_X + S_HALF, SCOPE_H, 0);
  const muzzleLocal = new THREE.Vector3(BRAKE_X1, 0, 0);
  const TILT_B = Math.atan((DIAL_UP * RG_SY) / RG_SX);
  const miniWorld = (local, tilt, out) => {
    miniPivot.rotation.z = tilt;
    miniPivot.updateMatrixWorld(true);
    return mini.localToWorld(out.copy(local));
  };
  const muzA = miniWorld(muzzleLocal, 0, new THREE.Vector3()).sub(root.position);
  const muzB = miniWorld(muzzleLocal, TILT_B, new THREE.Vector3()).sub(root.position);
  miniPivot.rotation.z = 0;
  const pathPoint = (m, dialled, out) => {
    const up = dialled ? DIAL_UP * m : 0;
    const side = dialled ? DIAL_WIND * m : 0;
    const muz = dialled ? muzB : muzA;
    const yIdeal = LOS_Y + (tbl(TBL_DROP, m) + up) * RG_SY;
    const blend = Math.max(0, 1 - m / 100); // ease out of the real muzzle position
    const y0 = LOS_Y + TBL_DROP[0] * RG_SY;
    return out.set(
      muz.x + m * RG_SX * ((TGT_X - muz.x) / (TGT_X - RG_X0)),
      yIdeal + (muz.y - y0) * blend,
      (-tbl(TBL_DRIFT, m) + side) * RG_SY,
    );
  };
  const PATH_N = 160;
  const makePath = (dialled, color) => {
    const pts = [];
    for (let i = 0; i <= PATH_N; i++) pts.push(pathPoint((i / PATH_N) * 1000, dialled, new THREE.Vector3()));
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, PATH_N, 0.012, 8, false);
    const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 1, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    rangeG.add(mesh);
    return { mesh, mat, geo };
  };
  const trailA = makePath(false, new THREE.Color(1.0, 0.55, 0.35));
  const trailB = makePath(true, new THREE.Color(0.5, 0.95, 0.88));
  // ground traces: each path's shadow on the range floor, which is where the
  // wind's sideways push reads from this elevated camera
  const makeTrace = (dialled, color) => {
    const pts = [];
    for (let i = 0; i <= PATH_N; i++) {
      const p = pathPoint((i / PATH_N) * 1000, dialled, new THREE.Vector3());
      p.y = 0.272;
      pts.push(p);
    }
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), PATH_N, 0.009, 6, false);
    const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0.6, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    rangeG.add(mesh);
    return { mesh, mat, geo };
  };
  const traceA = makeTrace(false, new THREE.Color(0.75, 0.42, 0.28));
  const traceB = makeTrace(true, new THREE.Color(0.35, 0.72, 0.66));
  // centre line on the floor: where the bullet would track with no wind
  const centre = new THREE.Mesh(shaftGeo, new THREE.MeshBasicMaterial({ color: 0x8d939a, transparent: true, opacity: 0.45, depthWrite: false }));
  segMatrix(new THREE.Vector3(RG_X0, 0.27, 0), new THREE.Vector3(RG_X0 + 1000 * RG_SX + 0.1, 0.27, 0), 0.004, _m4).decompose(centre.position, centre.quaternion, centre.scale);
  rangeG.add(centre);
  // drift bracket at 1000 m: from the centre line to where shot A landed
  const driftZ = -tbl(TBL_DRIFT, 1000) * RG_SY;
  const DX = RG_X0 + 1000 * RG_SX + 0.06;
  const driftG = new THREE.Group();
  const dLine = new THREE.Mesh(shaftGeo, warmMat);
  segMatrix(new THREE.Vector3(DX, 0.28, 0), new THREE.Vector3(DX, 0.28, driftZ), 0.007, _m4).decompose(dLine.position, dLine.quaternion, dLine.scale);
  driftG.add(dLine);
  for (const zz of [0, driftZ]) {
    const t = new THREE.Mesh(shaftGeo, warmMat);
    t.scale.set(0.006, 0.08, 0.006);
    t.position.set(DX, 0.3, zz);
    driftG.add(t);
  }
  const aDrift = new THREE.Object3D();
  aDrift.position.set(DX, 0.28, driftZ / 2);
  driftG.add(aDrift);
  rangeG.add(driftG);
  // wind arrow (blowing toward -Z, away from the camera). A FLAT arrow painted
  // on the range floor: a 3D shaft pointing straight away foreshortens into a
  // pin, while a flat silhouette keeps its head shape from this high camera.
  const windArrow = new THREE.Group();
  {
    const s = new THREE.Shape();
    const [hw, sw, sl, tl] = [0.15, 0.05, 0.42, 0.7];
    s.moveTo(-sw, 0);
    s.lineTo(sw, 0);
    s.lineTo(sw, sl);
    s.lineTo(hw, sl);
    s.lineTo(0, tl);
    s.lineTo(-hw, sl);
    s.lineTo(-sw, sl);
    s.closePath();
    const flat = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: accent, toneMapped: false, transparent: true, opacity: 0.85, depthWrite: false }));
    flat.rotation.x = -Math.PI / 2; // shape +Y -> world -Z, face up
    windArrow.add(flat);
  }
  rangeG.add(windArrow);
  const rgBullet = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff1c8, toneMapped: false }));
  rangeG.add(rgBullet);
  const dust = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), new THREE.MeshStandardMaterial({ color: 0xb7a888, roughness: 1, transparent: true, opacity: 0.6, depthWrite: false }));
  const dustAt = pathPoint(1000, false, new THREE.Vector3());
  dust.position.copy(dustAt);
  rangeG.add(dust);
  const hitFlash = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), addMat(0xfff1c8, 1));
  hitFlash.position.set(TGT_X - 0.02, LOS_Y, 0);
  rangeG.add(hitFlash);
  // wind: streaks drifting across the range (toward -Z), two crossings per lap
  const WIND_N = 46;
  const windMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), new THREE.MeshBasicMaterial({ color: 0xdfe8ee, transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false }), WIND_N);
  windMesh.frustumCulled = false;
  const wR = rng(5);
  const windP = [];
  for (let i = 0; i < WIND_N; i++) windP.push({ x: RG_X0 + 0.4 + wR() * 4.8, y: 0.5 + wR() * 1.9, ph: wR() });
  rangeG.add(windMesh);
  // range anchors for callouts
  const anchorAt = (m, dialled) => {
    const o = new THREE.Object3D();
    o.position.copy(pathPoint(m, dialled, new THREE.Vector3()));
    rangeG.add(o);
    return o;
  };
  const a100 = new THREE.Object3D();
  a100.position.set(RG_X0 + 100 * RG_SX, LOS_Y, 0);
  rangeG.add(a100);
  const a500 = anchorAt(500, false);
  const aLos = new THREE.Object3D();
  aLos.position.set(RG_X0 + 860 * RG_SX, LOS_Y, 0);
  rangeG.add(aLos);
  const aWind = new THREE.Object3D();
  aWind.position.set(RG_X0 + 330 * RG_SX, 0.278, 0.6);
  rangeG.add(aWind);
  windArrow.position.set(aWind.position.x, 0.276, 0.85); // tip at z = 0.15

  // ======================================================================================
  // CALLOUTS
  // ======================================================================================
  const L = labels.add;
  // exterior
  L('exterior', scope, 'Scope', [0.25, 0.06, 0], 70, 60);
  L('exterior', knobBolt, 'Bolt handle', [0, 0, 0], 295, 70);
  L('exterior', kick, 'Free-floated barrel', [1.0, 0.045, 0], 80, 70);
  L('exterior', kick, 'Muzzle brake', [2.16, 0.045, 0], 60, 50);
  L('exterior', kick, 'Magazine', [-0.1, -0.33, 0.045], 300, 50);
  L('exterior', bipod, 'Bipod', [0.02, -0.35, 0], 330, 60);
  L('exterior', riser, 'Cheek rest', [0.05, 0.03, 0], 70, 55);
  // internal (bolt step)
  L('internal', lugs, 'Locking lugs', [-0.03, -RECV_IN + 0.004, 0.01], 300, 80);
  L('internal', boltRot, 'Bolt', [-0.35, -BOLT_R, 0.01], 250, 70);
  L('internal', roundB, 'Cartridge', [0.2, 0.008, 0.01], 280, 170); // low, clear of the step rail
  L('internal', kick, 'Magazine', [-0.25, -0.3, 0.045], 225, 60);
  // fire step
  L('fire', cockingPiece, 'Striker', [-0.03, 0.01, 0], 62, 80);
  const bulletReadout = L('fire', bullet, 'Bullet', [0.06, BUL_R, 0], 75, 70);
  L('fire', kick, 'Rifling', [0.62, BORE_R * 0.4, -0.002], 285, 70);
  L('fire', kick, 'Free-float gap', [1.1, -0.058, 0.05], 300, 60);
  // optics
  L('optics', objective, 'Objective lens', [S_OBJ + 0.02, 0.095, 0], 60, 60);
  L('optics', erector, 'Reticle + upside-down image', [E(S_FFP), yFFP, 0], 280, 70);
  L('optics', erector, 'Erector lenses', [E(S_FFP - RAY_ZB), -0.026, 0], 255, 85);
  L('optics', scope, 'Upright again', [S_SFP, ySFP, 0], 115, 60);
  L('optics', eyepiece, 'Eyepiece', [S_EYE, -0.055, 0], 240, 60);
  const insetReadOptics = L('optics', insetAnchor, 'Through the eyepiece', [0, 0, 0], 330, 40);
  // zoom
  L('zoom', zoomRing, 'Zoom ring', [-0.41, -0.068, 0], 250, 60);
  L('zoom', camSleeve, 'Cam sleeve', [E(-0.15), -ER_R - 0.006, 0], 290, 70);
  L('zoom', erB, 'Erector lenses', [0, -0.026, 0], 255, 80);
  L('zoom', pupilG, 'Exit pupil (beam to your eye)', [0.06, -0.012, 0], 290, 50);
  const insetReadZoom = L('zoom', insetAnchor, '5x', [0, 0, 0], 330, 40);
  // turret
  L('turret', elev, 'Elevation turret', [0, 0.085, 0], 80, 60);
  L('turret', erTube, 'Erector tube', [E(-0.2), ER_R, 0], 100, 80);
  L('turret', springMesh, 'Return spring', [0, -0.3, 0], 290, 60);
  L('turret', erTube, 'Pivot', [0, -0.03, 0], 240, 50);
  const insetReadTurret = L('turret', insetAnchor, '0 clicks', [0, 0, 0], 330, 40);
  // range
  const rgReadout = L('range', rgBullet, '790 m/s', [0, 0.03, 0], 115, 55);
  L('range', aLos, 'Line of sight', [0, 0, 0], 95, 55);
  L('range', a100, '100 m: zeroed', [0, 0, 0], 100, 60);
  L('range', a500, '500 m: 1.85 m low', [0, 0, 0], 250, 55);
  L('range', dust, '1000 m: 12.5 m low', [0, 0, 0], 230, 60);
  L('range', aWind, 'Wind 4 m/s', [0, 0, 0], 90, 40);
  L('range', aDrift, '2.6 m downwind', [0, 0, 0], 300, 50);
  // recoil
  L('recoil', arrowFwd.userData.tip, 'Bullet + gas: forward', [0, 0, 0], 60, 50);
  L('recoil', arrowBack.userData.tip, 'Rifle: back at 1.9 m/s', [0, 0, 0], 300, 60);
  L('recoil', kick, 'Brake ports', [2.155, 0.046, 0.0], 70, 60);
  L('recoil', kick, 'Eye relief: about 9 cm', [rx0 - EYE_RELIEF / 2, SCOPE_H + 0.035, 0], 65, 60);

  const setLabels = (mode) => {
    labelMode = mode;
    labels.setLabels(mode);
    apply();
  };

  // ======================================================================================
  // POSE
  // ======================================================================================
  const state = {
    cyc: 0,
    reveal: 0,
    bcut: 0,
    lift: 0,
    scut: 0,
    rays: 0,
    beads: 0,
    zoom: 10,
    clicks: 0,
    raise: 0,
    inset: 0,
    range: 0,
    recoil: 0,
    pupil: 0,
  };
  const _v = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  let lastGhost = -1;

  function setGhost(g) {
    if (g === lastGhost) return;
    lastGhost = g;
    for (const m of [stockMat, riserMat]) {
      m.transparent = g > 0;
      m.opacity = g > 0 ? 0.13 : 1;
      m.depthWrite = !(g > 0);
      m.clearcoat = g > 0 ? 0 : 0.15;
      m.needsUpdate = true;
    }
    // ghosted, the near- and far-face grip panels double up into x-ray noise
    stockMat.map = g > 0 ? null : stockFinish.map;
    stockMat.normalMap = g > 0 ? null : stockFinish.normalMap;
    for (const m of [stock, riser]) m.castShadow = !(g > 0);
  }

  function apply() {
    const c = ((state.cyc % 1) + 1) % 1;
    const inRange = state.range > 0;
    mainG.visible = !inRange;
    rangeG.visible = inRange;

    // ---- reveal toggles ----
    setGhost(state.reveal);
    recvFull.visible = !state.reveal;
    recvHalf.visible = !!state.reveal;
    barrelFull.visible = !state.bcut;
    barrelHalf.visible = !!state.bcut;
    rifling.visible = !!state.bcut;

    // ---- trigger / striker ----
    triggerG.rotation.z = -0.18 * (win(c, 0.018, 0.026) - win(c, 0.1, 0.16));
    const cocked = 1 - win(c, 0.026, 0.029) + win(c, 0.36, 0.42);
    // ---- bolt ----
    const liftA = win(c, 0.36, 0.42) - win(c, 0.74, 0.8);
    const travel = BOLT_TRAVEL * (win(c, 0.42, 0.56) - win(c, 0.6, 0.74));
    boltRot.rotation.x = -liftA * (Math.PI / 2);
    boltG.position.x = -travel;
    cockingPiece.position.x = -0.795 - 0.02 * cocked;
    pinTip.position.x = -0.006 + 0.008 * (1 - cocked);

    // ---- rounds ----
    // caseA: in the chamber, dragged out with the bolt, flicked clear at 0.52
    const EJECT = 0.52;
    if (c < 0.42) {
      caseA.visible = true;
      caseA.position.set(0, 0, 0);
      caseA.rotation.set(0, 0, 0);
    } else if (c < EJECT) {
      caseA.visible = true;
      caseA.position.set(-travel, 0, 0);
      caseA.rotation.set(0, 0, 0);
    } else if (c < 0.6) {
      const k = (c - EJECT) / 0.08;
      const x0 = -BOLT_TRAVEL * win(EJECT, 0.42, 0.56);
      caseA.visible = true;
      caseA.position.set(x0 - 0.2 * k, 0.05 + 0.9 * k - 0.6 * k * k, 0.03 + 1.8 * k);
      caseA.rotation.set(5 * k, 2 * k, 9 * k);
    } else caseA.visible = false;
    // roundB: top of the magazine, then fed and chambered
    if (c < 0.6) {
      roundB.position.set(MAG_HEAD_X, MAG_TOP_Y, 0);
      roundB.rotation.set(0, 0, 2 * DEG);
    } else {
      const head = Math.max(MAG_HEAD_X, -travel);
      const f = smooth((head - MAG_HEAD_X) / 0.2);
      roundB.position.set(c >= 0.74 ? 0 : head, MAG_TOP_Y * (1 - f), 0);
      roundB.rotation.set(0, 0, 2 * DEG * (1 - f));
    }
    // roundC: rises from inside the magazine once roundB has gone
    const rise = win(c, 0.64, 0.7);
    roundC.position.set(MAG_HEAD_X, MAG_TOP_Y - 0.042 * (1 - rise), 0);
    roundC.rotation.set(0, 0, 2 * DEG);
    roundC.visible = rise > 0;

    // ---- the shot ----
    // bullet: chambered until ignition, accelerates down the bore, leaves
    const IGN = 0.03;
    const T0 = 0.032;
    const T1 = 0.09;
    const T2 = 0.105;
    const fullTravel = MUZZLE_X - BUL_BASE;
    let bx = BUL_BASE;
    let bv = 0;
    if (c < T0) {
      bx = BUL_BASE;
    } else if (c < T1) {
      const t = (c - T0) / (T1 - T0);
      const f = (t + ((1 - t) ** 4 - 1) / 4) / 0.75;
      bx = BUL_BASE + fullTravel * f;
      bv = 790 * (1 - (1 - t) ** 3);
    } else if (c < T2) {
      bx = MUZZLE_X + ((c - T1) / (T2 - T1)) * 1.4;
      bv = 790;
    }
    bullet.visible = c < T2;
    bullet.position.set(bx, 0, 0);
    bullet.rotation.x = ((bx - BUL_BASE) / TWIST) * TAU;
    bulletReadout.setText(c < T0 ? 'Bullet: at rest' : `Bullet: ${Math.round(bv)} m/s`);
    // bore gas behind the bullet
    const gasOn = c >= IGN && c < T1 + 0.004;
    boreGas.visible = gasOn && !!state.bcut;
    if (boreGas.visible) {
      const tail = 0.1;
      const head = Math.min(bx, MUZZLE_X);
      boreGas.scale.y = Math.max(0.001, head - tail);
      boreGas.position.x = (head + tail) / 2;
      boreGas.material.opacity = 0.85 * (1 - 0.6 * clamp01((c - T0) / (T1 - T0)));
    }
    primerFlash.visible = c >= IGN - 0.002 && c < IGN + 0.006 && !!(state.bcut || state.reveal);
    primerFlash.position.set(0.004, 0, 0);
    // muzzle flash + brake gas
    const flash = pulse(c, T1 - 0.002, T1 + 0.02);
    muzzleFlash.visible = flash > 0.01;
    muzzleFlash.position.set(BRAKE_X1 + 0.05, 0, 0);
    muzzleFlash.scale.setScalar(0.4 + flash);
    const gl = (c - T1) / 0.2; // gas lifetime fraction
    if (gl > 0 && gl < 1) {
      gasMesh.visible = true;
      for (let i = 0; i < GAS_N; i++) {
        const p = gasP[i];
        const lt = clamp01((gl - p.d * 0.3) / (1 - p.d * 0.3));
        const dist = p.sp * (1 - (1 - lt) ** 3);
        _v.copy(p.o).addScaledVector(p.dir, dist);
        const s = p.s * (1 + lt * 5) * (lt > 0 ? 1 : 0.0001);
        _m4.compose(_v, _q.identity(), _sc.set(s, s, s));
        gasMesh.setMatrixAt(i, _m4);
        const heat = 1 - lt;
        const fade = (1 - lt) ** 1.6 * 0.42;
        _col.setRGB((0.55 + 0.45 * heat) * fade, (0.5 + 0.2 * heat) * fade, (0.48 - 0.25 * heat) * fade);
        gasMesh.setColorAt(i, _col);
      }
      gasMesh.instanceMatrix.needsUpdate = true;
      gasMesh.instanceColor.needsUpdate = true;
    } else gasMesh.visible = false;
    // recoil: the rifle slides back, bipod and monopod skid, it settles
    const kickX = RECOIL * (win(c, T1, 0.115) - win(c, 0.14, 0.3));
    kick.position.x = -kickX;
    // momentum arrows + eye relief (recoil step only)
    const arrowS = state.recoil ? Math.max(0.0001, win(c, T1, 0.12) - win(c, 0.5, 0.6)) : 0.0001;
    arrowFwd.visible = arrowBack.visible = !!state.recoil;
    arrowFwd.scale.setScalar(arrowS);
    arrowBack.scale.setScalar(arrowS);
    relief.visible = !!state.recoil;

    // ---- scope ----
    const lifted = !!state.lift;
    const scopeParent = lifted ? liftG : scopeMount;
    if (scope.parent !== scopeParent) {
      scopeParent.add(scope);
      // lifted, the enlarged scope floats a metre over a bare floor: its
      // shadow there reads as a smear, not as grounding
      scope.traverse((o) => {
        if (!o.isMesh) return;
        if (o.userData.castsShadow === undefined) o.userData.castsShadow = o.castShadow;
        o.castShadow = lifted ? false : o.userData.castsShadow;
      });
    }
    kick.visible = !lifted;
    plinth.visible = !lifted;
    lugMat.emissiveIntensity = labelMode === 'internal' ? 0.55 : 0;
    const cut = !!state.scut;
    for (const p of cutParts) {
      p.full.visible = !cut;
      if (p.half) p.half.visible = cut;
    }
    sideFocus.visible = !cut;
    objFront.material = cut ? glassMat : coatedGlass;
    eye2.material = cut ? glassMat : coatedGlass;
    const internals = cut;
    erector.visible = internals;
    plunger.visible = springMesh.visible = internals;
    // zoom: ring + cam sleeve turn; the lens cells slide in their slots
    const zoomP = pOf(state.zoom);
    zoomRing.rotation.x = zoomP * ZOOM_TURN;
    camSleeve.rotation.x = zoomP * ZOOM_TURN;
    const showRays = !!state.rays && internals;
    const za = showRays ? RAY_ZA : camZA(zoomP);
    const zb = showRays ? RAY_ZB : camZB(zoomP);
    erA.position.x = E(S_FFP - za);
    erB.position.x = E(S_FFP - zb);
    // turret: 100 clicks per turn, the erector tube tilts up about its pivot
    elev.rotation.y = (state.clicks / 100) * TAU;
    const tilt = (state.clicks / 125) * 0.045;
    erector.rotation.z = tilt;
    const erTop = ER_R + Math.sin(tilt) * (TURRET_X - ER_PIVOT);
    const pTop = 0.085;
    plunger.scale.y = pTop - erTop;
    plunger.position.y = (pTop + erTop) / 2;
    const inner = 0.051;
    const sBot = -inner;
    const sTop = -ER_R + Math.sin(tilt) * (TURRET_X - ER_PIVOT);
    springMesh.scale.set(1, sTop - sBot, 1);
    springMesh.position.y = (sTop + sBot) / 2;
    // rays + beads
    raysG.visible = showRays;
    if (showRays) {
      let k = 0;
      for (let r = 0; r < 3; r++) {
        for (let b = 0; b < BEADS; b++) {
          const f = (state.beads + b / BEADS) % 1;
          pointOnRay(r, f, _v);
          _m4.compose(_v, _q.identity(), _sc.setScalar(0.0065 * Math.sin(Math.PI * f) + 0.0005));
          beadMesh.setMatrixAt(k++, _m4);
        }
      }
      beadMesh.instanceMatrix.needsUpdate = true;
    }
    // exit pupil: objective diameter / magnification, at the eye-relief plane
    const magX = showRays ? RAY_M : state.zoom;
    const epMM = 56 / magX;
    pupilG.visible = internals && !!state.pupil;
    const epR = epMM / 2 / 300;
    pupil.scale.setScalar(epR);
    pupilRing.scale.setScalar(epR);
    pupilBeam.scale.set(epR, 1, epR);

    // ---- inset (eyepiece view) ----
    insetG.visible = !!state.inset && !inRange;
    if (insetG.visible) {
      drawSight(magX, state.clicks / 10 - state.raise);
      insetReadZoom.setText(`${magX.toFixed(1).replace('.0', '')}x · exit pupil ${epMM.toFixed(1)} mm`);
      insetReadOptics.setText(`Through the eyepiece · ${RAY_M.toFixed(0)}x`);
      const mil = state.clicks / 10;
      insetReadTurret.setText(
        state.raise > 0.05
          ? `Dialled ${mil.toFixed(1)} mil · rifle raised ${state.raise.toFixed(1)} mil`
          : `${Math.round(state.clicks)} clicks · ${mil.toFixed(1)} mil up`,
      );
    }

    // ---- range diorama ----
    if (inRange) applyRange(state.range % 1);
  }

  function applyRange(u) {
    // the mini rifle tips up for shot B (dialled) and back down at the end
    const tiltF = win(u, 0.32, 0.4) - win(u, 0.88, 0.97);
    miniPivot.rotation.z = TILT_B * tiltF;
    miniPivot.updateMatrixWorld(true);
    // the rear bag squeezes as the butt drops
    mini.localToWorld(_v.copy(toeLocal));
    const bagTop = _v.y - root.position.y;
    miniBag.scale.y = Math.max(0.02, bagTop - rearPostTop);
    miniBag.position.set(rearX, (bagTop + rearPostTop) / 2, 0);
    // line of sight: scope -> target centre
    mini.localToWorld(_v.copy(scopeObjLocal)).sub(root.position);
    _v2.set(TGT_X, LOS_Y, 0);
    segMatrix(_v, _v2, 0.006, _m4).decompose(los.position, los.quaternion, los.scale);
    // the two shots, in real time
    const shot = (u0, trail, dialled, trace) => {
      const tt = (u - u0) * RG_LAP_T; // seconds since the shot
      const fade = 1 - win(u, 0.88, 0.96);
      if (tt <= 0 || fade <= 0) {
        trail.mesh.visible = false;
        trace.mesh.visible = false;
        return null;
      }
      const m = metresAt(tt);
      trail.mesh.visible = true;
      trail.mat.opacity = fade;
      const segs = Math.max(1, Math.round((m / 1000) * PATH_N));
      trail.geo.setDrawRange(0, segs * 8 * 6);
      trace.mesh.visible = true;
      trace.mat.opacity = 0.6 * fade;
      trace.geo.setDrawRange(0, segs * 6 * 6);
      return { m, tt, dialled };
    };
    const sa = shot(SHOT_A, trailA, false, traceA);
    const sb = shot(SHOT_B, trailB, true, traceB);
    const live = sb && sb.m < 1000 ? sb : sa && sa.m < 1000 ? sa : null;
    rgBullet.visible = !!live;
    if (live) {
      pathPoint(live.m, live.dialled, rgBullet.position);
      rgReadout.setText(`${Math.round(tbl(TBL_V, live.m))} m/s · ${live.tt.toFixed(2)} s`);
    }
    // impacts
    const dustK = clamp01((u - (SHOT_A + FLIGHT)) / 0.12);
    dust.visible = u > SHOT_A + FLIGHT && u < 0.97;
    driftG.visible = dust.visible;
    dust.scale.setScalar(0.04 + 0.1 * Math.sqrt(dustK));
    dust.material.opacity = 0.65 * (1 - win(u, 0.86, 0.96));
    const hitU = SHOT_B + FLIGHT;
    const hk = (u - hitU) * RG_LAP_T;
    hitFlash.visible = hk > 0 && hk < 0.25;
    hitFlash.scale.setScalar(0.5 + 2 * clamp01(hk / 0.25));
    tgtHinge.rotation.z = hk > 0 ? -0.5 * Math.exp(-hk * 1.6) * Math.sin(hk * 7.5) : 0;
    tgtMat.emissiveIntensity = hk > 0 ? 0.8 * Math.exp(-hk * 4) : 0;
    // wind streaks
    for (let i = 0; i < WIND_N; i++) {
      const p = windP[i];
      const f = (u * 2 + p.ph) % 1;
      const z = 1.15 - f * 2.3;
      const s = Math.sin(Math.PI * f);
      _v.set(p.x, p.y, z);
      _q.setFromAxisAngle(_v2.set(1, 0, 0), Math.PI / 2);
      _m4.compose(_v, _q, _sc.set(0.004 * s + 0.0001, 0.22 * s + 0.0001, 0.004 * s + 0.0001));
      windMesh.setMatrixAt(i, _m4);
    }
    windMesh.instanceMatrix.needsUpdate = true;
  }

  apply();

  return {
    group: root,
    state,
    setLabels,
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    // where the scope sits when lifted (world), so index.js cameras can frame it
    insetAt(x, y, z) {
      insetG.position.set(x, y, z);
    },
    parts: { rifle: kick, bolt: boltG, scope, erector, bullet, mini: miniPivot, plinth },
    dispose() {
      stopTick?.();
    },
  };
}
