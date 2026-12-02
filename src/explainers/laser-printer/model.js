import * as THREE from 'three';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, gear } from '../../framework/geometry.js';
import { calloutSets } from '../../framework/callouts.js';
import { TAU } from '../../framework/motion.js';

// LASER PRINTER — a compact desktop mono laser printer plus one enlarged
// section slice of its print engine, each shown alone on its own steps:
//
//   A  the whole printer, authored in mm, scale 1/140 u/mm. 356 x 370 x 220 mm
//      (W x D x H): front-loading A4 tray, paper U-turns up at the front, runs
//      BACK under the drum cartridge, through the fuser, U-turns up at the back
//      and exits face down onto the recessed top tray. The laser scanner unit
//      (LSU) sits under that tray, firing down onto the top of the drum.
//   D  the print engine between the registration rollers and the fuser, cut
//      as a 100 mm-wide slice from the middle of the machine and enlarged to
//      0.03 u/mm, so the drum's surface states are readable. Same mm layout,
//      same rollers, same shaders as A.
//
// PROPORTIONS (mm, side profile in z/y): paper run y=100 · OPC drum Ø30 at
// (z 40, y 115) · transfer roller Ø15 under it · developer roller Ø20 touching
// the drum at 35° above horizontal on the front side · charge roller Ø12 at
// 120° · laser line at 100° · cleaning blade at 200° · fuser heat + pressure
// rollers Ø24 at z -75. Toner hopper in front of the drum, LSU above it.
//
// THE PAGE is ONE canvas mask shared by every surface, and the paper and the
// drum both look it up in PAPER coordinates, so the page is consistent by
// construction: the drum shows, at each point, the content of the paper point
// it will meet (or has met) at the transfer nip.
//   drum regions by angle travelled since the nip (Δ, surface moves Δ↓):
//     360→290  just transferred: faint leftover toner, charge mostly gone
//     290      cleaning blade      210  charge roller
//     210→190  uniformly charged (blue in the charge view)
//     190      laser line — lit areas lose their charge (latent image)
//     125      developer roller — toner sticks to the discharged areas
//     125→0    toner image on the drum → nip at 0
//   paper: blank before the nip, loose grainy toner after it, glossy fused
//   toner after the fuser nip; printed face ends face DOWN on the output tray.
//
// DISCLOSED SIMPLIFICATIONS: the beam is infrared in real printers (drawn red);
// charge is a false-colour glow (blue negative, red positive); the scan is
// slowed hugely (90 sweeps per page here vs ~7000 at 600 dpi); every sheet is
// a copy of the same page; the section slice D is a display cutaway.
//
// LOOP CONTRACT: one lap = exactly one sheet pitch of paper travel
// (PITCH = 4 drum circumferences, 377 mm: a 297 mm A4 sheet + 80 mm gap).
// Every roller radius is chosen so a lap is a whole number of its turns:
// drum r15 → 4, developer r10 → 6, heat/pressure r12 → 5, transfer/supply r7.5
// → 8, charge/registration/exit r6 → 10, pickup r15 → 4. Agitator 1 turn,
// polygon mirror 15 turns (90 facet sweeps). Sheets that finish on the output
// tray merge into an identical resting page, so the pile never changes.

const SA = 1 / 140;
const SD = 0.03;
const PLINTH_H = 0.26;
const D2R = Math.PI / 180;

// ---- engine layout (mm, z = front, y = up) ---------------------------------
const PY = 100; // paper run height
const DR = { z: 40, y: 115, r: 15 };
const PITCH = TAU * DR.r * 4;
const SHEET = 297;
const PAGE_W = 210;
const at = (c, a, rr) => [c.z + rr * Math.cos(a * D2R), c.y + rr * Math.sin(a * D2R)];
const [DEVZ, DEVY] = at(DR, 35, 25);
const DEV = { z: DEVZ, y: DEVY, r: 10 };
const [CHZ, CHY] = at(DR, 120, 21);
const CHG = { z: CHZ, y: CHY, r: 6 };
const [LZ, LY] = at(DR, 100, 15.05); // laser line on the drum
const [BLZ, BLY] = at(DR, 200, 15); // cleaning-blade tip
const TR = { z: 40, y: PY - 7.5, r: 7.5 };
const SUP = { z: 77, y: 124, r: 7.5 };
const AGI = { z: 112, y: 140, r: 24 };
const REG = { z: 110, r: 6 };
const HEAT = { z: -75, y: PY + 12, r: 12 };
const PRES = { z: -75, y: PY - 12, r: 12 };
const PICK = { z: 126, y: 55, r: 15 };
const EXIT = { z: -140, r: 6 };
const LASER_D = DR.r * 190 * D2R; // surface distance laser line → nip

// LSU (in A only): polygon at the back, fold mirror over the drum
const LSU = { y: 160, polyZ: -45, mirZ: 37.4, x0: -125, x1: 125, z0: -80, z1: 58, yb: 145, yt: 180 };
const SWEEPS = 90;
const POLY_TURNS = SWEEPS / 6;
const SWEEP_PH = 160 / 260; // spot at x = +30 mm at the 30%/60% capture instants (fires on both)

// ---------------------------------------------------------------- paper path
// [type, ...] in (z, y); arcs: centre, radius, start°, end° (signed sweep).
function makePath(segs) {
  const out = [];
  let acc = 0;
  for (const s of segs) {
    let len;
    if (s.t === 'L') len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    else len = Math.abs(s.a1 - s.a0) * D2R * s.r;
    out.push({ ...s, s0: acc, len });
    acc += len;
  }
  function sample(arc) {
    let s = out[out.length - 1];
    for (const q of out) if (arc <= q.s0 + q.len) { s = q; break; }
    const f = Math.min(1, Math.max(0, (arc - s.s0) / s.len));
    if (s.t === 'L') {
      const dz = s.b[0] - s.a[0];
      const dy = s.b[1] - s.a[1];
      return { z: s.a[0] + dz * f, y: s.a[1] + dy * f, tz: dz / s.len, ty: dy / s.len };
    }
    const a = (s.a0 + (s.a1 - s.a0) * f) * D2R;
    const sg = Math.sign(s.a1 - s.a0);
    return {
      z: s.c[0] + s.r * Math.cos(a),
      y: s.c[1] + s.r * Math.sin(a),
      tz: -Math.sin(a) * sg,
      ty: Math.cos(a) * sg,
    };
  }
  return { segs: out, length: acc, sample };
}

const OUT_A = [-150, 200];
const OUT_B = [172, 188];
const PATH_A = makePath([
  { t: 'L', a: [-147, 40], b: [150, 40] }, // top sheet of the stack
  { t: 'A', c: [150, 70], r: 30, a0: -90, a1: 90 }, // front U-turn
  { t: 'L', a: [150, PY], b: [-150, PY] }, // under the drum, through the fuser
  { t: 'A', c: [-150, 120], r: 20, a0: -90, a1: -180 },
  { t: 'L', a: [-170, 120], b: [-170, 180] },
  { t: 'A', c: [-150, 180], r: 20, a0: 180, a1: 90 },
  { t: 'L', a: OUT_A, b: OUT_B }, // out onto the top tray
]);
const A_NIP = 297 + Math.PI * 30 + (150 - DR.z);
const A_FUSE = 297 + Math.PI * 30 + (150 - HEAT.z);
const PATH_D = makePath([{ t: 'L', a: [135, PY], b: [-165, PY] }]);
const D_NIP = 135 - DR.z;
const D_FUSE = 135 - HEAT.z;
const D_X = 50; // slice half-width

// ------------------------------------------------------------------ the page
function makePage() {
  const W = 512;
  const H = 724;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.font = 'bold 84px Arial, Helvetica, sans-serif';
  g.fillText('Hello', W / 2, 108);
  g.fillRect(70, 134, W - 140, 5);
  // halftone sphere: greys are made of dots of solid toner
  const cx = W / 2;
  const cy = 258;
  const R = 100;
  const st = 9;
  for (let y = cy - R; y <= cy + R; y += st) {
    for (let x = cx - R; x <= cx + R; x += st) {
      const dx = (x - cx) / R;
      const dy = (y - cy) / R;
      const r2 = dx * dx + dy * dy;
      if (r2 > 1) continue;
      const nz = Math.sqrt(1 - r2);
      const light = Math.max(0, -0.45 * dx - 0.55 * dy + 0.7 * nz);
      const dark = Math.min(1, Math.max(0, 1.08 - light));
      const rad = st * 0.56 * Math.sqrt(dark);
      if (rad < 0.6) continue;
      g.beginPath();
      g.arc(x, y, rad, 0, TAU);
      g.fill();
    }
  }
  g.textAlign = 'left';
  g.font = 'bold 15px Georgia, "Times New Roman", serif';
  const lines = [
    'This page was never inked. It was written in static',
    'electricity on a spinning drum, dusted with a powder',
    'of plastic and pigment, then pressed into the paper',
    'between rollers at about two hundred degrees.',
    '',
    'The grey ball above is not grey at all. It is solid',
    'black dots, larger where it is darker, too small for',
    'your eye to separate at reading distance.',
    '',
    'If the page is warm in your hand, that is the fuser.',
    'If the black looks faintly glossy, that is melted',
    'plastic, now part of the paper.',
    '',
    'The drum that drew it is about as wide as a thumb.',
    'It turned four times for this one sheet, and was',
    'charged, lit, dusted and wiped clean on every turn.',
  ];
  lines.forEach((s, i) => g.fillText(s, 64, 400 + i * 21));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  const data = g.getImageData(0, 0, W, H).data;
  const inkAt = (u, v) => {
    if (u < 0 || u >= 1 || v < 0 || v >= 1) return 0;
    return data[(Math.floor(v * H) * W + Math.floor(u * W)) * 4] / 255;
  };
  return { tex, inkAt };
}

// --------------------------------------------------------------- shaders
const PAPER_DECL = /* glsl */ `
uniform float uP, uPitch, uSheet, uANip, uAFuse, uAEnd, uU0, uU1, uPrint, uRest;
uniform sampler2D uPage;
varying vec2 vPaper;
float lpHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;
const PAPER_MAP = /* glsl */ `
float tonerK = 0.0;
float fusedK = 0.0;
{
  float a = vPaper.y;
  float local;
  if (uRest > 0.5) {
    local = uSheet - (uAEnd - a);
  } else {
    float pc = (a - uANip) - uP;
    local = pc - floor(pc / uPitch) * uPitch;
    if (local > uSheet) discard;
    if (uAEnd > 0.0 && a + (uSheet - local) > uAEnd + 0.5) discard;
  }
  float pv = clamp((uSheet - local) / uSheet, 0.0, 1.0);
  float pu = mix(uU0, uU1, vPaper.x);
  float printed = uRest > 0.5 ? 1.0 : step(uANip, a) * uPrint;
  float ink = texture2D(uPage, vec2(pu, 1.0 - pv)).r * printed;
  float fused = uRest > 0.5 ? 1.0 : step(uAFuse, a);
  float grain = lpHash(floor(vec2(pu * 210.0, pv * 297.0) * 2.4));
  vec3 paperC = diffuseColor.rgb;
  if (gl_FrontFacing) {
    float cover = ink * mix(0.35 + 0.45 * grain, 1.0, fused);
    vec3 tcol = mix(vec3(0.16 + 0.12 * grain), vec3(0.008), fused);
    diffuseColor.rgb = mix(paperC, tcol, cover);
    tonerK = cover;
    fusedK = fused;
  } else {
    diffuseColor.rgb = paperC * (1.0 - 0.08 * ink);
  }
}
`;
const DRUM_DECL = /* glsl */ `
uniform float uP, uPitch, uSheet, uRot, uPrint, uCharge;
uniform vec3 uChargeColor;
uniform sampler2D uPage;
varying vec3 vObj;
`;
const DRUM_MAP = /* glsl */ `
float lpChg = 0.0;
float lpTon = 0.0;
{
  float th = atan(vObj.y, vObj.z) - uRot;
  float D = mod(th + 1.5707963, 6.2831853);
  float deg = degrees(D);
  float d = 15.0 * D;
  float pu = (vObj.x + 105.0) / 210.0;
  float pc = deg < 200.0 ? -(uP + d) : -(uP - (6.2831853 * 15.0 - d));
  float local = pc - floor(pc / uPitch) * uPitch;
  float content = 0.0;
  if (local <= uSheet && pu > 0.0 && pu < 1.0)
    content = texture2D(uPage, vec2(pu, 1.0 - (uSheet - local) / uSheet)).r * uPrint;
  float charged = 1.0 - smoothstep(208.0, 212.0, deg);
  float written = 1.0 - smoothstep(188.8, 191.2, deg);
  float resid = smoothstep(287.0, 291.0, deg);
  lpChg = charged * (1.0 - content * written) + resid * 0.22 * (1.0 - content);
  float toned = 1.0 - smoothstep(123.8, 126.2, deg);
  lpTon = content * toned + content * resid * 0.2;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.028), lpTon);
}
`;

function paperMaterial(U, { u0 = 0, u1 = 1, aNip, aFuse, aEnd = 0, rest = 0 }) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xf1f0eb,
    roughness: 0.86,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uP: U.uP,
      uPitch: U.uPitch,
      uSheet: U.uSheet,
      uPrint: U.uPrint,
      uPage: U.uPage,
      uANip: { value: aNip },
      uAFuse: { value: aFuse },
      uAEnd: { value: aEnd },
      uU0: { value: u0 },
      uU1: { value: u1 },
      uRest: { value: rest },
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aPaper;\nvarying vec2 vPaper;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaper = aPaper;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${PAPER_DECL}`)
      .replace('#include <map_fragment>', PAPER_MAP)
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, mix(1.0, 0.22, fusedK), tonerK);',
      );
  };
  m.customProgramCacheKey = () => 'lp-paper';
  return m;
}

function drumMaterial(U) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x2f6e52, roughness: 0.36, metalness: 0.05 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uP: U.uP,
      uPitch: U.uPitch,
      uSheet: U.uSheet,
      uPrint: U.uPrint,
      uPage: U.uPage,
      uRot: U.uRot,
      uCharge: U.uCharge,
      uChargeColor: { value: new THREE.Color(0.16, 0.42, 1.25) },
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${DRUM_DECL}`)
      .replace('#include <map_fragment>', DRUM_MAP)
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.92, lpTon);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uChargeColor * (uCharge * lpChg * (1.0 - lpTon));',
      );
  };
  m.customProgramCacheKey = () => 'lp-drum';
  return m;
}

// Strip of paper along a path: two vertices per sample (x = xa / xb), the
// aPaper attribute carries (across 0..1, arc length mm). Normal = the toner
// side (+y on the run under the drum).
function paperStrip(path, xa, xb, mat, a0 = 0, a1 = path.length, lift = 0.35) {
  const samples = [a0];
  for (const s of path.segs) {
    const n = s.t === 'L' ? 1 : 28;
    for (let i = 1; i <= n; i++) {
      const arc = s.s0 + (s.len * i) / n;
      if (arc > a0 + 1e-6 && arc < a1 - 1e-6) samples.push(arc);
    }
  }
  samples.push(a1);
  const pos = [];
  const nrm = [];
  const ap = [];
  const idx = [];
  samples.forEach((arc, i) => {
    const p = path.sample(arc);
    const nz = p.ty;
    const ny = -p.tz;
    for (const [x, u] of [[xa, 0], [xb, 1]]) {
      pos.push(x, p.y + ny * lift, p.z + nz * lift);
      nrm.push(0, ny, nz);
      ap.push(u, arc);
    }
    if (i > 0) {
      const b = (i - 1) * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('aPaper', new THREE.Float32BufferAttribute(ap, 2));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

// ------------------------------------------------------------ geometry helpers
// A (z, y) profile extruded along x from x0 to x1.
function extrudeX(shape, x0, x1, mat) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false, curveSegments: 20 });
  geo.rotateY(-Math.PI / 2);
  geo.translate(x1, 0, 0);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function polyShape(pts) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
}
// A wall of thickness t following an open polyline (mitred offsets).
function wallShape(pts, t) {
  const n = pts.length;
  const outer = [];
  const inner = [];
  const segN = (i) => {
    const dx = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const l = Math.hypot(dx, dy);
    return [-dy / l, dx / l];
  };
  for (let i = 0; i < n; i++) {
    let nx = 0;
    let ny = 0;
    if (i > 0) {
      const q = segN(i - 1);
      nx += q[0];
      ny += q[1];
    }
    if (i < n - 1) {
      const q = segN(i);
      nx += q[0];
      ny += q[1];
    }
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    let k = 1;
    if (i > 0 && i < n - 1) {
      const q = segN(i);
      k = 1 / Math.max(0.5, nx * q[0] + ny * q[1]);
    }
    outer.push([pts[i][0] + (nx * t * k) / 2, pts[i][1] + (ny * t * k) / 2]);
    inner.push([pts[i][0] - (nx * t * k) / 2, pts[i][1] - (ny * t * k) / 2]);
  }
  return polyShape([...outer, ...inner.reverse()]);
}
const arcPts = (cz, cy, r, a0, a1, n = 12) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (a0 + ((a1 - a0) * i) / n) * D2R;
    return [cz + r * Math.cos(a), cy + r * Math.sin(a)];
  });

// Cylinder along x from x0 to x1, centred on (z, y) of its parent.
function cylX(r, x0, x1, mat, seg = 40, open = false) {
  const geo = new THREE.CylinderGeometry(r, r, x1 - x0, seg, 1, open);
  geo.rotateZ(Math.PI / 2);
  geo.translate((x0 + x1) / 2, 0, 0);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function gearShapeX(rTip, rRoot, teeth, x0, x1, mat) {
  const s = new THREE.Shape();
  const st = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const c = i * st;
    const pts = [
      [rRoot, c - st * 0.27],
      [rTip, c - st * 0.12],
      [rTip, c + st * 0.12],
      [rRoot, c + st * 0.27],
    ];
    pts.forEach(([r, a], k) => {
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0 && k === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    });
  }
  s.closePath();
  return extrudeX(s, x0, x1, mat);
}

// ======================================================================
export function buildLaserPrinter({ scene }) {
  const group = new THREE.Group();
  scene.add(group);

  // ---- materials ------------------------------------------------------
  const shellMat = materials.polymer(0xd8d6d0);
  shellMat.roughness = 0.62;
  const trimMat = materials.polymer(0x2b2d32);
  const blackPl = materials.polymer(0x1c1e22);
  blackPl.roughness = 0.68;
  const cartMat = materials.polymer(0x44484f);
  const rubber = materials.rubber(0x1b1d20);
  const sponge = new THREE.MeshPhysicalMaterial({ color: 0x24262a, roughness: 1, metalness: 0 });
  const supplySponge = new THREE.MeshPhysicalMaterial({ color: 0x8a6a3c, roughness: 1, metalness: 0 });
  const steel = materials.aluminum(0xb4b9c0);
  steel.roughness = 0.9;
  steel.metalness = 0.6; // in-cavity parts need a diffuse term (failure mode 25)
  const zinc = new THREE.MeshPhysicalMaterial({ color: 0x8f969e, roughness: 0.55, metalness: 0.55 });
  const alu = new THREE.MeshPhysicalMaterial({ color: 0xc3c7cc, roughness: 0.4, metalness: 0.7 });
  // powder: a fine speckle so the cut face reads as a heap of grains
  const grainTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const im = g.createImageData(128, 128);
    for (let i = 0; i < 128 * 128; i++) {
      const v = 34 + Math.floor(Math.random() * Math.random() * 95);
      im.data[i * 4] = v;
      im.data[i * 4 + 1] = v;
      im.data[i * 4 + 2] = v + 3;
      im.data[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(0.25, 0.25);
    return t;
  })();
  const tonerMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: grainTex, roughness: 1, metalness: 0 });
  const tonerLayer = new THREE.MeshPhysicalMaterial({ color: 0x1a1b1e, roughness: 0.95, metalness: 0 });
  const bladeMat = new THREE.MeshPhysicalMaterial({ color: 0xc89a3a, roughness: 0.45, metalness: 0, clearcoat: 0.2 });
  const bronze = new THREE.MeshPhysicalMaterial({ color: 0xb8925a, roughness: 0.35, metalness: 0.8 });
  const pfa = new THREE.MeshPhysicalMaterial({ color: 0x3a3532, roughness: 0.42, metalness: 0.1 });
  const silicone = new THREE.MeshPhysicalMaterial({ color: 0x5a5d62, roughness: 0.8, metalness: 0 });
  const fuserHous = materials.polymer(0x2a2725);
  const pcb = new THREE.MeshPhysicalMaterial({ color: 0x1f5a3a, roughness: 0.5, metalness: 0.1, clearcoat: 0.3 });
  const mirrorMat = materials.chrome(0xe4e8ee);
  mirrorMat.roughness = 0.06;
  const lensMat = materials.glass(0xd8ecff, 0.32);
  const glassTube = materials.glass(0xfff4e0, 0.22);
  const filament = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.5, 0.45) });
  const lcdMat = new THREE.MeshPhysicalMaterial({ color: 0x0b1418, roughness: 0.15, metalness: 0, emissive: 0x2a6a8a, emissiveIntensity: 0.35 });
  const ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.2, 0.6) });
  const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 0.25, 0.32), transparent: true, opacity: 0.95, depthWrite: false });
  const fanMat = new THREE.MeshBasicMaterial({ color: 0xff3040, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const posGlow = new THREE.Color(1.3, 0.22, 0.12);
  const negGlow = new THREE.Color(0.16, 0.42, 1.25);

  const page = makePage();
  const U = {
    uP: { value: 0 },
    uPitch: { value: PITCH },
    uSheet: { value: SHEET },
    uPrint: { value: 1 },
    uPage: { value: page.tex },
    uRot: { value: 0 },
    uCharge: { value: 0 },
  };
  const drumMat = drumMaterial(U);
  const capMat = alu;

  const spins = []; // { obj, k } — rotation.x = k * P
  const labels = calloutSets(['exterior', 'inside', 'scanner', 'charge', 'latent', 'toner', 'transfer', 'fuser']);
  const chargeRollerMats = [];
  const transferMats = [];
  const lampMeshes = [];

  // ---- one roller: static holder at (z,y), spinning child -----------------
  function roller(parent, c, r, x0, x1, mat, k, { shaftR = 0, shaftX = 0, key = true } = {}) {
    const g = new THREE.Group();
    g.position.set(0, c.y, c.z);
    parent.add(g);
    const sp = new THREE.Group();
    g.add(sp);
    sp.add(cylX(r, x0, x1, mat, 40));
    if (shaftR) {
      const sh = cylX(shaftR, x0 - shaftX, x1 + shaftX + 0.4, steel, 16);
      sp.add(sh);
    }
    if (key) {
      // a keyway flat on the +x end so the turn reads
      const kk = new THREE.Mesh(new THREE.BoxGeometry(0.6, Math.max(1, r * 0.18), r * 0.62), trimMat);
      kk.position.set(x1 + shaftX + 0.5, 0, r * 0.38);
      sp.add(kk);
    }
    spins.push({ obj: sp, k: k / r });
    return { g, sp };
  }

  // ======================================================================
  // ENGINE — built twice: A (full width) and D (the 100 mm slice)
  function buildEngine(parent, D) {
    const xa = D ? -D_X : -112;
    const xb = D ? D_X : 112;
    const sx = D ? 0 : 8; // shafts run into the side frames in A
    // D is a STEPPED cutaway: housings stop at the midline (x = 0) so the near
    // half of the drum and rollers stand fully exposed
    const hb = D ? 0 : xb;
    const res = {};

    // -- drum: OPC tube with page-aware shader, aluminium end caps
    const drumG = new THREE.Group();
    drumG.position.set(0, DR.y, DR.z);
    parent.add(drumG);
    const drumSp = new THREE.Group();
    drumG.add(drumSp);
    const dx0 = D ? -D_X : -118;
    const dx1 = D ? D_X : 118;
    const dgeo = new THREE.CylinderGeometry(DR.r, DR.r, dx1 - dx0, 96, 1, false);
    dgeo.rotateZ(Math.PI / 2);
    dgeo.translate((dx0 + dx1) / 2, 0, 0);
    const drum = new THREE.Mesh(dgeo, [drumMat, capMat, capMat]);
    drum.castShadow = true;
    drumSp.add(drum);
    // hollow look on the end faces: dark bore + hub
    for (const xe of [dx0 - 0.15, dx1 + 0.15]) {
      const bore = new THREE.Mesh(new THREE.CircleGeometry(DR.r - 1.1, 40), blackPl);
      bore.rotation.y = xe > 0 ? Math.PI / 2 : -Math.PI / 2;
      bore.position.x = xe;
      drumSp.add(bore);
      const hub = cylX(3.2, xe - 0.4, xe + 0.4, steel, 16);
      drumSp.add(hub);
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2, DR.r * 1.7), zinc);
      spoke.position.x = xe + (xe > 0 ? 0.3 : -0.3);
      drumSp.add(spoke);
    }
    if (!D) {
      const dg = gearShapeX(17.5, 16.2, 42, -126, -119, blackPl);
      drumSp.add(dg);
    }
    spins.push({ obj: drumSp, k: 1 / DR.r });
    res.drumSp = drumSp;

    // -- charge roller (conductive rubber on a steel shaft)
    const chg = roller(parent, CHG, CHG.r, xa + 2, xb - 2, rubber.clone(), -1, { shaftR: 2.5, shaftX: sx + 2 });
    chg.sp.children[0].material.emissive = new THREE.Color(0, 0, 0);
    chargeRollerMats.push(chg.sp.children[0].material);
    res.chg = chg;

    // -- developer roller with its toner layer
    const dev = roller(parent, DEV, DEV.r - 0.5, xa + 1, xb - 1, rubber, -1, { shaftR: 3, shaftX: sx + 1 });
    dev.sp.add(cylX(DEV.r, xa + 1, xb - 1, tonerLayer, 48));
    res.dev = dev;
    // supply (sponge) roller and the agitator paddle
    roller(parent, SUP, SUP.r, xa + 1, hb - 1, supplySponge, 1, { shaftR: 2.5, shaftX: sx + 1 });
    const agiG = new THREE.Group();
    agiG.position.set(0, AGI.y, AGI.z);
    parent.add(agiG);
    const agi = new THREE.Group();
    agiG.add(agi);
    agi.add(cylX(3, xa + 1, hb - 1 + (D ? 0.4 : sx), steel, 16));
    for (const a of [0, Math.PI]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(hb - xa - 4, 0.8, AGI.r - 3), new THREE.MeshPhysicalMaterial({ color: 0x2b3f5a, roughness: 0.5, transparent: true, opacity: 0.92 }));
      blade.position.set((xa + hb) / 2, Math.sin(a) * (AGI.r / 2), Math.cos(a) * (AGI.r / 2));
      blade.rotation.x = -a;
      agi.add(blade);
    }
    res.agi = agi;

    // -- toner hopper wall + powder
    const hop = [
      [60, 103.6], [80, 103.6], [140, 104], [151, 114], [151, 162], [140, 173], [80, 173],
      [68, 162], [66, 150],
    ];
    if (D) {
      // open-top / open-front cut so the powder, paddle and feed roller show
      parent.add(extrudeX(wallShape(hop.slice(0, 4), 2.4), xa, hb, cartMat));
      parent.add(extrudeX(wallShape(hop.slice(6), 2.4), xa, hb, cartMat));
    } else {
      parent.add(extrudeX(wallShape(hop, 2.4), xa, hb, cartMat));
    }
    if (!D) {
      // end cap on the far (-x) side only — the near side stays open
      const cap = extrudeX(polyShape(hop), xa - 2.4, xa, cartMat);
      parent.add(cap);
    }
    const powder = [
      [87, 105.8], [139, 106], [149, 115.5], [149, 141],
      [140, 143.5], [128, 141.2], [116, 144], [104, 141.6], [94, 143.6], [87, 134],
    ];
    parent.add(extrudeX(polyShape(powder), xa + 0.2, hb - 0.6, tonerMat));
    // doctor blade (thin bronze/steel strip) touching the developer roller
    const [dbz, dby] = at(DEV, 70, DEV.r + 0.3);
    parent.add(extrudeX(wallShape([[dbz, dby], [dbz + 9, dby + 9]], 0.9), xa + 1, hb - 1, bronze));
    parent.add(extrudeX(wallShape([[dbz + 8, dby + 8], [dbz + 13, dby + 13]], 3.2), xa + 1, hb - 1, zinc));
    // drum-unit frame: over the charge roller, laser slot at z≈40-48
    const frameBack = [
      [16, 104], [6, 110], [4, 128], [12, 143], [22, 148.5], [33, 148.5],
    ];
    parent.add(extrudeX(wallShape(frameBack, 2.4), xa, hb, cartMat));
    parent.add(extrudeX(wallShape([[42, 148.5], [56, 148.5], [64, 152]], 2.4), xa, hb, cartMat));
    // cleaning blade (polyurethane) on its steel holder + waste toner
    parent.add(extrudeX(wallShape([[BLZ + 0.3, BLY + 0.6], [13.5, 123]], 1.6), xa + 1, xb - 1, bladeMat));
    parent.add(extrudeX(wallShape([[13, 122], [9, 131]], 2.6), xa + 1, xb - 1, zinc));
    const waste = [[8, 110.5], [16, 106.5], [21.5, 108], [19, 111.5], [13, 112.6], [8.5, 116]];
    parent.add(extrudeX(polyShape(waste), xa + 0.4, hb - 0.6, tonerMat));
    // cartridge handle (A only, front top)
    if (!D) {
      const hd = extrudeX(wallShape([[118, 173], [124, 184], [146, 184], [150, 173]], 4), -40, 40, cartMat);
      parent.add(hd);
    }

    // -- transfer roller (sponge, below the paper)
    const tr = roller(parent, TR, TR.r, xa + 2, xb - 2, sponge.clone(), -1, { shaftR: 2.5, shaftX: sx + 2 });
    tr.sp.children[0].material.emissive = new THREE.Color(0, 0, 0);
    transferMats.push(tr.sp.children[0].material);
    res.tr = tr;

    // -- registration pair (front of the drum)
    if (!D) {
      roller(parent, { z: REG.z, y: PY + REG.r }, REG.r, xa, xb, rubber, 1, { shaftR: 2.5, shaftX: sx });
      roller(parent, { z: REG.z, y: PY - REG.r }, REG.r, xa, xb, steel, -1, { shaftR: 2.5, shaftX: sx });
    }
    // paper guide plates under the run
    parent.add(extrudeX(wallShape([[D ? 135 : 100, PY - 3.2], [53, PY - 3.2], [49, PY - 6]], 1.2), xa - 3, xb + 3, zinc));
    parent.add(extrudeX(wallShape([[30, PY - 6], [26, PY - 3.2], [-60, PY - 3.2]], 1.2), xa - 3, xb + 3, zinc));
    parent.add(extrudeX(wallShape([[-90, PY - 3.4], [D ? -165 : -140, PY - 3.4]], 1.2), xa - 3, xb + 3, zinc));

    // -- fuser: heat roller tube + halogen lamp, silicone pressure roller
    const fx0 = xa - (D ? 0 : 4);
    const fx1 = xb + (D ? 0 : 4);
    const hG = new THREE.Group();
    hG.position.set(0, HEAT.y, HEAT.z);
    parent.add(hG);
    const hSp = new THREE.Group();
    hG.add(hSp);
    hSp.add(cylX(HEAT.r, fx0, fx1, pfa, 56, true));
    const inner = cylX(HEAT.r - 1.2, fx0, fx1, blackPl, 40, true);
    inner.material = blackPl.clone();
    inner.material.side = THREE.BackSide;
    hSp.add(inner);
    for (const xe of [fx0, fx1]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(HEAT.r - 1.2, HEAT.r, 48), alu);
      ring.rotation.y = xe > 0 ? Math.PI / 2 : -Math.PI / 2;
      ring.position.x = xe;
      hSp.add(ring);
      const mark = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 3), trimMat);
      mark.position.set(xe + (xe > 0 ? 0.3 : -0.3), HEAT.r - 0.6, 0);
      hSp.add(mark);
    }
    spins.push({ obj: hSp, k: 1 / HEAT.r });
    const lamp = cylX(2.6, fx0 - (D ? 0 : 10), fx1 + (D ? 0 : 10), glassTube, 16, D);
    hG.add(lamp);
    const fil = cylX(0.7, fx0 - (D ? 0 : 6), fx1 + (D ? 0 : 6), filament, 8);
    fil.castShadow = false;
    hG.add(fil);
    lampMeshes.push(fil);
    // thermistor riding on top of the heat roller
    const thz = HEAT.z + 6;
    const th = new THREE.Mesh(new THREE.BoxGeometry(D ? 8 : 10, 3, 5), blackPl);
    th.position.set(D ? 20 : 30, HEAT.y + HEAT.r + 1.6, thz);
    parent.add(th);
    res.therm = th;
    const pr = roller(parent, PRES, PRES.r, fx0 + 2, fx1 - 2, silicone, -1, { shaftR: 4, shaftX: D ? 0 : 6 });
    res.pr = pr;
    res.heat = hG;
    // fuser housing profile (open at the paper entry and exit)
    parent.add(extrudeX(wallShape([[-50, PY + 6], [-52, 132], [-60, 140], [-92, 140], [-100, 132], [-102, PY + 6]], 2.6), fx0 - 3, D ? 0 : fx1 + 3, fuserHous));
    parent.add(extrudeX(wallShape([[-50, PY - 6], [-53, 80], [-60, 72], [-90, 72], [-97, 80], [-100, PY - 6]], 2.6), fx0 - 3, D ? 0 : fx1 + 3, fuserHous));
    if (!D) {
      parent.add(extrudeX(polyShape([[-50, PY + 6], [-52, 132], [-60, 140], [-92, 140], [-100, 132], [-102, PY + 6]]), fx0 - 6, fx0 - 3, fuserHous));
      parent.add(extrudeX(polyShape([[-50, PY - 6], [-53, 80], [-60, 72], [-90, 72], [-97, 80], [-100, PY - 6]]), fx0 - 6, fx0 - 3, fuserHous));
    }
    return res;
  }

  // ======================================================================
  // A — the printer
  const A = new THREE.Group();
  group.add(A);
  const plinth = studioPlinth({ w: 3.4, h: PLINTH_H, d: 3.3 });
  A.add(plinth);
  const Am = new THREE.Group(); // mm space
  Am.position.y = PLINTH_H;
  Am.scale.setScalar(SA);
  A.add(Am);
  const engA = buildEngine(Am, false);

  // chassis: base pan, far-side frame plate, drive motor, main board
  const base = beveledBox(340, 8, 356, zinc, 2);
  base.position.set(0, 4, 0);
  Am.add(base);
  const plate = beveledBox(3, 186, 330, zinc, 1);
  plate.position.set(-127, 100, -5);
  Am.add(plate);
  const motor = cylX(21, -160, -130, steel, 32);
  motor.position.set(0, 60, -60);
  Am.add(motor);
  const board = beveledBox(2, 110, 200, pcb, 1);
  board.position.set(-150, 100, -40);
  Am.add(board);
  for (let i = 0; i < 9; i++) {
    const chip = beveledBox(3, 8 + (i % 3) * 5, 10 + (i % 4) * 4, i % 2 ? blackPl : zinc, 0.8);
    chip.position.set(-147.5, 60 + (i % 3) * 32, -120 + i * 20);
    Am.add(chip);
  }

  // paper tray + stack
  const trayG = new THREE.Group();
  Am.add(trayG);
  const trayFloor = beveledBox(236, 3, 330, trimMat, 1);
  trayFloor.position.set(0, 9.5, -2);
  trayG.add(trayFloor);
  for (const sx of [-1, 1]) {
    const w = beveledBox(3, 34, 330, trimMat, 1);
    w.position.set(sx * 116.5, 26, -2);
    trayG.add(w);
  }
  const trayBack = beveledBox(236, 34, 3, trimMat, 1);
  trayBack.position.set(0, 26, -167);
  trayG.add(trayBack);
  const stackMat = new THREE.MeshPhysicalMaterial({ color: 0xeeede8, roughness: 0.9 });
  const stack = beveledBox(210, 28, SHEET, stackMat, 0.6);
  stack.position.set(0, 11 + 14, (-147 + 150) / 2);
  stack.scale.y = (40 - 0.3 - 11) / 28;
  stack.position.y = 11 + (40 - 0.3 - 11) / 2;
  trayG.add(stack);
  // pickup roller (rubber, on top of the stack front) + separation pad
  roller(Am, PICK, PICK.r, -30, 30, rubber, -1, { shaftR: 3, shaftX: 70 });
  const pad = beveledBox(40, 3, 14, new THREE.MeshPhysicalMaterial({ color: 0x3a2c22, roughness: 1 }), 1);
  pad.position.set(0, 42, 172);
  pad.rotation.x = -0.9;
  Am.add(pad);
  // front U-turn guide + rear U-turn guide (outer walls)
  Am.add(extrudeX(wallShape(arcPts(150, 70, 33.5, -80, 90, 16), 1.4), -112, 112, zinc));
  Am.add(extrudeX(wallShape(arcPts(150, 70, 26.5, -60, 80, 12), 1.4), -112, 112, zinc));
  Am.add(extrudeX(wallShape([...arcPts(-150, 120, 23.5, -90, -180, 8), [-173.5, 180], ...arcPts(-150, 180, 23.5, 180, 90, 8).slice(1)], 1.4), -112, 112, zinc));
  Am.add(extrudeX(wallShape([...arcPts(-150, 120, 16.5, -100, -180, 8), [-166.5, 180], ...arcPts(-150, 180, 16.5, 180, 100, 8).slice(1)], 1.4), -112, 112, zinc));
  // exit rollers (paper heading +z on top)
  const outT = (z) => OUT_A[1] + ((z - OUT_A[0]) * (OUT_B[1] - OUT_A[1])) / (OUT_B[0] - OUT_A[0]);
  roller(Am, { z: EXIT.z, y: outT(EXIT.z) + EXIT.r + 0.3 }, EXIT.r, -100, 100, rubber, -1, { shaftR: 2, shaftX: 12 });
  roller(Am, { z: EXIT.z, y: outT(EXIT.z) - EXIT.r - 0.3 }, EXIT.r, -100, 100, rubber, 1, { shaftR: 2, shaftX: 12 });

  // ---- laser scanner unit (LSU) ---------------------------------------
  const lsu = new THREE.Group();
  Am.add(lsu);
  const lsuMat = materials.polymer(0x30333a);
  const lw = LSU.x1 - LSU.x0;
  const ld = LSU.z1 - LSU.z0;
  const lzc = (LSU.z0 + LSU.z1) / 2;
  const lsuFloor = beveledBox(lw, 3, ld, lsuMat, 1);
  lsuFloor.position.set(0, LSU.yb + 1.5, lzc);
  lsu.add(lsuFloor);
  for (const [w, d, x, z] of [
    [lw, 3, 0, LSU.z0 + 1.5],
    [3, ld, LSU.x0 + 1.5, lzc],
    [3, ld, LSU.x1 - 1.5, lzc],
  ]) {
    const wall = beveledBox(w, LSU.yt - LSU.yb, d, lsuMat, 1);
    wall.position.set(x, (LSU.yb + LSU.yt) / 2, z);
    lsu.add(wall);
  }
  // front wall kept low so the fold mirror shows when the lid is off
  const lsuFront = beveledBox(lw, 9, 3, lsuMat, 1);
  lsuFront.position.set(0, LSU.yb + 4.5, LSU.z1 - 1.5);
  lsu.add(lsuFront);
  const lsuLid = beveledBox(lw + 2, 2.5, ld + 2, lsuMat, 1);
  lsuLid.position.set(0, LSU.yt + 1.2, lzc);
  lsu.add(lsuLid);
  // exit window strip under the fold mirror
  const win = beveledBox(220, 1.2, 8, lensMat, 0.4);
  win.position.set(0, LSU.yb + 1.5, LSU.mirZ);
  lsu.add(win);
  // polygon mirror on its motor
  const polyBoard = beveledBox(46, 2, 46, pcb, 1);
  polyBoard.position.set(0, LSU.yb + 4, LSU.polyZ);
  lsu.add(polyBoard);
  const rotor = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 5, 40), steel);
  rotor.position.set(0, LSU.yb + 7.5, LSU.polyZ);
  lsu.add(rotor);
  const polyG = new THREE.Group();
  polyG.position.set(0, LSU.y, LSU.polyZ);
  lsu.add(polyG);
  const polyM = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 3, 6), mirrorMat);
  polyG.add(polyM);
  const polyCap = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 4, 16), zinc);
  polyG.add(polyCap);
  const polyPost = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, LSU.y - LSU.yb - 8, 12), steel);
  polyPost.position.y = -(LSU.y - LSU.yb - 8) / 2;
  polyG.add(polyPost);
  // laser diode + collimator
  const DIODE = new THREE.Vector3(78, LSU.y, -72);
  const POLY_HIT = new THREE.Vector3(6, LSU.y, LSU.polyZ - 6);
  const diode = new THREE.Group();
  diode.position.copy(DIODE);
  diode.lookAt(POLY_HIT.x, LSU.y, POLY_HIT.z);
  lsu.add(diode);
  const dCan = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 9, 20), bronze);
  dCan.rotation.x = Math.PI / 2;
  diode.add(dCan);
  const dBoard = beveledBox(14, 14, 1.6, pcb, 0.6);
  dBoard.position.z = -5.5;
  diode.add(dBoard);
  const coll = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 1.6, 20), lensMat);
  coll.rotation.x = Math.PI / 2;
  coll.position.z = 14;
  diode.add(coll);
  // f-theta scan lens (long moulded lens) + fold mirror
  const lensShape = polyShape([[-4, -5], [4, -5], [5, 0], [4, 5], [-4, 5], [-3, 0]]);
  const fLens = extrudeX(lensShape, -64, 64, lensMat);
  fLens.position.set(0, LSU.y, -6);
  fLens.castShadow = false;
  lsu.add(fLens);
  const fold = beveledBox(230, 1.6, 12, mirrorMat, 0.5);
  fold.position.set(0, LSU.y, LSU.mirZ);
  fold.rotation.x = Math.PI / 4;
  lsu.add(fold);
  const foldBack = beveledBox(230, 3, 12, lsuMat, 0.5);
  foldBack.position.set(0, LSU.y + 1.8, LSU.mirZ + 1.8);
  foldBack.rotation.x = Math.PI / 4;
  lsu.add(foldBack);

  // the beam: diode → polygon → fold mirror → down to the drum
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  beamGeo.translate(0, 0.5, 0);
  const mkBeam = (r, parent) => {
    const b = new THREE.Mesh(beamGeo, beamMat);
    b.userData.r = r;
    b.castShadow = false;
    b.userData.noOcclude = true;
    parent.add(b);
    return b;
  };
  const _up = new THREE.Vector3(0, 1, 0);
  const _d = new THREE.Vector3();
  function setSeg(b, p, q) {
    _d.subVectors(q, p);
    const L = _d.length();
    b.position.copy(p);
    b.quaternion.setFromUnitVectors(_up, _d.normalize());
    b.scale.set(b.userData.r, L, b.userData.r);
  }
  const beamIn = mkBeam(0.9, lsu);
  const beamFan = mkBeam(0.9, lsu);
  const beamDown = mkBeam(0.9, Am);
  setSeg(beamIn, DIODE, POLY_HIT);
  // faint sweep fan (where the beam travels across one facet)
  const fanGeo = new THREE.BufferGeometry();
  fanGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, LSU.y, LSU.polyZ, -108, LSU.y, LSU.mirZ, 108, LSU.y, LSU.mirZ], 3),
  );
  const fan = new THREE.Mesh(fanGeo, fanMat);
  fan.userData.noOcclude = true;
  lsu.add(fan);

  // ---- paper (A) ------------------------------------------------------
  const paperA = paperMaterial(U, { aNip: A_NIP, aFuse: A_FUSE, aEnd: PATH_A.length });
  const outStart = PATH_A.segs[6].s0;
  const stripLow = paperStrip(PATH_A, -105, 105, paperA, 0, outStart + 12);
  const stripHigh = paperStrip(PATH_A, -105, 105, paperA, outStart + 12, PATH_A.length);
  Am.add(stripLow, stripHigh);
  const restMat = paperMaterial(U, { aNip: A_NIP, aFuse: A_FUSE, aEnd: PATH_A.length, rest: 1 });
  const rest = paperStrip(PATH_A, -105, 105, restMat, PATH_A.length - SHEET, PATH_A.length, -0.25);
  Am.add(rest);
  // a few already-printed sheets under it (just edges)
  const pile = beveledBox(210, 1.4, SHEET, stackMat, 0.3);
  {
    const p0 = PATH_A.sample(PATH_A.length - SHEET / 2);
    pile.position.set(0, p0.y - 1.1, p0.z);
    pile.rotation.x = Math.atan2(OUT_B[1] - OUT_A[1], OUT_B[0] - OUT_A[0]);
  }
  Am.add(pile);

  // the S: a thin accent ribbon along the paper's near edge (cut view only)
  const pathPts = [];
  for (let a = 0; a <= PATH_A.length; a += 4) {
    const q = PATH_A.sample(a);
    pathPts.push(new THREE.Vector3(109, q.y, q.z));
  }
  const pathCurve = new THREE.CatmullRomCurve3(pathPts, false, 'centripetal');
  const pathRibbon = new THREE.Mesh(
    new THREE.TubeGeometry(pathCurve, 400, 1.3, 6, false),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.32, 0.34), transparent: true, opacity: 0.85, depthWrite: false }),
  );
  pathRibbon.userData.noOcclude = true;
  Am.add(pathRibbon);

  // ---- shell ------------------------------------------------------------
  const shell = {
    right: new THREE.Group(),
    left: new THREE.Group(),
    back: new THREE.Group(),
    front: new THREE.Group(),
    top: new THREE.Group(),
    floor: new THREE.Group(),
    trayFront: new THREE.Group(),
  };
  Object.values(shell).forEach((g) => Am.add(g));
  const R = 7;
  {
    const l = beveledBox(8, 214, 370, shellMat, R);
    l.position.set(-174, 107, 0);
    shell.left.add(l);
    const r = beveledBox(8, 214, 370, shellMat, R);
    r.position.set(174, 107, 0);
    shell.right.add(r);
    // vents on the right side
    for (let i = 0; i < 9; i++) {
      const v = beveledBox(1.2, 4, 70, trimMat, 0.6);
      v.position.set(178.2, 60 + i * 9, -110);
      shell.right.add(v);
    }
    const b = beveledBox(340, 214, 8, shellMat, 4);
    b.position.set(0, 107, -181);
    shell.back.add(b);
    // top: side rims, rear hump with the exit slot, front pillars
    for (const sx of [-1, 1]) {
      const rim = beveledBox(55, 36, 315, shellMat, 6);
      rim.position.set(sx * 142.5, 202, 27.5);
      (sx > 0 ? shell.right : shell.top).add(rim);
      const pil = beveledBox(55, 124, 10, shellMat, 4);
      pil.position.set(sx * 142.5, 158, 180);
      (sx > 0 ? shell.right : shell.front).add(pil);
    }
    const hump = beveledBox(340, 12, 57, shellMat, 5);
    hump.position.set(0, 218, -156.5);
    shell.top.add(hump);
    const lip = beveledBox(230, 13, 6, shellMat, 2);
    lip.position.set(0, 212.5, -131);
    shell.top.add(lip);
    const slotShadow = beveledBox(230, 4, 3, trimMat, 1);
    slotShadow.position.set(0, 206, -132);
    shell.top.add(slotShadow);
    // output tray floor (charcoal) under the outgoing sheets
    const fl = beveledBox(230, 3, 312, trimMat, 1.2);
    const fm = PATH_A.sample(PATH_A.length - 156);
    fl.position.set(0, fm.y - 3.6, fm.z + 4);
    fl.rotation.x = Math.atan2(OUT_B[1] - OUT_A[1], OUT_B[0] - OUT_A[0]);
    shell.floor.add(fl);
    // front cover (cartridge door)
    const fc = beveledBox(230, 90, 8, shellMat, 4);
    fc.position.set(0, 142, 181);
    shell.front.add(fc);
    const seam = beveledBox(220, 1.2, 1, trimMat, 0.4);
    seam.position.set(0, 186.5, 185.2);
    shell.front.add(seam);
    const grip = beveledBox(90, 6, 3, trimMat, 1.5);
    grip.position.set(0, 180, 185.4);
    shell.front.add(grip);
    // tray front
    const tf = beveledBox(340, 92, 8, shellMat, 4);
    tf.position.set(0, 50, 181);
    shell.trayFront.add(tf);
    const handle = beveledBox(110, 12, 4, trimMat, 2);
    handle.position.set(0, 82, 185.2);
    shell.trayFront.add(handle);
    const trayLine = beveledBox(330, 1.2, 1, trimMat, 0.4);
    trayLine.position.set(0, 96.2, 185.1);
    shell.trayFront.add(trayLine);
    // control panel on the right rim
    const panel = beveledBox(46, 3, 74, trimMat, 1.4);
    panel.position.set(142.5, 221, 130);
    shell.right.add(panel);
    const lcd = beveledBox(30, 1.2, 16, lcdMat, 0.5);
    lcd.position.set(142.5, 223, 112);
    shell.right.add(lcd);
    for (let i = 0; i < 4; i++) {
      const btn = beveledBox(8, 2, 8, shellMat, 1.2);
      btn.position.set(129 + (i % 2) * 27, 223, 135 + Math.floor(i / 2) * 14);
      shell.right.add(btn);
    }
    const led = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 1.4, 12), ledMat);
    led.position.set(142.5, 223.2, 156);
    shell.right.add(led);
    // feet
    for (const fx of [-150, 150]) {
      for (const fz of [-160, 160]) {
        const ft = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 3, 20), rubber);
        ft.position.set(fx, -1.5, fz);
        Am.add(ft);
      }
    }
  }

  // ======================================================================
  // D — the enlarged engine slice
  const Dg = new THREE.Group();
  group.add(Dg);
  const Dm = new THREE.Group();
  Dm.scale.setScalar(SD);
  Dm.position.set(0, 1.55 - DR.y * SD, -DR.z * SD);
  Dg.add(Dm);
  const engD = buildEngine(Dm, true);
  const paperD = paperMaterial(U, {
    u0: (PAGE_W / 2 - D_X) / PAGE_W,
    u1: (PAGE_W / 2 + D_X) / PAGE_W,
    aNip: D_NIP,
    aFuse: D_FUSE,
  });
  const stripD = paperStrip(PATH_D, -D_X, D_X, paperD, 0, PATH_D.length, 0.12);
  Dm.add(stripD);
  // a piece of the LSU floor with its exit window, and the beam coming down
  const lsuPiece = extrudeX(polyShape([[-8, 149], [32.5, 149], [32.5, 152], [-8, 152]]), -D_X, 0, lsuMat);
  Dm.add(lsuPiece);
  const lsuPiece2 = extrudeX(polyShape([[42.5, 149], [66, 149], [66, 152], [42.5, 152]]), -D_X, 0, lsuMat);
  Dm.add(lsuPiece2);
  const winD = extrudeX(polyShape([[32.5, 149.4], [42.5, 149.4], [42.5, 151.4], [32.5, 151.4]]), -D_X, 0, lensMat);
  winD.castShadow = false;
  Dm.add(winD);
  const beamD = mkBeam(0.45, Dm);
  // where the beam lands: a faint line along the drum (the trace of the sweeps)
  const scanLine = new THREE.Mesh(
    new THREE.BoxGeometry(2 * D_X - 2, 0.35, 0.35),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.12, 0.16), transparent: true, opacity: 0.55, depthWrite: false }),
  );
  scanLine.position.set(0, LY + 0.25, LZ + 0.05);
  scanLine.userData.noOcclude = true;
  Dm.add(scanLine);
  const spotD = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 8), beamMat);
  spotD.userData.noOcclude = true;
  Dm.add(spotD);

  // ---- callouts ---------------------------------------------------------
  // A exterior
  labels.add('exterior', Am, 'Output tray', [40, 196, 90], 30, 60);
  labels.add('exterior', Am, 'Exit slot', [60, 207, -132], 60, 50);
  labels.add('exterior', Am, 'Paper tray', [80, 55, 186], -20, 50);
  // A inside (looking in from the open +x side)
  labels.add('inside', Am, 'Laser scanner', [124, 175, -20], 70, 50);
  labels.add('inside', Am, 'Toner cartridge', [112, 160, 120], 60, 50);
  labels.add('inside', Am, 'Drum', [118, 128, 40], 25, 60);
  labels.add('inside', Am, 'Fuser', [112, 136, -75], 40, 55);
  labels.add('inside', Am, 'Paper tray', [118, 40, -60], -30, 50);
  labels.add('inside', Am, 'Pickup roller', [70, 66, 126], -20, 50);
  // A scanner (top view, lid off)
  labels.add('scanner', lsu, 'Laser diode', [DIODE.x, LSU.y + 4, DIODE.z], 115, 50);
  labels.add('scanner', lsu, 'Spinning mirror', [0, LSU.y + 3, LSU.polyZ], 70, 55);
  labels.add('scanner', lsu, 'Scan lens', [50, LSU.y + 5, -6], 30, 55);
  labels.add('scanner', lsu, 'Fold mirror', [96, LSU.y + 6, LSU.mirZ], 20, 50);
  // D: charge (anchors on the exposed near half, x > 0)
  const onDrum = (deg, x) => [x, at(DR, deg, DR.r + 0.8)[1], at(DR, deg, DR.r + 0.8)[0]];
  labels.add('charge', Dm, 'Charge roller', [32, CHG.y + CHG.r, CHG.z], 70, 55);
  labels.add('charge', Dm, 'Drum: not charged yet', onDrum(170, D_X + 0.8), -30, 60);
  labels.add('charge', Dm, 'Charged: about −700 V', onDrum(70, D_X + 0.8), 20, 60);
  // D: latent
  labels.add('latent', Dm, 'Laser line', [24, LY + 0.5, LZ], 70, 55);
  labels.add('latent', Dm, 'Charge drained by light', onDrum(62, 30), -20, 60);
  labels.add('latent', Dm, 'Still charged', onDrum(110, 46), 50, 50);
  // D: toner
  labels.add('toner', Dm, 'Developer roller', [30, DEV.y + DEV.r, DEV.z], 70, 50);
  labels.add('toner', Dm, 'Toner: plastic powder', [-6, 143.5, 128], 40, 55);
  labels.add('toner', Dm, 'Agitator paddle', [0, AGI.y + 14, AGI.z - 8], 70, 50);
  labels.add('toner', Dm, 'Sponge roller', [-2, SUP.y + SUP.r, SUP.z], 100, 45);
  labels.add('toner', Dm, 'Doctor blade', [-2, at(DEV, 70, 15)[1], at(DEV, 70, 15)[0]], 60, 50);
  labels.add('toner', Dm, 'Toner on the drum', onDrum(-40, D_X - 3), -30, 55);
  // D: transfer
  labels.add('transfer', Dm, 'Transfer roller (+)', [D_X, TR.y - 4, TR.z], -30, 55);
  labels.add('transfer', Dm, 'Cleaning blade', [36, BLY + 1.5, BLZ - 3], 70, 55);
  labels.add('transfer', Dm, 'Waste toner', [0, 110, 14], 120, 50);
  labels.add('transfer', Dm, 'Printed paper', [38, PY + 0.5, -25], -40, 55);
  // D: fuser
  labels.add('fuser', Dm, 'Heat roller: about 200 °C', [30, HEAT.y + HEAT.r, HEAT.z], 60, 55);
  labels.add('fuser', Dm, 'Halogen lamp', [D_X, HEAT.y, HEAT.z], 20, 70);
  labels.add('fuser', Dm, 'Pressure roller', [D_X, PRES.y - 6, PRES.z], -30, 55);
  labels.add('fuser', Dm, 'Loose toner', [38, PY + 0.4, -35], 70, 45);
  labels.add('fuser', Dm, 'Fused: melted in', [38, PY + 0.4, -140], -40, 50);

  // ---- lap -------------------------------------------------------------
  // lap phase: at the 30% capture the latent + toner bands show the halftone
  // ball, at 60% the text block (mm from page top on the drum =
  // frac(u+OFF)*PITCH + d - 80, d = surface distance to the nip)
  const OFF = 0.09;
  const _p = new THREE.Vector3();
  const _q = new THREE.Vector3();
  function setLap(u) {
    u = ((u % 1) + 1) % 1;
    const P = (u + OFF) * PITCH;
    U.uP.value = P;
    U.uRot.value = P / DR.r;
    for (const s of spins) s.obj.rotation.x = s.k * P;
    engA.agi.rotation.x = -u * TAU;
    engD.agi.rotation.x = -u * TAU;
    polyG.rotation.y = -u * POLY_TURNS * TAU;

    // beam sweep + modulation by the page
    const s = (u * SWEEPS + SWEEP_PH) % 1;
    const x = -130 + 260 * s;
    const pcL = -(P + LASER_D);
    const local = pcL - Math.floor(pcL / PITCH) * PITCH;
    const fire =
      U.uPrint.value > 0.5 &&
      local <= SHEET &&
      page.inkAt((x + PAGE_W / 2) / PAGE_W, (SHEET - local) / SHEET) > 0.5;
    // A shows the sweep itself (step 4 is about the scan, not the blinking);
    // D shows the beam switched by the page content
    const onA = Math.abs(x) <= 108;
    beamFan.visible = onA;
    beamDown.visible = onA;
    beamIn.visible = onA;
    if (onA) {
      setSeg(beamFan, _p.set(0, LSU.y, LSU.polyZ), _q.set(x, LSU.y, LSU.mirZ));
      setSeg(beamDown, _p.set(x, LSU.y, LSU.mirZ), _q.set(x, LY + 0.3, LZ));
    }
    const onD = fire && Math.abs(x) <= D_X - 1;
    beamD.visible = onD;
    spotD.visible = onD;
    if (onD) {
      setSeg(beamD, _p.set(x, 175, LZ), _q.set(x, LY + 0.2, LZ));
      spotD.position.set(x, LY + 0.2, LZ);
    }
  }

  // ---- views --------------------------------------------------------------
  // scene: 'A' | 'D' · shell: 'sealed' | 'cut' | 'lsu' · charge 0..1 ·
  // print (laser writing) · heat (lamp glow)
  function setView({ scene: sc = 'A', shell: sh = 'sealed', charge = 0, print = true, positive = false } = {}) {
    for (const [k, g] of [['A', A], ['D', Dg]]) {
      const on = k === sc;
      g.visible = on;
      g.traverse((o) => {
        if (o.isMesh) o.userData.noOcclude = !on || o.material === beamMat || o.material === fanMat;
      });
    }
    const cut = sh !== 'sealed';
    shell.right.visible = !cut;
    shell.front.visible = !cut;
    // in the cut view the rear hump + left rim stay (it is a cutaway model);
    // the scanner view lifts everything above the LSU
    shell.top.visible = sh !== 'lsu';
    shell.floor.visible = sh !== 'lsu';
    stripHigh.visible = sh !== 'lsu';
    rest.visible = sh !== 'lsu';
    pile.visible = sh !== 'lsu';
    lsuLid.visible = sh !== 'lsu';
    fan.visible = false; // the beam alone reads clearer than a sweep sheet
    for (const g of [shell.right, shell.front, shell.top, shell.floor]) {
      g.traverse((o) => {
        if (o.isMesh && !g.visible) o.userData.noOcclude = true;
      });
    }
    lsuLid.userData.noOcclude = !lsuLid.visible;
    pathRibbon.visible = sh === 'cut';
    U.uCharge.value = charge;
    U.uPrint.value = print ? 1 : 0;
    scanLine.visible = print;
    for (const m of chargeRollerMats) {
      m.emissive.copy(negGlow);
      m.emissiveIntensity = charge * 0.35;
    }
    for (const m of transferMats) {
      m.emissive.copy(posGlow);
      m.emissiveIntensity = positive ? 0.9 : 0;
    }
  }

  setView({});
  setLap(0.3);
  labels.setLabels(false);

  return {
    group,
    setLap,
    setView,
    setLabels: labels.setLabels,
    parts: { inkAt: page.inkAt, drumA: engA.drumSp, drumD: engD.drumSp, polyG, beamD, beamDown, A, D: Dg },
  };
}
