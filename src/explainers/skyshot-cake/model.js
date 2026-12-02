import * as THREE from 'three';
import { studioPlinth } from '../../framework/parts.js';
import { clamp01, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A 30-shot "sky shot" box (a firework cake): thirty paper mortar tubes glued
// into a block, wired in series by ONE chain fuse that snakes along the base,
// each tube holding a lift charge and a paper ball shell with its own time fuse.
//
// PROPORTIONS — one scale, 0.1 units per real centimetre:
//   tube        2.5 cm outer / ~1.9 cm bore x 13 cm tall (height : width ~ 5 : 1)
//   block       6 columns x 5 rows = 30 tubes; columns are paired either side of
//               a narrow fuse lane, so the fuse can reach a port in every tube
//   box         ~19 x 14.5 x 13.7 cm printed card sleeve with a paper top
//   shell       1.7 cm paper ball sitting on the lift charge at the tube's foot
// Tube-local frame: y = 0 at the tube's foot (on the base board). The featured
// tube F (front row, far right) is the one cut in half; its cut keeps the BACK
// half (z <= its axis), so cameras on the +z side look straight at the section.
//
// The fuse runs front -> back up lane 0, U-turns behind the block into lane 1,
// back -> front, U-turns in front into lane 2, front -> back. Every tube's
// short branch fuse leaves the main fuse at a junction and enters a port at
// the tube's foot. A tube fires when the burn reaches its branch, so the
// firing order and the pauses ARE the fuse's geometry (arc length = time).
//
// Scope: this models how the product WORKS — the order of the burns. No
// compositions or quantities are stated anywhere in the copy.

// --- layout constants ---------------------------------------------------------
const PLINTH_H = 0.2;
const BASE_T = 0.05;
const Y0 = PLINTH_H + BASE_T; // tube feet
const R_O = 0.125;
const R_I = 0.097;
const TUBE_H = 1.3;
const LANE = 0.07;
const PAIR_W = 4 * R_O + LANE;
const ROW_P = 2 * R_O + 0.004;
const MARGIN = 0.075;
const HX = 1.5 * PAIR_W + MARGIN; // inner half-width of the sleeve
const HZ = 2 * ROW_P + R_O + MARGIN; // inner half-depth
const WALL = 0.014;
const HXO = HX + WALL;
const HZO = HZ + WALL;
const BOX_TOP = Y0 + TUBE_H + 0.018;
// tube-local heights
const PLUG_TOP = 0.11;
const LIFT_TOP = 0.185;
const PORT_Y = 0.2;
const YP = Y0 + PORT_Y; // the fuse's height in the lanes
const SHELL_R = 0.085;
const SHELL_T = 0.007;
const SHELL_C = 0.302;
const TF_R = 0.012;
const TF_OUT = 0.045; // time fuse below the shell
const TF_IN = 0.05; // ...and inside it, reaching the burst charge
const TF_LEN = TF_OUT + TF_IN;
const STUB_H = 0.27; // height the block is sliced at for the plan section
const FUSE_R = 0.012;
const TURN_RC = 0.05;
const TURN_Z = 2 * ROW_P + R_O + MARGIN / 2;
const HOLD_Y = 7; // "in the air" steps hold one shell here, far above the box
const BURST_Y = 5.2;

const F_COL = 5;
const F_ROW = 4;

// finale (whole box) and plan-section sequence timings, as lap fractions
const FIN = { f0: 0.02, f1: 0.8, climb: 0.045, life: 0.075, rearm0: 0.94, rearm1: 0.99 };
const SEQ = { f0: 0.03, f1: 0.85, rearm0: 0.9, rearm1: 0.98 };
const SLOTS = 10; // concurrent shots in the effect pools (shot rank % SLOTS)

const frac = (x) => x - Math.floor(x);
const lerp = (a, b, t) => a + (b - a) * t;
const linspace = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

const colX = (c) => {
  const p = Math.floor(c / 2);
  return (p - 1) * PAIR_W + (c % 2 ? 1 : -1) * (LANE / 2 + R_O);
};
const laneX = (p) => (p - 1) * PAIR_W;
const rowZ = (r) => (r - 2) * ROW_P;
const LANE_DIR = [-1, 1, -1]; // lane 0 runs front -> back (-z), etc.

// --- canvas textures ------------------------------------------------------------
function canvasTex(w, h, draw, { repeat = [1, 1], srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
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

function paperNoise(ctx, w, h, amt, seed) {
  const r = rng(seed);
  for (let i = 0; i < w * h * 0.03; i++) {
    const v = r() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${amt * r()})`;
    ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}

function star5(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

// a painted firework burst: radial strokes fading outward
function paintBurst(ctx, x, y, r, col, seed, rays = 40) {
  const R = rng(seed);
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * TAU + R() * 0.08;
    const l = r * (0.65 + R() * 0.35);
    const g = ctx.createLinearGradient(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.35, col);
    g.addColorStop(1, 'rgba(255,255,255,0.9)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 2 + R() * 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.12, y + Math.sin(a) * r * 0.12);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
    ctx.fillStyle = '#fff8e0';
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * l, y + Math.sin(a) * l, 2.2, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function nightSky(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#120f3a');
  g.addColorStop(0.62, '#3a1250');
  g.addColorStop(1, '#8a1846');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const r = rng(3);
  ctx.fillStyle = 'rgba(255,240,210,0.7)';
  for (let i = 0; i < 90; i++) ctx.fillRect(r() * w, r() * h * 0.7, 1.5, 1.5);
}

function boldText(ctx, text, x, y, size, fill, stroke, lw = 10) {
  ctx.font = `900 ${size}px "Arial Black", Impact, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = lw;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function frontPrint() {
  return canvasTex(1024, 760, (ctx, w, h) => {
    nightSky(ctx, w, h);
    paintBurst(ctx, 170, 170, 150, 'rgba(255,70,90,0.95)', 1);
    paintBurst(ctx, 860, 150, 130, 'rgba(90,255,140,0.95)', 2);
    paintBurst(ctx, 560, 110, 95, 'rgba(255,205,80,0.95)', 3, 30);
    paintBurst(ctx, 330, 360, 80, 'rgba(120,170,255,0.95)', 4, 26);
    paintBurst(ctx, 760, 380, 85, 'rgba(255,120,230,0.95)', 5, 26);
    // gold band + wordmark
    ctx.fillStyle = '#e8b33c';
    ctx.fillRect(0, h - 250, w, 12);
    ctx.fillRect(0, h - 70, w, 10);
    boldText(ctx, 'SKY SHOT', w / 2, h - 175, 150, '#ffd768', '#4a0c1c', 16);
    // 30 SHOTS badge
    ctx.fillStyle = '#d8262f';
    star5(ctx, 150, h - 330, 95);
    ctx.fillStyle = '#ffe08a';
    star5(ctx, 150, h - 330, 74);
    boldText(ctx, '30', 150, h - 342, 64, '#b3141c', '#ffe08a', 4);
    ctx.font = '900 22px "Arial Black", Impact, sans-serif';
    ctx.fillStyle = '#b3141c';
    ctx.fillText('SHOTS', 150, h - 300);
    boldText(ctx, 'MULTI COLOUR', w / 2 + 120, h - 300, 46, '#ffffff', '#2a0b3c', 8);
    ctx.font = '700 22px Arial, sans-serif';
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText('LIGHT THE FUSE AT ARM’S LENGTH  ·  STAND WELL BACK  ·  OUTDOOR USE ONLY', w / 2, h - 35);
    paperNoise(ctx, w, h, 0.07, 7);
  });
}

function sidePrint() {
  return canvasTex(740, 760, (ctx, w, h) => {
    nightSky(ctx, w, h);
    paintBurst(ctx, 200, 190, 140, 'rgba(255,205,80,0.95)', 11);
    paintBurst(ctx, 560, 300, 110, 'rgba(255,70,90,0.95)', 12, 34);
    ctx.fillStyle = '#e8b33c';
    ctx.fillRect(0, h - 250, w, 12);
    boldText(ctx, '30 SHOTS', w / 2, h - 165, 104, '#ffd768', '#4a0c1c', 14);
    // caution panel
    ctx.fillStyle = '#f2d23c';
    ctx.fillRect(70, h - 100, w - 140, 62);
    ctx.fillStyle = '#1b1b1b';
    ctx.font = '900 26px "Arial Black", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CAUTION · PLACE ON FLAT GROUND', w / 2, h - 69);
    paperNoise(ctx, w, h, 0.07, 9);
  });
}

function topPrint(holes) {
  return canvasTex(1024, 780, (ctx, w, h) => {
    nightSky(ctx, w, h);
    const R = rng(21);
    for (let i = 0; i < 7; i++)
      paintBurst(ctx, R() * w, R() * h, 60 + R() * 60, ['rgba(255,80,100,0.8)', 'rgba(100,255,150,0.8)', 'rgba(255,210,90,0.8)'][i % 3], 30 + i, 24);
    // a printed gold ring around every tube mouth
    ctx.strokeStyle = '#e8b33c';
    ctx.lineWidth = 7;
    for (const [x, z] of holes) {
      const cx = ((x + HXO) / (2 * HXO)) * w;
      const cy = ((z + HZO) / (2 * HZO)) * h;
      ctx.beginPath();
      ctx.arc(cx, cy, ((R_I + 0.012) / (2 * HXO)) * w, 0, TAU);
      ctx.stroke();
    }
    boldText(ctx, 'THIS SIDE UP', w / 2, h - 30, 30, '#ffe9b0', '#2a0b3c', 5);
    paperNoise(ctx, w, h, 0.06, 23);
  });
}

function kraftTube() {
  return canvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#a7835a';
    ctx.fillRect(0, 0, w, h);
    const r = rng(41);
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = `rgba(${r() < 0.5 ? '70,45,20' : '220,190,150'},${0.05 + r() * 0.08})`;
      ctx.fillRect(r() * w, 0, 1 + r() * 3, h);
    }
    // the rolled tube's outer seam
    ctx.fillStyle = 'rgba(60,38,18,0.45)';
    ctx.fillRect(w * 0.31, 0, 2, h);
    ctx.fillStyle = 'rgba(230,205,165,0.35)';
    ctx.fillRect(w * 0.31 + 2, 0, 3, h);
    paperNoise(ctx, w, h, 0.1, 43);
  });
}

function kraftLayers() {
  // concentric paper layers seen edge-on on a cut face (u = radius)
  return canvasTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#b08d62';
    ctx.fillRect(0, 0, w, h);
    const r = rng(5);
    for (let x = 0; x < w; x += 4 + r() * 5) {
      ctx.fillStyle = `rgba(70,45,20,${0.25 + r() * 0.3})`;
      ctx.fillRect(x, 0, 1.3, h);
    }
    paperNoise(ctx, w, h, 0.12, 3);
  });
}

function shellPaper() {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#9c7a52';
    ctx.fillRect(0, 0, w, h);
    // pasted paper strips, overlapping
    const r = rng(61);
    for (let i = 0; i < 70; i++) {
      ctx.save();
      ctx.translate(r() * w, r() * h);
      ctx.rotate(r() * Math.PI);
      ctx.fillStyle = `rgba(${150 + r() * 40},${115 + r() * 30},${70 + r() * 20},0.55)`;
      ctx.fillRect(-60, -9, 120, 18);
      ctx.strokeStyle = 'rgba(60,40,20,0.25)';
      ctx.strokeRect(-60, -9, 120, 18);
      ctx.restore();
    }
    paperNoise(ctx, w, h, 0.1, 63);
  });
}

function speckle(base, dots, seed) {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const r = rng(seed);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = dots[Math.floor(r() * dots.length)];
      ctx.globalAlpha = 0.25 + r() * 0.6;
      ctx.fillRect(r() * w, r() * h, 1 + r() * 1.6, 1 + r() * 1.6);
    }
    ctx.globalAlpha = 1;
  });
}

function fuseTex(repeat) {
  return canvasTex(
    128,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#2f8a3a';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1b5a24';
      ctx.lineWidth = 9;
      for (let x = -h; x < w + h; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + h, h);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(190,240,170,0.35)';
      ctx.lineWidth = 2;
      for (let x = -h + 8; x < w + h; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + h, h);
        ctx.stroke();
      }
    },
    { repeat: [repeat, 1] },
  );
}

// --- revolved rails (same construction as the skyshot rocket) -----------------
// A part is the region between an inner rail rin(y) and an outer rail rout(y),
// revolved over [phi0, phi0 + phiLen]. Groups: 0 outer, 1 inner, 2 end rings,
// 3 flat section faces of a partial revolve. Windings are checked against the
// intended normals, so FrontSide is safe everywhere.
function revolveRails({ ys, rin, rout, phi0 = 0, phiLen = TAU, seg = 64, skip = {} }) {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [[], [], [], []];
  const n = ys.length;
  const y0 = ys[0];
  const yN = ys[n - 1];
  const rMax = Math.max(...rout);
  const partial = phiLen < TAU - 1e-6;
  const vtx = (x, y, z, nx, ny, nz, u, v) => {
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    uv.push(u, v);
    return pos.length / 3 - 1;
  };
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _c = new THREE.Vector3();
  const tri = (g, a, b, c) => {
    _a.fromArray(pos, a * 3);
    _b.fromArray(pos, b * 3).sub(_a);
    _c.fromArray(pos, c * 3).sub(_a);
    const cx = _b.y * _c.z - _b.z * _c.y;
    const cy = _b.z * _c.x - _b.x * _c.z;
    const cz = _b.x * _c.y - _b.y * _c.x;
    const nx = nor[a * 3] + nor[b * 3] + nor[c * 3];
    const ny = nor[a * 3 + 1] + nor[b * 3 + 1] + nor[c * 3 + 1];
    const nz = nor[a * 3 + 2] + nor[b * 3 + 2] + nor[c * 3 + 2];
    if (cx * nx + cy * ny + cz * nz < 0) idx[g].push(a, c, b);
    else idx[g].push(a, b, c);
  };
  const grid = (g, rows, cols, base) => {
    for (let i = 0; i < rows - 1; i++)
      for (let j = 0; j < cols - 1; j++) {
        const a = base + i * cols + j;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        tri(g, a, b, d);
        tri(g, a, d, c);
      }
  };
  const surface = (g, rs, sign) => {
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(n - 1, i + 1);
      const dr = rs[i1] - rs[i0];
      const dy = ys[i1] - ys[i0];
      const l = Math.hypot(dr, dy) || 1;
      const pr = (dy / l) * sign;
      const py = (-dr / l) * sign;
      for (let j = 0; j <= seg; j++) {
        const p = phi0 + (phiLen * j) / seg;
        const s = Math.sin(p);
        const c = Math.cos(p);
        vtx(rs[i] * s, ys[i], rs[i] * c, pr * s, py, pr * c, p / TAU, (ys[i] - y0) / (yN - y0 || 1));
      }
    }
    grid(g, n, seg + 1, base);
  };
  const ring = (i, ny) => {
    const base = pos.length / 3;
    for (let j = 0; j <= seg; j++) {
      const p = phi0 + (phiLen * j) / seg;
      const s = Math.sin(p);
      const c = Math.cos(p);
      vtx(rin[i] * s, ys[i], rin[i] * c, 0, ny, 0, p / TAU, rin[i] / rMax);
      vtx(rout[i] * s, ys[i], rout[i] * c, 0, ny, 0, p / TAU, rout[i] / rMax);
    }
    for (let j = 0; j < seg; j++) {
      const a = base + j * 2;
      tri(2, a, a + 1, a + 3);
      tri(2, a, a + 3, a + 2);
    }
  };
  const cut = (p, sgn) => {
    const s = Math.sin(p);
    const c = Math.cos(p);
    const nx = c * sgn;
    const nz = -s * sgn;
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const v = (ys[i] - y0) / (yN - y0 || 1);
      vtx(rin[i] * s, ys[i], rin[i] * c, nx, 0, nz, rin[i] / rMax, v);
      vtx(rout[i] * s, ys[i], rout[i] * c, nx, 0, nz, rout[i] / rMax, v);
    }
    grid(3, n, 2, base);
  };
  if (!skip.outer) surface(0, rout, 1);
  if (!skip.inner) surface(1, rin, -1);
  if (!skip.bottom) ring(0, -1);
  if (!skip.top) ring(n - 1, 1);
  if (partial && !skip.cut) {
    cut(phi0, -1);
    cut(phi0 + phiLen, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const all = [];
  idx.forEach((list, g) => {
    if (list.length) geo.addGroup(all.length, list.length, g);
    all.push(...list);
  });
  geo.setIndex(all);
  return geo;
}

const HALF = { phi0: Math.PI / 2, phiLen: Math.PI }; // the kept back half (z <= 0)

function sphereRails(R, t, n = 19) {
  const ys = linspace(0, Math.PI, n).map((a) => -R * Math.cos(a));
  const Ri = R - t;
  return {
    ys,
    rout: ys.map((y) => Math.sqrt(Math.max(0, R * R - y * y))),
    rin: ys.map((y) => Math.sqrt(Math.max(0, Ri * Ri - y * y))),
  };
}

const hot = (r, g, b) =>
  new THREE.MeshBasicMaterial({
    color: new THREE.Color(r, g, b),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

// fuse material with a burn front along the tube's u (0 = start .. 1 = end)
function makeFuseMat(tex) {
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78 });
  m.userData.uBurn = { value: -1 };
  m.userData.uAsh = { value: 1 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBurn = m.userData.uBurn;
    sh.uniforms.uAsh = m.userData.uAsh;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vFuseU;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFuseU = uv.x;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFuseU;\nuniform float uBurn;\nuniform float uAsh;')
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\nif (vFuseU < uBurn) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.12, 0.11), uAsh);',
      );
  };
  return m;
}

export function buildSkyshotCake({ scene }) {
  const root = new THREE.Group();
  scene.add(root);

  const mesh = (geo, mat, parent) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // --- materials -------------------------------------------------------------------
  const tubeTex = kraftTube();
  const tubeMat = new THREE.MeshStandardMaterial({ map: tubeTex, roughness: 0.88 });
  const boreMat = new THREE.MeshStandardMaterial({ color: 0x57412c, roughness: 0.95 });
  const kraftCut = new THREE.MeshStandardMaterial({ map: kraftLayers(), roughness: 0.95 });
  const tubeMats = [tubeMat, boreMat, kraftCut, kraftCut];
  const clayMat = new THREE.MeshStandardMaterial({ map: speckle('#9a8f80', ['#6f675c', '#b7ad9e', '#857a6b'], 21), roughness: 0.96 });
  const clayCut = new THREE.MeshStandardMaterial({ map: speckle('#a59b8b', ['#8a806f', '#bcb3a4', '#776e60'], 22), roughness: 0.96 });
  const powderTex = speckle('#2b2b2e', ['#4a4a4f', '#151517', '#5a5650'], 31);
  const powderMat = new THREE.MeshStandardMaterial({ map: powderTex, roughness: 0.82, emissive: 0xff6a1a, emissiveIntensity: 0 });
  const powderCut = new THREE.MeshStandardMaterial({
    map: speckle('#5d5d63', ['#8c8c92', '#3c3c41', '#7a766e'], 32),
    roughness: 0.9,
    emissive: 0xff6a1a,
    emissiveIntensity: 0,
  });
  const boardMat = new THREE.MeshStandardMaterial({ map: speckle('#5a5650', ['#6d685f', '#46423c'], 51), roughness: 0.9 });
  const capMat = new THREE.MeshPhysicalMaterial({ color: 0xb8202a, roughness: 0.62, sheen: 0.6, sheenColor: new THREE.Color(0xff8a8a) });
  const shellMat = new THREE.MeshStandardMaterial({ map: shellPaper(), roughness: 0.86 });
  const shellInner = new THREE.MeshStandardMaterial({ color: 0x6e5338, roughness: 0.95 });
  const tfMat = new THREE.MeshStandardMaterial({ map: speckle('#5c5147', ['#3f362e', '#776a5c'], 71), roughness: 0.85 });
  const tfCut = new THREE.MeshStandardMaterial({ map: speckle('#2b2826', ['#45403b', '#141210'], 72), roughness: 0.85 });

  // --- stand ---------------------------------------------------------------------------
  const assembly = new THREE.Group(); // turntable pivot = box centre
  root.add(assembly);
  const plinth = studioPlinth({ w: 2.7, h: PLINTH_H, d: 2.4 });
  assembly.add(plinth);
  const board = mesh(new THREE.BoxGeometry(2 * HX, BASE_T, 2 * HZ), boardMat, assembly);
  board.position.y = PLINTH_H + BASE_T / 2;

  // --- the tube block ---------------------------------------------------------------
  const tubeGeo = revolveRails({ ys: [0, 0.4, 0.8, TUBE_H], rin: Array(4).fill(R_I), rout: Array(4).fill(R_O), seg: 48 });
  const stubGeo = revolveRails({ ys: [0, STUB_H], rin: [R_I, R_I], rout: [R_O, R_O], seg: 48 });
  const capGeo = new THREE.CircleGeometry(R_O - 0.006, 40).rotateX(-Math.PI / 2);
  const liftGeo = new THREE.CylinderGeometry(R_I - 0.001, R_I - 0.001, LIFT_TOP - PLUG_TOP, 32).translate(0, (LIFT_TOP - PLUG_TOP) / 2, 0);
  const fuseRepeat = 46;
  const tubes = [];
  for (let c = 0; c < 6; c++)
    for (let r = 0; r < 5; r++) {
      const x = colX(c);
      const z = rowZ(r);
      const pair = Math.floor(c / 2);
      const sgn = c % 2 ? 1 : -1; // +1: the tube sits on the +x side of its lane
      const full = mesh(tubeGeo, tubeMats, assembly);
      full.position.set(x, Y0, z);
      full.rotation.y = (c * 5 + r) * 1.7; // scatter the seams
      const stub = mesh(stubGeo, tubeMats, assembly);
      stub.position.copy(full.position);
      stub.rotation.y = full.rotation.y;
      const cap = mesh(capGeo, capMat, assembly);
      cap.position.set(x, Y0 + TUBE_H + 0.002, z);
      cap.castShadow = false;
      const lift = mesh(liftGeo, powderMat, assembly);
      lift.position.set(x, Y0 + PLUG_TOP, z);
      const glowMat = hot(0, 0, 0);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(R_I - 0.004, 28).rotateX(-Math.PI / 2), glowMat);
      glow.position.set(x, Y0 + LIFT_TOP + 0.004, z);
      glow.userData.permNoOcc = true;
      assembly.add(glow);
      // the branch fuse: junction on the main fuse -> port in the wall -> lift chamber
      const d = LANE_DIR[pair];
      const zj = z + (sgn < 0 ? -d : d) * 0.055;
      const portX = x - sgn * R_O;
      const stubCurve = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(laneX(pair), YP, zj),
          new THREE.Vector3(portX - sgn * 0.012, YP, lerp(zj, z, 0.75)),
          new THREE.Vector3(portX, YP, z),
          new THREE.Vector3(x - sgn * 0.045, YP, z),
        ],
        false,
        'centripetal',
      );
      const branchMat = makeFuseMat(fuseTex(3));
      const branch = mesh(new THREE.TubeGeometry(stubCurve, 24, FUSE_R * 0.85, 8, false), branchMat, assembly);
      tubes.push({ c, r, x, z, pair, sgn, zj, full, stub, cap, lift, glow, glowMat, stubCurve, branch, branchMat });
    }
  const tubeIndex = (c, r) => c * 5 + r;
  const F = tubeIndex(F_COL, F_ROW);
  const TF = tubes[F];

  // --- the chain fuse ---------------------------------------------------------------
  const fp = [];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const lx0 = laneX(0);
  // outside: free end lying on the plinth, rising to the port in the sleeve
  fp.push(V(lx0 + 0.07, PLINTH_H + 0.011, HZO + 0.33), V(lx0 + 0.04, PLINTH_H + 0.012, HZO + 0.22), V(lx0 + 0.016, PLINTH_H + 0.04, HZO + 0.12));
  fp.push(V(lx0 + 0.004, YP - 0.06, HZO + 0.045), V(lx0, YP, HZO - 0.004));
  const line = (x, z0, z1) => {
    const n = Math.max(2, Math.ceil(Math.abs(z1 - z0) / 0.05));
    for (let i = 1; i <= n; i++) fp.push(V(x, YP, lerp(z0, z1, i / n)));
  };
  const turn = (x0, x1, zs) => {
    const sx = Math.sign(x1 - x0);
    const zc = zs * (TURN_Z - TURN_RC);
    for (let i = 1; i <= 6; i++) {
      const th = (i / 6) * (Math.PI / 2);
      fp.push(V(x0 + sx * TURN_RC - sx * TURN_RC * Math.cos(th), YP, zc + zs * TURN_RC * Math.sin(th)));
    }
    const n = Math.ceil(Math.abs(x1 - x0 - 2 * sx * TURN_RC) / 0.05);
    for (let i = 1; i < n; i++) fp.push(V(lerp(x0 + sx * TURN_RC, x1 - sx * TURN_RC, i / n), YP, zs * TURN_Z));
    for (let i = 0; i <= 6; i++) {
      const th = (Math.PI / 2) * (1 - i / 6);
      fp.push(V(x1 - sx * TURN_RC + sx * TURN_RC * Math.cos(th), YP, zc + zs * TURN_RC * Math.sin(th)));
    }
  };
  line(lx0, HZO - 0.004, -(TURN_Z - TURN_RC));
  turn(lx0, laneX(1), -1);
  line(laneX(1), -(TURN_Z - TURN_RC), TURN_Z - TURN_RC);
  turn(laneX(1), laneX(2), 1);
  line(laneX(2), TURN_Z - TURN_RC, -(TURN_Z - 0.03));
  const fuseCurve = new THREE.CatmullRomCurve3(fp, false, 'centripetal');
  const fuseLen = fuseCurve.getLength();
  const fuseMat = makeFuseMat(fuseTex(Math.round(fuseLen * 40)));
  const fuse = mesh(new THREE.TubeGeometry(fuseCurve, 900, FUSE_R, 8, false), fuseMat, assembly);
  const fuseEnd0 = new THREE.Mesh(new THREE.SphereGeometry(FUSE_R, 10, 8), fuseMat);
  fuseEnd0.position.copy(fuseCurve.getPointAt(0));
  const fuseEnd1 = new THREE.Mesh(new THREE.SphereGeometry(FUSE_R, 10, 8), fuseMat);
  fuseEnd1.position.copy(fuseCurve.getPointAt(1));
  fuse.add(fuseEnd0, fuseEnd1);
  // where the fuse passes into the sleeve (start of the in-box run)
  let U_ENTRY = 0;
  // junction fraction for every tube; branch burn time as a fuse fraction
  const NS = 3000;
  const samples = Array.from({ length: NS + 1 }, (_, i) => fuseCurve.getPointAt(i / NS));
  for (let i = 0; i <= NS; i++)
    if (samples[i].z <= HZO) {
      U_ENTRY = i / NS;
      break;
    }
  for (const t of tubes) {
    const j = V(laneX(t.pair), YP, t.zj);
    let best = 0;
    let bd = Infinity;
    samples.forEach((p, i) => {
      const dd = p.distanceToSquared(j);
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    });
    t.uj = best / NS;
  }
  const STUB_DU = 0.1 / fuseLen;
  const order = tubes.map((_, k) => k).sort((a, b) => tubes[a].uj - tubes[b].uj);
  order.forEach((k, rank) => {
    tubes[k].rank = rank;
  });

  // fuse spark: hot bead + spits
  const fuseSpark = new THREE.Group();
  fuseSpark.add(new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 8), hot(3.2, 1.9, 0.6)));
  const spits = [];
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 6, 4), hot(3.4, 2.0, 0.6));
    s.userData.dir = V(Math.cos(i * 2.4), 0.7 + 0.3 * Math.sin(i), Math.sin(i * 2.4)).normalize();
    s.userData.seed = i / 9;
    fuseSpark.add(s);
    spits.push(s);
  }
  fuseSpark.traverse((o) => (o.userData.permNoOcc = true));
  assembly.add(fuseSpark);
  const sparkAnchor = new THREE.Object3D();
  assembly.add(sparkAnchor);

  // --- the printed sleeve + paper top ----------------------------------------------
  const wrap = new THREE.Group();
  assembly.add(wrap);
  const printMat = (map) =>
    new THREE.MeshPhysicalMaterial({ map, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.28, metalness: 0 });
  const cardIn = new THREE.MeshStandardMaterial({ color: 0x8f7a60, roughness: 0.9 });
  const frontMat = printMat(frontPrint());
  const sideMat = printMat(sidePrint());
  const WH = BOX_TOP - PLINTH_H;
  const panel = (w, d, faceMats, x, z) => {
    const m = mesh(new THREE.BoxGeometry(w, WH, d), faceMats, wrap);
    m.position.set(x, PLINTH_H + WH / 2, z);
    return m;
  };
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z
  panel(2 * HXO, WALL, [cardIn, cardIn, cardIn, cardIn, frontMat, cardIn], 0, HZ + WALL / 2);
  panel(2 * HXO, WALL, [cardIn, cardIn, cardIn, cardIn, cardIn, frontMat], 0, -HZ - WALL / 2);
  panel(WALL, 2 * HZ, [sideMat, cardIn, cardIn, cardIn, cardIn, cardIn], HX + WALL / 2, 0);
  panel(WALL, 2 * HZ, [cardIn, sideMat, cardIn, cardIn, cardIn, cardIn], -HX - WALL / 2, 0);
  // top sheet with a hole over every tube, each hole closed by a patch of the
  // same print (a fired tube tears its patch away)
  const holes = tubes.map((t) => [t.x, t.z]);
  const topMat = printMat(topPrint(holes));
  const patchMat = topMat.clone();
  const sheetShape = new THREE.Shape();
  sheetShape.moveTo(-HXO, -HZO);
  sheetShape.lineTo(HXO, -HZO);
  sheetShape.lineTo(HXO, HZO);
  sheetShape.lineTo(-HXO, HZO);
  sheetShape.closePath();
  const HOLE_R = R_I + 0.008;
  for (const [x, z] of holes) {
    const h = new THREE.Path();
    h.absarc(x, -z, HOLE_R, 0, TAU, true);
    sheetShape.holes.push(h);
  }
  const sheetUV = (geo) => {
    const p = geo.attributes.position;
    const uv = [];
    for (let i = 0; i < p.count; i++) uv.push((p.getX(i) + HXO) / (2 * HXO), (p.getY(i) + HZO) / (2 * HZO));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return geo;
  };
  const sheet = mesh(sheetUV(new THREE.ShapeGeometry(sheetShape, 24)), topMat, wrap);
  sheet.rotation.x = -Math.PI / 2;
  sheet.position.y = BOX_TOP + 0.001;
  const patches = tubes.map((t) => {
    const g = new THREE.CircleGeometry(HOLE_R + 0.001, 32).translate(t.x, -t.z, 0);
    const m = mesh(sheetUV(g), patchMat, wrap);
    m.rotation.x = -Math.PI / 2;
    m.position.y = BOX_TOP + 0.0012;
    m.castShadow = false;
    return m;
  });
  // the fuse leaves through a small grommet in the front panel
  const grommet = mesh(new THREE.TorusGeometry(FUSE_R * 1.6, 0.004, 8, 24), new THREE.MeshStandardMaterial({ color: 0xd8c08a, roughness: 0.5, metalness: 0.3 }), wrap);
  grommet.position.set(lx0, YP, HZO + 0.002);

  // --- shell builder ------------------------------------------------------------
  // half: back half only (z <= 0) with its contents; split: two hemispheres
  function makeShell({ half = false, split = false } = {}) {
    const g = new THREE.Group();
    const H = half ? HALF : {};
    const rails = sphereRails(SHELL_R, SHELL_T);
    const halves = [];
    if (split) {
      for (const phi0 of [0, Math.PI]) {
        const pv = new THREE.Group();
        g.add(pv);
        mesh(revolveRails({ ...rails, phi0, phiLen: Math.PI, seg: 24 }), [shellMat, shellInner, shellInner, shellInner], pv);
        halves.push({ g: pv, dir: phi0 === 0 ? 1 : -1 });
      }
    } else {
      mesh(revolveRails({ ...rails, ...H, seg: half ? 30 : 48 }), [shellMat, shellInner, shellInner, kraftCut], g);
    }
    // time fuse, anchored at its inner end so it shortens from the outside
    const tfAnchor = new THREE.Group();
    tfAnchor.position.y = -SHELL_R + TF_IN;
    g.add(tfAnchor);
    mesh(
      revolveRails({ ys: [-TF_LEN, -TF_LEN / 2, 0], rin: [0, 0, 0], rout: Array(3).fill(TF_R), ...H, seg: 18, skip: { inner: true } }),
      [tfMat, tfMat, tfMat, tfCut],
      tfAnchor,
    );
    const emberMat = new THREE.MeshStandardMaterial({ color: 0x1a0c05, emissive: 0xff7424, emissiveIntensity: 0, roughness: 1 });
    const ember = mesh(
      revolveRails({ ys: [0, 0.006], rin: [0, 0], rout: [TF_R + 0.0008, TF_R + 0.0008], ...H, seg: 18, skip: { inner: true } }),
      emberMat,
      g,
    );
    ember.castShadow = false;
    const granMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.55, emissive: 0xff6a1a, emissiveIntensity: 0 });
    const contents = [];
    if (half) {
      const r1 = rng(77);
      const gp = [];
      const GR = SHELL_R - SHELL_T - 0.034;
      for (let y = -GR; y <= GR; y += 0.0085)
        for (let x = -GR; x <= GR; x += 0.0085)
          for (let z = -GR; z <= 0.001; z += 0.0085) {
            const jx = x + (r1() - 0.5) * 0.004;
            const jy = y + (r1() - 0.5) * 0.004;
            const jz = Math.min(0.0005, z + (r1() - 0.5) * 0.004);
            if (Math.hypot(jx, jy, jz) < GR) gp.push([jx, jy, jz]);
          }
      const gran = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.0042, 0), granMat, gp.length);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      gp.forEach((p, i) => {
        q.setFromEuler(e.set(r1() * 6, r1() * 6, r1() * 6));
        m4.compose(V(...p), q, V(1, 0.8 + r1() * 0.4, 1));
        gran.setMatrixAt(i, m4);
      });
      gran.castShadow = true;
      g.add(gran);
      contents.push(gran);
      // stars line the inside of the wall
      const SR = 0.0145;
      const RS = SHELL_R - SHELL_T - SR - 0.0015;
      const sp = [];
      const NF = 70;
      for (let i = 0; i < NF; i++) {
        const y = 1 - (2 * (i + 0.5)) / NF;
        const rad = Math.sqrt(1 - y * y);
        const a = i * 2.39996;
        const p = V(Math.cos(a) * rad, y, Math.sin(a) * rad).multiplyScalar(RS);
        if (p.z > 0.004) continue;
        if (p.y < -RS * 0.82) continue; // leave room for the time fuse
        sp.push(p);
      }
      const tints = [0x7a2a26, 0x3d5a34, 0x7a6428, 0x3b4a6e];
      const starsIn = new THREE.InstancedMesh(new THREE.SphereGeometry(SR, 12, 9), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }), sp.length);
      sp.forEach((p, i) => {
        m4.makeTranslation(p.x, p.y, p.z);
        starsIn.setMatrixAt(i, m4);
        starsIn.setColorAt(i, new THREE.Color(tints[i % tints.length]));
      });
      starsIn.castShadow = true;
      g.add(starsIn);
      contents.push(starsIn);
      const onCut = sp.filter((p) => p.z > -0.008 && Math.abs(p.y) < RS * 0.6);
      const pick = (onCut.length ? onCut : sp).reduce((a, b) => (b.x > a.x ? b : a));
      g.userData.starPos = pick.clone().setZ(pick.z + SR + 0.003);
    }
    const setBurn = (b, glow, charge = 0) => {
      const k = 1 - 0.96 * b;
      tfAnchor.scale.y = k;
      ember.position.y = tfAnchor.position.y - TF_LEN * k - 0.003;
      ember.visible = glow > 0.001;
      emberMat.emissiveIntensity = 2.8 * glow;
      granMat.emissiveIntensity = 3.0 * charge;
    };
    const tipY = (b) => tfAnchor.position.y - TF_LEN * (1 - 0.96 * b);
    setBurn(0, 0);
    return { group: g, tfAnchor, ember, halves, contents, setBurn, tipY };
  }

  // --- the featured tube, cut in half ----------------------------------------------
  const cutGroup = new THREE.Group();
  cutGroup.position.set(TF.x, Y0, TF.z);
  assembly.add(cutGroup);
  mesh(revolveRails({ ys: [0, 0.4, 0.8, TUBE_H], rin: Array(4).fill(R_I), rout: Array(4).fill(R_O), ...HALF, seg: 32 }), tubeMats, cutGroup);
  mesh(revolveRails({ ys: [0, PLUG_TOP], rin: [0, 0], rout: [R_I - 0.0005, R_I - 0.0005], ...HALF, seg: 32, skip: { inner: true } }), [clayMat, clayMat, clayMat, clayCut], cutGroup);
  const cutPowder = powderMat.clone();
  const cutLift = new THREE.Group();
  cutLift.position.y = PLUG_TOP;
  cutGroup.add(cutLift);
  mesh(
    revolveRails({ ys: [0, LIFT_TOP - PLUG_TOP], rin: [0, 0], rout: [R_I - 0.0005, R_I - 0.0005], ...HALF, seg: 32, skip: { inner: true } }),
    [cutPowder, cutPowder, cutPowder, powderCut],
    cutLift,
  );
  const gasMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const gasGlow = new THREE.Mesh(
    revolveRails({ ys: [0, 1], rin: [0, 0], rout: [R_I * 0.94, R_I * 0.94], ...HALF, seg: 24, skip: { inner: true } }),
    gasMat,
  );
  {
    const p = gasGlow.geometry.attributes.position;
    const cols = [];
    for (let i = 0; i < p.count; i++) {
      const k = 1 - 0.75 * clamp01(p.getY(i));
      cols.push(k, k, k);
    }
    gasGlow.geometry.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    gasMat.vertexColors = true;
  }
  gasGlow.position.y = LIFT_TOP;
  gasGlow.userData.permNoOcc = true;
  cutGroup.add(gasGlow);
  const cutShellHolder = new THREE.Group();
  cutShellHolder.position.y = SHELL_C;
  cutGroup.add(cutShellHolder);
  const cutShell = makeShell({ half: true });
  cutShellHolder.add(cutShell.group);
  const cutCapMat = capMat.clone();
  const cutCap = mesh(
    revolveRails({ ys: [TUBE_H, TUBE_H + 0.003], rin: [0, 0], rout: [R_O - 0.006, R_O - 0.006], ...HALF, seg: 32, skip: { inner: true } }),
    [cutCapMat, cutCapMat, cutCapMat, cutCapMat],
    cutGroup,
  );
  cutCap.castShadow = false;
  // the cut shell's materials fade back in when the tube is re-armed
  const cutShellMats = [];
  cutShell.group.traverse((o) => {
    if (o.isMesh) {
      const list = Array.isArray(o.material) ? o.material : [o.material];
      const own = list.map((m) => {
        const c = m.clone();
        cutShellMats.push(c);
        return c;
      });
      o.material = Array.isArray(o.material) ? own : own[0];
    }
  });
  // (setBurn drives the ember/granule materials it closed over — re-bind them)
  {
    const emberMesh = cutShell.ember;
    const gran = cutShell.contents[0];
    cutShell.setBurn = (b, glow, charge = 0) => {
      const k = 1 - 0.96 * b;
      cutShell.tfAnchor.scale.y = k;
      emberMesh.position.y = cutShell.tfAnchor.position.y - TF_LEN * k - 0.003;
      emberMesh.visible = glow > 0.001;
      emberMesh.material.emissiveIntensity = 2.8 * glow;
      gran.material.emissiveIntensity = 3.0 * charge;
    };
  }

  // --- the shell "in the air" (held in frame) -----------------------------------------
  const hold = new THREE.Group();
  hold.position.set(0, HOLD_Y, 0);
  root.add(hold);
  const heldCut = makeShell({ half: true });
  hold.add(heldCut.group);
  const heldFullHolder = new THREE.Group();
  hold.add(heldFullHolder);
  const heldFull = makeShell({ split: true });
  heldFullHolder.add(heldFull.group);

  // --- world-space effects --------------------------------------------------------------
  const fx = new THREE.Group();
  root.add(fx);
  const instanced = (geo, count) => {
    const m = new THREE.InstancedMesh(
      geo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      count,
    );
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.userData.permNoOcc = true;
    m.userData.noOcclude = true;
    const c = new THREE.Color(0, 0, 0);
    for (let i = 0; i < count; i++) m.setColorAt(i, c);
    fx.add(m);
    return m;
  };
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _v = new THREE.Vector3();
  const _w = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _c = new THREE.Color();
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

  // burst stars: SLOTS bursts x SPB stars x TR trail ghosts
  const SPB = 44;
  const TR = 3;
  const starFx = instanced(new THREE.SphereGeometry(0.032, 8, 6), SLOTS * SPB * TR);
  const r3 = rng(9);
  const starSeed = Array.from({ length: SPB }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / SPB;
    const rad = Math.sqrt(1 - y * y);
    const a = i * 2.39996 + r3() * 0.3;
    return { dir: V(Math.cos(a) * rad, y, Math.sin(a) * rad).normalize(), sp: 0.85 + r3() * 0.25, life: 0.62 + r3() * 0.3 };
  });
  const PAL = {
    red: new THREE.Color(2.8, 0.12, 0.06),
    green: new THREE.Color(0.4, 3.0, 0.6),
    gold: new THREE.Color(3.2, 1.8, 0.4),
    blue: new THREE.Color(0.45, 0.9, 3.4),
    silver: new THREE.Color(2.5, 2.5, 2.7),
    magenta: new THREE.Color(2.6, 0.3, 2.2),
    orange: new THREE.Color(3.2, 1.0, 0.15),
  };
  // strontium red, barium green, copper blue: saturated enough to survive bloom
  const COPY_COLS = [new THREE.Color(2.0, 0.04, 0.03), new THREE.Color(0.12, 2.0, 0.25), new THREE.Color(0.2, 0.45, 2.6)];
  const SCHEMES = [
    [PAL.red, PAL.gold],
    [PAL.green, PAL.silver],
    [PAL.gold, PAL.gold],
    [PAL.blue, PAL.silver],
    [PAL.magenta, PAL.green],
    [PAL.orange, PAL.red],
    [PAL.silver, PAL.blue],
    [PAL.green, PAL.gold],
  ];
  const burstAnchor = new THREE.Object3D();
  fx.add(burstAnchor);
  const _o = new THREE.Vector3();
  function drawBurst(slot, originIn, tau, cols, R, G, size = 1) {
    if (tau < 0) return;
    const origin = _o.copy(originIn); // callers pass the shared scratch vector
    starSeed.forEach((s, i) => {
      for (let k = 0; k < TR; k++) {
        const idx = (slot * SPB + i) * TR + k;
        const tt = tau - k * 0.018;
        if (tt < 0 || tt > s.life) continue;
        _v.copy(s.dir).multiplyScalar(R * s.sp * (1 - Math.exp(-4.2 * tt))).add(origin);
        _v.y -= G * tt * tt;
        if (slot === 0 && i === 9 && k === 0) burstAnchor.position.copy(_v);
        const b = win(tt, 0, 0.02) * (1 - win(tt, s.life - 0.16, s.life)) * (k === 0 ? 1 : 0.55 * (1 - k / TR));
        const sz = size * (k === 0 ? 1 : 0.75 - k * 0.12) * (0.75 + 0.35 * (1 - tt));
        _m.compose(_v, _q.identity(), _s.setScalar(sz));
        starFx.setMatrixAt(idx, _m);
        _c.copy(cols[i % cols.length]).multiplyScalar(b);
        starFx.setColorAt(idx, _c);
      }
    });
  }

  // flying shells + their time-fuse spark trails
  const shellFx = new THREE.InstancedMesh(new THREE.SphereGeometry(SHELL_R, 16, 12), shellMat, SLOTS);
  shellFx.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shellFx.frustumCulled = false;
  shellFx.userData.permNoOcc = true;
  fx.add(shellFx);
  const TRAIL_N = 12;
  const trailFx = instanced(new THREE.SphereGeometry(0.014, 6, 4), SLOTS * TRAIL_N);
  // per-slot muzzle flashes and burst flashes (plain meshes: few, and their materials vary)
  const coneGeo = (() => {
    const len = 0.7;
    const g = new THREE.ConeGeometry(0.11, len, 24, 6, true);
    g.translate(0, len / 2, 0); // base at y = 0, tip up
    const p = g.attributes.position;
    const cols = [];
    for (let i = 0; i < p.count; i++) {
      const k = Math.pow(1 - clamp01(p.getY(i) / len), 1.4);
      cols.push(2.6 * k, 1.5 * k, 0.45 * k);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    return g;
  })();
  const muzzles = [];
  const flashes = [];
  for (let i = 0; i < SLOTS; i++) {
    const mz = new THREE.Mesh(
      coneGeo,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    );
    mz.userData.permNoOcc = true;
    fx.add(mz);
    muzzles.push(mz);
    const fl = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), hot(0, 0, 0));
    fl.userData.permNoOcc = true;
    fx.add(fl);
    flashes.push(fl);
  }
  // relative-wind streaks past the held shell
  const STREAK_N = 36;
  const streaks = instanced(new THREE.CylinderGeometry(0.0018, 0.0018, 1, 5), STREAK_N);
  const r4 = rng(55);
  const streakSeed = Array.from({ length: STREAK_N }, () => {
    const a = r4() * TAU;
    const rr = 0.16 + r4() * 0.7;
    return { x: Math.cos(a) * rr, z: Math.sin(a) * rr * 0.7 - 0.15, ph: r4(), len: 0.1 + r4() * 0.18 };
  });
  // the held shell's time-fuse spits (individual meshes: verify can see them move)
  const holdSpits = [];
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 6, 4), hot(3.4, 2.0, 0.6));
    s.userData.dir = V(Math.cos(i * 2.4) * 0.5, -1, Math.sin(i * 2.4) * 0.5).normalize();
    s.userData.seed = i / 14;
    s.userData.permNoOcc = true;
    hold.add(s);
    holdSpits.push(s);
  }

  // --- callouts ------------------------------------------------------------------
  const labels = calloutSets(['exterior', 'tubes', 'internal', 'chain', 'lift', 'climb', 'burst']);
  const FZ = 0.004; // just proud of a section face
  labels.add('exterior', assembly, 'Printed card box', [0.55, 0.85, HZO + 0.002], -10, 90);
  labels.add('exterior', assembly, 'Paper top', [0.45, BOX_TOP, -0.25], 25, 80);
  labels.add('exterior', assembly, 'Fuse', fuseCurve.getPointAt(0.012).toArray(), -25, 80);

  labels.add('tubes', assembly, 'Rolled paper tube', [TF.x + R_O * 0.7, Y0 + 0.75, TF.z + R_O * 0.7], 0, 80);
  labels.add('tubes', assembly, 'Paper cap', [colX(4), Y0 + TUBE_H + 0.003, rowZ(2)], 30, 80);
  labels.add('tubes', assembly, 'Chain fuse', [lerp(laneX(1), laneX(2), 0.55), YP, TURN_Z], -20, 90);
  labels.add('tubes', assembly, 'Base board', [HX - 0.05, Y0 - 0.01, HZ - 0.02], -35, 80);

  labels.add('internal', cutGroup, 'Stars', [0, 0, 0], 15, 100);
  labels.add('internal', cutGroup, 'Burst charge', [0, SHELL_C, FZ], 150, 110);
  labels.add('internal', cutGroup, 'Paper shell', [SHELL_R * 0.72, SHELL_C + SHELL_R * 0.66, -0.01], 30, 80);
  labels.add('internal', cutGroup, 'Time fuse', [0.003, SHELL_C - SHELL_R - 0.022, FZ], -8, 120);
  labels.add('internal', cutGroup, 'Lift charge', [0.05, (PLUG_TOP + LIFT_TOP) / 2, FZ], -20, 100);
  labels.add('internal', cutGroup, 'Clay plug', [0.04, PLUG_TOP * 0.45, FZ], -35, 90);
  labels.add('internal', cutGroup, 'Fuse port', [-R_O + 0.012, PORT_Y, FZ], 200, 70);

  labels.add('chain', assembly, 'Burning front', [0, 0, 0], 30, 70);
  labels.add('chain', assembly, 'Chain fuse', [laneX(1), YP, 0.12], 25, 110);
  labels.add('chain', assembly, 'Branch into a tube', tubes[tubeIndex(3, 1)].stubCurve.getPointAt(0.45).toArray(), -20, 100);
  labels.add('chain', assembly, 'Longer loop, longer pause', [lerp(laneX(1), laneX(2), 0.5), YP, TURN_Z], -30, 80);

  labels.add('lift', cutGroup, 'Lift charge', [0.05, (PLUG_TOP + LIFT_TOP) / 2, FZ], -20, 100);
  labels.add('lift', cutGroup, 'Hot gas', [0.02, 0.36, FZ], 10, 100);
  labels.add('lift', cutGroup, 'Mortar tube', [R_O * 0.6, 0.95, -R_O * 0.3], 10, 80);

  labels.add('climb', hold, 'Time fuse burning', [0, 0, 0], -15, 100);
  labels.add('climb', hold, 'Burst charge', [0, 0, FZ], 155, 120);
  labels.add('climb', hold, 'Stars', heldCut.group.userData.starPos.toArray(), 25, 110);

  labels.add('burst', burstAnchor, 'Burning stars', [0, 0, 0], 20, 70);

  // label anchors that track moving things
  const internalStars = labels.sets.internal.find((c) => c.element.textContent.includes('Stars'));
  internalStars.position.copy(cutShell.group.userData.starPos).add(V(0, SHELL_C, 0));
  const climbTf = labels.sets.climb.find((c) => c.element.textContent.includes('Time fuse'));
  const chainFront = labels.sets.chain.find((c) => c.element.textContent.includes('Burning front'));

  // --- state + pose ----------------------------------------------------------------
  const DEFAULTS = {
    spin: 0,
    wrap: 1, // printed sleeve + paper top
    section: 0, // block sliced at the foot (plan section)
    cut: 0, // featured tube shown cut in half
    finale: -1, // >= 0: whole-box show, driven from this lap fraction
    seq: -1, // >= 0: plan-section firing sequence, lap fraction
    fuse: 0, // burn front on the main fuse (fraction of its length)
    spark: 0, // show the fuse spark
    stubF: 0, // featured tube's branch fuse burn, 0..1
    ash: 1,
    lift: 0, // featured tube's lift charge glow
    liftLeft: 1, // lift charge remaining
    gas: 0,
    rise: 0, // featured shell travel up the bore
    tf: 0, // featured shell's time fuse burnt
    tfGlow: 0,
    capF: 1,
    shellFade: 1,
    shellVisible: 1,
    muzzle: 0, // featured tube muzzle flash
    mode: 'box', // 'box' | 'hold'
    hold: 'cut', // which held shell: 'cut' | 'full'
    holdTf: 0,
    holdTfGlow: 0,
    charge: 0,
    holdRise: 0,
    open: 0,
    burst: -1,
    wind: 0,
    windPhase: 0,
    flow: 0,
  };
  const state = { ...DEFAULTS };

  const setOcc = (obj, vis) => {
    obj.visible = vis;
    obj.traverse((o) => {
      if (o.isMesh) o.userData.noOcclude = !vis || !!o.userData.permNoOcc;
    });
  };

  const fadeMats = (mats, f, key) => {
    const isOpaque = f >= 1;
    for (const m of mats) {
      m.opacity = f;
      if (m.transparent === isOpaque) {
        m.transparent = !isOpaque;
        m.depthWrite = isOpaque;
        m.needsUpdate = true;
      }
    }
    return key;
  };

  const shotTraj = (k, s, out) => {
    const t = tubes[k];
    const R = rng(1000 + k * 7);
    const ex = t.x * 1.6 + (R() - 0.5) * 0.9;
    const ez = t.z * 1.3 + (R() - 0.5) * 0.6;
    const ey = BURST_Y + (R() - 0.5) * 0.9;
    const y0 = Y0 + TUBE_H;
    out.set(lerp(t.x, ex, s), y0 + (ey - y0) * (1 - (1 - s) * (1 - s)), lerp(t.z, ez, s));
    return out;
  };

  function apply() {
    const P = state;
    const clock = P.finale >= 0 ? { u: P.finale, ...FIN } : P.seq >= 0 ? { u: P.seq, ...SEQ } : null;
    const isFin = P.finale >= 0;
    const sec = P.section >= 0.5;
    const cut = P.cut >= 0.5;
    const holdMode = P.mode === 'hold';

    assembly.rotation.y = P.spin;
    setOcc(wrap, P.wrap >= 0.5);
    setOcc(cutGroup, cut);
    hold.visible = holdMode;
    setOcc(heldCut.group, holdMode && P.hold === 'cut');
    setOcc(heldFullHolder, holdMode && P.hold === 'full');

    // fuse burn front
    const f = clock ? clamp01((clock.u - clock.f0) / (clock.f1 - clock.f0)) : P.fuse;
    const ash = clock ? 1 - win(clock.u, clock.rearm0, clock.rearm1) : P.ash;
    fuseMat.userData.uBurn.value = f > 0 ? f : -1;
    fuseMat.userData.uAsh.value = ash;

    // per-tube state
    const fireAt = (t) => clock.f0 + (t.uj + STUB_DU) * (clock.f1 - clock.f0);
    const capFade = isFin ? win(clock.u, FIN.rearm0, FIN.rearm1) : 1;
    fadeMats([capMat, patchMat], isFin && clock.u >= FIN.rearm0 ? Math.max(0.001, capFade) : 1);
    tubes.forEach((t, k) => {
      const age = clock ? clock.u - fireAt(t) : -1;
      const fired = clock && age >= 0 && !(isFin && clock.u >= FIN.rearm0);
      const isF = k === F;
      setOcc(t.full, !sec && !(cut && isF));
      setOcc(t.stub, sec);
      setOcc(t.cap, !sec && !(cut && isF) && !fired);
      setOcc(patches[k], P.wrap >= 0.5 && !fired);
      setOcc(t.lift, sec);
      // branch fuse burn
      const sb = clock ? clamp01((f - t.uj) / STUB_DU) : isF ? P.stubF : 0;
      t.branchMat.userData.uBurn.value = sb > 0 ? sb : -1;
      t.branchMat.userData.uAsh.value = ash;
      // plan-section: the lift charge flashes, burns away, and is re-armed
      let lg = 0;
      let left = 1;
      if (clock && !isFin && age >= 0) {
        lg = Math.exp(-age / 0.012) * win(age, 0, 0.002);
        left = Math.max(0.06, 1 - age / 0.008);
        left = lerp(left, 1, win(clock.u, SEQ.rearm0, SEQ.rearm1));
      }
      t.lift.scale.y = left;
      t.glow.visible = sec && lg > 0.002;
      t.glowMat.color.setRGB(2.6 * lg, 1.3 * lg, 0.35 * lg);
    });

    // the spark (main fuse, or the featured tube's branch)
    let sparkOn = false;
    if (clock) {
      sparkOn = f > 0.0005 && f < 0.9995;
      fuseSpark.position.copy(fuseCurve.getPointAt(clamp01(f)));
    } else if (P.spark) {
      if (P.stubF > 0.001 && P.stubF < 0.999) {
        sparkOn = true;
        fuseSpark.position.copy(TF.stubCurve.getPointAt(P.stubF));
      } else if (P.fuse > 0.0005 && P.fuse < 0.9995) {
        sparkOn = true;
        fuseSpark.position.copy(fuseCurve.getPointAt(P.fuse));
      }
    }
    fuseSpark.visible = sparkOn;
    const fl = frac(P.flow * 3 + f * 60 + P.stubF * 5 + (clock ? clock.u * 90 : 0));
    spits.forEach((s) => {
      const a = frac(fl + s.userData.seed);
      s.position.copy(s.userData.dir).multiplyScalar(0.07 * a);
      s.scale.setScalar(1 - a);
    });
    sparkAnchor.position.copy(fuseSpark.position);
    chainFront.position.copy(fuseSpark.position);

    // featured tube (cut): lift, gas, shell travel, cap, re-arm fade
    cutLift.scale.y = Math.max(0.04, P.liftLeft);
    cutPowder.emissiveIntensity = 1.6 * P.lift;
    powderCut.emissiveIntensity = 2.2 * P.lift;
    const shellBottom = SHELL_C + P.rise - SHELL_R;
    const gasH = Math.max(0.001, shellBottom - LIFT_TOP);
    gasGlow.scale.y = Math.min(gasH, TUBE_H - LIFT_TOP);
    gasGlow.visible = cut && P.gas > 0.002;
    gasMat.color.setRGB(1.15 * P.gas, 0.5 * P.gas, 0.13 * P.gas);
    cutShellHolder.position.y = SHELL_C + P.rise;
    cutShellHolder.visible = !!P.shellVisible;
    if (!P.shellVisible) cutShellHolder.traverse((o) => o.isMesh && (o.userData.noOcclude = true));
    fadeMats(cutShellMats, Math.max(0.001, P.shellFade));
    cutShell.setBurn(P.tf, P.tfGlow);
    setOcc(cutCap, cut && P.capF > 0.001);
    fadeMats([cutCapMat], Math.max(0.001, P.capF));

    // --- effects pools: reset everything, then draw what is live ---
    for (let i = 0; i < starFx.count; i++) starFx.setMatrixAt(i, ZERO);
    for (let i = 0; i < trailFx.count; i++) trailFx.setMatrixAt(i, ZERO);
    for (let i = 0; i < SLOTS; i++) {
      shellFx.setMatrixAt(i, ZERO);
      muzzles[i].visible = false;
      flashes[i].visible = false;
    }
    const drawMuzzle = (slot, x, y, z, e, scale = 1) => {
      if (e <= 0.002) return;
      const mz = muzzles[slot];
      mz.visible = true;
      mz.position.set(x, y, z);
      mz.scale.set(scale * (0.8 + 0.2 * e), scale * e * (0.9 + 0.1 * Math.sin(P.flow * 40)), scale * (0.8 + 0.2 * e));
      mz.material.opacity = 1;
      mz.material.color.setScalar(e);
    };
    const drawFlash = (slot, pos, a, size) => {
      if (a < 0 || a > 1) return;
      const fl2 = flashes[slot];
      fl2.visible = true;
      fl2.position.copy(pos);
      fl2.scale.setScalar(size * (0.15 + 0.85 * a));
      const k = (1 - a) * (1 - a);
      fl2.material.color.setRGB(1.5 * k, 1.0 * k, 0.45 * k);
    };

    if (clock && !isFin) {
      // plan section: a short flash above each stub as its lift charge fires
      tubes.forEach((t) => {
        const age = clock.u - fireAt(t);
        if (age < 0 || age > 0.03) return;
        drawMuzzle(t.rank % SLOTS, t.x, Y0 + STUB_H, t.z, 1 - age / 0.03, 0.55);
      });
    }

    if (isFin) {
      const u = clock.u;
      tubes.forEach((t, k) => {
        const age = u - fireAt(t);
        if (age < 0) return;
        const slot = t.rank % SLOTS;
        const mzY = Y0 + TUBE_H;
        drawMuzzle(slot, t.x, mzY, t.z, 1 - win(age, 0.002, 0.012), 1);
        if (age < FIN.climb) {
          const s = age / FIN.climb;
          shotTraj(k, s, _v);
          _m.compose(_v, _q.identity(), _s.setScalar(1));
          shellFx.setMatrixAt(slot, _m);
          for (let j = 1; j <= TRAIL_N; j++) {
            const sj = s - j * 0.022;
            if (sj < 0) break;
            shotTraj(k, sj, _w);
            const R = rng(k * 131 + j * 17);
            _w.x += (R() - 0.5) * 0.05 * j * 0.3;
            _w.z += (R() - 0.5) * 0.05 * j * 0.3;
            _w.y -= SHELL_R + 0.01 * j;
            const kb = Math.pow(1 - j / (TRAIL_N + 1), 1.4);
            _m.compose(_w, _q.identity(), _s.setScalar(0.6 + 0.6 * kb));
            trailFx.setMatrixAt(slot * TRAIL_N + j - 1, _m);
            _c.setRGB(3.0 * kb, 1.7 * kb, 0.5 * kb);
            trailFx.setColorAt(slot * TRAIL_N + j - 1, _c);
          }
        } else {
          const tau = (age - FIN.climb) / FIN.life;
          if (tau <= 1) {
            shotTraj(k, 1, _v);
            drawFlash(slot, _v, tau / 0.08, 0.55);
            const R = rng(k * 19 + 3);
            drawBurst(slot, _v, tau, SCHEMES[t.rank % SCHEMES.length], 1.0 + R() * 0.35, 1.1, 2.0);
          }
        }
      });
    } else if (cut) {
      // featured tube launch: muzzle flash at its mouth
      drawMuzzle(0, TF.x, Y0 + TUBE_H, TF.z, P.muzzle, 0.9);
    }

    // held shell (in the air)
    heldCut.setBurn(P.holdTf, P.holdTfGlow, P.charge);
    heldFull.setBurn(P.holdTf, P.holdTfGlow, 0);
    heldFullHolder.position.y = P.holdRise;
    const op = P.open;
    for (const h of heldFull.halves) {
      h.g.position.set(h.dir * 0.55 * op, 0.12 * op, 0);
      h.g.rotation.z = -h.dir * 1.1 * op;
    }
    heldFull.tfAnchor.visible = op < 0.02;
    heldFull.ember.visible = heldFull.ember.visible && op < 0.02;
    const shellUp = P.hold === 'cut' ? heldCut : heldFull;
    const tipY = shellUp.tipY(P.holdTf) + (P.hold === 'full' ? P.holdRise : 0);
    climbTf.position.set(0.0, tipY + 0.004, FZ);
    // once the burn is inside the shell, its sparks still spit out of the fuse hole
    const spitOn = holdMode && P.holdTfGlow > 0.01 && op < 0.02;
    const spitY = Math.min(tipY, -SHELL_R + (P.hold === 'full' ? P.holdRise : 0)) - 0.006;
    holdSpits.forEach((s) => {
      const a = frac(P.flow * 3 + s.userData.seed);
      s.visible = spitOn;
      s.position.set(s.userData.dir.x * 0.05 * a, spitY - (0.06 + 0.25 * P.wind) * a, s.userData.dir.z * 0.05 * a);
      s.scale.setScalar(1.2 * (1 - a));
    });
    if (holdMode && P.burst >= 0) {
      _v.set(0, HOLD_Y, 0);
      drawFlash(0, _v, P.burst / 0.07, 0.6);
      drawBurst(0, _v, P.burst, COPY_COLS, 1.45, 1.0, 1.2);
    }
    if (!(holdMode && P.burst >= 0) && !isFin) burstAnchor.position.set(0.9, HOLD_Y + 0.5, 0.3);

    // relative-wind streaks past the held shell
    streaks.visible = holdMode && P.wind > 0.001;
    streakSeed.forEach((s, i) => {
      const a = frac(P.windPhase + s.ph);
      _v.set(s.x, HOLD_Y + 0.9 - a * 1.9, s.z);
      _m.compose(_v, _q.identity(), _s.set(1, s.len, 1));
      streaks.setMatrixAt(i, _m);
      const k = P.wind * Math.sin(Math.PI * a) * 0.2;
      _c.setRGB(0.55 * k, 0.62 * k, 0.75 * k);
      streaks.setColorAt(i, _c);
    });

    for (const m of [starFx, trailFx, streaks]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    shellFx.instanceMatrix.needsUpdate = true;
  }
  // effects never block a callout's occlusion ray
  root.traverse((o) => {
    if (o.userData.permNoOcc) o.traverse((c) => (c.userData.noOcclude = true));
  });
  apply();

  return {
    group: root,
    state,
    parts: { assembly, wrap, cutGroup, cutShellHolder, hold, fuseSpark, tubes: tubes.map((t) => t.full) },
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    // pin EVERY scalar: defaults + the given overrides
    pin(partial = {}) {
      Object.assign(state, DEFAULTS, partial);
      apply();
    },
    setLabels: labels.setLabels,
    constants: { U_ENTRY, STUB_DU, F_UJ: TF.uj, HOLD_Y, FIN, SEQ, fuseLen, Y0, TUBE_H, F_POS: [TF.x, Y0, TF.z] },
  };
}
