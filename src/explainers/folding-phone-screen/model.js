import * as THREE from 'three';
import { materials } from '../../framework/parts.js';
import { gear } from '../../framework/geometry.js';
import { calloutSets } from '../../framework/callouts.js';
import { clamp01, smooth, TAU } from '../../framework/motion.js';

// A book-style folding phone (modelled on Apple's iPhone Duo, Sept 2026),
// presented three ways that share ONE hinge kinematic:
//   phone  — the whole titanium phone lying open on the studio floor; the left half
//            stays put and the right half swings up and over to close.
//   stack  — a magnified slab of the folding screen's ~10 layers, used to show
//            the layers lifting apart and the glued-vs-sliding bend.
//   hinge  — a magnified cross-section slice through the spine: the screen
//            curling into a teardrop, the support plates, the gear train.
//
// MECHANISM (researched — Apple Newsroom + tech specs for iPhone Duo; The Elec
// 2026-09-02 "dual UTG"; The Elec 2026-04 Samsung Display CoE panel; Kuo
// 2025-07 laser-drilled support plate; 3M foldable-OCA whitepaper and USPTO
// 9051493 on decoupling adhesives / multiple neutral planes; Samsung Flex
// Hinge + patent background on waterdrop vs U folds; Gizmodo review "the
// hinge gears can be felt"; HTX Studio crease 48 um new / 167 um after 3,000
// folds):
//  - Bending strain in a layer = its distance from the neutral plane / bend
//    radius. Glass tolerates ~1%. Glued into one slab, the glass would sit far
//    from the slab's neutral plane (≈10% at 1.5 mm radius); with soft slip
//    adhesive each stiff layer bends about its OWN mid-plane (≈1%). The cost:
//    in a bend, the layer ends stagger like the pages of a bent book.
//  - The screen never folds sharp: inside the spine it curls into a teardrop
//    loop (two constant-curvature arcs, the second reversed, so the halves
//    can still close face to face), raising the bend radius.
//  - Gears in the spine keep the halves mirror images; arms from the gears
//    slide in rails so each half can follow the curved path the screen sets.
//
// HONEST EXAGGERATIONS / INFERENCES (said in the copy or hints): the stack
// slab's layer thicknesses and the page stagger are drawn hugely enlarged;
// Apple names the cover, glass above and below, adhesives and titanium plate
// but not the full order or any thickness; the teardrop geometry, gear layout
// and the plate's perforation are the common foldable design, not published
// by Apple.
//
// UNITS. The hinge kinematic is solved in HINGE UNITS (1 = 10 mm). The hinge
// slice renders them 1:1; the phone renders the same solution inside a group
// scaled by PK = 0.2 (so 1 world unit = 50 mm). Phone: 163 x 116 mm open
// (inner screen 158 x 111 mm from 2670 x 1878 px at 430 ppi), half 5.3 mm
// thick, closed 10.7 mm (Apple: 5.2 / 11.3 mm).
//
// STATE — one object, one apply(). pin() resets EVERY scalar to DEFAULTS
// before merging, so no step inherits another's mid-lap pose. The pose
// helpers phoneLoop / stackExplode / stackBend / hingeLoop / plateLoop are
// pure functions of the lap fraction u, identical at u = 0 and u = 1.

// --- hinge kinematics (hinge units) -----------------------------------------
const TB = 0.06; // display stack thickness (~0.6 mm)
const BODY = 0.47; // half body under the screen
const BACK = -TB / 2 - BODY; // half's back face, local y
const GAP = 0.035; // closed: screen centreline's distance from the mid-plane
const R1 = 0.28; // teardrop bulb radius (2.8 mm)
const BETA = 1.0; // how far the bulb wraps past vertical before the neck
const R2 = (R1 * Math.cos(BETA) - GAP) / (1 - Math.cos(BETA)); // neck radius
const L1 = R1 * (Math.PI / 2 + BETA);
const HF = L1 + R2 * BETA; // half the fold zone's arc length (~9.7 mm)
const RS = 0.42; // spine shell outer radius
const SHELL = 0.04;
const YC0 = -0.04; // spine centre, open (relative to the loop bottom)
const YC1 = 0.12; // spine centre, closed
const NK = 160;
const KA = new Float64Array(NK + 1); // closed-state tangent angle along the fold
for (let i = 0; i <= NK; i++) {
  const s = (i / NK) * HF;
  KA[i] = s <= L1 ? s / R1 : Math.PI / 2 + BETA - (s - L1) / R2;
}

// gear train in the spine: 4 equal gears in a row, mains carry the arms
const G_TEETH = 12;
const G_RAD = 0.05;
const G_PITCH = G_RAD - Math.min(0.18 * G_RAD, ((TAU * G_RAD) / G_TEETH) * 0.45) / 2;
const G_DROP = 0.28; // gear centres below the spine centre
const G_X = [-3 * G_PITCH, -G_PITCH, G_PITCH, 3 * G_PITCH];
const ARM = 0.8;

// support plates under the fold zone (arc-length spans of the screen)
const PLATES = [
  { s0: 0.3 * HF, s1: 0.9 * HF, th: 0.035 },
  { s0: -0.12, s1: 0.12, th: 0.03 },
  { s0: -0.9 * HF, s1: -0.3 * HF, th: 0.035 },
];

function newKin() {
  return {
    x: new Float64Array(NK + 1),
    y: new Float64Array(NK + 1),
    al: new Float64Array(NK + 1),
    ex: HF,
    ey: 0,
    a: 0,
    yc: YC0,
  };
}

// c: 0 = flat open, 1 = closed. Right half of the fold, loop bottom at origin.
function kin(c, K) {
  const ds = HF / NK;
  let x = 0;
  let y = 0;
  K.x[0] = 0;
  K.y[0] = 0;
  K.al[0] = 0;
  for (let i = 0; i < NK; i++) {
    const a = c * 0.5 * (KA[i] + KA[i + 1]);
    x += Math.cos(a) * ds;
    y += Math.sin(a) * ds;
    K.x[i + 1] = x;
    K.y[i + 1] = y;
    K.al[i + 1] = c * KA[i + 1];
  }
  K.ex = x;
  K.ey = y;
  K.a = (c * Math.PI) / 2;
  K.yc = YC0 + smooth(c) * (YC1 - YC0);
}

// screen centreline at signed arc length s (left half mirrored), with the
// unit normal pointing to the screen side
function centreAt(K, s, out) {
  const as = Math.abs(s);
  const sg = s < 0 ? -1 : 1;
  let x;
  let y;
  let al;
  if (as <= HF) {
    const f = (as / HF) * NK;
    const i = Math.min(NK - 1, Math.floor(f));
    const t = f - i;
    x = K.x[i] + (K.x[i + 1] - K.x[i]) * t;
    y = K.y[i] + (K.y[i + 1] - K.y[i]) * t;
    al = K.al[i] + (K.al[i + 1] - K.al[i]) * t;
  } else {
    const d = as - HF;
    x = K.ex + Math.cos(K.a) * d;
    y = K.ey + Math.sin(K.a) * d;
    al = K.a;
  }
  out.x = sg * x;
  out.y = y;
  out.nx = -sg * Math.sin(al);
  out.ny = Math.cos(al);
}

// a rigid support plate riding under an arc-length span of the screen: on
// the chord between the span's ends, pushed out past the arc's bulge
const _pa = { x: 0, y: 0, nx: 0, ny: 0 };
const _pb = { x: 0, y: 0, nx: 0, ny: 0 };
const _pp = { x: 0, y: 0, nx: 0, ny: 0 };
function plateAt(K, spec, out) {
  const { s0, s1, th } = spec;
  centreAt(K, s0, _pa);
  centreAt(K, s1, _pb);
  const ax = _pa.x - (_pa.nx * TB) / 2;
  const ay = _pa.y - (_pa.ny * TB) / 2;
  const bx = _pb.x - (_pb.nx * TB) / 2;
  const by = _pb.y - (_pb.ny * TB) / 2;
  let tx = bx - ax;
  let ty = by - ay;
  const L = Math.hypot(tx, ty) || 1;
  tx /= L;
  ty /= L;
  let ox = -(_pa.nx + _pb.nx);
  let oy = -(_pa.ny + _pb.ny);
  const d = ox * tx + oy * ty;
  ox -= d * tx;
  oy -= d * ty;
  const ol = Math.hypot(ox, oy) || 1;
  ox /= ol;
  oy /= ol;
  let sag = 0;
  for (let k = 1; k < 10; k++) {
    centreAt(K, s0 + ((s1 - s0) * k) / 10, _pp);
    const px = _pp.x - (_pp.nx * TB) / 2;
    const py = _pp.y - (_pp.ny * TB) / 2;
    sag = Math.max(sag, (px - ax) * ox + (py - ay) * oy);
  }
  const off = sag + th / 2 + 0.004;
  out.cx = (ax + bx) / 2 + ox * off;
  out.cy = (ay + by) / 2 + oy * off;
  out.ang = Math.atan2(ty, tx);
  out.len = Math.abs(s1 - s0);
  out.th = th;
  return out;
}

// arm tip in RIGHT-HALF-LOCAL coordinates: the arm turns with its gear, which
// turns with the half, so arm and half stay parallel and the tip only slides
function armTipLocal(K, out) {
  const px = G_X[3] - K.ex;
  const py = K.yc - G_DROP - K.ey;
  const ca = Math.cos(K.a);
  const sa = Math.sin(K.a);
  out.x = ca * px + sa * py + ARM;
  out.y = -sa * px + ca * py;
  return out;
}

// The half bodies' carved top contour (right-half-local): sweep everything
// that ever enters a half — the screen's fold zone, the support plates and the
// spine shell — through the whole fold, and cut the body below the lowest
// point each column ever sees. Never interpenetrates, at any pose.
function carveContour() {
  const X0 = -HF - 0.03;
  const X1 = 0.1;
  const NC = 220;
  const top = new Float64Array(NC + 1).fill(-TB / 2);
  const K = newKin();
  const P = { x: 0, y: 0, nx: 0, ny: 0 };
  const pl = {};
  let ca = 1;
  let sa = 0;
  const mark = (px, py) => {
    const dx = px - K.ex;
    const dy = py - K.ey;
    const lx = ca * dx + sa * dy;
    const ly = -sa * dx + ca * dy;
    const b = Math.round(((lx - X0) / (X1 - X0)) * NC);
    if (b < 0 || b > NC) return;
    if (ly < top[b]) top[b] = ly;
  };
  for (let k = 0; k <= 60; k++) {
    kin(k / 60, K);
    ca = Math.cos(K.a);
    sa = Math.sin(K.a);
    for (let j = 0; j <= 400; j++) {
      centreAt(K, (j / 400) * HF, P);
      const n = -TB / 2 - 0.012;
      mark(P.x + n * P.nx, P.y + n * P.ny);
    }
    for (const spec of PLATES.slice(0, 2)) {
      plateAt(K, spec, pl);
      const c2 = Math.cos(pl.ang);
      const s2 = Math.sin(pl.ang);
      const hl = pl.len / 2 + 0.012;
      const ht = pl.th / 2 + 0.012;
      for (let u = -hl; u <= hl; u += 0.004)
        for (let v = -ht; v <= ht; v += 0.004) mark(pl.cx + c2 * u - s2 * v, pl.cy + s2 * u + c2 * v);
    }
    for (let r = 0; r <= RS + 0.012; r += 0.008)
      for (let t = 0; t <= 300; t++) {
        const th = Math.PI + (t / 300) * Math.PI;
        mark(r * Math.cos(th), K.yc + r * Math.sin(th));
      }
  }
  const out = [];
  for (let i = 0; i <= NC; i++) {
    let v = top[i];
    if (i > 0) v = Math.min(v, top[i - 1]);
    if (i < NC) v = Math.min(v, top[i + 1]);
    out.push([X0 + (i / NC) * (X1 - X0), Math.max(v, BACK + 0.03)]);
  }
  return out;
}

function profileShape(contour, x0, x1) {
  const sh = new THREE.Shape();
  const topAt = (x) => {
    if (x >= contour[contour.length - 1][0]) return -TB / 2;
    for (let i = 1; i < contour.length; i++) {
      if (contour[i][0] >= x) {
        const [xa, ya] = contour[i - 1];
        const [xb, yb] = contour[i];
        return ya + ((yb - ya) * (x - xa)) / (xb - xa);
      }
    }
    return contour[0][1];
  };
  sh.moveTo(x0, BACK);
  sh.lineTo(x1, BACK);
  sh.lineTo(x1, topAt(x1));
  for (let i = contour.length - 1; i >= 0; i--) {
    const [x, y] = contour[i];
    if (x < x1 && x > x0) sh.lineTo(x, y);
  }
  sh.lineTo(x0, topAt(x0));
  sh.closePath();
  return sh;
}

function extrudeZ(shape, depth, curveSegments = 24) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

function spineShape() {
  const sh = new THREE.Shape();
  sh.moveTo(-RS, 0);
  sh.absarc(0, 0, RS, Math.PI, TAU, false);
  sh.lineTo(RS - SHELL, 0);
  sh.absarc(0, 0, RS - SHELL, TAU, Math.PI, true);
  sh.closePath();
  return sh;
}

// A unit box (segmented along x) whose vertices are re-placed every pose by a
// mapping (x0, y0, z0 in -0.5..0.5) -> world. One geometry per layer/ribbon.
function deformBox(segs, mat) {
  const geo = new THREE.BoxGeometry(1, 1, 1, segs, 1, 1);
  geo.userData.o = Float32Array.from(geo.attributes.position.array);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

function deformRibbon(mesh, K, s0, s1, n0, n1, depth, P) {
  const geo = mesh.geometry;
  const o = geo.userData.o;
  const pos = geo.attributes.position.array;
  for (let i = 0; i < o.length; i += 3) {
    const s = s0 + (o[i] + 0.5) * (s1 - s0);
    const n = n0 + (o[i + 1] + 0.5) * (n1 - n0);
    centreAt(K, s, P);
    pos[i] = P.x + n * P.nx;
    pos[i + 1] = P.y + n * P.ny;
    pos[i + 2] = o[i + 2] * depth;
  }
  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();
}

// --- canvas art ---------------------------------------------------------------
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function homeScreenTexture(W, H) {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#050506';
  ctx.fillRect(0, 0, W, H);
  const b = Math.round(H * 0.018);
  ctx.save();
  roundRect(ctx, b, b, W - 2 * b, H - 2 * b, H * 0.04);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#1a1f4a');
  g.addColorStop(0.45, '#3a2a78');
  g.addColorStop(1, '#0f1430');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const blob = (x, y, r, c) => {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, c);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  };
  blob(W * 0.28, H * 0.72, H * 0.7, 'rgba(214,92,160,0.55)');
  blob(W * 0.78, H * 0.3, H * 0.65, 'rgba(242,160,90,0.42)');
  blob(W * 0.55, H * 0.95, H * 0.5, 'rgba(90,140,255,0.45)');
  // status bar
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `600 ${Math.round(H * 0.032)}px Helvetica, Arial, sans-serif`;
  ctx.fillText('9:41', b + H * 0.05, b + H * 0.055);
  roundRect(ctx, W - b - H * 0.11, b + H * 0.03, H * 0.06, H * 0.028, H * 0.008);
  ctx.fill();
  // two panes of app icons, the way a foldable lays out its home screen
  const icon = H * 0.105;
  const gapX = H * 0.06;
  const cols = ['#ff6b6b', '#ffd166', '#06d6a0', '#4cc9f0', '#f72585', '#7209b7', '#b8f2e6', '#fb8500'];
  let k = 0;
  for (const pane of [0, 1]) {
    const x0 = pane === 0 ? W * 0.07 : W * 0.56;
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 4; c++) {
        const x = x0 + c * (icon + gapX);
        const y = H * 0.13 + r * (icon + H * 0.075);
        const col = cols[(k++ * 5) % cols.length];
        const ig = ctx.createLinearGradient(x, y, x, y + icon);
        ig.addColorStop(0, col);
        ig.addColorStop(1, 'rgba(20,20,40,0.85)');
        ctx.fillStyle = ig;
        roundRect(ctx, x, y, icon, icon, icon * 0.24);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        if ((k + r) % 3 === 0) ctx.arc(x + icon / 2, y + icon / 2, icon * 0.22, 0, TAU);
        else if ((k + r) % 3 === 1) roundRect(ctx, x + icon * 0.25, y + icon * 0.42, icon * 0.5, icon * 0.16, icon * 0.06);
        else roundRect(ctx, x + icon * 0.3, y + icon * 0.28, icon * 0.4, icon * 0.44, icon * 0.08);
        ctx.fill();
      }
  }
  // dock
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, W * 0.24, H * 0.82, W * 0.52, H * 0.13, H * 0.045);
  ctx.fill();
  for (let i = 0; i < 6; i++) {
    const x = W * 0.27 + i * W * 0.078;
    const ig = ctx.createLinearGradient(x, 0, x + icon, 0);
    ig.addColorStop(0, cols[(i * 3 + 1) % cols.length]);
    ig.addColorStop(1, cols[(i * 3 + 4) % cols.length]);
    ctx.fillStyle = ig;
    roundRect(ctx, x, H * 0.835, icon * 0.95, icon * 0.95, icon * 0.24);
    ctx.fill();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function lockScreenTexture(W, H) {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  roundRect(ctx, 0, 0, W, H, W * 0.12);
  ctx.fillStyle = '#050506';
  ctx.fill();
  const b = W * 0.035;
  ctx.save();
  roundRect(ctx, b, b, W - 2 * b, H - 2 * b, W * 0.1);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0e1638');
  g.addColorStop(0.6, '#3b2a6e');
  g.addColorStop(1, '#a04f7a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.textAlign = 'center';
  ctx.font = `200 ${Math.round(W * 0.3)}px Helvetica, Arial, sans-serif`;
  ctx.fillText('9:41', W / 2, H * 0.3);
  ctx.font = `500 ${Math.round(W * 0.055)}px Helvetica, Arial, sans-serif`;
  ctx.fillText('Friday, 23 October', W / 2, H * 0.135);
  ctx.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function stripeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 96;
  cv.height = 8;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#05060a';
  ctx.fillRect(0, 0, 96, 8);
  const cs = ['#ff3b30', '#34c759', '#2f6bff'];
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = cs[i % 3];
    ctx.fillRect(i * 8 + 1, 1, 5, 6);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(26, 10);
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

// alpha map: holes only across the fold zone (the middle LB/LS of the plate)
function perforationTexture(foldFrac) {
  const W = 1024;
  const H = 384;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  const xa = W * (0.5 - foldFrac / 2);
  const xb = W * (0.5 + foldFrac / 2);
  const p = 30;
  let row = 0;
  for (let y = 22; y < H - 16; y += p * 0.87, row++) {
    for (let x = xa + (row % 2 ? p / 2 : 0) + 12; x < xb - 12; x += p) {
      ctx.beginPath();
      ctx.arc(x, y, 9.5, 0, TAU);
      ctx.fill();
    }
  }
  return new THREE.CanvasTexture(cv);
}

// --- stack slab (stack units: drawn, not to scale) ---------------------------
const LS = 3.0; // slab length
const DS = 1.3; // slab depth
const LB = 1.0; // bend zone (= the plate's drilled zone)
const GAPE = 0.13; // exploded spacing between layers
// bottom -> top. 'adh' layers shear between their neighbours; the coat and
// the panel's sublayers ride their parent's mid-plane.
const SL = [
  { key: 'plate', t: 0.05 },
  { key: 'adh1', t: 0.018, adh: true },
  { key: 'glassLo', t: 0.046, glass: true },
  { key: 'adh3', t: 0.018, adh: true },
  { key: 'panel', t: 0.09 },
  { key: 'adh5', t: 0.018, adh: true },
  { key: 'glassHi', t: 0.046, glass: true },
  { key: 'adh7', t: 0.018, adh: true },
  { key: 'cover', t: 0.05 },
];
{
  let y = -0.175;
  for (const L of SL) {
    L.m0 = y + L.t / 2;
    y += L.t;
  }
}
const SUB = [
  { key: 'pi', t: 0.02 },
  { key: 'tft', t: 0.02 },
  { key: 'oled', t: 0.016 },
  { key: 'tfe', t: 0.02 },
  { key: 'cf', t: 0.014 },
];
{
  let y = -0.045;
  for (const L of SUB) {
    L.o = y + L.t / 2;
    y += L.t;
  }
}
const COAT_T = 0.008;
const CREASE_D = 0.03; // drawn crease depth (hugely exaggerated)
const CREASE_W = 0.14;
const PLATE_THETA = 0.45 * Math.PI;

// no plinth: every view stands straight on the stage's shadow floor (y = 0)
const FLOOR = 0;
const PK = 0.2; // phone group scale: hinge units -> world (50 mm per unit)
const P_HALF = 1.63 / PK; // 8.15: neck-to-edge + fold half = half the open width
const P_XFAR = P_HALF - HF;
const P_DEPTH = 2.32 / PK;
const P_SPLIT = -0.4;
const RIM = 0.06;
const H_XFAR = 0.9; // hinge slice: how much of each half is shown
const H_DEPTH = 1.6;
const Y_H = FLOOR + 0.5; // hinge slice: spine centre height (fixed)
const Y_S = FLOOR + 0.2; // stack slab: reference plane height
const ACCENT = 0xc7b8ff;

const DEFAULTS = {
  view: 'phone',
  fold: 1, // phone: 0 flat open, 1 closed
  hc: 0, // hinge slice: 0 open, 1 closed
  gears: 0, // hinge slice: show the gear train
  bend: 0, // stack: bend angle (radians)
  slide: 0, // stack: 0 glued solid, 1 layers free to slide
  explode: 0,
  lift: 0, // stack: plate peeled off (plate step)
  crease: 0,
};

export function buildFoldingPhone({ scene }) {
  const group = new THREE.Group();
  scene.add(group);

  const st = { ...DEFAULTS };

  // ---- materials ------------------------------------------------------------
  const ti = new THREE.MeshPhysicalMaterial({ color: 0xc2bcb2, metalness: 1, roughness: 0.55 });
  const tiCut = new THREE.MeshPhysicalMaterial({ color: 0x9c968d, metalness: 0.8, roughness: 0.6 });
  const tiDark = new THREE.MeshPhysicalMaterial({ color: 0x8f8a83, metalness: 1, roughness: 0.5 });
  const steel = materials.steel(0xaab2bc);
  const darkSteel = materials.steel(0x5d636c);
  const slotMat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.8 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0f, roughness: 0.5 });

  // ==========================================================================
  //  PHONE
  // ==========================================================================
  const contour = carveContour();
  const phoneRoot = new THREE.Group();
  phoneRoot.position.y = FLOOR - BACK * PK;
  phoneRoot.scale.setScalar(PK);
  group.add(phoneRoot);
  const phoneAsm = new THREE.Group();
  phoneRoot.add(phoneAsm);

  const SB = HF + P_XFAR - RIM; // screen half-length along its arc
  const SD = P_DEPTH - 2 * RIM;
  const homeTex = homeScreenTexture(1600, Math.round((1600 * SD) / (2 * SB)));
  const screenMat = new THREE.MeshStandardMaterial({
    map: homeTex,
    emissive: 0xffffff,
    emissiveMap: homeTex,
    emissiveIntensity: 0.8,
    roughness: 0.62, // nano-texture matte
    metalness: 0,
  });
  const screen = deformBox(240, [edgeMat, edgeMat, screenMat, edgeMat, edgeMat, edgeMat]);
  phoneAsm.add(screen);

  function phoneHalf(right) {
    const half = new THREE.Group();
    // inner end: the carved profile that wraps the spine and the fold pocket
    const inner = new THREE.Mesh(extrudeZ(profileShape(contour, -HF + 0.004, P_SPLIT), P_DEPTH), ti);
    inner.castShadow = true;
    half.add(inner);
    // outer slab: rounded far corners in plan
    const bv = 0.06;
    const cr = 1.0 - bv;
    const x0 = P_SPLIT;
    const x1 = P_XFAR - bv;
    const z1 = P_DEPTH / 2 - bv;
    const plan = new THREE.Shape();
    plan.moveTo(x0, -z1);
    plan.lineTo(x1 - cr, -z1);
    plan.quadraticCurveTo(x1, -z1, x1, -z1 + cr);
    plan.lineTo(x1, z1 - cr);
    plan.quadraticCurveTo(x1, z1, x1 - cr, z1);
    plan.lineTo(x0, z1);
    plan.closePath();
    const og = new THREE.ExtrudeGeometry(plan, {
      depth: BODY - 2 * bv,
      bevelEnabled: true,
      bevelThickness: bv,
      bevelSize: bv,
      bevelSegments: 3,
      curveSegments: 16,
    });
    og.rotateX(-Math.PI / 2);
    og.translate(0, BACK + bv, 0);
    const outer = new THREE.Mesh(og, ti);
    outer.castShadow = true;
    outer.receiveShadow = true;
    half.add(outer);
    if (right) {
      const lockTex = lockScreenTexture(512, 744);
      const cover = new THREE.Mesh(
        new THREE.PlaneGeometry(7.4, 10.8),
        new THREE.MeshStandardMaterial({
          map: lockTex,
          emissive: 0xffffff,
          emissiveMap: lockTex,
          emissiveIntensity: 0.75,
          roughness: 0.22,
          alphaTest: 0.5,
        }),
      );
      // portrait: the long side runs along the hinge (local z). Rx faces it
      // out of the back; the half-turn about its normal keeps the clock
      // upright once the half has flipped over onto its twin.
      cover.rotation.x = Math.PI / 2;
      cover.rotation.z = Math.PI;
      cover.position.set((P_XFAR - HF) / 2 + 0.1, BACK - 0.004, 0);
      half.add(cover);
      const button = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 1.7), tiDark);
      button.position.set(P_XFAR + 0.005, BACK + BODY * 0.5, -2.2);
      half.add(button);
    }
    return half;
  }
  const pR = phoneHalf(true);
  const pL = phoneHalf(false);
  pL.scale.x = -1;
  phoneAsm.add(pR, pL);
  const pSpine = new THREE.Mesh(extrudeZ(spineShape(), P_DEPTH - 0.3, 48), ti);
  phoneAsm.add(pSpine);

  // label anchors
  const aScreen = new THREE.Object3D();
  aScreen.position.set(1.6, TB / 2, -1.8);
  pL.add(aScreen);
  const aFrame = new THREE.Object3D();
  aFrame.position.set(1.2, BACK + 0.15, P_DEPTH / 2);
  pL.add(aFrame);
  const aHinge = new THREE.Object3D();
  phoneAsm.add(aHinge);

  const KP = newKin();
  const _c = { x: 0, y: 0, nx: 0, ny: 0 };
  function applyPhone() {
    kin(st.fold, KP);
    deformRibbon(screen, KP, -SB, SB, -TB / 2, TB / 2, SD, _c);
    pR.position.set(KP.ex, KP.ey, 0);
    pR.rotation.z = KP.a;
    pL.position.set(-KP.ex, KP.ey, 0);
    pL.rotation.z = -KP.a;
    pSpine.position.set(0, KP.yc, 0);
    // keep the LEFT half where it lies: undo its motion on the whole assembly
    const ca = Math.cos(KP.a);
    const sa = Math.sin(KP.a);
    const lx = -KP.ex;
    const ly = KP.ey;
    phoneAsm.position.set(-HF - (ca * lx - sa * ly), -(sa * lx + ca * ly), 0);
    phoneAsm.rotation.z = KP.a;
    centreAt(KP, 0, _c);
    aHinge.position.set(_c.x - _c.nx * 0.25, _c.y - _c.ny * 0.25, P_DEPTH / 2 + 0.02);
  }

  // ==========================================================================
  //  HINGE SLICE
  // ==========================================================================
  const hingeRoot = new THREE.Group();
  hingeRoot.position.y = Y_H;
  group.add(hingeRoot);
  const hingeAsm = new THREE.Group();
  hingeRoot.add(hingeAsm);

  const SH = HF + H_XFAR - 0.01;
  const coverHMat = new THREE.MeshPhysicalMaterial({ color: 0x23262e, roughness: 0.35, clearcoat: 0.4 });
  const panelHMat = new THREE.MeshStandardMaterial({
    color: 0x1b1d26,
    emissive: 0x5a4bd6,
    emissiveIntensity: 0.35,
    roughness: 0.4,
  });
  const ribbons = [
    { mesh: deformBox(200, coverHMat), n0: 0.008, n1: TB / 2 },
    { mesh: deformBox(200, panelHMat), n0: -0.012, n1: 0.008 },
    { mesh: deformBox(200, tiCut), n0: -TB / 2, n1: -0.012 },
  ];
  for (const r of ribbons) hingeAsm.add(r.mesh);

  const railPts = [];
  {
    const K = newKin();
    const t = { x: 0, y: 0 };
    for (let k = 0; k <= 24; k++) {
      kin(k / 24, K);
      armTipLocal(K, t);
      railPts.push(new THREE.Vector3(t.x, t.y, H_DEPTH / 2 + 0.004));
    }
  }
  const railCurve = new THREE.CatmullRomCurve3(railPts, false, 'centripetal');
  function hingeHalf() {
    const half = new THREE.Group();
    const body = new THREE.Mesh(extrudeZ(profileShape(contour, -HF + 0.004, H_XFAR), H_DEPTH), [tiCut, ti]);
    body.castShadow = true;
    half.add(body);
    const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 48, 0.016, 10, false), slotMat);
    half.add(rail);
    half.userData.rail = rail;
    return half;
  }
  const hR = hingeHalf();
  const hL = hingeHalf();
  hL.scale.x = -1;
  hingeAsm.add(hR, hL);
  const hSpine = new THREE.Mesh(extrudeZ(spineShape(), H_DEPTH, 64), [tiCut, ti]);
  hSpine.castShadow = true;
  hingeAsm.add(hSpine);

  const plateMeshes = PLATES.map((p) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, p.th, H_DEPTH * 0.96), darkSteel);
    m.castShadow = true;
    hingeAsm.add(m);
    return m;
  });

  // gear train on the face of the slice
  const gearGroup = new THREE.Group();
  hingeAsm.add(gearGroup);
  const gearPivots = G_X.map((x, i) => {
    const pv = new THREE.Group();
    pv.position.set(x, 0, H_DEPTH / 2 + 0.035);
    const gm = gear({ teeth: G_TEETH, radius: G_RAD, thickness: 0.03, holeR: 0.012 }, steel);
    gm.rotation.z = i % 2 ? Math.PI / G_TEETH : 0;
    pv.add(gm);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 12), darkSteel);
    pin.rotation.x = Math.PI / 2;
    pin.position.z = -0.05;
    pv.add(pin);
    if (i === 0 || i === 3) {
      const dir = i === 3 ? 1 : -1;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(ARM, 0.022, 0.016), steel);
      arm.position.set((dir * ARM) / 2, 0, 0.028);
      arm.castShadow = true;
      pv.add(arm);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 16), darkSteel);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(dir * ARM, 0, 0.0);
      pv.add(tip);
      pv.userData.tip = tip;
    }
    gearGroup.add(pv);
    return pv;
  });

  const aLoop = new THREE.Object3D();
  const aPlate = new THREE.Object3D();
  const aClose = new THREE.Object3D();
  hingeAsm.add(aLoop, aPlate, aClose);
  const aSpine = new THREE.Object3D();
  aSpine.position.set(0.28, -0.32, H_DEPTH / 2);
  hSpine.add(aSpine);

  const KH = newKin();
  const _pl = {};
  function applyHinge() {
    kin(st.hc, KH);
    for (const r of ribbons) deformRibbon(r.mesh, KH, -SH, SH, r.n0, r.n1, H_DEPTH, _c);
    hR.position.set(KH.ex, KH.ey, 0);
    hR.rotation.z = KH.a;
    hL.position.set(-KH.ex, KH.ey, 0);
    hL.rotation.z = -KH.a;
    hSpine.position.set(0, KH.yc, 0);
    hingeAsm.position.y = -KH.yc; // the spine is the fixed reference
    PLATES.forEach((p, i) => {
      plateAt(KH, p, _pl);
      const m = plateMeshes[i];
      m.position.set(_pl.cx, _pl.cy, 0);
      m.rotation.z = _pl.ang;
      m.scale.x = _pl.len;
    });
    gearGroup.visible = st.gears > 0.5;
    hR.userData.rail.visible = hL.userData.rail.visible = gearGroup.visible;
    const sgn = [-1, 1, -1, 1];
    gearPivots.forEach((pv, i) => {
      pv.position.y = KH.yc - G_DROP;
      pv.rotation.z = sgn[i] * KH.a;
    });
    centreAt(KH, 0, _c);
    aLoop.position.set(0, -TB / 2 - 0.01, H_DEPTH / 2 + 0.01);
    plateAt(KH, PLATES[0], _pl);
    aPlate.position.set(_pl.cx, _pl.cy, H_DEPTH / 2 + 0.01);
    centreAt(KH, HF + 0.55, _c);
    aClose.position.set(_c.x + (_c.nx * TB) / 2, _c.y + (_c.ny * TB) / 2, H_DEPTH / 2 + 0.01);
  }

  // ==========================================================================
  //  STACK SLAB
  // ==========================================================================
  const stackRoot = new THREE.Group();
  stackRoot.position.y = Y_S;
  group.add(stackRoot);

  const perfTex = perforationTexture(LB / LS);
  const plateTopMat = new THREE.MeshPhysicalMaterial({
    color: 0xc2bcb2,
    metalness: 1,
    roughness: 0.45,
    alphaMap: perfTex,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
  const adhMat = new THREE.MeshPhysicalMaterial({
    color: 0xcfe8ff,
    roughness: 0.15,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x6f8aa6,
    roughness: 0.08,
    metalness: 0,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });
  const heatMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const coverMat = new THREE.MeshPhysicalMaterial({ color: 0xdcdfe6, roughness: 0.82, clearcoat: 0 });
  const coatMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.1,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const subMats = {
    pi: materials.polymer(0xb7792a),
    tft: new THREE.MeshStandardMaterial({ color: 0x3a3f4a, metalness: 0.5, roughness: 0.45 }),
    oled: new THREE.MeshStandardMaterial({
      color: 0x111111,
      emissive: 0xffffff,
      emissiveMap: stripeTexture(),
      emissiveIntensity: 1.1,
      roughness: 0.5,
    }),
    tfe: new THREE.MeshPhysicalMaterial({
      color: 0x9fb3c8,
      roughness: 0.2,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
    cf: new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.4 }),
  };

  const SEG = 150;
  const layerMeshes = SL.map((L) => {
    let m;
    if (L.key === 'plate') m = deformBox(SEG, [ti, ti, plateTopMat, plateTopMat, ti, ti]);
    else if (L.adh) m = deformBox(SEG, adhMat);
    else if (L.glass) m = deformBox(SEG, glassMat);
    else if (L.key === 'cover') m = deformBox(SEG, coverMat);
    else {
      m = new THREE.Group(); // the panel: its sublayers carry the meshes
      m.userData.subs = SUB.map((S) => {
        const sm = deformBox(SEG, subMats[S.key]);
        m.add(sm);
        return sm;
      });
    }
    stackRoot.add(m);
    if (L.glass) {
      const g = m.geometry;
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
      const heat = new THREE.Mesh(g, heatMat);
      heat.frustumCulled = false;
      m.add(heat);
    }
    return m;
  });
  const coat = deformBox(SEG, coatMat);
  stackRoot.add(coat);

  const slotAnchors = SL.map(() => {
    const a = new THREE.Object3D();
    stackRoot.add(a);
    return a;
  });
  const aApex = new THREE.Object3D();
  const aEnds = new THREE.Object3D();
  const aDrill = new THREE.Object3D();
  const aSolid = new THREE.Object3D();
  const aCrease = new THREE.Object3D();
  stackRoot.add(aApex, aEnds, aDrill, aSolid, aCrease);

  let bendR = Infinity;
  const mids = new Float64Array(SL.length);
  // material position x0 along a layer whose mid-plane is at m -> reference
  // arc length. Glued: every layer shares the reference (outer ones stretch).
  // Sliding: each layer keeps its own length, so inner layers reach further.
  function sMap(x0, m) {
    if (st.slide <= 0 || bendR === Infinity) return x0;
    const f = 1 - m / bendR;
    const h = (LB / 2) * f;
    const ax = Math.abs(x0);
    const s = ax <= h ? ax / f : ax - h + LB / 2;
    return x0 + (Math.sign(x0) * s - x0) * st.slide;
  }
  const _r = { x: 0, y: 0 };
  function refPoint(s, n, out) {
    const th = st.bend;
    if (th < 1e-4) {
      out.x = s;
      out.y = n;
      return out;
    }
    const as = Math.abs(s);
    const sg = s < 0 ? -1 : 1;
    if (as <= LB / 2) {
      const p = as / bendR;
      out.x = sg * (bendR - n) * Math.sin(p);
      out.y = bendR * (1 - Math.cos(p)) + n * Math.cos(p);
    } else {
      const p = th / 2;
      const d = as - LB / 2;
      out.x = sg * ((bendR - n) * Math.sin(p) + d * Math.cos(p));
      out.y = bendR * (1 - Math.cos(p)) + n * Math.cos(p) + d * Math.sin(p);
    }
    return out;
  }
  const creaseAt = (x0) => {
    const fold = st.lift > 0 ? 1 - Math.min(1, st.bend / PLATE_THETA) : 1;
    return st.crease * fold * CREASE_D * Math.exp(-((x0 / CREASE_W) ** 2));
  };

  const cCool = new THREE.Color(0x2f7dff);
  const cHot = new THREE.Color(0xff2200);
  // deform one layer: the bottom face follows mapping mB, the top face mT
  function deformLayer(mesh, n0, n1, mB, mT, dip, glassMid) {
    const geo = mesh.geometry;
    const o = geo.userData.o;
    const pos = geo.attributes.position.array;
    const col = glassMid !== undefined ? geo.attributes.color.array : null;
    const kap = bendR === Infinity ? 0 : 1 / bendR;
    for (let i = 0; i < o.length; i += 3) {
      const x0 = o[i] * LS;
      const yf = o[i + 1] + 0.5;
      const n = n0 + yf * (n1 - n0);
      const s = yf < 0.5 ? sMap(x0, mB) : sMap(x0, mT);
      refPoint(s, n, _r);
      pos[i] = _r.x;
      pos[i + 1] = _r.y - (dip ? creaseAt(x0) : 0);
      pos[i + 2] = o[i + 2] * DS;
      if (col) {
        const k = Math.abs(s) <= LB / 2 ? kap : 0;
        const d = n - glassMid * st.slide;
        const h = clamp01((k * Math.abs(d)) / 0.25);
        const w = 0.22 + h * 1.1;
        col[i] = (cCool.r + (cHot.r - cCool.r) * h) * w;
        col[i + 1] = (cCool.g + (cHot.g - cCool.g) * h) * w;
        col[i + 2] = (cCool.b + (cHot.b - cCool.b) * h) * w;
      }
    }
    geo.attributes.position.needsUpdate = true;
    if (col) geo.attributes.color.needsUpdate = true;
    geo.computeVertexNormals();
  }

  function anchorAt(a, x0, m, n, z) {
    refPoint(sMap(x0, m), n, _r);
    a.position.set(_r.x, _r.y, z);
  }

  function applyStack() {
    bendR = st.bend < 1e-4 ? Infinity : LB / st.bend;
    for (let i = 0; i < SL.length; i++) {
      mids[i] = SL[i].m0 + st.explode * GAPE * i + st.lift * 0.15 + (i > 0 ? st.lift * 0.3 : 0);
    }
    for (let i = 0; i < SL.length; i++) {
      const L = SL[i];
      const m = mids[i];
      const mesh = layerMeshes[i];
      const dip = i > 0;
      if (L.adh) {
        mesh.visible = !(i === 1 && st.lift > 0.01);
        deformLayer(mesh, m - L.t / 2, m + L.t / 2, mids[i - 1], mids[i + 1], dip);
      } else if (L.key === 'panel') {
        SUB.forEach((S, j) => {
          const c = m + S.o + st.explode * 0.045 * (j - 2);
          deformLayer(mesh.userData.subs[j], c - S.t / 2, c + S.t / 2, m, m, dip);
        });
      } else {
        deformLayer(mesh, m - L.t / 2, m + L.t / 2, m, m, dip, L.glass ? m : undefined);
      }
    }
    const mc = mids[8];
    deformLayer(coat, mc + 0.027, mc + 0.027 + COAT_T, mc, mc, true);
    SL.forEach((L, i) => anchorAt(slotAnchors[i], LS / 2 - 0.22, mids[i], mids[i], DS / 2));
    anchorAt(aApex, 0, mids[2], mids[2], DS / 2);
    anchorAt(aEnds, LS / 2, mids[8], mids[8] + 0.025, DS / 2);
    anchorAt(aDrill, 0, mids[0], mids[0], DS / 2);
    anchorAt(aSolid, -1.2, mids[0], mids[0], DS / 2);
    anchorAt(aCrease, 0, mids[8], mids[8] + 0.025, DS / 2);
    aCrease.position.y -= creaseAt(0);
  }

  // ==========================================================================
  //  VIEW + STATE
  // ==========================================================================
  const views = { phone: phoneRoot, hinge: hingeRoot, stack: stackRoot };
  let curView = null;
  function setView(v) {
    if (v === curView) return;
    curView = v;
    for (const [k, g] of Object.entries(views)) {
      const on = k === v;
      g.visible = on;
      g.traverse((o) => {
        if (o.isMesh) o.userData.noOcclude = !on;
      });
    }
  }

  let readout = null;
  let endsLabel = null;
  let solidLabel = null;
  let creaseLabel = null;
  // some labels only belong to one phase of their step's loop: the fanned
  // ends only exist while sliding, the crease and solid wing only while flat.
  // Gated through CSS visibility, NOT .visible: the CSS2D renderer derives
  // display from .visible every frame and the video exporter narrows labels
  // by .visible once per shot, so this can only ever hide, never resurrect.
  const phaseShow = (lbl, on) => {
    lbl.element.style.visibility = on ? '' : 'hidden';
  };
  function gateLabels() {
    if (!endsLabel) return;
    phaseShow(endsLabel, st.slide > 0.5 && st.bend > 0.5);
    const flat = !(st.lift > 0) || st.bend < 0.15;
    phaseShow(solidLabel, flat);
    phaseShow(creaseLabel, flat);
  }
  function setLabels(mode) {
    labels.setLabels(mode);
    gateLabels();
  }
  function apply() {
    setView(st.view);
    if (st.view === 'phone') applyPhone();
    else if (st.view === 'hinge') applyHinge();
    else applyStack();
    if (readout) readout.setText(st.slide < 0.5 ? 'Glued: glass stretches ~10%' : 'Sliding: glass stretches ~1%');
    gateLabels();
  }
  function set(patch) {
    Object.assign(st, patch);
    apply();
  }
  function pin(patch) {
    Object.assign(st, DEFAULTS, patch);
    apply();
  }

  // ---- pose programs (pure in u, identical at u = 0 and 1) ------------------
  // phone: closed -> opens flat -> holds -> closes
  function phoneLoop(u) {
    let c;
    if (u < 0.1) c = 1;
    else if (u < 0.42) c = 1 - smooth((u - 0.1) / 0.32);
    else if (u < 0.75) c = 0;
    else if (u < 0.95) c = smooth((u - 0.75) / 0.2);
    else c = 1;
    set({ view: 'phone', fold: c });
  }
  // hinge slice: open -> closes -> holds closed -> opens
  function hingeLoop(u) {
    let c;
    if (u < 0.1) c = 0;
    else if (u < 0.45) c = smooth((u - 0.1) / 0.35);
    else if (u < 0.75) c = 1;
    else if (u < 0.95) c = 1 - smooth((u - 0.75) / 0.2);
    else c = 0;
    set({ view: 'hinge', hc: c });
  }
  function stackExplode(u) {
    let e;
    if (u < 0.15) e = 0;
    else if (u < 0.35) e = smooth((u - 0.15) / 0.2);
    else if (u < 0.75) e = 1;
    else if (u < 0.95) e = 1 - smooth((u - 0.75) / 0.2);
    else e = 0;
    set({ view: 'stack', explode: e });
  }
  // glued fold (held through u=0.30), then a sliding fold (held through 0.60);
  // the mode only switches while flat, where both look identical
  function stackBend(u) {
    let b = 0;
    let sl = 0;
    if (u < 0.06) b = 0;
    else if (u < 0.22) b = smooth((u - 0.06) / 0.16);
    else if (u < 0.36) b = 1;
    else if (u < 0.46) b = 1 - smooth((u - 0.36) / 0.1);
    else if (u < 0.48) b = 0;
    else if (u < 0.56) b = smooth((u - 0.48) / 0.08);
    else if (u < 0.84) b = 1;
    else if (u < 0.94) b = 1 - smooth((u - 0.84) / 0.1);
    if (u >= 0.46 && u < 0.94) sl = 1;
    else if (u >= 0.94) sl = 1 - smooth((u - 0.94) / 0.06);
    else if (u < 0.46 && u >= 0.44) sl = 0;
    set({ view: 'stack', bend: b * Math.PI, slide: sl });
  }
  // plate peeled off: flat with the crease showing (u=0.30), then a bend
  // that only the drilled zone takes (u=0.60)
  function plateLoop(u) {
    let b;
    if (u < 0.4) b = 0;
    else if (u < 0.52) b = smooth((u - 0.4) / 0.12);
    else if (u < 0.8) b = 1;
    else if (u < 0.95) b = 1 - smooth((u - 0.8) / 0.15);
    else b = 0;
    set({ view: 'stack', lift: 1, slide: 1, crease: 1, bend: b * PLATE_THETA });
  }

  // ==========================================================================
  //  CALLOUTS
  // ==========================================================================
  const labels = calloutSets(['exterior', 'stack', 'pages', 'waterdrop', 'gears', 'plate']);

  labels.add('exterior', aScreen, 'Folding 7.6-inch screen', [0, 0, 0], 35, 55);
  labels.add('exterior', aHinge, 'Hinge: over 100 parts', [0, 0, 0], -35, 70);
  labels.add('exterior', aFrame, 'Titanium frame', [0, 0, 0], -35, 60);

  labels.add('stack', slotAnchors[8], 'Matte polymer cover', [0, 0, 0], 10, 46);
  labels.add('stack', slotAnchors[6], 'Glass above the panel', [0, 0, 0], 5, 46);
  labels.add('stack', slotAnchors[5], 'Slip adhesive', [0, 0, 0], 0, 46);
  labels.add('stack', slotAnchors[4], 'OLED panel', [0, 0, 0], -5, 46);
  labels.add('stack', slotAnchors[2], 'Glass below the panel', [0, 0, 0], -10, 46);
  labels.add('stack', slotAnchors[0], 'Titanium plate', [0, 0, 0], -15, 46);

  readout = labels.add('pages', aApex, 'Glued: glass stretches ~10%', [0, 0, 0], -30, 70);
  endsLabel = labels.add('pages', aEnds, 'Ends fan out like pages', [0, 0, 0], 20, 60);

  labels.add('waterdrop', aLoop, 'Teardrop loop', [0, 0, 0], -40, 80);
  labels.add('waterdrop', aPlate, 'Support plate', [0, 0, 0], -20, 90);
  labels.add('waterdrop', aClose, 'Halves close flat', [0, 0, 0], 20, 70);
  labels.add('waterdrop', aSpine, 'Hinge spine', [0, 0, 0], -30, 60);

  labels.add('gears', gearPivots[2], 'Synchronising gears', [0, -0.03, 0.03], -50, 80);
  labels.add('gears', gearPivots[3].userData.tip, 'Arm slides in a rail', [0, 0, 0.02], 20, 70);
  labels.add('gears', aSpine, 'Hinge spine', [0, 0, 0], -30, 60);

  labels.add('plate', aDrill, 'Laser-drilled fold zone', [0, 0, 0], -30, 80);
  solidLabel = labels.add('plate', aSolid, 'Solid titanium', [0, 0, 0], -90, 50);
  creaseLabel = labels.add('plate', aCrease, 'Crease: 0.05 mm when new', [0, 0, 0], 55, 120);

  pin({});

  return {
    group,
    set,
    pin,
    phoneLoop,
    hingeLoop,
    stackExplode,
    stackBend,
    plateLoop,
    setLabels,
    parts: { phoneRoot, phoneAsm, screen, hingeRoot, hingeAsm, stackRoot, gearGroup },
  };
}
