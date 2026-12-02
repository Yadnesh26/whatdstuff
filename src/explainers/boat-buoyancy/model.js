import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox } from '../../framework/geometry.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A generic ~80 m container coaster floating in a cut slab of sea.
//
// SCALE: 1 unit = 25 m. Every hull constant derives from the reference ship:
//   LOA 80 m → 3.18 u · beam 13.5 m → 0.54 u · depth 7 m → 0.28 u
//   design (summer) draft 5.2 m → 0.208 u · bilge radius 1.5 m → 0.06 u
// Ratios that must hold: L/B ≈ 5.9, B/D ≈ 1.9, T/D ≈ 0.74.
//
// Masses (tonnes): lightship 1,500 (of which hull steel 1,100), deck cargo
// 2,700 (105 TEU at ~25.7 t) → 4,200 t loaded. The draft for any mass is
// SOLVED from this hull's own lofted volume (seawater 1.025 t/m³), so the
// waterline you see is Archimedes, not a hand-tuned number.
//
// Axes (ship-local): +x bow, +y up, +z starboard; origin = keel, amidships.
//
// Loop contract: every step drives setPhase(u), u∈[0,1). Swell advances 2 and
// 3 whole wave periods per lap, the propeller whole turns, the load/ghost
// choreographies start and end empty — so u=0 and u=1 are the same pose.

const S = 25; // metres per unit
const BH = 13.5 / 2 / S; // half beam
const DEPTH = 7 / S;
const R_BILGE = 1.5 / S;
const T_SUMMER = 5.2 / S;
const RHO_SEA = 1.025;
const M_LIGHT = 1500;
const M_CARGO = 2700;
const KG_LIGHT = 5.0 / S; // empty-ship centre of gravity above keel

const X_STERN_KEEL = -1.3; // skeg end (propeller sits aft of it)
const X_TRANSOM = -1.58;
const X_STEM_KEEL = 1.5;
const X_STEM_DECK = 1.6;
const Y_COUNTER = 0.14; // below this the run closes to the skeg

// cargo hold / hatch opening
const HOLD_X0 = -0.97;
const HOLD_X1 = 0.9;
const COAM_H = 0.035;
const COVER_H = 0.012;
const HATCH_HB = 0.245;

// slab of sea + plinth
const PLINTH_H = 0.22;
const SLAB_W = 4.7;
const SLAB_D = 2.1;
const SLAB_H = 0.72;
const SEA_Y = PLINTH_H + SLAB_H; // still-water surface height

// --- hull form -------------------------------------------------------------
const hbMid = (y) => {
  if (y <= 0) return BH - R_BILGE;
  if (y < R_BILGE) return BH - R_BILGE + Math.sqrt(R_BILGE ** 2 - (R_BILGE - y) ** 2);
  return BH;
};
const xMin = (y) =>
  y < Y_COUNTER ? X_STERN_KEEL : X_STERN_KEEL + (X_TRANSOM - X_STERN_KEEL) * smooth((y - Y_COUNTER) / 0.05);
const xMax = (y) => X_STEM_KEEL + (X_STEM_DECK - X_STEM_KEEL) * clamp01(y / DEPTH);

// longitudinal fullness: 1 in the parallel midbody, → 0 at stem / skeg.
function taper(u, y) {
  const yy = clamp01(y / DEPTH);
  let t = 1;
  if (u > 0.66) {
    const p = 1.6 + 1.3 * yy; // fuller toward the deck = bow flare
    t = Math.min(t, 1 - Math.pow((u - 0.66) / 0.34, p));
  }
  if (u < 0.25) {
    const a = (0.25 - u) / 0.25;
    const fine = 1 - Math.pow(a, 1.7);
    const transom = 1 - 0.3 * a * a;
    const b = smooth((y - (Y_COUNTER - 0.01)) / 0.06);
    t = Math.min(t, fine + (transom - fine) * b);
  }
  return Math.max(0, t);
}

export function halfBreadth(x, y) {
  if (y < 0 || y > DEPTH) return 0;
  const a = xMin(y);
  const b = xMax(y);
  if (x < a || x > b) return 0;
  return hbMid(y) * taper((x - a) / (b - a), y);
}

// girth samples of the midship section up to height yTop: [z0, y]
function girth(yTop) {
  const pts = [];
  const flat = BH - R_BILGE;
  for (let i = 0; i <= 3; i++) pts.push([(flat * i) / 3, 0]);
  for (let i = 1; i <= 8; i++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (i / 8);
    const y = R_BILGE + Math.sin(a) * R_BILGE;
    if (y > yTop) break;
    pts.push([flat + Math.cos(a) * R_BILGE, y]);
  }
  const y0 = pts[pts.length - 1][1];
  const n = Math.max(2, Math.ceil(((yTop - y0) / DEPTH) * 14));
  for (let i = 1; i <= n; i++) pts.push([BH, y0 + ((yTop - y0) * i) / n]);
  return pts;
}

const NS = 150;
// one side of the shell, lofted station × girth. side = +1 starboard, -1 port.
function shellGeometry(side, yTop, { shrink = 1, lift = 0 } = {}) {
  const g = girth(yTop);
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= NS; i++) {
    const u = i / NS;
    for (const [z0, y] of g) {
      const yy = Math.min(DEPTH, y + lift);
      const x = xMin(y) + (xMax(y) - xMin(y)) * u;
      const f = hbMid(y) > 0 ? z0 / hbMid(y) : 0;
      pos.push(x, yy, side * shrink * f * halfBreadth(x, y));
      uv.push(u, y / DEPTH);
    }
  }
  const NG = g.length;
  for (let i = 0; i < NS; i++) {
    for (let j = 0; j < NG - 1; j++) {
      const a = i * NG + j;
      const b = (i + 1) * NG + j;
      const c = a + 1;
      const d = b + 1;
      if (side > 0) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// flat cap at height y (deck, or the displaced-water lid)
// over x ∈ [xa, xb], from the shell edge in to |z| = inner (0 = centreline)
function capGeometry(side, y, { xa = xMin(y), xb = xMax(y), inner = 0, n = NS } = {}) {
  const pos = [];
  const idx = [];
  const uv = [];
  const yy = Math.min(y, DEPTH - 1e-5);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = xa + (xb - xa) * u;
    const edge = halfBreadth(x, yy);
    pos.push(x, y, side * edge, x, y, side * Math.min(inner, edge));
    uv.push(u, 1, u, 0);
  }
  for (let i = 0; i < n; i++) {
    const p = i * 2;
    const c = p + 1;
    const p2 = p + 2;
    const c2 = p + 3;
    if (side > 0) idx.push(c, p, c2, p, p2, c2);
    else idx.push(c, c2, p, p, c2, p2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// transom: the aft end of the loft (u = 0) closed to the centreline
function transomGeometry(side, yTop) {
  const g = girth(yTop);
  const pos = [];
  const idx = [];
  for (const [z0, y] of g) {
    const x = xMin(y);
    const f = hbMid(y) > 0 ? z0 / hbMid(y) : 0;
    pos.push(x, y, side * f * halfBreadth(x + 1e-6, y), x, y, 0);
  }
  for (let j = 0; j < g.length - 1; j++) {
    const v = j * 2;
    const k = v + 1;
    const v2 = v + 2;
    const k2 = v + 3;
    if (side > 0) idx.push(k, v, k2, v, v2, k2);
    else idx.push(k, k2, v, v, k2, v2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// --- hydrostatics (computed once from the loft) -----------------------------
const VOL_TABLE = (() => {
  const NY = 220;
  const NX = 320;
  const x0 = X_TRANSOM;
  const x1 = X_STEM_DECK;
  const dx = (x1 - x0) / NX;
  const dy = DEPTH / NY;
  const out = [0];
  let v = 0;
  for (let j = 0; j < NY; j++) {
    const y = (j + 0.5) * dy;
    let area = 0;
    for (let i = 0; i < NX; i++) area += 2 * halfBreadth(x0 + (i + 0.5) * dx, y) * dx;
    v += area * dy;
    out.push(v);
  }
  return { out, dy };
})();
const volumeAt = (t) => {
  const { out, dy } = VOL_TABLE;
  const f = clamp01(t / DEPTH) * (out.length - 1);
  const i = Math.min(out.length - 2, Math.floor(f));
  return out[i] + (out[i + 1] - out[i]) * (f - i);
};
// tonnes → draft (units), by bisection on the lofted volume
export function draftFor(mass) {
  const vol = mass / RHO_SEA / S ** 3;
  let lo = 0;
  let hi = DEPTH;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (volumeAt(mid) < vol) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
const T_LIGHT = draftFor(M_LIGHT);
const T_LOADED = draftFor(M_LIGHT + M_CARGO);

// midship section polygon (ship-local z,y), keel → stbd deck → port → keel
const SECTION = (() => {
  const g = girth(DEPTH);
  const right = g.map(([z, y]) => [z, y]);
  const left = g.slice().reverse().map(([z, y]) => [-z, y]);
  return [...right, ...left.slice(0, -1)];
})();

function clipBelow(poly, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const pin = p[1] <= c;
    const qin = q[1] <= c;
    if (pin) out.push(p);
    if (pin !== qin) {
      const t = (c - p[1]) / (q[1] - p[1]);
      out.push([p[0] + (q[0] - p[0]) * t, c]);
    }
  }
  return out;
}
function areaCentroid(poly) {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    const cr = x0 * y1 - x1 * y0;
    a += cr;
    cx += (x0 + x1) * cr;
    cy += (y0 + y1) * cr;
  }
  a /= 2;
  return { a: Math.abs(a), cz: cx / (6 * a), cy: cy / (6 * a) };
}
// heel φ (rad, + = starboard down): rotate the section, find the waterline
// that keeps the submerged area constant, return it and the centroid (B).
function heeledSection(phi, draft) {
  const area0 = areaCentroid(clipBelow(SECTION, draft)).a;
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  // rotation about +x: (y,z) → (y c − z s, y s + z c)
  const rot = SECTION.map(([z, y]) => [y * s + z * c, y * c - z * s]);
  let lo = -0.5;
  let hi = 0.6;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    const poly = clipBelow(rot, mid);
    if (poly.length < 3 || areaCentroid(poly).a < area0) lo = mid;
    else hi = mid;
  }
  const wl = (lo + hi) / 2;
  const sub = clipBelow(rot, wl);
  const { cz, cy } = areaCentroid(sub);
  return { wl, sub, bz: cz, by: cy, rot };
}

// --- textures ---------------------------------------------------------------
function hullTexture() {
  const W = 2048;
  const H = 512;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  const yWl = H * (1 - T_SUMMER / DEPTH);
  g.fillStyle = '#1b2433'; // navy topsides
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#7d2a22'; // antifouling red up to the summer load line
  g.fillRect(0, yWl, W, H - yWl);
  g.fillStyle = '#d9d6cf'; // sheer stripe
  g.fillRect(0, 6, W, 5);
  // plate seams: faint vertical butts + horizontal strakes
  g.globalAlpha = 0.18;
  g.strokeStyle = '#000';
  g.lineWidth = 2;
  for (let x = 0; x < W; x += 34) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
  }
  for (const y of [0.22, 0.45, 0.62, 0.82]) {
    g.beginPath();
    g.moveTo(0, H * y);
    g.lineTo(W, H * y);
    g.stroke();
  }
  // weathering just above the waterline (scum / scuffs)
  g.globalAlpha = 0.12;
  for (let i = 0; i < 260; i++) {
    g.fillStyle = Math.random() < 0.5 ? '#000' : '#8a6a50';
    const x = Math.random() * W;
    const w = 4 + Math.random() * 30;
    g.fillRect(x, yWl - 30 + Math.random() * 60, w, 2 + Math.random() * 18);
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Load-line (Plimsoll) mark + ladder, drawn in real millimetres.
// Canvas spans x ∈ [-0.8, 0.8] m, y ∈ [-0.5, 2.0] m around the ring centre
// (= summer draft). bowSign flips the ladder so it always points forward.
const PL_W = 1.6;
const PL_Y0 = -0.5;
const PL_H = 2.5;
function plimsollTexture(bowSign) {
  const px = 400; // px per metre
  const cv = document.createElement('canvas');
  cv.width = PL_W * px;
  cv.height = PL_H * px;
  const g = cv.getContext('2d');
  const X = (m) => (m * bowSign + PL_W / 2) * px;
  const Y = (m) => (PL_H + PL_Y0 - m) * px;
  g.fillStyle = '#f2efe6';
  g.strokeStyle = '#f2efe6';
  const lw = 0.025;
  // deck line: 300 mm × 25 mm at freeboard above the ring centre
  const fb = DEPTH * S - T_SUMMER * S;
  g.fillRect(Math.min(X(-0.15), X(0.15)), Y(fb), 0.3 * px, lw * px);
  // ring (300 mm outer) + bar (450 mm), bar top edge through the centre
  g.lineWidth = lw * px;
  g.beginPath();
  g.arc(X(0), Y(0), (0.15 - lw / 2) * px, 0, TAU);
  g.stroke();
  g.fillRect(Math.min(X(-0.225), X(0.225)), Y(0), 0.45 * px, lw * px);
  // ladder 540 mm forward; marks per the Load Line Convention
  const fwa = 0.114; // fresh-water allowance for this ship
  const tropical = (T_SUMMER * S) / 48;
  const lines = [
    ['S', 0, 1],
    ['T', tropical, 1],
    ['W', -tropical, 1],
    ['WNA', -tropical - 0.05, 1],
    ['F', fwa, -1],
    ['TF', tropical + fwa, -1],
  ];
  const lx = 0.54;
  g.fillRect(Math.min(X(lx), X(lx + lw)), Y(tropical + fwa), lw * px, (tropical * 2 + fwa + 0.05) * px);
  g.font = `bold ${0.1 * px}px Arial, sans-serif`;
  g.textBaseline = 'bottom';
  for (const [name, h, dir] of lines) {
    const x0 = lx + (dir > 0 ? 0 : -0.23 + lw);
    g.fillRect(Math.min(X(x0), X(x0 + 0.23)), Y(h), 0.23 * px, lw * px);
    g.textAlign = 'center';
    const tx = dir > 0 ? x0 + 0.23 + 0.09 : x0 - 0.1;
    g.fillText(name, X(tx), Y(h) + lw * px);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// midship draft marks: metre numerals, 100 mm tall, every 200 mm
const DM_Y0 = 1.6;
const DM_Y1 = 6.8;
function draftMarkTexture() {
  const px = 200;
  const cv = document.createElement('canvas');
  cv.width = 0.6 * px;
  cv.height = (DM_Y1 - DM_Y0) * px;
  const g = cv.getContext('2d');
  g.fillStyle = '#f2efe6';
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  for (let dm = 2; dm * 0.2 <= DM_Y1 - 0.1; dm++) {
    const m = dm * 0.2;
    if (m < DM_Y0) continue;
    const y = (DM_Y1 - m) * px;
    const whole = dm % 5 === 0;
    g.font = `bold ${0.1 * px}px Arial, sans-serif`;
    g.fillText(whole ? `${m.toFixed(0)}M` : String(dm % 5 * 2), 0.3 * px, y);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function corrugationTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 64);
  for (let x = 0; x < 256; x += 8) {
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.fillRect(x, 0, 3, 64);
    g.fillStyle = 'rgba(255,255,255,0.0)';
  }
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(0, 0, 256, 4);
  g.fillRect(0, 60, 256, 4);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// --- arrows (unit: tip at origin, pointing +y) --------------------------------
function makeArrow(color, { radius = 0.006, head = 0.03, headR = 0.016, overlay = false } = {}) {
  const mat = new THREE.MeshBasicMaterial({
    color,
    toneMapped: false,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    depthTest: !overlay,
  });
  const grp = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(headR, head, 16), mat);
  cone.position.y = -head / 2;
  const shaftGeo = new THREE.CylinderGeometry(radius, radius, 1, 10);
  shaftGeo.translate(0, -0.5, 0);
  const shaft = new THREE.Mesh(shaftGeo, mat);
  shaft.position.y = -head * 0.9;
  for (const m of [cone, shaft]) {
    m.userData.noOcclude = true;
    if (overlay) m.renderOrder = 22;
  }
  grp.add(cone, shaft);
  grp.userData.setLength = (len) => {
    shaft.scale.y = Math.max(0.0001, len - head * 0.9);
  };
  grp.userData.mat = mat;
  return grp;
}
const _up = new THREE.Vector3(0, 1, 0);

export function buildBoat({ scene, stage }) {
  const group = new THREE.Group();
  scene.add(group);
  const labels = calloutSets(['exterior', 'steel', 'pressure', 'weigh', 'internal', 'load', 'stability']);

  const plinth = studioPlinth({ w: SLAB_W + 0.3, d: SLAB_D + 0.3, h: PLINTH_H });
  group.add(plinth);

  // ===== the slab of sea =====================================================
  const sea = new THREE.Group();
  group.add(sea);
  const SX = 170;
  const SZ = 76;
  const waveState = { p1: 0, p2: 0, amp: 1 };
  const A1 = 0.3 / S; // 0.3 m swell
  const K1 = TAU / 1.9;
  const A2 = 0.14 / S;
  const K2 = TAU / 1.05;
  const D2 = new THREE.Vector2(0.8, 0.6);
  const waveH = (x, z) =>
    waveState.amp *
    (A1 * Math.sin(K1 * x - waveState.p1) + A2 * Math.sin(K2 * (D2.x * x + D2.y * z) - waveState.p2));
  const waveGrad = (x, z) => {
    const c1 = waveState.amp * A1 * K1 * Math.cos(K1 * x - waveState.p1);
    const c2 = waveState.amp * A2 * K2 * Math.cos(K2 * (D2.x * x + D2.y * z) - waveState.p2);
    return [c1 + c2 * D2.x, c2 * D2.y];
  };

  // hull-volume mask for the water surface: half-breadth over (x, y)
  const HB_NX = 160;
  const HB_NY = 40;
  const HB_X0 = X_TRANSOM - 0.02;
  const HB_X1 = X_STEM_DECK + 0.02;
  const hbData = new Uint8Array(HB_NX * HB_NY);
  for (let j = 0; j < HB_NY; j++) {
    for (let i = 0; i < HB_NX; i++) {
      const x = HB_X0 + ((HB_X1 - HB_X0) * i) / (HB_NX - 1);
      const y = (DEPTH * j) / (HB_NY - 1);
      hbData[j * HB_NX + i] = Math.round((halfBreadth(x, Math.min(DEPTH - 1e-4, y)) / BH) * 255);
    }
  }
  const hbTex = new THREE.DataTexture(hbData, HB_NX, HB_NY, THREE.RedFormat, THREE.UnsignedByteType);
  hbTex.magFilter = THREE.LinearFilter;
  hbTex.minFilter = THREE.LinearFilter;
  hbTex.needsUpdate = true;
  const shipInv = { value: new THREE.Matrix4() };
  const hullMaxX = { value: 99 }; // 0 while the forward half is cut away

  const surfMat = new THREE.MeshPhysicalMaterial({
    color: 0x14566e,
    metalness: 0,
    roughness: 0.17,
    ior: 1.33,
    specularIntensity: 0.22,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  // the grazing-angle Fresnel mirror of the studio strip light clips to white
  surfMat.envMapIntensity = 0.32;
  surfMat.onBeforeCompile = (sh) => {
    sh.uniforms.uShipInv = shipInv;
    sh.uniforms.uHB = { value: hbTex };
    sh.uniforms.uHullMaxX = hullMaxX;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSeaWorld;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvSeaWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vSeaWorld;
uniform mat4 uShipInv;
uniform sampler2D uHB;
uniform float uHullMaxX;`,
      )
      .replace(
        'void main() {',
        `void main() {
  vec3 lp = (uShipInv * vec4(vSeaWorld, 1.0)).xyz;
  if (lp.x < uHullMaxX && lp.y > 0.0 && lp.y < ${DEPTH.toFixed(5)}) {
    vec2 st = vec2((lp.x - ${HB_X0.toFixed(5)}) / ${(HB_X1 - HB_X0).toFixed(5)}, lp.y / ${DEPTH.toFixed(5)});
    float hb = texture2D(uHB, st).r * ${BH.toFixed(5)};
    if (st.x > 0.0 && st.x < 1.0 && abs(lp.z) < hb - 0.002) discard;
  }`,
      );
  };
  const surfGeo = new THREE.PlaneGeometry(SLAB_W, SLAB_D, SX, SZ);
  surfGeo.rotateX(-Math.PI / 2);
  const surface = new THREE.Mesh(surfGeo, surfMat);
  surface.position.y = SEA_Y;
  surface.renderOrder = 2;
  surface.userData.noOcclude = true;
  sea.add(surface);

  // walls: vertex-coloured so the water deepens toward the seabed
  const wallMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    metalness: 0,
    roughness: 0.35,
    specularIntensity: 0.0,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const walls = [];
  const deep = new THREE.Color(0x04202f);
  const shallow = new THREE.Color(0x13607c);
  // each wall: along-edge axis + fixed coordinate; built in world xz
  for (const w of [
    { axis: 'x', fixed: SLAB_D / 2, n: SX, out: 1 },
    { axis: 'x', fixed: -SLAB_D / 2, n: SX, out: -1 },
    { axis: 'z', fixed: SLAB_W / 2, n: SZ, out: 1 },
    { axis: 'z', fixed: -SLAB_W / 2, n: SZ, out: -1 },
  ]) {
    const len = w.axis === 'x' ? SLAB_W : SLAB_D;
    const pos = [];
    const col = [];
    const idx = [];
    for (let i = 0; i <= w.n; i++) {
      const s = -len / 2 + (len * i) / w.n;
      const x = w.axis === 'x' ? s : w.fixed;
      const z = w.axis === 'x' ? w.fixed : s;
      pos.push(x, SEA_Y, z, x, PLINTH_H, z);
      col.push(shallow.r, shallow.g, shallow.b, deep.r, deep.g, deep.b);
    }
    for (let i = 0; i < w.n; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // outward-facing winding
      const flip = (w.axis === 'x' ? w.out > 0 : w.out < 0);
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, wallMat);
    m.renderOrder = 1;
    m.userData.noOcclude = true;
    sea.add(m);
    walls.push({ mesh: m, w });
  }
  // seabed: pale sand on top of the plinth
  const bed = new THREE.Mesh(
    new THREE.BoxGeometry(SLAB_W, 0.01, SLAB_D),
    new THREE.MeshPhysicalMaterial({ color: 0x4a5552, roughness: 0.95, metalness: 0 }),
  );
  bed.position.y = PLINTH_H + 0.005;
  bed.receiveShadow = true;
  sea.add(bed);

  function updateSea() {
    const p = surfGeo.attributes.position;
    const nrm = surfGeo.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      p.setY(i, waveH(x, z));
      const [gx, gz] = waveGrad(x, z);
      const l = Math.hypot(gx, 1, gz);
      nrm.setXYZ(i, -gx / l, 1 / l, -gz / l);
    }
    p.needsUpdate = true;
    nrm.needsUpdate = true;
    for (const { mesh } of walls) {
      const wp = mesh.geometry.attributes.position;
      for (let i = 0; i < wp.count; i += 2) wp.setY(i, SEA_Y + waveH(wp.getX(i), wp.getZ(i)));
      wp.needsUpdate = true;
    }
  }

  // ===== the ship ============================================================
  const ship = new THREE.Group(); // pose: heave / pitch / roll applied here
  group.add(ship);
  const dress = new THREE.Group(); // everything that ghosts in x-ray mode
  ship.add(dress);
  const half = { stbd: new THREE.Group(), port: new THREE.Group() };
  dress.add(half.stbd, half.port);

  const hullMat = new THREE.MeshPhysicalMaterial({
    map: hullTexture(),
    metalness: 0.15,
    roughness: 0.5,
    clearcoat: 0.5,
    clearcoatRoughness: 0.35,
  });
  const deckMat = new THREE.MeshPhysicalMaterial({
    color: 0x5b3a2e,
    metalness: 0.1,
    roughness: 0.75,
    side: THREE.DoubleSide,
  });
  const linerMat = new THREE.MeshPhysicalMaterial({
    color: 0x8a4a38, // red-oxide primer inside the hold
    metalness: 0,
    roughness: 0.85,
    side: THREE.BackSide,
  });
  const whiteMat = new THREE.MeshPhysicalMaterial({ color: 0xe9e7e1, metalness: 0.05, roughness: 0.45, clearcoat: 0.3 });
  const greyMat = new THREE.MeshPhysicalMaterial({ color: 0x6b7178, metalness: 0.2, roughness: 0.6 });
  const darkMat = new THREE.MeshPhysicalMaterial({ color: 0x121418, metalness: 0.2, roughness: 0.55 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0d1620, metalness: 0.4, roughness: 0.08 });
  const hatchMat = new THREE.MeshPhysicalMaterial({ color: 0x3e5a4a, metalness: 0.2, roughness: 0.55, clearcoat: 0.3 });
  const bronze = new THREE.MeshPhysicalMaterial({ color: 0xc89b5a, metalness: 1, roughness: 0.32 });

  const liners = [];
  for (const [key, side] of [
    ['stbd', 1],
    ['port', -1],
  ]) {
    const shell = new THREE.Mesh(shellGeometry(side, DEPTH), hullMat);
    shell.castShadow = true;
    shell.receiveShadow = true;
    const deckGeos = [
      capGeometry(side, DEPTH, { xb: HOLD_X0, n: 40 }),
      capGeometry(side, DEPTH, { xa: HOLD_X0, xb: HOLD_X1, inner: HATCH_HB, n: 60 }),
      capGeometry(side, DEPTH, { xa: HOLD_X1, n: 40 }),
    ];
    const deck = new THREE.Group();
    for (const g of deckGeos) {
      const m = new THREE.Mesh(g, deckMat);
      m.receiveShadow = true;
      deck.add(m);
    }
    const transom = new THREE.Mesh(transomGeometry(side, DEPTH), hullMat);
    transom.material = hullMat;
    const liner = new THREE.Mesh(shellGeometry(side, DEPTH - 0.004, { shrink: 0.965, lift: 0.004 }), linerMat);
    liners.push(liner);
    // bulbous bow half
    const bulbGeo = new THREE.SphereGeometry(1, 24, 16, side > 0 ? 0 : Math.PI, Math.PI);
    bulbGeo.scale(0.11, 0.05, 0.045);
    const bulb = new THREE.Mesh(bulbGeo, hullMat);
    bulb.position.set(1.5, 0.062, 0);
    // bulb UVs are sphere UVs — keep it in the red by sampling low v
    const buv = bulbGeo.attributes.uv;
    for (let i = 0; i < buv.count; i++) buv.setXY(i, 0.95, 0.05);
    half[key].add(shell, deck, transom, liner, bulb);
  }

  // decals: load line + draft marks on both sides, amidships
  const decals = [];
  const plTex = {};
  for (const side of [1, -1]) {
    const pl = new THREE.Mesh(
      new THREE.PlaneGeometry(PL_W / S, PL_H / S),
      new THREE.MeshStandardMaterial({
        map: (plTex[side] = plimsollTexture(side)),
        transparent: true,
        alphaTest: 0.4,
        roughness: 0.6,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    pl.position.set(0.12, T_SUMMER + (PL_Y0 + PL_H / 2) / S, side * (BH + 0.0008));
    if (side < 0) pl.rotation.y = Math.PI;
    const dm = new THREE.Mesh(
      new THREE.PlaneGeometry(0.6 / S, (DM_Y1 - DM_Y0) / S),
      new THREE.MeshStandardMaterial({
        map: draftMarkTexture(),
        transparent: true,
        alphaTest: 0.4,
        roughness: 0.6,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    dm.position.set(0.12 - 0.09 * side * -1 * -1, (DM_Y0 + DM_Y1) / 2 / S, side * (BH + 0.0008));
    dm.position.x = 0.12 - 0.075;
    if (side < 0) dm.rotation.y = Math.PI;
    half[side > 0 ? 'stbd' : 'port'].add(pl, dm);
    decals.push(pl, dm);
  }

  // Loupe: the mark is true size (a 300 mm ring = 0.012 u), so the load step
  // shows a ~3× magnified INSET floating beside it, with the waterline drawn
  // live from the same draft — a labelled magnifier, not a resized decal.
  const LOUPE_R = 0.12; // world radius
  const LOUPE_RM = 0.75; // metres of hull it shows (radius)
  const LOUPE_C = [0.3, -0.3]; // centre in mark-metres (ring = 0,0)
  const loupeUni = { waterY: { value: -2 }, phase: { value: 0 } };
  const loupeMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: plTex[1] }, ...loupeUni },
    vertexShader: `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform float waterY; uniform float phase; varying vec2 vUv;
void main() {
  vec2 m = (vUv - 0.5) * ${(2 * LOUPE_RM).toFixed(3)} + vec2(${LOUPE_C[0].toFixed(3)}, ${LOUPE_C[1].toFixed(3)});
  vec3 col = m.y < 0.0 ? vec3(0.20, 0.023, 0.016) : vec3(0.011, 0.017, 0.033);
  vec2 t = vec2((m.x + ${(PL_W / 2).toFixed(3)}) / ${PL_W.toFixed(3)}, (m.y - (${PL_Y0.toFixed(3)})) / ${PL_H.toFixed(3)});
  if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) col = mix(col, vec3(0.85), texture2D(map, t).a);
  float wy = waterY + 0.025 * sin(m.x * 7.0 + phase);
  if (m.y < wy) col = mix(col, vec3(0.02, 0.16, 0.22), 0.72);
  col += vec3(0.5, 0.8, 0.9) * smoothstep(0.02, 0.0, abs(m.y - wy)) * 0.6;
  gl_FragColor = vec4(col, 1.0);
}`,
    toneMapped: false,
  });
  const loupe = new THREE.Group();
  loupe.position.set(0.12 + 0.24, T_SUMMER + 0.24, BH + 0.16);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(LOUPE_R, 64), loupeMat);
  const rim = new THREE.Mesh(
    new THREE.RingGeometry(LOUPE_R, LOUPE_R * 1.06, 64),
    new THREE.MeshBasicMaterial({ color: 0xe8f6ff, toneMapped: false }),
  );
  rim.position.z = 0.0005;
  loupe.add(lens, rim);
  const loupeLead = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-LOUPE_R * 0.75, -LOUPE_R * 0.66, 0),
      new THREE.Vector3(0.12 - loupe.position.x, T_SUMMER - loupe.position.y, BH - loupe.position.z),
    ]),
    new THREE.LineBasicMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.7 }),
  );
  loupe.add(loupeLead);
  loupe.traverse((o) => (o.userData.noOcclude = true));
  ship.add(loupe);

  // hatch coaming + covers (split per half for the cutaway)
  const covers = [];
  for (const [key, side] of [
    ['stbd', 1],
    ['port', -1],
  ]) {
    const wall = beveledBox(HOLD_X1 - HOLD_X0, COAM_H, 0.012, greyMat, 0.003);
    wall.position.set((HOLD_X0 + HOLD_X1) / 2, DEPTH + COAM_H / 2, side * HATCH_HB);
    half[key].add(wall);
    for (const x of [HOLD_X0, HOLD_X1]) {
      const end = beveledBox(0.012, COAM_H, HATCH_HB, greyMat, 0.003);
      end.position.set(x, DEPTH + COAM_H / 2, (side * HATCH_HB) / 2);
      half[key].add(end);
    }
    const nb = 7;
    const bayL = (HOLD_X1 - HOLD_X0) / nb;
    for (let b = 0; b < nb; b++) {
      const cover = beveledBox(bayL - 0.006, COVER_H, HATCH_HB + 0.004, hatchMat, 0.003);
      cover.position.set(HOLD_X0 + bayL * (b + 0.5), DEPTH + COAM_H + COVER_H / 2, (side * (HATCH_HB + 0.004)) / 2);
      cover.castShadow = true;
      half[key].add(cover);
      covers.push(cover);
    }
    // deck railing: posts + top rail along the deck edge
    const railPts = [];
    for (let x = -1.5; x <= 1.56; x += 0.02) railPts.push(new THREE.Vector3(x, DEPTH + 0.03, side * (halfBreadth(x, DEPTH - 1e-4) - 0.004)));
    const rail = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 200, 0.0018, 5),
      whiteMat,
    );
    half[key].add(rail);
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0013, 0.0013, 0.03, 5), whiteMat, 80);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 80; i++) {
      const x = -1.5 + (3.04 * i) / 79;
      m4.makeTranslation(x, DEPTH + 0.015, side * (halfBreadth(x, DEPTH - 1e-4) - 0.004));
      posts.setMatrixAt(i, m4);
    }
    half[key].add(posts);
  }

  // superstructure aft: three accommodation decks + bridge with wings
  const sup = new THREE.Group();
  dress.add(sup);
  const LEV = 0.1;
  const tiers = [
    [-1.42, -1.1, 0.44],
    [-1.4, -1.12, 0.42],
    [-1.38, -1.14, 0.4],
  ];
  tiers.forEach(([x0, x1, w], i) => {
    const blk = beveledBox(x1 - x0, LEV - 0.004, w, whiteMat, 0.006);
    blk.position.set((x0 + x1) / 2, DEPTH + LEV * i + LEV / 2, 0);
    blk.receiveShadow = true;
    sup.add(blk);
    // window rows on the front and both sides
    const front = beveledBox(0.004, 0.026, w * 0.8, glassMat, 0.001);
    front.position.set(x1 + 0.001, DEPTH + LEV * i + LEV * 0.58, 0);
    sup.add(front);
    for (const s of [1, -1]) {
      const sw = beveledBox((x1 - x0) * 0.75, 0.022, 0.004, glassMat, 0.001);
      sw.position.set((x0 + x1) / 2, DEPTH + LEV * i + LEV * 0.58, s * (w / 2 + 0.001));
      sup.add(sw);
    }
  });
  const bridgeY = DEPTH + LEV * 3;
  const bridge = beveledBox(0.18, LEV - 0.004, 0.42, whiteMat, 0.006);
  bridge.position.set(-1.22, bridgeY + LEV / 2, 0);
  const wings = beveledBox(0.08, 0.012, 0.56, whiteMat, 0.003);
  wings.position.set(-1.17, bridgeY + 0.006, 0);
  const bridgeGlass = beveledBox(0.004, 0.04, 0.4, glassMat, 0.001);
  bridgeGlass.position.set(-1.129, bridgeY + LEV * 0.6, 0);
  const roof = beveledBox(0.2, 0.008, 0.46, whiteMat, 0.003);
  roof.position.set(-1.22, bridgeY + LEV, 0);
  sup.add(bridge, wings, bridgeGlass, roof);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.12, 8), whiteMat);
  mast.position.set(-1.22, bridgeY + LEV + 0.06, 0);
  const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.12, 6), whiteMat);
  yard.rotation.x = Math.PI / 2;
  yard.position.set(-1.22, bridgeY + LEV + 0.09, 0);
  sup.add(mast, yard);
  // funnel
  const funnel = beveledBox(0.09, 0.13, 0.08, greyMat, 0.012);
  funnel.position.set(-1.36, bridgeY + 0.065, 0);
  const funnelTop = beveledBox(0.092, 0.025, 0.082, darkMat, 0.008);
  funnelTop.position.set(-1.36, bridgeY + 0.13, 0);
  sup.add(funnel, funnelTop);
  sup.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  // foremast on the forecastle
  const foremast = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.16, 8), whiteMat);
  foremast.position.set(1.4, DEPTH + 0.08, 0);
  dress.add(foremast);

  // stern gear: shaft, propeller, rudder
  const PROP_X = -1.38;
  const PROP_Y = 0.068;
  const PROP_R = 0.056;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 10), greyMat);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.set(PROP_X + 0.05, PROP_Y, 0);
  dress.add(shaft);
  const prop = new THREE.Group();
  prop.position.set(PROP_X, PROP_Y, 0);
  dress.add(prop);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), bronze);
  hub.scale.set(1.4, 1, 1);
  prop.add(hub);
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0);
  bladeShape.bezierCurveTo(0.026, 0.012, 0.03, PROP_R * 0.8, 0.008, PROP_R);
  bladeShape.bezierCurveTo(-0.012, PROP_R * 0.85, -0.016, 0.02, 0, 0);
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.002, bevelEnabled: false });
  bladeGeo.translate(0, 0, -0.001);
  for (let i = 0; i < 4; i++) {
    const holder = new THREE.Group();
    holder.rotation.x = (i * TAU) / 4;
    const blade = new THREE.Mesh(bladeGeo, bronze);
    // blade lies in the yz-plane of the disc, pitched about its radial axis
    blade.rotation.y = Math.PI / 2 - 0.55;
    holder.add(blade);
    prop.add(holder);
  }
  const rudder = beveledBox(0.07, 0.15, 0.012, darkMat, 0.004);
  rudder.material = hullMat;
  rudder.geometry.attributes.uv.array.fill(0.04);
  rudder.position.set(-1.47, 0.105, 0);
  dress.add(rudder);

  // containers on the hatch covers: 7 bays × 5 rows × 3 tiers = 105 TEU
  const TEU = { l: 6.06 / S, h: 2.59 / S, w: 2.44 / S };
  const NB = 7;
  const NR = 5;
  const NT = 3;
  const bayPitch = (HOLD_X1 - HOLD_X0) / NB;
  const CONT_Y0 = DEPTH + COAM_H + COVER_H;
  const contGeo = new RoundedBoxGeometry(TEU.l, TEU.h, TEU.w, 1, 0.003);
  const contMat = new THREE.MeshPhysicalMaterial({
    map: corrugationTexture(),
    metalness: 0.3,
    roughness: 0.62,
  });
  const containers = new THREE.InstancedMesh(contGeo, contMat, NB * NR * NT);
  containers.castShadow = true;
  const palette = [0x8a3b2e, 0x2f5d8a, 0x3f6e4a, 0xb8b2a6, 0xc4782f, 0x6b6f75, 0x7a2f3f, 0x2a4c63];
  const contBase = [];
  {
    let k = 0;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let b = 0; b < NB; b++)
      for (let t = 0; t < NT; t++)
        for (let r = 0; r < NR; r++) {
          contBase.push({
            b,
            pos: new THREE.Vector3(
              HOLD_X0 + bayPitch * (b + 0.5),
              CONT_Y0 + TEU.h / 2 + t * (TEU.h + 0.002),
              (r - (NR - 1) / 2) * (TEU.w + 0.004),
            ),
          });
          containers.setColorAt(k++, new THREE.Color(palette[Math.floor(rnd() * palette.length)]));
        }
  }
  dress.add(containers);

  // ===== interior (cutaway only: port half + centreline) ======================
  const interior = new THREE.Group();
  ship.add(interior);
  const TANK_TOP = 1.2 / S; // double-bottom height
  const frameMat = new THREE.MeshPhysicalMaterial({ color: 0xc2b29e, roughness: 0.75, metalness: 0, side: THREE.DoubleSide });
  const tankMat = new THREE.MeshPhysicalMaterial({ color: 0x6f7378, roughness: 0.7, metalness: 0.2, side: THREE.DoubleSide });
  // inner bottom plate over the hold (port half)
  {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const x = HOLD_X0 + ((HOLD_X1 - HOLD_X0) * i) / 40;
      pts.push(new THREE.Vector2(x, -halfBreadth(x, TANK_TOP) * 0.96));
    }
    pts.push(new THREE.Vector2(HOLD_X1, 0), new THREE.Vector2(HOLD_X0, 0));
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts));
    geo.rotateX(Math.PI / 2); // shape (x, y) → world (x, 0, y)
    const plate = new THREE.Mesh(geo, tankMat);
    plate.position.y = TANK_TOP;
    interior.add(plate);
  }
  // transverse frames (port side): flat bars hugging the shell inside
  const frameXs = [];
  for (let x = -1.25; x <= 1.42; x += 0.1) frameXs.push(x);
  for (const x of frameXs) {
    const pos = [];
    const idx = [];
    const g = girth(DEPTH);
    let k = 0;
    for (const [z0, y] of g) {
      const f = hbMid(y) > 0 ? z0 / hbMid(y) : 0;
      const z = -f * halfBreadth(x, y) * 0.96;
      if (z === 0 && y > 0.02 && f > 0) continue;
      const nz = -1;
      const inset = y < 0.03 ? 0 : 0.016;
      pos.push(x, y + 0.002, z, x, y + (y < 0.03 ? TANK_TOP : 0), z - nz * inset);
      if (k > 0) {
        const a = (k - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      k++;
    }
    if (k < 2) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    interior.add(new THREE.Mesh(geo, frameMat));
  }
  // bulkheads closing the hold (port halves)
  for (const x of [HOLD_X0, HOLD_X1]) {
    const pts = [new THREE.Vector2(0, 0)];
    for (const [z0, y] of girth(DEPTH)) {
      const f = hbMid(y) > 0 ? z0 / hbMid(y) : 0;
      pts.push(new THREE.Vector2(-f * halfBreadth(x, y) * 0.96, y));
    }
    pts.push(new THREE.Vector2(0, DEPTH));
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts));
    geo.rotateY(-Math.PI / 2); // shape (z, y) → world (·, y, z)
    const bh = new THREE.Mesh(geo, tankMat);
    bh.position.x = x;
    bh.scale.z = -1;
    interior.add(bh);
  }
  // engine room: main engine, gearbox, generator, shaft line
  const engineMat = materials.paintedMetal(0x4f6f7f);
  const engine = beveledBox(0.26, 0.085, 0.085, engineMat, 0.008);
  engine.position.set(-1.12, TANK_TOP + 0.0425, 0);
  const heads = beveledBox(0.24, 0.022, 0.07, materials.paintedMetal(0x6c8f9e), 0.005);
  heads.position.set(-1.12, TANK_TOP + 0.096, 0);
  const gearbox = beveledBox(0.05, 0.06, 0.07, engineMat, 0.006);
  gearbox.position.set(-1.27, TANK_TOP + 0.03, 0);
  const gen = beveledBox(0.1, 0.04, 0.05, materials.paintedMetal(0x7d8a52), 0.006);
  gen.position.set(-1.06, TANK_TOP + 0.02, -0.12);
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, DEPTH + 0.3 - TANK_TOP - 0.1, 10), greyMat);
  exhaust.position.set(-1.33, (TANK_TOP + 0.1 + DEPTH + 0.3) / 2, 0);
  const shaftIn = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.1, 10), greyMat);
  shaftIn.rotation.z = Math.PI / 2;
  shaftIn.position.set(-1.33, PROP_Y, 0);
  interior.add(engine, heads, gearbox, gen, exhaust, shaftIn);
  interior.traverse((o) => {
    if (o.isMesh) o.userData.noOcclude = true;
  });

  // ===== physics props =========================================================
  // the hull's steel squashed into a block: 1,100 t / 7.85 t/m³ = 140 m³ → 5.2 m cube
  const cubeSide = Math.cbrt(1100 / 7.85) / S;
  const cube = beveledBox(cubeSide, cubeSide, cubeSide, materials.brushedSteel(0xc9cfd6), 0.004);
  cube.material.roughness = 0.42;
  cube.position.set(1.98, PLINTH_H + 0.01 + cubeSide / 2, 0.28);
  cube.rotation.y = 0.35;
  cube.receiveShadow = true;
  group.add(cube);

  // displaced water: the exact underwater shape of the hull at summer draft
  const ghostMat = new THREE.MeshPhysicalMaterial({
    color: 0x5fd0f0,
    emissive: 0x1b6f8f,
    emissiveIntensity: 0.6,
    roughness: 0.15,
    metalness: 0,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ghost = new THREE.Group();
  for (const side of [1, -1]) {
    const shellG = new THREE.Mesh(shellGeometry(side, T_LOADED), ghostMat);
    const lid = new THREE.Mesh(capGeometry(side, T_LOADED), ghostMat);
    const tr = new THREE.Mesh(transomGeometry(side, T_LOADED), ghostMat);
    for (const m of [shellG, lid, tr]) m.renderOrder = 3;
    ghost.add(shellG, lid, tr);
  }
  ghost.scale.set(1.004, 1.004, 1.03);
  const GHOST_LIFT = 0.95; // clears the container stack
  ghost.visible = false;
  group.add(ghost);

  // midship-section overlay: outline (rides the ship), submerged fill + B/G (world)
  const overlay = new THREE.Group();
  group.add(overlay);
  const outlineGeo = new THREE.BufferGeometry().setFromPoints(SECTION.map(([z, y]) => new THREE.Vector3(0, y, z)));
  const outline = new THREE.LineLoop(
    outlineGeo,
    new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.9 }),
  );
  outline.renderOrder = 21;
  ship.add(outline);
  const fillMat = new THREE.MeshBasicMaterial({
    color: 0x4fb3d9,
    transparent: true,
    opacity: 0.42,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const fill = new THREE.Mesh(new THREE.BufferGeometry(), fillMat);
  fill.renderOrder = 20;
  fill.userData.noOcclude = true;
  overlay.add(fill);
  const dotGeo = new THREE.SphereGeometry(0.018, 20, 14);
  const gDot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0xffb454, depthTest: false, toneMapped: false }));
  const bDot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0x7fe3ff, depthTest: false, toneMapped: false }));
  gDot.renderOrder = bDot.renderOrder = 23;
  overlay.add(gDot, bDot);
  const weightArrow = makeArrow(0xffb454, { radius: 0.006, head: 0.04, headR: 0.02, overlay: true });
  const buoyArrow = makeArrow(0x7fe3ff, { radius: 0.006, head: 0.04, headR: 0.02, overlay: true });
  weightArrow.rotation.z = Math.PI; // points down
  overlay.add(weightArrow, buoyArrow);
  // righting lever: the horizontal gap between the two lines of action
  const lever = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.85 }),
  );
  lever.renderOrder = 22;
  overlay.add(lever);

  // pressure arrows on the midship ring: tip on the hull, pointing inward
  const pressure = new THREE.Group();
  ship.add(pressure);
  const pArrows = [];
  {
    const samples = [];
    for (const zf of [-0.8, -0.4, 0, 0.4, 0.8]) samples.push([zf * (BH - R_BILGE), 0, 0, 1]);
    for (const s of [1, -1]) {
      for (const a of [-Math.PI / 3, -Math.PI / 6]) {
        const z = BH - R_BILGE + Math.cos(a) * R_BILGE;
        const y = R_BILGE + Math.sin(a) * R_BILGE;
        samples.push([s * z, y, s * Math.cos(a), -Math.sin(a) * -1]);
      }
      for (const y of [0.08, 0.12, 0.16, 0.195]) samples.push([s * BH, y, s, 0]);
    }
    for (const [z, y, nz, ny] of samples) {
      // outward normal (0, ny', nz'): bottom → (0,-1,0); bilge → diagonal; side → ±z
      let n;
      if (y === 0) n = new THREE.Vector3(0, -1, 0);
      else if (Math.abs(nz) === 1) n = new THREE.Vector3(0, 0, nz);
      else n = new THREE.Vector3(0, -Math.abs(ny), nz).normalize();
      const a = makeArrow(0xbfeeff, { radius: 0.004, head: 0.022, headR: 0.011 });
      a.position.set(0, y, z);
      a.quaternion.setFromUnitVectors(_up, n.clone().negate());
      a.userData.depthY = y;
      pressure.add(a);
      pArrows.push(a);
    }
  }

  // ===== callouts ==============================================================
  const anchor = (parent, pos) => {
    const o = new THREE.Object3D();
    o.position.set(...pos);
    parent.add(o);
    return o;
  };
  labels.add('exterior', dress, 'Steel hull', [0.35, 0.24, BH], -60, 70);
  const wlAnchor = anchor(ship, [-0.55, T_SUMMER, BH]);
  const draftAnchor = anchor(ship, [0.4, T_SUMMER, BH]);
  labels.add('exterior', wlAnchor, 'Waterline', [0, 0, 0], -30, 80);
  labels.add('exterior', sup, 'Bridge', [-1.22, bridgeY + LEV, 0], 100, 60);
  labels.add('exterior', dress, 'Deck cargo', [0.4, CONT_Y0 + TEU.h * 3, 0.1], 70, 60);
  labels.add('exterior', prop, 'Propeller', [0, -PROP_R, 0], -70, 70);

  labels.add('steel', cube, '1,100 t of steel · sinks', [0, cubeSide / 2, 0], 60, 70);
  labels.add('steel', dress, 'Same steel as a hull · floats', [0.6, DEPTH, BH], 75, 90);

  const pSide = pArrows.find((a) => a.position.z > 0 && a.userData.depthY === 0.16);
  const pBottom = pArrows.find((a) => a.userData.depthY === 0 && a.position.z === 0);
  labels.add('pressure', pSide, 'Sides cancel', [0, -0.07, 0], 165, 60);
  labels.add('pressure', pBottom, 'Deepest push · up', [0, -0.2, 0], -30, 80);
  labels.add('pressure', buoyArrow, 'Net push up', [0, 0, 0], 30, 60);

  labels.add('weigh', dress, 'Ship · 4,200 t', [-0.2, 0.2, BH], -50, 80);
  const weighWater = labels.add('weigh', ghost, 'Water pushed aside · 4,200 t', [0.3, T_LOADED, 0], 60, 60);

  labels.add('internal', interior, 'Double bottom', [0.3, TANK_TOP * 0.5, -0.12], -60, 80);
  labels.add('internal', interior, 'Frames', [0.45, 0.12, -BH * 0.95], -35, 80);
  labels.add('internal', interior, 'Cargo hold · air', [0.1, 0.17, -0.05], 70, 90);
  labels.add('internal', engine, 'Engine room', [0, 0.06, 0], 75, 90);

  labels.add('load', rim, 'Load line mark · 4× inset', [LOUPE_R * 0.7, LOUPE_R * 0.7, 0], 40, 60);
  const draftLabel = labels.add('load', draftAnchor, 'Draft 2.1 m', [0, 0, 0], -60, 70);
  // anchored on the forward bay — the first one to land
  const contLabel = labels.add('load', containers, 'Containers', [HOLD_X0 + bayPitch * (NB - 0.5), CONT_Y0 + TEU.h * 2.5, (NR / 2) * (TEU.w + 0.004)], 60, 60);

  labels.add('stability', gDot, 'G · centre of gravity', [0, 0, 0], 35, 90);
  labels.add('stability', bDot, 'B · centre of buoyancy', [0, 0, 0], -35, 90);

  // ===== x-ray (ghost) mode ====================================================
  const ghostMats = new Map();
  dress.traverse((o) => {
    if (!o.isMesh) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms)
      if (!ghostMats.has(m))
        ghostMats.set(m, { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite, clearcoat: m.clearcoat ?? 0 });
  });
  // stability step: a real section — everything forward of midships clipped
  if (stage?.renderer) stage.renderer.localClippingEnabled = true;
  const cutPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0); // keep x ≤ 0
  const cutMats = [...ghostMats.keys(), linerMat];
  let cutOn = null;
  function setCut(on) {
    if (on === cutOn) return;
    cutOn = on;
    for (const m of cutMats) {
      m.clippingPlanes = on ? [cutPlane] : null;
      m.needsUpdate = true;
    }
    hullMaxX.value = on ? 0 : 99;
  }
  let xrayOn = null;
  function setXray(on) {
    if (on === xrayOn) return;
    xrayOn = on;
    for (const [m, b] of ghostMats) {
      m.transparent = on ? true : b.transparent;
      m.opacity = on ? 0.08 : b.opacity;
      m.depthWrite = on ? false : b.depthWrite;
      if ('clearcoat' in m) m.clearcoat = on ? 0 : b.clearcoat;
      m.needsUpdate = true;
    }
    dress.traverse((o) => {
      if (o.isMesh) {
        if (o.userData.castBase === undefined) o.userData.castBase = o.castShadow;
        o.castShadow = !on && o.userData.castBase;
      }
    });
  }

  // label-layout raycasts ignore ANCESTOR visibility, so a mesh inside a
  // hidden group (or a ghosted x-ray shell) must opt out of occluding labels.
  let occSig = '';
  function syncOccluders() {
    const sig = `${state.mode}|${state.reveal}|${state.xray}`;
    if (sig === occSig) return;
    occSig = sig;
    const walk = (o, vis, ghosted) => {
      const v = vis && o.visible;
      const gh = ghosted || (o === dress && (state.xray || state.mode === 'stability'));
      if (o.isMesh) {
        if (o.userData.occBase === undefined) o.userData.occBase = !!o.userData.noOcclude;
        o.userData.noOcclude = o.userData.occBase || !v || gh;
      }
      for (const c of o.children) walk(c, v, gh);
    };
    walk(group, true, false);
  }

  // ===== pose ==================================================================
  const state = {
    mode: 'hero', // hero | steel | pressure | weigh | inside | load | stability | run
    sea: 1,
    load: 1,
    propTurns: 0,
    reveal: 0, // 1 = near (starboard) half hidden
    xray: false,
    u: 0,
  };

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

  function apply() {
    const u = state.u;
    waveState.amp = state.sea;
    waveState.p1 = TAU * 2 * u;
    waveState.p2 = TAU * 3 * u;
    updateSea();

    // --- cargo & mass
    let load = state.load;
    let bayDrop = null;
    if (state.mode === 'load') {
      // bays land one by one (u .04→.70), all lift away together (.78→.92)
      const lift = win(u, 0.82, 0.94);
      bayDrop = [];
      let landed = 0;
      for (let b = 0; b < NB; b++) {
        const s0 = 0.04 + (NB - 1 - b) * 0.072;
        const d = win(u, s0, s0 + 0.06);
        bayDrop.push(u < s0 || u >= 0.96 ? null : (1 - d) * 0.55 + lift * 1.4);
        landed += d;
      }
      load = (landed / NB) * (1 - lift);
    }
    const mass = M_LIGHT + M_CARGO * load;
    const draft = draftFor(mass);

    for (let i = 0; i < contBase.length; i++) {
      const c = contBase[i];
      let show = load > 0 || bayDrop;
      let dy = 0;
      if (bayDrop) {
        const v = bayDrop[c.b];
        show = v !== null;
        dy = v ?? 0;
      } else show = state.load > 0.5;
      if (show) {
        m4.makeTranslation(c.pos.x, c.pos.y + dy, c.pos.z);
        containers.setMatrixAt(i, m4);
      } else containers.setMatrixAt(i, hidden);
    }
    containers.instanceMatrix.needsUpdate = true;
    containers.computeBoundingSphere();

    // --- ship pose: heave / pitch / roll from the swell, or a driven heel
    let heave = 0;
    let pitch = 0;
    let roll = 0;
    if (state.sea > 0) {
      const hb = waveH(1.1, 0);
      const ha = waveH(-1.1, 0);
      heave = (hb + ha + waveH(0, 0)) / 3;
      pitch = Math.atan2(hb - ha, 2.2) * 0.75;
      roll = Math.atan2(waveH(0, -0.25) - waveH(0, 0.25), 0.5) * 0.5;
    }
    let keelY = SEA_Y - draft + heave;
    let hs = null;
    if (state.mode === 'stability') {
      roll = (25 * Math.PI) / 180 * Math.sin(TAU * u);
      hs = heeledSection(roll, draft);
      keelY = SEA_Y - hs.wl;
    }
    e.set(roll, 0, pitch, 'ZYX');
    ship.quaternion.setFromEuler(e);
    ship.position.set(0, keelY, 0);
    ship.updateMatrixWorld(true);
    shipInv.value.copy(ship.matrixWorld).invert();

    wlAnchor.position.y = draft;
    draftAnchor.position.y = draft;
    draftLabel.setText(`Draft ${(draft * S).toFixed(1)} m`);
    loupe.visible = state.mode === 'load';
    loupeUni.waterY.value = (draft - T_SUMMER) * S;
    loupeUni.phase.value = TAU * 3 * state.u;
    // CSS visibility, not .visible — the exporter owns .visible via per-shot labels[]
    contLabel.element.style.visibility = !bayDrop || (state.u > 0.1 && state.u < 0.85) ? '' : 'hidden';

    // propeller
    prop.rotation.x = TAU * state.propTurns * u;

    // --- reveal / x-ray / interior
    half.stbd.visible = state.reveal < 0.5;
    interior.visible = state.reveal >= 0.5;
    for (const c of covers) c.visible = state.reveal < 0.5;
    for (const l of liners) l.visible = state.reveal >= 0.5 || state.mode === 'stability';
    setXray(state.xray);
    setCut(state.mode === 'stability');

    // --- steel cube
    cube.visible = state.mode === 'steel';
    ghost.visible = state.mode === 'weigh';
    overlay.visible = pressure.visible = state.mode === 'pressure' || state.mode === 'stability';
    syncOccluders();

    // --- displaced-water ghost: glow in place, rise beside, hold, sink back
    if (state.mode === 'weigh') {
      const up = win(u, 0.12, 0.38) * (1 - win(u, 0.74, 0.92));
      const vis = u > 0.04 && u < 0.96;
      ghost.visible = vis;
      ghostMat.opacity = 0.55 * win(u, 0.04, 0.12) * (1 - win(u, 0.9, 0.96));
      ghost.position.set(0, keelY + up * GHOST_LIFT, 0);
      ghost.quaternion.copy(ship.quaternion).slerp(new THREE.Quaternion(), up);
      weighWater.element.style.visibility = up > 0.6 ? '' : 'hidden';
    } else {
      ghost.visible = false;
    }

    // --- section overlay (pressure + stability)
    const showOverlay = state.mode === 'pressure' || state.mode === 'stability';
    outline.visible = showOverlay;
    overlay.visible = showOverlay;
    pressure.visible = state.mode === 'pressure';
    if (showOverlay) {
      const sec = hs ?? heeledSection(0, draft);
      const shape = new THREE.Shape(sec.sub.map(([z, y]) => new THREE.Vector2(z, y)));
      fill.geometry.dispose();
      const fg = new THREE.ShapeGeometry(shape);
      fg.rotateY(-Math.PI / 2); // (z, y) shape-plane → world x = 0 plane, +z preserved
      fill.geometry = fg;
      fill.position.set(0, keelY, 0);
      const bW = new THREE.Vector3(0, keelY + sec.by, sec.bz);
      const kg = state.mode === 'stability' ? KG_LIGHT : 0.36 * DEPTH + 0.06;
      const gW = new THREE.Vector3(0, kg, 0).applyQuaternion(ship.quaternion).add(ship.position);
      bDot.position.copy(bW);
      gDot.position.copy(gW);
      // arrows: buoyancy up from B, weight down from G
      const lenB = 0.42;
      buoyArrow.position.set(bW.x, bW.y + lenB, bW.z);
      buoyArrow.userData.setLength(lenB);
      weightArrow.position.set(gW.x, gW.y - lenB, gW.z);
      weightArrow.userData.setLength(lenB);
      gDot.visible = weightArrow.visible = lever.visible = state.mode === 'stability';
      const lp = lever.geometry.attributes.position;
      lp.setXYZ(0, gW.x, gW.y, gW.z);
      lp.setXYZ(1, bW.x, gW.y, bW.z);
      lp.needsUpdate = true;
      // pressure arrow lengths ∝ depth below the waterline, breathing gently
      const breathe = 0.92 + 0.08 * Math.sin(TAU * 2 * u);
      for (const a of pArrows) {
        const depth = Math.max(0, draft - a.userData.depthY);
        a.userData.setLength((0.02 + depth * 1.25) * breathe);
        a.visible = a.userData.depthY < draft;
      }
    }
  }

  let labelsOn = false;
  function setLabels(mode) {
    labelsOn = mode;
    labels.setLabels(mode);
    apply();
  }

  // stage needs local clipping? no — kept for symmetry with other explainers
  void stage;

  apply();

  return {
    group,
    state,
    parts: { ship, sea, containers, prop, ghost, cube, interior, overlay, pressure },
    hydro: { T_LIGHT, T_LOADED, draftFor, volumeAt, S },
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
