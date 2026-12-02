import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox } from '../../framework/geometry.js';
import { clamp01, smooth } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import { sha256Trace, ascii, hexBytes, wordBytes } from './sha256.js';

// How hashing works, staged as a SHA-256 unit on a bench: an input tape feeds
// in on the right, a 32-byte digest plate rises out of the lid, and with the
// lid off the inside is the real algorithm (FIPS 180-4) running on the real
// numbers. Every tile is one byte. sha256.js computes every value on screen
// (checked against node's crypto), so the registers you watch mixing are the
// true working values for that input.
//
// Reference facts:
//  - SHA-256: pad with 0x80, zeros, then the bit length as 8 bytes, to whole
//    64-byte blocks; 8 x 32-bit registers A..H start from fixed values (frac
//    of sqrt of first 8 primes); 64 rounds, each shifting the registers one
//    place and rewriting A and E from one schedule word W[t] + constant K[t];
//    then the registers are added (mod 2^32) onto the starting values. Each
//    block's result is the next block's starting values (Merkle–Damgård).
//  - "...lazy dog" vs "...lazy cog": 123 of 256 output bits differ.
//  - MD5 16 bytes (1992, collisions in ~1 s on a PC), SHA-1 20 bytes (1995,
//    SHAttered 2017: 2^63 computations), SHA-256 32 bytes (2001), SHA3-256 32
//    bytes (2015, Keccak sponge). The SHAttered PDFs share SHA-1 38762cf7…
//    and differ in MD5, SHA-256 and SHA3-256 (hashed from the real files).
// Disclosed illustrations: the PDF cards are not the files' real pages; the
// "mixer" gantry stands for Σ0/Σ1/Ch/Maj and the additions as one unit.
//
// Proportions (one bench scale): tile 0.076 at pitch 0.09; unit 2.8 x 1.3 x
// 1.5; digest plate 8 x 4 tiles; 64-byte block 8 x 8 (two 4-byte words per
// row); registers 8 columns of 4 bytes; rack plates 16/20/32/32 tiles in two
// rows, so plate width is byte count.

const TOP = 0.22;
const P = 0.09;
const TS = 0.076;
const TD = 0.026;
const GAP = 0.02; // extra space between 4-byte words

const MW = 2.8;
const MH = 1.3;
const MD = 1.5;
const WT = 0.06;
const FRONT_Z = MD / 2;

const YT = TOP + 0.55; // tape tile centre height
const ZT = 0.3; // tape plane
const X_IN = MW / 2; // outer face of the intake wall
const X_END = 3.33;

const RX0 = -1.12; // register slot 0 (A)
const PC = 0.11;
const RY = TOP + 0.98; // top tile row of the registers
const RZ = -0.18;
const HY = TOP + 0.5; // top tile row of the starting values
const HZ = 0.16;

const PL = new THREE.Vector3(-0.25, TOP + 1.66, 0.25); // digest plate on its lift
const PL_DROP = 0.7;

const RACK_X = -3.66;
const RACK_Y = [TOP + 1.6, TOP + 1.24, TOP + 0.88, TOP + 0.52];
const RACK_Z = -0.32;

const C = {
  body: 0x15171c,
  msg: 0xffb45e,
  mark: 0xffe27a,
  pad: 0x8d96a3,
  len: 0xff8fbf,
  reg: 0xb79cff,
  regNew: 0xe9e0ff,
  h: 0x72b8ff,
  dig: 0x3fe0c5,
  red: 0xff5c5c,
  green: 0x3ddc84,
};

export const MESSAGES = {
  hi: 'hi',
  fox: 'The quick brown fox jumps over the lazy dog',
  cog: 'The quick brown fox jumps over the lazy cog',
  long: 'The quick brown fox jumps over the lazy dog, then naps in the sun.',
};
export const TR = Object.fromEntries(Object.entries(MESSAGES).map(([k, s]) => [k, sha256Trace(ascii(s))]));

// The family, each hashing the same input. fox = the sentence above; A/B =
// the two SHAttered PDFs (shattered.io), hashed locally.
const ALGOS = [
  { name: 'MD5', year: 1992, bytes: 16, cols: 8, ok: false, note: 'collisions in ~1 second' },
  { name: 'SHA-1', year: 1995, bytes: 20, cols: 10, ok: false, note: 'collision found 2017' },
  { name: 'SHA-256', year: 2001, bytes: 32, cols: 16, ok: true, note: 'no collision ever found' },
  { name: 'SHA3-256', year: 2015, bytes: 32, cols: 16, ok: true, note: 'sponge design' },
];
const RACK = {
  fox: ['9e107d9d372bb6826bd81d3542a419d6', '2fd4e1c67a2d28fced849ee1bb76e7391b93eb12', 'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592', '69070dda01975c8c120c3aada1b282394e7f032fa9cf32f4cb2259a0897dfc04'],
  A: ['ee4aa52b139d925f8d8884402b0a750c', '38762cf7f55934b34d179ae6a4c80cadccbb7f0a', '2bb787a73e37352f92383abe7e2902936d1059ad9f1ba6daaa9c1e58ee6970d0', 'bdf57578bea12c08aece823fed38266c9d9b7767e1d25d66083f3b5ac8196e92'],
  B: ['5bd9d8cabc46041579a311230539b8d1', '38762cf7f55934b34d179ae6a4c80cadccbb7f0a', 'd4488775d29bdef7993367d541064dbdda50d383f89f0aa13a6ff2e0894ba5ff', 'd89bdc94e5f1d1f7aee9554783558aa5eaeb5c3e0393e27ed9ad1ff26711b319'],
};
const RACK_BYTES = Object.fromEntries(Object.entries(RACK).map(([k, v]) => [k, v.map(hexBytes)]));
const RACK_INPUT = {
  fox: 'IN  "The quick brown fox jumps over the lazy dog"  ·  43 bytes',
  A: 'IN  shattered-1.pdf  ·  422,435 bytes',
  B: 'IN  shattered-2.pdf  ·  422,435 bytes',
};

const lerp = (a, b, t) => a + (b - a) * t;
const tri = (t) => Math.sin(Math.PI * clamp01(t));
// a staggered flip: tile i of n starts later the further along it sits
const stag = (mix, i, n, S = 0.6) => clamp01(mix * (1 + S) - (S * i) / Math.max(1, n - 1));
// flip rotation and which side shows, for flip progress t
const flipRx = (t) => (t <= 0 || t >= 1 ? 0 : t < 0.5 ? -Math.PI * t : Math.PI * (1 - t));

const SANS = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, Consolas, "Courier New", monospace';

// ---------------------------------------------------------------------------
// glyph atlas: 0..255 = the byte in hex, 256+c = ASCII character c
// ---------------------------------------------------------------------------
const hexG = (b) => b;
const charG = (c) => 256 + c;

function buildAtlas() {
  const cell = 64;
  const canvas = document.createElement('canvas');
  canvas.width = cell * 32;
  canvas.height = cell * 16;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let g = 0; g < 383; g++) {
    const cx = (g % 32) * cell + cell / 2;
    const cy = Math.floor(g / 32) * cell + cell / 2 + 2;
    if (g < 256) {
      ctx.font = `700 33px ${MONO}`;
      ctx.fillText(g.toString(16).padStart(2, '0'), cx, cy);
    } else {
      const ch = g - 256;
      if (ch === 32) {
        ctx.globalAlpha = 0.45;
        ctx.font = `700 40px ${MONO}`;
        ctx.fillText('·', cx, cy);
        ctx.globalAlpha = 1;
      } else if (ch > 32 && ch < 127) {
        ctx.font = `700 44px ${MONO}`;
        ctx.fillText(String.fromCharCode(ch), cx, cy);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ---------------------------------------------------------------------------
// tile sets: an instanced dark body + an instanced glyph face per byte
// ---------------------------------------------------------------------------
const bodyGeo = new RoundedBoxGeometry(TS, TS, TD, 2, 0.008);
const faceGeo = new THREE.PlaneGeometry(TS * 0.92, TS * 0.92);
const BODY = new THREE.Color(C.body);

function tileKit() {
  const atlas = buildAtlas();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.1 });
  const faceMat = new THREE.MeshBasicMaterial({ map: atlas, transparent: true, depthWrite: false });
  faceMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float aGlyph;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vMapUv = (vMapUv + vec2(mod(aGlyph, 32.0), 15.0 - floor(aGlyph / 32.0))) / vec2(32.0, 16.0);`,
      );
  };
  faceMat.customProgramCacheKey = () => 'hash-glyph';

  const off = new THREE.Matrix4().makeTranslation(0, 0, TD / 2 + 0.0015);
  const m = new THREE.Matrix4();
  const mf = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const cb = new THREE.Color();
  const ck = new THREE.Color();
  const cf = new THREE.Color();

  return function tileSet(n, parent) {
    const body = new THREE.InstancedMesh(bodyGeo, bodyMat, n);
    const fg = faceGeo.clone();
    const glyph = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    fg.setAttribute('aGlyph', glyph);
    const face = new THREE.InstancedMesh(fg, faceMat, n);
    for (const im of [body, face]) {
      im.frustumCulled = false;
      im.userData.noOcclude = true;
      for (let i = 0; i < n; i++) im.setColorAt(i, BODY);
      parent.add(im);
    }
    body.castShadow = true;
    face.renderOrder = 2;
    function put(i, x, y, z, rx, sc, g, color, glow = 0) {
      e.set(rx, 0, 0);
      q.setFromEuler(e);
      p.set(x, y, z);
      s.setScalar(Math.max(sc, 1e-4));
      m.compose(p, q, s);
      body.setMatrixAt(i, m);
      mf.multiplyMatrices(m, off);
      face.setMatrixAt(i, mf);
      glyph.array[i] = g;
      ck.set(color);
      cb.copy(BODY).lerp(ck, 0.1 + 0.32 * clamp01(glow));
      body.setColorAt(i, cb);
      cf.copy(ck).multiplyScalar(0.8 + 1.5 * glow);
      face.setColorAt(i, cf);
    }
    function hide(i) {
      m.makeScale(1e-4, 1e-4, 1e-4);
      body.setMatrixAt(i, m);
      face.setMatrixAt(i, m);
    }
    function commit() {
      body.instanceMatrix.needsUpdate = true;
      face.instanceMatrix.needsUpdate = true;
      body.instanceColor.needsUpdate = true;
      face.instanceColor.needsUpdate = true;
      glyph.needsUpdate = true;
    }
    return { put, hide, commit, n, body, face };
  };
}

// ---------------------------------------------------------------------------
// canvas faces, redrawn only when their key changes
// ---------------------------------------------------------------------------
function canvasFace(w, h, px, draw, { glow = 0, transparent = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = Math.max(2, Math.round((px * h) / w));
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent, depthWrite: !transparent, roughness: 0.6, metalness: 0 });
  if (glow) {
    mat.emissiveMap = tex;
    mat.emissive = new THREE.Color(0xffffff);
    mat.emissiveIntensity = glow;
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.userData.noOcclude = true;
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

const READOUT = {
  idle: ['READY', 'any input  →  32 bytes'],
  hi: ['IN   "hi"  ·  2 bytes', 'OUT  32 bytes  ·  SHA-256'],
  fox: ['IN   "…jumps over the lazy dog"  ·  43 bytes', 'OUT  32 bytes  ·  SHA-256'],
  cog: ['IN   "…jumps over the lazy cog"  ·  43 bytes', 'OUT  32 bytes  ·  SHA-256'],
  bits: ['ONE LETTER CHANGED', '123 of 256 output bits flipped'],
};

function drawReadout(ctx, W, H, key) {
  ctx.fillStyle = '#07090c';
  roundRect(ctx, 0, 0, W, H, H * 0.12);
  ctx.fill();
  const [a, b] = READOUT[key] ?? READOUT.idle;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = key === 'bits' ? '#ffd27a' : '#7ff0dc';
  const fit = (t, px) => {
    ctx.font = `600 ${px}px ${MONO}`;
    const k = Math.min(1, (W * 0.9) / ctx.measureText(t).width);
    ctx.font = `600 ${Math.floor(px * k)}px ${MONO}`;
  };
  fit(a, Math.round(H * 0.26));
  ctx.fillText(a, W * 0.05, H * 0.34);
  ctx.fillStyle = key === 'bits' ? '#ffffff' : '#9fb3c4';
  fit(b, Math.round(H * (key === 'bits' ? 0.24 : 0.2)));
  ctx.fillText(b, W * 0.05, H * 0.7);
}

function drawBadge(ctx, W, H) {
  ctx.fillStyle = '#1b1e24';
  roundRect(ctx, 0, 0, W, H, H * 0.18);
  ctx.fill();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e9edf2';
  ctx.font = `700 ${Math.round(H * 0.46)}px ${SANS}`;
  ctx.fillText('SHA-256', W * 0.07, H * 0.42);
  ctx.fillStyle = '#7c8794';
  ctx.font = `600 ${Math.round(H * 0.2)}px ${SANS}`;
  ctx.fillText('FIPS 180-4  ·  64 ROUNDS', W * 0.07, H * 0.8);
}

function drawCounter(ctx, W, H, round, block, blocks, w) {
  ctx.fillStyle = '#07090c';
  roundRect(ctx, 0, 0, W, H, H * 0.08);
  ctx.fill();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8d97a3';
  ctx.font = `600 ${Math.round(H * 0.12)}px ${MONO}`;
  ctx.fillText(`BLOCK ${block}/${blocks}`, W * 0.07, H * 0.17);
  ctx.fillText('ROUND', W * 0.07, H * 0.38);
  ctx.fillStyle = '#e9e0ff';
  ctx.font = `700 ${Math.round(H * 0.3)}px ${MONO}`;
  ctx.fillText(round > 0 ? `${String(round).padStart(2, '0')}/64` : '--/64', W * 0.07, H * 0.6);
  ctx.fillStyle = '#ffcf8a';
  ctx.font = `600 ${Math.round(H * 0.12)}px ${MONO}`;
  ctx.fillText(w, W * 0.07, H * 0.85);
}

function drawLetters(ctx, W, H) {
  ctx.fillStyle = '#0b0d11';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#d9ccff';
  ctx.font = `700 ${Math.round(H * 0.62)}px ${SANS}`;
  // slots sit at x = RX0 + j*PC; the strip spans RX0 - 0.07 .. RX0 + 7*PC + 0.07
  const span = 7 * PC + 0.14;
  'ABCDEFGH'.split('').forEach((l, j) => ctx.fillText(l, ((0.07 + j * PC) / span) * W, H * 0.55));
}

function drawTag(ctx, W, H, a) {
  ctx.fillStyle = '#101216';
  roundRect(ctx, 0, 0, W, H, H * 0.12);
  ctx.fill();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#eef1f5';
  ctx.font = `700 ${Math.round(H * 0.36)}px ${SANS}`;
  ctx.fillText(a.name, W * 0.07, H * 0.36);
  ctx.fillStyle = '#8b96a3';
  ctx.font = `600 ${Math.round(H * 0.2)}px ${SANS}`;
  ctx.fillText(`${a.year}  ·  ${a.bytes} bytes`, W * 0.07, H * 0.74);
}

function drawHeader(ctx, W, H, key) {
  ctx.fillStyle = '#0b0d11';
  roundRect(ctx, 0, 0, W, H, H * 0.2);
  ctx.fill();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = key === 'fox' ? '#ffcf8a' : key === 'A' ? '#8ec5ff' : '#ff9e9e';
  ctx.font = `600 ${Math.round(H * 0.44)}px ${MONO}`;
  ctx.fillText(RACK_INPUT[key] ?? '', W * 0.03, H * 0.54);
}

function drawPdf(ctx, W, H, idx) {
  ctx.fillStyle = '#f3f1ec';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = idx === 0 ? '#2f6fd6' : '#d23b3b';
  ctx.fillRect(0, 0, W, H * 0.3);
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(W * 0.1)}px ${SANS}`;
  ctx.fillText('PDF', W * 0.08, H * 0.15);
  ctx.fillStyle = '#20242b';
  ctx.font = `700 ${Math.round(W * 0.075)}px ${MONO}`;
  ctx.fillText(`shattered-${idx + 1}.pdf`, W * 0.08, H * 0.4);
  ctx.fillStyle = '#7a828c';
  ctx.font = `600 ${Math.round(W * 0.06)}px ${SANS}`;
  ctx.fillText('422,435 bytes', W * 0.08, H * 0.48);
  ctx.fillStyle = '#c9cdd3';
  for (let i = 0; i < 7; i++) ctx.fillRect(W * 0.08, H * (0.58 + i * 0.055), W * (i % 3 === 2 ? 0.55 : 0.84), H * 0.018);
}

// ---------------------------------------------------------------------------
export function buildHashing({ scene }) {
  const group = new THREE.Group();
  scene.add(group);
  const labels = calloutSets(['any', 'avalanche', 'block', 'rounds', 'feed', 'chain', 'family', 'collision', 'run']);
  const tileSet = tileKit();

  const plinth = studioPlinth({ w: 8.9, h: TOP, d: 3.3, color: 0x17191d });
  plinth.position.x = -0.3;
  group.add(plinth);

  const alu = new THREE.MeshPhysicalMaterial({ color: 0xa4abb4, metalness: 0.88, roughness: 0.4, clearcoat: 0.2, clearcoatRoughness: 0.4 });
  const liner = materials.polymer(0x121418);
  liner.clearcoat = 0;
  liner.roughness = 0.78;
  const darkAlu = materials.aluminum(0x3a3f47);
  darkAlu.roughness = 0.55;
  const darkMat = materials.polymer(0x101216);
  darkMat.clearcoat = 0;
  darkMat.roughness = 0.6;
  const panelMat = materials.polymer(0x16181d);
  panelMat.clearcoat = 0;
  panelMat.roughness = 0.5;
  const rubber = materials.rubber(0x15161a);

  const add = (mesh, x, y, z, parent = group) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const glowMat = (color, k = 1) =>
    new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.35, emissive: color, emissiveIntensity: k });

  // ---------------------------------------------------------------- the unit
  const unit = new THREE.Group();
  group.add(unit);
  add(beveledBox(MW + 0.08, 0.06, MD + 0.08, darkAlu, 0.02), 0, TOP + 0.03, 0, unit);
  add(beveledBox(MW - 2 * WT, 0.02, MD - 2 * WT, darkMat, 0.006), 0, TOP + 0.07, 0, unit);
  add(beveledBox(MW, MH, WT, alu, 0.012), 0, TOP + MH / 2, -MD / 2 + WT / 2, unit);
  add(beveledBox(WT, MH, MD, alu, 0.012), -MW / 2 + WT / 2, TOP + MH / 2, 0, unit);
  // intake wall: four pieces round a real slot
  {
    const x = MW / 2 - WT / 2;
    const sy0 = YT - 0.065;
    const sy1 = YT + 0.065;
    const sz0 = ZT - 0.042;
    const sz1 = ZT + 0.042;
    add(beveledBox(WT, sy0 - TOP, MD, alu, 0.008), x, (TOP + sy0) / 2, 0, unit);
    add(beveledBox(WT, TOP + MH - sy1, MD, alu, 0.008), x, (sy1 + TOP + MH) / 2, 0, unit);
    add(beveledBox(WT, sy1 - sy0, MD / 2 - sz1, alu, 0.004), x, YT, (sz1 + MD / 2) / 2, unit);
    add(beveledBox(WT, sy1 - sy0, sz0 + MD / 2, alu, 0.004), x, YT, (sz0 - MD / 2) / 2, unit);
    // gasket round the mouth
    const gx = MW / 2 + 0.006;
    add(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.12), rubber), gx, sy1 + 0.009, ZT, unit);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.12), rubber), gx, sy0 - 0.009, ZT, unit);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.166, 0.018), rubber), gx, YT, sz1 + 0.009, unit);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.166, 0.018), rubber), gx, YT, sz0 - 0.009, unit);
  }
  const LIP = 0.28;
  add(beveledBox(MW, LIP, WT, alu, 0.012), 0, TOP + LIP / 2, FRONT_Z - WT / 2, unit);
  {
    const t = 0.008;
    const inX = MW / 2 - WT - t / 2;
    const inZ = MD / 2 - WT - t / 2;
    const h = MH - 0.1;
    const y = TOP + 0.08 + h / 2;
    add(new THREE.Mesh(new THREE.BoxGeometry(MW - 2 * WT, h, t), liner), 0, y, -inZ, unit);
    add(new THREE.Mesh(new THREE.BoxGeometry(t, h, MD - 2 * WT), liner), -inX, y, 0, unit);
    add(new THREE.Mesh(new THREE.BoxGeometry(MW - 2 * WT, LIP - 0.09, t), liner), 0, TOP + 0.08 + (LIP - 0.09) / 2, inZ, unit);
    // intake side: four pieces round the slot
    const sy0 = YT - 0.065;
    const sy1 = YT + 0.065;
    const sz0 = ZT - 0.042;
    const sz1 = ZT + 0.042;
    const d = MD - 2 * WT;
    add(new THREE.Mesh(new THREE.BoxGeometry(t, sy0 - TOP - 0.08, d), liner), inX, (TOP + 0.08 + sy0) / 2, 0, unit);
    add(new THREE.Mesh(new THREE.BoxGeometry(t, TOP + MH - 0.02 - sy1, d), liner), inX, (sy1 + TOP + MH - 0.02) / 2, 0, unit);
    add(new THREE.Mesh(new THREE.BoxGeometry(t, sy1 - sy0, d / 2 - sz1), liner), inX, YT, (sz1 + d / 2) / 2, unit);
    add(new THREE.Mesh(new THREE.BoxGeometry(t, sy1 - sy0, sz0 + d / 2), liner), inX, YT, (sz0 - d / 2) / 2, unit);
  }

  // lid + upper fascia: the skin that comes off (metal — hidden, not faded)
  const lid = new THREE.Group();
  unit.add(lid);
  {
    const y = TOP + MH - WT / 2 + 0.002;
    const s0 = PL.x - 0.45;
    const s1 = PL.x + 0.45;
    const z0 = PL.z - 0.05;
    const z1 = PL.z + 0.05;
    add(beveledBox(s0 + MW / 2, WT, MD, alu, 0.012), (s0 - MW / 2) / 2, y, 0, lid);
    add(beveledBox(MW / 2 - s1, WT, MD, alu, 0.012), (s1 + MW / 2) / 2, y, 0, lid);
    add(beveledBox(s1 - s0, WT, MD / 2 - z1, alu, 0.006), PL.x, y, (z1 + MD / 2) / 2, lid);
    add(beveledBox(s1 - s0, WT, z0 + MD / 2, alu, 0.006), PL.x, y, (z0 - MD / 2) / 2, lid);
    // slot liner so the mouth reads dark
    add(new THREE.Mesh(new THREE.BoxGeometry(s1 - s0, 0.012, z1 - z0), darkMat), PL.x, y - WT / 2 - 0.006, PL.z, lid);
    // a shallow panel line round the lid
    const line = new THREE.Mesh(new THREE.BoxGeometry(MW - 0.16, 0.004, 0.006), darkAlu);
    add(line.clone(), 0, TOP + MH + 0.002, MD / 2 - 0.08, lid);
    add(line.clone(), 0, TOP + MH + 0.002, -MD / 2 + 0.08, lid);
    const fh = MH - LIP;
    add(beveledBox(MW, fh, WT, alu, 0.012), 0, TOP + LIP + fh / 2, FRONT_Z - WT / 2, lid);
  }
  const badge = canvasFace(0.62, 0.2, 512, drawBadge);
  add(badge.mesh, 0.67, TOP + 1.08, FRONT_Z + 0.004, lid);
  badge.redraw();
  const readout = canvasFace(1.36, 0.3, 1024, drawReadout, { glow: 1.0 });
  add(readout.mesh, 0.3, TOP + 0.7, FRONT_Z + 0.007, lid);
  const bezel = beveledBox(1.42, 0.36, 0.01, darkMat, 0.006);
  add(bezel, 0.3, TOP + 0.7, FRONT_Z - 0.003, lid);
  const ledMat = glowMat(C.dig, 0.4);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.01, 20).rotateX(Math.PI / 2), ledMat), 1.18, TOP + 0.7, FRONT_Z + 0.004, lid);

  // ------------------------------------------------------- input tape + feed
  const feedG = new THREE.Group();
  group.add(feedG);
  const beltY = YT - TS / 2 - 0.014;
  const beltLen = X_END - X_IN + 0.06;
  const beltX = (X_IN + X_END) / 2 + 0.03;
  add(new THREE.Mesh(new THREE.BoxGeometry(beltLen, 0.024, 0.11), rubber), beltX, beltY, ZT, feedG);
  for (const dz of [-0.07, 0.07]) add(beveledBox(beltLen + 0.04, 0.05, 0.022, alu, 0.006), beltX, beltY - 0.004, ZT + dz, feedG);
  for (const x of [X_IN + 0.06, X_END]) {
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.13, 20).rotateX(Math.PI / 2), darkAlu), x, beltY - 0.006, ZT, feedG);
  }
  for (const x of [1.85, 2.95]) {
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, beltY - 0.03 - TOP, 16), darkAlu), x, (TOP + beltY - 0.03) / 2, ZT, feedG);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.016, 28), darkAlu), x, TOP + 0.008, ZT, feedG);
  }
  // the cassette the tape comes off
  const cas = new THREE.Group();
  cas.position.set(X_END + 0.29, YT + 0.02, ZT);
  feedG.add(cas);
  add(beveledBox(0.5, 0.52, 0.2, panelMat, 0.05), 0, 0, 0, cas);
  const hubWin = new THREE.Mesh(new THREE.CircleGeometry(0.17, 40), darkMat);
  add(hubWin, 0, 0, 0.101, cas);
  const hub = new THREE.Group();
  hub.position.z = 0.104;
  cas.add(hub);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.006, 40).rotateX(Math.PI / 2), materials.polymer(0x2a2410)), 0, 0, 0, hub);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 24).rotateX(Math.PI / 2), alu), 0, 0, 0.004, hub);
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.008), alu);
    sp.position.set(Math.sin((i * Math.PI * 2) / 3) * 0.08, Math.cos((i * Math.PI * 2) / 3) * 0.08, 0.006);
    sp.rotation.z = (-i * Math.PI * 2) / 3;
    hub.add(sp);
  }
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, cas.position.y - 0.26 - TOP, 16), darkAlu), cas.position.x, (TOP + cas.position.y - 0.26) / 2, ZT, feedG);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.016, 28), darkAlu), cas.position.x, TOP + 0.008, ZT, feedG);

  const tape = tileSet(66, group);

  // ------------------------------------------------------------ the internals
  const inside = new THREE.Group();
  group.add(inside);

  // 64-byte block tray, leaning back
  const tray = new THREE.Group();
  tray.position.set(0.72, TOP + 0.62, -0.12);
  tray.rotation.x = -0.18;
  inside.add(tray);
  add(beveledBox(0.86, 0.86, 0.03, panelMat, 0.012), 0, 0, -0.03, tray);
  const trayRimMat = glowMat(C.msg, 0.35);
  add(beveledBox(0.9, 0.9, 0.014, trayRimMat, 0.007), 0, 0, -0.042, tray);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.3, 14), darkAlu), 0, -0.55, -0.08, tray);
  const block = tileSet(64, tray);
  const traySlot = (i) => {
    const c = i % 8;
    const r = Math.floor(i / 8);
    return [(c - 3.5) * P + (c >= 4 ? GAP / 2 : -GAP / 2), (3.5 - r) * P, 0];
  };
  group.updateMatrixWorld(true);
  const intakeLocal = tray.worldToLocal(new THREE.Vector3(X_IN - 0.1, YT, ZT));

  // register bank + starting values + mixer gantry
  const regBack = beveledBox(8 * PC + 0.02, 0.42, 0.024, panelMat, 0.01);
  add(regBack, RX0 + 3.5 * PC, RY - 1.5 * P, RZ - 0.03, inside);
  const regRim = glowMat(C.reg, 0.35);
  add(beveledBox(8 * PC + 0.05, 0.45, 0.01, regRim, 0.005), RX0 + 3.5 * PC, RY - 1.5 * P, RZ - 0.045, inside);
  const hBack = beveledBox(8 * PC + 0.02, 0.42, 0.024, panelMat, 0.01);
  add(hBack, RX0 + 3.5 * PC, HY - 1.5 * P, HZ - 0.03, inside);
  const hRim = glowMat(C.h, 0.35);
  add(beveledBox(8 * PC + 0.05, 0.45, 0.01, hRim, 0.005), RX0 + 3.5 * PC, HY - 1.5 * P, HZ - 0.045, inside);
  for (const x of [RX0 - 0.1, RX0 + 7 * PC + 0.1]) {
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.13, 14), darkAlu), x, TOP + 0.08 + 0.565, RZ - 0.06, inside);
  }
  const gantryY = TOP + 1.16;
  add(beveledBox(8 * PC + 0.26, 0.07, 0.12, darkAlu, 0.012), RX0 + 3.5 * PC, gantryY, RZ - 0.02, inside);
  const letters = canvasFace(7 * PC + 0.14, 0.05, 512, drawLetters, { glow: 0.8, transparent: false });
  add(letters.mesh, RX0 + 3.5 * PC, gantryY, RZ + 0.041, inside);
  letters.redraw();
  const heads = [0, 4].map((j) => {
    const mat = glowMat(C.reg, 0.3);
    const g = new THREE.Group();
    g.position.set(RX0 + j * PC, gantryY - 0.035, RZ);
    inside.add(g);
    add(beveledBox(0.06, 0.06, 0.07, darkAlu, 0.008), 0, -0.03, 0, g);
    add(beveledBox(0.078, 0.014, 0.05, mat, 0.005), 0, -0.065, 0, g);
    return { g, mat };
  });
  const regs = tileSet(36, inside);
  const hrow = tileSet(32, inside);
  const regSlot = (t) => RX0 + t * PC;

  // message schedule strip on the back wall: 64 words, the current one lit
  const SCH_N = 64;
  const schMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const sched = new THREE.InstancedMesh(new THREE.BoxGeometry(0.028, 0.06, 0.012), schMat, SCH_N);
  sched.userData.noOcclude = true;
  inside.add(sched);
  {
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < SCH_N; i++) {
      m4.makeTranslation(-1.26 + (i * 2.52) / (SCH_N - 1), TOP + 1.2, -MD / 2 + WT + 0.008);
      sched.setMatrixAt(i, m4);
      sched.setColorAt(i, new THREE.Color(0x222));
    }
  }
  add(beveledBox(2.66, 0.1, 0.008, darkMat, 0.004), 0, TOP + 1.2, -MD / 2 + WT + 0.001, inside);
  const counter = canvasFace(0.36, 0.27, 512, drawCounter, { glow: 1.0, transparent: false });
  add(counter.mesh, 0.0, TOP + 0.84, RZ + 0.002, inside);
  add(beveledBox(0.4, 0.31, 0.024, darkAlu, 0.01), 0.0, TOP + 0.84, RZ - 0.012, inside);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 12), darkAlu), 0.0, TOP + 0.08 + 0.35, RZ - 0.03, inside);

  // ----------------------------------------------------- digest plate + lift
  const plateG = new THREE.Group();
  group.add(plateG);
  const plateBack = new THREE.Group();
  plateG.add(plateBack);
  add(beveledBox(0.8, 0.43, 0.026, panelMat, 0.012), 0, 0, -0.022, plateBack);
  const plateRimMat = glowMat(C.dig, 0.5);
  add(beveledBox(0.83, 0.46, 0.012, plateRimMat, 0.006), 0, 0, -0.034, plateBack);
  const blade = add(beveledBox(0.5, 0.62, 0.02, alu, 0.006), 0, -0.53, -0.022, plateBack);
  const plate = tileSet(32, group);
  const plateSlot = (k, out) => {
    const c = k % 8;
    const r = Math.floor(k / 8);
    out.set(PL.x + (c - 3.5) * P + (c >= 4 ? GAP / 2 : -GAP / 2), PL.y + (1.5 - r) * P, PL.z + 0.002);
    return out;
  };

  // ---------------------------------------------------- the algorithm rack
  const rackG = new THREE.Group();
  group.add(rackG);
  const postH = RACK_Y[0] + 0.32 - TOP;
  const rackL = RACK_X - 0.72;
  const rackR = RACK_X + 15 * P + 3 * GAP + 0.32;
  for (const x of [rackL, rackR]) {
    add(beveledBox(0.06, postH, 0.06, alu, 0.012), x, TOP + postH / 2, RACK_Z - 0.06, rackG);
    add(beveledBox(0.26, 0.03, 0.4, darkAlu, 0.01), x, TOP + 0.015, RACK_Z, rackG);
  }
  add(beveledBox(rackR - rackL + 0.06, 0.06, 0.07, alu, 0.012), (rackL + rackR) / 2, TOP + postH, RACK_Z - 0.06, rackG);
  const header = canvasFace(2.2, 0.1, 1024, drawHeader, { glow: 0.9 });
  add(header.mesh, (rackL + rackR) / 2, TOP + postH, RACK_Z - 0.02, rackG);
  const rackRows = ALGOS.map((a, ai) => {
    const y = RACK_Y[ai];
    const w = (a.cols - 1) * P + (a.cols / 4 - 1) * GAP + TS + 0.06;
    const x0 = RACK_X;
    const back = beveledBox(w, 2 * P + 0.05, 0.024, panelMat, 0.01);
    add(back, x0 - TS / 2 - 0.03 + w / 2, y, RACK_Z - 0.03, rackG);
    add(beveledBox(rackR - rackL - 0.04, 0.02, 0.05, darkAlu, 0.006), (rackL + rackR) / 2, y - P - 0.045, RACK_Z - 0.05, rackG);
    const tag = canvasFace(0.6, 0.2, 512, (ctx, W, H) => drawTag(ctx, W, H, a));
    add(tag.mesh, rackL + 0.36, y, RACK_Z - 0.015, rackG);
    tag.redraw();
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 0.25, emissive: a.ok ? C.green : C.red, emissiveIntensity: 0 });
    const lamp = new THREE.Group();
    lamp.position.set(rackR - 0.14, y, RACK_Z - 0.01);
    rackG.add(lamp);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.058, 0.02, 28).rotateX(Math.PI / 2), alu), 0, 0, -0.008, lamp);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 24, 16), lampMat), 0, 0, 0.004, lamp);
    const tiles = tileSet(a.bytes, rackG);
    const slot = (k) => {
      const c = k % a.cols;
      const r = Math.floor(k / a.cols);
      return [x0 + c * P + Math.floor(c / 4) * GAP, y + (0.5 - r) * P, RACK_Z];
    };
    return { a, tiles, slot, lamp, lampMat, endX: x0 + (a.cols - 1) * P + (a.cols / 4 - 1) * GAP };
  });

  // two PDF cards for the collision
  const cardsG = new THREE.Group();
  group.add(cardsG);
  const cards = [0, 1].map((i) => {
    const g = new THREE.Group();
    g.position.set(-1.92 + i * 0.6, TOP + 0.42, 1.08);
    g.rotation.y = 0.12;
    cardsG.add(g);
    const face = canvasFace(0.4, 0.54, 384, (ctx, W, H) => drawPdf(ctx, W, H, i), { transparent: false });
    face.mat.roughness = 0.85;
    add(face.mesh, 0, 0, 0.007, g);
    face.redraw();
    const rimMat = glowMat(i === 0 ? 0x5b9bff : 0xff6b6b, 0.2);
    add(beveledBox(0.43, 0.57, 0.012, rimMat, 0.006), 0, 0, 0, g);
    add(beveledBox(0.3, 0.03, 0.14, darkAlu, 0.01), 0, -0.3, 0.02, g);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.13, 10), darkAlu), 0, -0.36, 0.02, g);
    add(beveledBox(0.24, 0.02, 0.18, darkAlu, 0.008), 0, -0.41, 0.02, g);
    return { g, rimMat };
  });

  // ----------------------------------------------------------------- labels
  const anchor = (x, y, z, parent = group) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const tile40X = X_IN + (40.5 - 22.6) * P;
  labels.add('any', anchor(2.25, YT + 0.04, ZT + 0.02), 'Input tape', [0, 0, 0], 70, 70);
  labels.add('any', anchor(0.95, TOP + 1.1, FRONT_Z + 0.01), 'SHA-256 unit', [0, 0, 0], 40, 70);
  labels.add('any', anchor(PL.x + 0.36, PL.y + 0.12, PL.z + 0.02), 'Digest — always 32 bytes', [0, 0, 0], 40, 80);
  labels.add('avalanche', anchor(tile40X, YT + 0.03, ZT + 0.02), 'One letter changed', [0, 0, 0], 75, 70);
  labels.add('avalanche', anchor(PL.x + 0.36, PL.y + 0.12, PL.z + 0.02), 'Every byte re-rolled', [0, 0, 0], 40, 80);
  labels.add('avalanche', anchor(0.75, TOP + 0.52, FRONT_Z + 0.01), '123 of 256 bits flipped', [0, 0, 0], -75, 80);
  const trayA = (i, dz = 0.02, dx = 0, dy = 0) => {
    const [x, y] = traySlot(i);
    return anchor(x + dx, y + dy, dz, tray);
  };
  labels.add('block', trayA(20), 'Message — 43 bytes', [0, 0, 0], 60, 110);
  labels.add('block', trayA(43, 0.02, 0, -TS / 2 - 0.006), '0x80 end marker', [0, 0, 0], 20, 120);
  labels.add('block', trayA(63, 0.02, TS / 2 + 0.012, 0), 'Length — 344 bits', [0, 0, 0], -20, 90);
  labels.add('rounds', anchor(RX0 + 1.5 * PC, gantryY + 0.04, RZ + 0.03), 'Registers A–H', [0, 0, 0], 60, 70);
  labels.add('rounds', anchor(RX0 + 4 * PC, gantryY - 0.1, RZ + 0.04), 'Mixer rewrites A and E', [0, 0, 0], 30, 120);
  labels.add('rounds', anchor(0.7, TOP + 1.2, -MD / 2 + WT + 0.02), 'Message schedule — 64 words', [0, 0, 0], 40, 60);
  labels.add('rounds', anchor(0.1, TOP + 0.71, RZ + 0.02), 'Round counter', [0, 0, 0], -45, 80);
  labels.add('feed', anchor(RX0 + 6 * PC, HY - 1.5 * P, HZ + 0.03), 'Starting values, added in', [0, 0, 0], -55, 75);
  labels.add('feed', anchor(PL.x + 0.36, PL.y + 0.12, PL.z + 0.02), 'Digest — 32 bytes', [0, 0, 0], 40, 80);
  labels.add('feed', trayA(7), 'Block — 64 bytes', [0, 0, 0], 55, 60);
  labels.add('chain', trayA(5, 0.02, 0, TS / 2 + 0.01), 'Current block', [0, 0, 0], 80, 50);
  labels.add('chain', anchor(RX0 + 6 * PC, HY - 1.5 * P, HZ + 0.03), 'Running result', [0, 0, 0], -100, 70);
  labels.add('chain', anchor(0.12, TOP + 0.93, RZ + 0.02), 'Block counter', [0, 0, 0], 110, 75);
  const lampAnchor = (ai) => anchor(rackR - 0.14 + 0.05, RACK_Y[ai], RACK_Z + 0.03, group);
  labels.add('family', anchor(rackRows[0].endX + TS / 2 + 0.012, RACK_Y[0], RACK_Z + 0.02), 'Broken', [0, 0, 0], 20, 24);
  labels.add('family', anchor(rackRows[1].endX + TS / 2 + 0.012, RACK_Y[1], RACK_Z + 0.02), 'Broken', [0, 0, 0], 20, 24);
  labels.add('family', lampAnchor(2), 'Unbroken', [0, 0, 0], -8, 70);
  labels.add('family', lampAnchor(3), 'The spare', [0, 0, 0], -25, 70);
  labels.add('collision', anchor(rackRows[1].endX + 0.02, RACK_Y[1] + 0.02, RACK_Z + 0.03), 'Same SHA-1', [0, 0, 0], 10, 150);
  labels.add('collision', anchor(rackRows[2].endX + 0.02, RACK_Y[2] - 0.02, RACK_Z + 0.03), 'Different SHA-256', [0, 0, 0], -35, 120);
  labels.add('collision', anchor(-1.62, TOP + 0.2, 1.12), 'Two different PDFs', [0, 0, 0], -60, 70);
  labels.add('run', anchor(PL.x + 0.36, PL.y + 0.12, PL.z + 0.02), 'Same in, same out', [0, 0, 0], 40, 80);

  // ------------------------------------------------------------------ state
  const DEFAULTS = {
    phase: 0,
    reveal: 0,
    rack: 0,
    cards: 0,
    tape: '',
    feed: 0,
    tapeGrow: 1,
    cog: 0,
    dig: '',
    digB: '',
    digMix: 0,
    digOut: 0,
    digSrc: 'slot',
    digGlow: 0,
    digFade: 0,
    readout: 'idle',
    busy: 0,
    blockMsg: '',
    blockA: 0,
    blockB: 0,
    blockMix: 0,
    blockFill: 99,
    blockFade: 0,
    regs: 0,
    regMsg: 'fox',
    regBlock: 0,
    round: 0,
    ff: 0,
    regGrow: 1,
    regReset: 0,
    hrow: 0,
    hMsg: 'fox',
    hBlock: 0,
    hMix: 0,
    hGrow: 1,
    rackSet: 'fox',
    rackB: 'fox',
    rackMix: 0,
    rackPrint: 4,
  };
  const state = { ...DEFAULTS };

  let visDirty = true;
  function vis(o, on) {
    if (o.visible !== on) {
      o.visible = on;
      visDirty = true;
    }
  }
  // label-layout tests each mesh's own .visible, never its ancestors'
  function syncOccluders() {
    if (!visDirty) return;
    visDirty = false;
    group.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      let on = true;
      for (let p = o; p && p !== group; p = p.parent) {
        if (!p.visible) {
          on = false;
          break;
        }
      }
      if (o.userData.canOcclude === undefined) o.userData.canOcclude = !o.userData.noOcclude;
      o.userData.noOcclude = !on || !o.userData.canOcclude || o.material?.transparent === true;
    });
  }

  const _v = new THREE.Vector3();
  const _w = new THREE.Vector3();
  const colOf = (kind) => C[kind];
  const blockKind = (b, i) => (i < b.msgBytes ? 'msg' : i === b.mark ? 'mark' : b.last && i >= 56 ? 'len' : 'pad');

  function applyTape(s) {
    const msg = s.tape ? MESSAGES[s.tape] : '';
    for (let i = 0; i < tape.n; i++) {
      if (i >= msg.length || s.tapeGrow <= 0) {
        tape.hide(i);
        continue;
      }
      const x = X_IN + (i + 0.5 - s.feed) * P;
      if (x < X_IN - 0.05 || x > X_END + 0.05) {
        tape.hide(i);
        continue;
      }
      const sc = clamp01((X_END + 0.05 - x) / 0.1) * smooth(s.tapeGrow);
      let code = msg.charCodeAt(i);
      let rx = 0;
      let glow = 0;
      if (s.tape === 'fox' && i === 40 && s.cog > 0) {
        rx = flipRx(s.cog);
        if (s.cog >= 0.5) code = 99; // 'c'
        glow = 0.9 * Math.max(tri(s.cog), s.cog >= 1 ? 0.6 : 0);
      }
      tape.put(i, x, YT, ZT, rx, sc, charG(code), C.msg, glow);
    }
    tape.commit();
    hub.rotation.z = -s.feed * 0.32;
  }

  function applyBlock(s) {
    vis(tray, s.reveal > 0.5);
    if (!s.blockMsg || s.reveal < 0.5) {
      for (let i = 0; i < 64; i++) block.hide(i);
      block.commit();
      return;
    }
    const tr = TR[s.blockMsg];
    const bA = tr.blocks[s.blockA];
    const bB = tr.blocks[s.blockB];
    for (let i = 0; i < 64; i++) {
      const q = clamp01((s.blockFill - i) / 2.5);
      if (q <= 0) {
        block.hide(i);
        continue;
      }
      const [x, y, z] = traySlot(i);
      const ft = bA === bB ? 0 : stag(s.blockMix, i, 64);
      const b = ft >= 0.5 ? bB : bA;
      const kind = blockKind(b, i);
      const byte = b.bytes[i];
      const g = kind === 'msg' ? charG(byte) : hexG(byte);
      const fade = 1 - stag(s.blockFade, i, 64);
      let px = x;
      let py = y;
      let pz = z;
      let sc = fade;
      if (q < 1) {
        const k = smooth(q);
        if (kind === 'msg' && s.blockFill < 64 + 2.5) {
          // flown in from the intake mouth
          px = lerp(intakeLocal.x, x, k);
          py = lerp(intakeLocal.y, y, k) + Math.sin(Math.PI * k) * 0.12;
          pz = lerp(intakeLocal.z, z, k) + Math.sin(Math.PI * k) * 0.1;
          sc *= lerp(0.7, 1, k);
        } else {
          pz = z + (1 - k) * 0.22;
          sc *= k;
        }
      }
      const glow = (1 - q) * 0.9 + (kind === 'mark' || kind === 'len' ? 0.25 : 0) + tri(ft) * 0.8;
      block.put(i, px, py, pz, flipRx(ft), sc, g, colOf(kind), glow);
    }
    block.commit();
  }

  function putWord(set, i0, w, x, yTop, z, rx, sc, color, glow) {
    const bs = wordBytes(w);
    for (let r = 0; r < 4; r++) set.put(i0 + r, x, yTop - r * P, z, rx, sc, hexG(bs[r]), color, glow);
  }

  function applyRegs(s) {
    const on = s.regs > 0 && s.reveal > 0.5;
    if (!on) {
      for (let i = 0; i < 36; i++) regs.hide(i);
      regs.commit();
      heads.forEach((h) => {
        h.g.position.y = gantryY - 0.035;
        h.mat.emissiveIntensity = 0.3;
      });
      return;
    }
    const blk = TR[s.regMsg].blocks[s.regBlock];
    const R = blk.regs;
    const grow = smooth(s.regGrow);
    let stamp = 0;
    for (let i = 32; i < 36; i++) regs.hide(i);
    if (s.ff > 0) {
      const d = smooth(clamp01(s.ff / 0.5));
      const sc = (1 - smooth(clamp01((s.ff - 0.4) / 0.2))) * grow;
      for (let j = 0; j < 8; j++) {
        const x = regSlot(j);
        putWord(regs, j * 4, R[64][j], x, lerp(RY, HY, d), lerp(RZ, HZ + 0.04, d), 0, sc, C.reg, 0.3 * d);
      }
    } else if (s.regReset > 0) {
      for (let j = 0; j < 8; j++) {
        const ft = stag(s.regReset, j, 8);
        const w = ft >= 0.5 ? R[0][j] : R[64][j];
        putWord(regs, j * 4, w, regSlot(j), RY, RZ, flipRx(ft), grow, C.reg, tri(ft) * 0.8);
      }
    } else {
      const r = clamp01(s.round / 64) * 64;
      const k = Math.min(Math.floor(r), 64);
      const f = k >= 64 ? 0 : r - k;
      if (k >= 64 || f <= 0) {
        for (let j = 0; j < 8; j++) putWord(regs, j * 4, R[k][j], regSlot(j), RY, RZ, 0, grow, C.reg, 0);
      } else {
        const cur = R[k];
        const nxt = R[k + 1];
        const sh = smooth(clamp01(f / 0.5));
        stamp = clamp01((f - 0.45) / 0.35);
        for (let j = 0; j < 8; j++) {
          let w = cur[j];
          let rx = 0;
          let glow = 0;
          let sc = grow;
          let y = RY;
          let color = C.reg;
          if (j === 7) {
            sc *= 1 - sh;
            y -= sh * 0.06;
          }
          if (j === 3) {
            // D slides into E's place and the mixer rewrites it: e = d + T1
            const ft = clamp01((stamp - 0.25) / 0.5);
            rx = flipRx(ft);
            if (ft >= 0.5) {
              w = nxt[4];
              color = C.regNew;
            }
            glow = tri(stamp) * 1.2;
          }
          putWord(regs, j * 4, w, regSlot(j + sh), y, RZ, rx, sc, color, glow);
        }
        // the new A drops in from the mixer: a = T1 + T2
        const a = smooth(clamp01(stamp / 0.6));
        putWord(regs, 32, nxt[0], regSlot(0), RY + (1 - a) * 0.1, RZ, 0, a * grow, C.regNew, tri(stamp) * 1.2);
      }
    }
    regs.commit();
    heads.forEach((h) => {
      h.g.position.y = gantryY - 0.035 - 0.03 * tri(stamp);
      h.mat.emissiveIntensity = 0.3 + 2.4 * tri(stamp);
    });
  }

  function applyH(s) {
    const on = s.hrow > 0 && s.reveal > 0.5;
    const taken = false; // the plate is a read-out of the summed row
    const blk = TR[s.hMsg].blocks[s.hBlock];
    for (let j = 0; j < 8; j++) {
      if (!on || taken) {
        for (let r = 0; r < 4; r++) hrow.hide(j * 4 + r);
        continue;
      }
      const ft = stag(s.hMix, j, 8);
      const w = ft >= 0.5 ? blk.Hout[j] : blk.Hin[j];
      putWord(hrow, j * 4, w, regSlot(j), HY, HZ, flipRx(ft), smooth(s.hGrow), C.h, tri(ft) * 1.1 + (ft >= 1 ? 0.25 : 0));
    }
    hrow.commit();
  }

  const digestOf = (key) => TR[key]?.digest;
  function applyPlate(s) {
    const show = !!s.dig && s.digOut > 0;
    vis(plateG, show);
    if (!show) {
      for (let k = 0; k < 32; k++) plate.hide(k);
      plate.commit();
      return;
    }
    const A = digestOf(s.dig);
    const B = digestOf(s.digB || s.dig);
    const fromH = s.digSrc === 'h';
    const lift = fromH ? 0 : (1 - smooth(s.digOut)) * PL_DROP;
    plateG.position.set(PL.x, PL.y - lift, PL.z);
    const backK = fromH ? smooth(clamp01((s.digOut - 0.55) / 0.45)) : 1;
    const fadeK = 1 - smooth(s.digFade);
    plateBack.scale.setScalar(Math.max(backK * fadeK, 0.002));
    vis(blade, !fromH);
    plateRimMat.emissiveIntensity = 0.5 + s.digGlow * 1.5;
    for (let k = 0; k < 32; k++) {
      const ft = A[k] === B[k] ? 0 : stag(s.digMix, k, 32);
      const byte = ft >= 0.5 ? B[k] : A[k];
      plateSlot(k, _v);
      if (fromH) {
        // each byte flies from its place in the summed starting values
        const j = k >> 2;
        const r = k & 3;
        _w.set(regSlot(j), HY - r * P, HZ);
        const t = smooth(stag(s.digOut, k, 32, 0.8));
        _v.lerpVectors(_w, _v, t);
        _v.z += Math.sin(Math.PI * t) * 0.25;
      } else {
        _v.y -= lift;
      }
      plate.put(k, _v.x, _v.y, _v.z, flipRx(ft), fadeK, hexG(byte), C.dig, s.digGlow + tri(ft) * 0.9);
    }
    plate.commit();
  }

  function applySched(s) {
    const on = s.reveal > 0.5;
    vis(sched, on);
    if (!on) return;
    const running = s.regs > 0 && s.ff <= 0 && s.regReset <= 0 && s.round > 0 && s.round < 64;
    const cur = running ? Math.floor(s.round) : -1;
    const c = new THREE.Color();
    for (let i = 0; i < SCH_N; i++) {
      const base = i < 16 ? C.msg : C.reg;
      if (i === cur) c.set(0xffffff);
      else if (running && i < cur) c.set(base).multiplyScalar(0.55);
      else c.set(base).multiplyScalar(s.round >= 64 || s.ff > 0 ? 0.55 : 0.16);
      sched.setColorAt(i, c);
    }
    sched.instanceColor.needsUpdate = true;
    const blk = TR[s.regMsg].blocks[s.regBlock];
    const n = TR[s.regMsg].blocks.length;
    const rn = s.regs > 0 ? (s.ff > 0 || s.round >= 64 ? 64 : Math.floor(s.round) + (s.round > 0 ? 1 : 0)) : 0;
    const wt = running ? `W${String(cur).padStart(2, '0')} = ${blk.W[cur].toString(16).padStart(8, '0')}` : s.ff > 0 ? 'ADD  →  H0..H7' : '';
    counter.redraw(s.regReset > 0 ? 0 : rn, s.regBlock + 1, n, wt);
  }

  function applyRack(s) {
    vis(rackG, s.rack > 0);
    vis(cardsG, s.cards > 0);
    if (s.rack <= 0) return;
    header.redraw(s.rackMix >= 0.5 ? s.rackB : s.rackSet);
    rackRows.forEach((row, ai) => {
      const A = RACK_BYTES[s.rackSet][ai];
      const B = RACK_BYTES[s.rackB][ai];
      const pr = clamp01(s.rackPrint - ai);
      for (let k = 0; k < row.a.bytes; k++) {
        const g = smooth(stag(pr, k, row.a.bytes, 0.8));
        if (g <= 0) {
          row.tiles.hide(k);
          continue;
        }
        const ft = A[k] === B[k] ? 0 : stag(s.rackMix, k, row.a.bytes);
        const [x, y, z] = row.slot(k);
        const same = ai === 1 && s.cards > 0;
        const glow = (1 - g) * 0.8 + tri(ft) * 0.9 + (same ? 0.35 : 0);
        row.tiles.put(k, x, y, z + (1 - g) * 0.12, flipRx(ft), g, hexG(ft >= 0.5 ? B[k] : A[k]), same ? 0xffd27a : C.dig, glow);
      }
      row.tiles.commit();
      row.lampMat.emissiveIntensity = pr >= 1 ? 1.1 : 0;
    });
    cards[0].rimMat.emissiveIntensity = 0.15 + 2.0 * (1 - s.rackMix);
    cards[1].rimMat.emissiveIntensity = 0.15 + 2.0 * s.rackMix;
  }

  function apply() {
    const s = state;
    vis(lid, s.reveal < 0.5);
    vis(inside, s.reveal > 0.5);
    readout.redraw(s.readout);
    ledMat.emissiveIntensity = 0.4 + s.busy * (1.2 + Math.cos(s.phase * Math.PI * 2 * 12) * 0.8);
    applyTape(s);
    applyBlock(s);
    applyRegs(s);
    applyH(s);
    applyPlate(s);
    applySched(s);
    applyRack(s);
    syncOccluders();
  }
  apply();

  function pose(partial = {}) {
    Object.assign(state, DEFAULTS, partial);
    apply();
  }

  return {
    group,
    parts: { unit, lid, inside, tray, plateG, rackG, cardsG, feedG },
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
