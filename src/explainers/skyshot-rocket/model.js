import * as THREE from 'three';
import { materials, studioPlinth, flowField } from '../../framework/parts.js';
import { castNormalMap } from '../../framework/textures.js';
import { clamp01, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A skyshot (stick) rocket standing in a glass bottle.
//
// PROPORTIONS — one scale, 0.05 units per real centimetre. Target ratios read
// off a typical Diwali sky-shot rocket:
//   motor tube   10 cm long x 2.0 cm wide  (length : width = 5 : 1)
//   head          4.5 cm x 2.4 cm, slightly fatter than the motor
//   nose cone     3 cm
//   bamboo stick 55 cm, ~45 cm of it trailing below the nozzle (stick : motor
//                ~ 5.5 : 1 — that length IS the stabiliser, see step 5)
//   bottle       28 cm tall, 7 cm wide
// Rocket-local frame: y = 0 at the nozzle exit, +y toward the nose; the stick
// is lashed on the +x side; the CUTAWAY keeps the back half (z <= 0) so every
// step camera on the +z side looks straight onto the section faces.
//
// Scope: this models how the product WORKS — the order of the burns. No
// compositions or build dimensions are stated anywhere in the copy.

const RT_O = 0.05; // motor tube outer radius
const RT_I = 0.041; // motor tube inner radius
const NOZ_TOP = 0.06; // clay nozzle plug: y 0 .. NOZ_TOP
const CORE_TOP = 0.33; // tip of the hollow core
const DELAY_TOP = 0.43; // solid delay: CORE_TOP .. DELAY_TOP
const CAP_TOP = 0.48; // clay cap with the passfire hole: DELAY_TOP .. CAP_TOP
const PASS_R = 0.0045;
const RH_O = 0.06; // head outer radius
const RH_I = 0.053;
const HEAD_BOT = 0.48;
const CARD_TOP = 0.488;
const HEAD_TOP = 0.7;
const CONE_TIP = 0.852;
const HEAD_C = 0.59; // centre of the head (burst origin)
const STICK_X = 0.014; // splint thickness (radial)
const STICK_Z = 0.026; // splint width (faces the camera)
const SX = RT_O + STICK_X / 2; // stick centre line
const STICK_TOP = 0.46;
const STICK_BOT = -2.27;
const CG_Y = 0.07; // balance point: just above the nozzle
const CP_Y = -1.1; // centre of side area: far down the stick

const PLINTH_H = 0.2;
const BOTTLE_FLOOR = PLINTH_H + 0.03;
const Y0 = BOTTLE_FLOOR - STICK_BOT; // nozzle height while standing in the bottle
const HOLD_Y = 6.0; // "in flight" steps hold the rocket here, far above the plinth
const FIN_H = 3.8; // finale climb (nozzle travel)

// finale choreography, as fractions of the lap
const FIN = {
  fuse0: 0.05,
  fuse1: 0.17,
  lift: 0.18,
  burnout: 0.32,
  apex: 0.48,
  hide: 0.535,
  starLife: 0.36,
  rearm0: 0.86,
  rearm1: 0.97,
  sparkR: 15, // spark re-emissions per lap (lifetime = lap / 15)
};

const frac = (x) => x - Math.floor(x);
const lerp = (a, b, t) => a + (b - a) * t;

// --- canvas textures ---------------------------------------------------------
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
  for (let i = 0; i < w * h * 0.04; i++) {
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

// motor wrapper: u = around the tube (canvas x), v = along it (canvas y, top = nose end)
function motorPrint() {
  const t = canvasTex(512, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#b3241c';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.0)');
    g.addColorStop(0.5, 'rgba(255,220,180,0.06)');
    g.addColorStop(1, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e0ae3e';
    for (const [y, hh] of [
      [30, 34],
      [80, 10],
      [h - 110, 10],
      [h - 70, 40],
    ])
      ctx.fillRect(0, y, w, hh);
    // diagonal pin-stripes
    ctx.strokeStyle = 'rgba(255,214,120,0.22)';
    ctx.lineWidth = 3;
    for (let x = -h; x < w + h; x += 46) {
      ctx.beginPath();
      ctx.moveTo(x, 110);
      ctx.lineTo(x + 300, h - 120);
      ctx.stroke();
    }
    // vertical wordmark, centred at u = 0.5 (texture offset puts it front)
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.font = '900 112px "Arial Black", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#5b0f0b';
    ctx.strokeText('SKY SHOT', 0, 0);
    ctx.fillStyle = '#f4d27a';
    ctx.fillText('SKY SHOT', 0, 0);
    ctx.restore();
    ctx.fillStyle = '#f4d27a';
    star5(ctx, w / 2, 200, 26);
    star5(ctx, w / 2, h - 200, 26);
    paperNoise(ctx, w, h, 0.08, 7);
  });
  t.offset.x = 0.5; // the revolve's u = 0 seam faces +z; show the wordmark there
  return t;
}

function headPrint() {
  const t = canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#1d3b8c';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e0ae3e';
    ctx.fillRect(0, h - 48, w, 26);
    ctx.fillRect(0, 22, w, 14);
    const r = rng(11);
    for (let i = 0; i < 26; i++) star5(ctx, r() * w, 70 + r() * (h - 160), 10 + r() * 14);
    paperNoise(ctx, w, h, 0.08, 13);
  });
  t.offset.x = 0.5;
  return t;
}

function kraftLayers() {
  // concentric paper layers seen edge-on on the section face (u = radius)
  return canvasTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#a7865b';
    ctx.fillRect(0, 0, w, h);
    const r = rng(5);
    for (let x = 0; x < w; x += 5 + r() * 6) {
      ctx.fillStyle = `rgba(70,45,20,${0.25 + r() * 0.3})`;
      ctx.fillRect(x, 0, 1.4, h);
    }
    paperNoise(ctx, w, h, 0.12, 3);
  });
}

function speckle(base, dots, seed) {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const r = rng(seed);
    for (let i = 0; i < 2600; i++) {
      const v = dots[Math.floor(r() * dots.length)];
      ctx.fillStyle = v;
      ctx.globalAlpha = 0.25 + r() * 0.6;
      ctx.fillRect(r() * w, r() * h, 1 + r() * 1.6, 1 + r() * 1.6);
    }
    ctx.globalAlpha = 1;
  });
}

function fuseTex() {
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
    { repeat: [46, 1] },
  );
}

function cgTex() {
  // the classic centre-of-gravity roundel: alternating black/white quadrants
  return canvasTex(128, 128, (ctx, w) => {
    const c = w / 2;
    for (let q = 0; q < 4; q++) {
      ctx.fillStyle = q % 2 ? '#111' : '#f2f2f2';
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, c - 3, (q * Math.PI) / 2, ((q + 1) * Math.PI) / 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(c, c, c - 4, 0, TAU);
    ctx.stroke();
  });
}

// --- revolved rails ----------------------------------------------------------
// A part is a region between an inner rail rin(y) and an outer rail rout(y),
// sampled at the same heights ys. It is revolved over [phi0, phi0+phiLen]:
// outer + inner surfaces, bottom + top rings, and — for a partial revolve —
// flat section faces at both ends of the sweep. Every triangle's winding is
// checked against its intended normal, so FrontSide is safe everywhere.
// Groups: 0 outer, 1 inner, 2 rings, 3 section faces (map them to materials).
// Same inputs with different rin => identical topology, so two calls make a
// valid morph-target pair.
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
  // revolved surface along a rail; sign +1 = normals away from the axis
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
const linspace = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

// emissive material that only shows below a moving flame front (local y)
function frontMaterial(color, emissive) {
  const m = new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: 0,
    roughness: 1,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  m.userData.uFront = { value: 10 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFront = m.userData.uFront;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vLocY;')
      .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\nvLocY = transformed.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLocY;\nuniform float uFront;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vLocY > uFront) discard;');
  };
  return m;
}

export function buildSkyshot({ scene }) {
  const root = new THREE.Group();
  scene.add(root);

  // --- materials --------------------------------------------------------------
  const printMat = new THREE.MeshPhysicalMaterial({
    map: motorPrint(),
    roughness: 0.48,
    metalness: 0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.35,
  });
  const headMat = new THREE.MeshPhysicalMaterial({
    map: headPrint(),
    roughness: 0.5,
    metalness: 0,
    clearcoat: 0.3,
    clearcoatRoughness: 0.4,
  });
  const foilMat = new THREE.MeshPhysicalMaterial({
    color: 0xd6a23c,
    metalness: 0.7,
    roughness: 0.42,
    normalMap: castNormalMap(),
    normalScale: new THREE.Vector2(0.6, 0.6),
  });
  const kraftMat = new THREE.MeshStandardMaterial({ color: 0x9d7d55, roughness: 0.92 });
  const kraftCut = new THREE.MeshStandardMaterial({ map: kraftLayers(), roughness: 0.95 });
  const clayMat = new THREE.MeshStandardMaterial({
    map: speckle('#9a8f80', ['#6f675c', '#b7ad9e', '#857a6b'], 21),
    roughness: 0.96,
  });
  const powderMat = new THREE.MeshStandardMaterial({
    map: speckle('#2b2b2e', ['#4a4a4f', '#151517', '#5a5650'], 31),
    roughness: 0.82,
  });
  const delayMat = new THREE.MeshStandardMaterial({
    map: speckle('#47413a', ['#5e574d', '#2e2a26', '#6a6255'], 41),
    roughness: 0.86,
  });
  const woodMat = materials.wood(0xf2dca6);
  woodMat.roughness = 0.62;
  const threadMat = new THREE.MeshStandardMaterial({ color: 0xe6dfcf, roughness: 0.92 });

  const fuseMat = new THREE.MeshStandardMaterial({ map: fuseTex(), roughness: 0.78 });
  fuseMat.userData.uBurn = { value: 0 };
  fuseMat.userData.uAsh = { value: 1 };
  fuseMat.onBeforeCompile = (sh) => {
    sh.uniforms.uBurn = fuseMat.userData.uBurn;
    sh.uniforms.uAsh = fuseMat.userData.uAsh;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vFuseU;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFuseU = uv.x;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFuseU;\nuniform float uBurn;\nuniform float uAsh;')
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\nif (vFuseU < uBurn) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.042, 0.04), uAsh);',
      );
  };

  // exterior materials fade in when the finale re-arms a fresh rocket
  const exteriorMats = [printMat, headMat, foilMat, kraftMat, woodMat, threadMat, fuseMat, clayMat];

  // --- stand: plinth + bottle -------------------------------------------------
  const assembly = new THREE.Group(); // turntable pivot = bottle axis
  root.add(assembly);
  const plinth = studioPlinth({ w: 1.3, h: PLINTH_H, d: 0.9 });
  assembly.add(plinth);

  const bottleProfile = [
    [0.0, 0.0],
    [0.15, 0.0],
    [0.172, 0.012],
    [0.176, 0.04],
    [0.176, 0.78],
    [0.168, 0.86],
    [0.135, 0.955],
    [0.085, 1.045],
    [0.055, 1.12],
    [0.05, 1.3],
    [0.058, 1.31],
    [0.06, 1.355],
    [0.056, 1.39],
    [0.046, 1.4],
    [0.045, 1.37],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x3f8f5a,
    metalness: 0,
    roughness: 0.1,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
    specularIntensity: 0.8,
  });
  const bottle = new THREE.Mesh(new THREE.LatheGeometry(bottleProfile, 64), glassMat);
  bottle.position.y = PLINTH_H;
  bottle.renderOrder = 2;
  bottle.userData.noOcclude = true;
  const bottleBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.168, 0.168, 0.028, 48),
    new THREE.MeshPhysicalMaterial({ color: 0x24563a, roughness: 0.15, transparent: true, opacity: 0.6, depthWrite: false }),
  );
  bottleBase.position.y = PLINTH_H + 0.015;
  bottleBase.userData.noOcclude = true;
  assembly.add(bottle, bottleBase);

  // --- the rocket -------------------------------------------------------------
  // flight (nozzle position) -> tilt (pivot at the centre of mass) -> body
  const flight = new THREE.Group();
  assembly.add(flight);
  const tilt = new THREE.Group();
  tilt.position.y = CG_Y;
  flight.add(tilt);
  const body = new THREE.Group();
  body.position.y = -CG_Y;
  tilt.add(body);

  const mesh = (geo, mat, parent = body) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // sealed (full) and cutaway (half) versions of every exterior part
  const sealed = new THREE.Group();
  const cutaway = new THREE.Group();
  body.add(sealed, cutaway);

  const tubeRails = { ys: [0, 0.12, 0.24, 0.36, CAP_TOP], rin: Array(5).fill(RT_I), rout: Array(5).fill(RT_O) };
  const tubeMats = [printMat, kraftMat, kraftMat, kraftCut];
  mesh(revolveRails({ ...tubeRails, seg: 72 }), tubeMats, sealed);
  mesh(revolveRails({ ...tubeRails, ...HALF, seg: 40 }), tubeMats, cutaway);

  const nozRails = {
    ys: [0, 0.012, 0.025, 0.04, NOZ_TOP],
    rin: [0.017, 0.0128, 0.011, 0.0138, 0.019],
    rout: Array(5).fill(RT_I - 0.0002),
  };
  const clayCut = clayMat.clone();
  clayCut.color = new THREE.Color(0xe8e2d8);
  // the throat and passfire walls are sooted — dark, so the bore reads as a hole
  const sootMat = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.9 });
  const clayMats = [clayMat, sootMat, clayMat, clayCut];
  mesh(revolveRails({ ...nozRails, seg: 48, skip: { outer: true } }), clayMats, sealed);
  mesh(revolveRails({ ...nozRails, ...HALF, seg: 32 }), clayMats, cutaway);

  const cardRails = { ys: [HEAD_BOT, CARD_TOP], rin: [PASS_R, PASS_R], rout: [RH_O, RH_O] };
  const cardMats = [kraftMat, kraftMat, kraftMat, kraftCut];
  mesh(revolveRails({ ...cardRails, seg: 72 }), cardMats, sealed);
  mesh(revolveRails({ ...cardRails, ...HALF, seg: 40 }), cardMats, cutaway);

  // head wall + top card + nose cone in four hinged petals (the burst splits them)
  const coneYs = [HEAD_TOP, 0.73, 0.76, 0.79, 0.815, 0.835, 0.845, CONE_TIP];
  const coneOut = coneYs.map((y, i) =>
    i === coneYs.length - 1 ? 0.0005 : Math.max(0.004, RH_O * (1 - (y - HEAD_TOP) / (CONE_TIP - HEAD_TOP + 0.008))),
  );
  const coneIn = coneOut.map((r) => Math.max(0, r - 0.0035));
  const petals = [];
  for (let k = 0; k < 4; k++) {
    const phi0 = (k * Math.PI) / 2;
    const mid = phi0 + Math.PI / 4;
    const hinge = new THREE.Vector3(RH_O * Math.sin(mid), HEAD_BOT, RH_O * Math.cos(mid));
    const pivot = new THREE.Group();
    pivot.position.copy(hinge);
    const inner = new THREE.Group();
    inner.position.copy(hinge).multiplyScalar(-1);
    pivot.add(inner);
    body.add(pivot);
    const q = { phi0, phiLen: Math.PI / 2, seg: 18 };
    mesh(
      revolveRails({ ys: [HEAD_BOT, 0.56, 0.63, HEAD_TOP], rin: Array(4).fill(RH_I), rout: Array(4).fill(RH_O), ...q }),
      [headMat, kraftMat, kraftMat, kraftCut],
      inner,
    );
    mesh(
      revolveRails({ ys: [HEAD_TOP - 0.008, HEAD_TOP], rin: [0, 0], rout: [RH_I, RH_I], ...q, skip: { inner: true } }),
      [kraftMat, kraftMat, kraftMat, kraftCut],
      inner,
    );
    mesh(revolveRails({ ys: coneYs, rin: coneIn, rout: coneOut, ...q }), [foilMat, kraftMat, foilMat, kraftCut], inner);
    petals.push({ pivot, axis: new THREE.Vector3(Math.cos(mid), 0, -Math.sin(mid)), half: k === 1 || k === 2 });
  }

  // bamboo stick + thread lashings
  const stickGeo = new THREE.BoxGeometry(STICK_X, STICK_TOP - STICK_BOT, STICK_Z, 1, 24, 1);
  {
    // a split splint tapers a little toward its tail and has softened edges
    const p = stickGeo.attributes.position;
    const L = STICK_TOP - STICK_BOT;
    for (let i = 0; i < p.count; i++) {
      const t = (p.getY(i) + L / 2) / L; // 0 tail .. 1 top
      const k = 0.72 + 0.28 * t;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    stickGeo.computeVertexNormals();
  }
  const stick = mesh(stickGeo, woodMat);
  stick.position.set(SX, (STICK_TOP + STICK_BOT) / 2, 0);

  const wraps = new THREE.Group();
  body.add(wraps);
  for (const wy of [0.1, 0.38]) {
    for (let s = 0; s < 3; s++) {
      const pts = [];
      const rr = RT_O + 0.0022;
      for (let a = 60; a <= 300; a += 12) {
        const r = (a * Math.PI) / 180;
        pts.push(new THREE.Vector3(rr * Math.cos(r), 0, rr * Math.sin(r)));
      }
      pts.push(new THREE.Vector3(SX + STICK_X / 2 + 0.002, 0, -STICK_Z / 2 - 0.001));
      pts.push(new THREE.Vector3(SX + STICK_X / 2 + 0.002, 0, STICK_Z / 2 + 0.001));
      const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
      const w = mesh(new THREE.TubeGeometry(curve, 90, 0.0017, 6, true), threadMat, wraps);
      w.position.y = wy + s * 0.0042;
    }
  }

  // fuse: hangs out of the nozzle, runs up the throat into the core
  const fuseCurve = new THREE.CatmullRomCurve3(
    [
      [0.03, -0.16, 0.075],
      [0.032, -0.12, 0.066],
      [0.024, -0.07, 0.042],
      [0.009, -0.025, 0.014],
      [0.0, 0.01, 0.0],
      [0.0, 0.06, 0.0],
      [0.0, 0.11, 0.0],
    ].map((p) => new THREE.Vector3(...p)),
    false,
    'centripetal',
  );
  const fuse = mesh(new THREE.TubeGeometry(fuseCurve, 120, 0.0045, 8, false), fuseMat);
  // arc fraction where the fuse enters the nozzle exit (y = 0)
  let FUSE_EXIT = 0.7;
  for (let i = 0; i <= 400; i++) {
    if (fuseCurve.getPointAt(i / 400).y >= 0) {
      FUSE_EXIT = i / 400;
      break;
    }
  }
  const fuseEnd = new THREE.Mesh(new THREE.SphereGeometry(0.0046, 10, 8), fuseMat);
  fuseEnd.position.copy(fuseCurve.getPointAt(0));
  fuse.add(fuseEnd);

  // fuse spark: a hot bead plus a few spits, riding the burn front
  const hot = (r, g, b) =>
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(r, g, b),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  const fuseSpark = new THREE.Group();
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), hot(3.2, 1.9, 0.6));
  fuseSpark.add(bead);
  const spits = [];
  for (let i = 0; i < 7; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 6, 4), hot(3.4, 2.0, 0.6));
    s.userData.dir = new THREE.Vector3(Math.cos(i * 2.4), 0.6 + 0.3 * Math.sin(i), Math.sin(i * 2.4)).normalize();
    s.userData.seed = i / 7;
    fuseSpark.add(s);
    spits.push(s);
  }
  body.add(fuseSpark);

  // --- internals (cutaway only) ----------------------------------------------
  const internals = new THREE.Group();
  body.add(internals);

  const grainYs = linspace(NOZ_TOP, CORE_TOP, 15);
  const rin0 = grainYs.map((y) => lerp(0.019, 0.0055, (y - NOZ_TOP) / (CORE_TOP - NOZ_TOP)));
  const RIN1 = RT_I - 0.0038; // what's left of the wall at burnout
  const rin1 = grainYs.map(() => RIN1);
  const grainOut = grainYs.map(() => RT_I - 0.0003);
  const rinAt = (y, b) => {
    const t = clamp01((y - NOZ_TOP) / (CORE_TOP - NOZ_TOP));
    return lerp(lerp(0.019, 0.0055, t), RIN1, b);
  };
  const morphPair = (a, b) => {
    a.morphAttributes.position = [b.attributes.position];
    a.morphAttributes.normal = [b.attributes.normal];
    return a;
  };
  // a cut face of pressed powder is mid-grey and granular; the core's
  // hollow interior stays dark, so the cone reads as a hole
  const powderCut = new THREE.MeshStandardMaterial({
    map: speckle('#6a6a70', ['#8c8c92', '#3c3c41', '#7a766e'], 32),
    roughness: 0.9,
  });
  const grain = mesh(
    morphPair(
      revolveRails({ ys: grainYs, rin: rin0, rout: grainOut, ...HALF, seg: 32 }),
      revolveRails({ ys: grainYs, rin: rin1, rout: grainOut, ...HALF, seg: 32 }),
    ),
    [powderMat, powderMat, powderMat, powderCut],
    internals,
  );
  grain.updateMorphTargets();

  // burning skin on the core wall, shown only below the flame front
  const linerMat = frontMaterial(0x1a0c05, 0xff5a12);
  const linerIn = (rs) => rs.map((r) => Math.max(0.0005, r - 0.0007));
  const liner = mesh(
    morphPair(
      revolveRails({ ys: grainYs, rin: linerIn(rin0), rout: linerIn(rin0), ...HALF, seg: 32, skip: { outer: true, bottom: true, top: true, cut: true } }),
      revolveRails({ ys: grainYs, rin: linerIn(rin1), rout: linerIn(rin1), ...HALF, seg: 32, skip: { outer: true, bottom: true, top: true, cut: true } }),
    ),
    linerMat,
    internals,
  );
  liner.castShadow = false;
  liner.updateMorphTargets();

  // delay column, anchored at its top so it shortens as its bottom face burns
  const delayGroup = new THREE.Group();
  delayGroup.position.y = DELAY_TOP;
  internals.add(delayGroup);
  const DLEN = DELAY_TOP - CORE_TOP;
  const delayCut = new THREE.MeshStandardMaterial({
    map: speckle('#7d7366', ['#958a7b', '#554d44', '#a09584'], 42),
    roughness: 0.9,
  });
  mesh(
    revolveRails({ ys: [-DLEN, -DLEN * 0.5, 0], rin: [0, 0, 0], rout: Array(3).fill(RT_I - 0.0003), ...HALF, seg: 32, skip: { inner: true } }),
    [delayMat, delayMat, delayMat, delayCut],
    delayGroup,
  );
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0x1a0c05,
    emissive: 0xff7424,
    emissiveIntensity: 0,
    roughness: 1,
  });
  const ember = mesh(
    revolveRails({ ys: [0, 0.007], rin: [0, 0], rout: [RT_I - 0.0001, RT_I - 0.0001], ...HALF, seg: 32, skip: { inner: true } }),
    emberMat,
    internals,
  );
  ember.castShadow = false;

  mesh(
    revolveRails({ ys: [DELAY_TOP, CAP_TOP], rin: [PASS_R, PASS_R], rout: [RT_I - 0.0002, RT_I - 0.0002], ...HALF, seg: 32 }),
    clayMats,
    internals,
  );
  const passFlash = new THREE.Mesh(new THREE.CylinderGeometry(PASS_R * 0.9, PASS_R * 0.9, CARD_TOP - DELAY_TOP + 0.01, 10), hot(3.2, 1.7, 0.5));
  passFlash.position.y = (DELAY_TOP + CARD_TOP) / 2;
  internals.add(passFlash);

  // head contents: a ring of star pellets around a core of bursting charge
  const r1 = rng(77);
  const granPos = [];
  for (let y = CARD_TOP + 0.006; y < HEAD_TOP - 0.014; y += 0.0082)
    for (let x = -0.03; x <= 0.03; x += 0.0082)
      for (let z = -0.03; z <= 0.001; z += 0.0082) {
        const jx = x + (r1() - 0.5) * 0.004;
        const jz = Math.min(0.0005, z + (r1() - 0.5) * 0.004);
        if (Math.hypot(jx, jz) < 0.0285) granPos.push([jx, y + (r1() - 0.5) * 0.004, jz]);
      }
  const granMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.55, emissive: 0xff6a1a, emissiveIntensity: 0 });
  const granules = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.0043, 0), granMat, granPos.length);
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    granPos.forEach((p, i) => {
      q.setFromEuler(e.set(r1() * 6, r1() * 6, r1() * 6));
      m.compose(new THREE.Vector3(...p), q, new THREE.Vector3(1, 0.8 + r1() * 0.4, 1));
      granules.setMatrixAt(i, m);
    });
  }
  internals.add(granules);

  const STAR_IN_R = 0.0105;
  const starPos = [];
  const starTint = [];
  const tints = [0x6b2a22, 0x3a5230, 0x6b5a2a, 0x55524c];
  for (let j = 0; j < 8; j++) {
    const y = CARD_TOP + STAR_IN_R + 0.003 + j * 0.0235;
    if (y + STAR_IN_R > HEAD_TOP - 0.008) break;
    for (let k = 0; k < 11; k++) {
      const a = ((k + (j % 2) * 0.5) / 11) * TAU;
      const rr = RH_I - STAR_IN_R - 0.0008;
      const x = rr * Math.sin(a);
      const z = rr * Math.cos(a);
      if (z > 0.004) continue;
      starPos.push([x, y, z]);
      starTint.push(tints[(j + k) % tints.length]);
    }
  }
  const starsIn = new THREE.InstancedMesh(
    new THREE.SphereGeometry(STAR_IN_R, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }),
    starPos.length,
  );
  {
    const m = new THREE.Matrix4();
    starPos.forEach((p, i) => {
      m.makeTranslation(...p);
      starsIn.setMatrixAt(i, m);
      starsIn.setColorAt(i, new THREE.Color(starTint[i]));
    });
  }
  internals.add(starsIn);

  // gas packets: off the burning wall, down through the throat, out the exit
  const GAS_N = 10;
  const gas = flowField(GAS_N, 0.016, { opacity: 0.95 });
  gas.mesh.renderOrder = 3;
  internals.add(gas.mesh);
  const gasLanes = Array.from({ length: GAS_N }, (_, i) => ({
    y: lerp(0.085, 0.3, ((i * 7) % GAS_N) / (GAS_N - 1)),
    side: i % 2 ? 1 : -1,
    seed: i / GAS_N,
  }));

  // exhaust jet: two nested additive cones hanging off the nozzle exit
  const jetCone = (r, len, col) => {
    const g = new THREE.ConeGeometry(r, len, 24, 6, true);
    g.rotateX(Math.PI); // tip down
    g.translate(0, -len / 2, 0); // base at y = 0
    const p = g.attributes.position;
    const cols = [];
    for (let i = 0; i < p.count; i++) {
      const t = clamp01(-p.getY(i) / len);
      const k = Math.pow(1 - t, 1.6);
      cols.push(col[0] * k, col[1] * k, col[2] * k);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const m = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    m.userData.noOcclude = true;
    return m;
  };
  const jet = new THREE.Group();
  const jetOuter = jetCone(0.021, 0.24, [1.7, 0.55, 0.12]);
  const jetInner = jetCone(0.0115, 0.12, [2.4, 1.45, 0.5]);
  jet.add(jetOuter, jetInner);
  jet.position.y = -0.002;
  body.add(jet);

  // stability markers: centre of mass roundel, centre of drag roundel, air arrows
  const forces = new THREE.Group();
  body.add(forces);
  const cgMat = new THREE.MeshBasicMaterial({ map: cgTex(), transparent: true, toneMapped: false });
  cgMat.color.setScalar(0.85);
  const cgMark = new THREE.Mesh(new THREE.CircleGeometry(0.038, 40), cgMat);
  cgMark.position.set(0, CG_Y, RT_O + 0.004);
  forces.add(cgMark);
  const cpMark = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.022, 40), new THREE.MeshBasicMaterial({ color: 0xff7a3d, toneMapped: false }));
  cpMark.position.set(SX, CP_Y, STICK_Z / 2 + 0.003);
  forces.add(cpMark);
  const arrowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.48, 0.24), toneMapped: false });
  const airArrows = [];
  for (const ay of [-0.65, -1.1, -1.55]) {
    const g = new THREE.Group(); // points along -x with its tip at the origin
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 10), arrowMat);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = 0.08 + 0.05;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.05, 14), arrowMat);
    head.rotation.z = Math.PI / 2; // tip toward -x
    head.position.x = 0.025;
    g.add(shaft, head);
    const holder = new THREE.Group();
    holder.position.set(SX, ay, 0);
    holder.add(g);
    forces.add(holder);
    airArrows.push({ holder, g });
  }

  // --- world-space particles --------------------------------------------------
  const particles = new THREE.Group();
  root.add(particles);
  const instanced = (geo, count) => {
    const m = new THREE.InstancedMesh(
      geo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      count,
    );
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.userData.noOcclude = true;
    const c = new THREE.Color(0, 0, 0);
    for (let i = 0; i < count; i++) m.setColorAt(i, c);
    particles.add(m);
    return m;
  };

  const SPARK_N = 90;
  const sparks = instanced(new THREE.SphereGeometry(0.0038, 6, 4), SPARK_N);
  const r2 = rng(123);
  const sparkSeed = Array.from({ length: SPARK_N }, () => {
    const a = r2() * TAU;
    const spread = 0.05 + r2() * 0.3;
    return {
      ph: r2(),
      dir: new THREE.Vector3(Math.cos(a) * spread, -1, Math.sin(a) * spread).normalize(),
      sp: 0.6 + r2() * 0.7,
      sz: 0.6 + r2() * 0.8,
    };
  });

  const STAR_N = 64;
  const TRAIL = 5;
  const burstStars = instanced(new THREE.SphereGeometry(0.024, 10, 8), STAR_N * TRAIL);
  const palette = [
    new THREE.Color(2.8, 0.1, 0.05), // strontium red
    new THREE.Color(0.45, 3.1, 0.65), // barium green
    new THREE.Color(3.3, 1.85, 0.42), // charcoal gold
    new THREE.Color(3.0, 0.95, 0.15), // amber
  ];
  const r3 = rng(9);
  const starSeed = Array.from({ length: STAR_N }, (_, i) => {
    // Fibonacci sphere + jitter: an even shell of stars
    const y = 1 - (2 * (i + 0.5)) / STAR_N;
    const rad = Math.sqrt(1 - y * y);
    const a = i * 2.39996 + r3() * 0.3;
    return {
      dir: new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad).normalize(),
      sp: 0.85 + r3() * 0.25,
      life: 0.62 + r3() * 0.3,
      col: palette[i % palette.length],
    };
  });
  const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), hot(2.4, 1.5, 0.6));
  flash.userData.noOcclude = true;
  particles.add(flash);

  const STREAK_N = 40;
  const streakGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 1, 5);
  const streaks = instanced(streakGeo, STREAK_N);
  const r4 = rng(55);
  const streakSeed = Array.from({ length: STREAK_N }, () => {
    const a = r4() * TAU;
    const rr = 0.22 + r4() * 1.0;
    return { x: Math.cos(a) * rr, z: Math.sin(a) * rr * 0.7 - 0.2, ph: r4(), len: 0.25 + r4() * 0.35 };
  });

  // label anchors that track moving things
  const frontAnchor = new THREE.Object3D();
  internals.add(frontAnchor);
  const starAnchor = new THREE.Object3D();
  particles.add(starAnchor);
  const burstAnchor = new THREE.Object3D();
  particles.add(burstAnchor);

  // --- callouts ---------------------------------------------------------------
  const labels = calloutSets(['exterior', 'internal', 'ignite', 'thrust', 'stability', 'delay', 'burst']);
  const F = 0.004; // anchors sit just proud of the section face
  labels.add('exterior', body, 'Nose cone', [0.012, 0.79, 0.03], 20, 70);
  labels.add('exterior', body, 'Head', [0.02, 0.6, 0.056], 10, 80);
  labels.add('exterior', body, 'Motor tube', [0.02, 0.25, 0.046], 0, 90);
  labels.add('exterior', fuse, 'Fuse', fuseCurve.getPointAt(0.25).toArray(), -20, 70);
  labels.add('exterior', body, 'Bamboo stick', [SX, -0.55, STICK_Z / 2], -10, 80);
  labels.add('exterior', assembly, 'Launch bottle', [0.12, PLINTH_H + 0.62, 0.13], -15, 80);

  labels.add('internal', body, 'Stars', [0.034, 0.645, -0.012], 30, 80);
  labels.add('internal', body, 'Bursting charge', [0.012, 0.55, F], 12, 100);
  labels.add('internal', body, 'Passfire', [0.0, 0.455, F], 0, 110);
  labels.add('internal', body, 'Delay', [0.025, 0.385, F], -6, 110);
  labels.add('internal', body, 'Hollow core', [0.0, 0.2, -0.004], -14, 120);
  labels.add('internal', body, 'Black-powder grain', [0.028, 0.12, F], -24, 100);
  labels.add('internal', body, 'Clay nozzle', [0.026, 0.03, F], -40, 90);

  labels.add('ignite', fuse, 'Fuse', fuseCurve.getPointAt(0.3).toArray(), -10, 80);
  labels.add('ignite', frontAnchor, 'Flame front', [0, 0, 0], 20, 100);

  labels.add('thrust', body, 'Burning core wall', [0.03, 0.22, F], 10, 100);
  labels.add('thrust', body, 'Narrow throat', [0.02, 0.026, F], -20, 100);
  labels.add('thrust', body, 'Spark trail', [0.03, -0.42, 0], -10, 80);

  labels.add('stability', body, 'Centre of mass', [0, CG_Y, RT_O + 0.004], 10, 80);
  labels.add('stability', body, 'Air pushes the tail back', [SX, CP_Y, STICK_Z / 2], -20, 60); // right side: the stick sways toward the panel

  labels.add('delay', ember, 'Delay burning', [0.026, 0.0035, F], -10, 100); // rides the burn face
  labels.add('delay', body, 'Passfire', [0.0, 0.46, F], 10, 110);

  labels.add('burst', body, 'Head split open', [0.03, HEAD_TOP, 0.04], -15, 90);
  labels.add('burst', starAnchor, 'Stars', [0, 0, 0], 15, 60);

  // --- state + pose -----------------------------------------------------------
  const DEFAULTS = {
    reveal: 0, // 0 sealed, 1 cutaway
    spin: 0, // turntable (whole assembly, bottle steps only)
    mode: 'bottle', // 'bottle' | 'hold' (held in frame, mid-air)
    finale: -1, // >= 0: full flight driven entirely from this lap fraction
    fuse: 0, // burn front along the fuse, 0 free end .. 1 inner end
    fuseVisible: 1,
    ash: 1,
    ignite: 0, // flame front up the core, 0 .. 1
    glow: 0, // core wall burning glow
    burn: 0, // core widening (morph), 0 .. 1
    thrust: 0, // jet + sparks + gas packets
    delay: 0, // delay burnt fraction
    delayGlow: 0,
    passfire: 0,
    charge: 0,
    open: 0, // head petals, 0 closed .. 1 split
    burst: -1, // star time since burst, normalised; < 0 = none
    wobble: 0, // tilt about the centre of mass (rad)
    forces: 0,
    wind: 0,
    flow: 0, // whole cycles per lap: sparks, gas packets, air streaks
    rise: 0, // hold-mode vertical offset
    bodyVisible: 1,
    fade: 1,
  };
  const state = { ...DEFAULTS };

  const setOcc = (obj, vis) => {
    obj.visible = vis;
    obj.traverse((o) => {
      if (o.isMesh && !o.userData.alwaysNoOcc) o.userData.noOcclude = !vis || !!o.userData.permNoOcc;
    });
  };
  [bottle, bottleBase, jetOuter, jetInner, flash, sparks, burstStars, streaks].forEach((m) => (m.userData.permNoOcc = true));

  let fadeState = 1;
  function setFade(f) {
    if (f === fadeState) return;
    const wasOpaque = fadeState >= 1;
    const isOpaque = f >= 1;
    fadeState = f;
    for (const m of exteriorMats) {
      m.opacity = f;
      if (wasOpaque !== isOpaque) {
        m.transparent = !isOpaque;
        m.needsUpdate = true;
      }
    }
  }

  const finAlt = (u) => {
    const { lift: L, burnout: B, apex: A } = FIN;
    const h1 = FIN_H / (1 + (A - B) / (B - L));
    const v1 = (2 * h1) / (B - L);
    if (u <= L) return 0;
    if (u <= B) return h1 * ((u - L) / (B - L)) ** 2;
    const c = Math.min(u, A) - B;
    return h1 + v1 * c - (0.5 * v1 * c * c) / (A - B);
  };
  const finThrust = (u) => win(u, FIN.lift - 0.012, FIN.lift) * (1 - win(u, FIN.burnout - 0.025, FIN.burnout));

  function finalePose(u) {
    const P = { ...DEFAULTS, mode: 'finale', reveal: 0, flowU: u, flow: u * 61, alt: 0 };
    if (u >= FIN.rearm0) {
      // a fresh rocket fades in, seated in the bottle — the lap-0 pose
      P.fade = win(u, FIN.rearm0, FIN.rearm1);
      return P;
    }
    P.alt = finAlt(Math.min(u, FIN.apex));
    P.fuse = clamp01((u - FIN.fuse0) / (FIN.fuse1 - FIN.fuse0)) * FUSE_EXIT;
    P.fuseVisible = u < FIN.lift + 0.004 ? 1 : 0;
    P.thrust = finThrust(u);
    P.ignite = u >= FIN.fuse1 ? 1 : 0;
    P.wobble = 0.05 * Math.sin(TAU * 7 * u) * win(u, FIN.lift, FIN.lift + 0.04) * (1 - win(u, FIN.apex - 0.06, FIN.apex));
    P.open = win(u, FIN.apex, FIN.apex + 0.02);
    P.burst = u >= FIN.apex ? (u - FIN.apex) / FIN.starLife : -1;
    P.bodyVisible = u < FIN.hide ? 1 : 0;
    return P;
  }

  const _v = new THREE.Vector3();
  const _w = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _qi = new THREE.Quaternion();
  const _m = new THREE.Matrix4();
  const _s = new THREE.Vector3();
  const _c = new THREE.Color();
  const _up = new THREE.Vector3(0, 1, 0);
  const nozzleWorld = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const hide = (mesh, i) => {
    _m.makeScale(0, 0, 0);
    mesh.setMatrixAt(i, _m);
  };

  function apply() {
    const P = state.finale >= 0 ? finalePose(state.finale) : state;
    const cut = P.reveal >= 0.5;

    assembly.rotation.y = P.spin;
    if (P.mode === 'finale') flight.position.set(-SX, Y0 + P.alt, 0);
    else if (P.mode === 'hold') flight.position.set(-SX, HOLD_Y + P.rise, 0);
    else flight.position.set(-SX, Y0, 0);
    tilt.rotation.z = P.wobble;
    flight.visible = !!P.bodyVisible;
    setFade(P.fade);

    setOcc(sealed, !cut);
    setOcc(cutaway, cut);
    setOcc(internals, cut);
    setOcc(wraps, !cut);
    setOcc(fuse, !!P.fuseVisible);
    setOcc(forces, !!P.forces);
    for (const p of petals) {
      setOcc(p.pivot, !cut || p.half);
      p.pivot.quaternion.setFromAxisAngle(p.axis, P.open * 1.95);
    }
    // a hidden body must not grey out labels behind it (label-layout ignores
    // ancestor visibility)
    if (!P.bodyVisible) flight.traverse((o) => o.isMesh && (o.userData.noOcclude = true));

    // fuse burn + spark
    fuseMat.userData.uBurn.value = P.fuse > 0 ? P.fuse : -1;
    fuseMat.userData.uAsh.value = P.ash;
    const sparkOn = P.fuse > 0.002 && P.fuse < 0.999 && P.fuseVisible && P.bodyVisible;
    fuseSpark.visible = !!sparkOn;
    fuseSpark.position.copy(fuseCurve.getPointAt(clamp01(P.fuse)));
    const fl = frac((P.flowU ?? 0) * 40 + P.fuse * 30);
    spits.forEach((s) => {
      const a = frac(fl + s.userData.seed);
      s.position.copy(s.userData.dir).multiplyScalar(0.03 * a);
      s.scale.setScalar(1 - a);
    });

    // core: flame front, burning wall, widening
    const front = NOZ_TOP + P.ignite * (CORE_TOP - NOZ_TOP + 0.01);
    linerMat.userData.uFront.value = P.ignite > 0 ? front : -1;
    linerMat.emissiveIntensity = 2.1 * P.glow * (0.9 + 0.1 * Math.sin(P.flow * TAU * 3));
    liner.visible = cut && P.ignite > 0;
    grain.morphTargetInfluences[0] = P.burn;
    liner.morphTargetInfluences[0] = P.burn;
    const fy = Math.min(front, CORE_TOP - 0.01);
    frontAnchor.position.set(rinAt(fy, P.burn) * 0.92, fy, 0.002);

    // delay column + ember band at its burning face
    const dl = 1 - 0.97 * P.delay;
    delayGroup.scale.y = dl;
    const dFront = DELAY_TOP - DLEN * dl;
    ember.position.y = dFront - 0.0072;
    ember.visible = cut && P.delayGlow > 0.001;
    emberMat.emissiveIntensity = 2.6 * P.delayGlow;
    passFlash.visible = cut && P.passfire > 0.001;
    passFlash.material.color.setRGB(3.2 * P.passfire, 1.7 * P.passfire, 0.5 * P.passfire);
    granMat.emissiveIntensity = 3.2 * P.charge;

    // jet
    const th = P.thrust;
    jet.visible = th > 0.002 && P.bodyVisible;
    const flick = 1 + 0.1 * Math.sin(P.flow * TAU * 5) + 0.06 * Math.sin(P.flow * TAU * 13 + 1);
    jet.scale.set(0.85 + 0.15 * th, th * flick, 0.85 + 0.15 * th);

    // gas packets down the core and out the throat
    gas.mesh.visible = cut && th > 0.002;
    gasLanes.forEach((ln, i) => {
      const t = frac(P.flow + ln.seed);
      const x0 = ln.side * rinAt(ln.y, P.burn) * 0.82;
      const p0x = x0;
      const p0y = ln.y;
      const p1x = x0 * 0.12;
      const p1y = 0.05;
      const p2x = x0 * 0.35;
      const p2y = -0.13;
      const a = (1 - t) * (1 - t);
      const b = 2 * (1 - t) * t;
      const c = t * t;
      _v.set(a * p0x + b * p1x + c * p2x, a * p0y + b * p1y + c * p2y, 0.004);
      _w.set(2 * (1 - t) * (p1x - p0x) + 2 * t * (p2x - p1x), 2 * (1 - t) * (p1y - p0y) + 2 * t * (p2y - p1y), 0).normalize();
      _q.setFromUnitVectors(_up, _w);
      const k = th * Math.sin(Math.PI * t);
      _c.setRGB(3.0 * k, 2.3 * k, 1.1 * k);
      gas.set(i, _v, _q, 0.6 + 0.6 * t, _c);
    });
    gas.commit();

    // stability arrows: the air pushes the tail back toward the flight line
    const mag = clamp01(Math.abs(P.wobble) / 0.3);
    for (const a of airArrows) {
      a.holder.visible = mag > 0.06;
      a.g.rotation.y = P.wobble > 0 ? 0 : Math.PI;
      a.g.position.x = P.wobble > 0 ? STICK_X / 2 + 0.004 : -(STICK_X / 2 + 0.004);
      a.g.scale.set(0.35 + 0.9 * mag, 1, 1);
    }

    root.updateMatrixWorld(true);
    body.localToWorld(nozzleWorld.set(0, -0.004, 0));
    tilt.getWorldQuaternion(_qi);

    // sparks
    const finU = P.mode === 'finale' ? P.flowU : -1;
    sparkSeed.forEach((s, i) => {
      let a;
      let em;
      let thAt;
      if (finU >= 0) {
        const x = finU * FIN.sparkR + s.ph;
        a = frac(x);
        const te = finU - a / FIN.sparkR;
        thAt = finThrust(te);
        em = _w.set(-SX, Y0 + finAlt(te) - 0.004, 0);
      } else {
        a = frac(P.flow + s.ph);
        thAt = th;
        em = nozzleWorld;
      }
      if (thAt < 0.01 || !P.bodyVisible && finU < 0) return hide(sparks, i);
      _v.copy(s.dir).applyQuaternion(finU >= 0 ? _q.identity() : _qi);
      const vRel = finU >= 0 ? 0 : P.mode === 'hold' ? 1.5 : 0.2;
      const dist = s.sp * (finU >= 0 ? 0.32 : 0.22) * a;
      _v.multiplyScalar(dist).add(em);
      _v.y -= vRel * a + (finU >= 0 ? 0.55 : 0.25) * a * a;
      const life = 1 - a;
      const sz = s.sz * (0.35 + 0.65 * life) * (finU >= 0 ? 2.2 : 1);
      _m.compose(_v, _q.identity(), _s.set(sz, sz * (finU >= 0 ? 1.6 : 2.6), sz));
      sparks.setMatrixAt(i, _m);
      const k = thAt * Math.pow(life, 1.2);
      _c.setRGB(lerp(1.4, 3.4, life) * k, lerp(0.35, 1.9, life * life) * k, lerp(0.05, 0.55, life * life) * k);
      sparks.setColorAt(i, _c);
    });
    sparks.instanceMatrix.needsUpdate = true;
    sparks.instanceColor.needsUpdate = true;

    // burst: flash + stars with short trails
    const bt = P.burst;
    if (P.mode === 'finale') origin.set(-SX, Y0 + FIN_H + HEAD_C, 0);
    else origin.set(-SX, HOLD_Y + HEAD_C, 0);
    burstAnchor.position.copy(origin);
    flash.visible = bt >= 0 && bt < 0.07;
    if (flash.visible) {
      const f = 1 - bt / 0.07;
      flash.position.copy(origin);
      flash.scale.setScalar(0.04 + bt * 4.5);
      flash.material.color.setRGB(1.6 * f * f, 1.0 * f * f, 0.4 * f * f);
    }
    const R = P.mode === 'finale' ? 1.7 : 1.55;
    const G = P.mode === 'finale' ? 1.3 : 1.0;
    starSeed.forEach((s, i) => {
      for (let k = 0; k < TRAIL; k++) {
        const idx = i * TRAIL + k;
        const tau = bt - k * 0.016;
        if (bt < 0 || tau < 0 || tau > s.life) {
          hide(burstStars, idx);
          continue;
        }
        _v.copy(s.dir).multiplyScalar(R * s.sp * (1 - Math.exp(-4.2 * tau))).add(origin);
        _v.y -= G * tau * tau;
        if (i === 7 && k === 0) starAnchor.position.copy(_v);
        const b = win(tau, 0, 0.02) * (1 - win(tau, s.life - 0.16, s.life)) * (k === 0 ? 1 : 0.6 * (1 - k / TRAIL));
        const sz = (k === 0 ? 1 : 0.75 - k * 0.1) * (0.75 + 0.35 * (1 - tau)) * (P.mode === 'finale' ? 1.3 : 1);
        _m.compose(_v, _q.identity(), _s.setScalar(sz));
        burstStars.setMatrixAt(idx, _m);
        _c.copy(s.col).multiplyScalar(b);
        burstStars.setColorAt(idx, _c);
      }
    });
    if (bt < 0) starAnchor.position.copy(origin).add(_w.set(0.9, 0.5, 0.3));
    burstStars.instanceMatrix.needsUpdate = true;
    burstStars.instanceColor.needsUpdate = true;

    // relative wind streaks past the held rocket
    streaks.visible = P.wind > 0.001;
    streakSeed.forEach((s, i) => {
      if (!streaks.visible) return;
      const a = frac(P.flow + s.ph);
      _v.set(-SX + s.x, HOLD_Y + 1.6 - a * 4.4 + P.rise * 0, s.z);
      _m.compose(_v, _q.identity(), _s.set(1, s.len, 1));
      streaks.setMatrixAt(i, _m);
      const k = P.wind * Math.sin(Math.PI * a) * 0.3;
      _c.setRGB(0.55 * k, 0.62 * k, 0.75 * k);
      streaks.setColorAt(i, _c);
    });
    streaks.instanceMatrix.needsUpdate = true;
    streaks.instanceColor.needsUpdate = true;
  }
  apply();

  return {
    group: root,
    state,
    parts: { assembly, flight, tilt, body, petals: petals.map((p) => p.pivot), delayGroup, ember, grain, liner, jet },
    // merge a partial pose and re-pose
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
    constants: { FUSE_EXIT, HOLD_Y, Y0, FIN },
  };
}
