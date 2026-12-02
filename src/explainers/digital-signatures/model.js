import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, tubeAlong } from '../../framework/geometry.js';
import { clamp01, smooth, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// How digital signatures and certificates work, staged as a signing bench.
// Bytes are not physical, so every number in the story is a PLATE of tiles,
// one tile per byte, drawn to scale (the blockchain header precedent): each
// tile's height and brightness come from its byte value.
//
// Reference facts (SEC 1 / FIPS 186-5 for ECDSA P-256; FIPS 180-4 for SHA-256;
// CA/B Forum Baseline Requirements + ballot SC-081; CCADB, Oct 2026):
//  - SHA-256 turns any input into a 32-byte digest. Change one input bit and
//    about half of the 256 output bits flip — every byte looks re-rolled.
//  - ECDSA P-256: private key 32 bytes; public key the curve point (X, Y),
//    64 bytes raw (65 with the 0x04 prefix), computed FROM the private key
//    and infeasible to reverse; signature (r, s), 64 bytes, made from the
//    digest + private key. Verification takes public key + digest +
//    signature and returns true/false — nothing is "decrypted".
//  - A certificate binds a subject name and validity dates to a public key
//    and carries the ISSUER's signature over all of it. Typical web chain:
//    site (leaf) <- intermediate <- root; the root is self-signed and is
//    trusted only because it ships in the device's root store.
//  - Firefox's root store (Mozilla/NSS): 169 included root certificates.
//  - TLS certificate lifetime capped at 200 days since 15 Mar 2026 (100 in
//    2027, 47 in 2029). CA signing keys must live in hardware security
//    modules; root keys are kept offline.
// Disclosed illustrations: byte values are seeded noise, not real SHA-256 /
// ECDSA output; the green/red lamps stand in for "whoever is checking".
//
// Proportions (one bench scale, ~1 unit = 20 cm):
//  - document 1.1 x 1.5 (A4-ish 1:1.36), holder base 1.3 x 0.16 x 0.66
//  - 1U-style HSM 1.5 x 0.38 x 1.0; SHA-256 block 0.72 x 0.62 x 0.62
//  - tile pitch 0.05: digest / private key 8 x 4 (0.45 wide), signature /
//    public key 16 x 4 (0.85 wide) — the 2:1 width ratio IS the byte ratio
//  - certificate card 1.4 x 0.9; phone 0.74 x 1.5; root grid 13 x 13 = 169

const ACCENT = 0xa98bff; // signatures
const DIGEST_C = 0x5ee0ff; // fingerprints
const PRIV_C = 0xffc04d; // private key
const PUB_C = 0x78b0ff; // public keys
const OK_C = 0x3ddc84;
const BAD_C = 0xff5c5c;
const AMBER_C = 0xffb347;

const TOP = 0.22; // plinth top
const PITCH = 0.05;
const TILE = 0.04;

const HOLD_H = 0.16;
const DOC_W = 1.1;
const DOC_H = 1.5;
const DOC_T = 0.045;
const DOC_LEAN = 0.12;
const A_X = 0;
const B_X = 1.75;
const ROW_Z = 0.3;
const DOCK = { x: -0.1, y: HOLD_H + 0.135, z: 0.17, rot: -0.55 };
const LAMP = { x: 0.5, y: HOLD_H + 0.03, z: 0.17 };

const HASH_X = 1.7;
const HSM = { x: -2.1, z: 0.25, w: 1.5, h: 0.36, d: 1.0 };

const CX = 0.25;
const CZ = 0.1;
const CARD_W = 1.4;
const CARD_H = 0.9;
const CARD_Y = [0.95, 2.0, 3.05];
const CARD_TILT = -0.05;
const KEY_ROW = 0.02;
const SIG_ROW = -0.28;
const PLATE_X = 0.24;
const PLATE_Z = 0.0475;

const PX = 2.75;
const GRID_N = 13;
const GRID_Y = 2.72;
const GRID_Z = -0.3;
const G_PX = 0.135;
const G_PY = 0.094;
const MATCH = { row: 3, col: 1 };

const AMOUNTS = [
  { text: '1,200.00', changed: -1 },
  { text: '1,201.00', changed: 4 },
  { text: '9,200.00', changed: 0 },
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const bytes = (seed, n) => {
  const r = mulberry32(Math.imul(seed, 2654435761));
  return Array.from({ length: n }, () => Math.floor(r() * 256));
};

const BYTES = {
  dig: [bytes(1200, 32), bytes(1201, 32), bytes(9200, 32)],
  priv: bytes(77, 32),
  pub: bytes(78, 64),
  sigA: bytes(4471, 64),
  intKey: bytes(5101, 64),
  rootKey: bytes(6101, 64),
  leafSig: bytes(5102, 64),
  intSig: bytes(6102, 64),
  rootSig: bytes(6103, 64),
};

const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------------------
// canvas-textured face — rewritten only when its key changes
// ---------------------------------------------------------------------------
function canvasFace(w, h, px, draw, { glow = 0, rough = 0.8 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = Math.max(2, Math.round((px * h) / w));
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    roughness: rough,
    metalness: 0,
  });
  if (glow) {
    mat.emissiveMap = tex;
    mat.emissive = new THREE.Color(0xffffff);
    mat.emissiveIntensity = glow;
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  let last;
  function redraw(...args) {
    const key = args.join('|');
    if (key === last) return;
    last = key;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    draw(ctx, canvas.width, canvas.height, ...args);
    tex.needsUpdate = true;
  }
  return { mesh, mat, redraw };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const SANS = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, Consolas, "Courier New", monospace';

// ---------------------------------------------------------------------------
// a byte plate: one tile per byte on a dark backing with a coloured rim
// ---------------------------------------------------------------------------
const tileGeo = new RoundedBoxGeometry(TILE, TILE, 0.04, 1, 0.006);
const plateBack = materials.polymer(0x14161b);
plateBack.roughness = 0.5;
plateBack.clearcoat = 0;

function bytePlate(cols, rows, color, { glow = 0.3 } = {}) {
  const group = new THREE.Group();
  const w = cols * PITCH + 0.05;
  const h = rows * PITCH + 0.05;
  const back = beveledBox(w, h, 0.03, plateBack, 0.01);
  back.position.z = -0.015;
  group.add(back);
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.4,
    emissive: color,
    emissiveIntensity: 0.55,
  });
  const rim = beveledBox(w + 0.026, h + 0.026, 0.016, rimMat, 0.008);
  rim.position.z = -0.02;
  group.add(rim);
  const tileMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.05,
    emissive: color,
    emissiveIntensity: glow,
  });
  const n = cols * rows;
  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, n);
  tiles.frustumCulled = false;
  tiles.castShadow = true;
  group.add(tiles);
  const base = new THREE.Color(color);
  const col = new THREE.Color();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const xy = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) xy.push([(c - (cols - 1) / 2) * PITCH, ((rows - 1) / 2 - r) * PITCH]);
  }
  let lastKey = '';
  // A -> B blends tile by tile in reading order (a staggered re-roll), and
  // `grow` raises the tiles from flat the same way (a signature printing).
  function set(A, B = A, mix = 0, grow = 1) {
    const key = `${A === B ? 0 : 1}${mix.toFixed(3)}${grow.toFixed(3)}`;
    if (key === lastKey && set.A === A && set.B === B) return;
    lastKey = key;
    set.A = A;
    set.B = B;
    const S = 0.6;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const mi = smooth(clamp01(mix * (1 + S) - S * f));
      const gi = smooth(clamp01(grow * (1 + S) - S * f));
      const v = lerp(A[i], B[i], mi) / 255;
      const hh = Math.max(0.0004, (0.008 + 0.032 * v) * gi);
      p.set(xy[i][0], xy[i][1], hh / 2);
      sc.set(gi > 0.001 ? 1 : 0.001, gi > 0.001 ? 1 : 0.001, hh / 0.04);
      m4.compose(p, q, sc);
      tiles.setMatrixAt(i, m4);
      col.copy(base).multiplyScalar(0.22 + 0.85 * v);
      tiles.setColorAt(i, col);
    }
    tiles.instanceMatrix.needsUpdate = true;
    tiles.instanceColor.needsUpdate = true;
  }
  function setGlow(k) {
    tileMat.emissiveIntensity = glow + k;
    rimMat.emissiveIntensity = 0.55 + k * 0.8;
  }
  return { group, set, setGlow, w, h, n };
}

// ---------------------------------------------------------------------------
// drawn faces
// ---------------------------------------------------------------------------
function drawDoc(ctx, W, H, d, amountIdx) {
  const pad = W * 0.09;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#1d2129';
  ctx.font = `700 ${Math.round(W * 0.066)}px ${SANS}`;
  ctx.fillText('PAYMENT ORDER', pad, H * 0.075);
  ctx.fillStyle = '#7d838e';
  ctx.font = `500 ${Math.round(W * 0.034)}px ${SANS}`;
  ctx.fillText(`No. ${d.no} · 24 Oct 2026`, pad, H * 0.118);
  ctx.fillStyle = '#c9ccd2';
  ctx.fillRect(pad, H * 0.142, W - pad * 2, 2);
  const row = (label, value, y) => {
    ctx.fillStyle = '#868c96';
    ctx.font = `500 ${Math.round(W * 0.034)}px ${SANS}`;
    ctx.fillText(label, pad, y);
    ctx.fillStyle = '#1d2129';
    ctx.font = `600 ${Math.round(W * 0.046)}px ${SANS}`;
    ctx.fillText(value, W * 0.33, y);
  };
  row('From', d.from, H * 0.208);
  row('Pay to', d.to, H * 0.272);
  ctx.fillStyle = '#868c96';
  ctx.font = `500 ${Math.round(W * 0.034)}px ${SANS}`;
  ctx.fillText('Amount', pad, H * 0.368);
  const am = d.amounts[amountIdx] ?? d.amounts[0];
  ctx.font = `700 ${Math.round(W * 0.086)}px ${MONO}`;
  let x = W * 0.33;
  const y = H * 0.372;
  for (let i = 0; i < am.text.length; i++) {
    const ch = am.text[i];
    const cw = ctx.measureText(ch).width;
    if (i === am.changed) {
      ctx.fillStyle = 'rgba(224, 72, 72, 0.18)';
      roundRect(ctx, x - 3, y - W * 0.078, cw + 6, W * 0.098, 6);
      ctx.fill();
      ctx.fillStyle = '#d23b3b';
    } else ctx.fillStyle = '#1d2129';
    ctx.fillText(ch, x, y);
    x += cw;
  }
  ctx.fillStyle = '#c9ccd2';
  ctx.fillRect(pad, H * 0.41, W - pad * 2, 2);
  const widths = [0.82, 0.76, 0.8, 0.58, 0.79, 0.72, 0.45];
  ctx.fillStyle = '#d7d9de';
  widths.forEach((f, i) => {
    roundRect(ctx, pad, H * (0.455 + i * 0.045), (W - pad * 2) * f, H * 0.016, 4);
    ctx.fill();
  });
  ctx.fillStyle = '#868c96';
  ctx.font = `500 ${Math.round(W * 0.032)}px ${SANS}`;
  ctx.fillText(`Authorised by ${d.from}`, pad, H * 0.8);
}

const DOC_A = { no: 4471, from: 'Harbor & Pine Ltd', to: 'J. Moreno', amounts: AMOUNTS };
const DOC_B = {
  no: 4472,
  from: 'Harbor & Pine Ltd',
  to: 'K. Ito',
  amounts: [{ text: '75.00', changed: -1 }],
};

function drawCard(ctx, W, H, c, keySlot, sigSlot) {
  const u = W / CARD_W; // px per unit
  const fx = (x) => (x + CARD_W / 2) * u;
  const fy = (y) => (CARD_H / 2 - y) * u;
  ctx.fillStyle = c.band;
  roundRect(ctx, fx(-0.68), fy(0.44), 1.36 * u, 0.12 * u, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.round(0.055 * u)}px ${SANS}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(c.kind, fx(-0.63), fy(0.38));
  ctx.fillStyle = '#1b1e25';
  ctx.font = `700 ${Math.round(0.082 * u)}px ${SANS}`;
  ctx.fillText(c.name, fx(-0.64), fy(0.245));
  ctx.fillStyle = '#6c727d';
  ctx.font = `500 ${Math.round(0.037 * u)}px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(c.valid, fx(0.665), fy(0.245));
  ctx.textAlign = 'left';
  const lab = (top, sub, y) => {
    ctx.fillStyle = '#8a909a';
    ctx.font = `700 ${Math.round(0.036 * u)}px ${SANS}`;
    ctx.fillText(top, fx(-0.64), fy(y + 0.045));
    ctx.fillStyle = '#2a2e36';
    ctx.font = `600 ${Math.round(0.04 * u)}px ${SANS}`;
    ctx.fillText(sub, fx(-0.64), fy(y - 0.02));
  };
  lab('PUBLIC KEY', 'ECDSA P-256', KEY_ROW);
  lab('SIGNED BY', c.signer, SIG_ROW);
  const slot = (y) => {
    ctx.strokeStyle = '#a9aeb7';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    roundRect(ctx, fx(PLATE_X - 0.425), fy(y + 0.125), 0.85 * u, 0.25 * u, 8);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  if (keySlot) slot(KEY_ROW);
  if (sigSlot) slot(SIG_ROW);
}

function drawPhone(ctx, W, H, mode) {
  ctx.fillStyle = '#121419';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#c9ced8';
  ctx.font = `600 ${Math.round(W * 0.045)}px ${SANS}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('9:41', W * 0.08, H * 0.035);
  // URL bar
  ctx.fillStyle = '#262a32';
  roundRect(ctx, W * 0.06, H * 0.07, W * 0.88, H * 0.06, H * 0.03);
  ctx.fill();
  const ly = H * 0.1;
  const lx = W * 0.14;
  if (mode === 2) {
    ctx.strokeStyle = '#e8ecf3';
    ctx.lineWidth = W * 0.012;
    ctx.beginPath();
    ctx.arc(lx, ly - W * 0.012, W * 0.022, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#e8ecf3';
    roundRect(ctx, lx - W * 0.035, ly - W * 0.014, W * 0.07, W * 0.05, 3);
    ctx.fill();
  } else if (mode === 1) {
    ctx.strokeStyle = '#6b717c';
    ctx.lineWidth = W * 0.01;
    ctx.beginPath();
    ctx.arc(lx, ly, W * 0.026, 0.3, Math.PI * 1.6);
    ctx.stroke();
  }
  ctx.fillStyle = '#e8ecf3';
  ctx.font = `600 ${Math.round(W * 0.055)}px ${SANS}`;
  ctx.fillText('shop.example', W * 0.22, ly);
  ctx.fillStyle = mode === 2 ? '#3ddc84' : '#7c828d';
  ctx.font = `500 ${Math.round(W * 0.04)}px ${SANS}`;
  ctx.fillText(mode === 2 ? 'Connection is secure' : 'Checking certificate…', W * 0.08, H * 0.16);
  // the page
  const g = ctx.createLinearGradient(0, H * 0.19, W, H * 0.42);
  g.addColorStop(0, mode === 2 ? '#5b4bb0' : '#2b2d36');
  g.addColorStop(1, mode === 2 ? '#2b6aa8' : '#24262e');
  ctx.fillStyle = g;
  roundRect(ctx, W * 0.06, H * 0.19, W * 0.88, H * 0.22, 12);
  ctx.fill();
  const cx = W / 2;
  const cy = H * 0.28;
  if (mode === 2) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = W * 0.045;
    ctx.beginPath();
    ctx.arc(cx, cy - W * 0.06, W * 0.085, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, cx - W * 0.14, cy - W * 0.07, W * 0.28, W * 0.21, 10);
    ctx.fill();
    ctx.fillStyle = '#5b4bb0';
    ctx.beginPath();
    ctx.arc(cx, cy + W * 0.02, W * 0.028, 0, TAU);
    ctx.fill();
    ctx.fillRect(cx - W * 0.012, cy + W * 0.02, W * 0.024, W * 0.06);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(W * 0.052)}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('Verified · secure', cx, H * 0.385);
    ctx.textAlign = 'left';
  } else {
    ctx.strokeStyle = '#5d636e';
    ctx.lineWidth = W * 0.03;
    ctx.beginPath();
    ctx.arc(cx, cy, W * 0.1, 0.4, Math.PI * 1.7);
    ctx.stroke();
    ctx.fillStyle = '#7c828d';
    ctx.font = `600 ${Math.round(W * 0.048)}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('Checking…', cx, H * 0.385);
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = mode === 2 ? '#dfe3ea' : '#3a3d46';
  roundRect(ctx, W * 0.06, H * 0.44, W * 0.6, H * 0.022, 6);
  ctx.fill();
  roundRect(ctx, W * 0.06, H * 0.48, W * 0.42, H * 0.016, 5);
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    const x = W * (0.06 + (i % 2) * 0.46);
    const y = H * (0.53 + Math.floor(i / 2) * 0.2);
    ctx.fillStyle = mode === 2 ? '#2a2e37' : '#1d1f25';
    roundRect(ctx, x, y, W * 0.42, H * 0.17, 10);
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------
export function buildDigitalSignatures({ scene }) {
  const group = new THREE.Group();
  scene.add(group);
  const labels = calloutSets(['hook', 'hash', 'sign', 'verify', 'cert', 'chain', 'store', 'run']);

  const plinth = studioPlinth({ w: 8.0, h: TOP, d: 3.6, color: 0x17191d });
  plinth.position.x = 0.3;
  group.add(plinth);

  const holderMat = materials.aluminum(0x4a5059);
  holderMat.roughness = 0.62;
  const darkMat = materials.polymer(0x0d0e11);
  darkMat.clearcoat = 0;
  const paperMat = materials.polymer(0xeeebe4);
  paperMat.roughness = 0.86;
  paperMat.clearcoat = 0;
  const cardMat = materials.polymer(0xf1eee7);
  cardMat.roughness = 0.8;
  cardMat.clearcoat = 0.05;

  const cOK = new THREE.Color(OK_C);
  const cBAD = new THREE.Color(BAD_C);
  const cAMB = new THREE.Color(AMBER_C);
  const _c = new THREE.Color();
  const _t = new THREE.Color();

  function makeLamp(parent, x, y, z, r = 0.05, facing = 'up') {
    const mat = new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 0.25, emissive: 0x000000, emissiveIntensity: 2.2 });
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.45, r * 1.5, r * 0.4, 28), holderMat);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12, 0, TAU, 0, Math.PI / 2), mat);
    dome.scale.y = 0.6;
    const g = new THREE.Group();
    g.add(bezel, dome);
    dome.position.y = r * 0.2;
    bezel.position.y = 0;
    if (facing === 'front') g.rotation.x = Math.PI / 2;
    g.position.set(x, y, z);
    parent.add(g);
    return { g, mat, dome, strips: [] };
  }
  function setLamp(L, ok = 0, bad = 0, amber = 0) {
    _c.copy(cOK).multiplyScalar(ok);
    _c.add(_t.copy(cBAD).multiplyScalar(bad));
    _c.add(_t.copy(cAMB).multiplyScalar(amber));
    L.mat.emissive.copy(_c);
    for (const s of L.strips) s.emissive.copy(_c);
  }

  // -------------------------------------------------------------------------
  // document holders
  // -------------------------------------------------------------------------
  function documentHolder(x, doc) {
    const g = new THREE.Group();
    g.position.set(x, TOP, ROW_Z);
    group.add(g);
    const base = beveledBox(1.3, HOLD_H, 0.66, holderMat, 0.035);
    base.position.y = HOLD_H / 2;
    base.receiveShadow = true;
    g.add(base);
    const groove = beveledBox(1.18, 0.04, 0.05, holderMat, 0.012);
    groove.position.set(0, HOLD_H + 0.02, -0.06);
    g.add(groove);
    const lip = beveledBox(1.0, 0.05, 0.05, holderMat, 0.012);
    lip.position.set(DOCK.x, HOLD_H + 0.025, 0.25);
    g.add(lip);
    const docG = new THREE.Group();
    docG.position.set(0, HOLD_H, -0.12);
    docG.rotation.x = -DOC_LEAN;
    g.add(docG);
    const slab = beveledBox(DOC_W, DOC_H, DOC_T, paperMat, 0.012);
    slab.position.y = DOC_H / 2;
    slab.receiveShadow = true;
    docG.add(slab);
    const face = canvasFace(DOC_W - 0.08, DOC_H - 0.08, 600, (ctx, W, H, a) => drawDoc(ctx, W, H, doc, a));
    face.mesh.position.set(0, DOC_H / 2, DOC_T / 2 + 0.0015);
    face.redraw(0);
    docG.add(face.mesh);
    const support = beveledBox(0.8, 0.95, 0.035, holderMat, 0.012);
    support.position.set(0, HOLD_H, -0.12 - DOC_T / 2 - 0.02);
    support.rotation.x = -DOC_LEAN;
    support.geometry.translate(0, 0.475, 0);
    g.add(support);
    const lamp = makeLamp(g, LAMP.x, HOLD_H + 0.008, LAMP.z, 0.055);
    const stripMat = new THREE.MeshStandardMaterial({ color: 0x1a1c21, roughness: 0.3, emissive: 0x000000, emissiveIntensity: 2.0 });
    const strip = beveledBox(1.0, 0.024, 0.01, stripMat, 0.004);
    strip.position.set(0, HOLD_H * 0.5, 0.333);
    g.add(strip);
    lamp.strips.push(stripMat);
    const dockPos = new THREE.Vector3(x + DOCK.x, TOP + DOCK.y, ROW_Z + DOCK.z);
    return { g, docG, face, lamp, dockPos };
  }
  const holdA = documentHolder(A_X, DOC_A);
  const holdB = documentHolder(B_X, DOC_B);
  const amountAnchor = new THREE.Object3D();
  amountAnchor.position.set(0.15, 0.935, DOC_T / 2 + 0.003);
  holdA.docG.add(amountAnchor);

  // -------------------------------------------------------------------------
  // SHA-256 block
  // -------------------------------------------------------------------------
  const hashG = new THREE.Group();
  hashG.position.set(HASH_X, TOP, ROW_Z);
  group.add(hashG);
  const hashMat = materials.paintedMetal(0xc3c8cf);
  hashMat.clearcoat = 0.2;
  hashMat.clearcoatRoughness = 0.4;
  hashMat.roughness = 0.55;
  const hashFoot = beveledBox(0.8, 0.03, 0.7, holderMat, 0.01);
  hashFoot.position.y = 0.015;
  hashG.add(hashFoot);
  const hashBody = beveledBox(0.72, 0.62, 0.62, hashMat, 0.045);
  hashBody.position.y = 0.34;
  hashG.add(hashBody);
  const intake = beveledBox(0.02, 0.34, 0.42, darkMat, 0.006);
  intake.position.set(-0.357, 0.36, 0);
  hashG.add(intake);
  const intakeGlowMat = new THREE.MeshStandardMaterial({ color: 0x0a0c10, emissive: DIGEST_C, emissiveIntensity: 0.25 });
  const intakeGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.26), intakeGlowMat);
  intakeGlow.rotation.y = -Math.PI / 2;
  intakeGlow.position.set(-0.368, 0.36, 0);
  hashG.add(intakeGlow);
  const outlet = beveledBox(0.54, 0.012, 0.16, darkMat, 0.004);
  outlet.position.set(0, 0.652, 0);
  hashG.add(outlet);
  const hashFace = canvasFace(0.6, 0.3, 512, (ctx, W, H) => {
    ctx.fillStyle = '#262a31';
    ctx.font = `700 ${Math.round(H * 0.36)}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SHA-256', W / 2, H * 0.38);
    ctx.fillStyle = '#4b515b';
    ctx.font = `500 ${Math.round(H * 0.13)}px ${SANS}`;
    ctx.fillText('any input → 32 bytes', W / 2, H * 0.74);
  }, { rough: 0.6 });
  hashFace.redraw();
  hashFace.mesh.position.set(0, 0.38, 0.312);
  hashG.add(hashFace.mesh);
  for (const [bx, by] of [[-0.3, 0.08], [0.3, 0.08], [-0.3, 0.6], [0.3, 0.6]]) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.01, 16), holderMat);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(bx, by, 0.312);
    hashG.add(bolt);
  }
  const intakePos = new THREE.Vector3(HASH_X - 0.37, TOP + 0.36, ROW_Z);

  // -------------------------------------------------------------------------
  // hardware security module (1U network HSM, lid off on reveal)
  // -------------------------------------------------------------------------
  const hsm = new THREE.Group();
  hsm.position.set(HSM.x, TOP + 0.02, HSM.z);
  group.add(hsm);
  const hsmMat = materials.paintedMetal(0x2b2e35);
  hsmMat.clearcoat = 0.25;
  hsmMat.clearcoatRoughness = 0.4;
  hsmMat.roughness = 0.5;
  const rubber = materials.rubber();
  for (const [fx, fz] of [[-0.62, -0.4], [0.62, -0.4], [-0.62, 0.4], [0.62, 0.4]]) {
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 20), rubber);
    foot.position.set(fx, -0.01, fz);
    hsm.add(foot);
  }
  const WALL_H = HSM.h - 0.04;
  const floor = beveledBox(HSM.w, 0.04, HSM.d, hsmMat, 0.012);
  floor.position.y = 0.02;
  hsm.add(floor);
  const wallF = beveledBox(HSM.w, WALL_H, 0.04, hsmMat, 0.012);
  wallF.position.set(0, 0.04 + WALL_H / 2, HSM.d / 2 - 0.02);
  const wallB = wallF.clone();
  wallB.position.z = -HSM.d / 2 + 0.02;
  const wallL = beveledBox(0.04, WALL_H, HSM.d - 0.08, hsmMat, 0.012);
  wallL.position.set(-HSM.w / 2 + 0.02, 0.04 + WALL_H / 2, 0);
  const wallR = wallL.clone();
  wallR.position.x = HSM.w / 2 - 0.02;
  hsm.add(wallF, wallB, wallL, wallR);
  const lid = new THREE.Group();
  const lidSlab = beveledBox(HSM.w + 0.02, 0.045, HSM.d + 0.02, hsmMat, 0.014);
  lidSlab.position.y = HSM.h + 0.0225;
  lid.add(lidSlab);
  const seal = canvasFace(0.36, 0.12, 256, (ctx, W, H) => {
    ctx.fillStyle = '#c9ced6';
    roundRect(ctx, 2, 2, W - 4, H - 4, 8);
    ctx.fill();
    ctx.fillStyle = '#3a3f48';
    ctx.font = `700 ${Math.round(H * 0.3)}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TAMPER EVIDENT', W / 2, H * 0.38);
    ctx.font = `500 ${Math.round(H * 0.2)}px ${SANS}`;
    ctx.fillText('VOID IF OPENED', W / 2, H * 0.72);
  }, { rough: 0.5 });
  seal.redraw();
  seal.mesh.rotation.x = -Math.PI / 2;
  seal.mesh.position.set(0.42, HSM.h + 0.046, 0.3);
  lid.add(seal.mesh);
  for (let i = 0; i < 7; i++) {
    const v = beveledBox(0.5, 0.004, 0.022, darkMat, 0.002);
    v.position.set(-0.35, HSM.h + 0.046, -0.36 + i * 0.05);
    lid.add(v);
  }
  hsm.add(lid);
  // front panel
  const fz = HSM.d / 2 + 0.001;
  const bezel = beveledBox(0.5, 0.15, 0.012, darkMat, 0.004);
  bezel.position.set(-0.33, 0.2, fz);
  hsm.add(bezel);
  const display = canvasFace(0.44, 0.1, 320, (ctx, W, H, mode) => {
    ctx.fillStyle = '#071510';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = mode ? '#ffd27a' : '#5ef0b0';
    ctx.font = `600 ${Math.round(H * 0.42)}px ${MONO}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(mode ? 'KEY 01  SIGNING' : 'KEY 01  LOCKED', W * 0.05, H * 0.52);
  }, { glow: 0.9, rough: 0.3 });
  display.redraw(0);
  display.mat.transparent = false;
  display.mat.depthWrite = true;
  display.mesh.position.set(-0.33, 0.2, fz + 0.007);
  hsm.add(display.mesh);
  const ledMats = [OK_C, AMBER_C].map(
    (c) => new THREE.MeshStandardMaterial({ color: 0x15171b, emissive: c, emissiveIntensity: 1.2 }),
  );
  ledMats.forEach((m, i) => {
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 8), m);
    led.position.set(0.02 + i * 0.07, 0.24, fz + 0.006);
    hsm.add(led);
  });
  for (let i = 0; i < 9; i++) {
    const v = beveledBox(0.018, 0.17, 0.006, darkMat, 0.003);
    v.position.set(0.28 + i * 0.04, 0.2, fz + 0.002);
    hsm.add(v);
  }
  for (const s of [-1, 1]) {
    const ear = beveledBox(0.08, WALL_H, 0.014, hsmMat, 0.004);
    ear.position.set(s * (HSM.w / 2 + 0.04), 0.04 + WALL_H / 2, HSM.d / 2 - 0.007);
    hsm.add(ear);
    for (const hy of [0.1, 0.27]) {
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.016, 12), darkMat);
      hole.rotation.x = Math.PI / 2;
      hole.position.set(s * (HSM.w / 2 + 0.04), hy, HSM.d / 2 - 0.004);
      hsm.add(hole);
    }
  }
  // interior
  const pcbMat = materials.polymer(0x163a2c);
  pcbMat.roughness = 0.6;
  const pcb = beveledBox(HSM.w - 0.14, 0.016, HSM.d - 0.14, pcbMat, 0.004);
  pcb.position.y = 0.048;
  hsm.add(pcb);
  const chipMat = materials.polymer(0x111215);
  chipMat.roughness = 0.45;
  const CHIP = { x: 0.2, z: 0.02, y: 0.081 };
  const chip = beveledBox(0.56, 0.05, 0.4, chipMat, 0.01);
  chip.position.set(CHIP.x, CHIP.y, CHIP.z);
  hsm.add(chip);
  const goldMat = materials.aluminum(0xd9b25a);
  goldMat.roughness = 0.4;
  goldMat.metalness = 0.6;
  const pins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.018, 0.008, 0.04), goldMat, 36);
  {
    const m4 = new THREE.Matrix4();
    let k = 0;
    for (let i = 0; i < 11; i++) {
      for (const s of [-1, 1]) {
        m4.makeTranslation(CHIP.x - 0.25 + i * 0.05, 0.06, CHIP.z + s * 0.215);
        pins.setMatrixAt(k++, m4);
      }
    }
    for (let i = 0; i < 7; i++) {
      for (const s of [-1, 1]) {
        m4.makeRotationY(Math.PI / 2).setPosition(CHIP.x + s * 0.295, 0.06, CHIP.z - 0.15 + i * 0.05);
        pins.setMatrixAt(k++, m4);
      }
    }
  }
  hsm.add(pins);
  const alu = materials.aluminum(0x9aa1aa);
  alu.roughness = 0.55;
  alu.metalness = 0.5;
  for (let i = 0; i < 6; i++) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.09, 18), alu);
    cap.position.set(-0.6 + (i % 3) * 0.08, 0.1, -0.33 + Math.floor(i / 3) * 0.08);
    hsm.add(cap);
  }
  const psu = beveledBox(0.34, 0.15, 0.36, alu, 0.012);
  psu.position.set(-0.48, 0.13, 0.16);
  hsm.add(psu);
  const fanFrame = beveledBox(0.26, 0.05, 0.26, darkMat, 0.01);
  fanFrame.position.set(-0.08, 0.08, -0.3);
  hsm.add(fanFrame);
  const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 7), materials.polymer(0x2c3038));
  fan.position.set(-0.08, 0.108, -0.3);
  hsm.add(fan);
  for (let i = 0; i < 4; i++) {
    const ram = beveledBox(0.1, 0.02, 0.07, chipMat, 0.004);
    ram.position.set(0.6 - 0.0, 0.066, -0.32 + i * 0.1);
    hsm.add(ram);
  }
  const privPlate = bytePlate(8, 4, PRIV_C, { glow: 0.45 });
  privPlate.set(BYTES.priv);
  privPlate.group.rotation.x = -Math.PI / 2;
  privPlate.group.position.set(CHIP.x, CHIP.y + 0.025 + 0.032, CHIP.z);
  hsm.add(privPlate.group);
  const chipWorld = new THREE.Vector3(HSM.x + CHIP.x, TOP + 0.02 + CHIP.y + 0.1, HSM.z + CHIP.z);
  const aboveChip = new THREE.Vector3(chipWorld.x, TOP + 0.85, chipWorld.z + 0.05);

  // public key: computed from the private key, then published — hovers above
  const PUB_HOVER = new THREE.Vector3(HSM.x, TOP + 1.02, HSM.z - 0.28);
  const pubPlate = bytePlate(16, 4, PUB_C, { glow: 0.35 });
  pubPlate.set(BYTES.pub);
  group.add(pubPlate.group);
  const deriveMat = new THREE.MeshStandardMaterial({
    color: 0x101216,
    emissive: PUB_C,
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const derive = tubeAlong(
    [
      [chipWorld.x, chipWorld.y + 0.02, chipWorld.z - 0.05],
      [chipWorld.x - 0.04, TOP + 0.6, chipWorld.z - 0.2],
      [PUB_HOVER.x + 0.2, PUB_HOVER.y - 0.14, PUB_HOVER.z],
    ],
    0.006,
    deriveMat,
    { tubularSegments: 40, radialSegments: 6 },
  );
  derive.castShadow = false;
  group.add(derive);

  // -------------------------------------------------------------------------
  // the moving plates of the signing bench
  // -------------------------------------------------------------------------
  const digPlate = bytePlate(8, 4, DIGEST_C, { glow: 0.4 });
  group.add(digPlate.group);
  const DIG_HOVER = new THREE.Vector3(HASH_X, TOP + 0.92, ROW_Z);
  const sigPlate = bytePlate(16, 4, ACCENT, { glow: 0.4 });
  sigPlate.set(BYTES.sigA);
  group.add(sigPlate.group);
  const copyPlate = bytePlate(16, 4, ACCENT, { glow: 0.4 });
  copyPlate.set(BYTES.sigA);
  group.add(copyPlate.group);

  // flow: the document's contents streaming into the SHA-256 intake
  const FLOW_N = 15;
  const flowMat = new THREE.MeshStandardMaterial({ color: 0x0b1a20, emissive: DIGEST_C, emissiveIntensity: 2.0 });
  const flow = new THREE.InstancedMesh(new THREE.BoxGeometry(0.032, 0.032, 0.032), flowMat, FLOW_N);
  flow.frustumCulled = false;
  group.add(flow);
  group.updateMatrixWorld(true);
  const flowPaths = [];
  {
    const r = mulberry32(99);
    for (let i = 0; i < FLOW_N; i++) {
      const a = new THREE.Vector3((r() - 0.3) * 0.8, 0.45 + r() * 0.9, DOC_T / 2 + 0.03);
      holdA.docG.localToWorld(a);
      const c = new THREE.Vector3(lerp(a.x, intakePos.x, 0.55), lerp(a.y, intakePos.y, 0.4) + 0.12, ROW_Z + 0.55);
      flowPaths.push({ curve: new THREE.QuadraticBezierCurve3(a, c, intakePos.clone()), off: (i * 0.6180339) % 1 });
    }
  }

  // verification beams: public key, signature and fresh fingerprint -> lamp
  const lampWorld = new THREE.Vector3(A_X + LAMP.x, TOP + LAMP.y + 0.02, ROW_Z + LAMP.z);
  const sigRightEnd = holdA.dockPos.clone().add(new THREE.Vector3(0.44, 0, 0));
  function beam(from, ctrl, color) {
    const curve = new THREE.QuadraticBezierCurve3(from, ctrl, lampWorld);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x101216,
      emissive: color,
      emissiveIntensity: 1.1,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.007, 8, false), mat);
    group.add(tube);
    const beadMat = new THREE.MeshStandardMaterial({ color: 0x101216, emissive: color, emissiveIntensity: 2.4 });
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 10), beadMat);
    group.add(bead);
    return { curve, tube, bead, mat };
  }
  const beams = [
    beam(new THREE.Vector3(PUB_HOVER.x + 0.44, PUB_HOVER.y, PUB_HOVER.z), new THREE.Vector3(-0.7, 1.0, 0.95), PUB_C),
    beam(new THREE.Vector3(DIG_HOVER.x - 0.24, DIG_HOVER.y - 0.05, DIG_HOVER.z), new THREE.Vector3(1.1, 0.75, 0.85), DIGEST_C),
    beam(sigRightEnd, new THREE.Vector3(sigRightEnd.x + 0.06, sigRightEnd.y + 0.1, sigRightEnd.z + 0.12), ACCENT),
  ];

  // -------------------------------------------------------------------------
  // certificate chain: three cards on a stand
  // -------------------------------------------------------------------------
  const chainG = new THREE.Group();
  group.add(chainG);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.2, 20), holderMat);
  post.position.set(CX, TOP + 1.6, CZ - 0.12);
  post.castShadow = true;
  chainG.add(post);
  const postBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.04, 36), holderMat);
  postBase.position.set(CX, TOP + 0.02, CZ - 0.12);
  chainG.add(postBase);
  const CARDS = [
    { kind: 'SITE CERTIFICATE', band: '#8a6cf0', name: 'shop.example', valid: 'valid 24 Oct 2026 – 12 May 2027', signer: 'Example Issuing CA 1', key: BYTES.pub, sig: BYTES.leafSig },
    { kind: 'INTERMEDIATE CA', band: '#3f86d9', name: 'Example Issuing CA 1', valid: 'valid 2025 – 2030', signer: 'Example Root CA', key: BYTES.intKey, sig: BYTES.intSig },
    { kind: 'ROOT CA', band: '#c4912f', name: 'Example Root CA', valid: 'valid 2021 – 2046', signer: 'Example Root CA (itself)', key: BYTES.rootKey, sig: BYTES.rootSig },
  ];
  const cards = CARDS.map((c, i) => {
    const g = new THREE.Group();
    g.position.set(CX, CARD_Y[i], CZ);
    g.rotation.x = CARD_TILT;
    chainG.add(g);
    const body = beveledBox(CARD_W, CARD_H, 0.035, cardMat, 0.02);
    body.receiveShadow = true;
    g.add(body);
    const face = canvasFace(CARD_W, CARD_H, 1024, (ctx, W, H, k, s) => drawCard(ctx, W, H, c, k, s));
    face.mesh.position.z = 0.0185;
    face.redraw(0, 0);
    g.add(face.mesh);
    const clamp = beveledBox(0.16, 0.34, 0.08, holderMat, 0.015);
    clamp.position.set(0, 0, -0.06);
    g.add(clamp);
    const key = bytePlate(16, 4, PUB_C, { glow: 0.35 });
    key.set(c.key);
    key.group.position.set(PLATE_X, KEY_ROW, PLATE_Z);
    g.add(key.group);
    const sig = bytePlate(16, 4, ACCENT, { glow: 0.4 });
    sig.set(c.sig);
    sig.group.position.set(PLATE_X, SIG_ROW, PLATE_Z);
    g.add(sig.group);
    const lamp = makeLamp(g, 0.6, 0.38, 0.02, 0.042, 'front');
    const anchor = (x, y) => {
      const o = new THREE.Object3D();
      o.position.set(x, y, 0.02);
      g.add(o);
      return o;
    };
    return { g, face, key, sig, lamp, c, anchor };
  });
  const [leaf, inter, root] = cards;
  const LEAF_KEY_WORLD = new THREE.Vector3();
  {
    group.updateMatrixWorld(true);
    LEAF_KEY_WORLD.set(PLATE_X, KEY_ROW, PLATE_Z);
    leaf.g.localToWorld(LEAF_KEY_WORLD);
  }

  // links: each signature is checked with the key on the card above it
  const linkMat = new THREE.MeshStandardMaterial({
    color: 0x101216,
    emissive: 0xcfc4ff,
    emissiveIntensity: 0.6,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const beadMatV = new THREE.MeshStandardMaterial({ color: 0x101216, emissive: ACCENT, emissiveIntensity: 2.6 });
  const RX = CX + 0.98;
  function cardPoint(card, x, y) {
    const v = new THREE.Vector3(x, y, PLATE_Z + 0.03);
    return card.g.localToWorld(v);
  }
  function link(fromCard, fromY, toCard, toY, out = RX) {
    const a = cardPoint(fromCard, PLATE_X + 0.44, fromY);
    const b = cardPoint(toCard, PLATE_X + 0.44, toY);
    const up = b.y > a.y + 0.2;
    const pts = up
      ? [a, new THREE.Vector3(out - 0.12, a.y, a.z), new THREE.Vector3(out, a.y + 0.14, a.z), new THREE.Vector3(out, b.y - 0.14, b.z), new THREE.Vector3(out - 0.12, b.y, b.z), b]
      : [a, new THREE.Vector3(out - 0.06, a.y + 0.02, a.z), new THREE.Vector3(out, (a.y + b.y) / 2, a.z), new THREE.Vector3(out - 0.06, b.y - 0.02, b.z), b];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 90, 0.008, 8, false), linkMat);
    chainG.add(tube);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 10), beadMatV);
    chainG.add(bead);
    return { curve, tube, bead };
  }
  const links = [
    link(leaf, SIG_ROW, inter, KEY_ROW),
    link(inter, SIG_ROW, root, KEY_ROW),
    link(root, SIG_ROW, root, KEY_ROW, CX + 0.9),
  ];

  // -------------------------------------------------------------------------
  // phone + its root store
  // -------------------------------------------------------------------------
  const phoneG = new THREE.Group();
  phoneG.position.set(PX, TOP, 0.5);
  group.add(phoneG);
  const stand = beveledBox(0.66, 0.06, 0.44, holderMat, 0.02);
  stand.position.y = 0.03;
  phoneG.add(stand);
  const standLip = beveledBox(0.66, 0.05, 0.04, holderMat, 0.012);
  standLip.position.set(0, 0.085, 0.16);
  phoneG.add(standLip);
  const prop = beveledBox(0.4, 0.7, 0.035, holderMat, 0.012);
  prop.geometry.translate(0, 0.35, 0);
  prop.position.set(0, 0.06, -0.05);
  prop.rotation.x = -0.32;
  phoneG.add(prop);
  const phone = new THREE.Group();
  phone.position.set(0, 0.06, 0.1);
  phone.rotation.x = -0.2;
  phoneG.add(phone);
  const frameMat = materials.aluminum(0x3b3f47);
  frameMat.roughness = 0.45;
  const phoneBody = new THREE.Mesh(new RoundedBoxGeometry(0.74, 1.5, 0.06, 3, 0.028), frameMat);
  phoneBody.position.y = 0.75;
  phoneBody.castShadow = true;
  phone.add(phoneBody);
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.12, metalness: 0 });
  const glass = new THREE.Mesh(new RoundedBoxGeometry(0.71, 1.47, 0.004, 2, 0.002), glassMat);
  glass.position.set(0, 0.75, 0.029);
  phone.add(glass);
  const screen = canvasFace(0.66, 1.4, 360, drawPhone, { glow: 0.85, rough: 0.2 });
  screen.mat.transparent = false;
  screen.mat.depthWrite = true;
  screen.mesh.position.set(0, 0.75, 0.0315);
  screen.redraw(1);
  phone.add(screen.mesh);
  const lockAnchor = new THREE.Object3D();
  lockAnchor.position.set(0.17, 0.75 + 0.7 - 0.27 * 1.4, 0.033);
  phone.add(lockAnchor);

  const storeG = new THREE.Group();
  storeG.position.set(PX, GRID_Y, GRID_Z);
  group.add(storeG);
  const storeBack = beveledBox(GRID_N * G_PX + 0.12, GRID_N * G_PY + 0.12, 0.024, plateBack, 0.014);
  storeBack.position.z = -0.03;
  storeG.add(storeBack);
  const storeRimMat = new THREE.MeshStandardMaterial({ color: 0x111318, emissive: AMBER_C, emissiveIntensity: 0.35 });
  const storeRim = beveledBox(GRID_N * G_PX + 0.15, GRID_N * G_PY + 0.15, 0.014, storeRimMat, 0.008);
  storeRim.position.z = -0.04;
  storeG.add(storeRim);
  const miniMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.06 });
  const minis = new THREE.InstancedMesh(new RoundedBoxGeometry(0.112, 0.074, 0.012, 1, 0.005), miniMat, GRID_N * GRID_N);
  minis.frustumCulled = false;
  const MINI_PAL = [0xe8dcc0, 0xc9d6ea, 0xd6cdee, 0xc8e4dc, 0xe2e2e2, 0xeacfc4];
  const miniBase = [];
  // 169 included roots, but only 118 carry the Websites trust bit (CCADB
  // trust bits); the other 51 are email-only and drawn dimmed
  const matchI0 = MATCH.row * GRID_N + MATCH.col;
  const emailOnly = new Set();
  {
    const r = mulberry32(51);
    while (emailOnly.size < 51) {
      const k = Math.floor(r() * GRID_N * GRID_N);
      if (k !== matchI0) emailOnly.add(k);
    }
  }
  {
    const r = mulberry32(169);
    const m4 = new THREE.Matrix4();
    const cc = new THREE.Color();
    for (let row = 0; row < GRID_N; row++) {
      for (let colI = 0; colI < GRID_N; colI++) {
        const i = row * GRID_N + colI;
        m4.makeTranslation((colI - (GRID_N - 1) / 2) * G_PX, ((GRID_N - 1) / 2 - row) * G_PY, 0);
        minis.setMatrixAt(i, m4);
        cc.setHex(MINI_PAL[Math.floor(r() * MINI_PAL.length)]).multiplyScalar(emailOnly.has(i) ? 0.12 : 0.6 + r() * 0.25);
        miniBase.push(cc.clone());
        minis.setColorAt(i, cc);
      }
    }
  }
  storeG.add(minis);
  const matchI = MATCH.row * GRID_N + MATCH.col;
  const matchLocal = new THREE.Vector3((MATCH.col - (GRID_N - 1) / 2) * G_PX, ((GRID_N - 1) / 2 - MATCH.row) * G_PY, 0.01);
  const matchAnchor = new THREE.Object3D();
  matchAnchor.position.copy(matchLocal);
  storeG.add(matchAnchor);
  const storeAnchor = new THREE.Object3D();
  storeAnchor.position.set(((GRID_N - 1) / 2) * G_PX - 0.25, ((GRID_N - 1) / 2) * G_PY + 0.03, 0.01);
  storeG.add(storeAnchor);
  const matchHalo = new THREE.Mesh(
    new RoundedBoxGeometry(0.14, 0.1, 0.006, 1, 0.004),
    new THREE.MeshStandardMaterial({ color: 0x15171b, emissive: AMBER_C, emissiveIntensity: 0 }),
  );
  matchHalo.position.copy(matchLocal).setZ(-0.004);
  storeG.add(matchHalo);
  // rails: the store lives in the phone
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x101216,
    emissive: AMBER_C,
    emissiveIntensity: 0.5,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  });
  group.updateMatrixWorld(true);
  for (const s of [-1, 1]) {
    const a = phone.localToWorld(new THREE.Vector3(s * 0.3, 1.5, 0.02));
    const b = new THREE.Vector3(PX + s * (GRID_N * G_PX * 0.5 + 0.02), GRID_Y - GRID_N * G_PY * 0.5 - 0.06, GRID_Z - 0.02);
    const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 4, 0.006, 6, false), railMat);
    storeG.attach(rail);
  }
  // the lookup beam: root card's key -> its twin in the store
  const rootKeyEnd = cardPoint(root, PLATE_X + 0.44, KEY_ROW);
  const matchWorld = storeG.localToWorld(matchLocal.clone());
  const lookCurve = new THREE.CatmullRomCurve3(
    [rootKeyEnd, new THREE.Vector3(lerp(rootKeyEnd.x, matchWorld.x, 0.5), Math.max(rootKeyEnd.y, matchWorld.y) + 0.22, lerp(rootKeyEnd.z, matchWorld.z, 0.5) + 0.1), matchWorld],
    false,
    'centripetal',
  );
  const lookMat = new THREE.MeshStandardMaterial({
    color: 0x101216,
    emissive: AMBER_C,
    emissiveIntensity: 1.0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const lookTube = new THREE.Mesh(new THREE.TubeGeometry(lookCurve, 50, 0.008, 8, false), lookMat);
  group.add(lookTube);
  const lookBead = new THREE.Mesh(
    new THREE.SphereGeometry(0.034, 16, 10),
    new THREE.MeshStandardMaterial({ color: 0x101216, emissive: AMBER_C, emissiveIntensity: 2.6 }),
  );
  group.add(lookBead);

  // -------------------------------------------------------------------------
  // callouts
  // -------------------------------------------------------------------------
  const sigAnchor = new THREE.Object3D();
  sigAnchor.position.set(0.2, 0.08, 0.04);
  sigPlate.group.add(sigAnchor);
  const copyAnchor = new THREE.Object3D();
  copyAnchor.position.set(0.25, 0.08, 0.04);
  copyPlate.group.add(copyAnchor);
  const digAnchor = new THREE.Object3D();
  digAnchor.position.set(0.12, 0.08, 0.04);
  digPlate.group.add(digAnchor);
  const pubAnchor = new THREE.Object3D();
  pubAnchor.position.set(0.2, 0.08, 0.04);
  pubPlate.group.add(pubAnchor);
  const privAnchor = new THREE.Object3D();
  privAnchor.position.set(0.12, 0.05, 0.04);
  privPlate.group.add(privAnchor);
  const hashAnchor = new THREE.Object3D();
  hashAnchor.position.set(0.15, 0.5, 0.31);
  hashG.add(hashAnchor);
  const hsmAnchor = new THREE.Object3D();
  hsmAnchor.position.set(0.45, 0.3, HSM.d / 2);
  hsm.add(hsmAnchor);

  labels.add('hook', sigAnchor, 'Signature — 64 bytes', [0, 0, 0], 150, 90);
  labels.add('hook', holdA.lamp.g, 'Check passes', [0, 0.03, 0], -100, 45);
  labels.add('hook', copyAnchor, 'Copied signature', [0, 0, 0], -130, 60);
  labels.add('hook', holdB.lamp.g, 'Check fails', [0, 0.03, 0], -45, 70);
  labels.add('hash', hashAnchor, 'SHA-256', [0, 0, 0], -30, 50);
  labels.add('hash', digAnchor, 'Fingerprint — 32 bytes', [0, 0, 0], 95, 95);
  labels.add('hash', amountAnchor, 'One character changed', [0, 0, 0], 15, 130);
  labels.add('sign', privAnchor, 'Private key — 32 bytes', [0, 0, 0], -25, 95);
  labels.add('sign', pubAnchor, 'Public key — 64 bytes', [0, 0, 0], 60, 45);
  labels.add('sign', hsmAnchor, 'Hardware security module', [0, 0, 0], -70, 55);
  labels.add('sign', sigAnchor, 'Signature — 64 bytes', [0, 0, 0], 95, 40);
  labels.add('verify', pubAnchor, 'Public key', [0, 0, 0], 60, 45);
  labels.add('verify', sigAnchor, 'Signature', [0, 0, 0], -120, 70);
  labels.add('verify', digAnchor, 'Fresh fingerprint', [0, 0, 0], 100, 110);
  labels.add('verify', holdA.lamp.g, 'Result', [0, 0.03, 0], -40, 60);
  labels.add('cert', leaf.anchor(-0.69, 0.245), 'Name: shop.example', [0, 0, 0], 145, 40);
  labels.add('cert', leaf.anchor(PLATE_X - 0.38, KEY_ROW), "The site's public key", [0, 0, 0], 180, 150);
  labels.add('cert', leaf.anchor(0.42, 0.45), 'Valid 200 days', [0, 0, 0], 80, 45);
  labels.add('cert', leaf.anchor(PLATE_X - 0.38, SIG_ROW), "Issuer's signature", [0, 0, 0], -170, 150);
  labels.add('chain', leaf.anchor(-0.69, 0.38), 'Site certificate', [0, 0, 0], 160, 40);
  labels.add('chain', inter.anchor(-0.69, 0.38), 'Intermediate', [0, 0, 0], 160, 40);
  labels.add('chain', root.anchor(-0.69, 0.38), 'Root — signed itself', [0, 0, 0], 160, 40);
  labels.add('store', storeAnchor, '169 roots, 118 for websites', [0, 0, 0], 50, 40);
  const recognised = labels.add('store', matchAnchor, 'Root recognised', [0, 0, 0], 85, 100);
  labels.add('store', root.anchor(-0.69, 0.38), 'Root', [0, 0, 0], 160, 40);
  const lockLabel = labels.add('run', lockAnchor, 'Padlock closed', [0, 0, 0], 10, 70);

  // -------------------------------------------------------------------------
  // pose
  // -------------------------------------------------------------------------
  const DEFAULTS = {
    phase: 0,
    reveal: 0,
    docs: 1,
    docB: 0,
    hash: 0,
    amount: 0,
    sigA: 0, // docked signature on doc A (scale 0..1)
    sigFly: -1, // chip -> dock flight
    copy: -1, // A -> B flight of a copied signature
    digest: 0, // fingerprint plate risen above the hash block
    digFrom: 0,
    digTo: 0,
    digMix: 0,
    digGlow: 0,
    digFly: -1, // hash block -> into the HSM
    flow: 0,
    keyGlow: 0,
    pub: 0,
    pubFly: -1, // HSM -> leaf certificate key slot
    beams: 0,
    bead: -1,
    lampA: 0,
    lampAbad: 0,
    lampBbad: 0,
    cards: 0,
    chain: 0,
    leafSig: 0,
    link1: -1,
    link2: -1,
    link3: -1,
    leafOk: 0,
    intOk: 0,
    rootOk: 0,
    rootAmber: 0,
    store: 0,
    look: -1,
    match: 0,
    screen: 1,
  };
  const state = { ...DEFAULTS };

  let visDirty = true;
  function vis(o, on) {
    if (o.visible !== on) {
      o.visible = on;
      visDirty = true;
    }
  }
  // label-layout's occlusion sweep tests each mesh's OWN .visible, never its
  // ancestors' — so meshes inside hidden groups are flagged out explicitly
  function syncOccluders() {
    if (!visDirty) return;
    visDirty = false;
    group.traverse((o) => {
      if (!o.isMesh) return;
      let on = true;
      for (let p = o; p && p !== group; p = p.parent) {
        if (!p.visible) {
          on = false;
          break;
        }
      }
      o.userData.noOcclude = !on || o.material?.transparent === true;
    });
  }

  const _p = new THREE.Vector3();
  function placePlate(pl, pos, rotX, s) {
    vis(pl.group, s > 0.002);
    pl.group.position.copy(pos);
    pl.group.rotation.x = rotX;
    pl.group.scale.setScalar(Math.max(s, 0.002));
  }
  function arc(out, a, b, h, t) {
    out.lerpVectors(a, b, t);
    out.y += Math.sin(Math.PI * t) * h;
    return out;
  }
  const tri = (t) => Math.sin(Math.PI * clamp01(t));

  function apply() {
    const s = state;
    // groups
    vis(holdA.g, s.docs > 0);
    vis(holdB.g, s.docB > 0);
    vis(hashG, s.hash > 0);
    vis(lid, s.reveal < 0.5);
    vis(chainG, s.cards > 0);
    const postTop = s.chain > 0 ? TOP + 3.2 : CARD_Y[0] + 0.3;
    post.scale.y = (postTop - TOP) / 3.2;
    post.position.y = (TOP + postTop) / 2;
    vis(inter.g, s.chain > 0);
    vis(root.g, s.chain > 0);
    vis(phoneG, s.store > 0);
    vis(storeG, s.store > 0);

    holdA.face.redraw(s.amount);
    display.redraw(s.keyGlow > 0.3 ? 1 : 0);

    // fingerprint plate
    const digVals = [BYTES.dig[s.digFrom], BYTES.dig[s.digTo]];
    digPlate.set(digVals[0], digVals[1], s.digMix);
    digPlate.setGlow(s.digGlow);
    if (s.digFly >= 0 && s.hash > 0) {
      const t = s.digFly;
      if (t < 0.72) {
        arc(_p, DIG_HOVER, aboveChip, 1.05, smooth(t / 0.72));
        placePlate(digPlate, _p, -0.2, 1);
      } else if (t < 1) {
        const k = smooth((t - 0.72) / 0.28);
        _p.lerpVectors(aboveChip, chipWorld, k);
        placePlate(digPlate, _p, lerp(-0.2, -Math.PI / 2, k), lerp(1, 0.7, k));
      } else vis(digPlate.group, false);
    } else if (s.hash > 0 && s.digest > 0) {
      _p.copy(DIG_HOVER);
      _p.y = lerp(TOP + 0.3, DIG_HOVER.y, smooth(s.digest));
      placePlate(digPlate, _p, -0.2, 1);
    } else vis(digPlate.group, false);

    // the signature: chip -> dock, or docked
    const dockA = holdA.dockPos;
    if (s.sigFly >= 0) {
      const t = s.sigFly;
      if (t < 0.25) {
        const k = smooth(t / 0.25);
        _p.lerpVectors(chipWorld, aboveChip, k);
        placePlate(sigPlate, _p, lerp(-Math.PI / 2, -0.2, k), lerp(0.7, 1, k));
      } else {
        const k = smooth((t - 0.25) / 0.75);
        arc(_p, aboveChip, dockA, 0.55, k);
        placePlate(sigPlate, _p, lerp(-0.2, DOCK.rot, k), 1);
      }
    } else if (s.docs > 0 && s.sigA > 0) {
      placePlate(sigPlate, dockA, DOCK.rot, s.sigA);
    } else vis(sigPlate.group, false);

    // a copied signature on its way to the other document
    if (s.copy >= 0 && s.docB > 0) {
      arc(_p, dockA, holdB.dockPos, 0.75, smooth(s.copy));
      placePlate(copyPlate, _p, DOCK.rot + Math.sin(Math.PI * s.copy) * 0.35, 1);
    } else vis(copyPlate.group, false);

    // flow into the hash block (odd count, uneven offsets, 3 trains a lap)
    vis(flow, s.flow > 0.01 && s.hash > 0);
    if (flow.visible) {
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < FLOW_N; i++) {
        const f = flowPaths[i];
        const t = (s.phase * 3 + f.off) % 1;
        f.curve.getPoint(t, _p);
        const sc = s.flow * Math.sin(Math.PI * t) * 1.1;
        m4.makeScale(sc, sc, sc).setPosition(_p);
        flow.setMatrixAt(i, m4);
      }
      flow.instanceMatrix.needsUpdate = true;
    }
    intakeGlowMat.emissiveIntensity = 0.25 + s.flow * 1.2;

    // HSM
    privPlate.setGlow(s.keyGlow * 1.6);
    ledMats[0].emissiveIntensity = 0.6 + 0.6 * (0.5 + 0.5 * Math.cos(TAU * s.phase * 5));
    ledMats[1].emissiveIntensity = 0.2 + s.keyGlow * 2.2;

    // public key: hovering above the HSM, or flying into the leaf certificate
    const leafKeyIn = s.pubFly >= 0.999;
    if (s.pub > 0 && !leafKeyIn) {
      if (s.pubFly >= 0) {
        arc(_p, PUB_HOVER, LEAF_KEY_WORLD, 0.45, smooth(s.pubFly));
        placePlate(pubPlate, _p, lerp(-0.2, CARD_TILT, s.pubFly), 1);
      } else placePlate(pubPlate, PUB_HOVER, -0.2, s.pub);
    } else vis(pubPlate.group, false);
    vis(derive, s.pub > 0 && s.reveal > 0.5 && s.pubFly < 0);

    // verification beams
    for (const b of beams) {
      vis(b.tube, s.beams > 0);
      b.mat.opacity = 0.55 * s.beams;
      vis(b.bead, s.bead >= 0);
      if (s.bead >= 0) b.curve.getPoint(smooth(s.bead), b.bead.position);
    }
    setLamp(holdA.lamp, s.lampA, s.lampAbad);
    setLamp(holdB.lamp, 0, s.lampBbad);

    // certificates
    vis(leaf.key.group, leafKeyIn);
    leaf.sig.set(leaf.c.sig, leaf.c.sig, 0, s.leafSig);
    vis(leaf.sig.group, s.leafSig > 0.002);
    leaf.sig.setGlow(tri(s.leafSig) * 1.2);
    leaf.face.redraw(leafKeyIn ? 0 : 1, s.leafSig > 0.002 ? 0 : 1);
    links.forEach((l, i) => {
      const t = [s.link1, s.link2, s.link3][i];
      vis(l.tube, s.chain > 0);
      vis(l.bead, t >= 0 && s.chain > 0);
      if (t >= 0) l.curve.getPoint(smooth(t), l.bead.position);
    });
    setLamp(leaf.lamp, s.leafOk);
    setLamp(inter.lamp, s.intOk);
    setLamp(root.lamp, s.rootOk, 0, s.rootAmber);

    // store
    lookMat.opacity = 0.6 * Math.max(s.match, s.look >= 0 ? 0.6 : 0);
    vis(lookTube, s.store > 0 && (s.match > 0.01 || s.look >= 0));
    vis(lookBead, s.store > 0 && s.look >= 0);
    if (s.look >= 0) lookCurve.getPoint(smooth(s.look), lookBead.position);
    if (s.store > 0) {
      const cc = new THREE.Color().copy(miniBase[matchI]).lerp(cAMB, s.match).multiplyScalar(1 + s.match * 0.8);
      minis.setColorAt(matchI, cc);
      minis.instanceColor.needsUpdate = true;
      matchHalo.material.emissiveIntensity = s.match * 2.2;
    }
    // shown only once the match has landed (visibility, not .visible, so the
    // video exporter's per-shot label choice stays authoritative)
    recognised.element.style.visibility = s.match > 0.5 ? '' : 'hidden';
    lockLabel.element.style.visibility = s.screen === 2 ? '' : 'hidden';
    screen.redraw(s.screen);
    syncOccluders();
  }
  apply();

  function pose(partial = {}) {
    Object.assign(state, DEFAULTS, partial);
    apply();
  }

  return {
    group,
    parts: { hsm, lid, holderA: holdA.g, holderB: holdB.g, hashG, chainG, phoneG, storeG, sigPlate: sigPlate.group, digPlate: digPlate.group, pubPlate: pubPlate.group },
    setLabels: labels.setLabels,
    setReveal: (r) => {
      state.reveal = r;
      apply();
    },
    pose,
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
  };
}
