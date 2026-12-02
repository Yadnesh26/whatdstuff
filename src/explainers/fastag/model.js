import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { materials } from '../../framework/parts.js';
import { beveledBox } from '../../framework/geometry.js';
import { clamp01, smooth, win, profileTable, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import {
  TYRE_R,
  HALF_L,
  surfaceZ,
  roadTexture,
  roadStrip,
  glowMat,
  noAO,
  buildCar,
} from '../../framework/vehicle.js';

// FASTag on the shared road kit (framework/vehicle.js): a two-lane toll lane
// under an RFID gantry, a booth + boom barrier, a ×14 floating copy of the
// windshield tag, the reader's 865 MHz carrier and the tag's backscattered
// reply as banded wave cones, four server racks for the NETC chain, and a
// barrier-free (MLFF) convoy at 60 km/h laying read ticks on the road.
//
// SCALE: 1 unit = 1 m. Car 4.6 m (vehicle kit), mirrored to right-hand drive.
//   Tag 95 × 45 mm (IHMCL cap 50 cm²) at the windshield's top-centre, inside,
//   behind the mirror. Gantry clearance 5.6 m. Reader 0.5 m square radome,
//   tilted ~30° down toward approaching traffic, boresight at tag height ~7 m
//   upstream. Lane 3.5 m. Carrier wavelength c / 865 MHz = 0.3466 m.
//
// MECHANISM (story.js has the sources): passive Gen-2 tag, no battery; the
//   chip harvests the reader's continuous wave and answers by switching its
//   antenna between absorbing and reflecting (backscatter) to send a 96-bit
//   ID; the lane controller checks the ID against a locally cached exception
//   list and lifts the arm; the debit runs plaza → acquirer → NETC → issuer
//   afterwards. MLFF gantries read at speed, with ANPR as the second witness.
//
// DISCLOSED SIMPLIFICATIONS: waves slowed ~10⁸× (rings ARE drawn 34.7 cm
//   apart); the reply is shown as reflect/absorb rings, not FM0/Miller coding;
//   96 bits stretched over seconds; the chip die drawn ~6× life size; bank
//   minutes compressed into seconds; read ticks every 10 cm (a conservative
//   read rate); the lane display is a dramatised view of the controller.
//
// LOOPS: car travel per lap is exactly 37 wheel turns (LOOP = 74.39 m), so
//   the wheels never jump; cars fade in/out at both ends of the run. Waves
//   advance a whole 68 wavelengths per lap. Every discrete event (barrier,
//   packets, bit grid, layer explode) is back at rest before the wrap.

// --- layout -----------------------------------------------------------------------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const LAMBDA = 299792458 / 865e6; // 0.3466 m
const CIRC = TAU * TYRE_R;
const LOOP = 37 * CIRC; // 74.39 m — one lap of car travel, whole wheel turns
const Z_IN = 34;
const Z_OUT = Z_IN - LOOP;
const LANES = [0, -3.5];
const R_NEAR = 52;
const R_FAR = -78;
const R_FADE = 16;

const TAG_LOCAL = V(0, 1.304, -0.305); // car-local, on the inside of the glass
const GLASS_N = V(0, 0.864, -0.504); // outward windshield normal (≈30° rake)
const PARK_Z = 7.26; // car z while the tag is studied → tag world z ≈ 6.955
const TAG_W = V(0, TAG_LOCAL.y, PARK_Z + TAG_LOCAL.z);

const BEAM_Y = 5.62; // gantry bottom chord
const READER_Y = 5.15;
const READER_Z = 0.25;
const ZONE_HI = 9.6; // tag z where the read zone starts (60 ticks to 3.6)
const ZONE_LO = 3.6;

const ISLAND_X = 2.75;
const BOOTH_Z = -7.2;
const BARRIER_Z = -10.4;
const DISPLAY_POS = V(2.62, 2.35, -3.0);

const INSERT_POS = V(-2.2, 2.7, 3.6);
const INSERT_FACE = V(3.0, 3.7, -5.0);
const SI = 14; // geometry is authored at ×14 …
const MAG = 18 / 14; // … and the whole insert scaled up to ×18

const NODES = [V(5.8, 0, -4.2), V(9.2, 0, -9.0), V(7.4, 0, -14.6), V(10.6, 0, -20.2)];
const BOOTH_PORT = V(3.62, 0.0, BOOTH_Z);

const ID_HEX = '34161FA820329C4D0015A27E'; // 96 bits
const BITS = [...ID_HEX].flatMap((h) => {
  const n = parseInt(h, 16);
  return [3, 2, 1, 0].map((b) => (n >> b) & 1);
});

const ACCENT = 0xffb347;
const CARRIER = 0x9fd4ff;

// --- small helpers -------------------------------------------------------------------
const ease = (x) => smooth(clamp01(x));
const between = (u, a, b) => clamp01((u - a) / (b - a));

function canvasTex(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function strutGeo(a, b, r, seg = 10) {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, false);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

function boxGeo(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function ledMat(color, intensity = 0) {
  return new THREE.MeshStandardMaterial({
    color: 0x101215,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 0.35,
  });
}

// Banded additive cone: apex at the source, rings travel outward. `gate`
// mode dims each ring by the bit the tag was sending when that ring left it.
function waveCone(color, bitsTex) {
  const geo = new THREE.CylinderGeometry(0.015, 1, 1, 72, 1, true);
  geo.translate(0, -0.5, 0); // apex y=0 → base y=−1
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uLen: { value: 1 },
      uLambda: { value: LAMBDA },
      uPhase: { value: 0 },
      uFront: { value: 1e4 },
      uGain: { value: 0 },
      uGate: { value: 0 },
      uBitT: { value: 0 },
      uSpeed: { value: 1 },
      uWin0: { value: 0 },
      uWin1: { value: 1 },
      uBits: { value: bitsTex },
      uTail: { value: 0.9 },
    },
    vertexShader: /* glsl */ `
      uniform float uLen;
      varying float vS;
      varying float vAlong;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vAlong = -position.y;
        vS = vAlong * uLen;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uLen, uLambda, uPhase, uFront, uGain, uGate, uBitT, uSpeed, uWin0, uWin1, uTail;
      uniform sampler2D uBits;
      varying float vS;
      varying float vAlong;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float k = vS / uLambda - uPhase;
        float ring = pow(0.5 + 0.5 * cos(6.2831853 * k), 10.0);
        float fade = smoothstep(0.0, 0.05, vAlong) * (1.0 - smoothstep(uTail, 1.0, vAlong));
        float front = 1.0 - smoothstep(uFront - 0.3, uFront, vS);
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float rim = 0.3 + 0.7 * pow(1.0 - facing, 1.6);
        float gate = 1.0;
        if (uGate > 0.5) {
          float f = fract(uBitT - vS / uSpeed);
          float b = (f - uWin0) / (uWin1 - uWin0);
          if (b < 0.0 || b >= 1.0) {
            gate = 0.14;
          } else {
            float bit = texture2D(uBits, vec2((floor(b * 96.0) + 0.5) / 96.0, 0.5)).r;
            gate = mix(0.1, 1.0, bit);
          }
        }
        float a = (ring * 0.9 + 0.05) * fade * front * rim * gate * uGain;
        gl_FragColor = vec4(uColor, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  return mesh;
}

function placeCone(mesh, apex, tip, radius) {
  const d = new THREE.Vector3().subVectors(tip, apex);
  const len = d.length();
  mesh.position.copy(apex);
  mesh.quaternion.setFromUnitVectors(V(0, -1, 0), d.normalize());
  mesh.scale.set(radius, len, radius);
  mesh.material.uniforms.uLen.value = len;
}

// --- textures ------------------------------------------------------------------------------
function tagFaceTexture() {
  return canvasTex(1064, 504, (g, w, h) => {
    g.fillStyle = '#f6f5f1';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1d2a44';
    g.fillRect(0, 0, w, 64);
    g.fillStyle = '#ffffff';
    g.font = '700 40px "Segoe UI", Arial, sans-serif';
    g.textBaseline = 'middle';
    g.fillText('RFID TOLL TAG', 36, 33);
    g.fillStyle = '#1d2a44';
    g.font = '600 30px "Segoe UI", Arial, sans-serif';
    g.fillText('Vehicle class  VC4', 36, 128);
    g.font = '500 26px Consolas, "Courier New", monospace';
    g.fillText('Tag ID', 36, 196);
    g.font = '600 30px Consolas, "Courier New", monospace';
    g.fillText('3416 1FA8 2032', 36, 240);
    g.fillText('9C4D 0015 A27E', 36, 282);
    g.font = '500 22px "Segoe UI", Arial, sans-serif';
    g.fillStyle = '#5b6372';
    g.fillText('Fix inside windshield, behind mirror.', 36, 356);
    g.fillText('Tag stops working if removed.', 36, 388);
    // pseudo 2D code block
    const x0 = 700;
    const y0 = 110;
    const n = 21;
    const s = 14;
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    g.fillStyle = '#ffffff';
    g.fillRect(x0 - 14, y0 - 14, n * s + 28, n * s + 28);
    g.fillStyle = '#111317';
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const finder = (a, b) => i >= a && i < a + 7 && j >= b && j < b + 7;
        let on;
        if (finder(0, 0) || finder(n - 7, 0) || finder(0, n - 7)) {
          const li = i < 7 ? i : i - (n - 7);
          const lj = j < 7 ? j : j - (n - 7);
          const r = Math.max(Math.abs(li - 3), Math.abs(lj - 3));
          on = r !== 2;
        } else on = rnd() < 0.48;
        if (on) g.fillRect(x0 + i * s, y0 + j * s, s, s);
      }
    }
    g.fillStyle = '#ffb347';
    g.fillRect(0, h - 40, w, 40);
  });
}

function adhesiveTexture() {
  return canvasTex(1064, 504, (g, w, h) => {
    g.fillStyle = 'rgba(235,240,244,0.42)';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(28,32,40,0.95)';
    g.lineWidth = 7;
    for (let y = 40; y < h - 20; y += 56) {
      for (let x = 30 + ((y / 56) % 2) * 40; x < w - 40; x += 80) {
        g.beginPath();
        g.arc(x + 20, y, 18, Math.PI * 0.15, Math.PI * 0.85);
        g.stroke();
      }
    }
    g.strokeStyle = 'rgba(70,78,90,0.6)';
    g.lineWidth = 6;
    g.strokeRect(10, 10, w - 20, h - 20);
  });
}

function stripeTexture(a, b, n = 8, diag = true) {
  return canvasTex(512, 32, (g, w, h) => {
    g.fillStyle = a;
    g.fillRect(0, 0, w, h);
    g.fillStyle = b;
    const p = w / n;
    for (let i = 0; i < n; i += 1) {
      if (i % 2) continue;
      g.beginPath();
      const s = diag ? 14 : 0;
      g.moveTo(i * p, h);
      g.lineTo(i * p + s, 0);
      g.lineTo((i + 1) * p + s, 0);
      g.lineTo((i + 1) * p, h);
      g.fill();
    }
  });
}

function signTexture(text) {
  return canvasTex(880, 220, (g, w, h) => {
    g.fillStyle = '#0d6b3a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#f2f2ee';
    g.lineWidth = 8;
    g.strokeRect(12, 12, w - 24, h - 24);
    g.fillStyle = '#f2f2ee';
    g.font = '700 92px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2 - 40, h / 2 + 4);
    // down arrow
    g.beginPath();
    g.moveTo(w - 110, 60);
    g.lineTo(w - 70, 60);
    g.lineTo(w - 70, 120);
    g.lineTo(w - 50, 120);
    g.lineTo(w - 90, 170);
    g.lineTo(w - 130, 120);
    g.lineTo(w - 110, 120);
    g.closePath();
    g.fill();
  });
}

function plateTexture(text) {
  return canvasTex(520, 124, (g, w, h) => {
    g.fillStyle = '#f4f4f0';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1a1a1a';
    g.lineWidth = 6;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#121212';
    g.font = '700 76px "Arial Narrow", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  });
}

const LIST_ROWS = [
  ['3416 0A11 7C20 51E0', 'LOW BALANCE'],
  ['3416 1F02 9B4E 07A3', 'BLACKLISTED'],
  ['3416 2C9D 0310 E4F1', 'HOTLIST'],
  ['3416 1FA8 1177 3B02', 'LOW BALANCE'],
  ['3416 3E50 66C1 A9D8', 'BLACKLISTED'],
  ['3416 4B17 2D09 C0FF', 'CLOSED'],
  ['3416 5A02 88E3 1D47', 'LOW BALANCE'],
  ['3416 7710 4F2A 9E06', 'BLACKLISTED'],
];

function displayTexture() {
  return canvasTex(1000, 680, (g, w, h) => {
    g.fillStyle = '#0b1118';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#16314a';
    g.fillRect(0, 0, w, 64);
    g.fillStyle = '#e8eef5';
    g.font = '700 36px "Segoe UI", Arial, sans-serif';
    g.textBaseline = 'middle';
    g.fillText('LANE 1 · TAG CHECK', 28, 33);
    g.font = '500 24px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'right';
    g.fillText('blocklist synced every 10 min', w - 28, 33);
    g.textAlign = 'left';
    g.fillStyle = '#ffcf8a';
    g.font = '600 30px Consolas, "Courier New", monospace';
    g.fillText('READ  3416 1FA8 2032 9C4D', 28, 112);
    g.fillStyle = '#6f8094';
    g.font = '500 22px "Segoe UI", Arial, sans-serif';
    g.fillText('TAG ID', 28, 160);
    g.fillText('STATUS', 700, 160);
    g.font = '500 28px Consolas, "Courier New", monospace';
    LIST_ROWS.forEach(([id, why], k) => {
      const y = 196 + k * 50;
      g.fillStyle = k % 2 ? '#0f1822' : '#121d29';
      g.fillRect(20, y - 22, w - 40, 46);
      g.fillStyle = '#c9d3de';
      g.fillText(id, 28, y);
      g.fillStyle = why === 'LOW BALANCE' ? '#e6b45a' : '#e26a5c';
      g.fillText(why, 700, y);
    });
  });
}

function resultTexture() {
  return canvasTex(1000, 80, (g, w, h) => {
    g.fillStyle = '#1f9d55';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    g.font = '700 40px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('✓  NOT ON LIST — OPEN', w / 2, h / 2 + 2);
  });
}

function ventTexture() {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#202328';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#0b0c0e';
    for (let y = 6; y < h; y += 10) {
      for (let x = 6 + ((y / 10) % 2) * 5; x < w - 4; x += 10) {
        g.beginPath();
        g.arc(x, y, 3, 0, TAU);
        g.fill();
      }
    }
  });
}

// --- the tag antenna (insert-local, metres at ×SI) -------------------------------------------
// A UHF windshield inlay: a T-match loop around the chip strap, two meandered
// dipole arms, and end loading plates. Returns the polylines so current dots
// can ride them.
function antennaPaths() {
  const arms = [];
  for (const s of [1, -1]) {
    const pts = [[0.14 * s, 0.07]];
    let x = 0.18;
    pts.push([x * s, 0.07]);
    let up = true;
    pts.push([x * s, 0.13]);
    while (x < 0.5) {
      const nx = x + 0.046;
      const y = up ? 0.13 : -0.11;
      pts.push([nx * s, y]);
      const y2 = up ? -0.11 : 0.13;
      pts.push([nx * s, y2]);
      x = nx;
      up = !up;
    }
    pts.push([0.54 * s, pts[pts.length - 1][1]]);
    arms.push(pts);
  }
  return arms;
}

// --- main build ---------------------------------------------------------------------
export function buildFastag({ scene }) {
  const group = new THREE.Group();
  scene.add(group);
  const labels = calloutSets(['exterior', 'tag', 'power', 'reply', 'list', 'bank', 'mlff']);

  // --- materials ---------------------------------------------------------------------
  const galv = materials.paintedMetal(0x8f979f);
  galv.roughness = 0.62;
  galv.clearcoat = 0;
  const concrete = new THREE.MeshStandardMaterial({ color: 0x8a8a86, roughness: 0.92 });
  const cream = materials.paintedMetal(0xe7e3d8);
  cream.roughness = 0.5;
  cream.clearcoat = 0.15;
  const darkGlass = new THREE.MeshPhysicalMaterial({
    color: 0x14202b,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 0.6,
  });
  const graphite = materials.polymer(0x1c1f24);
  graphite.roughness = 0.5;
  const radome = materials.polymer(0xdedbd3);
  radome.roughness = 0.55;
  const yellow = materials.paintedMetal(0xe0b028);
  yellow.roughness = 0.45;
  yellow.clearcoat = 0.2;

  // --- road ----------------------------------------------------------------------------
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.9, metalness: 0 });
  const roadFadeMat = roadMat.clone();
  roadFadeMat.vertexColors = true;
  roadFadeMat.transparent = true;
  const fadeAt = (z) =>
    smooth(Math.min(clamp01((R_NEAR - z) / R_FADE), clamp01((z - R_FAR) / R_FADE)));
  const roadMain = roadStrip(R_NEAR - R_FADE, R_FAR + R_FADE, 4, () => 1, roadMat);
  const roadNear = roadStrip(R_NEAR, R_NEAR - R_FADE, 30, fadeAt, roadFadeMat);
  const roadFar = roadStrip(R_FAR + R_FADE, R_FAR, 30, fadeAt, roadFadeMat);
  roadNear.renderOrder = roadFar.renderOrder = -1;
  for (const m of [roadMain, roadNear, roadFar]) {
    m.position.y = 0.003;
    m.userData.noOcclude = true;
    group.add(m);
  }

  // --- gantry ---------------------------------------------------------------------------
  const gantry = new THREE.Group();
  group.add(gantry);
  const XL = -6.95;
  const XR = 6.0;
  {
    const geos = [];
    const yb = BEAM_Y;
    const yt = BEAM_Y + 0.6;
    const zs = [-0.3, 0.3];
    for (const z of zs) {
      geos.push(strutGeo(V(XL, yb, z), V(XR, yb, z), 0.055));
      geos.push(strutGeo(V(XL, yt, z), V(XR, yt, z), 0.055));
    }
    const n = 17;
    for (let i = 0; i <= n; i++) {
      const x = XL + ((XR - XL) * i) / n;
      for (const z of zs) geos.push(strutGeo(V(x, yb, z), V(x, yt, z), 0.03, 8));
      geos.push(strutGeo(V(x, yb, -0.3), V(x, yb, 0.3), 0.025, 8));
      geos.push(strutGeo(V(x, yt, -0.3), V(x, yt, 0.3), 0.025, 8));
      if (i < n) {
        const x2 = XL + ((XR - XL) * (i + 1)) / n;
        for (const z of zs) {
          const up = i % 2 === 0;
          geos.push(strutGeo(V(x, up ? yb : yt, z), V(x2, up ? yt : yb, z), 0.024, 8));
        }
      }
    }
    const truss = new THREE.Mesh(mergeGeometries(geos), galv);
    truss.castShadow = true;
    gantry.add(truss);
    for (const x of [XL, XR]) {
      const post = beveledBox(0.4, yt + 0.25, 0.4, galv, 0.04);
      post.position.set(x, (yt + 0.25) / 2, 0);
      const plate = beveledBox(0.7, 0.05, 0.7, galv, 0.01);
      plate.position.set(x, 0.38, 0);
      const footing = beveledBox(1.0, 0.36, 1.0, concrete, 0.04);
      footing.position.set(x, 0.18, 0);
      const cap = beveledBox(0.5, 0.05, 0.5, galv, 0.01);
      cap.position.set(x, yt + 0.27, 0);
      gantry.add(post, plate, footing, cap);
      for (const dx of [-0.24, 0.24]) {
        for (const dz of [-0.24, 0.24]) {
          const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 8), materials.darkMetal());
          bolt.position.set(x + dx, 0.43, dz);
          gantry.add(bolt);
        }
      }
    }
    // lane signs on the upstream face
    LANES.forEach((lx, i) => {
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(2.4, 0.6),
        new THREE.MeshStandardMaterial({ map: signTexture(i === 0 ? 'FASTag LANE' : 'FASTag ONLY'), roughness: 0.6 }),
      );
      sign.position.set(lx, BEAM_Y + 0.3, 0.37);
      const back = beveledBox(2.46, 0.66, 0.05, galv, 0.01);
      back.position.set(lx, BEAM_Y + 0.3, 0.34);
      gantry.add(back, sign);
    });
  }

  // readers (one per lane) — radome tilted toward approaching traffic
  const readers = [];
  const readerLeds = [];
  const tilt = Math.atan2(READER_Y - TAG_W.y, TAG_W.z - READER_Z);
  for (const lx of LANES) {
    const r = new THREE.Group();
    r.position.set(lx, READER_Y, READER_Z);
    const bracket = beveledBox(0.06, BEAM_Y - READER_Y, 0.06, galv, 0.01);
    bracket.position.set(0, (BEAM_Y - READER_Y) / 2, -0.12);
    r.add(bracket);
    const head = new THREE.Group();
    head.rotation.x = tilt;
    const body = beveledBox(0.52, 0.52, 0.1, radome, 0.03);
    head.add(body);
    const backbox = beveledBox(0.4, 0.4, 0.06, graphite, 0.015);
    backbox.position.z = -0.07;
    head.add(backbox);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, 0.02), ledMat(0x38ff7a, 0));
    led.position.set(0.17, -0.235, 0.05);
    head.add(led);
    r.add(head);
    gantry.add(r);
    readers.push(r);
    readerLeds.push(led.material);
  }
  // readers' face centre (world), for the cones
  const readerFace = (lx) => V(lx, READER_Y - Math.sin(tilt) * 0.06, READER_Z + Math.cos(tilt) * 0.06);

  // ANPR cameras (one per lane), aimed at the front plate ~12 m upstream
  const anprRings = [];
  const anprCams = [];
  for (const lx of LANES) {
    const cam = new THREE.Group();
    cam.position.set(lx + 1.1, BEAM_Y - 0.2, 0.32);
    cam.lookAt(V(lx, 0.35, 12));
    const body = beveledBox(0.16, 0.16, 0.44, materials.polymer(0x2b2f35), 0.03);
    cam.add(body);
    const hood = beveledBox(0.2, 0.025, 0.5, materials.polymer(0x2b2f35), 0.01);
    hood.position.set(0, 0.095, 0.04);
    cam.add(hood);
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.02, 28),
      new THREE.MeshPhysicalMaterial({ color: 0x05070a, roughness: 0.05, clearcoat: 1, iridescence: 0.4 }),
    );
    lens.rotation.x = Math.PI / 2;
    lens.position.z = 0.225;
    cam.add(lens);
    const ringMat = ledMat(0xff5a3c, 0.15);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.01, 8, 28), ringMat);
    ring.position.z = 0.226;
    cam.add(ring);
    const mount = beveledBox(0.05, 0.22, 0.05, galv, 0.01);
    mount.position.set(0, 0.18, -0.12);
    cam.add(mount);
    gantry.add(cam);
    anprRings.push(ringMat);
    anprCams.push(cam);
  }

  // --- plaza: island, booth, display, barrier ---------------------------------------------
  const plaza = new THREE.Group();
  group.add(plaza);
  {
    const kerbMat = new THREE.MeshStandardMaterial({
      map: stripeTexture('#e2b62a', '#16171a', 20, false),
      roughness: 0.7,
    });
    kerbMat.map.wrapS = THREE.RepeatWrapping;
    const islandLen = 11.4;
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, islandLen), kerbMat);
    kerb.position.set(ISLAND_X, 0.09, -7.9);
    const top = beveledBox(1.62, 0.04, islandLen - 0.08, concrete, 0.01);
    top.position.set(ISLAND_X, 0.19, -7.9);
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.18, 32, 1, false, 0, Math.PI), kerbMat);
    nose.position.set(ISLAND_X, 0.09, -7.9 + islandLen / 2);
    nose.rotation.y = -Math.PI / 2;
    plaza.add(kerb, top, nose);
  }
  // booth
  {
    const b = new THREE.Group();
    b.position.set(ISLAND_X, 0.21, BOOTH_Z);
    const base = beveledBox(1.46, 0.14, 2.6, concrete, 0.02);
    base.position.y = 0.07;
    const cabin = beveledBox(1.3, 2.25, 2.4, cream, 0.05);
    cabin.position.y = 0.14 + 1.125;
    const winL = beveledBox(0.03, 0.95, 1.9, darkGlass, 0.01);
    winL.position.set(-0.66, 1.55, 0);
    const winF = beveledBox(0.9, 0.95, 0.03, darkGlass, 0.01);
    winF.position.set(0, 1.55, 1.21);
    const winB = winF.clone();
    winB.position.z = -1.21;
    const sill = beveledBox(0.16, 0.04, 1.9, materials.brushedSteel(), 0.01);
    sill.position.set(-0.72, 1.06, 0);
    const roof = beveledBox(1.8, 0.16, 3.0, cream, 0.04);
    roof.position.y = 2.47;
    const fascia = beveledBox(1.82, 0.08, 3.02, materials.paintedMetal(0x1d2a44), 0.02);
    fascia.position.y = 2.36;
    b.add(base, cabin, winL, winF, winB, sill, roof, fascia);
    plaza.add(b);
  }
  // lane signal (red / green) on a mast at the booth's upstream corner
  const sigRed = ledMat(0xff2a1e, 1.4);
  const sigGreen = ledMat(0x2aff6a, 0);
  {
    const mast = beveledBox(0.08, 2.4, 0.08, galv, 0.01);
    mast.position.set(ISLAND_X - 0.55, 0.21 + 1.2, BOOTH_Z + 1.7);
    const head = beveledBox(0.26, 0.5, 0.18, graphite, 0.03);
    head.position.set(ISLAND_X - 0.55, 2.55, BOOTH_Z + 1.7);
    plaza.add(mast, head);
    for (const [m, dy] of [
      [sigRed, 0.11],
      [sigGreen, -0.11],
    ]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 24), m);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(ISLAND_X - 0.55, 2.55 + dy, BOOTH_Z + 1.8);
      plaza.add(lamp);
    }
  }
  // lane display + controller cabinet
  const display = new THREE.Group();
  display.position.copy(DISPLAY_POS);
  display.rotation.y = 0.45;
  display.scale.setScalar(1.5); // a lane-side customer display board
  const scanBar = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.05), glowMat(ACCENT, 0));
  const resultMat = new THREE.MeshBasicMaterial({
    map: resultTexture(),
    transparent: true,
    opacity: 0,
    toneMapped: false,
    depthWrite: false,
  });
  const resultBand = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.078), resultMat);
  {
    const cab = beveledBox(0.6, 1.3, 0.45, materials.paintedMetal(0x6c737b), 0.03);
    cab.position.set(DISPLAY_POS.x, 0.21 + 0.65, DISPLAY_POS.z - 0.08);
    cab.rotation.y = 0.45;
    const vent = beveledBox(0.4, 0.3, 0.01, graphite, 0.005);
    vent.position.set(0, -0.25, 0.23);
    cab.add(vent);
    plaza.add(cab);
    const pole = beveledBox(0.08, 0.4, 0.08, galv, 0.01);
    pole.position.set(0, -0.56, 0);
    const bezel = beveledBox(1.1, 0.78, 0.07, graphite, 0.025);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.68),
      new THREE.MeshBasicMaterial({ map: displayTexture(), color: 0xd8d8d8, toneMapped: false }),
    );
    screen.position.z = 0.036;
    scanBar.position.z = 0.038;
    resultBand.position.set(0, -0.29, 0.039);
    display.add(pole, bezel, screen, scanBar, resultBand);
    noAO(scanBar);
    noAO(resultBand);
    plaza.add(display);
  }
  // boom barrier
  const boomPivot = new THREE.Group();
  {
    const housing = beveledBox(0.36, 1.0, 0.36, yellow, 0.04);
    housing.position.set(ISLAND_X - 0.45, 0.21 + 0.5, BARRIER_Z);
    const cap = beveledBox(0.4, 0.06, 0.4, graphite, 0.02);
    cap.position.set(ISLAND_X - 0.45, 1.24, BARRIER_Z);
    plaza.add(housing, cap);
    boomPivot.position.set(ISLAND_X - 0.66, 1.0, BARRIER_Z);
    const armMat = new THREE.MeshStandardMaterial({ map: stripeTexture('#f3f1ea', '#c8241c', 10, true), roughness: 0.45 });
    const armGeo = new THREE.BoxGeometry(3.85, 0.1, 0.06);
    armGeo.translate(-1.925, 0, 0);
    const arm = new THREE.Mesh(armGeo, armMat);
    arm.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 24), graphite);
    hub.rotation.x = Math.PI / 2;
    const tipLamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), ledMat(0xff2a1e, 0.9));
    tipLamp.position.set(-3.7, 0.07, 0);
    boomPivot.add(arm, hub, tipLamp);
    plaza.add(boomPivot);
  }

  // --- cars ------------------------------------------------------------------------------
  const tagFaceTex = tagFaceTexture();
  function makeCar(paintColor, plate) {
    const kit = buildCar({ paintColor, interior: true });
    kit.root.scale.x = -1; // right-hand drive (India)
    const holder = new THREE.Group();
    holder.add(kit.root);
    // rear-view mirror + the tag in front of it, on the glass
    const blackPoly = materials.polymer(0x16181b);
    const mirror = beveledBox(0.25, 0.07, 0.035, blackPoly, 0.015);
    mirror.position.set(0, 1.22, -0.16);
    mirror.rotation.x = -0.25;
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 8), blackPoly);
    stalk.position.set(0, 1.31, -0.14);
    const tagMat = new THREE.MeshStandardMaterial({ map: tagFaceTex, roughness: 0.6, side: THREE.DoubleSide });
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.095, 0.045), tagMat);
    tag.position.copy(TAG_LOCAL);
    tag.quaternion.setFromUnitVectors(V(0, 0, 1), GLASS_N);
    holder.add(mirror, stalk, tag);
    // number plates (outside the mirrored root so the text reads)
    const plates = [];
    const pTex = plateTexture(plate);
    for (const front of [true, false]) {
      const pm = new THREE.MeshStandardMaterial({
        map: pTex,
        emissive: 0xffffff,
        emissiveMap: pTex,
        emissiveIntensity: 0,
        roughness: 0.4,
      });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.12), pm);
      if (front) {
        p.position.set(0, 0.34, surfaceZ(0.27, true) - 0.035);
        p.rotation.y = Math.PI;
      } else {
        p.position.set(0, 0.6, surfaceZ(0.27, false) + 0.03);
      }
      holder.add(p);
      plates.push(pm);
    }
    // collect every material once, for fading at the ends of the run
    const mats = new Map();
    holder.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!mats.has(m)) {
          mats.set(m, { m, baseO: m.opacity ?? 1, baseT: m.transparent, baseCC: m.clearcoat });
        }
      }
    });
    group.add(holder);
    return { kit, holder, tag, plates, mats: [...mats.values()], fade: 1 };
  }
  function setFade(car, a) {
    a = clamp01(a);
    car.holder.visible = a > 0.003;
    if (Math.abs(a - car.fade) < 1e-4) return;
    car.fade = a;
    const t = a < 0.999;
    for (const e of car.mats) {
      const want = e.baseT || t;
      if (e.m.transparent !== want) {
        e.m.transparent = want;
        e.m.needsUpdate = true;
      }
      e.m.opacity = e.baseO * a;
      if (e.baseCC !== undefined) e.m.clearcoat = e.baseCC * a;
    }
  }
  function poseCar(car, x, z, dist) {
    car.holder.position.set(x, 0, z);
    const ang = -dist / TYRE_R;
    for (const s of car.kit.spins) s.rotation.x = ang;
  }
  const runFade = (z) => smooth(clamp01((z - Z_OUT) / 5.5)) * smooth(clamp01((Z_IN - z) / 4.5));

  const ego = makeCar(0x7d1a1f, 'MH 12 FT 4807');
  const convoyDefs = [
    [0xcfd2d5, 'KA 05 MN 2231'],
    [0x4b5058, 'DL 3C BV 9014'],
    [0x2a4c78, 'GJ 01 RK 6650'],
    [0xa9afb7, 'TN 09 AZ 1178'],
    [0x17191c, 'MH 04 JS 3302'],
    [0x6e5434, 'RJ 14 CP 7425'],
  ];
  const convoy = convoyDefs.map(([c, p], i) => {
    const car = makeCar(c, p);
    car.lane = LANES[i % 2];
    car.phase = Math.floor(i / 2) / 3 + (i % 2 ? 0.108 : 0.07);
    return car;
  });

  // plaza run: 37 wheel turns with a slow-down through the lane
  const plazaRun = profileTable((u) => 1 - 0.66 * Math.exp(-(((u - 0.5) / 0.17) ** 2)), 37);
  const plazaDist = (u) => plazaRun.at(u) * TYRE_R;
  const plazaZ = (u) => Z_IN - plazaDist(u);
  const uAtZ = (z) => {
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 40; k++) {
      const m = (lo + hi) / 2;
      if (plazaZ(m) > z) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  };
  const U_IN = uAtZ(ZONE_HI - TAG_LOCAL.z);
  const U_READ = uAtZ(7.6);
  const U_LIFT0 = U_READ + 0.012;
  const U_LIFT1 = U_LIFT0 + 0.075;
  const U_FRONT = uAtZ(BARRIER_Z + HALF_L);
  const U_DOWN0 = uAtZ(BARRIER_Z - HALF_L - 1.2);
  const U_DOWN1 = U_DOWN0 + 0.075;

  // --- the magnified tag insert -------------------------------------------------------------
  const insert = new THREE.Group();
  insert.position.copy(INSERT_POS);
  insert.lookAt(INSERT_FACE);
  insert.scale.setScalar(MAG);
  group.add(insert);
  const TW = 0.095 * SI;
  const TH = 0.045 * SI;
  const faceLayer = new THREE.Group();
  const inlayLayer = new THREE.Group();
  const adhLayer = new THREE.Group();
  insert.add(faceLayer, inlayLayer, adhLayer);
  {
    const faceMat = new THREE.MeshStandardMaterial({ map: tagFaceTex, roughness: 0.55 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(TW, TH), faceMat);
    const backing = beveledBox(TW, TH, 0.008, materials.polymer(0xf1efe9), 0.003);
    backing.position.z = -0.0045;
    faceLayer.add(backing, face);

    const adhMat = new THREE.MeshStandardMaterial({
      map: adhesiveTexture(),
      transparent: true,
      depthWrite: false,
      roughness: 0.3,
      side: THREE.DoubleSide,
    });
    const adh = new THREE.Mesh(new THREE.PlaneGeometry(TW, TH), adhMat);
    adhLayer.add(adh);
  }
  // inlay: PET film + aluminium antenna + chip strap
  const antennaMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4d9de,
    metalness: 1,
    roughness: 0.28,
    emissive: ACCENT,
    emissiveIntensity: 0,
  });
  const dieMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c0d10,
    roughness: 0.15,
    clearcoat: 1,
    emissive: ACCENT,
    emissiveIntensity: 0,
  });
  const armCurves = [];
  {
    const film = new THREE.Mesh(
      new THREE.PlaneGeometry(TW * 0.97, 0.42),
      new THREE.MeshStandardMaterial({
        color: 0xcfe2e6,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        roughness: 0.15,
        side: THREE.DoubleSide,
      }),
    );
    film.position.z = -0.004;
    inlayLayer.add(film);
    const w = 0.022;
    const T = 0.004;
    const geos = [];
    const seg = (a, b) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) + w;
      const horiz = Math.abs(dx) > Math.abs(dy);
      geos.push(boxGeo(horiz ? len : w, horiz ? w : len, T, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0));
    };
    // T-match loop around the strap
    const loop = [
      [-0.14, 0.07],
      [0.14, 0.07],
      [0.14, -0.05],
      [0.035, -0.05],
    ];
    for (let i = 0; i < loop.length - 1; i++) seg(loop[i], loop[i + 1]);
    seg([-0.14, 0.07], [-0.14, -0.05]);
    seg([-0.14, -0.05], [-0.035, -0.05]);
    for (const pts of antennaPaths()) {
      for (let i = 0; i < pts.length - 1; i++) seg(pts[i], pts[i + 1]);
      const end = pts[pts.length - 1];
      const s = Math.sign(end[0]);
      geos.push(boxGeo(0.08, 0.27, T, end[0] + s * 0.04, 0.01, 0));
      armCurves.push(
        new THREE.CatmullRomCurve3(
          pts.map(([x, y]) => V(x, y, 0.004)),
          false,
          'catmullrom',
          0,
        ),
      );
    }
    const antenna = new THREE.Mesh(mergeGeometries(geos), antennaMat);
    inlayLayer.add(antenna);
    const strap = beveledBox(0.11, 0.05, 0.006, materials.aluminum(0xc58f5a), 0.002);
    strap.position.set(0, -0.05, 0.003);
    const die = beveledBox(0.04, 0.04, 0.014, dieMat, 0.004);
    die.position.set(0, -0.05, 0.011);
    inlayLayer.add(strap, die);
    inlayLayer.userData.die = die;
  }
  // RF current dots on the arms (oscillating — it is AC)
  const currentDots = [];
  {
    const dotGeo = new THREE.SphereGeometry(0.011, 10, 8);
    for (const curve of armCurves) {
      for (let i = 0; i < 10; i++) {
        const d = new THREE.Mesh(dotGeo, glowMat(ACCENT, 0));
        d.userData = { curve, s0: (i + 0.5) / 10 };
        inlayLayer.add(d);
        noAO(d);
        currentDots.push(d);
      }
    }
  }
  // 96-cell bit grid (shown in the reply step, below the inlay)
  const gridGroup = new THREE.Group();
  insert.add(gridGroup);
  const grid = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.042, 0.042, 0.01),
    new THREE.MeshBasicMaterial({ toneMapped: false }),
    96,
  );
  {
    const m = new THREE.Matrix4();
    for (let k = 0; k < 96; k++) {
      const row = Math.floor(k / 24);
      const col = k % 24;
      m.makeTranslation(-0.621 + col * 0.054, 0.08 - row * 0.054, 0);
      grid.setMatrixAt(k, m);
      grid.setColorAt(k, new THREE.Color(0x22252a));
    }
    const plate = beveledBox(1.36, 0.27, 0.012, graphite, 0.006);
    plate.position.set(0, -0.001, -0.012);
    gridGroup.add(plate, grid);
  }
  const C_UNSENT = new THREE.Color(0x24272c);
  const C_ZERO = new THREE.Color(0x56606c);
  const C_ONE = new THREE.Color(ACCENT);
  const tmpC = new THREE.Color();

  // leader from the real tag on the glass to the insert
  insert.updateMatrixWorld(true);
  // lands on the inlay film's lower corner (the layer that stays put)
  const leaderEnd = [V(-TW * 0.485, -0.21, 0), V(TW * 0.485, -0.21, 0)]
    .map((c) => c.applyMatrix4(insert.matrixWorld))
    .sort((a, b) => a.distanceTo(TAG_W) - b.distanceTo(TAG_W))[0];
  const leader = new THREE.Mesh(strutGeo(TAG_W, leaderEnd, 0.006, 6), glowMat(0xffffff, 0.5));
  const tagRing = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.085, 32), glowMat(ACCENT, 0.9));
  tagRing.position.copy(TAG_W).addScaledVector(GLASS_N, 0.02);
  tagRing.quaternion.setFromUnitVectors(V(0, 0, 1), GLASS_N);
  group.add(leader, tagRing);
  noAO(leader);
  noAO(tagRing);

  // --- radio: carrier + reply cones ------------------------------------------------------------
  const bitsData = new Uint8Array(96 * 4);
  BITS.forEach((b, k) => {
    bitsData[k * 4] = b * 255;
    bitsData[k * 4 + 3] = 255;
  });
  const bitsTex = new THREE.DataTexture(bitsData, 96, 1, THREE.RGBAFormat);
  bitsTex.magFilter = bitsTex.minFilter = THREE.NearestFilter;
  bitsTex.needsUpdate = true;

  const carriers = LANES.map((lx) => {
    const c = waveCone(CARRIER, bitsTex);
    const apex = readerFace(lx);
    const dir = V(0, TAG_W.y - apex.y, TAG_W.z - apex.z).normalize();
    const tip = apex.clone().addScaledVector(dir, apex.y / -dir.y); // to the road
    placeCone(c, apex, tip, 2.1);
    group.add(c);
    return c;
  });
  const CARRIER_TAG_S = readerFace(0).distanceTo(TAG_W);
  const reply = waveCone(ACCENT, bitsTex);
  {
    const target = readerFace(0);
    const dir = new THREE.Vector3().subVectors(target, TAG_W);
    const tip = TAG_W.clone().addScaledVector(dir, (dir.length() - 0.12) / dir.length());
    placeCone(reply, TAG_W, tip, 0.75);
    reply.material.uniforms.uGate.value = 1;
    reply.material.uniforms.uTail.value = 0.97;
    group.add(reply);
  }
  for (const c of [...carriers, reply]) noAO(c);
  const WAVE_LAP = 68 * LAMBDA; // metres a wavefront travels per lap
  const replyMid = new THREE.Object3D();
  replyMid.position.lerpVectors(TAG_W, readerFace(0), 0.55);
  group.add(replyMid);
  const BIT_W0 = 0.04;
  const BIT_W1 = 0.5;
  reply.material.uniforms.uSpeed.value = WAVE_LAP;
  reply.material.uniforms.uWin0.value = BIT_W0;
  reply.material.uniforms.uWin1.value = BIT_W1;
  const U_ARRIVE = BIT_W1 + CARRIER_TAG_S / WAVE_LAP;

  // --- read ticks (MLFF) ---------------------------------------------------------------------------
  const NT = 60;
  const ticks = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.3, 0.006, 0.045),
    glowMat(0xffffff, 0.95),
    NT * LANES.length,
  );
  {
    const m = new THREE.Matrix4();
    LANES.forEach((lx, li) => {
      for (let i = 0; i < NT; i++) {
        m.makeTranslation(lx, 0.012, ZONE_LO + (i + 0.5) * ((ZONE_HI - ZONE_LO) / NT));
        ticks.setMatrixAt(li * NT + i, m);
        ticks.setColorAt(li * NT + i, new THREE.Color(0));
      }
    });
    ticks.frustumCulled = false;
    group.add(ticks);
    noAO(ticks);
  }
  const zoneAnchor = new THREE.Object3D();
  // in the left lane's beam, 2.4 m up over the comb — cars can't cover it
  zoneAnchor.position.set(LANES[1], 2.4, 5.0);
  group.add(zoneAnchor);

  // --- the bank chain (racks + cable + packets) ---------------------------------------------------
  const net = new THREE.Group();
  group.add(net);
  const rackLeds = [];
  const vent = ventTexture();
  NODES.forEach((p, i) => {
    const rack = new THREE.Group();
    rack.position.copy(p);
    const plinth = beveledBox(1.25, 0.12, 1.45, materials.paintedMetal(0x1b1d21), 0.03);
    plinth.position.y = 0.06;
    const body = beveledBox(0.78, 2.0, 1.0, graphite, 0.04);
    body.position.y = 0.12 + 1.0;
    const door = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 1.8),
      new THREE.MeshStandardMaterial({ map: vent, roughness: 0.6, metalness: 0.3 }),
    );
    door.rotation.y = Math.PI / 2;
    door.position.set(0.392, 1.12, 0);
    const lm = ledMat(i === 3 ? 0x2aff6a : ACCENT, 0.25);
    for (let k = 0; k < 12; k++) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.035, 0.12), lm);
      led.position.set(0.4, 0.4 + k * 0.13, 0.36);
      rack.add(led);
    }
    rack.add(plinth, body, door);
    net.add(rack);
    rackLeds.push(lm);
    rack.userData.top = new THREE.Object3D();
    rack.userData.top.position.set(0, 2.2, 0);
    rack.add(rack.userData.top);
  });
  const hops = [BOOTH_PORT, ...NODES].map((p) => V(p.x, 0.05, p.z));
  const cableGlowMats = [];
  for (let i = 0; i < hops.length - 1; i++) {
    const cable = new THREE.Mesh(strutGeo(hops[i], hops[i + 1], 0.035, 10), materials.rubber(0x15161a));
    const gm = glowMat(ACCENT, 0.12);
    const glow = new THREE.Mesh(strutGeo(V(0, 0.07, 0).add(hops[i]), V(0, 0.07, 0).add(hops[i + 1]), 0.012, 6), gm);
    net.add(cable, glow);
    noAO(glow);
    cableGlowMats.push(gm);
  }
  const packet = new THREE.Group();
  {
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), glowMat(ACCENT, 1));
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), glowMat(ACCENT, 0.25));
    packet.add(core, shell);
  }
  const replyPacket = new THREE.Group();
  {
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14), glowMat(0x7dffb0, 1));
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), glowMat(0x7dffb0, 0.25));
    replyPacket.add(core, shell);
  }
  net.add(packet, replyPacket);
  noAO(packet);
  noAO(replyPacket);
  const HOP_T = [
    [0.06, 0.2],
    [0.22, 0.36],
    [0.38, 0.52],
    [0.54, 0.68],
  ];
  const hopPos = (i, t, y) => V(0, y, 0).add(hops[i].clone().lerp(hops[i + 1], ease(t)));

  // --- callouts ---------------------------------------------------------------------------------
  const egoTagAnchor = new THREE.Object3D();
  egoTagAnchor.position.copy(TAG_LOCAL);
  ego.holder.add(egoTagAnchor);
  const boomTip = new THREE.Object3D();
  boomTip.position.set(-2.2, 0.06, 0);
  boomPivot.add(boomTip);
  const readerAnchor = readers[0];

  labels.add('exterior', readerAnchor, 'RFID reader', [0.2, -0.05, 0], 20, 60);
  labels.add('exterior', boomTip, 'Boom barrier', [0, 0, 0], 30, 50);

  const die = inlayLayer.userData.die;
  labels.add('tag', faceLayer, 'Printed face', [-TW * 0.32, TH * 0.32, 0.01], 150, 60);
  labels.add('tag', inlayLayer, 'Aluminium antenna', [-0.36, 0.13, 0.005], 160, 60);
  labels.add('tag', die, 'Chip', [0, -0.02, 0.01], -125, 72);
  labels.add('tag', adhLayer, 'Tamper-cut glue', [-TW * 0.35, -TH * 0.25, 0.01], -160, 60);

  labels.add('power', readerAnchor, 'Reader: 865 MHz wave', [0, -0.1, 0], 200, 70);
  labels.add('power', inlayLayer, 'Antenna harvests ~10 µW', [-0.4, 0.13, 0.005], 120, 60);
  labels.add('power', die, 'Chip wakes', [0, 0, 0.01], -120, 60);

  labels.add('reply', replyMid, 'Reflected reply', [0, 0, 0], 25, 70);
  labels.add('reply', die, 'Chip toggles', [0, 0, 0.01], 120, 70);
  labels.add('reply', grid, '96-bit ID', [-0.4, -0.06, 0.01], -120, 55);

  labels.add('list', display, 'Local blocklist', [0.42, 0.3, 0.05], 55, 60);
  labels.add('list', boomTip, 'Arm lifts', [0, 0, 0], 160, 50);

  const nodeNames = ['Plaza server', 'Acquirer: the plaza’s bank', 'NETC switch · NPCI', 'Issuer: your bank'];
  net.children
    .filter((c) => c.userData.top)
    .forEach((rack, i) => {
      const [dir, len] = [[60, 40], [40, 50], [150, 55], [70, 70]][i];
      labels.add('bank', rack.userData.top, nodeNames[i], [0, 0, 0], dir, len);
    });

  labels.add('mlff', readers[1], 'RFID reader', [0, -0.05, 0], 200, 60);
  labels.add('mlff', anprCams[0], 'Number-plate camera', [0, 0.1, 0], 100, 80);
  labels.add('mlff', zoneAnchor, 'Read zone: 1 tick = 1 read', [0, 0, 0], -25, 90);

  // --- pose ----------------------------------------------------------------------------------
  const state = { scene: 'hero', u: 0 };

  function setCarrier(c, gain, front, phase) {
    const un = c.material.uniforms;
    un.uGain.value = gain;
    un.uFront.value = front;
    un.uPhase.value = phase;
    c.visible = gain > 0.001;
  }

  function setInsert(on, mode, u) {
    insert.visible = on;
    leader.visible = tagRing.visible = on;
    if (!on) return;
    const ex = mode === 'tag' ? win(u, 0.12, 0.38) * (1 - win(u, 0.82, 0.97)) : 1;
    const layered = mode === 'tag';
    faceLayer.visible = adhLayer.visible = layered;
    gridGroup.visible = mode === 'reply';
    // sealed: adhesive (glass side) in front, face, inlay behind
    adhLayer.position.set(0, -0.8 * ex, 0.012 * (1 - ex));
    faceLayer.position.set(0, 0.8 * ex, 0.006 * (1 - ex));
    inlayLayer.position.set(0, 0, 0);
    gridGroup.position.set(0, -0.48, 0);
  }

  function setPower(p, osc) {
    antennaMat.emissiveIntensity = 0.9 * p;
    for (const d of currentDots) {
      const { curve, s0 } = d.userData;
      const s = clamp01(s0 + 0.035 * Math.sin(osc + s0 * 5));
      d.position.copy(curve.getPointAt(s));
      d.material.opacity = p;
      d.visible = p > 0.01;
    }
  }

  function apply() {
    const { scene: sc, u } = state;
    const plazaOn = sc !== 'mlff';
    plaza.visible = plazaOn;
    net.visible = sc === 'bank';
    ego.holder.visible = false;
    for (const c of convoy) c.holder.visible = false;
    ticks.visible = sc === 'mlff';
    reply.visible = false;
    for (const c of carriers) c.visible = false;
    for (const m of readerLeds) m.emissiveIntensity = 0;
    for (const m of anprRings) m.emissiveIntensity = 0.15;
    for (const pm of ego.plates) pm.emissiveIntensity = 0;
    dieMat.emissiveIntensity = 0;
    setPower(0, 0);
    setInsert(sc === 'tag' || sc === 'power' || sc === 'reply', sc, u);

    // barrier / display / signal default: closed, idle
    let lift = 0;
    let scan = -1;
    let result = 0;

    if (sc === 'hero' || sc === 'list') {
      const z = plazaZ(u);
      poseCar(ego, LANES[0], z, plazaDist(u));
      setFade(ego, runFade(z));
      lift = ease(between(u, U_LIFT0, U_LIFT1)) * (1 - ease(between(u, U_DOWN0, U_DOWN1)));
      if (u > U_IN && u < U_READ + 0.01) scan = between(u, U_IN, U_READ);
      result = win(u, U_READ, U_READ + 0.015) * (1 - win(u, U_DOWN1, U_DOWN1 + 0.05));
      readerLeds[0].emissiveIntensity = u > U_IN && u < U_READ + 0.02 ? 2.2 : 0;
      if (sc === 'list') {
      }
    } else if (sc === 'tag' || sc === 'power' || sc === 'reply') {
      poseCar(ego, LANES[0], PARK_Z, 0);
      setFade(ego, 1);
      if (sc === 'power') {
        const gain = win(u, 0, 0.04) * (1 - win(u, 0.88, 0.97));
        const front = Math.max(0, (u - 0.04) * WAVE_LAP);
        setCarrier(carriers[0], gain, front, u * 68);
        const e = win(u, 0.37, 0.5) * (1 - win(u, 0.88, 0.96));
        setPower(e, u * 23 * TAU);
        dieMat.emissiveIntensity = 2.4 * win(u, 0.47, 0.53) * (1 - win(u, 0.88, 0.95));
      } else if (sc === 'reply') {
        setCarrier(carriers[0], 0.4, 1e4, u * 68);
        const un = reply.material.uniforms;
        un.uGain.value = 1;
        un.uPhase.value = u * 68;
        un.uBitT.value = u;
        reply.visible = true;
        setPower(0.8, u * 23 * TAU);
        // chip toggling: flicker with the current bit
        const b = (u - BIT_W0) / (BIT_W1 - BIT_W0);
        const bit = b >= 0 && b < 1 ? BITS[Math.floor(b * 96)] : 0;
        dieMat.emissiveIntensity = 1.0 + 1.8 * bit;
        const fadeG = 1 - win(u, 0.9, 0.98);
        for (let k = 0; k < 96; k++) {
          const sent = u >= BIT_W0 + ((BIT_W1 - BIT_W0) * k) / 96;
          tmpC.copy(C_UNSENT);
          if (sent) tmpC.lerp(BITS[k] ? C_ONE : C_ZERO, fadeG);
          grid.setColorAt(k, tmpC);
        }
        grid.instanceColor.needsUpdate = true;
        readerLeds[0].emissiveIntensity = u > U_ARRIVE && u < 0.97 ? 2.2 : 0;
      }
    } else if (sc === 'bank') {
      // empty lane; the message hops plaza → acquirer → NETC → issuer, then back
      let shown = false;
      HOP_T.forEach(([a, b], i) => {
        if (u >= a && u < b) {
          packet.position.copy(hopPos(i, between(u, a, b), 0.2));
          shown = true;
        }
        cableGlowMats[i].opacity = 0.12 + 0.5 * (u > a && u < b + 0.015 ? 1 : 0);
      });
      packet.visible = shown;
      rackLeds.forEach((m, i) => {
        const arrive = HOP_T[i][1];
        const flash = win(u, arrive - 0.005, arrive + 0.01) * (1 - win(u, arrive + 0.05, arrive + 0.09));
        m.emissiveIntensity = 0.25 + 2.2 * flash;
      });
      // the debit: issuer glows, then a reply runs all the way back
      const debit = win(u, 0.68, 0.7) * (1 - win(u, 0.78, 0.82));
      rackLeds[3].emissiveIntensity = Math.max(rackLeds[3].emissiveIntensity, 0.25 + 2.6 * debit);
      const r = between(u, 0.8, 0.95);
      replyPacket.visible = u > 0.8 && u < 0.95;
      if (replyPacket.visible) {
        const f = r * 4;
        const i = Math.min(3, Math.floor(f));
        const hi = 3 - i;
        replyPacket.position.copy(V(0, 0.2, 0).add(hops[hi + 1].clone().lerp(hops[hi], f - i)));
      }
    } else if (sc === 'mlff') {
      const ticksOn = new Float32Array(NT * LANES.length);
      for (const car of convoy) {
        const f = (((u + car.phase) % 1) + 1) % 1;
        const dist = f * LOOP;
        const z = Z_IN - dist;
        poseCar(car, car.lane, z, dist);
        setFade(car, runFade(z));
        const li = LANES.indexOf(car.lane);
        const tagZ = z + TAG_LOCAL.z;
        for (let i = 0; i < NT; i++) {
          const tz = ZONE_LO + (i + 0.5) * ((ZONE_HI - ZONE_LO) / NT);
          const d = tz - tagZ; // >0: the tag has passed this tick
          if (d > 0 && d < 16) ticksOn[li * NT + i] = Math.max(ticksOn[li * NT + i], 1 - d / 16);
        }
        // ANPR: flash as the front plate crosses ~12 m upstream
        const plateZ = z - HALF_L;
        const fl = Math.exp(-(((plateZ - 12) / 1.2) ** 2));
        car.plates[0].emissiveIntensity = 0.9 * fl;
        anprRings[li].emissiveIntensity = Math.max(anprRings[li].emissiveIntensity, 0.15 + 3 * fl);
      }
      for (let k = 0; k < ticksOn.length; k++) {
        const a = ticksOn[k];
        tmpC.setHex(ACCENT).multiplyScalar(a * 1.6);
        ticks.setColorAt(k, tmpC);
      }
      ticks.instanceColor.needsUpdate = true;
      carriers.forEach((c) => setCarrier(c, 0.2, 1e4, u * 68));
    }

    if (plazaOn) {
      boomPivot.rotation.z = -lift * 1.45;
      sigGreen.emissiveIntensity = 1.6 * lift;
      sigRed.emissiveIntensity = 1.4 * (1 - lift);
      scanBar.visible = scan >= 0;
      if (scan >= 0) {
        const row = Math.min(LIST_ROWS.length - 1, Math.floor(scan * LIST_ROWS.length));
        scanBar.position.y = 0.34 - (196 + row * 50) / 1000;
        scanBar.material.opacity = 0.55;
      }
      resultMat.opacity = result;
      resultBand.visible = result > 0.01;
    }
  }

  function set(s) {
    Object.assign(state, s);
    apply();
  }
  set({ scene: 'hero', u: 0 });

  return {
    group,
    set,
    setLabels: labels.setLabels,
    parts: { ego: ego.holder, insert, boom: boomPivot, convoy: convoy.map((c) => c.holder), net },
    timing: { U_IN, U_READ, U_LIFT1, U_FRONT, U_DOWN0, U_ARRIVE },
  };
}
