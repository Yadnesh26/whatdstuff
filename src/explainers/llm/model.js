import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, tubeAlong } from '../../framework/geometry.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import { smudgeMap } from '../../framework/textures.js';

// How a large language model works, end to end, staged around the physical
// thing that actually runs one: an 8-GPU server node. Text is not a physical
// thing, so the data floats above the open chassis as parts (the nlp /
// binary-search precedent), but the story shape is zoom-in / reveal — a
// SEALED node with a fibre in, the lid off to show the GPUs, then the weights
// as a lattice above them, then one token's trip through it, then where those
// numbers came from (pretraining, the hall, preference tuning).
//
// Reference facts (Llama 3 Herd of Models, arXiv 2407.21783; InstructGPT,
// arXiv 2203.02155):
//  - Llama 3 70B: 80 layers, model width 8,192 numbers per token, 64 heads,
//    vocabulary ~128K (128,256 entries). 70.6 B parameters ≈ 140 GB in bf16:
//    more than one 80 GB H100 holds, so it is split across the node's GPUs
//    (tensor-parallel: every GPU holds a slice of EVERY layer — which is why
//    each lattice sheet is cut into 8 blocks, one over each GPU).
//  - Pretrained on 15T+ tokens; the 405B flagship on up to 16K H100s
//    (2,048 nodes × 8 GPUs).
//  - Assistant tuning: example dialogues (SFT) + people choosing the better
//    of two answers (reward model → RL).
//  - Backpropagation runs the error from the OUTPUT layer back down, so the
//    nudge ripple travels top sheet → bottom sheet.
// Disclosed illustrations: the cell values, attention weights, next-token
// odds, the single-example training step (real steps batch millions of
// tokens), the hall (a representative field of racks, not all 2,048 nodes).
// Token columns carry the true 8,192 cells (16 × 512 texels).
//
// Proportions: chassis 2.6 × 0.62 × 1.7 — a 19-inch rack node at ~5.4
// units/m (0.48 × 0.115 × 0.31 m scaled up the height for a 4U-ish HGX box).
// GPU modules 0.5 square on a 2 × 4 grid; racks in the hall use the same
// scale (cabinet 3.0 wide × 5.4 tall).

const ACCENT = 0xffb454;
const POS_RGB = [255, 170, 70];
const NEG_RGB = [70, 190, 255];
const ZERO_RGB = [18, 20, 26];

const PLINTH_H = 0.22;
const CH = { x0: -1.3, x1: 1.3, y0: PLINTH_H, y1: 0.84, z0: -0.85, z1: 0.85 };
const CH_W = CH.x1 - CH.x0;
const CH_H = CH.y1 - CH.y0;
const CH_D = CH.z1 - CH.z0;
const FLOOR_Y = CH.y0 + 0.03;

const GPU_X = [-0.84, -0.28, 0.28, 0.84];
const GPU_Z = [-0.24, 0.34];
const GPU_TOP = FLOOR_Y + 0.11;

// weight lattice: 80 sheets, each cut into 8 blocks (one per GPU) of 6 × 6
const SHEETS = 80;
const BLOCK_N = 6;
const PITCH = 0.08;
const CELL = 0.066;
const CELL_T = 0.007;
const STACK_Y0 = 1.06;
const STACK_DY = 0.018;
const STACK_TOP = STACK_Y0 + (SHEETS - 1) * STACK_DY;
const sheetY = (s) => STACK_Y0 + s * STACK_DY;

// tokens
const TOK = ['Why', 'is', 'the', 'sky', 'blue', '?', 'Light'];
const NEXT = 'from';
const NT = TOK.length;
const LAST = NT - 1;
const CHAR_W = 0.052;
const CHIP_PAD = 0.09;
const CHIP_GAP = 0.05;
const CHIP_H = 0.1;
const CHIP_D = 0.1;
const ROW_Y = 0.98;
const ROW_Z = 0.8;
const CHIP_TOP = ROW_Y + CHIP_H / 2;
const COL_W = 0.1;
const COL_H = 0.5;
const RISE_H = STACK_TOP + 0.12 - CHIP_TOP;

const chipW = (t) => CHIP_PAD + CHAR_W * t.length;
const ROW_W = TOK.reduce((a, t) => a + chipW(t), 0) + CHIP_GAP * (NT - 1);
const ROW_X0 = -ROW_W / 2 - 0.05;
const CHIP_X = [];
{
  let x = ROW_X0;
  for (const t of [...TOK, NEXT]) {
    CHIP_X.push(x + chipW(t) / 2);
    x += chipW(t) + CHIP_GAP;
  }
}

// illustrative attention of "Light" over itself and everything before it
const ATTN = [0.04, 0.03, 0.03, 0.3, 0.34, 0.08, 0.18];
// illustrative next-token odds after "Why is the sky blue? Light"
const ODDS = [
  ['from', 0.38],
  ['scatters', 0.21],
  ['is', 0.12],
  ['waves', 0.07],
  ['others', 0.22],
];

const REPLY = 'Light from the sun scatters off air, and blue scatters most.'.split(' ');
const PROMPT = 'Why is the sky blue?';

const lerp = (a, b, t) => a + (b - a) * t;
const frac = (x) => x - Math.floor(x);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cellRGB(x) {
  const k = Math.pow(Math.min(1, Math.abs(x)), 0.8);
  const to = x >= 0 ? POS_RGB : NEG_RGB;
  return ZERO_RGB.map((z, c) => Math.round(z + (to[c] - z) * k));
}

function canvasTex(canvas, { nearest = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (nearest) tex.magFilter = THREE.NearestFilter;
  return tex;
}

function textTexture(lines, { w = 256, h = 64, color = '#c9d0da', font = 600, size = 44, align = 'center', bg = null } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.font = `${font} ${size}px "Segoe UI", sans-serif`;
  const arr = Array.isArray(lines) ? lines : [lines];
  const x = align === 'left' ? size * 0.4 : w / 2;
  arr.forEach((ln, i) => ctx.fillText(ln, x, (h * (i + 0.5)) / arr.length + 2));
  return canvasTex(canvas);
}

function textPlane(lines, pw, ph, opts = {}) {
  const n = Array.isArray(lines) ? lines.length : 1;
  const px = 128 * n;
  const tex = textTexture(lines, {
    w: Math.round((px * pw) / ph),
    h: px,
    size: opts.size ?? 76,
    color: opts.color,
    font: opts.font,
    align: opts.align,
    bg: opts.bg,
  });
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mat);
}

// 16 × 512 texels, one per number: the column literally carries 8,192 cells
function columnTexture(seed, mix = null) {
  const r = rng(seed);
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(16, 512);
  let run = 0;
  let base = 0;
  for (let i = 0; i < 8192; i++) {
    if (i % 16 === 0 && run-- <= 0) {
      run = 2 + Math.floor(r() * 6);
      base = (r() + r() - 1) * 1.3;
    }
    let v = base + (r() - 0.5) * 0.7;
    if (mix) v = 0.5 * v + 0.5 * mix(i);
    const [cr, cg, cb] = cellRGB(Math.max(-1, Math.min(1, v)));
    img.data[i * 4] = cr;
    img.data[i * 4 + 1] = cg;
    img.data[i * 4 + 2] = cb;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvasTex(canvas);
}

// honeycomb intake mesh for the front bezel
function honeycombTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2b2f36';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.fillStyle = '#07080a';
  const R = 9;
  const dx = R * Math.sqrt(3) + 3;
  const dy = R * 1.5 + 2.6;
  for (let row = 0; row * dy < 256 + R; row++) {
    for (let col = 0; col * dx < 1024 + R; col++) {
      const cx = col * dx + (row % 2 ? dx / 2 : 0);
      const cy = row * dy;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        ctx.lineTo(cx + R * Math.cos(a), cy + R * Math.sin(a));
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  return canvasTex(canvas);
}

// the falling training-error curve on the front display
function lossTexture() {
  const w = 512;
  const h = 220;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0a0d10';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#26303a';
  ctx.lineWidth = 2;
  for (let k = 1; k < 4; k++) {
    ctx.beginPath();
    ctx.moveTo(0, (h * k) / 4);
    ctx.lineTo(w, (h * k) / 4);
    ctx.stroke();
  }
  const r = rng(7);
  ctx.strokeStyle = '#ffb454';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 4) {
    const t = x / w;
    // canvas y grows DOWNWARD: high error = small y, falling toward the floor
    const err = 0.72 * Math.exp(-t * 4.2) + 0.06 * (1 - t);
    const y = h * (0.86 - err) + (r() - 0.5) * 16 * (1 - 0.6 * t);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = '#7c8592';
  ctx.font = '600 26px "Segoe UI", sans-serif';
  ctx.fillText('ERROR', 14, 34);
  return canvasTex(canvas);
}

function htmlTag(text, css) {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText = `pointer-events:none;font:600 13px "Segoe UI",sans-serif;color:#e6e9ee;white-space:nowrap;${css || ''}`;
  const obj = new CSS2DObject(el);
  obj.visible = false;
  return obj;
}

function bubble(text, accent) {
  const obj = htmlTag(
    text,
    `background:rgba(16,18,23,.88);border:1px solid ${accent ? '#ffb454' : '#4a515c'};border-radius:12px;padding:7px 12px;white-space:normal;width:max-content;max-width:260px;line-height:1.35;transform:translateY(-50%);`,
  );
  return obj;
}

// shaft + cone pointing along local +Y, scaled to a length at pose time
function makeArrow(color, radius = 0.008, headR = 0.026, headL = 0.07) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });
  const g = new THREE.Group();
  const shaftGeo = new THREE.CylinderGeometry(radius, radius, 1, 10);
  shaftGeo.translate(0, 0.5, 0);
  const shaft = new THREE.Mesh(shaftGeo, mat);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(headR, headL, 14), mat);
  g.add(shaft, cone);
  const Y = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  g.userData.set = (from, to, t) => {
    dir.subVectors(to, from);
    const L = dir.length() * t;
    g.visible = t > 0.01;
    if (!g.visible) return;
    dir.normalize();
    g.position.copy(from);
    g.quaternion.setFromUnitVectors(Y, dir);
    shaft.scale.y = Math.max(0.001, L - headL);
    cone.position.y = Math.max(headL / 2, L - headL / 2);
  };
  return g;
}

// one InstancedMesh for a set of identical parts that never move relative to
// their parent — each draw call here used to be a separate Mesh
function instanced(geo, mat, placements) {
  const m = new THREE.InstancedMesh(geo, mat, placements.length);
  const o = new THREE.Object3D();
  placements.forEach(([x, y, z, ry = 0, rx = 0, rz = 0], i) => {
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz, 'ZYX');
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
  });
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function buildLlm({ scene }) {
  const group = new THREE.Group();
  scene.add(group);
  const labels = calloutSets(['exterior', 'inside', 'tokens', 'layers', 'predict', 'train', 'hall', 'tune']);

  const plinth = studioPlinth({ w: 3.6, h: PLINTH_H, d: 2.4, color: 0x15171b });
  plinth.position.y = PLINTH_H / 2;
  group.add(plinth);

  // ---------------------------------------------------------------- chassis
  const chassis = new THREE.Group();
  group.add(chassis);
  const powder = materials.paintedMetal(0x1e2127);
  powder.clearcoat = 0.25;
  powder.clearcoatRoughness = 0.5;
  powder.roughness = 0.62;
  const liner = materials.polymer(0x0f1114);
  const pan = beveledBox(CH_W, 0.03, CH_D, liner, 0.01);
  pan.position.set(0, CH.y0 + 0.015, 0);
  pan.receiveShadow = true;
  chassis.add(pan);
  for (const s of [-1, 1]) {
    const side = beveledBox(0.03, CH_H, CH_D, powder, 0.008);
    side.position.set(s * (CH_W / 2 - 0.015), CH.y0 + CH_H / 2, 0);
    chassis.add(side);
  }
  const back = beveledBox(CH_W, CH_H, 0.03, powder, 0.008);
  back.position.set(0, CH.y0 + CH_H / 2, CH.z0 + 0.015);
  chassis.add(back);

  // front bezel: honeycomb intake, rack ears with handles, display, LEDs, port
  const bezel = beveledBox(CH_W, CH_H, 0.04, powder, 0.012);
  bezel.position.set(0, CH.y0 + CH_H / 2, CH.z1 - 0.02);
  chassis.add(bezel);
  const comb = new THREE.Mesh(
    new THREE.PlaneGeometry(1.62, 0.44),
    new THREE.MeshStandardMaterial({ map: honeycombTexture(), roughness: 0.6, metalness: 0.4 }),
  );
  comb.position.set(-0.32, CH.y0 + CH_H / 2, CH.z1 + 0.001);
  chassis.add(comb);
  const trimMat = materials.brushedSteel(0xa8b0ba);
  trimMat.roughness = 0.5;
  const handleMat = materials.aluminum(0xb6bdc6);
  handleMat.roughness = 0.55;
  for (const s of [-1, 1]) {
    const ear = beveledBox(0.13, CH_H + 0.02, 0.05, trimMat, 0.012);
    ear.position.set(s * (CH_W / 2 + 0.05), CH.y0 + CH_H / 2 + 0.01, CH.z1 - 0.005);
    chassis.add(ear);
    const hx = s * (CH_W / 2 + 0.05);
    const h0 = CH.y0 + 0.14;
    const h1 = CH.y1 - 0.12;
    const handle = tubeAlong(
      [
        [hx, h0, CH.z1 + 0.02],
        [hx, h0 + 0.02, CH.z1 + 0.08],
        [hx, (h0 + h1) / 2, CH.z1 + 0.1],
        [hx, h1 - 0.02, CH.z1 + 0.08],
        [hx, h1, CH.z1 + 0.02],
      ],
      0.014,
      handleMat,
    );
    chassis.add(handle);
  }
  const earScrewAt = [];
  for (const s of [-1, 1]) {
    for (const y of [CH.y0 + 0.07, CH.y1 - 0.06]) earScrewAt.push([s * (CH_W / 2 + 0.05), y, CH.z1 + 0.022, 0, Math.PI / 2]);
  }
  const earScrewMat = materials.brushedSteel(0x7d858f);
  earScrewMat.roughness = 0.45;
  chassis.add(instanced(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 24), earScrewMat, earScrewAt));
  const seam = new THREE.Mesh(
    new THREE.BoxGeometry(CH_W - 0.2, 0.008, 0.006),
    new THREE.MeshBasicMaterial({ color: ACCENT }),
  );
  seam.position.set(0, CH.y0 + 0.05, CH.z1 + 0.003);
  chassis.add(seam);

  const DISP = { x: 0.86, y: 0.62, w: 0.46, h: 0.2 };
  const dispBezel = beveledBox(DISP.w + 0.05, DISP.h + 0.05, 0.02, materials.polymer(0x0c0e11), 0.01);
  dispBezel.position.set(DISP.x, DISP.y, CH.z1 + 0.008);
  chassis.add(dispBezel);
  const chatScreen = textPlane(['LLAMA 3 · 70B', 'GENERATING'], DISP.w, DISP.h, {
    color: '#ffb454',
    size: 46,
    bg: '#0a0d10',
  });
  chatScreen.position.set(DISP.x, DISP.y, CH.z1 + 0.02);
  chatScreen.material.transparent = false;
  chassis.add(chatScreen);
  // loss screen: geometry anchored at its LEFT edge so scale.x draws it on
  const lossTex = lossTexture();
  const lossGeo = new THREE.PlaneGeometry(DISP.w, DISP.h);
  lossGeo.translate(DISP.w / 2, 0, 0);
  const lossScreen = new THREE.Mesh(lossGeo, new THREE.MeshBasicMaterial({ map: lossTex }));
  lossScreen.position.set(DISP.x - DISP.w / 2, DISP.y, CH.z1 + 0.021);
  chassis.add(lossScreen);
  const lossBack = new THREE.Mesh(new THREE.PlaneGeometry(DISP.w, DISP.h), new THREE.MeshBasicMaterial({ color: 0x0a0d10 }));
  lossBack.position.set(DISP.x, DISP.y, CH.z1 + 0.0205);
  chassis.add(lossBack);

  // thumbed cover glass over the status display. Plain transparent, never
  // transmissive: both screens behind it are canvas planes the transmission
  // pass would darken.
  const coverMat = new THREE.MeshPhysicalMaterial({
    color: 0xdfe9f2,
    metalness: 0,
    roughness: 0.09,
    transparent: true,
    opacity: 0.05,
    depthWrite: false,
    clearcoat: 0.9,
    clearcoatRoughness: 0.2,
    clearcoatRoughnessMap: smudgeMap(),
  });
  const cover = beveledBox(DISP.w + 0.02, DISP.h + 0.02, 0.006, coverMat, 0.006);
  cover.position.set(DISP.x, DISP.y, CH.z1 + 0.026);
  cover.castShadow = false;
  chassis.add(cover);

  const leds = [];
  for (let k = 0; k < 8; k++) {
    const m = new THREE.MeshBasicMaterial({ color: 0x3a2a12 });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.014, 0.008), m);
    led.position.set(DISP.x - 0.2 + k * 0.057, CH.y0 + 0.14, CH.z1 + 0.003);
    chassis.add(led);
    leds.push(m);
  }
  const PORT = new THREE.Vector3(1.14, CH.y0 + 0.36, CH.z1);
  const port = beveledBox(0.1, 0.07, 0.04, materials.polymer(0x0a0b0d), 0.008);
  port.position.set(PORT.x, PORT.y, CH.z1 + 0.01);
  chassis.add(port);
  const boot = beveledBox(0.07, 0.05, 0.12, materials.polymer(0x2fb7c9), 0.01);
  boot.position.set(PORT.x, PORT.y, CH.z1 + 0.08);
  chassis.add(boot);

  // fibre patch cord: off the plinth front-right, onto the floor
  const cablePts = [
    [PORT.x, PORT.y, CH.z1 + 0.14],
    [PORT.x + 0.04, PORT.y - 0.02, CH.z1 + 0.32],
    [1.55, 0.27, 1.12],
    [1.86, 0.12, 1.08],
    [2.3, 0.02, 0.9],
    [3.2, 0.02, 0.5],
    [4.6, 0.02, 0.1],
    [9.0, 0.02, -0.6],
  ];
  const cableMat = materials.polymer(0x2aa8bb);
  cableMat.roughness = 0.5;
  const cable = tubeAlong(cablePts, 0.016, cableMat);
  group.add(cable);
  const cableCurve = new THREE.CatmullRomCurve3(cablePts.map((p) => new THREE.Vector3(...p)));
  const PULSES_IN = 5;
  const pulseIn = [];
  const pulseOut = [];
  const pulseGeo = new THREE.SphereGeometry(0.026, 16, 12);
  for (let k = 0; k < PULSES_IN; k++) {
    const m = new THREE.Mesh(pulseGeo, new THREE.MeshBasicMaterial({ color: 0xe9f6ff }));
    m.visible = false;
    group.add(m);
    pulseIn.push(m);
  }
  for (let k = 0; k < REPLY.length; k++) {
    const m = new THREE.Mesh(pulseGeo, new THREE.MeshBasicMaterial({ color: ACCENT }));
    m.visible = false;
    group.add(m);
    pulseOut.push(m);
  }

  // lid (metal: never ghosted — hidden outright when revealed)
  const lid = new THREE.Group();
  chassis.add(lid);
  const lidPlate = beveledBox(CH_W + 0.01, 0.03, CH_D - 0.03, powder, 0.01);
  lidPlate.position.set(0, CH.y1 - 0.0, -0.015);
  lid.add(lidPlate);
  const slotMat = materials.polymer(0x07080a);
  const slotAt = [];
  for (let r = 0; r < 3; r++) {
    for (let k = 0; k < 14; k++) slotAt.push([-1.04 + k * 0.16, CH.y1 + 0.016, -0.7 + r * 0.06]);
  }
  lid.add(instanced(new THREE.BoxGeometry(0.12, 0.004, 0.025), slotMat, slotAt));
  const badge = textPlane('8 × GPU', 0.34, 0.07, { color: '#6c7480', size: 80 });
  badge.rotation.x = -Math.PI / 2;
  badge.position.set(-0.85, CH.y1 + 0.017, 0.55);
  lid.add(badge);
  labels.add('exterior', lidPlate, 'GPU server node', [-0.3, 0.02, 0.2], 60, 45);
  const cableAnchor = new THREE.Object3D();
  cableAnchor.position.copy(cableCurve.getPointAt(0.3));
  group.add(cableAnchor);
  labels.add('exterior', cableAnchor, 'Fibre in: your message', [0, 0.02, 0], -95, 60);

  // ---------------------------------------------------------------- inside
  const inner = new THREE.Group();
  chassis.add(inner);
  const pcbMat = materials.polymer(0x1f4a35);
  pcbMat.roughness = 0.55;
  const baseboard = beveledBox(2.42, 0.02, 1.2, pcbMat, 0.006);
  baseboard.position.set(0, FLOOR_Y + 0.02, 0.05);
  inner.add(baseboard);
  const subMat = materials.polymer(0x2a5a3c);
  const goldMat = materials.brushedSteel(0xc9a35a);
  goldMat.roughness = 0.45;
  const dieMat = new THREE.MeshPhysicalMaterial({ color: 0x15181d, metalness: 0.2, roughness: 0.25, clearcoat: 0.6 });
  const hbmMat = materials.polymer(0x30343b);
  hbmMat.emissive = new THREE.Color(ACCENT);
  hbmMat.emissiveIntensity = 0;
  const hbmAt = [];
  const barAt = { x: [], z: [] };
  const capAt = [];
  const screwAt = [];
  const frameMat = materials.aluminum(0x8e969f);
  frameMat.roughness = 0.6;
  const gpus = [];
  for (const gz of GPU_Z) {
    for (const gx of GPU_X) {
      const g = new THREE.Group();
      g.position.set(gx, FLOOR_Y + 0.03, gz);
      inner.add(g);
      const board = beveledBox(0.48, 0.016, 0.48, subMat, 0.006);
      board.position.y = 0.018;
      g.add(board);
      // stiffener frame (instanced across all 8 modules below)
      const by = FLOOR_Y + 0.03 + 0.036;
      for (const z of [0.19, -0.19]) barAt.x.push([gx, by, gz + z]);
      for (const x of [0.19, -0.19]) barAt.z.push([gx + x, by, gz]);
      // corner screws on the stiffener, and a row of SMD capacitors either
      // side of the package — the board furniture the step-2 camera sees
      for (const x of [0.19, -0.19]) for (const z of [0.19, -0.19]) screwAt.push([gx + x, by + 0.014, gz + z]);
      for (const x of [0.155, -0.155]) {
        for (let k = 0; k < 7; k++) capAt.push([gx + x, FLOOR_Y + 0.03 + 0.034, gz - 0.12 + k * 0.04]);
      }
      const subst = beveledBox(0.26, 0.012, 0.2, goldMat, 0.004);
      subst.position.y = 0.032;
      g.add(subst);
      const die = beveledBox(0.1, 0.014, 0.12, dieMat, 0.003);
      die.position.y = 0.044;
      g.add(die);
      // six memory stacks around the die; anchors stay as plain Object3Ds
      // so callouts can still ride one
      const stacks = [];
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const a = new THREE.Object3D();
          a.position.set(sx * 0.085, 0.052, (k - 1) * 0.058);
          g.add(a);
          stacks.push(a);
          hbmAt.push([gx + sx * 0.085, FLOOR_Y + 0.03 + 0.052, gz + (k - 1) * 0.058]);
        }
      }
      gpus.push({ g, die, stacks });
    }
  }
  inner.add(instanced(beveledBox(0.042, 0.03, 0.05, hbmMat, 0.004).geometry, hbmMat, hbmAt));
  inner.add(instanced(beveledBox(0.4, 0.02, 0.02, frameMat, 0.005).geometry, frameMat, barAt.x));
  inner.add(instanced(beveledBox(0.02, 0.02, 0.4, frameMat, 0.005).geometry, frameMat, barAt.z));
  const capMat = materials.aluminum(0xa3abb5);
  capMat.roughness = 0.55;
  inner.add(instanced(new THREE.CylinderGeometry(0.009, 0.009, 0.018, 16), capMat, capAt));
  const screwMat = materials.brushedSteel(0x9aa3ad);
  screwMat.roughness = 0.45;
  inner.add(instanced(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 20), screwMat, screwAt));
  // NVSwitch strip behind the bezel
  for (let k = 0; k < 4; k++) {
    const sw = beveledBox(0.16, 0.02, 0.12, dieMat, 0.004);
    sw.position.set(-0.75 + k * 0.5, FLOOR_Y + 0.04, 0.73);
    inner.add(sw);
  }
  // fans along the back wall
  const fans = [];
  const fanAt = [];
  const fanHouse = materials.polymer(0x16181c);
  const bladeMat = materials.polymer(0x2a2d33);
  const bladeGeo = new THREE.BoxGeometry(0.1, 0.045, 0.006);
  for (let k = 0; k < 6; k++) {
    const fx = -1.0 + k * 0.4;
    const house = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 10, 40), fanHouse);
    house.position.set(fx, FLOOR_Y + 0.21, -0.7);
    inner.add(house);
    const frame = beveledBox(0.38, 0.4, 0.02, fanHouse, 0.01);
    frame.position.set(fx, FLOOR_Y + 0.21, -0.77);
    inner.add(frame);
    const rotor = new THREE.Group();
    rotor.position.set(fx, FLOOR_Y + 0.21, -0.7);
    inner.add(rotor);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 24), bladeMat);
    hub.rotation.x = Math.PI / 2;
    rotor.add(hub);
    rotor.add(instanced(bladeGeo, bladeMat, Array.from({ length: 7 }, (_, b) => {
      const a = (b * TAU) / 7;
      return [0.09 * Math.cos(a), 0.09 * Math.sin(a), 0, 0, 0.5, a];
    })));
    fans.push(rotor);
    fanAt.push([fx, FLOOR_Y + 0.21, -0.7 + 0.04]);
  }
  // wire finger guards over the fans: two rings + a cross, instanced
  const guardMat = materials.brushedSteel(0x5d636c);
  guardMat.roughness = 0.5;
  for (const r of [0.155, 0.1, 0.05]) inner.add(instanced(new THREE.TorusGeometry(r, 0.0035, 6, 48), guardMat, fanAt));
  const spokeGeo = new THREE.CylinderGeometry(0.0035, 0.0035, 0.31, 6);
  inner.add(
    instanced(
      spokeGeo,
      guardMat,
      fanAt.flatMap(([x, y, z]) => [
        [x, y, z, 0, 0, Math.PI / 4],
        [x, y, z, 0, 0, -Math.PI / 4],
      ]),
    ),
  );
  // power cables from the back to the baseboard
  const cordMat = materials.rubber(0x15161a);
  for (const s of [-1, 1]) {
    inner.add(
      tubeAlong(
        [
          [s * 1.18, FLOOR_Y + 0.02, -0.6],
          [s * 1.18, FLOOR_Y + 0.08, -0.35],
          [s * 1.08, FLOOR_Y + 0.05, -0.5],
        ],
        0.012,
        cordMat,
      ),
    );
  }
  labels.add('inside', gpus[2].die, 'GPU (1 of 8)', [0, 0.03, 0], 40, 45);
  labels.add('inside', gpus[1].stacks[5], 'Memory stacks', [0, 0.04, 0], -20, 40);

  // ---------------------------------------------------------- weight lattice
  // 80 thin plates, one per layer. Each plate's texture is cut into 8 blocks
  // by clear seams — one block over each GPU, the tensor-parallel slice.
  const FOOT_W = GPU_X[3] - GPU_X[0] + 0.52;
  const FOOT_D = GPU_Z[1] - GPU_Z[0] + 0.52;
  const FOOT_Z = (GPU_Z[0] + GPU_Z[1]) / 2;
  function plateTexture(seed) {
    const r = rng(seed);
    const W = 512;
    const H = Math.round((W * FOOT_D) / FOOT_W);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const seam = 10;
    const bw = (W - seam * 3) / 4;
    const bh = (H - seam) / 2;
    const n = 8;
    for (let bx = 0; bx < 4; bx++) {
      for (let bz = 0; bz < 2; bz++) {
        const ox = bx * (bw + seam);
        const oy = bz * (bh + seam);
        ctx.fillStyle = 'rgb(14,16,21)';
        ctx.fillRect(ox, oy, bw, bh);
        for (let a = 0; a < n; a++) {
          for (let b = 0; b < n; b++) {
            const v = (r() + r() + r() - 1.5) / 0.8;
            const [cr, cg, cb] = cellRGB(Math.max(-1, Math.min(1, v)));
            ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
            const cw = bw / n;
            const chh = bh / n;
            ctx.fillRect(ox + a * cw + 1.5, oy + b * chh + 1.5, cw - 3, chh - 3);
          }
        }
      }
    }
    return canvasTex(canvas);
  }
  const plateTex = Array.from({ length: 6 }, (_, k) => plateTexture(70 + k * 13));
  const lattice = new THREE.Group();
  group.add(lattice);
  // two material groups: cells on top, dark edges that glow
  // accent when a layer is highlighted, so the stack reads as 80 thin sheets
  const plateGeo = new THREE.BoxGeometry(FOOT_W, 0.006, FOOT_D);
  {
    // BoxGeometry emits one draw per face group; regroup to [+y] + [rest] so
    // each plate costs 2 draws, not 6 (80 plates)
    const idx = plateGeo.index.array;
    const g = plateGeo.groups;
    const top = Array.from(idx.slice(g[2].start, g[2].start + g[2].count));
    const rest = [];
    g.forEach((gr, k) => k !== 2 && rest.push(...idx.slice(gr.start, gr.start + gr.count)));
    plateGeo.setIndex([...top, ...rest]);
    plateGeo.clearGroups();
    plateGeo.addGroup(0, top.length, 0);
    plateGeo.addGroup(top.length, rest.length, 1);
  }
  const plates = [];
  for (let s = 0; s < SHEETS; s++) {
    const tex = plateTex[s % plateTex.length];
    const top = s === SHEETS - 1;
    const m = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.35,
      roughness: 0.55,
      metalness: 0,
      transparent: true,
    });
    if (!top) m.color.setScalar(0.1);
    const edge = new THREE.MeshStandardMaterial({
      color: 0x15181d,
      roughness: 0.5,
      emissive: new THREE.Color(ACCENT),
      emissiveIntensity: 0.08,
      transparent: true,
    });
    const p = new THREE.Mesh(plateGeo, [m, edge]);
    p.userData.edge = edge;
    p.rotation.y = s % 2 ? Math.PI : 0;
    // thin translucent data sheets never hide a callout (a GPU label below
    // them would read as occluded)
    p.userData.alwaysNoOcclude = true;
    lattice.add(p);
    plates.push({ p, m, edge, top, y: sheetY(s) });
  }
  // While the stack is dimmed behind the token columns, 80 overlapping
  // translucent sheets moiré into rings — so a dimmed stack is ONE ghost
  // block, plus the top sheet and whichever layer band is glowing.
  // one faint line per layer on the ghost's faces, so it still reads as 80
  // sheets (a single mipmapped texture can't moiré the way stacked planes do)
  const ghostLines = document.createElement('canvas');
  ghostLines.width = 8;
  ghostLines.height = SHEETS * 8;
  {
    const ctx = ghostLines.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 8, SHEETS * 8);
    ctx.fillStyle = '#ffd08a';
    for (let k = 0; k < SHEETS; k++) ctx.fillRect(0, k * 8 + 3, 8, 2);
  }
  const ghostTex = canvasTex(ghostLines);
  const ghostMat = new THREE.MeshStandardMaterial({
    map: ghostTex,
    emissiveMap: ghostTex,
    color: 0x3a2c1c,
    roughness: 0.6,
    emissive: new THREE.Color(ACCENT),
    emissiveIntensity: 0.07,
    transparent: true,
    depthWrite: false,
  });
  const ghost = new THREE.Mesh(new THREE.BoxGeometry(FOOT_W, STACK_TOP - STACK_Y0, FOOT_D), ghostMat);
  ghost.position.set(0, (STACK_Y0 + STACK_TOP) / 2, FOOT_Z);
  ghost.userData.alwaysNoOcclude = true;
  lattice.add(ghost);
  const latAnchor = new THREE.Object3D();
  latAnchor.position.set(GPU_X[2], STACK_TOP + 0.01, FOOT_Z);
  group.add(latAnchor);
  labels.add('inside', latAnchor, 'Weights: 70 billion numbers', [0, 0, 0], 60, 45);
  const stackAnchor = new THREE.Object3D();
  stackAnchor.position.set(GPU_X[3] + 0.26, (STACK_Y0 + STACK_TOP) / 2, FOOT_Z + FOOT_D / 2);
  group.add(stackAnchor);
  labels.add('layers', stackAnchor, '80 layers', [0, 0, 0], 10, 50);
  labels.add('train', stackAnchor, 'Error flows back down', [0, 0, 0], 5, 30);
  labels.add('tune', stackAnchor, 'A smaller nudge', [0, 0, 0], 10, 40);

  const AR = ((ACCENT >> 16) & 255) / 255;
  const AG = ((ACCENT >> 8) & 255) / 255;
  const AB = (ACCENT & 255) / 255;
  function posePlates(L, dim, hiSheet, ripC, ripAmp) {
    const dimmed = dim < 0.95;
    ghost.visible = dimmed && L > 0.999;
    ghostMat.opacity = dim * 0.55;
    plates.forEach(({ p, m, edge, top, y }, s) => {
      const a = (s / SHEETS) * 0.7;
      const f = smooth(clamp01((L - a) / 0.3));
      p.visible = f > 0.001;
      if (!p.visible) return;
      p.position.set(0, lerp(GPU_TOP, y, f), FOOT_Z);
      const k = 0.3 + 0.7 * f;
      p.scale.set(k, 1, k);
      let glow = 0;
      if (hiSheet >= 0) glow = Math.max(0, 1 - Math.abs(s - hiSheet) / 2.5);
      if (ripAmp > 0) {
        const d = (s - ripC) / 4;
        glow = Math.max(glow, Math.exp(-d * d) * ripAmp);
      }
      if (dimmed && !top && glow < 0.02) {
        p.visible = false;
        return;
      }
      const o = dimmed && !top ? Math.min(1, dim + glow) : dim;
      m.opacity = o;
      m.depthWrite = !dimmed;
      edge.opacity = o;
      edge.depthWrite = !dimmed;
      m.emissive.setRGB(1 + (AR - 1) * glow, 1 + (AG - 1) * glow, 1 + (AB - 1) * glow);
      m.emissiveIntensity = (top ? 0.35 : 0.035) + 1.1 * glow;
      edge.emissiveIntensity = 0.08 + 2.2 * glow;
    });
  }

  // ------------------------------------------------------------ token row
  const tokG = new THREE.Group();
  group.add(tokG);
  const colRise = new THREE.Group();
  tokG.add(colRise);
  const chipMats = [];
  const chips = [...TOK, NEXT].map((t, i) => {
    const g = new THREE.Group();
    g.position.set(CHIP_X[i], ROW_Y, ROW_Z);
    tokG.add(g);
    const m = materials.polymer(i === NT ? 0x3a2d1c : 0x262a31);
    m.emissive = new THREE.Color(ACCENT);
    m.emissiveIntensity = 0;
    chipMats.push(m);
    const chip = beveledBox(chipW(t) - 0.012, CHIP_H, CHIP_D, m, 0.02);
    g.add(chip);
    const word = textPlane(t, chipW(t) - 0.04, 0.07, { color: '#e2e6ec', size: 84 });
    word.position.z = CHIP_D / 2 + 0.002;
    g.add(word);
    return { g, chip, word };
  });
  const nextChip = chips[NT];
  const cols = TOK.map((t, i) => {
    const g = new THREE.Group();
    g.position.set(CHIP_X[i], CHIP_TOP, ROW_Z);
    colRise.add(g);
    const backing = beveledBox(COL_W + 0.02, COL_H + 0.02, 0.012, materials.polymer(0x0e1013), 0.005);
    backing.position.y = COL_H / 2;
    g.add(backing);
    const seed = 900 + i * 31;
    const cm = new THREE.MeshBasicMaterial({ map: columnTexture(seed) });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(COL_W, COL_H), cm);
    plane.position.set(0, COL_H / 2, 0.0065);
    g.add(plane);
    // after the layers: the same column with context blended in
    const ctxSeed = rng(seed + 5);
    const ctxVals = new Float32Array(8192).map(() => (ctxSeed() - 0.5) * 2);
    const xm = new THREE.MeshBasicMaterial({
      map: columnTexture(seed + 1, (k) => ctxVals[k]),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const ctxPlane = new THREE.Mesh(new THREE.PlaneGeometry(COL_W, COL_H), xm);
    ctxPlane.position.set(0, COL_H / 2, 0.008);
    g.add(ctxPlane);
    return { g, cm, xm };
  });
  labels.add('tokens', chips[3].g, 'Token', [0, CHIP_H / 2, CHIP_D / 2], 70, 40);
  labels.add('tokens', cols[LAST].g, '8,192 numbers per token', [COL_W / 2, COL_H * 0.85, 0], 30, 45);

  // layer counter riding up with the columns
  const counter = htmlTag('Layer 1 of 80', 'color:#ffb454;font-size:14px;letter-spacing:.04em;background:rgba(12,14,18,.85);border-radius:8px;padding:3px 8px;');
  counter.position.set(CHIP_X[LAST] + 0.42, CHIP_TOP + COL_H / 2, ROW_Z);
  tokG.add(counter);

  // attention arcs from the newest token, at the top of the columns
  const attnG = new THREE.Group();
  colRise.add(attnG);
  const arcs = [];
  const pctTags = [];
  const arcTop = CHIP_TOP + COL_H + 0.02;
  ATTN.forEach((w, j) => {
    const x0 = CHIP_X[LAST];
    const x1 = CHIP_X[j];
    const apex = arcTop + 0.1 + 0.07 * Math.abs(x0 - x1);
    let mesh = null;
    if (j !== LAST) {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(x0, arcTop, ROW_Z),
        new THREE.Vector3((x0 + x1) / 2, apex * 2 - arcTop, ROW_Z),
        new THREE.Vector3(x1, arcTop, ROW_Z),
      );
      const geo = new THREE.TubeGeometry(curve, 48, 0.003 + 0.02 * w, 8, false);
      const mat = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0, depthWrite: false });
      mesh = new THREE.Mesh(geo, mat);
      mesh.userData.total = geo.index.count;
      attnG.add(mesh);
    }
    arcs.push(mesh);
    const tag = htmlTag(`${Math.round(w * 100)}%`, 'font-size:12px;color:#ffd59a;text-shadow:0 1px 3px #000;');
    tag.position.set(j === LAST ? x0 : x1, j === LAST ? arcTop + 0.08 : arcTop + 0.05, ROW_Z);
    attnG.add(tag);
    pctTags.push(tag);
  });
  const attnAnchor = new THREE.Object3D();
  attnAnchor.position.set((CHIP_X[3] + CHIP_X[4]) / 2, arcTop + 0.2, ROW_Z);
  attnG.add(attnAnchor);
  labels.add('layers', attnAnchor, 'Attention from "Light"', [0, 0, 0], 70, 40);

  // ------------------------------------------------------------- odds board
  const BOARD = new THREE.Vector3(1.78, 2.28, 0.6);
  const board = new THREE.Group();
  board.position.copy(BOARD);
  group.add(board);
  const boardBack = beveledBox(1.12, 0.9, 0.03, materials.polymer(0x111317), 0.015);
  board.add(boardBack);
  const boardTitle = textPlane('NEXT TOKEN', 0.5, 0.06, { color: '#7c8592', size: 80 });
  boardTitle.position.set(0, 0.35, 0.017);
  board.add(boardTitle);
  const bars = ODDS.map(([w, p], k) => {
    const mat = new THREE.MeshStandardMaterial({ color: k === 0 ? ACCENT : 0x59606b, roughness: 0.5 });
    mat.emissive = new THREE.Color(k === 0 ? ACCENT : 0x59606b);
    mat.emissiveIntensity = 0.2;
    const geo = new THREE.BoxGeometry(0.12, 1, 0.03);
    geo.translate(0, 0.5, 0);
    const bar = new THREE.Mesh(geo, mat);
    const bx = -0.42 + k * 0.21;
    bar.position.set(bx, -0.24, 0.03);
    board.add(bar);
    const name = textPlane(w, 0.21, 0.075, { color: '#dfe4ea', size: 92, font: 700 });
    name.position.set(bx, -0.31, 0.018);
    board.add(name);
    const pct = textPlane(`${Math.round(p * 100)}%`, 0.19, 0.07, { color: '#ffd59a', size: 96, font: 700 });
    board.add(pct);
    return { bar, mat, h: (p / 0.38) * 0.44, bx, pct };
  });
  labels.add('predict', boardBack, 'Next-token odds', [0.1, 0.45, 0.02], 95, 35);
  const rowEnd = new THREE.Object3D();
  rowEnd.position.set(CHIP_X[NT], ROW_Y - CHIP_H / 2, ROW_Z + CHIP_D / 2);
  group.add(rowEnd);
  labels.add('predict', rowEnd, 'Appended, then run again', [0, 0, 0], -50, 45);
  const scoreArrow = makeArrow(ACCENT);
  group.add(scoreArrow);
  const scoreFrom = new THREE.Vector3(CHIP_X[LAST] + COL_W / 2 + 0.02, CHIP_TOP + RISE_H + COL_H * 0.6, ROW_Z);
  const scoreTo = new THREE.Vector3(BOARD.x - 0.58, BOARD.y + 0.05, BOARD.z);

  // ------------------------------------------------------------- training
  const trainG = new THREE.Group();
  group.add(trainG);
  const DOC_Y = STACK_TOP + 0.36;
  const docBack = beveledBox(2.6, 0.26, 0.03, materials.polymer(0x111317), 0.015);
  docBack.position.set(-0.05, DOC_Y, 0.2);
  trainG.add(docBack);
  const doc = textPlane('…blue light is scattered by the', 1.9, 0.13, {
    color: '#d6dbe2',
    size: 80,
    align: 'left',
  });
  doc.position.set(-0.4, DOC_Y, 0.217);
  trainG.add(doc);
  const SLOT = new THREE.Vector3(0.95, DOC_Y, 0.22);
  const slotBox = beveledBox(0.46, 0.18, 0.03, materials.polymer(0x2a2e35), 0.015);
  slotBox.position.copy(SLOT);
  trainG.add(slotBox);
  const slotQ = textPlane('?', 0.14, 0.13, { color: '#9aa3ae', size: 90 });
  const slotGuess = textPlane('sea ✗', 0.4, 0.12, { color: '#ffe3e3', size: 88, font: 700 });
  const slotTruth = textPlane('air ✓', 0.4, 0.12, { color: '#7be89a', size: 84 });
  for (const p of [slotQ, slotGuess, slotTruth]) {
    p.position.set(SLOT.x, SLOT.y, SLOT.z + 0.017);
    trainG.add(p);
  }
  const slotMatE = slotBox.material;
  slotMatE.emissive = new THREE.Color(0xff3b3b);
  slotMatE.emissiveIntensity = 0;
  labels.add('train', slotBox, 'Hidden next token', [0.12, 0.06, 0.02], 45, 40);
  labels.add('train', dispBezel, 'Error falling', [0.12, 0.1, 0.02], 65, 40);

  // ---------------------------------------------------------- preference tune
  const tuneG = new THREE.Group();
  group.add(tuneG);
  const CARD_Y = STACK_TOP + 0.42;
  const CARD_Z = 0.2;
  const promptCard = textPlane(`“${PROMPT}”`, 1.1, 0.1, { color: '#ffd59a', size: 74 });
  promptCard.position.set(0, CARD_Y + 0.36, CARD_Z);
  tuneG.add(promptCard);
  function answerCard(lines, x) {
    const g = new THREE.Group();
    g.position.set(x, CARD_Y, CARD_Z);
    tuneG.add(g);
    const m = materials.polymer(0x15181d);
    m.emissive = new THREE.Color(0x69e08a);
    m.emissiveIntensity = 0;
    const back = beveledBox(1.12, 0.46, 0.03, m, 0.02);
    g.add(back);
    const txt = textPlane(lines, 1.02, 0.36, { color: '#d6dbe2', size: 58, align: 'left' });
    txt.position.z = 0.017;
    g.add(txt);
    return { g, m, txt, back };
  }
  const cardA = answerCard(['A  Why is the grass green?', '    Why is the sea salty?', '    Why do cats purr?'], -0.6);
  const cardB = answerCard(['B  Sunlight scatters off air.', '    Blue light scatters most,', '    so the sky looks blue.'], 0.6);
  const pick = textPlane('✓ preferred', 0.4, 0.07, { color: '#69e08a', size: 80 });
  pick.position.set(0.6 + 0.34, CARD_Y + 0.3, CARD_Z + 0.02);
  tuneG.add(pick);
  labels.add('tune', cardB.back, 'Picked by a person', [0.56, 0.05, 0.02], 20, 30);

  // ------------------------------------------------------------------ hall
  const hallG = new THREE.Group();
  group.add(hallG);
  const RACK_W = 3.0;
  const RACK_H = 5.4;
  const RACK_D = 2.0;
  const rackPos = [];
  for (let r = 0; r < 5; r++) {
    const z = -4.2 - r * 6.2;
    for (let k = -8; k <= 8; k++) rackPos.push([k * (RACK_W + 0.25), z]);
  }
  const rackMat = materials.paintedMetal(0x2c3038);
  rackMat.clearcoat = 0.2;
  rackMat.roughness = 0.6;
  const racks = new THREE.InstancedMesh(new THREE.BoxGeometry(RACK_W, RACK_H, RACK_D), rackMat, rackPos.length);
  const NODES_PER = 8;
  const nodeFaces = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.6, 0.5, 0.04),
    materials.polymer(0x2a2e35),
    rackPos.length * NODES_PER,
  );
  const ledBars = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.7, 0.09, 0.02),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
    rackPos.length * NODES_PER,
  );
  for (const m of [racks, nodeFaces, ledBars]) {
    m.userData.noOcclude = true;
    m.frustumCulled = false;
  }
  racks.castShadow = true;
  const mtx = new THREE.Matrix4();
  const ledDist = new Float32Array(rackPos.length * NODES_PER);
  rackPos.forEach(([x, z], i) => {
    mtx.makeTranslation(x, RACK_H / 2, z);
    racks.setMatrixAt(i, mtx);
    for (let n = 0; n < NODES_PER; n++) {
      const y = 0.55 + n * 0.6;
      const j = i * NODES_PER + n;
      mtx.makeTranslation(x, y, z + RACK_D / 2 + 0.02);
      nodeFaces.setMatrixAt(j, mtx);
      mtx.makeTranslation(x - 0.3, y - 0.12, z + RACK_D / 2 + 0.05);
      ledBars.setMatrixAt(j, mtx);
      ledDist[j] = Math.hypot(x, z);
    }
  });
  ledBars.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(ledDist.length * 3), 3);
  hallG.add(racks, nodeFaces, ledBars);
  const hallAnchor = new THREE.Object3D();
  hallAnchor.position.set(rackPos[10][0], RACK_H, rackPos[10][1] + RACK_D / 2);
  hallG.add(hallAnchor);
  labels.add('hall', hallAnchor, '2,048 nodes · 16,384 GPUs', [0, 0, 0], 60, 45);
  labels.add('hall', lidPlate, 'This node', [0.3, 0.02, 0.2], 70, 45);

  // ------------------------------------------------------------------ bubbles
  const userBubble = bubble(PROMPT, false);
  userBubble.position.set(2.75, 0.95, 0.75);
  group.add(userBubble);
  const replyBubble = bubble('', true);
  replyBubble.position.set(-0.3, 1.75, 0.2);
  group.add(replyBubble);

  // ------------------------------------------------------------------ pose
  const DEFAULTS = {
    reveal: 0,
    chat: 0, // chat cycles (frac = phase of one question → reply)
    bubbles: 0,
    fans: 0, // fan turns
    lattice: 0, // weight sheets risen 0..1
    latDim: 1,
    tokens: 0,
    cols: 0,
    rise: 0,
    ctx: 0,
    attn: 0,
    predict: 0,
    pick: 0,
    drop: 0,
    dropOut: 0,
    feed: -1, // glow sweep along the row, 0..1 (-1 off)
    train: 0,
    guess: 0,
    truth: 0,
    flash: 0,
    ripple: -1, // 0..1 top → bottom (-1 off)
    ripAmp: 1,
    loss: -1, // loss curve drawn 0..1 (-1 = chat screen)
    hall: 0,
    hallPhase: 0,
    tune: 0,
    prefer: 0,
    hbm: 0,
  };
  const state = { ...DEFAULTS };

  // framework/label-layout.js treats every mesh whose OWN .visible is true as
  // a callout occluder, ignoring hidden ancestors — so a hidden group's meshes
  // must be flagged noOcclude or the removed lid dims every label inside.
  const meshCache = new Map();
  function show(obj, v) {
    obj.visible = v;
    if (!meshCache.has(obj)) {
      const list = [];
      obj.traverse((o) => o.isMesh && !o.isInstancedMesh && list.push(o));
      meshCache.set(obj, list);
    }
  }
  function syncOccluders() {
    for (const list of meshCache.values()) {
      for (const m of list) {
        let hidden = false;
        for (let o = m; o; o = o.parent) if (!o.visible) hidden = true;
        m.userData.noOcclude = hidden || !!m.userData.alwaysNoOcclude;
      }
    }
  }

  const ledCol = new THREE.Color();
  function apply() {
    const sealed = state.reveal < 0.5;
    show(lid, sealed);
    show(inner, !sealed);
    fans.forEach((f, k) => (f.rotation.z = -state.fans * TAU * (1 + (k % 2) * 0)));

    // --- chat traffic on the fibre
    const c = frac(state.chat);
    const chatOn = state.bubbles > 0.5;
    pulseIn.forEach((p, k) => {
      const t0 = 0.02 + k * 0.025;
      const f = (c - t0) / 0.1;
      p.visible = chatOn && f > 0 && f < 1;
      if (p.visible) p.position.copy(cableCurve.getPointAt(1 - f));
    });
    const wordAt = (k) => 0.2 + k * 0.055;
    let words = 0;
    pulseOut.forEach((p, k) => {
      const f = (c - wordAt(k)) / 0.09;
      p.visible = chatOn && f > 0 && f < 1;
      if (p.visible) p.position.copy(cableCurve.getPointAt(f));
      if (c >= wordAt(k)) words = k + 1;
    });
    show(userBubble, chatOn);
    show(replyBubble, chatOn && words > 0);
    const fadeR = 1 - win(c, 0.88, 0.97);
    replyBubble.element.textContent = REPLY.slice(0, words).join(' ');
    replyBubble.element.style.opacity = String(fadeR);
    leds.forEach((m, k) => {
      const busy = chatOn ? 0.5 + 0.5 * Math.sin(TAU * (c * 11 + k * 0.13)) : 0.6;
      const h = state.hall > 0.5 ? 0.5 + 0.5 * Math.cos(TAU * state.hallPhase) : busy;
      m.color.setRGB(0.25 + 0.75 * h, 0.16 + 0.55 * h, 0.05 + 0.2 * h);
    });

    // --- display
    const lossOn = state.loss >= 0;
    show(chatScreen, !lossOn);
    show(lossBack, lossOn);
    show(lossScreen, lossOn && state.loss > 0.002);
    if (lossOn) {
      lossScreen.scale.x = Math.max(0.001, state.loss);
      lossTex.repeat.x = Math.max(0.001, state.loss);
    }

    // --- GPUs + lattice
    hbmMat.emissiveIntensity = 0.9 * state.hbm;
    const latOn = !sealed && state.lattice > 0.001;
    show(lattice, latOn);
    if (latOn) {
      let hi = -1;
      if (state.cols > 0.5 && state.rise > 0 && state.rise < 1) {
        const top = CHIP_TOP + COL_H + state.rise * RISE_H;
        hi = (top - 0.25 - STACK_Y0) / STACK_DY;
      }
      const ripC = state.ripple >= 0 ? lerp(SHEETS + 6, -8, state.ripple) : 0;
      posePlates(state.lattice, state.latDim, hi, ripC, state.ripple >= 0 ? state.ripAmp : 0);
    }

    // --- tokens + columns
    show(tokG, !sealed && state.tokens > 0.001);
    chips.forEach((ch, i) => {
      if (i === NT) return;
      const a = i * 0.08;
      const f = smooth(clamp01((state.tokens - a) / 0.4));
      ch.g.scale.setScalar(Math.max(0.001, f));
      let glow = 0;
      if (state.feed >= 0) glow = Math.max(0, 1 - Math.abs(state.feed * (NT + 1) - i) / 1.2);
      chipMats[i].emissiveIntensity = 0.5 * glow;
    });
    cols.forEach((col, i) => {
      const a = i * 0.06;
      const f = state.cols * smooth(clamp01((state.tokens - 0.4 - a) / 0.3));
      col.g.scale.y = Math.max(0.001, f);
      show(col.g, f > 0.004);
      col.xm.opacity = state.ctx;
    });
    colRise.position.y = state.rise * RISE_H;
    const counting = state.cols > 0.5 && state.rise > 0.005 && state.rise < 0.995;
    show(counter, !sealed && counting && state.predict < 0.01);
    if (counter.visible) {
      const top = CHIP_TOP + COL_H + state.rise * RISE_H - 0.25;
      const layer = Math.max(1, Math.min(SHEETS, Math.round((top - STACK_Y0) / STACK_DY) + 1));
      counter.element.textContent = `Layer ${layer} of 80`;
      counter.position.y = CHIP_TOP + COL_H / 2 + state.rise * RISE_H;
    }

    // --- attention
    show(attnG, state.attn > 0.001);
    arcs.forEach((m) => {
      if (!m) return;
      m.geometry.setDrawRange(0, Math.floor((m.userData.total * smooth(state.attn)) / 6) * 6);
      m.material.opacity = Math.min(1, state.attn * 3) * 0.9;
    });
    pctTags.forEach((t) => {
      t.visible = attnG.visible && state.attn > 0.6;
      t.element.style.opacity = String(clamp01((state.attn - 0.6) / 0.3));
    });

    // --- odds, pick, append
    show(board, !sealed && state.predict > 0.001);
    bars.forEach((b, k) => {
      const h = Math.max(0.001, b.h * smooth(state.predict));
      b.bar.scale.y = h;
      b.pct.position.set(b.bx, -0.24 + h + 0.045, 0.018);
      b.pct.material.opacity = smooth(state.predict);
      b.mat.emissiveIntensity = k === 0 ? 0.25 + 1.0 * state.pick : 0.15 * (1 - 0.5 * state.pick);
    });
    scoreArrow.userData.set(scoreFrom, scoreTo, board.visible ? smooth(state.predict) : 0);
    const land = state.drop;
    show(nextChip.g, !sealed && state.tokens > 0.5 && land > 0.001 && state.dropOut < 0.999);
    if (nextChip.g.visible) {
      const from = new THREE.Vector3(BOARD.x + bars[0].bx, BOARD.y - 0.1, BOARD.z + 0.1);
      const f = land < 0.85 ? smooth(land / 0.85) : 1;
      const settle = land < 0.85 ? 0 : -0.012 * Math.sin(((land - 0.85) / 0.15) * Math.PI);
      nextChip.g.position.set(
        lerp(from.x, CHIP_X[NT], f),
        lerp(from.y, ROW_Y, f) + Math.sin(f * Math.PI) * 0.25 + settle,
        lerp(from.z, ROW_Z, f),
      );
      nextChip.g.scale.setScalar(Math.max(0.001, 1 - state.dropOut));
      let glow = 0;
      if (state.feed >= 0) glow = Math.max(0, 1 - Math.abs(state.feed * (NT + 1) - NT) / 1.2);
      chipMats[NT].emissiveIntensity = 0.25 * state.pick + 0.5 * glow;
    }

    // --- training
    show(trainG, !sealed && state.train > 0.001);
    if (trainG.visible) {
      const t = state.train;
      for (const p of [docBack, doc, slotBox]) p.scale.setScalar(Math.max(0.001, t));
      slotQ.material.opacity = t * (1 - state.guess) * (1 - state.truth);
      slotGuess.material.opacity = t * state.guess * (1 - state.truth);
      slotTruth.material.opacity = t * state.truth;
      slotMatE.emissiveIntensity = 0.32 * state.flash;
      slotMatE.emissive.set(state.truth > 0.5 ? 0x3bd16a : 0xff3b3b);
    }

    // --- preference tuning
    show(tuneG, !sealed && state.tune > 0.001);
    if (tuneG.visible) {
      const t = state.tune;
      promptCard.material.opacity = t;
      for (const cd of [cardA, cardB]) {
        cd.g.scale.setScalar(Math.max(0.001, t));
        cd.txt.material.opacity = t;
      }
      cardB.m.emissiveIntensity = 0.35 * state.prefer;
      cardA.txt.material.opacity = t * (1 - 0.55 * state.prefer);
      pick.material.opacity = state.prefer;
      pick.visible = state.prefer > 0.01;
    }

    // --- the hall
    show(hallG, state.hall > 0.5);
    if (hallG.visible) {
      const col = ledBars.instanceColor.array;
      for (let j = 0; j < ledDist.length; j++) {
        const p = 0.5 + 0.5 * Math.cos(TAU * state.hallPhase - ledDist[j] * 0.12);
        const q = p * p * p;
        ledCol.setRGB(0.05 + 1.6 * q * AR, 0.04 + 1.3 * q * AG, 0.02 + 0.6 * q * AB);
        col[j * 3] = ledCol.r;
        col[j * 3 + 1] = ledCol.g;
        col[j * 3 + 2] = ledCol.b;
      }
      ledBars.instanceColor.needsUpdate = true;
    }
    syncOccluders();
  }
  apply();

  function pose(partial = {}) {
    Object.assign(state, DEFAULTS, partial);
    apply();
  }

  return {
    group,
    parts: { chassis, lid, inner, lattice, tokens: tokG, board, trainG, tuneG, hallG, fans },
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
