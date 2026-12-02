import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { materials, studioPlinth } from '../../framework/parts.js';
import { lathe, bladeRing } from '../../framework/geometry.js';
import { clamp01, smooth, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import { noAO } from '../../framework/vehicle.js';

// A generic narrow-body twinjet (A320-class proportions, no livery) on a
// display stand, with wind-tunnel smoke flowing past it.
//
// SCALE: 1 unit = 10 m. Plane-local frame: nose +x (so the air travels -x),
// y up, z = the right (starboard) wing.
//   length 3.76 · span 3.41 (+ sharklets) · fuselage Ø0.40 · fin top +0.76
//   wing: LE sweep 27°, dihedral 5°, root chord 0.61 → kink 0.38 (z 0.62)
//   → tip 0.15 (z 1.705); 122.6 m² at full scale
//   engines at z ±0.575, nacelle Ø0.22 × 0.42 · tailplane semi-span 0.62
//
// The airfoil everywhere is a Joukowski section, and the smoke is the EXACT 2D
// potential flow around that same section (circle-flow + Joukowski map + Kutta
// condition), traced by RK4 at build time. Upwash, downwash, the fast air over
// the top and the "top puffs arrive first" race all come out of the maths,
// not out of hand-drawn curves. Stall (separation) is the one thing potential
// flow cannot produce; it is drawn on top and the copy says so.
//
// ONE pose function: set({...}). `tick` is cumulative smoke slots: every
// particle system advances exactly one slot per tick, so any lap that adds a
// whole number of ticks (a multiple of PULSE for the puff race) wraps
// seamlessly. `fan` is cumulative fan turns.

const DEG = Math.PI / 180;

// ---- Joukowski airfoil ------------------------------------------------------
const MU_CLEAN = [-0.09, 0.07]; // ~12% thick, ~3.5% camber
const MU_HIGH = [-0.09, 0.17]; // slats + flaps out: far more camber
const MU_SYM = [-0.075, 0]; // tail surfaces: symmetric

function joukowski(mu) {
  const [mx, my] = mu;
  const a = Math.hypot(1 - mx, my);
  const th0 = Math.atan2(-my, 1 - mx);
  const M = 900;
  const P = [];
  for (let i = 0; i <= M; i++) {
    const th = th0 + (TAU * i) / M;
    const zx = mx + a * Math.cos(th);
    const zy = my + a * Math.sin(th);
    const d = zx * zx + zy * zy;
    P.push([zx + zx / d, zy - zy / d]);
  }
  let iLE = 0;
  for (let i = 0; i < P.length; i++) if (P[i][0] < P[iLE][0]) iLE = i;
  const Xle = P[iLE][0];
  const Yle = P[iLE][1];
  const ch = 2 - Xle;
  const norm = (arr) => {
    const c = [];
    const t = [];
    for (const [x, y] of arr) {
      const cc = (x - Xle) / ch;
      if (c.length && cc <= c[c.length - 1]) continue;
      c.push(cc);
      t.push((y - Yle) / ch);
    }
    return { c, t };
  };
  const up = norm(P.slice(0, iLE + 1).reverse());
  const lo = norm(P.slice(iLE));
  const interp = ({ c, t }, x) => {
    if (x <= c[0]) return t[0];
    if (x >= c[c.length - 1]) return t[t.length - 1];
    let lo2 = 0;
    let hi = c.length - 1;
    while (hi - lo2 > 1) {
      const m = (lo2 + hi) >> 1;
      if (c[m] <= x) lo2 = m;
      else hi = m;
    }
    return t[lo2] + ((t[hi] - t[lo2]) * (x - c[lo2])) / (c[hi] - c[lo2]);
  };
  return {
    mu,
    a,
    beta: Math.atan2(my, 1 - mx),
    Xle,
    Yle,
    ch,
    yU: (c) => interp(up, c),
    yL: (c) => interp(lo, c),
    // normalised section coords <-> Joukowski plane
    toJ: (c, t) => [Xle + c * ch, Yle + t * ch],
    fromJ: (X, Y) => [(X - Xle) / ch, (Y - Yle) / ch],
  };
}

// Complex velocity around the Joukowski airfoil at angle of attack alpha
// (freestream speed 1, airfoil fixed, wind tilted by alpha). Kutta condition
// sets the circulation: Γ = 4πa·sin(α+β).
function makeFlow(foil, alphaDeg) {
  const [mx, my] = foil.mu;
  const a = foil.a;
  const al = alphaDeg * DEG;
  const ca = Math.cos(al);
  const sa = Math.sin(al);
  const k = (4 * Math.PI * a * Math.sin(al + foil.beta)) / TAU;
  return (X, Y, out) => {
    const re = X * X - Y * Y - 4;
    const im = 2 * X * Y;
    const r = Math.hypot(re, im);
    const sx = Math.sqrt(Math.max(0, (r + re) / 2));
    let sy = Math.sqrt(Math.max(0, (r - re) / 2));
    if (im < 0) sy = -sy;
    let zx = (X + sx) / 2;
    let zy = (Y + sy) / 2;
    const z2x = (X - sx) / 2;
    const z2y = (Y - sy) / 2;
    const d1 = (zx - mx) ** 2 + (zy - my) ** 2;
    const d2 = (z2x - mx) ** 2 + (z2y - my) ** 2;
    if (d2 > d1) {
      zx = z2x;
      zy = z2y;
    }
    const inside = Math.max(d1, d2) < a * a;
    const wx = zx - mx;
    const wy = zy - my;
    const w2 = wx * wx + wy * wy;
    const iwx = wx / w2;
    const iwy = -wy / w2;
    const iw2x = iwx * iwx - iwy * iwy;
    const iw2y = 2 * iwx * iwy;
    const tx = a * a * (ca * iw2x - sa * iw2y);
    const ty = a * a * (ca * iw2y + sa * iw2x);
    const Wx = ca - tx - k * iwy;
    const Wy = -sa - ty + k * iwx;
    const z2 = zx * zx + zy * zy;
    const izx = zx / z2;
    const izy = -zy / z2;
    const Jx = 1 - (izx * izx - izy * izy);
    const Jy = -2 * izx * izy;
    const jj = Math.max(1e-9, Jx * Jx + Jy * Jy);
    out[0] = (Wx * Jx + Wy * Jy) / jj;
    out[1] = -(Wy * Jx - Wx * Jy) / jj;
    out[2] = inside ? 1 : 0;
    return out;
  };
}

// Streamlines released together from a vertical rake upstream (perpendicular
// to the wind), traced with RK4, stored as normalised section coords (c, t)
// plus local speed — so tables at different alphas / cambers lerp cleanly.
const SEEDS = [-2.0, -1.45, -1.0, -0.65, -0.4, -0.2, 0.0, 0.18, 0.36, 0.56, 0.8, 1.08, 1.42, 1.85];
const X0 = -5.4;
const DT = 0.04;
const NS = 330; // samples per stream (13.2 time units)
function traceTable(foil, alphaDeg) {
  const vel = makeFlow(foil, alphaDeg);
  const al = alphaDeg * DEG;
  const ca = Math.cos(al);
  const sa = Math.sin(al);
  const v = [0, 0, 0];
  const out = [];
  for (const y0 of SEEDS) {
    const arr = new Float32Array(NS * 3);
    let X = X0 * ca - y0 * sa;
    let Y = X0 * sa + y0 * ca;
    for (let i = 0; i < NS; i++) {
      vel(X, Y, v);
      const [c, t] = foil.fromJ(X, Y);
      arr[i * 3] = c;
      arr[i * 3 + 1] = t;
      arr[i * 3 + 2] = Math.hypot(v[0], v[1]);
      const k1x = v[0], k1y = v[1];
      vel(X + (k1x * DT) / 2, Y + (k1y * DT) / 2, v);
      const k2x = v[0], k2y = v[1];
      vel(X + (k2x * DT) / 2, Y + (k2y * DT) / 2, v);
      const k3x = v[0], k3y = v[1];
      vel(X + k3x * DT, Y + k3y * DT, v);
      X += ((k1x + 2 * k2x + 2 * k3x + v[0]) * DT) / 6;
      Y += ((k1y + 2 * k2y + 2 * k3y + v[1]) * DT) / 6;
    }
    out.push(arr);
  }
  return out;
}

// ---- pressure colour: Cp = 1 - (v/V)^2 --------------------------------------
const WARM = new THREE.Color(0xff7a3d);
const COLD = new THREE.Color(0x2f86ff);
const NEUTRAL = new THREE.Color(0xe4eaf2);
function pressureColor(cp, out = new THREE.Color()) {
  if (cp >= 0) return out.copy(NEUTRAL).lerp(WARM, Math.min(1, cp / 0.6));
  return out.copy(NEUTRAL).lerp(COLD, Math.min(1, -cp / 1.1));
}

// ---- geometry helpers -------------------------------------------------------
function gridGeo(nu, nv, fn, uvFn) {
  const pos = [];
  const uv = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      pos.push(...fn(i / nu, j / nv));
      if (uvFn) uv.push(...uvFn(i / nu, j / nv));
    }
  const idx = [];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c = a + nu + 1;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uvFn) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Fuselage paint map, painted in (length, angle) space: u runs tail→nose,
// v runs once round the barrel from the right-side waterline (ph = 0) over the
// crown. Panel seams, door and hatch outlines, a light belly. Kept faint: it
// should read as a skin that was built, not as a drawing on it.
function fuselageMap(winPh) {
  const W = 4096;
  const H = 1024;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  const X = (x) => ((x - TAIL_X) / (NOSE_X - TAIL_X)) * W;
  const Y = (ph) => (1 - ph / TAU) * H;
  g.fillStyle = '#f4f6f8';
  g.fillRect(0, 0, W, H);
  // belly: a cool light grey under both waterlines, soft-edged
  const belly = g.createLinearGradient(0, Y(Math.PI + 0.12), 0, Y(Math.PI + 0.42));
  belly.addColorStop(0, 'rgba(206,212,219,0)');
  belly.addColorStop(1, 'rgba(206,212,219,1)');
  g.fillStyle = belly;
  g.fillRect(0, Y(Math.PI + 0.42), W, Y(Math.PI + 0.12) - Y(Math.PI + 0.42));
  const belly2 = g.createLinearGradient(0, Y(TAU - 0.12), 0, Y(TAU - 0.42));
  belly2.addColorStop(0, 'rgba(206,212,219,0)');
  belly2.addColorStop(1, 'rgba(206,212,219,1)');
  g.fillStyle = belly2;
  g.fillRect(0, Y(TAU - 0.12), W, Y(TAU - 0.42) - Y(TAU - 0.12));
  g.fillStyle = 'rgb(206,212,219)';
  g.fillRect(0, Y(TAU - 0.42), W, Y(Math.PI + 0.42) - Y(TAU - 0.42));
  // circumferential frame seams every ~2.5 m, lap joints along the barrel
  g.strokeStyle = 'rgba(70,80,92,0.16)';
  g.lineWidth = 1.6;
  for (let x = -1.7; x < 1.75; x += 0.25) {
    g.beginPath();
    g.moveTo(X(x), 0);
    g.lineTo(X(x), H);
    g.stroke();
  }
  for (const ph of [0.95, Math.PI - 0.95, Math.PI / 2, -0.55 + TAU, Math.PI + 0.55]) {
    g.beginPath();
    g.moveTo(X(-1.5), Y(ph));
    g.lineTo(X(1.62), Y(ph));
    g.stroke();
  }
  // doors and hatches: rounded outlines with a darker hinge-side seam
  const outline = (x, ph, w, h, r, a = 0.42) => {
    const x0 = X(x - w / 2);
    const x1 = X(x + w / 2);
    const y0 = Y(ph + h / 2);
    const y1 = Y(ph - h / 2);
    g.strokeStyle = `rgba(55,64,76,${a})`;
    g.lineWidth = 2.4;
    g.beginPath();
    g.roundRect(x0, y0, x1 - x0, y1 - y0, r);
    g.stroke();
  };
  for (const sd of [0, 1]) {
    const wph = sd ? Math.PI - winPh : winPh;
    for (const x of [1.12, -0.92]) outline(x, wph - 0.17, 0.08, 0.98, 14);
    for (const x of [0.16, 0.1]) outline(x, wph, 0.05, 0.36, 10, 0.32); // overwing exits
  }
  // cargo doors, lower right side
  for (const x of [0.78, -0.55]) outline(x, -0.42 + TAU, 0.17, 0.5, 8, 0.3);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// flip a geometry's winding if its normals point away from `expect` at `at`
function orient(geo, at, expect) {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < p.count; i++) {
    const d = (p.getX(i) - at.x) ** 2 + (p.getY(i) - at.y) ** 2 + (p.getZ(i) - at.z) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  const dot = n.getX(best) * expect.x + n.getY(best) * expect.y + n.getZ(best) * expect.z;
  if (dot < 0) {
    const ix = geo.index.array;
    for (let i = 0; i < ix.length; i += 3) {
      const t = ix[i + 1];
      ix[i + 1] = ix[i + 2];
      ix[i + 2] = t;
    }
    geo.index.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return geo;
}

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const sub = (a, b) => new THREE.Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// A closed lifting-surface piece: chord range [c0, c1] of the section, lofted
// through spanwise stations `ss`. place(c, t, s) → [x, y, z]. Upper, lower,
// cut faces and end caps carry their own vertices so the creases stay sharp.
function surfacePiece(foil, ss, c0, c1, place, n = 34) {
  const cs = [];
  for (let k = 0; k <= n; k++) cs.push(c0 + ((c1 - c0) * (1 - Math.cos((Math.PI * k) / n))) / 2);
  const ns = ss.length - 1;
  const sAt = (v) => {
    const f = v * ns;
    const i = Math.min(ns - 1, Math.floor(f));
    return ss[i] + (ss[i + 1] - ss[i]) * (f - i);
  };
  const parts = [];
  const sm = sAt(0.5);
  const cm = (c0 + c1) / 2;
  const up = gridGeo(n, ns, (u, v) => place(cs[Math.round(u * n)], foil.yU(cs[Math.round(u * n)]), sAt(v)));
  parts.push(orient(up, V(place(cm, foil.yU(cm), sm)), sub(place(cm, foil.yU(cm) + 0.05, sm), place(cm, foil.yU(cm), sm))));
  const lo = gridGeo(n, ns, (u, v) => place(cs[Math.round(u * n)], foil.yL(cs[Math.round(u * n)]), sAt(v)));
  parts.push(orient(lo, V(place(cm, foil.yL(cm), sm)), sub(place(cm, foil.yL(cm) - 0.05, sm), place(cm, foil.yL(cm), sm))));
  const face = (c, dir) => {
    const g = gridGeo(1, ns, (u, v) => place(c, u ? foil.yU(c) : foil.yL(c), sAt(v)));
    const tm = (foil.yU(c) + foil.yL(c)) / 2;
    return orient(g, V(place(c, tm, sm)), sub(place(c + dir * 0.05, tm, sm), place(c, tm, sm)));
  };
  if (c0 > 0.001) parts.push(face(c0, -1));
  if (foil.yU(c1) - foil.yL(c1) > 0.002) parts.push(face(c1, 1));
  // end caps
  const ring = [];
  for (const c of cs) ring.push([c, foil.yU(c)]);
  for (let k = cs.length - 1; k >= 0; k--) ring.push([cs[k], foil.yL(cs[k])]);
  const clean = ring.filter((p, i) => {
    const q = ring[(i + 1) % ring.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-5;
  });
  const tris = THREE.ShapeUtils.triangulateShape(
    clean.map(([c, t]) => new THREE.Vector2(c, t)),
    [],
  );
  for (const [s, sOther] of [
    [ss[0], ss[1]],
    [ss[ns], ss[ns - 1]],
  ]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(clean.flatMap(([c, t]) => place(c, t, s)), 3));
    g.setIndex(tris.flat());
    g.computeVertexNormals();
    const tm = (foil.yU(cm) + foil.yL(cm)) / 2;
    parts.push(orient(g, V(place(cm, tm, s)), sub(place(cm, tm, s), place(cm, tm, sOther))));
  }
  return mergeGeometries(parts);
}

// ---- planform ---------------------------------------------------------------
const FR = 0.1975; // fuselage half-width
const FRY = 0.205; // fuselage half-height
const NOSE_X = 1.88;
const TAIL_X = -1.88;
const NOSE_START = 1.36;
const TAIL_START = -0.78;
function fus(x) {
  if (x > NOSE_START) {
    const u = clamp01((x - NOSE_START) / (NOSE_X - NOSE_START));
    const k = Math.pow(Math.max(0, 1 - u ** 2.1), 0.5);
    return { yc: -0.05 * smooth(u), rz: FR * k, ry: FRY * k };
  }
  if (x < TAIL_START) {
    const u = clamp01((TAIL_START - x) / (TAIL_START - TAIL_X));
    const k = 1 - 0.86 * u ** 1.5;
    const ry = FRY * k;
    return { yc: FRY * (1 - 0.1 * u) - ry, rz: FR * k, ry };
  }
  return { yc: 0, rz: FR, ry: FRY };
}

const WING_Y0 = -0.115;
const DIHEDRAL = Math.tan(5.1 * DEG);
const SWEEP = Math.tan(27 * DEG);
const X_LE0 = 0.43;
const KINK = 0.62;
const TIP = 1.705;
const INC = 4; // section angle to the airstream in cruise, degrees
const xLE = (z) => X_LE0 - SWEEP * z;
const chord = (z) => (z <= KINK ? 0.61 - ((0.61 - 0.38) * z) / KINK : 0.38 - ((0.38 - 0.15) * (z - KINK)) / (TIP - KINK));
const yW = (z) => WING_Y0 + DIHEDRAL * z;
const ci = Math.cos(INC * DEG);
const si = Math.sin(INC * DEG);
function wingPlace(c, t, z) {
  const ch = chord(z);
  const dx = -c * ch;
  const dy = t * ch;
  return [xLE(z) + dx * ci - dy * si, yW(z) + dx * si + dy * ci, z];
}

// tailplane + fin
const H_Y = fus(-1.5).yc;
const hLE = (z) => -1.31 - Math.tan(29 * DEG) * z;
const hCh = (z) => 0.34 - (0.21 * z) / 0.62;
const hPlace = (c, t, z) => [hLE(z) - c * hCh(z), H_Y + Math.tan(6 * DEG) * z + t * hCh(z), z];
const FIN_BASE = 0.15;
const FIN_H = 0.61;
const fLE = (h) => -1.1 - Math.tan(34 * DEG) * h;
const fCh = (h) => 0.6 - (0.38 * h) / FIN_H;
const finPlace = (c, t, h) => [fLE(h) - c * fCh(h), FIN_BASE + h, t * fCh(h)];

// engine
const ENG_Z = 0.575;
const ENG_X = 0.3;
const ENG_Y = yW(ENG_Z) - 0.142;

// stand: the plane pivots on a ball joint under the rear fuselage
const PLANE_Y = 1.25; // fuselage centreline height, world
const PIV_L = new THREE.Vector3(-0.3, -FRY - 0.035, 0); // pivot, plane-local
const CUT_Z = 0.95; // where the wing is sliced open

export function buildAirplane({ scene }) {
  const group = new THREE.Group();
  scene.add(group);

  const foil = joukowski(MU_CLEAN);
  const foilHi = joukowski(MU_HIGH);
  const foilSym = joukowski(MU_SYM);

  // ---- materials -----------------------------------------------------------
  const paint = materials.paintedMetal(0xf1f3f5);
  paint.clearcoat = 0.55;
  paint.clearcoatRoughness = 0.22;
  paint.roughness = 0.4;
  const wingMat = materials.paintedMetal(0xbfc5cc);
  wingMat.clearcoat = 0.3;
  wingMat.clearcoatRoughness = 0.35;
  wingMat.roughness = 0.5;
  wingMat.metalness = 0.35;
  const deviceMat = wingMat.clone();
  deviceMat.color.set(0xadb4bc);
  const finMat = materials.paintedMetal(0x1f3552);
  finMat.clearcoat = 0.5;
  finMat.roughness = 0.42;
  const lipMat = materials.brushedSteel(0xd5dade);
  lipMat.roughness = 0.75;
  const darkMat = new THREE.MeshPhysicalMaterial({ color: 0x15181d, roughness: 0.7, metalness: 0.2 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0d1520, roughness: 0.12, metalness: 0.4, clearcoat: 0.6 });
  const metalMat = materials.aluminum(0x9aa1a9);
  metalMat.roughness = 0.85;
  const bladeMat = new THREE.MeshPhysicalMaterial({ color: 0xb4bcc6, roughness: 0.32, metalness: 0.75, emissive: 0x1b2026 });

  // ---- stand ---------------------------------------------------------------
  const pivotW = new THREE.Vector3(PIV_L.x, PLANE_Y + PIV_L.y, 0);
  const plinth = studioPlinth({ w: 1.15, h: 0.12, d: 0.72, bevel: 0.04 });
  plinth.position.x = pivotW.x;
  group.add(plinth);
  const standMat = materials.brushedSteel(0xc4cad1);
  standMat.roughness = 0.6;
  const rodLen = pivotW.y - 0.12;
  const rodMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.022, rodLen, 24), standMat);
  rodMesh.position.set(pivotW.x, 0.12 + rodLen / 2, 0);
  rodMesh.castShadow = true;
  group.add(rodMesh);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.028, 24, 16), standMat);
  ball.position.copy(pivotW);
  group.add(ball);

  const pivot = new THREE.Group();
  pivot.position.copy(pivotW);
  pivot.rotation.order = 'YZX';
  group.add(pivot);
  const plane = new THREE.Group();
  plane.position.copy(PIV_L).multiplyScalar(-1);
  pivot.add(plane);
  const saddle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.05, 24), standMat);
  saddle.position.set(PIV_L.x, -FRY + 0.005, 0);
  plane.add(saddle);

  // ---- fuselage ------------------------------------------------------------
  const xs = [];
  for (let i = 0; i <= 50; i++) xs.push(TAIL_X + ((TAIL_START - TAIL_X) * i) / 50);
  for (let i = 1; i < 60; i++) xs.push(TAIL_START + ((NOSE_START - TAIL_START) * i) / 60);
  for (let i = 0; i <= 44; i++) xs.push(NOSE_START + (NOSE_X - NOSE_START) * Math.sin((Math.PI / 2) * (i / 44)));
  const RAD = 64;
  const fusAt = (x, ph, off = 0) => {
    const f = fus(x);
    return [x, f.yc + (f.ry + off) * Math.sin(ph), (f.rz + off) * Math.cos(ph)];
  };
  const fusGeo = gridGeo(
    RAD,
    xs.length - 1,
    (u, v) => fusAt(xs[Math.round(v * (xs.length - 1))], u * TAU),
    (u, v) => [(xs[Math.round(v * (xs.length - 1))] - TAIL_X) / (NOSE_X - TAIL_X), u],
  );
  orient(fusGeo, new THREE.Vector3(0, FRY, 0), new THREE.Vector3(0, 1, 0));
  const fusPaint = paint.clone();
  fusPaint.map = fuselageMap(Math.asin(0.36));
  const fuselage = new THREE.Mesh(fusGeo, fusPaint);
  fuselage.castShadow = true;
  plane.add(fuselage);
  {
    const f = fus(TAIL_X);
    const apu = new THREE.Mesh(new THREE.CylinderGeometry(f.rz * 0.8, f.rz, 0.03, 24).rotateZ(Math.PI / 2), darkMat);
    apu.position.set(TAIL_X - 0.012, f.yc, 0);
    plane.add(apu);
  }
  // belly fairing over the wing box
  const fairing = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), paint);
  fairing.scale.set(0.62, 0.1, 0.215);
  fairing.position.set(0.1, -0.16, 0);
  fairing.castShadow = true;
  plane.add(fairing);

  // passenger windows
  {
    const sh = new THREE.Shape();
    const w = 0.0105;
    const h = 0.0155;
    const r = 0.007;
    sh.moveTo(-w + r, -h);
    sh.lineTo(w - r, -h);
    sh.quadraticCurveTo(w, -h, w, -h + r);
    sh.lineTo(w, h - r);
    sh.quadraticCurveTo(w, h, w - r, h);
    sh.lineTo(-w + r, h);
    sh.quadraticCurveTo(-w, h, -w, h - r);
    sh.lineTo(-w, -h + r);
    sh.quadraticCurveTo(-w, -h, -w + r, -h);
    const wins = [];
    for (let x = 1.2; x > -0.98; x -= 0.0533) {
      if (Math.abs(x - 1.12) < 0.05 || Math.abs(x + 0.92) < 0.04) continue;
      wins.push(x);
    }
    const inst = new THREE.InstancedMesh(new THREE.ShapeGeometry(sh, 3), glassMat, wins.length * 2);
    const ph = Math.asin(0.36);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    let k = 0;
    for (const x of wins)
      for (const sd of [1, -1]) {
        const p = fusAt(x, sd > 0 ? ph : Math.PI - ph, 0.0012);
        const n = new THREE.Vector3(0, Math.sin(ph), sd * Math.cos(ph)).normalize();
        q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        m.compose(V(p), q, one);
        inst.setMatrixAt(k++, m);
      }
    plane.add(inst);
  }
  // cockpit windows: six panes in one band that slants forward over the nose.
  // Every pane is cut by the SAME edge rule, so their tops and bottoms line up.
  {
    const panes = [
      [0.36, 0.66],
      [0.71, 1.06],
      [1.11, Math.PI / 2 - 0.018],
    ];
    const cockpitMat = glassMat.clone();
    cockpitMat.side = THREE.DoubleSide; // mirrored panes wind the other way
    const edge = (ang) => {
      const k = Math.sin(ang) ** 1.5;
      const x0 = 1.655 + 0.058 * k;
      return [x0, x0 + 0.058 - 0.01 * k];
    };
    for (const [a0, a1] of panes)
      for (const mir of [false, true]) {
        const g = gridGeo(12, 6, (u, v) => {
          const ang = a0 + (a1 - a0) * u;
          const [x0, x1] = edge(ang);
          return fusAt(x0 + (x1 - x0) * v, mir ? Math.PI - ang : ang, 0.0015);
        });
        plane.add(new THREE.Mesh(g, cockpitMat));
      }
  }

  // ---- wings ---------------------------------------------------------------
  // Spanwise panels between breakpoints; each knows which slat / flap /
  // aileron sits on it. Devices are rigid groups hinged on their own line.
  const BREAKS = [0, 0.24, 0.52, 0.62, CUT_Z, 1.15, 1.18, 1.5, 1.62, TIP];
  const DEVICES = {
    slatIn: { kind: 'slat', z0: 0.24, z1: 0.52 },
    slatOut: { kind: 'slat', z0: 0.62, z1: 1.62 },
    flapIn: { kind: 'flap', z0: 0.24, z1: 0.62 },
    flapOut: { kind: 'flap', z0: 0.62, z1: 1.15 },
    aileron: { kind: 'aileron', z0: 1.18, z1: 1.5 },
  };
  const C_SLAT = 0.13;
  const C_FLAP = 0.72;
  const C_AIL = 0.76;

  function buildWing(right) {
    const side = new THREE.Group();
    const outboard = []; // right wing only: hidden when the wing is cut
    const dev = {};
    for (const [key, d] of Object.entries(DEVICES)) {
      const cH = d.kind === 'slat' ? 0.06 : d.kind === 'flap' ? C_FLAP : C_AIL;
      const pIn = V(wingPlace(cH, 0, d.z0));
      const pOut = V(wingPlace(cH, 0, d.z1));
      const g = new THREE.Group();
      g.position.copy(pIn);
      side.add(g);
      dev[key] = { ...d, g, p0: pIn.clone(), axis: pOut.clone().sub(pIn).normalize(), chord: chord((d.z0 + d.z1) / 2) };
    }
    for (let i = 0; i < BREAKS.length - 1; i++) {
      const za = BREAKS[i];
      const zb = BREAKS[i + 1];
      const zm = (za + zb) / 2;
      const find = (kind) => Object.entries(dev).find(([, d]) => d.kind === kind && zm > d.z0 && zm < d.z1);
      const slat = find('slat');
      const flap = find('flap');
      const ail = find('aileron');
      const c0 = slat ? C_SLAT : 0;
      const c1 = flap ? C_FLAP : ail ? C_AIL : 1;
      const isOut = right && za >= CUT_Z - 1e-6;
      const fixed = new THREE.Mesh(surfacePiece(foil, [za, zb], c0, c1, wingPlace), wingMat);
      fixed.castShadow = true;
      side.add(fixed);
      if (isOut) outboard.push(fixed);
      const piece = (entry, a, b, mat) => {
        const [, d] = entry;
        const geo = surfacePiece(foil, [za, zb], a, b, wingPlace, 22);
        geo.translate(-d.p0.x, -d.p0.y, -d.p0.z);
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = true;
        d.g.add(m);
        if (isOut) outboard.push(m);
      };
      if (slat) piece(slat, 0, C_SLAT, lipMat);
      if (flap) piece(flap, C_FLAP, 1, deviceMat);
      if (ail) piece(ail, C_AIL, 1, deviceMat);
    }
    // sharklet: blends up out of the tip
    {
      const z0 = TIP;
      const c0 = chord(TIP);
      const R0 = 0.055;
      const H = 0.24;
      const sharkPlace = (c, t, s) => {
        // s: 0 at the tip → 1 at the top. First 35%: a quarter-arc bend.
        let py;
        let pz;
        let g;
        const sa = 0.35;
        if (s < sa) {
          g = (s / sa) * 80 * DEG;
          py = R0 * (1 - Math.cos(g));
          pz = R0 * Math.sin(g);
        } else {
          g = 80 * DEG;
          const L = ((s - sa) / (1 - sa)) * (H - R0);
          py = R0 * (1 - Math.cos(g)) + L * Math.sin(g);
          pz = R0 * Math.sin(g) + L * Math.cos(g);
        }
        const ch = c0 * (1 - 0.62 * s);
        const x0 = xLE(z0) - 0.22 * Math.max(0, s - 0.2);
        const [bx, by] = wingPlace(0, 0, z0);
        const dx = x0 - xLE(z0);
        const n = [Math.cos(g), -Math.sin(g)]; // thickness direction in (y, z)
        return [bx + dx - c * ch, by + py + t * ch * n[0], z0 + pz + t * ch * n[1]];
      };
      const ss = [];
      for (let k = 0; k <= 14; k++) ss.push(k / 14);
      const sk = new THREE.Mesh(surfacePiece(foil, ss, 0, 1, sharkPlace, 24), finMat);
      sk.castShadow = true;
      side.add(sk);
      if (right) outboard.push(sk);
      side.userData.sharkTop = V(sharkPlace(0.5, 0, 1));
    }
    // flap-track fairings: the canoe pods under the wing that carry the flap tracks
    for (const zt of [0.42, 0.85, 1.08]) {
      const ch = chord(zt);
      const canoe = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), paint);
      canoe.scale.set(0.42 * ch, 0.045 * ch + 0.006, 0.012);
      const [cx, cy] = wingPlace(0.92, foil.yL(0.92) - 0.035, zt);
      canoe.position.set(cx, cy, zt);
      canoe.rotation.z = INC * DEG;
      canoe.castShadow = true;
      side.add(canoe);
      if (right && zt > CUT_Z) outboard.push(canoe);
    }
    // pylon
    {
      const sh = new THREE.Shape();
      sh.moveTo(ENG_X + 0.17, ENG_Y + 0.085);
      sh.lineTo(ENG_X + 0.02, yW(ENG_Z) - 0.02);
      sh.lineTo(xLE(ENG_Z) - 0.22, yW(ENG_Z) - 0.04);
      sh.lineTo(ENG_X - 0.3, ENG_Y + 0.06);
      sh.lineTo(ENG_X - 0.12, ENG_Y + 0.1);
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 3 });
      geo.translate(0, 0, ENG_Z - 0.011);
      const py = new THREE.Mesh(geo, paint);
      py.castShadow = true;
      side.add(py);
    }
    if (!right) side.scale.z = -1;
    plane.add(side);
    return { side, dev, outboard };
  }
  const wingR = buildWing(true);
  const wingL = buildWing(false);

  // ---- tailplane, fin --------------------------------------------------------
  function buildTailHalf(right) {
    const side = new THREE.Group();
    const e0 = 0.06;
    const e1 = 0.58;
    const cH = 0.7;
    const fixedA = new THREE.Mesh(surfacePiece(foilSym, [0, e0], 0, 1, hPlace, 24), wingMat);
    const fixedB = new THREE.Mesh(surfacePiece(foilSym, [e0, e1], 0, cH, hPlace, 24), wingMat);
    const fixedC = new THREE.Mesh(surfacePiece(foilSym, [e1, 0.62], 0, 1, hPlace, 24), wingMat);
    for (const m of [fixedA, fixedB, fixedC]) {
      m.castShadow = true;
      side.add(m);
    }
    const p0 = V(hPlace(cH, 0, e0));
    const p1 = V(hPlace(cH, 0, e1));
    const g = new THREE.Group();
    g.position.copy(p0);
    const geo = surfacePiece(foilSym, [e0, e1], cH, 1, hPlace, 18);
    geo.translate(-p0.x, -p0.y, -p0.z);
    const em = new THREE.Mesh(geo, deviceMat);
    em.castShadow = true;
    g.add(em);
    side.add(g);
    if (!right) side.scale.z = -1;
    plane.add(side);
    return { g, axis: p1.clone().sub(p0).normalize(), mesh: em };
  }
  const elevR = buildTailHalf(true);
  const elevL = buildTailHalf(false);

  const rudder = (() => {
    const r0 = 0.05;
    const r1 = 0.57;
    const cR = 0.68;
    for (const [a, b, c1] of [
      [-0.06, r0, 1],
      [r0, r1, cR],
      [r1, FIN_H, 1],
    ]) {
      const m = new THREE.Mesh(surfacePiece(foilSym, [a, b], 0, c1, finPlace, 26), finMat);
      m.castShadow = true;
      plane.add(m);
    }
    const p0 = V(finPlace(cR, 0, r0));
    const p1 = V(finPlace(cR, 0, r1));
    const g = new THREE.Group();
    g.position.copy(p0);
    const geo = surfacePiece(foilSym, [r0, r1], cR, 1, finPlace, 18);
    geo.translate(-p0.x, -p0.y, -p0.z);
    const m = new THREE.Mesh(geo, finMat);
    m.castShadow = true;
    g.add(m);
    plane.add(g);
    return { g, axis: p1.clone().sub(p0).normalize(), mesh: m };
  })();

  // ---- small real details: nav lights, beacons, antennas, pitot probes --------
  {
    const lamp = (color, intensity) =>
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.3 });
    const add = (mesh, x, y, z) => {
      mesh.position.set(x, y, z);
      plane.add(mesh);
      return mesh;
    };
    const lens = new THREE.SphereGeometry(0.0085, 16, 10);
    // position lights sit in the wingtip leading edges: red left, green right
    const [tx, ty] = wingPlace(0.12, foil.yU(0.12) * 0.5, TIP - 0.01);
    add(new THREE.Mesh(lens, lamp(0x2bff7a, 2.6)), tx, ty, TIP - 0.01);
    add(new THREE.Mesh(lens, lamp(0xff3030, 2.6)), tx, ty, -(TIP - 0.01));
    add(new THREE.Mesh(lens, lamp(0xfff6e8, 2.2)), TAIL_X - 0.026, fus(TAIL_X).yc, 0);
    // anti-collision beacons, top and belly
    const beacon = new THREE.SphereGeometry(0.011, 16, 8, 0, TAU, 0, Math.PI / 2);
    add(new THREE.Mesh(beacon, lamp(0xff2a1a, 2.2)), 0.2, FRY - 0.002, 0);
    add(new THREE.Mesh(beacon, lamp(0xff2a1a, 2.2)), -0.45, -FRY + 0.002, 0).rotation.x = Math.PI;
    // blade antennas: swept fins on the crown and the belly
    const blade = new THREE.Shape();
    blade.moveTo(0.02, 0);
    blade.lineTo(-0.012, 0.034);
    blade.lineTo(-0.024, 0.034);
    blade.lineTo(-0.02, 0);
    blade.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(blade, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.001, bevelSegments: 2 });
    bladeGeo.translate(0, 0, -0.002);
    for (const x of [0.75, -0.2]) add(new THREE.Mesh(bladeGeo, paint), x, FRY - 0.003, 0).castShadow = true;
    add(new THREE.Mesh(bladeGeo, paint), 0.55, -FRY + 0.003, 0).rotation.x = Math.PI;
    // pitot probes either side of the nose
    const pitot = new THREE.CylinderGeometry(0.0018, 0.0026, 0.03, 10).rotateZ(-Math.PI / 2);
    for (const sd of [1, -1]) {
      const p = fusAt(1.6, sd > 0 ? 0.15 : Math.PI - 0.15);
      add(new THREE.Mesh(pitot, metalMat), p[0] + 0.012, p[1], p[2] + sd * 0.008);
    }
  }

  // ---- engines ---------------------------------------------------------------
  // CFM56-class: 36-blade fan behind an open inlet, fan cowl, core cowl, plug.
  const toX = (geo) => geo.rotateZ(-Math.PI / 2); // lathe axis +y → +x
  function buildEngine(zSign) {
    const e = new THREE.Group();
    e.position.set(ENG_X, ENG_Y, zSign * ENG_Z);
    // lip: rolls from the outer cowl round the front into the duct
    const lipProfile = [];
    for (let k = 0; k <= 14; k++) {
      const a = (Math.PI * k) / 14; // 0 = outer, π = inner
      lipProfile.push([0.0975 + 0.0085 * Math.cos(a), 0.196 + 0.012 * Math.sin(a)]);
    }
    // polished intake lip: brushed round the ring (lathe U wraps the
    // circumference, so rotation 0 runs the grain the way it is really buffed)
    const lipAniso = materials.anisoSteel(0xd5dade, 0);
    lipAniso.roughness = 0.55;
    const lip = lathe(lipProfile, lipAniso, 64);
    toX(lip.geometry);
    const cowl = lathe(
      [
        [0.104, -0.105],
        [0.106, -0.07],
        [0.11, 0.0],
        [0.1115, 0.07],
        [0.1095, 0.14],
        [0.106, 0.196],
      ],
      paint,
      64,
    );
    toX(cowl.geometry);
    const ductMat = darkMat.clone();
    ductMat.side = THREE.BackSide;
    const duct = lathe(
      [
        [0.086, -0.105],
        [0.087, 0.05],
        [0.089, 0.196],
      ],
      ductMat,
      64,
    );
    toX(duct.geometry);
    // trailing-edge ring closes the fan cowl
    const rim = lathe(
      [
        [0.086, -0.105],
        [0.104, -0.105],
      ],
      darkMat,
      64,
    );
    toX(rim.geometry);
    const core = lathe(
      [
        [0.047, -0.235],
        [0.058, -0.19],
        [0.066, -0.11],
        [0.064, -0.06],
      ],
      metalMat,
      48,
    );
    toX(core.geometry);
    const plug = lathe(
      [
        [0.0, -0.3],
        [0.012, -0.29],
        [0.026, -0.26],
        [0.03, -0.225],
      ],
      materials.heatBluedSteel('v'),
      40,
    );
    toX(plug.geometry);
    const coreFace = new THREE.Mesh(new THREE.CircleGeometry(0.087, 48).rotateY(Math.PI / 2), darkMat);
    coreFace.position.x = 0.085;
    const fan = new THREE.Group();
    fan.position.x = 0.14;
    const ring = bladeRing({ blades: 36, hubR: 0.028, span: 0.058, chord: 0.026, chordTip: 0.03, camber: 0.05, twist: 0.95, twistTip: 0.45 }, bladeMat);
    ring.group.rotation.y = Math.PI / 2;
    fan.add(ring.group);
    const spinner = lathe(
      [
        [0.03, -0.01],
        [0.029, 0.01],
        [0.022, 0.03],
        [0.01, 0.045],
        [0.0, 0.05],
      ],
      new THREE.MeshPhysicalMaterial({ color: 0x24282e, roughness: 0.3, metalness: 0.7, clearcoat: 0.5 }),
      40,
    );
    toX(spinner.geometry);
    fan.add(spinner);
    // the classic white swirl on the spinner, so the spin reads
    const swirl = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0025, 6, 24, Math.PI * 0.8), new THREE.MeshBasicMaterial({ color: 0xe8ecf0 }));
    swirl.rotation.y = Math.PI / 2;
    swirl.position.x = 0.028;
    fan.add(swirl);
    e.add(lip, cowl, duct, rim, core, plug, coreFace, fan);
    for (const m of [lip, cowl, core, plug]) m.castShadow = true;
    plane.add(e);
    return { e, fan, spinner };
  }
  const engR = buildEngine(1);
  const engL = buildEngine(-1);

  // ---- smoke -----------------------------------------------------------------
  const ALPHAS = [];
  for (let a = 0; a <= 20; a++) ALPHAS.push(a);
  const tables = ALPHAS.map((a) => traceTable(foil, a));
  const tableHi = traceTable(foilHi, INC);

  const smokeGeo = new THREE.SphereGeometry(1, 8, 6);
  function particles(count, parent, opacity = 0.95) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity, depthWrite: false, toneMapped: false });
    const mesh = new THREE.InstancedMesh(smokeGeo, mat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) mesh.setColorAt(i, c);
    parent.add(mesh);
    noAO(mesh);
    return mesh;
  }
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _p = new THREE.Vector3();
  const _d = new THREE.Vector3();
  const _c = new THREE.Color();
  const Zv = new THREE.Vector3(0, 0, 1);
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  function put(mesh, i, p, dir, r, stretch, color) {
    if (r <= 1e-5) {
      mesh.setMatrixAt(i, ZERO);
      return;
    }
    if (dir.lengthSq() < 1e-12) dir.set(-1, 0, 0);
    _q.setFromUnitVectors(Zv, dir.normalize());
    _s.set(r, r, r * stretch);
    _m.compose(p, _q, _s);
    mesh.setMatrixAt(i, _m);
    mesh.setColorAt(i, color);
  }

  // (1) the enlarged slice: a wind-tunnel section of this same wing, floating
  // above the plane against the open studio with the 2D flow streaming round
  // it (no backdrop: the smoke reads against the studio itself). insPitch turns
  // about the quarter chord by the angle of attack, so the wind stays level.
  const C_INS = 1.05;
  const D_INS = 0.3;
  const K_INS = C_INS / chord(CUT_Z); // sizes scale with the enlarged chord
  const insert = new THREE.Group();
  insert.position.set(0.1, 3.95, 0.3);
  group.add(insert);
  const insPitch = new THREE.Group();
  insert.add(insPitch);
  const insPlace = (c, t, s) => [(0.25 - c) * C_INS, (t - 0.04) * C_INS, s];
  const S_SMOKE = 0.014;
  const SLOT = 0.13; // J-time per tick
  const N_CUT = 100;
  const PULSE = 40;
  const cutGroup = new THREE.Group();
  insPitch.add(cutGroup);
  const cutMesh = particles(SEEDS.length * N_CUT, cutGroup);
  // stalled-flow eddies over the upper surface
  const N_EDDY = 120;
  const eddyMesh = particles(N_EDDY, cutGroup, 0.85);

  // the slab: main box + slat + flap, each on its own hinge
  const insMat = wingMat.clone();
  insMat.color.set(0xc9ced5);
  const insMain = new THREE.Mesh(surfacePiece(foil, [-D_INS, 0], C_SLAT, C_FLAP, insPlace, 44), insMat);
  insMain.castShadow = true;
  insPitch.add(insMain);
  const insDev = {};
  for (const [key, c0, c1, cH, mat] of [
    ['slat', 0, C_SLAT, 0.06, lipMat],
    ['flap', C_FLAP, 1, C_FLAP, deviceMat],
  ]) {
    const p0 = V(insPlace(cH, 0, 0));
    const g = new THREE.Group();
    g.position.copy(p0);
    insPitch.add(g);
    const geo = surfacePiece(foil, [-D_INS, 0], c0, c1, insPlace, 30);
    geo.translate(-p0.x, -p0.y, -p0.z);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
    insDev[key] = { g, p0 };
  }

  // which streams pass over the top, per alpha (ranked from the surface out)
  const upperRank = tables.map((tab) =>
    tab.map((arr) => {
      let best = 0;
      let bd = Infinity;
      for (let i = 0; i < NS; i++) {
        const d = Math.abs(arr[i * 3] - 0.5);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      const t = arr[best * 3 + 1];
      const camber = (foil.yU(0.5) + foil.yL(0.5)) / 2;
      return t > camber ? t - foil.yU(0.5) : -1;
    }),
  );
  const ranks = upperRank.map((row) => {
    const order = row.map((g, i) => [g, i]).filter(([g]) => g >= 0).sort((a, b) => a[0] - b[0]);
    const r = row.map(() => -1);
    order.forEach(([, i], k) => (r[i] = k));
    return r;
  });

  const S0c = 0.03;
  const S0 = [S0c, foil.yU(S0c)];
  function sampleCut(si, age, alpha, flap, stall, out) {
    const f = age / DT;
    if (f >= NS - 1) return false;
    const i = Math.floor(f);
    const fr = f - i;
    const ka = Math.min(ALPHAS.length - 2, Math.floor(alpha));
    const fa = alpha - ka;
    const A = tables[ka][si];
    const B = tables[ka + 1][si];
    const get = (arr, o) => arr[i * 3 + o] + (arr[i * 3 + 3 + o] - arr[i * 3 + o]) * fr;
    let c = get(A, 0) + (get(B, 0) - get(A, 0)) * fa;
    let t = get(A, 1) + (get(B, 1) - get(A, 1)) * fa;
    let sp = get(A, 2) + (get(B, 2) - get(A, 2)) * fa;
    if (flap > 0) {
      const H = tableHi[si];
      c += (get(H, 0) - c) * flap;
      t += (get(H, 1) - t) * flap;
      sp += (get(H, 2) - sp) * flap;
    }
    if (stall > 0) {
      const rk = ranks[Math.round(alpha)][si];
      if (rk >= 0) {
        // the upper flow no longer follows the surface: it leaves the nose
        // along the wind and the region under it becomes dead, churning air
        const al = alpha * DEG;
        const dx = Math.cos(al);
        const dy = Math.sin(al);
        const ax = c - S0[0];
        const ay = t - S0[1];
        const along = ax * dx + ay * dy;
        const perp = -ax * dy + ay * dx;
        if (along > -0.2) {
          const target = 0.025 + 0.06 * rk + 0.05 * along * Math.max(0, 2 - rk) * 0.5;
          const lift = Math.max(0, target - perp) * stall * smooth((along + 0.2) / 0.7);
          const jig = rk < 2 ? stall * 0.03 * Math.min(1, along) * (0.55 * Math.sin(age * 6.3 + si * 2.3) + 0.3 * Math.sin(age * 15.7 + si * 5.1) + 0.15 * Math.sin(age * 31.9 + si)) : 0;
          c += -dy * (lift + jig);
          t += dx * (lift + jig);
          sp *= 1 - 0.35 * stall * (rk < 2 ? 1 : 0.3);
        }
      }
    }
    out[0] = c;
    out[1] = t;
    out[2] = sp;
    return true;
  }

  const cutState = { tmp: [0, 0, 0], tmp2: [0, 0, 0] };
  const PULSE_COL = new THREE.Color(0xa8dcff).multiplyScalar(1.6);
  const DIM_COL = new THREE.Color(0x46515e);
  const WHITE = new THREE.Color(0xeef2f7);
  const EDDY_COL = new THREE.Color(0xe0745a);
  function poseCut(tick, alpha, flap, stall, mode) {
    const a = cutState.tmp;
    const b = cutState.tmp2;
    const n = Math.floor(tick);
    const ph = tick - n;
    let k = 0;
    for (let si = 0; si < SEEDS.length; si++) {
      for (let j = 0; j < N_CUT; j++, k++) {
        const slot = (((j + n) % N_CUT) + N_CUT) % N_CUT;
        const ageS = slot + ph;
        const rel = n - slot; // release index: identical across streams
        const isPulse = ((rel % PULSE) + PULSE) % PULSE === 0;
        const age = ageS * SLOT;
        if (!sampleCut(si, age, alpha, flap, stall, a) || !sampleCut(si, age + 0.05, alpha, flap, stall, b)) {
          cutMesh.setMatrixAt(k, ZERO);
          continue;
        }
        // streams fade in and out softly: no frame, no window, just the studio
        const e = smooth((a[0] + 1.25) / 0.55) * smooth((2.45 - a[0]) / 0.7) * smooth(ageS / 2);
        _p.fromArray(insPlace(a[0], a[1], S_SMOKE));
        _d.fromArray(insPlace(b[0], b[1], S_SMOKE)).sub(_p);
        let r = 0.002;
        let col = WHITE;
        if (mode === 'pulse') {
          col = isPulse ? PULSE_COL : DIM_COL;
          r = isPulse ? 0.0052 : 0.0019;
        } else if (mode === 'speed') {
          col = pressureColor(1 - a[2] * a[2], _c);
          r = ((rel % 6) + 6) % 6 === 0 ? 0.0031 : 0.0015;
        }
        put(cutMesh, k, _p, _d, r * K_INS * e, 1.6 + 1.8 * Math.min(2, a[2]), col);
      }
    }
    cutMesh.instanceMatrix.needsUpdate = true;
    cutMesh.instanceColor.needsUpdate = true;

    // eddies: three slow vortices tumbling downstream through the dead zone
    const al = alpha * DEG;
    const dx = Math.cos(al);
    const dy = Math.sin(al);
    for (let i = 0; i < N_EDDY; i++) {
      if (stall <= 0.01) {
        eddyMesh.setMatrixAt(i, ZERO);
        continue;
      }
      const v = i % 3;
      const w = Math.floor(i / 3);
      const life = (((tick / 60 + v / 3) % 1) + 1) % 1;
      const along = 0.15 + 1.35 * life;
      const depth = 0.045 + 0.03 * Math.min(1, along);
      const rad = (0.025 + 0.05 * life) * (0.35 + (0.65 * ((w * 7) % 5)) / 4);
      const ang = (tick / 30) * TAU * (v % 2 ? 1 : 0.75) + w * 2.4;
      const cc = S0[0] + dx * along + dy * depth + Math.cos(ang) * rad;
      const tt = S0[1] + dy * along - dx * depth + Math.sin(ang) * rad;
      _p.fromArray(insPlace(cc, tt, S_SMOKE));
      _d.fromArray(insPlace(cc - Math.sin(ang), tt + Math.cos(ang), S_SMOKE)).sub(_p);
      const fade = Math.sin(Math.PI * life);
      put(eddyMesh, i, _p, _d, 0.003 * K_INS * stall * fade, 2.4, EDDY_COL);
    }
    eddyMesh.instanceMatrix.needsUpdate = true;
    eddyMesh.instanceColor.needsUpdate = true;
  }

  // the pressure field as LIGHT, not paint: an additive glow behind the smoke,
  // blue where the air is fast and the pressure low, warm where it piles up.
  // Neutral pressure adds nothing, so there is no panel and no black patch.
  const glow = (() => {
    const GC0 = -1.3;
    const GC1 = 2.7;
    const GT0 = -1.1;
    const GT1 = 1.1;
    const W = 480;
    const H = 264;
    const data = new Uint8Array(W * H * 4);
    const vel = makeFlow(foil, INC);
    const v = [0, 0, 0];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const cu = x / (W - 1);
        const tv = y / (H - 1);
        const [X, Y] = foil.toJ(GC0 + (GC1 - GC0) * cu, GT0 + (GT1 - GT0) * tv);
        vel(X, Y, v);
        const o = (y * W + x) * 4;
        data[o + 3] = 255;
        if (v[2]) continue;
        const cp = 1 - (v[0] * v[0] + v[1] * v[1]);
        const kk = cp >= 0 ? Math.min(1, cp / 0.9) : Math.min(1, -cp / 1.3);
        const fx = smooth(Math.min(cu, 1 - cu) / 0.18) * smooth(Math.min(tv, 1 - tv) / 0.22);
        const g = 0.5 * Math.pow(kk, 1.35) * fx;
        const col = cp >= 0 ? WARM : COLD;
        data[o] = Math.round(255 * col.r * g);
        data[o + 1] = Math.round(255 * col.g * g);
        data[o + 2] = Math.round(255 * col.b * g);
      }
    const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    const P = [insPlace(GC0, GT0, -0.01), insPlace(GC1, GT0, -0.01), insPlace(GC1, GT1, -0.01), insPlace(GC0, GT1, -0.01)];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ map: tex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    );
    noAO(m);
    insPitch.add(m);
    return m;
  })();

  // the cut face: skin, spars, fuel, on the real wing (step 2) and on the
  // enlarged slice. One piece per device so slices travel with slat and flap.
  const capInterior = new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.9, metalness: 0 });
  const capSkin = new THREE.MeshStandardMaterial({ color: 0xd9dee4, roughness: 0.45, metalness: 0.6 });
  const fuelMat = new THREE.MeshStandardMaterial({ color: 0xc58a2e, roughness: 0.6, metalness: 0, emissive: 0x3a2206, emissiveIntensity: 0.6 });
  const capDevice = new THREE.MeshStandardMaterial({ color: 0x6f7a87, roughness: 0.7, metalness: 0.3 });
  const SKIN = 0.012;
  function sectionShape(place, c0, c1, inset, zf, origin) {
    const n = 40;
    const pts = [];
    const cs = [];
    for (let k = 0; k <= n; k++) cs.push(c0 + ((c1 - c0) * (1 - Math.cos((Math.PI * k) / n))) / 2);
    for (const c of cs) pts.push([c, foil.yU(c) - inset]);
    for (let k = cs.length - 1; k >= 0; k--) pts.push([cs[k], foil.yL(cs[k]) + inset]);
    const shape = new THREE.Shape(
      pts
        .filter(([c]) => !(inset > 0 && foil.yU(c) - foil.yL(c) < 2.4 * inset))
        .map(([c, t]) => {
          const p = place(c, t, zf);
          return new THREE.Vector2(p[0] - origin.x, p[1] - origin.y);
        }),
    );
    const g = new THREE.ShapeGeometry(shape);
    g.translate(0, 0, zf - origin.z);
    return g;
  }
  function addCut(place, zf, parent, origin, c0, c1, withSpars) {
    parent.add(new THREE.Mesh(sectionShape(place, c0, c1, 0, zf - 0.0004, origin), capSkin));
    parent.add(new THREE.Mesh(sectionShape(place, c0 + 0.006, c1 - 0.006, SKIN, zf, origin), withSpars ? capInterior : capDevice));
    if (withSpars) {
      for (const sc of [0.16, 0.6]) parent.add(new THREE.Mesh(sectionShape(place, sc - 0.008, sc + 0.008, SKIN * 0.6, zf + 0.0003, origin), capSkin));
      parent.add(new THREE.Mesh(sectionShape(place, 0.175, 0.585, SKIN * 1.4, zf + 0.0002, origin), fuelMat));
    }
  }
  const O = new THREE.Vector3();
  const ZW = CUT_Z + 0.0012;
  const cutFaces = new THREE.Group();
  wingR.side.add(cutFaces);
  addCut(wingPlace, ZW, cutFaces, O, C_SLAT, C_FLAP, true);
  const cutSlat = new THREE.Group();
  wingR.dev.slatOut.g.add(cutSlat);
  addCut(wingPlace, ZW, cutSlat, wingR.dev.slatOut.p0, 0, C_SLAT, false);
  const cutFlap = new THREE.Group();
  wingR.dev.flapOut.g.add(cutFlap);
  addCut(wingPlace, ZW, cutFlap, wingR.dev.flapOut.p0, C_FLAP, 1, false);
  const cutParts = [cutFaces, cutSlat, cutFlap];
  for (const g of cutParts) g.traverse((o) => o.isMesh && noAO(o));
  addCut(insPlace, 0.0015, insPitch, O, C_SLAT, C_FLAP, true);
  addCut(insPlace, 0.0015, insDev.slat.g, insDev.slat.p0, 0, C_SLAT, false);
  addCut(insPlace, 0.0015, insDev.flap.g, insDev.flap.p0, C_FLAP, 1, false);

  // pressure arrows on the slice surface (cruise alpha)
  const surfArrows = (() => {
    const vel = makeFlow(foil, INC);
    const v = [0, 0, 0];
    const g = new THREE.Group();
    const shaft = new THREE.CylinderGeometry(0.0016 * K_INS, 0.0016 * K_INS, 1, 6).translate(0, 0.5, 0);
    const HL = 0.012 * K_INS;
    const head = new THREE.ConeGeometry(0.0048 * K_INS, HL, 10).translate(0, -HL / 2, 0);
    const mats = {
      lo: new THREE.MeshBasicMaterial({ color: 0x5aa2ff, toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false }),
      hi: new THREE.MeshBasicMaterial({ color: 0xff8a50, toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false }),
    };
    const zf = S_SMOKE + 0.004;
    for (const upper of [true, false]) {
      const n = upper ? 18 : 12;
      for (let k = 0; k < n; k++) {
        const c = 0.03 + (0.9 * (1 - Math.cos((Math.PI * (k + 0.5)) / n))) / 2;
        const t = upper ? foil.yU(c) : foil.yL(c);
        const dtdc = ((upper ? foil.yU(c + 0.005) : foil.yL(c + 0.005)) - t) / 0.005;
        let nc = -dtdc;
        let nt = 1;
        const nl = Math.hypot(nc, nt);
        nc /= nl;
        nt /= nl;
        if (!upper) {
          nc = -nc;
          nt = -nt;
        }
        const [X, Y] = foil.toJ(c + nc * 0.01, t + nt * 0.01);
        vel(X, Y, v);
        const cp = 1 - (v[0] * v[0] + v[1] * v[1]);
        const L = Math.min(0.32, 0.17 * Math.abs(cp));
        if (L < 0.015) continue;
        // suction pulls the skin outward; overpressure pushes it inward
        const out = cp < 0;
        const tipC = out ? c + nc * L : c;
        const tipT = out ? t + nt * L : t;
        const tailC = out ? c : c + nc * L;
        const tailT = out ? t : t + nt * L;
        const a = V(insPlace(tailC, tailT, zf));
        const b = V(insPlace(tipC, tipT, zf));
        const dir = b.clone().sub(a);
        const len = dir.length();
        const arrowG = new THREE.Group();
        const sm = new THREE.Mesh(shaft, cp < 0 ? mats.lo : mats.hi);
        sm.scale.y = Math.max(0.001, len - HL);
        const hm = new THREE.Mesh(head, cp < 0 ? mats.lo : mats.hi);
        hm.position.y = len;
        arrowG.add(sm, hm);
        arrowG.position.copy(a);
        arrowG.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        g.add(arrowG);
      }
    }
    noAO(g);
    insPitch.add(g);
    return g;
  })();

  // (2) whole-plane smoke at three stations per wing, with the 3D downwash
  // the finite wing leaves behind it continuing past the 2D field
  const WIDE_SEEDS = [4, 8, 10];
  const WIDE_Z = [0.8, 1.12, 1.44];
  const X_START = 2.7;
  const X_END = -3.3;
  const DTW = 0.02; // world time per resampled sample (speed 1 unit / time)
  const SLOT_W = 0.06; // world time per tick
  const wideStreams = [];
  {
    const tab = tables[INC];
    for (const z of WIDE_Z)
      for (const si of WIDE_SEEDS) {
        const arr = tab[si];
        const k = chord(z) / foil.ch;
        const T = [];
        const P = [];
        const S = [];
        const first = wingPlace(arr[0], arr[1], z);
        // straight approach from far upstream
        const lead = X_START - first[0];
        for (let s = 0; s < lead; s += 0.04) {
          T.push(s);
          P.push([X_START - s, first[1], z]);
          S.push(1);
        }
        let t0 = lead;
        for (let i = 0; i < NS; i++) {
          T.push(t0 + i * DT * k);
          P.push(wingPlace(arr[i * 3], arr[i * 3 + 1], z));
          S.push(arr[i * 3 + 2]);
        }
        // downwash behind the wing: the stream keeps sinking
        const last = P[P.length - 1];
        const prev = P[P.length - 6];
        const slope0 = (last[1] - prev[1]) / Math.min(-1e-4, last[0] - prev[0]);
        const slope1 = Math.tan(3.5 * DEG);
        t0 = T[T.length - 1];
        let y = last[1];
        for (let x = last[0], s = 0.04; x > X_END; s += 0.04) {
          const xn = last[0] - s;
          const sl = slope0 + (slope1 - slope0) * smooth(s / 0.6);
          y -= sl * 0.04;
          x = xn;
          T.push(t0 + s);
          P.push([xn, y, z]);
          S.push(1);
        }
        // resample at uniform time
        const total = T[T.length - 1];
        const n = Math.floor(total / DTW);
        const out = new Float32Array(n * 4);
        let j = 0;
        for (let i = 0; i < n; i++) {
          const tt = i * DTW;
          while (j < T.length - 2 && T[j + 1] < tt) j++;
          const f = clamp01((tt - T[j]) / Math.max(1e-6, T[j + 1] - T[j]));
          for (let c = 0; c < 3; c++) out[i * 4 + c] = P[j][c] + (P[j + 1][c] - P[j][c]) * f;
          out[i * 4 + 3] = S[j] + (S[j + 1] - S[j]) * f;
        }
        wideStreams.push({ out, n, slots: Math.floor((n * DTW) / SLOT_W) });
      }
  }
  const wideMax = Math.max(...wideStreams.map((s) => s.slots));
  const wideR = particles(wideStreams.length * wideMax, wingR.side, 0.9);
  const wideL = particles(wideStreams.length * wideMax, wingL.side, 0.9);
  function poseWide(tick) {
    const n = Math.floor(tick);
    const ph = tick - n;
    for (const mesh of [wideR, wideL]) {
      let k = 0;
      for (const st of wideStreams) {
        for (let j = 0; j < wideMax; j++, k++) {
          if (j >= st.slots) {
            mesh.setMatrixAt(k, ZERO);
            continue;
          }
          const slot = (j + n) % st.slots;
          const ageS = slot + ph;
          const f = (ageS * SLOT_W) / DTW;
          const i = Math.min(st.n - 2, Math.floor(f));
          const fr = f - i;
          const o = st.out;
          _p.set(
            o[i * 4] + (o[i * 4 + 4] - o[i * 4]) * fr,
            o[i * 4 + 1] + (o[i * 4 + 5] - o[i * 4 + 1]) * fr,
            o[i * 4 + 2] + (o[i * 4 + 6] - o[i * 4 + 2]) * fr,
          );
          _d.set(o[i * 4 + 4] - o[i * 4], o[i * 4 + 5] - o[i * 4 + 1], o[i * 4 + 6] - o[i * 4 + 2]);
          const sp = o[i * 4 + 3];
          const e = smooth((X_START - _p.x) / 0.5) * smooth((_p.x - X_END) / 0.6);
          put(mesh, k, _p, _d, 0.0046 * e, 3.2 + 2.4 * sp, pressureColor(1 - sp * sp, _c));
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }

  // (3) wingtip vortices: air spills round each tip from the high-pressure
  // underside to the low-pressure top and trails behind as a spinning tube
  const N_VX = 4;
  const VX_SLOTS = 150;
  const vortexMesh = particles(2 * N_VX * VX_SLOTS, plane, 0.85);
  const tipTE = V(wingPlace(1, 0, TIP));
  const VX_COL = new THREE.Color(0x6fd6ff).multiplyScalar(1.5);
  const sharkTop = wingR.side.userData.sharkTop;
  function poseVortex(tick) {
    const n = Math.floor(tick);
    const ph = tick - n;
    let k = 0;
    for (const sd of [1, -1])
      for (let s = 0; s < N_VX; s++)
        for (let j = 0; j < VX_SLOTS; j++, k++) {
          const slot = (j + n) % VX_SLOTS;
          const a = slot + ph;
          const dist = a * SLOT_W;
          const x = tipTE.x - 0.1 - dist;
          const r = 0.022 + 0.06 * Math.sqrt(Math.min(1, dist / 2.4));
          // right tip turns so the outboard side rises (ω about -x)
          const th = s * (TAU / N_VX) + sd * dist * 7.5;
          const cy = tipTE.y + 0.05 - dist * Math.tan(2.2 * DEG);
          const cz = sd * (TIP - 0.05 - dist * 0.03);
          _p.set(x, cy + r * Math.sin(th), cz + r * Math.cos(th));
          const th2 = th + sd * 0.2;
          _d.set(-0.0267, r * (Math.sin(th2) - Math.sin(th)), r * (Math.cos(th2) - Math.cos(th)));
          const e = smooth(dist / 0.25) * smooth((3.4 - dist) / 0.8);
          put(vortexMesh, k, _p, _d, 0.0095 * e, 2.6, VX_COL);
        }
    vortexMesh.instanceMatrix.needsUpdate = true;
    vortexMesh.instanceColor.needsUpdate = true;
  }

  // (4) engine airflow: drawn in, shoved out much faster
  const JET_SLOTS = 70;
  const JET_RINGS = 10;
  const jetMesh = particles(2 * JET_RINGS * JET_SLOTS, plane, 0.85);
  const INTAKE_SLOTS = 40;
  const intakeMesh = particles(2 * JET_RINGS * INTAKE_SLOTS, plane, 0.85);
  const JET_COL = new THREE.Color(0xffc48a);
  const IN_COL = new THREE.Color(0xbfe1ff);
  function poseJet(tick) {
    const n = Math.floor(tick);
    const ph = tick - n;
    let k = 0;
    for (const sd of [1, -1])
      for (let r = 0; r < JET_RINGS; r++)
        for (let j = 0; j < JET_SLOTS; j++, k++) {
          const slot = (j + n) % JET_SLOTS;
          const a = (slot + ph) / JET_SLOTS;
          const dist = a * 2.1;
          const ang = r * (TAU / JET_RINGS) + (slot + ph) * 0.37; // keyed to age, not instance: seamless wrap
          const rad = (r % 2 ? 0.075 : 0.04) + dist * 0.05;
          _p.set(ENG_X - 0.12 - dist, ENG_Y + rad * Math.sin(ang), sd * ENG_Z + rad * Math.cos(ang));
          _d.set(-1, 0, 0);
          const e = smooth(a / 0.04) * smooth((1 - a) / 0.3);
          put(jetMesh, k, _p, _d, 0.0042 * e, 4.5, JET_COL);
        }
    k = 0;
    for (const sd of [1, -1])
      for (let r = 0; r < JET_RINGS; r++)
        for (let j = 0; j < INTAKE_SLOTS; j++, k++) {
          const slot = (j + n) % INTAKE_SLOTS;
          const a = (slot + ph) / INTAKE_SLOTS;
          const ang = r * (TAU / JET_RINGS) + (slot + ph) * 0.53;
          const front = ENG_X + 0.2;
          const x = front + 0.9 * (1 - a);
          // stream tube narrows into the inlet
          const rad = 0.06 + 0.06 * (1 - a);
          _p.set(x, ENG_Y + rad * Math.sin(ang), sd * ENG_Z + rad * Math.cos(ang));
          _d.set(-1, 0, 0);
          const e = smooth(a / 0.15) * smooth((1 - a) / 0.08);
          put(intakeMesh, k, _p, _d, 0.0036 * e, 2.6, IN_COL);
        }
    jetMesh.instanceMatrix.needsUpdate = true;
    jetMesh.instanceColor.needsUpdate = true;
    intakeMesh.instanceMatrix.needsUpdate = true;
    intakeMesh.instanceColor.needsUpdate = true;
  }

  // ---- force arrows ------------------------------------------------------------
  function forceArrow(color, emissive, parent, k = 1) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0.6, roughness: 0.35, metalness: 0, transparent: true, opacity: 0.95 });
    const HL = 0.11 * k;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.045 * k, HL, 24), mat);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015 * k, 0.015 * k, 1, 16), mat);
    g.add(head, shaft);
    const top = new THREE.Group();
    g.add(top);
    noAO(g);
    g.visible = false;
    parent.add(g);
    return {
      g,
      top,
      setLength(L) {
        const s = Math.max(0.001, L - HL);
        shaft.scale.y = s;
        shaft.position.y = s / 2;
        head.position.y = s + HL / 2;
        top.position.y = L;
      },
    };
  }
  const ACC = 0x7cc4ff;
  const arrows = {
    lift: forceArrow(ACC, 0x1d5f8f, plane),
    weight: forceArrow(0xd9dde3, 0x30343a, plane),
    thrustR: forceArrow(0x7ee0a8, 0x1d6f45, plane),
    thrustL: forceArrow(0x7ee0a8, 0x1d6f45, plane),
    drag: forceArrow(0xff9a6a, 0x7a3418, plane),
    cutLift: forceArrow(ACC, 0x1d5f8f, group, 0.9),
  };
  arrows.lift.g.position.set(0.12, FRY + 0.02, 0);
  arrows.weight.g.position.set(0.12, -FRY - 0.06, 0);
  arrows.weight.g.rotation.z = Math.PI;
  for (const [a, sd] of [
    [arrows.thrustR, 1],
    [arrows.thrustL, -1],
  ]) {
    a.g.position.set(ENG_X + 0.23, ENG_Y, sd * ENG_Z);
    a.g.rotation.z = -Math.PI / 2;
  }
  arrows.drag.g.position.set(TAIL_X - 0.05, fus(TAIL_X).yc, 0);
  arrows.drag.g.rotation.z = Math.PI / 2;

  // ---- callouts ----------------------------------------------------------------
  const labels = calloutSets(['forces', 'cut', 'pulse', 'pressure', 'aoa', 'flaps', 'thrust', 'controls', 'run']);
  const anchor = (parent, p) => {
    const o = new THREE.Object3D();
    o.position.copy(p);
    parent.add(o);
    return o;
  };
  const secW = (c, t) => V(wingPlace(c, t, CUT_Z + 0.008));
  const sec = (c, t) => V(insPlace(c, t, S_SMOKE + 0.004));
  labels.add('forces', arrows.lift.top, 'Lift', [0, 0, 0], 40, 34);
  labels.add('forces', arrows.weight.top, 'Weight', [0, 0, 0], -30, 34);
  labels.add('forces', arrows.thrustR.top, 'Thrust', [0, 0, 0], 20, 40);
  labels.add('forces', arrows.drag.top, 'Drag', [0, 0, 0], 60, 40);

  labels.add('cut', wingR.side, 'Leading edge', secW(0.0, 0.0), 70, 46);
  labels.add('cut', wingR.side, 'Trailing edge', secW(0.99, foil.yU(0.99)), 30, 50);
  labels.add('cut', wingR.side, 'Front spar', secW(0.16, foil.yL(0.16) + 0.02), -110, 46);
  labels.add('cut', wingR.side, 'Rear spar', secW(0.6, foil.yL(0.6) + 0.015), -60, 44);
  labels.add('cut', wingR.side, 'Fuel', secW(0.38, (foil.yU(0.38) + foil.yL(0.38)) / 2), 100, 70);

  labels.add('pulse', insPitch, 'Puffs released in one line', sec(-0.55, 0.22), 120, 46);
  labels.add('pulse', insPitch, 'Over the top: already past the tail', sec(1.35, 0.14), 80, 70);
  labels.add('pulse', insPitch, 'Underneath: still under the wing', sec(0.75, -0.2), -80, 70);

  labels.add('pressure', insPitch, 'Low pressure', sec(0.55, foil.yU(0.55) + 0.12), 120, 50);
  labels.add('pressure', insPitch, 'High pressure', sec(0.3, foil.yL(0.3) - 0.12), -60, 40);
  labels.add('pressure', insPitch, 'Upwash', sec(-0.45, 0.06), 120, 44);
  labels.add('pressure', insPitch, 'Downwash', sec(1.55, -0.12), -30, 44);
  labels.add('pressure', arrows.cutLift.top, 'Lift', [0, 0, 0], 30, 30);

  const aoaLabel = labels.add('aoa', insPitch, 'Angle of attack 4°', sec(0.0, 0.0), -100, 62);
  labels.add('aoa', arrows.cutLift.top, 'Lift', [0, 0, 0], 30, 30);
  const stallLabel = labels.add('aoa', insPitch, 'Air follows the curve', sec(1.3, -0.04), -70, 64);

  const devAnchor = (d, c, t) => anchor(d.g, V(insPlace(c, t, 0.004)).sub(d.p0));
  labels.add('flaps', devAnchor(insDev.slat, 0.05, foil.yU(0.05)), 'Slat', [0, 0, 0], 70, 50);
  labels.add('flaps', devAnchor(insDev.flap, 0.88, foil.yL(0.88)), 'Fowler flap', [0, 0, 0], -100, 50);
  labels.add('flaps', anchor(insPitch, sec(0.66, foil.yL(0.66))), 'Wing grows longer and more curved', [0, 0, 0], -60, 64);

  labels.add('thrust', anchor(engR.e, new THREE.Vector3(0.2, 0, 0)), 'Fan: 36 blades', [0, 0, 0], 120, 50);
  labels.add('thrust', arrows.thrustR.top, 'Thrust', [0, 0, 0], 95, 44);
  labels.add('thrust', arrows.drag.top, 'Drag', [0, 0, 0], 60, 40);
  labels.add('thrust', anchor(plane, new THREE.Vector3(ENG_X - 0.7, ENG_Y, ENG_Z)), 'Fast jet of air', [0, 0, 0], -60, 40);

  const ailMid = (DEVICES.aileron.z0 + DEVICES.aileron.z1) / 2;
  labels.add('controls', anchor(wingR.dev.aileron.g, V(wingPlace(0.9, foil.yU(0.9), ailMid)).sub(wingR.dev.aileron.p0)), 'Aileron', [0, 0, 0], 120, 44);
  labels.add('controls', anchor(elevR.g, V(hPlace(0.85, 0.03, 0.55)).sub(elevR.g.position)), 'Elevator', [0, 0, 0], 100, 44);
  labels.add('controls', anchor(rudder.g, V(finPlace(0.85, 0.04, 0.38)).sub(rudder.g.position)), 'Rudder', [0, 0, 0], 110, 44);

  labels.add('run', anchor(plane, new THREE.Vector3(tipTE.x - 0.55, tipTE.y + 0.03, -(TIP - 0.06))), 'Wingtip vortex', [0, 0, 0], 70, 60);
  labels.add('run', anchor(plane, new THREE.Vector3(-1.0, yW(1.12) - 0.07, -1.12)), 'Downwash', [0, 0, 0], -80, 56);
  labels.add('run', anchor(wingL.side, sharkTop), 'Sharklet', [0, 0, 0], 120, 50);

  // ---- pose ----------------------------------------------------------------------
  const state = {
    tick: 0,
    fan: 0,
    pitch: 0,
    roll: 0,
    yaw: 0,
    ail: 0, // deg; + = rolling right (right aileron up)
    elev: 0, // deg; + = trailing edge up (nose up)
    rud: 0, // deg; + = trailing edge right (nose right)
    flaps: 0,
    reveal: 0, // 1 = right wing cut open at CUT_Z
    cut: false, // false | 'white' | 'pulse' | 'speed'
    insert: false, // the enlarged slice
    aoa: 0, // slice pitch above cruise, deg
    glow: false, // pressure glow round the slice
    surf: false, // pressure arrows on the section
    wide: false,
    vortex: false,
    jet: false,
    arrows: false, // false | 'forces' | 'thrust' | 'cut'
  };

  const setShown = (o, on) => {
    o.visible = on;
    o.traverse((m) => {
      if (m.isMesh && !m.userData.overlay) m.userData.noOcclude = !on;
    });
  };
  for (const g of [cutGroup, surfArrows, glow, ...cutParts]) g.traverse((m) => m.isMesh && (m.userData.overlay = true));

  const _w = new THREE.Vector3();
  function apply() {
    const s = state;
    pivot.rotation.set(s.roll * DEG, -s.yaw * DEG, s.pitch * DEG);

    // control surfaces
    const hinge = (d, ang, shift) => {
      d.g.position.copy(d.p0);
      if (shift) d.g.position.add(shift);
      d.g.quaternion.setFromAxisAngle(d.axis, ang);
    };
    const f = smooth(s.flaps);
    for (const w of [wingR, wingL]) {
      const { dev } = w;
      for (const key of ['slatIn', 'slatOut']) {
        const d = dev[key];
        hinge(d, -24 * DEG * f, new THREE.Vector3(0.1 * d.chord * f, -0.05 * d.chord * f, 0));
      }
      for (const key of ['flapIn', 'flapOut']) {
        const d = dev[key];
        hinge(d, 26 * DEG * f, new THREE.Vector3(-0.2 * d.chord * f, -0.035 * d.chord * f, 0));
      }
      hinge(dev.aileron, (w === wingR ? -1 : 1) * s.ail * DEG, null);
    }
    elevR.g.quaternion.setFromAxisAngle(elevR.axis, -s.elev * DEG);
    elevL.g.quaternion.setFromAxisAngle(elevL.axis, -s.elev * DEG);
    rudder.g.quaternion.setFromAxisAngle(rudder.axis, s.rud * DEG);

    engR.fan.rotation.x = s.fan * TAU;
    engL.fan.rotation.x = s.fan * TAU;

    // wing cut
    const cut = s.reveal > 0.5;
    for (const m of wingR.outboard) setShown(m, !cut);
    for (const g of cutParts) g.visible = cut;

    const alpha = Math.max(0, Math.min(20, INC + s.aoa));
    const stall = smooth((alpha - 14.5) / 2.5);
    setShown(insert, s.insert);
    insPitch.rotation.z = alpha * DEG;
    insDev.slat.g.position.copy(insDev.slat.p0).add(_w.set(0.1 * C_INS * f, -0.05 * C_INS * f, 0));
    insDev.slat.g.rotation.z = -24 * DEG * f;
    insDev.flap.g.position.copy(insDev.flap.p0).add(_w.set(-0.2 * C_INS * f, -0.035 * C_INS * f, 0));
    insDev.flap.g.rotation.z = 26 * DEG * f;
    cutGroup.visible = s.insert && !!s.cut;
    if (cutGroup.visible) poseCut(s.tick, alpha, s.flaps, stall, s.cut);
    glow.visible = s.insert && s.glow;
    surfArrows.visible = s.insert && !!s.surf;

    wideR.visible = wideL.visible = s.wide;
    if (s.wide) poseWide(s.tick);
    vortexMesh.visible = s.vortex;
    if (s.vortex) poseVortex(s.tick);
    jetMesh.visible = intakeMesh.visible = s.jet;
    if (s.jet) poseJet(s.tick);

    // arrows
    for (const a of Object.values(arrows)) a.g.visible = false;
    if (s.arrows === 'forces' || s.arrows === 'thrust') {
      const big = s.arrows === 'forces';
      arrows.lift.g.visible = arrows.weight.g.visible = big;
      arrows.lift.setLength(0.62);
      arrows.weight.setLength(0.62);
      for (const a of [arrows.thrustR, arrows.thrustL, arrows.drag]) a.g.visible = true;
      arrows.thrustR.setLength(0.3);
      arrows.thrustL.setLength(0.3);
      arrows.drag.setLength(0.6);
    }
    if (s.arrows === 'cut') {
      const cl = Math.sin(alpha * DEG + foil.beta) / Math.sin(INC * DEG + foil.beta);
      const flapGain = 1 + 0.9 * s.flaps;
      arrows.cutLift.g.visible = true;
      arrows.cutLift.setLength(0.11 * K_INS * cl * flapGain * (1 - 0.55 * stall));
      group.updateMatrixWorld(true);
      insPitch.localToWorld(_w.fromArray(insPlace(0.27, foil.yU(0.27) + 0.02, S_SMOKE + 0.01)));
      arrows.cutLift.g.position.copy(_w);
    }
    aoaLabel.setText(`Angle of attack ${Math.round(alpha)}°`);
    stallLabel.setText(stall > 0.4 ? 'Stall: the air tears away' : 'Air follows the curve');
  }
  apply();

  return {
    group,
    state,
    parts: { pivot, plane, fuselage, insert, insPitch, cutGroup, wingR: wingR.side, wingL: wingL.side, fanR: engR.fan, fanL: engL.fan, rudder: rudder.g, elevator: elevR.g, aileron: wingR.dev.aileron.g, arrows },
    // numbers the copy quotes, for the reviewer
    facts: { PULSE, INC, cutChord: chord(CUT_Z) },
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    setLabels: labels.setLabels,
  };
}
