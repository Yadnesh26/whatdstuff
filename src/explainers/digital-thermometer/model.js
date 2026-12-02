import * as THREE from 'three';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, tubeAlong, lathe } from '../../framework/geometry.js';
import { TAU, clamp01, smooth, win } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import { noAO } from '../../framework/vehicle.js';

// A generic (unbranded) stick-type digital clinical thermometer.
//
// MECHANISM (researched — see story.js for sources): an NTC thermistor bead
// (503ET class: 50 kΩ at 25 °C, B ≈ 3950 K → ≈30 kΩ at 37 °C, −4.1 %/°C) sits
// in thermal epoxy inside a stainless cap at the tip, wired to the board by two
// hair-thin wires. The IZ8005-class chip runs ONE RC oscillator that alternates
// between the sensor (RS) and a reference resistor (RF) equal to the sensor's
// value at exactly 37.00 °C, sharing one timing capacitor (SC), and compares
// the two rates. The display always shows the highest value so far; when that
// value has not changed for 8 s the measurement ends and the piezo beeps.
//
// PROPORTIONS — one scale, 1 unit = 50 mm (0.02 u/mm):
//   overall length 127 mm → 2.54 u (x = −1.27 battery cap … +1.27 tip)
//   body 19 × 10.5 mm half-extents 0.19 × 0.105, flat-ish top (superellipse n 3.6)
//   taper 0.33 → 0.70, probe neck ~5 mm (half 0.06 → 0.044), round (n 2)
//   steel cap Ø4 mm (r 0.040) × 11 mm (0.225 u) with a hemispherical end
//   LCD window 22 × 9 mm (0.44 × 0.18), button Ø6.6 mm, LR41 cell Ø7.9 × 3.6 mm
//
// SCALARS — one pose call, tick(u), u = lap fraction 0..1; flags pinned per step
// by pin(): reveal, swing, spin, wires, tip, race, curve, beep, lcd.

const H = 0.105; // body half-height
const W = 0.19; // body half-width
const NECK_CY = -0.038; // probe/cap axis height (bottom-aligned taper)
const CAP_X0 = 1.045;
const CAP_L = 0.225;
const CAP_R = 0.04;
const Y_PLINTH = 0.26;
const REST = { x: -0.05, y: Y_PLINTH + H, z: 0.05, yaw: -0.28 };
const ACCENT = 0xff6a4d;

// ---- thermistor physics (same numbers the copy quotes) ----------------------
const B = 3950;
const K0 = 273.15;
const ratioAt = (T) => Math.exp(B * (1 / (T + K0) - 1 / (37 + K0))); // R(T)/R(37)
const RACE_T = 39.0;
const RACE_RATIO = ratioAt(RACE_T); // 0.922 — the bead lane finishes ~8 % sooner

const frac = (x) => x - Math.floor(x);
const hash = (a) => frac(Math.sin(a * 127.1 + 311.7) * 43758.5453);

// ---- the beep simulation (IZ8005 rule: no change in 8 s → done) -------------
// Two-time-constant probe response in 39.0 °C water: a fast 5 s soak of the
// steel tip plus a slow 50 s creep of the epoxy/lead path.
const SIM = (() => {
  const Tw = 39.0;
  const T0 = 24.0;
  const tIn = (t) => Tw - (Tw - T0) * (0.988 * Math.exp(-t / 5) + 0.012 * Math.exp(-t / 50));
  const dt = 0.05;
  let peak = -1;
  let lastChange = 0;
  let beepT = null;
  for (let t = 0; t <= 120; t += dt) {
    const q = Math.floor(tIn(t) * 100) / 100;
    if (q > peak) {
      peak = q;
      lastChange = t;
    }
    if (t - lastChange >= 8) {
      beepT = t;
      break;
    }
  }
  const OUT_T = beepT + 6.3; // tip leaves the water a few seconds after the beep
  const tOutStart = tIn(OUT_T);
  const temp = (t) => {
    if (t <= 0) return T0;
    if (t <= OUT_T) return tIn(t);
    return T0 + (tOutStart - T0) * Math.exp(-(t - OUT_T) / 9);
  };
  // replay the peak-hold logic up to time t (cheap: ≤ 2400 samples)
  const N = Math.ceil(140 / dt);
  const peakA = new Float32Array(N);
  const lastA = new Float32Array(N);
  let pk = -1;
  let lc = 0;
  for (let i = 0; i < N; i++) {
    const t = i * dt;
    const q = Math.floor(temp(t) * 100) / 100;
    if (q > pk && t <= beepT + 1e-6) {
      pk = q;
      lc = t;
    }
    peakA[i] = pk;
    lastA[i] = lc;
  }
  const at = (arr, t) => arr[Math.max(0, Math.min(N - 1, Math.round(t / dt)))];
  return {
    Tw,
    T0,
    beepT,
    OUT_T,
    temp,
    peak: (t) => (t < 0 ? -1 : at(peakA, t)),
    lastChange: (t) => at(lastA, t),
  };
})();
// lap timing for the beep step (u = lap fraction)
const B_IN = 0.08; // tip enters the water
const B_BEEP = 0.58; // beep lands just before the 60 % review capture
const B_RATE = SIM.beepT / (B_BEEP - B_IN); // sim seconds per lap-unit
const B_OUT_U = B_IN + SIM.OUT_T / B_RATE;
const B_END_T = (0.95 - B_IN) * B_RATE; // graph x range
const simTime = (u) => (u - B_IN) * B_RATE;

// ---- LCD (canvas 7-segment) ---------------------------------------------------
const SEG = {
  0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc',
  7: 'abc', 8: 'abcdefg', 9: 'abcdfg', L: 'fed', o: 'cdeg', ' ': '', '-': 'g',
};
function makeLCD() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 210;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  let key = '';

  function seg(x, y, w, h, s, on) {
    // one 7-seg digit at (x,y), cell w×h, stroke s
    const t = s;
    const hw = h / 2;
    const P = {
      a: [[x + t, y], [x + w - t, y], [x + w - t * 1.6, y + t], [x + t * 1.6, y + t]],
      d: [[x + t * 1.6, y + h - t], [x + w - t * 1.6, y + h - t], [x + w - t, y + h], [x + t, y + h]],
      g: [[x + t, y + hw], [x + t * 1.6, y + hw - t / 2], [x + w - t * 1.6, y + hw - t / 2], [x + w - t, y + hw], [x + w - t * 1.6, y + hw + t / 2], [x + t * 1.6, y + hw + t / 2]],
      f: [[x, y + t], [x + t, y + t * 1.6], [x + t, y + hw - t * 0.6], [x, y + hw - t * 0.2]],
      e: [[x, y + hw + t * 0.2], [x + t, y + hw + t * 0.6], [x + t, y + h - t * 1.6], [x, y + h - t]],
      b: [[x + w, y + t], [x + w, y + hw - t * 0.2], [x + w - t, y + hw - t * 0.6], [x + w - t, y + t * 1.6]],
      c: [[x + w, y + hw + t * 0.2], [x + w, y + h - t], [x + w - t, y + h - t * 1.6], [x + w - t, y + hw + t * 0.6]],
    };
    for (const k of 'abcdefg') {
      const lit = on.includes(k);
      g.fillStyle = lit ? '#1b221d' : 'rgba(40,52,44,0.05)';
      g.beginPath();
      P[k].forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.closePath();
      g.fill();
    }
  }

  // text: e.g. '37.0', 'Lo', '88.8'; deg: show °C; off: blank glass
  function draw(text, deg = true, off = false) {
    const k = `${text}|${deg}|${off}`;
    if (k === key) return;
    key = k;
    const grd = g.createLinearGradient(0, 0, 0, c.height);
    grd.addColorStop(0, '#c6cdb9');
    grd.addColorStop(1, '#b3bba5');
    g.fillStyle = grd;
    g.fillRect(0, 0, c.width, c.height);
    if (!off) {
      g.save();
      g.setTransform(1, 0, -0.05, 1, 9, 0); // slight LCD italic
      const chars = text.replace('.', '');
      const dp = text.includes('.');
      const cells = chars.padStart(3, ' ').slice(-3).split('');
      const X = [26, 140, 276];
      cells.forEach((ch, i) => seg(X[i], 26, 96, 158, 21, SEG[ch] ?? ''));
      g.fillStyle = dp ? '#1b221d' : 'rgba(40,52,44,0.05)';
      g.fillRect(246, 163, 20, 20);
      // °C
      g.lineWidth = 8;
      g.strokeStyle = deg ? '#1b221d' : 'rgba(40,52,44,0.05)';
      g.beginPath();
      g.arc(404, 46, 12, 0, TAU);
      g.stroke();
      seg(426, 34, 62, 112, 14, deg ? 'afed' : '');
      g.restore();
    }
    tex.needsUpdate = true;
  }
  draw('37.0');
  return { tex, draw };
}

// ---- small canvas text planes (axis ticks on the floating graphs) -------------
function textPlane(text, { w = 0.3, h = 0.075, color = '#e9ecf2', weight = 600, align = 'center' } = {}) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.round((512 * h) / w);
  const g = c.getContext('2d');
  g.font = `${weight} ${Math.round(c.height * 0.62)}px "Segoe UI", system-ui, sans-serif`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = color;
  const x = align === 'left' ? 6 : align === 'right' ? c.width - 6 : c.width / 2;
  g.fillText(text, x, c.height / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  return m;
}

// glowing ribbon through a list of 2D points (graph plane, z = 0)
function ribbon(pts, thick, color, opacity = 1) {
  const n = pts.length;
  const pos = new Float32Array(n * 2 * 3);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    const nx = -ty * (thick / 2);
    const ny = tx * (thick / 2);
    pos.set([pts[i][0] + nx, pts[i][1] + ny, 0, pts[i][0] - nx, pts[i][1] - ny, 0], i * 6);
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  );
  mesh.frustumCulled = false;
  mesh.userData.segments = n - 1;
  return mesh;
}

// straight dashed line from a to b (2D), as thin boxes
function dashed(a, b, { dash = 0.03, gap = 0.022, thick = 0.006, color = 0xe9ecf2, opacity = 0.8 } = {}) {
  const g = new THREE.Group();
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false });
  for (let s = 0; s < L; s += dash + gap) {
    const len = Math.min(dash, L - s);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, thick), mat);
    const mid = s + len / 2;
    m.position.set(a[0] + Math.cos(ang) * mid, a[1] + Math.sin(ang) * mid, 0);
    m.rotation.z = ang;
    g.add(m);
  }
  return g;
}

function glowMat(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false });
}

export function buildThermometer({ scene }) {
  const root = new THREE.Group();
  scene.add(root);
  const labels = calloutSets(['exterior', 'internal', 'tip', 'race', 'curve', 'beep']);

  const plinth = studioPlinth({ w: 3.4, h: Y_PLINTH, d: 1.75 });
  root.add(plinth);

  // =========================================================================
  // MATERIALS
  // =========================================================================
  const shellMat = materials.glossPolymer(0xf2f1ec);
  const capMat = new THREE.MeshPhysicalMaterial({ color: 0x2a64c8, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.3 });
  const buttonMat = new THREE.MeshPhysicalMaterial({ color: 0x2a64c8, roughness: 0.55, clearcoat: 0.15 });
  const bezelMat = new THREE.MeshPhysicalMaterial({ color: 0x3b4048, roughness: 0.5, clearcoat: 0.2 });
  const steelMat = materials.brushedSteel(0xd0d5dc);
  steelMat.roughness = 0.36;
  const pcbMat = new THREE.MeshPhysicalMaterial({ color: 0x1d6a3c, roughness: 0.45, clearcoat: 0.35, clearcoatRoughness: 0.3 });
  const goldMat = new THREE.MeshPhysicalMaterial({ color: 0xd9b25a, metalness: 1, roughness: 0.32 });
  const blobMat = new THREE.MeshPhysicalMaterial({ color: 0x0d0e10, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const smdBlack = new THREE.MeshPhysicalMaterial({ color: 0x17181b, roughness: 0.5 });
  const smdEnd = new THREE.MeshPhysicalMaterial({ color: 0xc9ccd2, metalness: 1, roughness: 0.35 });
  const capTan = new THREE.MeshPhysicalMaterial({ color: 0xb48a5a, roughness: 0.55 });
  const cellMat = new THREE.MeshPhysicalMaterial({ color: 0xc4c9d0, metalness: 1, roughness: 0.24 });
  const brassMat = new THREE.MeshPhysicalMaterial({ color: 0xc9a14e, metalness: 1, roughness: 0.3 });
  const ceramicMat = new THREE.MeshPhysicalMaterial({ color: 0xece9e0, roughness: 0.6 });
  const zebraMat = new THREE.MeshPhysicalMaterial({ color: 0xc9b9b5, roughness: 0.8 });
  const lcdGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x8f9a89, roughness: 0.3 });
  const redWire = new THREE.MeshPhysicalMaterial({ color: 0xc8352c, roughness: 0.45, clearcoat: 0.3 });
  const whiteWire = new THREE.MeshPhysicalMaterial({ color: 0xe8e6df, roughness: 0.45, clearcoat: 0.3 });

  // =========================================================================
  // THERMOMETER (local frame: x along length, tip at +x; y up; origin = body centre)
  // =========================================================================
  const thermo = new THREE.Group();
  root.add(thermo);
  thermo.rotation.order = 'ZYX';

  // --- lofted shell -----------------------------------------------------------
  function st(x, w, h, n, cy) {
    return { x, w, h, n, cy: cy ?? (h - H) * 0.6 };
  }
  function loft(stations, M, mat, { capStart = true, capEnd = true } = {}) {
    const pos = [];
    const uv = [];
    const idx = [];
    stations.forEach((s, i) => {
      for (let j = 0; j < M; j++) {
        const th = -Math.PI / 2 + (j / M) * TAU;
        const c = Math.cos(th);
        const sn = Math.sin(th);
        const e = 2 / s.n;
        pos.push(s.x, s.cy + s.h * Math.sign(sn) * Math.abs(sn) ** e, s.w * Math.sign(c) * Math.abs(c) ** e);
        uv.push(j / M, i / (stations.length - 1));
      }
    });
    const N = stations.length;
    for (let i = 0; i < N - 1; i++) {
      for (let j = 0; j < M; j++) {
        const a = i * M + j;
        const b = i * M + ((j + 1) % M);
        const c = (i + 1) * M + j;
        const d = (i + 1) * M + ((j + 1) % M);
        idx.push(a, c, b, b, c, d);
      }
    }
    if (capStart) {
      const s = stations[0];
      const ci = pos.length / 3;
      pos.push(s.x, s.cy, 0);
      uv.push(0.5, 0);
      for (let j = 0; j < M; j++) idx.push(ci, j, (j + 1) % M);
    }
    if (capEnd) {
      const s = stations[N - 1];
      const ci = pos.length / 3;
      pos.push(s.x, s.cy, 0);
      uv.push(0.5, 1);
      const o = (N - 1) * M;
      for (let j = 0; j < M; j++) idx.push(ci, o + ((j + 1) % M), o + j);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  // battery cap: rounded end dome + short collar
  const capSt = [];
  for (let k = 0; k <= 10; k++) {
    const s = k / 10;
    const f = Math.max(0.02, Math.sin((s * Math.PI) / 2));
    const x = -1.27 + 0.1 * (1 - Math.cos((s * Math.PI) / 2));
    capSt.push(st(x, W * f, H * f, 2 + 1.6 * f, 0));
  }
  capSt.push(st(-1.146, W, H, 3.6, 0));
  capSt.push(st(-1.142, W * 0.975, H * 0.97, 3.6, 0));
  const batteryCap = loft(capSt, 64, capMat);
  thermo.add(batteryCap);

  // body: full section, taper, round probe neck
  const bodySt = [st(-1.138, W * 0.975, H * 0.97, 3.6, 0), st(-1.132, W, H, 3.6, 0)];
  for (const [x, f] of [[-1.0, 1], [-0.6, 0.995], [-0.2, 0.985], [0.12, 0.99], [0.33, 0.985]]) {
    bodySt.push(st(x, W * f, H, 3.6, 0));
  }
  for (let t = 1; t <= 12; t++) {
    const f = smooth(t / 12);
    bodySt.push(st(0.33 + (0.37 * t) / 12, 0.187 + (0.062 - 0.187) * f, H + (0.047 - H) * f, 3.6 + (2 - 3.6) * f));
  }
  for (const [x, w, h] of [[0.85, 0.056, 0.0465], [0.98, 0.052, 0.0455], [1.02, 0.049, 0.0445], [1.05, 0.0455, 0.0425], [1.064, 0.043, 0.0405]]) {
    bodySt.push(st(x, w, h, 2));
  }
  const body = loft(bodySt, 64, shellMat, { capStart: true, capEnd: true });
  thermo.add(body);

  // LCD window (digits) + bezel
  const LCD_X = -0.48;
  const LCD_W = 0.44;
  const LCD_D = 0.18;
  const lcd = makeLCD();
  const lcdMat = new THREE.MeshPhysicalMaterial({ map: lcd.tex, roughness: 0.32, clearcoat: 0.55, clearcoatRoughness: 0.08 });
  const lcdPlate = new THREE.Mesh(new THREE.PlaneGeometry(LCD_W, LCD_D), lcdMat);
  lcdPlate.rotation.x = -Math.PI / 2;
  lcdPlate.position.set(LCD_X, H + 0.0035, 0);
  lcdPlate.receiveShadow = true;
  thermo.add(lcdPlate);
  function roundRect(w, h, r) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + r, -h / 2);
    s.lineTo(w / 2 - r, -h / 2);
    s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    s.lineTo(w / 2, h / 2 - r);
    s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    s.lineTo(-w / 2 + r, h / 2);
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    s.lineTo(-w / 2, -h / 2 + r);
    s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return s;
  }
  const bezelShape = roundRect(LCD_W + 0.03, LCD_D + 0.03, 0.03);
  const hole = roundRect(LCD_W - 0.004, LCD_D - 0.004, 0.012);
  bezelShape.holes.push(hole);
  const bezel = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bezelShape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2, curveSegments: 10 }),
    bezelMat,
  );
  bezel.rotation.x = -Math.PI / 2;
  bezel.position.set(LCD_X, H - 0.004, 0);
  bezel.castShadow = true;
  thermo.add(bezel);

  // power button
  const BTN_X = -0.93;
  const button = lathe([[0.066, 0], [0.066, 0.009], [0.058, 0.017], [0.035, 0.0225], [0, 0.024]], buttonMat, 40);
  button.position.set(BTN_X, H - 0.009, 0);
  thermo.add(button);
  const btnRing = new THREE.Mesh(new THREE.TorusGeometry(0.069, 0.0035, 8, 40), bezelMat);
  btnRing.rotation.x = Math.PI / 2;
  btnRing.position.set(BTN_X, H - 0.001, 0);
  thermo.add(btnRing);

  // steel tip cap (full) — hollow look never needed on the real one
  const capOuterProfile = [[0.036, 0], [CAP_R, 0.006], [CAP_R, CAP_L - CAP_R]];
  for (let k = 1; k <= 10; k++) {
    const p = ((k / 10) * Math.PI) / 2;
    capOuterProfile.push([Math.max(0, CAP_R * Math.cos(p)), CAP_L - CAP_R + CAP_R * Math.sin(p)]);
  }
  const tipCap = lathe(capOuterProfile, steelMat, 40);
  tipCap.rotation.z = -Math.PI / 2;
  tipCap.position.set(CAP_X0, NECK_CY, 0);
  thermo.add(tipCap);

  const dress = [batteryCap, body, bezel, button, btnRing];

  // --- internals ----------------------------------------------------------------
  const inner = new THREE.Group();
  thermo.add(inner);
  const PCB_Y = -0.045;
  const PCB_TOP = PCB_Y + 0.008;
  const pcb = beveledBox(1.32, 0.016, 0.3, pcbMat, 0.006);
  pcb.position.set(-0.36, PCB_Y, 0);
  inner.add(pcb);
  // gold pads / traces: battery contacts, wire solder pads, LCD row
  for (const [x, z] of [[-0.99, 0.06], [-0.99, -0.06], [0.275, 0.019], [0.275, -0.019]]) {
    const p = box3(0.03, 0.002, 0.022, goldMat);
    p.position.set(x, PCB_TOP + 0.001, z);
    inner.add(p);
  }
  for (let i = 0; i < 12; i++) {
    const p = box3(0.012, 0.002, 0.03, goldMat);
    p.position.set(LCD_X - 0.2 + i * 0.036, PCB_TOP + 0.001, 0.12);
    inner.add(p);
  }
  function box3(w, h, d, m) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.castShadow = true;
    return b;
  }
  for (const [x, z, w] of [[0.05, 0.05, 0.3], [0.05, -0.05, 0.3], [-0.12, 0.1, 0.2]]) {
    const t = box3(w, 0.0015, 0.006, goldMat);
    t.position.set(x, PCB_TOP + 0.0008, z);
    inner.add(t);
  }

  // LR41 button cell, standing flat in the battery pocket
  const cell = new THREE.Group();
  const cellCan = new THREE.Mesh(new THREE.CylinderGeometry(0.079, 0.079, 0.064, 48), cellMat);
  const cellTop = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.066, 0.008, 40), cellMat);
  cellTop.position.y = 0.036;
  const cellSeal = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.004, 8, 40), new THREE.MeshPhysicalMaterial({ color: 0x24262a, roughness: 0.7 }));
  cellSeal.rotation.x = Math.PI / 2;
  cellSeal.position.y = 0.032;
  cell.add(cellCan, cellTop, cellSeal);
  cell.position.set(-1.11, -0.012, 0);
  cell.traverse((o) => (o.castShadow = true));
  inner.add(cell);
  // spring contacts
  for (const [y, z] of [[-0.05, 0.03], [0.03, -0.03]]) {
    const tab = box3(0.12, 0.004, 0.03, brassMat);
    tab.position.set(-1.06, y, z);
    tab.rotation.z = y > 0 ? -0.18 : 0.05;
    inner.add(tab);
  }

  // tactile switch + plunger under the button
  const tact = beveledBox(0.075, 0.022, 0.075, smdBlack, 0.004);
  tact.position.set(BTN_X, PCB_TOP + 0.011, 0);
  inner.add(tact);
  const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 16), new THREE.MeshPhysicalMaterial({ color: 0xeeeeea, roughness: 0.5 }));
  plunger.position.set(BTN_X, PCB_TOP + 0.072, 0);
  inner.add(plunger);

  // LCD glass module on zebra strips
  const lcdGlass = beveledBox(LCD_W, 0.04, LCD_D, lcdGlassMat, 0.004);
  lcdGlass.position.set(LCD_X, H - 0.022, 0);
  inner.add(lcdGlass);
  for (const z of [-0.075, 0.075]) {
    const zb = box3(LCD_W - 0.02, H - 0.042 - PCB_TOP, 0.014, zebraMat);
    zb.position.set(LCD_X, (PCB_TOP + H - 0.042) / 2, z);
    inner.add(zb);
  }

  // piezo beeper (brass disc + ceramic + silver electrode)
  const PIEZO_X = -0.1;
  const piezo = new THREE.Group();
  const pzBrass = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.005, 48), brassMat);
  const pzCer = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.005, 40), ceramicMat);
  pzCer.position.y = 0.005;
  const pzEl = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.002, 40), smdEnd);
  pzEl.position.y = 0.0085;
  piezo.add(pzBrass, pzCer, pzEl);
  piezo.position.set(PIEZO_X, PCB_TOP + 0.014, 0);
  piezo.traverse((o) => (o.castShadow = true));
  inner.add(piezo);
  for (const z of [-0.02, 0.02]) {
    const st2 = box3(0.01, 0.012, 0.01, goldMat);
    st2.position.set(PIEZO_X, PCB_TOP + 0.006, z * 3.5);
    inner.add(st2);
  }

  // chip-on-board: the IC hides under a black epoxy dome
  const COB_X = 0.11;
  const blob = new THREE.Mesh(new THREE.SphereGeometry(0.062, 40, 20, 0, TAU, 0, Math.PI / 2), blobMat);
  blob.scale.set(1, 0.38, 1);
  blob.position.set(COB_X, PCB_TOP, 0);
  blob.castShadow = true;
  inner.add(blob);

  // reference resistor (0805 chip) + timing capacitor
  function smd(len, w, h, bodyMat) {
    const g = new THREE.Group();
    const b = beveledBox(len * 0.62, h, w, bodyMat, 0.003);
    g.add(b);
    for (const s of [-1, 1]) {
      const e = beveledBox(len * 0.2, h * 1.02, w * 1.02, smdEnd, 0.003);
      e.position.x = s * len * 0.4;
      g.add(e);
    }
    return g;
  }
  const refRes = smd(0.05, 0.03, 0.018, smdBlack);
  refRes.position.set(0.235, PCB_TOP + 0.009, 0.07);
  inner.add(refRes);
  const timeCap = smd(0.05, 0.03, 0.024, capTan);
  timeCap.position.set(0.235, PCB_TOP + 0.012, -0.07);
  inner.add(timeCap);

  // the two hair-thin sensor wires: board → down the neck → into the cap
  const wireCurves = [];
  for (const [z, mat] of [[0.012, redWire], [-0.012, whiteWire]]) {
    const w = tubeAlong(
      [[0.28, PCB_TOP + 0.003, z * 1.6], [0.38, -0.034, z * 1.3], [0.55, -0.038, z], [0.8, -0.039, z * 0.8], [1.0, -0.039, z * 0.6], [1.075, NECK_CY, z * 0.45]],
      0.0052,
      mat,
      { tubularSegments: 90, radialSegments: 10 },
    );
    inner.add(w);
    wireCurves.push(w.userData.curve);
  }
  // measurement current: dots travelling the loop (out on one wire, back on the other)
  const wireDots = [];
  const wdGeo = new THREE.SphereGeometry(0.009, 10, 8);
  for (let wI = 0; wI < 2; wI++) {
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(wdGeo, glowMat(ACCENT, 0.95));
      inner.add(m);
      noAO(m);
      m.userData.w = wI;
      m.userData.ph = i / 5;
      wireDots.push(m);
    }
  }

  // --- exterior + internal callouts --------------------------------------------
  labels.add('exterior', tipCap, 'Steel tip', [-0.041, 0.15, 0.0], 70, 70);
  labels.add('exterior', lcdPlate, 'LCD', [0.1, 0.04, 0], 75, 62);
  labels.add('exterior', button, 'Power button', [0, 0.02, 0], 75, 66);
  labels.add('exterior', batteryCap, 'Battery cap', [-1.21, 0.07, 0.0], 95, 60);

  labels.add('internal', cell, '1.5 V button cell', [0, 0.04, 0.03], 62, 70);
  labels.add('internal', blob, 'Chip under black epoxy', [0, 0.064, 0], 70, 84);
  labels.add('internal', piezo, 'Piezo beeper', [0, 0.01, 0.06], -100, 80);
  labels.add('internal', refRes, 'Reference resistor', [0, 0.01, 0], 40, 76);
  labels.add('internal', timeCap, 'Timing capacitor', [0, 0.012, 0], -30, 60);
  labels.add('internal', lcdGlass, 'LCD', [0.12, 0.022, -0.04], 85, 56);
  const wireAnchor = new THREE.Object3D();
  wireAnchor.position.set(0.86, -0.034, 0);
  inner.add(wireAnchor);
  labels.add('internal', wireAnchor, 'Two sensor wires', [0, 0, 0], -55, 66);

  // =========================================================================
  // TIP INSERT — the steel cap cut in half, magnified 5.5×
  // =========================================================================
  const tipIns = new THREE.Group();
  tipIns.position.set(0.82, 1.02, 0.12);
  tipIns.scale.setScalar(5.5);
  root.add(tipIns);
  const IN_R = 0.0345;
  const DOME0 = CAP_L - CAP_R; // 0.185
  const outerP = [[0.036, 0], [CAP_R, 0.006], [CAP_R, DOME0]];
  const innerP = [[IN_R, 0], [IN_R, DOME0]];
  for (let k = 1; k <= 12; k++) {
    const p = ((k / 12) * Math.PI) / 2;
    outerP.push([Math.max(0, CAP_R * Math.cos(p)), DOME0 + CAP_R * Math.sin(p)]);
    innerP.push([Math.max(0, IN_R * Math.cos(p)), DOME0 + IN_R * Math.sin(p)]);
  }
  const halfLathe = (prof, mat) => {
    const m = new THREE.Mesh(
      new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 32, Math.PI / 2, Math.PI),
      mat,
    );
    m.rotation.z = -Math.PI / 2; // lathe +y → +x (axis), lathe x → −y
    return m;
  };
  const insSteel = steelMat.clone();
  insSteel.roughness = 0.42;
  insSteel.emissive = new THREE.Color(ACCENT);
  insSteel.emissiveIntensity = 0;
  const insOuter = halfLathe(outerP, insSteel);
  const linerMat = new THREE.MeshPhysicalMaterial({ color: 0x4d525a, metalness: 0.5, roughness: 0.75, side: THREE.DoubleSide });
  const insLiner = halfLathe(innerP, linerMat);
  tipIns.add(insOuter, insLiner);
  // steel section (C-shaped strip on the cut plane)
  const cPoly = [];
  outerP.forEach(([r, y]) => cPoly.push([y, r]));
  [...outerP].reverse().slice(1).forEach(([r, y]) => cPoly.push([y, -r]));
  innerP.forEach(([r, y]) => cPoly.push([y, -r]));
  [...innerP].reverse().slice(1).forEach(([r, y]) => cPoly.push([y, r]));
  const cShape = new THREE.Shape(cPoly.map(([x, y]) => new THREE.Vector2(x, y)));
  const secMat = new THREE.MeshPhysicalMaterial({ color: 0xdfe3e8, metalness: 1, roughness: 0.48, emissive: new THREE.Color(ACCENT), emissiveIntensity: 0 });
  const steelSec = new THREE.Mesh(new THREE.ShapeGeometry(cShape, 8), secMat);
  steelSec.position.z = 0.0002;
  tipIns.add(steelSec);
  // epoxy fill: translucent half volume + heat-mapped section face
  const epoxyMat = new THREE.MeshPhysicalMaterial({ color: 0xc8a258, roughness: 0.3, transparent: true, opacity: 0.2, depthWrite: false });
  const epoxy = halfLathe(innerP.map(([r, y]) => [Math.max(0, r - 0.0006), y]), epoxyMat);
  tipIns.add(epoxy);
  const ePoly = [];
  innerP.forEach(([r, y]) => ePoly.push([y, r]));
  [...innerP].reverse().slice(1).forEach(([r, y]) => ePoly.push([y, -r]));
  const heatU = { uFront: { value: 0 }, uAmp: { value: 0 } };
  const heatMat = new THREE.ShaderMaterial({
    uniforms: heatU,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uFront, uAmp; varying vec2 vP;
      void main(){
        float R = ${IN_R.toFixed(4)};
        float d = vP.x > ${DOME0.toFixed(4)} ? R - length(vec2(vP.x - ${DOME0.toFixed(4)}, vP.y)) : R - abs(vP.y);
        float p = clamp(d / R, 0.0, 1.0);
        float w = (1.0 - smoothstep(uFront - 0.22, uFront + 0.02, p)) * uAmp;
        vec3 cool = vec3(0.42, 0.33, 0.16);
        vec3 warm = vec3(1.0, 0.36, 0.2);
        gl_FragColor = vec4(mix(cool, warm, w), 0.34 + 0.46 * w);
      }`,
  });
  const epoxySec = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(ePoly.map(([x, y]) => new THREE.Vector2(x, y))), 8), heatMat);
  epoxySec.position.z = 0.0001;
  tipIns.add(epoxySec);
  // thermistor bead + leads + the two insulated wires
  const BEAD_X = 0.193;
  const beadMat = new THREE.MeshPhysicalMaterial({
    color: 0x3a2216, roughness: 0.14, transparent: true, opacity: 0.62, depthWrite: false,
    emissive: new THREE.Color(ACCENT), emissiveIntensity: 0,
  });
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.012, 32, 20), beadMat);
  bead.scale.set(1.25, 1, 1);
  bead.position.set(BEAD_X, 0, 0);
  bead.renderOrder = 2;
  tipIns.add(bead);
  const leadMat = new THREE.MeshPhysicalMaterial({ color: 0xc9cdd3, metalness: 1, roughness: 0.3 });
  for (const s of [-1, 1]) {
    const lead = tubeAlong([[BEAD_X - 0.008, s * 0.0035, 0], [0.15, s * 0.006, 0], [0.09, s * 0.007, 0], [0.05, s * 0.008, 0]], 0.0011, leadMat, { tubularSegments: 30, radialSegments: 8 });
    tipIns.add(lead);
    const ins = tubeAlong([[0.05, s * 0.008, 0], [0.0, s * 0.009, 0], [-0.06, s * 0.01, 0], [-0.13, s * 0.012, 0]], 0.0028, s > 0 ? redWire : whiteWire, { tubularSegments: 30, radialSegments: 10 });
    tipIns.add(ins);
  }
  // neck stub, ghosted, for context
  const stubMat = new THREE.MeshPhysicalMaterial({ color: 0xf2f1ec, roughness: 0.5, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide });
  const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 32, 1, true, Math.PI / 2, Math.PI), stubMat);
  stub.rotation.z = -Math.PI / 2;
  stub.position.x = -0.065;
  tipIns.add(stub);
  // charge carriers inside the bead
  const NCAR = 40;
  const carriers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0017, 8, 6), glowMat(0xffc09a, 1), NCAR);
  carriers.renderOrder = 3;
  carriers.frustumCulled = false;
  const carBase = [];
  for (let i = 0; i < NCAR; i++) {
    const r = 0.0095 * Math.cbrt(hash(i + 1));
    const th = TAU * hash(i + 7.3);
    const ph = Math.acos(2 * hash(i + 3.1) - 1);
    carBase.push([BEAD_X + r * Math.sin(ph) * Math.cos(th) * 1.2, r * Math.sin(ph) * Math.sin(th), r * Math.cos(ph)]);
  }
  tipIns.add(carriers);
  noAO(tipIns);
  // callouts (anchors in insert-local units)
  const tA = (x, y, z = 0) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    tipIns.add(o);
    return o;
  };
  labels.add('tip', tA(0.1, CAP_R, -0.01), 'Steel cap', [0, 0, 0], 95, 58);
  labels.add('tip', tA(0.12, -0.02, 0.0005), 'Thermal epoxy', [0, 0, 0], -75, 62);
  labels.add('tip', tA(BEAD_X, 0.008, 0.006), 'Thermistor bead', [0, 0, 0], 78, 88);
  labels.add('tip', tA(0.03, 0.009, 0.003), 'Two sensor wires', [0, 0, 0], 120, 60);

  // =========================================================================
  // RACE INSERT — one capacitor, two lanes, a switch
  // =========================================================================
  const raceG = new THREE.Group();
  raceG.position.set(0.2, 1.3, -0.12);
  root.add(raceG);
  const copper = new THREE.MeshPhysicalMaterial({ color: 0xd98d58, metalness: 1, roughness: 0.34 });
  const LANE_Y = [0.2, 0.0]; // bead, reference
  const NODE_X = -0.68;
  const SW = new THREE.Vector2(0.16, 0.1);
  const CONTACT_X = 0.04;
  const trace = (pts, r = 0.0085) => {
    const t = tubeAlong(pts, r, copper, { tubularSegments: 40, radialSegments: 10, tension: 0 });
    raceG.add(t);
    return t;
  };
  trace([[NODE_X, -0.02, 0], [NODE_X, 0.22, 0]]);
  trace([[NODE_X - 0.14, 0.1, 0], [NODE_X, 0.1, 0]]);
  const laneCurves = LANE_Y.map((y) => {
    const t = trace([[NODE_X, y, 0], [-0.2, y, 0], [CONTACT_X, y, 0]]);
    return t.userData.curve;
  });
  for (const y of LANE_Y) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 20), goldMat);
    pad.rotation.x = Math.PI / 2;
    pad.position.set(CONTACT_X, y, 0);
    raceG.add(pad);
  }
  // bead (enlarged, glowing warm — it is at 39 °C)
  const raceBeadMat = new THREE.MeshPhysicalMaterial({ color: 0x3a2216, roughness: 0.16, clearcoat: 0.6, emissive: new THREE.Color(ACCENT), emissiveIntensity: 0.35 });
  const raceBead = new THREE.Mesh(new THREE.SphereGeometry(0.05, 32, 20), raceBeadMat);
  raceBead.scale.set(1.35, 1, 1);
  raceBead.position.set(-0.33, LANE_Y[0], 0);
  raceG.add(raceBead);
  // reference chip resistor (enlarged)
  const raceRef = smd(0.17, 0.08, 0.05, smdBlack);
  raceRef.position.set(-0.33, LANE_Y[1], 0);
  raceG.add(raceRef);
  // switch blade
  const swPivot = new THREE.Group();
  swPivot.position.set(SW.x, SW.y, 0.012);
  raceG.add(swPivot);
  const blade = beveledBox(0.15, 0.018, 0.012, goldMat, 0.004);
  blade.position.x = -0.075;
  swPivot.add(blade);
  const pivotPin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 20), smdEnd);
  pivotPin.rotation.x = Math.PI / 2;
  swPivot.add(pivotPin);
  const angBead = Math.atan2(LANE_Y[0] - SW.y, CONTACT_X - SW.x); // blade points from pivot to contact
  const angRef = Math.atan2(LANE_Y[1] - SW.y, CONTACT_X - SW.x);
  const bladeLen = Math.hypot(CONTACT_X - SW.x, LANE_Y[0] - SW.y);
  blade.scale.x = bladeLen / 0.15;
  blade.position.x = bladeLen / 2;
  // output → capacitor plates → ground
  const CAPX = 0.42;
  trace([[SW.x, SW.y, 0], [CAPX - 0.05, SW.y, 0]]);
  const plateMat = new THREE.MeshPhysicalMaterial({ color: 0xc9ced6, metalness: 1, roughness: 0.3 });
  const plateA = beveledBox(0.022, 0.3, 0.16, plateMat, 0.005);
  plateA.position.set(CAPX - 0.04, SW.y, 0);
  const plateB = beveledBox(0.022, 0.3, 0.16, plateMat, 0.005);
  plateB.position.set(CAPX + 0.04, SW.y, 0);
  raceG.add(plateA, plateB);
  trace([[CAPX + 0.05, SW.y, 0], [CAPX + 0.13, SW.y, 0], [CAPX + 0.13, -0.08, 0]]);
  // charges on the plates' inner faces
  const NQ = 20;
  const plusQ = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 10, 8), glowMat(ACCENT, 1), NQ);
  const minusQ = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 10, 8), glowMat(0x58a8ff, 1), NQ);
  plusQ.frustumCulled = minusQ.frustumCulled = false;
  raceG.add(plusQ, minusQ);
  const qSlots = [];
  for (let i = 0; i < NQ; i++) qSlots.push([(i % 4) * 0.04 - 0.06, Math.floor(i / 4) * 0.055 - 0.11]);
  qSlots.sort((a, b) => hash(a[0] * 9 + a[1] * 31) - hash(b[0] * 9 + b[1] * 31));
  // charge-level gauge
  const GX = CAPX + 0.25;
  const gTube = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.34, 28, 1, true), materials.glass(0xdfe8f2, 0.18));
  gTube.position.set(GX, SW.y, 0);
  raceG.add(gTube);
  const gFillMat = glowMat(ACCENT, 0.9);
  const gFill = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1, 24), gFillMat);
  gFill.position.set(GX, SW.y - 0.165, 0);
  raceG.add(gFill);
  const trip = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.005, 8, 32), glowMat(0xe9ecf2, 0.85));
  trip.rotation.x = Math.PI / 2;
  trip.position.set(GX, SW.y + 0.15, 0);
  raceG.add(trip);
  // current dots on the active lane
  const laneDots = [];
  for (let L = 0; L < 2; L++) {
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), glowMat(L === 0 ? ACCENT : 0xcfe0ff, 1));
      m.userData = { L, ph: i / 6 };
      raceG.add(m);
      laneDots.push(m);
    }
  }
  // race bars
  const BAR_X0 = -0.6;
  const BAR_LEN = 1.05; // = reference total time
  const BAR_Y = [-0.27, -0.38];
  const railMat = new THREE.MeshPhysicalMaterial({ color: 0x2b2e35, roughness: 0.6 });
  const bars = [];
  const barMats = [glowMat(ACCENT, 0.95), glowMat(0xd6e2f2, 0.95)];
  BAR_Y.forEach((y, i) => {
    const rail = beveledBox(BAR_LEN + 0.12, 0.034, 0.03, railMat, 0.008);
    rail.position.set(BAR_X0 + (BAR_LEN + 0.12) / 2 - 0.02, y, -0.012);
    raceG.add(rail);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.022, 0.02), barMats[i]);
    bar.position.set(BAR_X0, y, 0.008);
    raceG.add(bar);
    const ticks = [];
    for (let k = 0; k < 4; k++) {
      const tk = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.05, 0.022), glowMat(0xffffff, 0.9));
      tk.position.set(BAR_X0 + (BAR_LEN * (i === 0 ? RACE_RATIO : 1) * (k + 1)) / 4, y, 0.01);
      raceG.add(tk);
      ticks.push(tk);
    }
    bars.push({ bar, ticks });
  });
  const finishBead = BAR_X0 + BAR_LEN * RACE_RATIO;
  const finishRef = BAR_X0 + BAR_LEN;
  const gapMark = new THREE.Mesh(new THREE.PlaneGeometry(finishRef - finishBead, 0.15), glowMat(ACCENT, 0.22));
  gapMark.position.set((finishBead + finishRef) / 2, (BAR_Y[0] + BAR_Y[1]) / 2, 0.02);
  raceG.add(gapMark);
  const finLines = [finishBead, finishRef].map((x) => {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(0.005, 0.17), glowMat(0xffffff, 0.8));
    l.position.set(x, (BAR_Y[0] + BAR_Y[1]) / 2, 0.022);
    raceG.add(l);
    return l;
  });
  const lblBead = textPlane('bead · 39 °C', { w: 0.45, h: 0.075, align: 'right', color: '#ffb7a6' });
  lblBead.position.set(BAR_X0 - 0.25, BAR_Y[0], 0.01);
  const lblRef = textPlane('reference · 37.00 °C', { w: 0.62, h: 0.075, align: 'right', color: '#dbe6f5' });
  lblRef.position.set(BAR_X0 - 0.33, BAR_Y[1], 0.01);
  raceG.add(lblBead, lblRef);
  noAO(raceG);
  const rA = (x, y, z = 0) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    raceG.add(o);
    return o;
  };
  labels.add('race', rA(-0.33, LANE_Y[0] + 0.05), 'Bead in the tip (39 °C)', [0, 0, 0], 95, 52);
  labels.add('race', rA(-0.27, LANE_Y[1] - 0.025, 0.04), 'Reference: twin at 37.00 °C', [0, 0, 0], -140, 45);
  labels.add('race', rA(SW.x, SW.y + 0.02, 0.02), 'Switch: one lane at a time', [0, 0, 0], 80, 70);
  labels.add('race', rA(CAPX, SW.y - 0.16), 'Timing capacitor', [0, 0, 0], -50, 40);
  labels.add('race', rA(GX, SW.y + 0.17), 'Trip level: one fill counted', [0, 0, 0], 100, 45);
  labels.add('race', rA((finishBead + finishRef) / 2, BAR_Y[1] - 0.03, 0.02), 'Same 4 fills, ~8 % sooner', [0, 0, 0], -40, 52);

  // =========================================================================
  // CURVE INSERT — resistance ratio vs temperature
  // =========================================================================
  const curveG = new THREE.Group();
  curveG.position.set(0.12, 1.12, -0.2);
  root.add(curveG);
  const GW = 1.3;
  const GH = 0.78;
  const T_LO = 32;
  const T_HI = 43;
  const R_LO = 0.74;
  const R_HI = 1.26;
  const gx = (T) => ((T - T_LO) / (T_HI - T_LO)) * GW;
  const gy = (r) => ((r - R_LO) / (R_HI - R_LO)) * GH;
  const axisMat = glowMat(0xe9ecf2, 0.55);
  const xAxis = new THREE.Mesh(new THREE.PlaneGeometry(GW + 0.06, 0.006), axisMat);
  xAxis.position.set(GW / 2, 0, 0);
  const yAxis = new THREE.Mesh(new THREE.PlaneGeometry(0.006, GH + 0.06), axisMat);
  yAxis.position.set(0, GH / 2, 0);
  curveG.add(xAxis, yAxis);
  const cPts = [];
  for (let i = 0; i <= 120; i++) {
    const T = T_LO + ((T_HI - T_LO) * i) / 120;
    cPts.push([gx(T), gy(ratioAt(T))]);
  }
  const curveLine = ribbon(cPts, 0.016, ACCENT, 1);
  curveG.add(curveLine);
  const chord = dashed([gx(T_LO), gy(ratioAt(T_LO))], [gx(T_HI), gy(ratioAt(T_HI))], { color: 0xdbe6f5, opacity: 0.7, thick: 0.008 });
  curveG.add(chord);
  // the sag: shaded gap between the straight line and the real curve
  {
    const pos = [];
    const idx = [];
    const r32 = ratioAt(T_LO);
    const r43 = ratioAt(T_HI);
    for (let i = 0; i <= 80; i++) {
      const T = T_LO + ((T_HI - T_LO) * i) / 80;
      const lin = r32 + ((r43 - r32) * (T - T_LO)) / (T_HI - T_LO);
      pos.push(gx(T), gy(ratioAt(T)), -0.001, gx(T), gy(lin), -0.001);
      if (i < 80) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const sag = new THREE.Mesh(g, glowMat(ACCENT, 0.2));
    sag.material.side = THREE.DoubleSide;
    curveG.add(sag);
  }
  // tie crosshair at 37 °C / 1.00
  const tieX = gx(37);
  const tieY = gy(1);
  curveG.add(dashed([tieX, 0], [tieX, tieY], { color: 0xe9ecf2, opacity: 0.35, thick: 0.004 }));
  curveG.add(dashed([0, tieY], [tieX, tieY], { color: 0xe9ecf2, opacity: 0.35, thick: 0.004 }));
  for (const [T, s] of [[32, '32'], [37, '37'], [43, '43 °C']]) {
    const t = textPlane(s, { w: 0.34, h: 0.085 });
    t.position.set(gx(T) + (T === 43 ? 0.05 : 0), -0.075, 0);
    curveG.add(t);
  }
  const t100 = textPlane('1.00', { w: 0.27, h: 0.085, align: 'right' });
  t100.position.set(-0.16, tieY, 0);
  curveG.add(t100);
  const yLbl = textPlane('race ratio', { w: 0.5, h: 0.085, align: 'left', color: '#c8ced8' });
  yLbl.position.set(0.03, GH + 0.08, 0);
  curveG.add(yLbl);
  // moving markers
  const mk = new THREE.Mesh(new THREE.SphereGeometry(0.022, 20, 14), glowMat(ACCENT, 1));
  const mkGhost = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), glowMat(0xdbe6f5, 0.9));
  const hLine = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.005), glowMat(0xe9ecf2, 0.6));
  const vLine = new THREE.Mesh(new THREE.PlaneGeometry(0.005, 1), glowMat(ACCENT, 0.7));
  const vGhost = new THREE.Mesh(new THREE.PlaneGeometry(0.004, 1), glowMat(0xdbe6f5, 0.5));
  const errBar = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.03), glowMat(ACCENT, 0.3));
  curveG.add(mk, mkGhost, hLine, vLine, vGhost, errBar);
  noAO(curveG);
  const cA = (x, y) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, 0);
    curveG.add(o);
    return o;
  };
  labels.add('curve', cA(gx(33), gy(ratioAt(33))), 'The bead’s real curve', [0, 0, 0], 170, 40);
  labels.add('curve', errBar, 'Straight line: ≤ 0.7 °C off', [0, 0, 0], -94, 112);
  labels.add('curve', cA(tieX, tieY), 'Ratio 1.00 = 37.00 °C', [0, 0, 0], 80, 90);

  // =========================================================================
  // BEEP SCENE — dish of 39 °C water + live temperature graph
  // =========================================================================
  const beepG = new THREE.Group();
  root.add(beepG);
  const DISH = new THREE.Vector3(1.02, Y_PLINTH, 0.22);
  const DISH_R = 0.6;
  const DISH_H = 0.36;
  const WATER_H = 0.28;
  const dishGlass = materials.glass(0xe6eef6, 0.16);
  const dishProfile = [[0, 0], [DISH_R - 0.03, 0], [DISH_R, 0.02], [DISH_R, DISH_H - 0.01], [DISH_R - 0.01, DISH_H], [DISH_R - 0.02, DISH_H - 0.01], [DISH_R - 0.02, 0.025], [DISH_R - 0.04, 0.018], [0, 0.018]];
  const dish = lathe(dishProfile, dishGlass, 64);
  dish.castShadow = false;
  dish.position.copy(DISH);
  beepG.add(dish);
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x9cc6e8, roughness: 0.08, transparent: true, opacity: 0.28, depthWrite: false });
  const water = new THREE.Mesh(new THREE.CylinderGeometry(DISH_R - 0.022, DISH_R - 0.04, WATER_H - 0.02, 64), waterMat);
  water.position.set(DISH.x, DISH.y + 0.018 + (WATER_H - 0.02) / 2, DISH.z);
  beepG.add(water);
  const WATER_TOP = DISH.y + WATER_H;
  // graph
  const bg = new THREE.Group();
  bg.position.set(0.05, 1.08, -0.5);
  beepG.add(bg);
  const BW = 1.75;
  const BH = 0.86;
  const BT0 = 20;
  const BT1 = 42;
  const bx = (t) => (t / B_END_T) * BW;
  const by = (T) => ((T - BT0) / (BT1 - BT0)) * BH;
  const bxA = new THREE.Mesh(new THREE.PlaneGeometry(BW + 0.05, 0.006), axisMat);
  bxA.position.set(BW / 2, 0, 0);
  const byA = new THREE.Mesh(new THREE.PlaneGeometry(0.006, BH + 0.05), axisMat);
  byA.position.set(0, BH / 2, 0);
  bg.add(bxA, byA);
  const simPts = [];
  const NB = 360;
  for (let i = 0; i <= NB; i++) {
    const t = (B_END_T * i) / NB;
    simPts.push([bx(t), by(SIM.temp(t))]);
  }
  const simLine = ribbon(simPts, 0.014, ACCENT, 1);
  bg.add(simLine);
  const trueLine = dashed([0, by(SIM.Tw)], [bx(SIM.OUT_T), by(SIM.Tw)], { color: 0x9fd0ff, opacity: 0.85, thick: 0.007 });
  bg.add(trueLine);
  for (const [T, s] of [[24, '24'], [39, '39 °C']]) {
    const t = textPlane(s, { w: 0.34, h: 0.085, align: 'right' });
    t.position.set(-0.19, by(T), 0);
    bg.add(t);
  }
  const tAx = textPlane('time →', { w: 0.4, h: 0.085, align: 'right', color: '#c8ced8' });
  tAx.position.set(BW - 0.18, -0.075, 0);
  bg.add(tAx);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), glowMat(0xffd2c4, 1));
  bg.add(head);
  // the payoff as numbers: water 39.0 vs what the screen stopped at
  const tagTrue = textPlane('water 39.0', { w: 0.42, h: 0.085, align: 'left', color: '#9fd0ff' });
  tagTrue.position.set(bx(SIM.OUT_T) + 0.03, by(SIM.Tw) + 0.06, 0);
  const beepShown = (Math.floor(SIM.peak(SIM.beepT) * 10 + 1e-6) / 10).toFixed(1);
  const tagBeep = textPlane(`beep · screen ${beepShown}`, { w: 0.62, h: 0.085, align: 'left', color: '#ff9f88' });
  tagBeep.position.set(bx(SIM.beepT) - 0.12, by(SIM.Tw) - 0.2, 0);
  bg.add(tagTrue, tagBeep);
  const bracket = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.022), glowMat(0xffffff, 0.85));
  bg.add(bracket);
  const bracketEnds = [0, 1].map(() => {
    const e = new THREE.Mesh(new THREE.PlaneGeometry(0.006, 0.05), glowMat(0xffffff, 0.85));
    bg.add(e);
    return e;
  });
  const bracketAnchor = new THREE.Object3D();
  bg.add(bracketAnchor);
  // beep rings (sound) — centred on the piezo, facing the camera side
  const rings = [0, 1, 2].map(() => {
    const r = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 56), glowMat(ACCENT, 0));
    r.material.side = THREE.DoubleSide;
    beepG.add(r);
    return r;
  });
  noAO(beepG);
  const waterAnchor = new THREE.Object3D();
  waterAnchor.position.set(DISH.x + 0.32, WATER_TOP - 0.06, DISH.z + 0.3);
  beepG.add(waterAnchor);
  labels.add('beep', waterAnchor, 'Water at 39.0 °C', [0, 0, 0], -30, 50);
  const trueAnchor = new THREE.Object3D();
  trueAnchor.position.set(bx(SIM.OUT_T * 0.25), by(SIM.Tw), 0);
  bg.add(trueAnchor);
  labels.add('beep', trueAnchor, 'True temperature', [0, 0, 0], 70, 40);
  labels.add('beep', bracketAnchor, '8 s with no change → beep', [0, 0, 0], -60, 64);
  const lcdAnchor = new THREE.Object3D();
  lcdAnchor.position.set(LCD_X + 0.12, H + 0.01, 0);
  thermo.add(lcdAnchor);
  labels.add('beep', lcdAnchor, 'Display holds the peak', [0, 0, 0], 60, 70);

  // =========================================================================
  // MAGNIFIED SCREEN — the same LCD texture, floated big beside the real one
  // (steps 5 and 6, where the copy asks you to read the digits)
  // =========================================================================
  const magG = new THREE.Group();
  root.add(magG);
  const MAG = 1.9;
  const magBezel = new THREE.Mesh(
    new THREE.ShapeGeometry(roundRect(LCD_W * MAG + 0.06, LCD_D * MAG + 0.06, 0.04), 8),
    new THREE.MeshPhysicalMaterial({ color: 0x2c3036, roughness: 0.5, clearcoat: 0.3 }),
  );
  magBezel.position.z = -0.004;
  const magScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(LCD_W * MAG, LCD_D * MAG),
    new THREE.MeshBasicMaterial({ map: lcd.tex, toneMapped: false }),
  );
  magG.add(magBezel, magScreen);
  const magLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const magLine = new THREE.Line(magLineGeo, new THREE.LineBasicMaterial({ color: 0xe9ecf2, transparent: true, opacity: 0.45, depthWrite: false }));
  magLine.frustumCulled = false;
  root.add(magLine);
  noAO(magG);
  const MAG_OFF = { curve: new THREE.Vector3(0.1, 0.6, 0.32), beep: new THREE.Vector3(0.24, -0.66, 0.74) };

  // =========================================================================
  // STATE + POSE
  // =========================================================================
  const S = {};
  const DEFAULTS = { reveal: 0, swing: 0, spin: 0, wires: 0, tip: 0, race: 0, curve: 0, beep: 0, lcd: '37.0' };
  const shellMeshes = [];
  for (const d of dress) d.traverse((o) => o.isMesh && shellMeshes.push(o));
  const ghostMats = [shellMat, capMat, buttonMat, bezelMat];
  const ghostBase = ghostMats.map((m) => m.clearcoat);

  function pin(state = {}) {
    Object.assign(S, DEFAULTS, state);
    const g = S.reveal > 0.5;
    ghostMats.forEach((m, i) => {
      m.transparent = g;
      m.opacity = g ? (m === shellMat ? 0.1 : 0.16) : 1;
      m.depthWrite = !g;
      m.clearcoat = g ? 0 : ghostBase[i];
      m.needsUpdate = true;
    });
    for (const o of shellMeshes) {
      o.userData.noOcclude = g;
      o.castShadow = !g;
    }
    inner.visible = g;
    for (const m of wireDots) m.visible = g && S.wires > 0;
    tipIns.visible = S.tip > 0;
    raceG.visible = S.race > 0;
    curveG.visible = S.curve > 0;
    beepG.visible = S.beep > 0;
    for (const r of rings) r.visible = S.beep > 0;
    magG.visible = magLine.visible = S.beep > 0 || S.curve > 0;
    if (!S.beep && !S.curve) lcd.draw(S.lcd);
  }

  const _q1 = new THREE.Quaternion();
  const _m4 = new THREE.Matrix4();
  const _v = new THREE.Vector3();
  const TIP_LOCAL = new THREE.Vector3(CAP_X0 + CAP_L, NECK_CY, 0);
  const DIP_TILT = -0.44; // ~25° tip-down
  const DIP_YAW = 0;
  function placeDip(lift) {
    thermo.rotation.set(0, DIP_YAW, DIP_TILT);
    thermo.updateMatrix();
    _v.copy(TIP_LOCAL).applyEuler(thermo.rotation);
    const tipY = WATER_TOP - 0.1 + lift;
    thermo.position.set(DISH.x - _v.x, tipY - _v.y, DISH.z - _v.z);
  }
  const fmt = (T) => (Math.floor(T * 10 + 1e-6) / 10).toFixed(1);

  function tick(u) {
    // --- thermometer pose -----------------------------------------------------
    if (S.beep > 0) {
      const down = win(u, 0.03, 0.08) * (1 - win(u, B_OUT_U - 0.01, B_OUT_U + 0.05));
      placeDip((1 - down) * 0.3);
    } else {
      const yaw = REST.yaw + S.swing * 0.16 * Math.sin(TAU * u) + (S.spin ? TAU * u : 0);
      const lift = S.spin ? 0.24 : 0; // the finale floats it clear of the plinth edge as it turns
      thermo.rotation.set(0, yaw, 0);
      thermo.position.set(REST.x, REST.y + lift, REST.z);
    }

    // --- magnified screen follows the real LCD --------------------------------------
    thermo.updateMatrixWorld();
    const lcdW = thermo.localToWorld(new THREE.Vector3(LCD_X, H + 0.004, 0));
    magG.position.copy(lcdW).add(S.beep > 0 ? MAG_OFF.beep : MAG_OFF.curve);
    magG.rotation.set(-0.32, 0, 0);
    const lp = magLineGeo.attributes.position;
    lp.setXYZ(0, lcdW.x, lcdW.y, lcdW.z);
    lp.setXYZ(1, magG.position.x, magG.position.y + (S.beep > 0 ? LCD_D * MAG * 0.45 : -LCD_D * MAG * 0.45), magG.position.z);
    lp.needsUpdate = true;

    // --- wire current dots (3 laps per loop) -----------------------------------
    for (const m of wireDots) {
      const q = frac(u * 3 + m.userData.ph);
      const curve = wireCurves[m.userData.w];
      curve.getPointAt(m.userData.w === 0 ? 1 - q : q, m.position); // out on red, back on white
    }

    // --- tip insert: heat soaks in, carriers multiply ------------------------------
    const amp = 1 - win(u, 0.74, 0.96);
    const front = win(u, 0.02, 0.5);
    const hb = win(u, 0.12, 0.55) * amp;
    heatU.uFront.value = front * 1.1;
    heatU.uAmp.value = amp * win(u, 0.0, 0.06);
    insSteel.emissiveIntensity = 0.08 * amp * win(u, 0, 0.08);
    secMat.emissiveIntensity = 0.1 * amp * win(u, 0, 0.08);
    beadMat.emissiveIntensity = 0.55 * hb;
    const nOn = Math.round(6 + 34 * hb);
    for (let i = 0; i < NCAR; i++) {
      const b = carBase[i];
      const a = 0.0012 + 0.0024 * hb;
      const k1 = 7 + (i % 5);
      const k2 = 9 + (i % 4);
      const k3 = 11 + (i % 3);
      const sc = i < nOn ? 1 : 0.0001;
      _m4.compose(
        _v.set(b[0] + a * Math.sin(TAU * k1 * u + i), b[1] + a * Math.sin(TAU * k2 * u + i * 1.7), b[2] + a * Math.sin(TAU * k3 * u + i * 2.3)),
        _q1.identity(),
        new THREE.Vector3(sc, sc, sc),
      );
      carriers.setMatrixAt(i, _m4);
    }
    carriers.instanceMatrix.needsUpdate = true;

    // --- race ------------------------------------------------------------------
    const Tr = 0.4;
    const Tb = Tr * RACE_RATIO;
    const aS = 0.05;
    const aE = aS + Tb;
    const bS = 0.46;
    const bE = bS + Tr;
    let lane = -1;
    let p = 0; // progress through the 4 fills of the active lane
    if (u >= aS && u < aE) {
      lane = 0;
      p = ((u - aS) / Tb) * 4;
    } else if (u >= bS && u < bE) {
      lane = 1;
      p = ((u - bS) / Tr) * 4;
    }
    const swT = win(u, aE, bS - 0.005) * (1 - win(u, 0.95, 0.995));
    swPivot.rotation.z = angBead + (angRef - angBead) * swT;
    const fA = 1.1;
    const V = lane < 0 ? 0 : (1 - Math.exp(-fA * frac(p))) / (1 - Math.exp(-fA));
    gFill.scale.y = Math.max(0.001, V * 0.31);
    gFill.position.y = SW.y - 0.165 + (V * 0.31) / 2;
    trip.material.opacity = 0.5 + 0.5 * (V > 0.94 ? 1 : 0);
    const nq = Math.round(V * NQ);
    for (let i = 0; i < NQ; i++) {
      const s = i < nq ? 1 : 0.0001;
      const [qz, qy] = qSlots[i];
      _m4.compose(_v.set(CAPX - 0.024, SW.y + qy, qz), _q1.identity(), new THREE.Vector3(s, s, s));
      plusQ.setMatrixAt(i, _m4);
      _m4.compose(_v.set(CAPX + 0.024, SW.y + qy, qz), _q1.identity(), new THREE.Vector3(s, s, s));
      minusQ.setMatrixAt(i, _m4);
    }
    plusQ.instanceMatrix.needsUpdate = true;
    minusQ.instanceMatrix.needsUpdate = true;
    for (const m of laneDots) {
      const active = m.userData.L === lane;
      m.visible = active && S.race > 0;
      const speed = m.userData.L === 0 ? 1 / RACE_RATIO : 1;
      const q = frac(u * 12 * speed + m.userData.ph);
      laneCurves[m.userData.L].getPointAt(q, m.position);
    }
    const fade = 1 - win(u, 0.95, 0.99);
    const lenA = (clamp01((u - aS) / Tb) * Tb * BAR_LEN) / Tr;
    const lenB = clamp01((u - bS) / Tr) * BAR_LEN;
    [lenA, lenB].forEach((len, i) => {
      const { bar, ticks } = bars[i];
      const l = Math.max(0.0001, len * fade);
      bar.scale.x = l;
      bar.position.x = BAR_X0 + l / 2;
      ticks.forEach((tk, k) => {
        const need = ((k + 1) / 4) * (i === 0 ? RACE_RATIO : 1) * BAR_LEN;
        tk.visible = len >= need - 1e-4 && fade > 0.5 && S.race > 0;
      });
    });
    const showGap = win(u, bE, bE + 0.03) * fade;
    gapMark.material.opacity = 0.25 * showGap;
    finLines.forEach((l) => (l.material.opacity = 0.85 * showGap));
    raceBeadMat.emissiveIntensity = 0.3 + (lane === 0 ? 0.25 : 0);

    // --- curve -------------------------------------------------------------------
    const Tm = 37.4 - 2.3 * Math.cos(TAU * u);
    const rm = ratioAt(Tm);
    const r32 = ratioAt(32);
    const r43 = ratioAt(43);
    const Tlin = 32 + (11 * (rm - r32)) / (r43 - r32); // what a straight line would say
    mk.position.set(gx(Tm), gy(rm), 0.004);
    mkGhost.position.set(gx(Tlin), gy(rm), 0.003);
    const xMin = Math.min(gx(Tm), gx(Tlin));
    hLine.scale.x = Math.max(0.001, Math.max(gx(Tm), gx(Tlin)));
    hLine.position.set(hLine.scale.x / 2, gy(rm), 0.001);
    vLine.scale.y = Math.max(0.001, gy(rm));
    vLine.position.set(gx(Tm), gy(rm) / 2, 0.002);
    vGhost.scale.y = Math.max(0.001, gy(rm));
    vGhost.position.set(gx(Tlin), gy(rm) / 2, 0.002);
    errBar.scale.x = Math.max(0.001, Math.abs(gx(Tm) - gx(Tlin)));
    errBar.position.set(xMin + errBar.scale.x / 2, 0.02, 0.003);
    if (S.curve > 0) lcd.draw(fmt(Tm));

    // --- beep ----------------------------------------------------------------------
    const ts = simTime(u);
    const shown = ts >= 0 && u < 0.95;
    const segs = shown ? Math.max(0, Math.min(NB, Math.floor((Math.min(ts, B_END_T) / B_END_T) * NB))) : 0;
    simLine.geometry.setDrawRange(0, segs * 6);
    head.visible = shown && S.beep > 0;
    head.position.set(bx(Math.max(0, ts)), by(SIM.temp(ts)), 0.004);
    const measuring = ts >= 0 && ts < SIM.beepT;
    const pk = SIM.peak(ts);
    let b0 = null;
    let b1 = null;
    if (measuring && pk >= 32) {
      const lc = SIM.lastChange(ts);
      if (ts - lc > 0.6) {
        b0 = lc;
        b1 = ts;
      }
    } else if (ts >= SIM.beepT && u < 0.95) {
      b0 = SIM.beepT - 8;
      b1 = SIM.beepT;
    }
    const bOn = b0 !== null && S.beep > 0;
    bracket.visible = bOn;
    bracketEnds.forEach((e) => (e.visible = bOn));
    const yB = by(Math.max(pk, 32)) - 0.045;
    if (b0 !== null) {
      bracket.scale.x = Math.max(0.001, bx(b1) - bx(b0));
      bracket.position.set((bx(b0) + bx(b1)) / 2, yB, 0.002);
      bracketEnds[0].position.set(bx(b0), yB, 0.002);
      bracketEnds[1].position.set(bx(b1), yB, 0.002);
    }
    bracketAnchor.position.set(bx(SIM.beepT) - 0.02, by(SIM.Tw) - 0.05, 0);
    // sound rings from the piezo while it beeps
    const bu = (u - B_BEEP) / 0.12;
    thermo.updateMatrixWorld();
    const piezoW = thermo.localToWorld(_v.set(PIEZO_X, 0, 0.0));
    rings.forEach((r, i) => {
      const q = bu * 2 - i * 0.33;
      const on = S.beep > 0 && bu >= 0 && bu <= 1 && q > 0 && q < 1;
      r.visible = on;
      if (on) {
        const s = 0.24 + q * 0.32;
        r.scale.set(s, s, s);
        r.material.opacity = 0.9 * (1 - q);
      }
      r.position.copy(piezoW);
      r.position.z += 0.13;
      r.rotation.set(-0.35, 0, 0);
    });
    if (S.beep > 0) {
      let text;
      let deg = true;
      let off = false;
      if (u >= 0.97) off = true;
      else if (u < 0.03) text = '88.8';
      else if (pk < 32) text = 'Lo';
      else text = fmt(pk);
      if (!off && ts < SIM.beepT && u >= 0.03) deg = frac(u * 20) < 0.5; // °C flashes while measuring
      lcd.draw(text ?? '', deg, off);
      // the button dips on the power cycle
      button.position.y = H - 0.009 - 0.006 * (win(u, 0.95, 0.965) * (1 - win(u, 0.975, 0.99)) + (1 - win(u, 0.0, 0.015)));
    } else {
      button.position.y = H - 0.009;
      if (S.race > 0) lcd.draw('39.0');
    }
  }

  pin({});
  tick(0.3);

  return {
    group: root,
    pin,
    tick,
    setLabels: labels.setLabels,
    parts: { thermo, body, batteryCap, tipCap, lcdPlate, button, inner, cell, piezo, blob, refRes, tipIns, bead, raceG, swPivot, curveG, beepG, dish },
  };
}
