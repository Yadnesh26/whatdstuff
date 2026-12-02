import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { studioPlinth } from '../../framework/parts.js';
import { beveledBox } from '../../framework/geometry.js';
import { calloutSets } from '../../framework/callouts.js';
import { smooth, win, TAU } from '../../framework/motion.js';

// A privacy-display phone (modelled on the Galaxy S26 Ultra, Samsung Display's
// Flex Magic Pixel panel), shown two ways that share one state object:
//   phone — the complete phone upright in a cradle on a turntable, with a
//           light meter on a swinging arm for the measurement step.
//   macro — a magnified block of the panel, cut through the middle of its
//           front row of subpixels, with light paths traced out of it.
//
// MECHANISM (researched — Samsung Display / UL Solutions via Android
// Authority, Digital Today, OLED-Info; SamMobile; vernonchan.com;
// pasqualepillitteri.it):
//  - Two kinds of subpixel: WIDE (an ordinary OLED emitter in an open window,
//    light leaves at every angle) and NARROW (the same emitter at the bottom
//    of a well made by a multi-layer black matrix — stacked black rings that
//    absorb any light leaving at a steep angle).
//  - Privacy off: both kinds lit. Privacy on: the wide ones drop to a minimal
//    level and the narrow ones carry the picture. Partial mode applies it to
//    pop-up notifications only.
//  - UL Solutions: side luminance 3.5% of the front at 45 deg, <= 0.9% at
//    60 deg, in every direction (the wells are square).
//
// THE SCREEN IS NOT FAKED PER STEP. Its emissive output is multiplied, per
// fragment, by an angular profile of the angle between the screen normal and
// the camera, so orbiting the finale really blacks it out:
//   privacy on  f(t) = exp(-(t / 30.66 deg)^3.15)  -> 100% at 0, ~90% at 15,
//                3.5% at 45, ~0.03% at 60 (UL: "0.9% or less")
//   privacy off f(t) = 0.35 + 0.65 cos t           (near-Lambertian OLED)
// The flat top between the measured points is an inference, said in a hint.
//
// MACRO GEOMETRY (pixel units, pu; group scale MS). Drawn hugely enlarged —
// the real subpixels are a few micrometres. Layer y (bottom up): polyimide
// 0-0.14, transistors 0.14-0.34, emitters 0.36-0.42 in a pixel-define layer,
// encapsulation 0.42-0.54, black matrix + colour filters 0.54-0.64, two more
// black rings round each NARROW subpixel at 0.68-0.78 and 0.82-0.92, overcoat
// to 0.98, cover glass 0.98-1.43.
// Narrow well: aperture 0.32 (half 0.16) to 0.50 above the emitter -> rays
// from the emitter centre escape inside +-17.7 deg (+-27 deg in air after the
// glass). Wide window 0.72 -> every ray inside +-40 deg escapes (+-75 deg in
// air). Rays steeper than ~42 deg inside the glass are trapped by total
// internal reflection in any OLED, so the fans are cast to +-40 deg only.
// Layout check: a wide ray at 40 deg reaches a neighbouring narrow ring
// (0.70 away) only 0.83 above its emitter — above the top ring at 0.50 — so
// the wide fans are never clipped by their neighbours.
//
// STATE — one object, one apply(). pin() resets EVERY scalar to DEFAULTS
// before merging. Pose programs are pure in the lap fraction u, identical at
// u = 0 and u = 1, with each step's payoff dwelling on u = 0.30 / 0.60.

const DEG = Math.PI / 180;
export const profileOn = (deg) => Math.exp(-Math.pow(Math.abs(deg) / 30.66, 3.15));

// --- phone (world units: 2.4 = 163.6 mm) --------------------------------------
const MM = 2.4 / 163.6;
const PW = 78.1 * MM; // 1.146
const PH = 2.4;
const PT = 7.9 * MM; // 0.116
const PR = 11 * MM; // corner radius
const BEZ = 1.7 * MM;
const PLY = 0.26; // plinth top
const PZ = -0.3; // turntable axis z
const TT_H = 0.04;
const BASE_H = 0.04; // cradle base plate under the phone
const PY0 = PLY + TT_H + BASE_H; // phone bottom
const PCY = PY0 + PH / 2; // phone centre height (= meter head height)
const SW = PW - 2 * BEZ;
const SH = PH - 2 * BEZ;
const SR = PR - BEZ;
const RG = 1.3; // light-meter arm radius
const ACCENT = 0x8a9bff;

// --- macro (pixel units) -------------------------------------------------------
const MS = 0.5;
const NCOL = 6;
const NROW = 3;
const BX = 3.5; // block half width
const BZ0 = -2.5; // block back; the cut face is z = 0 (row 0's centre)
const Y = {
  sub: [0, 0.14],
  tft: [0.14, 0.34],
  pdl: [0.34, 0.42],
  anode: [0.34, 0.36],
  emit: [0.36, 0.42],
  tfe: [0.42, 0.54],
  bm1: [0.54, 0.64],
  bm2: [0.68, 0.78],
  bm3: [0.82, 0.92],
  clear: [0.64, 0.98],
  glass: [0.98, 1.43],
};
const E_TOP = Y.emit[1];
const WIDE = { ex: 0.5, ez: 0.6, ax: 0.72, az: 0.8 };
const NARROW = { ex: 0.2, ez: 0.2, ax: 0.32, az: 0.32, ro: 0.6 };
const N_GLASS = 1.5;
const RAY_ANGLES = [-40, -32, -24, -16, -8, 0, 8, 16, 24, 32, 40];
const OUT_LEN = 1.7; // drawn length of a ray in air
const RIB = 0.032; // ray ribbon width
const PHOTONS = [0, 0.29, 0.61]; // uneven offsets: verify's summed hash
const FLOW_LAPS = 3; // odd: no half-lap aliasing

const COLS = [0xff2a1a, 0x22e05a, 0x2a6bff];
const colX = (i) => i - (NCOL - 1) / 2;
const isNarrow = (i) => i % 2 === 1;
const colourOf = (i, r) => (Math.floor(i / 2) + r) % 3;

const DEFAULTS = {
  view: 'phone',
  yaw: 0, // turntable, degrees
  priv: 0, // main screen: 0 privacy off, 1 on
  meter: 0, // light meter rig shown
  phi: 0, // meter angle, degrees
  banner: 0, // notification opacity
  lift: 0, // macro: cover glass lifted
  wide: 1, // macro: wide subpixel drive
  narrow: 1, // macro: narrow subpixel drive
  rays: 0, // macro: light paths shown
  flow: 0, // macro: photon lap fraction
};

// --- canvas art ----------------------------------------------------------------
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function canvasTex(cv) {
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// A light-mode messages screen: a bright page reads instantly as "visible",
// and its blackout from the side is unmistakable.
function messagesTexture(W, H) {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const u = W / 100;
  ctx.fillStyle = '#e4e7ee';
  ctx.fillRect(0, 0, W, H);
  // status bar
  ctx.fillStyle = '#1b1d24';
  ctx.font = `600 ${4.2 * u}px Helvetica, Arial, sans-serif`;
  ctx.fillText('9:41', 7 * u, 7.5 * u);
  roundRect(ctx, W - 15 * u, 4.4 * u, 8 * u, 3.6 * u, 1 * u);
  ctx.fill();
  // header
  ctx.fillStyle = '#d3d7e1';
  ctx.fillRect(0, 12 * u, W, 15 * u);
  ctx.fillStyle = '#7c8cff';
  ctx.beginPath();
  ctx.arc(14 * u, 19.5 * u, 5 * u, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${4.6 * u}px Helvetica, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('M', 14 * u, 21.2 * u);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#16181f';
  ctx.font = `600 ${5 * u}px Helvetica, Arial, sans-serif`;
  ctx.fillText('Maya', 23 * u, 21.5 * u);
  // bubbles
  const bubble = (mine, y, lines) => {
    ctx.font = `500 ${4.4 * u}px Helvetica, Arial, sans-serif`;
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 8 * u;
    const h = lines.length * 6.2 * u + 5 * u;
    const x = mine ? W - 6 * u - w : 6 * u;
    ctx.fillStyle = mine ? '#3d6cff' : '#ffffff';
    roundRect(ctx, x, y, w, h, 4 * u);
    ctx.fill();
    ctx.fillStyle = mine ? '#ffffff' : '#16181f';
    lines.forEach((l, k) => ctx.fillText(l, x + 4 * u, y + 7.8 * u + k * 6.2 * u));
    return y + h + 4 * u;
  };
  let y = 34 * u;
  y = bubble(false, y, ['On the train yet?']);
  y = bubble(true, y, ['Yep, 20 min away']);
  y = bubble(false, y, ['Can you send me the', 'code for the door?']);
  y = bubble(true, y, ['It’s 4 7 1 9.', 'Don’t share it!']);
  y = bubble(false, y, ['Got it, thanks']);
  y = bubble(true, y, ['And the bank PIN', 'is in the drawer']);
  y = bubble(false, y, ['See you soon']);
  // input bar
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, 5 * u, H - 20 * u, W - 10 * u, 11 * u, 5.5 * u);
  ctx.fill();
  ctx.fillStyle = '#9aa0ad';
  ctx.font = `500 ${4.2 * u}px Helvetica, Arial, sans-serif`;
  ctx.fillText('Message', 11 * u, H - 13 * u);
  ctx.fillStyle = '#3d6cff';
  ctx.beginPath();
  ctx.arc(W - 12 * u, H - 14.5 * u, 4 * u, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1b1d24';
  roundRect(ctx, W / 2 - 14 * u, H - 4 * u, 28 * u, 1.2 * u, 0.6 * u);
  ctx.fill();
  return canvasTex(cv);
}

function bannerTexture(W, H) {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const u = W / 100;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#1d2030';
  roundRect(ctx, 0, 0, W, H, 6 * u);
  ctx.fill();
  ctx.fillStyle = '#2fbf71';
  roundRect(ctx, 4 * u, H / 2 - 6 * u, 12 * u, 12 * u, 3 * u);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${5.6 * u}px Helvetica, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('£', 10 * u, H / 2 + 2 * u);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#aab0c4';
  ctx.font = `600 ${3.8 * u}px Helvetica, Arial, sans-serif`;
  ctx.fillText('BANK  ·  now', 20 * u, H / 2 - 2.6 * u);
  ctx.fillStyle = '#ffffff';
  ctx.font = `600 ${4.6 * u}px Helvetica, Arial, sans-serif`;
  ctx.fillText('Your one-time code: 291 044', 20 * u, H / 2 + 4.6 * u);
  return canvasTex(cv);
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// flat rounded-rect panel with 0..1 UVs over its bounds
function panelGeo(w, h, r) {
  const geo = new THREE.ShapeGeometry(roundedRectShape(w, h, r), 16);
  const p = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return geo;
}

// Emissive screen whose output depends on the viewing angle (see header).
function angularScreenMaterial(tex, { transparent = false } = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x000000,
    roughness: 0.14,
    metalness: 0,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.82,
    transparent,
    depthWrite: !transparent,
  });
  const uPriv = { value: 0 };
  mat.userData.uPriv = uPriv;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPriv = uPriv;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPriv;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          float cT = clamp( dot( normalize( vNormal ), normalize( vViewPosition ) ), 0.0, 1.0 );
          float th = acos( cT );
          float fOn = exp( -pow( th / 0.5351, 3.15 ) );
          float fOff = 0.35 + 0.65 * cT;
          totalEmissiveRadiance *= mix( fOff, fOn, uPriv );
        }`,
      );
  };
  return mat;
}

// Additive light (ray ribbons, photons, the meter beam) must never enter the
// override passes — GTAOPass's normal/depth pre-pass only skips Points and
// Lines, so a ribbon drawn there casts AO and shows as a DARK line wherever
// its light is off. Collapse the draw range whenever the renderer is drawing
// this mesh with any material other than its own.
function lightOnly(mesh) {
  const g = mesh.geometry;
  mesh.onBeforeRender = (r, s, c, geo, mat) => {
    if (mat !== mesh.material) g.setDrawRange(0, 0);
  };
  mesh.onAfterRender = () => g.setDrawRange(0, Infinity);
  return mesh;
}

// --- macro helpers ----------------------------------------------------------------
// Sheet over the block (xz) between y0..y1 with a rectangular hole over every
// subpixel; row-0 holes are open notches in the cut edge (z = 0).
function sheetGeo(holeOf, y0, y1) {
  const s = new THREE.Shape();
  s.moveTo(-BX, BZ0);
  s.lineTo(BX, BZ0);
  s.lineTo(BX, 0);
  for (let i = NCOL - 1; i >= 0; i--) {
    const [ax, az] = holeOf(i);
    const x = colX(i);
    s.lineTo(x + ax / 2, 0);
    s.lineTo(x + ax / 2, -az / 2);
    s.lineTo(x - ax / 2, -az / 2);
    s.lineTo(x - ax / 2, 0);
  }
  s.lineTo(-BX, 0);
  s.closePath();
  for (let r = 1; r < NROW; r++) {
    for (let i = 0; i < NCOL; i++) {
      const [ax, az] = holeOf(i);
      const x = colX(i);
      const z = -r;
      const h = new THREE.Path();
      h.moveTo(x - ax / 2, z - az / 2);
      h.lineTo(x - ax / 2, z + az / 2);
      h.lineTo(x + ax / 2, z + az / 2);
      h.lineTo(x + ax / 2, z - az / 2);
      h.closePath();
      s.holes.push(h);
    }
  }
  return extrudeXZ([s], y0, y1);
}

// the stacked rings round each NARROW subpixel (row 0 cut in half)
function ringsGeo(y0, y1) {
  const shapes = [];
  const ro = NARROW.ro / 2;
  const ri = NARROW.ax / 2;
  for (let i = 0; i < NCOL; i++) {
    if (!isNarrow(i)) continue;
    const x = colX(i);
    const u = new THREE.Shape();
    u.moveTo(x - ro, 0);
    u.lineTo(x - ro, -ro);
    u.lineTo(x + ro, -ro);
    u.lineTo(x + ro, 0);
    u.lineTo(x + ri, 0);
    u.lineTo(x + ri, -ri);
    u.lineTo(x - ri, -ri);
    u.lineTo(x - ri, 0);
    u.closePath();
    shapes.push(u);
    for (let r = 1; r < NROW; r++) {
      const z = -r;
      const s = new THREE.Shape();
      s.moveTo(x - ro, z - ro);
      s.lineTo(x + ro, z - ro);
      s.lineTo(x + ro, z + ro);
      s.lineTo(x - ro, z + ro);
      s.closePath();
      const h = new THREE.Path();
      h.moveTo(x - ri, z - ri);
      h.lineTo(x - ri, z + ri);
      h.lineTo(x + ri, z + ri);
      h.lineTo(x + ri, z - ri);
      h.closePath();
      s.holes.push(h);
      shapes.push(s);
    }
  }
  return extrudeXZ(shapes, y0, y1);
}

// shape (x, z) extruded vertically between y0..y1
function extrudeXZ(shapes, y0, y1) {
  const geo = new THREE.ExtrudeGeometry(shapes, { depth: y1 - y0, bevelEnabled: false });
  geo.rotateX(Math.PI / 2); // shape y -> world z, extrusion -> world -y
  geo.translate(0, y1, 0);
  return geo;
}

// the row-0 black boxes the light paths are traced against (x, y)
function opticalRects() {
  const rects = [];
  // BM1: everything between the windows
  let x = -BX;
  for (let i = 0; i < NCOL; i++) {
    const ax = (isNarrow(i) ? NARROW : WIDE).ax;
    rects.push([x, colX(i) - ax / 2, ...Y.bm1]);
    x = colX(i) + ax / 2;
  }
  rects.push([x, BX, ...Y.bm1]);
  for (let i = 0; i < NCOL; i++) {
    if (!isNarrow(i)) continue;
    const c = colX(i);
    for (const yy of [Y.bm2, Y.bm3]) {
      rects.push([c - NARROW.ro / 2, c - NARROW.ax / 2, ...yy]);
      rects.push([c + NARROW.ax / 2, c + NARROW.ro / 2, ...yy]);
    }
  }
  return rects;
}

function hitRect(ox, oy, dx, dy, [x0, x1, y0, y1]) {
  let t0 = -Infinity;
  let t1 = Infinity;
  if (Math.abs(dx) < 1e-9) {
    if (ox < x0 || ox > x1) return Infinity;
  } else {
    const a = (x0 - ox) / dx;
    const b = (x1 - ox) / dx;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  const a = (y0 - oy) / dy;
  const b = (y1 - oy) / dy;
  t0 = Math.max(t0, Math.min(a, b));
  t1 = Math.min(t1, Math.max(a, b));
  if (t1 < Math.max(t0, 0)) return Infinity;
  return Math.max(t0, 0);
}

// One ray per (subpixel, angle): a polyline of 2 or 3 points.
export function traceRays() {
  const rects = opticalRects();
  const out = [];
  for (let i = 0; i < NCOL; i++) {
    const narrow = isNarrow(i);
    for (const deg of RAY_ANGLES) {
      const th = deg * DEG;
      const dx = Math.sin(th);
      const dy = Math.cos(th);
      const ox = colX(i);
      const oy = E_TOP;
      let tHit = Infinity;
      for (const r of rects) tHit = Math.min(tHit, hitRect(ox, oy, dx, dy, r));
      const tTop = (Y.glass[1] - oy) / dy;
      const pts = [[ox, oy]];
      let absorbed = false;
      if (tHit < tTop) {
        pts.push([ox + dx * tHit, oy + dy * tHit]);
        absorbed = true;
      } else {
        const ex = ox + dx * tTop;
        const so = Math.min(0.999, N_GLASS * Math.sin(th));
        const to = Math.asin(so);
        pts.push([ex, Y.glass[1]]);
        pts.push([ex + Math.sin(to) * OUT_LEN, Y.glass[1] + Math.cos(to) * OUT_LEN]);
      }
      out.push({
        col: i,
        deg,
        narrow,
        absorbed,
        pts,
        colour: COLS[colourOf(i, 0)],
        // wide: Lambertian-ish weighting; narrow escapes are all near-normal
        weight: narrow ? 1 : 0.45 + 0.55 * Math.cos(th),
      });
    }
  }
  return out;
}

export function buildPrivacyDisplay({ scene }) {
  const group = new THREE.Group();
  scene.add(group);
  const st = { ...DEFAULTS };

  const plinth = studioPlinth({ w: 4.2, h: PLY, d: 3.1, color: 0x17191d });
  group.add(plinth);

  // ==========================================================================
  //  PHONE VIEW
  // ==========================================================================
  const phoneView = new THREE.Group();
  group.add(phoneView);
  const turn = new THREE.Group();
  turn.position.set(0, 0, PZ);
  phoneView.add(turn);

  const frameMat = new THREE.MeshPhysicalMaterial({ color: 0x585b63, metalness: 1, roughness: 0.4 });
  const darkMetal = new THREE.MeshPhysicalMaterial({ color: 0x23252a, metalness: 0.6, roughness: 0.5 });
  const cradleMat = new THREE.MeshPhysicalMaterial({ color: 0x2a2c32, metalness: 0.2, roughness: 0.62 });
  const frontGlass = new THREE.MeshPhysicalMaterial({ color: 0x060608, roughness: 0.07, metalness: 0 });
  const backGlass = new THREE.MeshPhysicalMaterial({ color: 0x2b2e36, roughness: 0.42, metalness: 0.1 });
  const lensGlass = new THREE.MeshPhysicalMaterial({ color: 0x07080c, roughness: 0.05, metalness: 0.2 });
  const portMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0f, roughness: 0.7 });

  // turntable + cradle
  const tt = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.64, TT_H, 72), darkMetal);
  tt.position.y = PLY + TT_H / 2;
  tt.castShadow = tt.receiveShadow = true;
  turn.add(tt);
  const ttRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.006, 8, 96), frameMat);
  ttRing.rotation.x = Math.PI / 2;
  ttRing.position.y = PLY + TT_H + 0.001;
  turn.add(ttRing);
  const basePlate = beveledBox(0.78, BASE_H, 0.34, cradleMat, 0.012);
  basePlate.position.set(0, PLY + TT_H + BASE_H / 2, -0.04);
  turn.add(basePlate);
  const backRest = beveledBox(0.78, 0.26, 0.07, cradleMat, 0.02);
  backRest.position.set(0, PLY + TT_H + 0.13, -PT / 2 - 0.04);
  turn.add(backRest);
  const lip = beveledBox(0.78, 0.055, 0.05, cradleMat, 0.015);
  lip.position.set(0, PLY + TT_H + BASE_H + 0.012, PT / 2 + 0.028);
  turn.add(lip);

  // the phone
  const phone = new THREE.Group();
  phone.position.set(0, PCY, 0);
  turn.add(phone);
  const bv = 0.014;
  const bodyGeo = new THREE.ExtrudeGeometry(roundedRectShape(PW - 2 * bv, PH - 2 * bv, PR - bv), {
    depth: PT - 2 * bv,
    bevelEnabled: true,
    bevelThickness: bv,
    bevelSize: bv,
    bevelSegments: 4,
    curveSegments: 20,
  });
  bodyGeo.translate(0, 0, -(PT - 2 * bv) / 2);
  const body = new THREE.Mesh(bodyGeo, frameMat);
  body.castShadow = true;
  phone.add(body);

  const glassFront = new THREE.Mesh(panelGeo(PW - 0.01, PH - 0.01, PR - 0.005), frontGlass);
  glassFront.position.z = PT / 2 + 0.0008;
  phone.add(glassFront);

  const screenTex = messagesTexture(720, Math.round((720 * SH) / SW));
  const screenMat = angularScreenMaterial(screenTex);
  const screen = new THREE.Mesh(panelGeo(SW, SH, SR), screenMat);
  screen.position.z = PT / 2 + 0.0016;
  phone.add(screen);

  const punch = new THREE.Mesh(new THREE.CircleGeometry(0.021, 32), lensGlass);
  punch.position.set(0, SH / 2 - 0.055, PT / 2 + 0.0024);
  phone.add(punch);

  // notification banner (partial privacy)
  const BW = SW - 0.08;
  const BH = 0.2;
  const bannerMat = angularScreenMaterial(bannerTexture(512, Math.round((512 * BH) / BW)), { transparent: true });
  bannerMat.userData.uPriv.value = 1;
  const banner = new THREE.Mesh(panelGeo(BW, BH, 0.04), bannerMat);
  phone.add(banner);
  const bannerY = SH / 2 - 0.12 - BH / 2;

  const glassBack = new THREE.Mesh(panelGeo(PW - 0.01, PH - 0.01, PR - 0.005), backGlass);
  glassBack.rotation.y = Math.PI;
  glassBack.position.z = -PT / 2 - 0.0008;
  phone.add(glassBack);

  // rear camera column (viewed from the back it sits top-left)
  const camX = PW / 2 - 0.2;
  [0.25, 0.47, 0.69].forEach((dy, k) => {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.026, 48), frameMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(camX, PH / 2 - dy, -PT / 2 - 0.013);
    phone.add(ring);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(k === 2 ? 0.058 : 0.066, 40), lensGlass);
    lens.rotation.y = Math.PI;
    lens.position.set(camX, PH / 2 - dy, -PT / 2 - 0.0265);
    phone.add(lens);
  });
  // fourth round lens (the 5x periscope window) beside the column
  const ring4 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.022, 40), frameMat);
  ring4.rotation.x = Math.PI / 2;
  ring4.position.set(camX - 0.2, PH / 2 - 0.47, -PT / 2 - 0.011);
  phone.add(ring4);
  const lens4 = new THREE.Mesh(new THREE.CircleGeometry(0.05, 36), lensGlass);
  lens4.rotation.y = Math.PI;
  lens4.position.set(camX - 0.2, PH / 2 - 0.47, -PT / 2 - 0.0225);
  phone.add(lens4);
  const flash = new THREE.Mesh(
    new THREE.CircleGeometry(0.022, 24),
    new THREE.MeshStandardMaterial({ color: 0xd9d2bd, roughness: 0.3 }),
  );
  flash.rotation.y = Math.PI;
  flash.position.set(camX - 0.2, PH / 2 - 0.25, -PT / 2 - 0.002);
  phone.add(flash);

  // side keys (right edge), S Pen and USB-C (bottom edge)
  const vol = beveledBox(0.02, 0.27, 0.04, frameMat, 0.008);
  vol.position.set(PW / 2 + 0.004, 0.58, 0);
  phone.add(vol);
  const pwr = beveledBox(0.02, 0.13, 0.04, frameMat, 0.008);
  pwr.position.set(PW / 2 + 0.004, 0.3, 0);
  phone.add(pwr);
  const pen = beveledBox(0.13, 0.012, 0.055, portMat, 0.005);
  pen.position.set(-PW / 2 + 0.2, -PH / 2 + 0.002, 0);
  phone.add(pen);
  const usb = beveledBox(0.12, 0.012, 0.04, portMat, 0.005);
  usb.position.set(0, -PH / 2 + 0.002, 0);
  phone.add(usb);

  // label anchors on the phone
  const aPriv = new THREE.Object3D();
  aPriv.position.set(SW / 2 - 0.12, SH / 2 - 0.42, PT / 2 + 0.003);
  phone.add(aPriv);
  const aFilm = new THREE.Object3D();
  aFilm.position.set(SW / 2 - 0.1, -0.55, PT / 2 + 0.003);
  phone.add(aFilm);
  const aBanner = new THREE.Object3D();
  aBanner.position.set(BW / 2 - 0.08, 0, 0.003);
  banner.add(aBanner);
  const aRest = new THREE.Object3D();
  aRest.position.set(SW / 2 - 0.15, -0.35, PT / 2 + 0.003);
  phone.add(aRest);

  // ---- light meter on a swinging arm (measurement step) ---------------------
  const rig = new THREE.Group();
  rig.position.set(0, 0, PZ);
  phoneView.add(rig);
  const PHI0 = -20 * DEG;
  const PHI1 = 75 * DEG;
  const track = new THREE.Mesh(
    new THREE.RingGeometry(RG - 0.07, RG + 0.07, 96, 1, PHI0 - Math.PI / 2, PHI1 - PHI0),
    cradleMat,
  );
  track.rotation.x = -Math.PI / 2;
  track.position.y = PLY + 0.003;
  track.receiveShadow = true;
  rig.add(track);
  const railPts = [];
  for (let k = 0; k <= 48; k++) {
    const p = PHI0 + ((PHI1 - PHI0) * k) / 48;
    railPts.push(new THREE.Vector3(RG * Math.sin(p), PLY + 0.018, RG * Math.cos(p)));
  }
  const rail = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts, false, 'centripetal'), 96, 0.014, 10, false),
    frameMat,
  );
  rig.add(rail);
  const tickMat = new THREE.MeshStandardMaterial({ color: 0xb8bec8, roughness: 0.5 });
  const tickAccent = new THREE.MeshStandardMaterial({ color: ACCENT, emissive: ACCENT, emissiveIntensity: 0.4 });
  for (const d of [0, 15, 30, 45, 60]) {
    const major = d === 0 || d === 45 || d === 60;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, major ? 0.16 : 0.1), major ? tickAccent : tickMat);
    tick.position.set(RG * Math.sin(d * DEG), PLY + 0.007, RG * Math.cos(d * DEG));
    tick.rotation.y = d * DEG;
    rig.add(tick);
  }

  const meter = new THREE.Group();
  rig.add(meter);
  const carriage = beveledBox(0.17, 0.06, 0.22, darkMetal, 0.015);
  carriage.position.set(0, PLY + 0.03, 0);
  meter.add(carriage);
  const mastTop = PCY - 0.06;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, mastTop - PLY - 0.06, 16), frameMat);
  mast.position.set(0, (mastTop + PLY + 0.06) / 2, -0.03);
  mast.castShadow = true;
  meter.add(mast);
  const clamp = beveledBox(0.06, 0.05, 0.08, darkMetal, 0.01);
  clamp.position.set(0, mastTop, -0.03);
  meter.add(clamp);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.26, 32), darkMetal);
  head.rotation.x = Math.PI / 2;
  head.position.set(0, PCY, 0);
  head.castShadow = true;
  meter.add(head);
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.06, 0.05, 32, 1, true), frameMat);
  hood.rotation.x = Math.PI / 2;
  hood.position.set(0, PCY, 0.15);
  meter.add(hood);
  const lensM = new THREE.Mesh(
    new THREE.CircleGeometry(0.05, 32),
    new THREE.MeshPhysicalMaterial({ color: 0x1a2a55, roughness: 0.05, metalness: 0.3 }),
  );
  lensM.position.set(0, PCY, 0.131);
  meter.add(lensM);
  const BEAM0 = 0.14;
  const BEAM1 = RG - PT / 2 - 0.004;
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xc9d6ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, BEAM1 - BEAM0, 24, 1, true), beamMat);
  beam.rotation.x = Math.PI / 2;
  beam.position.set(0, PCY, (BEAM0 + BEAM1) / 2);
  beam.userData.noOcclude = true;
  meter.add(lightOnly(beam));
  const aMeter = new THREE.Object3D();
  aMeter.position.set(0, PCY + 0.06, 0);
  meter.add(aMeter);
  const aMast = new THREE.Object3D();
  aMast.position.set(0.02, PLY + 0.45, -0.03);
  meter.add(aMast);

  function applyPhone() {
    turn.rotation.y = st.yaw * DEG;
    screenMat.userData.uPriv.value = st.priv;
    banner.visible = st.banner > 0.002;
    bannerMat.opacity = st.banner;
    banner.position.set(0, bannerY + 0.06 * (1 - st.banner), PT / 2 + 0.0026);
    rig.visible = st.meter > 0.5;
    const p = st.phi * DEG;
    meter.position.set(RG * Math.sin(p), 0, RG * Math.cos(p));
    meter.rotation.y = p + Math.PI;
    // sRGB is steep near black: a beam at a true 3.5% still reads as a solid
    // grey rod, so the drawn opacity falls faster than the light it stands for
    beamMat.opacity = 0.42 * Math.pow(st.priv > 0.5 ? profileOn(st.phi) : 1, 1.8);
  }

  // ==========================================================================
  //  MACRO VIEW — a magnified block of the panel
  // ==========================================================================
  const macroView = new THREE.Group();
  macroView.scale.setScalar(MS);
  macroView.position.set(0, PLY, (-BZ0 / 2) * MS);
  group.add(macroView);

  const subMat = new THREE.MeshPhysicalMaterial({ color: 0xb7792a, roughness: 0.5, clearcoat: 0 });
  const tftMat = new THREE.MeshStandardMaterial({ color: 0x3a3e48, roughness: 0.55, metalness: 0.3 });
  const pdlMat = new THREE.MeshStandardMaterial({ color: 0x2c2a33, roughness: 0.6 });
  const bmMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0f, roughness: 0.9, metalness: 0 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xc0c6cf, roughness: 0.35, metalness: 0.7 });
  const semiMat = new THREE.MeshStandardMaterial({ color: 0x7a5a2e, roughness: 0.5 });
  // clear layers kept genuinely clear: at higher opacity their broad faces
  // pick up the studio and veil the wells behind a grey haze
  const clearMat = (color, opacity) =>
    new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.08,
      transparent: true,
      opacity,
      depthWrite: false,
      envMapIntensity: 0.35,
    });
  const tfeMat = clearMat(0x8fb8d8, 0.2);
  const spacerMat = clearMat(0xc8dcec, 0.05);
  const glassMat = clearMat(0xbcd4e6, 0.08);

  const layer = (y, mat, x0 = -BX, x1 = BX) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y[1] - y[0], -BZ0), mat);
    m.position.set((x0 + x1) / 2, (y[0] + y[1]) / 2, BZ0 / 2);
    m.castShadow = mat.transparent !== true;
    m.receiveShadow = true;
    macroView.add(m);
    return m;
  };
  layer(Y.sub, subMat);
  layer(Y.tft, tftMat);
  layer(Y.tfe, tfeMat);
  layer(Y.clear, spacerMat);
  const pdl = new THREE.Mesh(
    sheetGeo((i) => (isNarrow(i) ? [NARROW.ex, NARROW.ez] : [WIDE.ex, WIDE.ez]), ...Y.pdl),
    pdlMat,
  );
  macroView.add(pdl);
  const bm1 = new THREE.Mesh(sheetGeo((i) => (isNarrow(i) ? [NARROW.ax, NARROW.az] : [WIDE.ax, WIDE.az]), ...Y.bm1), bmMat);
  bm1.castShadow = true;
  macroView.add(bm1);
  // the stacked rings in a satin black so their edges catch the studio and
  // the wells read as raised walls against the matt grid
  // matte: at the macro steps' grazing angles any gloss turns black grey
  // ...but a shade lighter than the base grid so the stacked walls separate
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x2a2c34, roughness: 0.9, metalness: 0 });
  const bmRings = new THREE.Mesh(mergeGeometries([ringsGeo(...Y.bm2), ringsGeo(...Y.bm3)]), ringMat);
  bmRings.castShadow = true;
  macroView.add(bmRings);

  // cover glass (lifts in the anatomy step)
  const glassGroup = new THREE.Group();
  macroView.add(glassGroup);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2 * BX, Y.glass[1] - Y.glass[0], -BZ0), glassMat);
  glass.position.set(0, (Y.glass[0] + Y.glass[1]) / 2, BZ0 / 2);
  glassGroup.add(glass);
  // crisp polished edges so the slab reads as glass without veiling the grid
  const glassEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(glass.geometry),
    new THREE.LineBasicMaterial({ color: 0xa9c4da, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  glassEdges.position.copy(glass.position);
  glassGroup.add(glassEdges);

  // emitters + colour filters, one material per (kind, colour) so the two
  // kinds can be driven separately
  const emitMats = { wide: [], narrow: [] };
  const cfMats = { wide: [], narrow: [] };
  for (const kind of ['wide', 'narrow']) {
    for (const c of COLS) {
      const col = new THREE.Color(c);
      emitMats[kind].push(
        new THREE.MeshStandardMaterial({
          color: col.clone().multiplyScalar(0.12),
          emissive: col,
          emissiveIntensity: 1.4,
          roughness: 0.4,
        }),
      );
      cfMats[kind].push(
        new THREE.MeshStandardMaterial({
          color: col.clone().multiplyScalar(0.55),
          emissive: col,
          emissiveIntensity: 0.3,
          roughness: 0.3,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
        }),
      );
    }
  }
  const emitAnchors = [];
  for (let r = 0; r < NROW; r++) {
    for (let i = 0; i < NCOL; i++) {
      const kind = isNarrow(i) ? 'narrow' : 'wide';
      const k = kind === 'narrow' ? NARROW : WIDE;
      const x = colX(i);
      const zc = -r;
      const z0 = zc - k.ez / 2;
      const z1 = Math.min(0, zc + k.ez / 2);
      const ci = colourOf(i, r);
      const em = new THREE.Mesh(new THREE.BoxGeometry(k.ex, Y.emit[1] - Y.emit[0], z1 - z0), emitMats[kind][ci]);
      em.position.set(x, (Y.emit[0] + Y.emit[1]) / 2, (z0 + z1) / 2);
      macroView.add(em);
      const an = new THREE.Mesh(new THREE.BoxGeometry(k.ex + 0.04, Y.anode[1] - Y.anode[0], z1 - z0 + 0.02), metalMat);
      an.position.set(x, (Y.anode[0] + Y.anode[1]) / 2, (z0 + z1) / 2 - 0.005);
      macroView.add(an);
      const fz0 = zc - k.az / 2;
      const fz1 = Math.min(0, zc + k.az / 2);
      const cf = new THREE.Mesh(new THREE.BoxGeometry(k.ax, Y.bm1[1] - Y.bm1[0], fz1 - fz0), cfMats[kind][ci]);
      cf.position.set(x, (Y.bm1[0] + Y.bm1[1]) / 2, (fz0 + fz1) / 2);
      macroView.add(cf);
      if (r === 0) {
        const a = new THREE.Object3D();
        a.position.set(x, Y.emit[1], -0.02);
        macroView.add(a);
        emitAnchors[i] = a;
        // the thin-film transistor driving this subpixel, flush with the cut
        const gate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.3), metalMat);
        gate.position.set(x - 0.1, 0.185, -0.146);
        const semi = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.3), semiMat);
        semi.position.set(x - 0.1, 0.235, -0.146);
        const src = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.3), metalMat);
        src.position.set(x - 0.23, 0.27, -0.146);
        const drn = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.3), metalMat);
        drn.position.set(x + 0.03, 0.27, -0.146);
        const via = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.3), metalMat);
        via.position.set(x + 0.04, 0.315, -0.146);
        macroView.add(gate, semi, src, drn, via);
      }
    }
  }

  // ---- traced light paths ----------------------------------------------------
  const rays = traceRays();
  const RZ = 0.03; // just proud of the cut face
  const segs = [];
  rays.forEach((ray, ri) => {
    for (let k = 0; k < ray.pts.length - 1; k++) segs.push({ ri, k, a: ray.pts[k], b: ray.pts[k + 1] });
    let L = 0;
    ray.lens = [];
    for (let k = 0; k < ray.pts.length - 1; k++) {
      const d = Math.hypot(ray.pts[k + 1][0] - ray.pts[k][0], ray.pts[k + 1][1] - ray.pts[k][1]);
      ray.lens.push(d);
      L += d;
    }
    ray.L = L;
    ray.phase = (ri * 0.618034) % 1;
  });
  const ribPos = new Float32Array(segs.length * 4 * 3);
  const ribCol = new Float32Array(segs.length * 4 * 3);
  const ribIdx = [];
  segs.forEach((s, j) => {
    const dx = s.b[0] - s.a[0];
    const dy = s.b[1] - s.a[1];
    const l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * (RIB / 2);
    const ny = (dx / l) * (RIB / 2);
    const v = [
      [s.a[0] + nx, s.a[1] + ny],
      [s.a[0] - nx, s.a[1] - ny],
      [s.b[0] + nx, s.b[1] + ny],
      [s.b[0] - nx, s.b[1] - ny],
    ];
    v.forEach(([x, y], q) => ribPos.set([x, y, RZ], (j * 4 + q) * 3));
    const b = j * 4;
    ribIdx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  });
  const ribGeo = new THREE.BufferGeometry();
  ribGeo.setAttribute('position', new THREE.BufferAttribute(ribPos, 3));
  ribGeo.setAttribute('color', new THREE.BufferAttribute(ribCol, 3));
  ribGeo.setIndex(ribIdx);
  const ribbons = new THREE.Mesh(
    ribGeo,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  ribbons.frustumCulled = false;
  ribbons.userData.noOcclude = true;
  macroView.add(lightOnly(ribbons));

  const photonMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const photons = new THREE.InstancedMesh(new THREE.SphereGeometry(0.032, 12, 8), photonMat, rays.length * PHOTONS.length);
  photons.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  photons.frustumCulled = false;
  photons.userData.noOcclude = true;
  macroView.add(lightOnly(photons));
  const absorbedRays = rays.filter((r) => r.absorbed);
  const sparks = new THREE.InstancedMesh(new THREE.SphereGeometry(0.04, 10, 8), photonMat, Math.max(1, absorbedRays.length));
  sparks.frustumCulled = false;
  sparks.userData.noOcclude = true;
  macroView.add(lightOnly(sparks));
  {
    const m = new THREE.Matrix4();
    const black = new THREE.Color(0, 0, 0);
    absorbedRays.forEach((r, k) => {
      const p = r.pts[r.pts.length - 1];
      sparks.setMatrixAt(k, m.makeTranslation(p[0], p[1], RZ + 0.02));
      sparks.setColorAt(k, black);
    });
    sparks.instanceMatrix.needsUpdate = true;
    // create the colour buffers now so the programs compile with them
    for (let k = 0; k < photons.count; k++) photons.setColorAt(k, black);
  }

  // macro label anchors
  const aRing = new THREE.Object3D();
  aRing.position.set(colX(3) + 0.23, Y.bm3[1], -0.02);
  macroView.add(aRing);
  const aRing5 = new THREE.Object3D();
  aRing5.position.set(colX(5) + 0.23, Y.bm2[1], 0.0);
  macroView.add(aRing5);
  const aGlass = new THREE.Object3D();
  aGlass.position.set(2.9, Y.glass[1], -0.4);
  glassGroup.add(aGlass);
  const aTft = new THREE.Object3D();
  aTft.position.set(colX(4) + 0.03, 0.27, 0.01);
  macroView.add(aTft);
  const pick = (col, deg) => rays.find((r) => r.col === col && r.deg === deg);
  const aSpread = new THREE.Object3D();
  {
    const r = pick(4, 40);
    const [a, b] = [r.pts[1], r.pts[2]];
    aSpread.position.set(a[0] + (b[0] - a[0]) * 0.55, a[1] + (b[1] - a[1]) * 0.55, RZ);
  }
  macroView.add(aSpread);
  const aBend = new THREE.Object3D();
  {
    const r = pick(4, 24);
    aBend.position.set(r.pts[1][0], r.pts[1][1], RZ);
  }
  macroView.add(aBend);
  const aAbsorb = new THREE.Object3D();
  {
    const r = pick(3, 32);
    const p = r.pts[r.pts.length - 1];
    aAbsorb.position.set(p[0], p[1], RZ);
  }
  macroView.add(aAbsorb);
  const aEscape = new THREE.Object3D();
  {
    const r = pick(3, 8);
    const [a, b] = [r.pts[1], r.pts[2]];
    aEscape.position.set(a[0] + (b[0] - a[0]) * 0.35, a[1] + (b[1] - a[1]) * 0.35, RZ);
  }
  macroView.add(aEscape);
  const aMode = new THREE.Object3D();
  aMode.position.set(2.4, Y.glass[1], -0.05);
  macroView.add(aMode);

  const _m = new THREE.Matrix4();
  const _c = new THREE.Color();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  function applyMacro() {
    glassGroup.position.y = st.lift * 1.3;
    for (let c = 0; c < 3; c++) {
      emitMats.wide[c].emissiveIntensity = 1.0 * st.wide;
      emitMats.narrow[c].emissiveIntensity = 1.0 * st.narrow;
      cfMats.wide[c].emissiveIntensity = 0.3 * st.wide;
      cfMats.narrow[c].emissiveIntensity = 0.3 * st.narrow;
    }
    const show = st.rays > 0.5;
    ribbons.visible = photons.visible = sparks.visible = show;
    if (!show) return;
    // ribbon colours: full along the inside, fading out in air
    segs.forEach((s, j) => {
      const ray = rays[s.ri];
      const b = (ray.narrow ? st.narrow : st.wide) * ray.weight * 0.55;
      _c.set(ray.colour);
      const outside = s.k === 1 && !ray.absorbed;
      const ca = b;
      const cb = outside ? 0 : b;
      for (let q = 0; q < 4; q++) {
        const w = q < 2 ? ca : cb;
        ribCol.set([_c.r * w, _c.g * w, _c.b * w], (j * 4 + q) * 3);
      }
    });
    ribGeo.attributes.color.needsUpdate = true;
    let n = 0;
    rays.forEach((ray) => {
      const drive = ray.narrow ? st.narrow : st.wide;
      for (const off of PHOTONS) {
        if (drive < 0.02) {
          photons.setMatrixAt(n, zero);
          photons.setColorAt(n, _c.setRGB(0, 0, 0));
          n++;
          continue;
        }
        const f = (st.flow * FLOW_LAPS + off + ray.phase) % 1;
        let s = f * ray.L;
        let k = 0;
        while (k < ray.lens.length - 1 && s > ray.lens[k]) s -= ray.lens[k++];
        const a = ray.pts[k];
        const b = ray.pts[k + 1];
        const t = Math.min(1, s / ray.lens[k]);
        _m.makeTranslation(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, RZ + 0.02);
        photons.setMatrixAt(n, _m);
        // every ray of a subpixel starts at one point: fade photons in over
        // the first stretch so they don't pile into one blob on the emitter
        const born = Math.min(1, (f * ray.L) / 0.14);
        const fade = (k === 1 && !ray.absorbed ? 1 - t : 1) * born * born;
        _c.set(ray.colour).multiplyScalar(drive * ray.weight * fade * 1.1);
        photons.setColorAt(n, _c);
        n++;
      }
    });
    photons.instanceMatrix.needsUpdate = true;
    if (photons.instanceColor) photons.instanceColor.needsUpdate = true;
    absorbedRays.forEach((r, k) => {
      _c.set(r.colour).multiplyScalar(0.9 * (r.narrow ? st.narrow : st.wide));
      sparks.setColorAt(k, _c);
    });
    if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
  }

  // ==========================================================================
  //  VIEW + STATE
  // ==========================================================================
  const views = { phone: phoneView, macro: macroView };
  let curView = null;
  function setView(v) {
    if (v === curView) return;
    curView = v;
    for (const [k, g] of Object.entries(views)) {
      const on = k === v;
      g.visible = on;
      g.traverse((o) => {
        if (o.isMesh) o.userData.noOcclude = !on || o === beam || o === ribbons || o === photons || o === sparks;
      });
    }
  }

  let privReadout = null;
  let meterReadout = null;
  let modeReadout = null;
  function apply() {
    setView(st.view);
    applyPhone();
    applyMacro();
    if (privReadout) privReadout.setText(st.priv > 0.5 ? 'Privacy display: on' : 'Privacy display: off');
    if (meterReadout) {
      const d = st.phi;
      let txt;
      if (d < 1) txt = '0°: 100% brightness';
      else if (Math.abs(d - 45) < 1) txt = '45°: 3.5% of head-on';
      else if (Math.abs(d - 60) < 1) txt = '60°: under 1%';
      else txt = `${Math.round(d)}°: measuring…`;
      meterReadout.setText(txt);
    }
    if (modeReadout) modeReadout.setText(st.wide > 0.5 ? 'Privacy off: both kinds lit' : 'Privacy on: wide ones dimmed');
  }
  function set(patch) {
    Object.assign(st, patch);
    apply();
  }
  function pin(patch) {
    Object.assign(st, DEFAULTS, patch);
    apply();
  }

  // ---- pose programs (pure in u; identical at u = 0 and 1) -------------------
  // the step cameras sit ~5-7 deg right of the screen normal, so -50 deg of
  // turn puts the screen ~55 deg off the viewer: dark with privacy on (<1%),
  // ~72% with it off
  const YAW_AWAY = -50;
  // hero: turn away with privacy OFF (bright, u=0.30), switch on head-on,
  // turn away again with privacy ON (dark, u=0.60)
  function heroLoop(u) {
    const away = win(u, 0.08, 0.2) - win(u, 0.4, 0.48) + win(u, 0.5, 0.56) - win(u, 0.74, 0.84);
    const priv = win(u, 0.48, 0.5) - win(u, 0.86, 0.92);
    set({ view: 'phone', yaw: YAW_AWAY * away, priv, meter: 0, banner: 0 });
  }
  // the light meter dwells at 0, 45 (u=0.30) and 60 (u=0.60) degrees
  function meterLoop(u) {
    const phi = 45 * win(u, 0.12, 0.24) + 15 * win(u, 0.46, 0.54) - 60 * win(u, 0.8, 0.95);
    set({ view: 'phone', yaw: 0, priv: 1, meter: 1, phi, banner: 0 });
  }
  // partial: the banner drops in, readable head-on (u=0.30), then the phone
  // turns away and only the banner goes black (u=0.60)
  function partialLoop(u) {
    const banner = win(u, 0.06, 0.14) - win(u, 0.88, 0.95);
    const away = win(u, 0.4, 0.5) - win(u, 0.78, 0.88);
    set({ view: 'phone', yaw: YAW_AWAY * away, priv: 0, meter: 0, banner });
  }
  // finale: one whole turn, privacy on
  function spinLoop(u) {
    set({ view: 'phone', yaw: -360 * u, priv: 1, meter: 0, banner: 0 });
  }
  // anatomy: the cover glass lifts off and settles back
  function liftLoop(u) {
    const lift = win(u, 0.1, 0.24) - win(u, 0.8, 0.94);
    set({ view: 'macro', lift, wide: 1, narrow: 1, rays: 0, flow: u });
  }
  function wideLoop(u) {
    set({ view: 'macro', lift: 0, wide: 1, narrow: 0, rays: 1, flow: u });
  }
  function narrowLoop(u) {
    set({ view: 'macro', lift: 0, wide: 0, narrow: 1, rays: 1, flow: u });
  }
  // switch: both lit (u=0.30), wide dimmed to a minimum (u=0.60)
  function switchLoop(u) {
    const wide = 1 - 0.96 * (win(u, 0.4, 0.5) - win(u, 0.85, 0.95));
    set({ view: 'macro', lift: 0, wide, narrow: 1, rays: 1, flow: u });
  }

  // ==========================================================================
  //  CALLOUTS
  // ==========================================================================
  const labels = calloutSets(['phone', 'pixels', 'wide', 'narrow', 'switch', 'measure', 'partial']);

  privReadout = labels.add('phone', aPriv, 'Privacy display: off', [0, 0, 0], 20, 70);
  labels.add('phone', aFilm, 'No film on the glass', [0, 0, 0], -15, 80);

  labels.add('pixels', emitAnchors[4], 'Wide subpixel', [0, 0, 0], -55, 90);
  labels.add('pixels', emitAnchors[5], 'Narrow subpixel', [0, 0, 0], 10, 50);
  labels.add('pixels', aRing5, 'Stacked black matrix', [0, 0, 0], 55, 80);
  labels.add('pixels', aGlass, 'Cover glass', [0, 0, 0], 30, 50);
  labels.add('pixels', aTft, 'Transistors', [0, 0, 0], -80, 70);

  labels.add('wide', emitAnchors[4], 'Wide subpixel', [0, 0, 0], -20, 70);
  labels.add('wide', aBend, 'Bends leaving the glass', [0, 0, 0], 10, 60);
  labels.add('wide', aSpread, 'Light reaches the side', [0, 0, 0], 20, 50);

  labels.add('narrow', emitAnchors[3], 'Narrow subpixel', [0, 0, 0], -25, 80);
  labels.add('narrow', aAbsorb, 'Steep light absorbed', [0, 0, 0], -10, 90);
  labels.add('narrow', aEscape, 'Straight light escapes', [0, 0, 0], 20, 60);
  labels.add('narrow', aRing, 'Stacked black matrix', [0, 0, 0], 40, 70);

  modeReadout = labels.add('switch', aMode, 'Privacy off: both kinds lit', [0, 0, 0], 30, 60);
  labels.add('switch', emitAnchors[4], 'Wide subpixel', [0, 0, 0], -25, 80);

  meterReadout = labels.add('measure', aMeter, '0°: 100% brightness', [0, 0, 0], 50, 60);
  labels.add('measure', aMast, 'Light meter', [0, 0, 0], -20, 60);

  labels.add('partial', aBanner, 'Pop-up: narrow only', [0, 0, 0], 35, 60);
  labels.add('partial', aRest, 'Rest: wide + narrow', [0, 0, 0], -10, 80);

  pin({});

  return {
    group,
    set,
    pin,
    heroLoop,
    meterLoop,
    partialLoop,
    spinLoop,
    liftLoop,
    wideLoop,
    narrowLoop,
    switchLoop,
    setLabels: labels.setLabels,
    parts: { turn, phone, screen, banner, meter, beam, macroView, glassGroup, ribbons, photons },
  };
}
