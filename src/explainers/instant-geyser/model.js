import * as THREE from 'three';
import { materials, studioPlinth, rod } from '../../framework/parts.js';
import { beveledBox, tubeAlong, chainPath, boltCircle, coil, hexNut } from '../../framework/geometry.js';
import { clamp01, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A 3-litre, 3 kW "instant" bathroom geyser (A. O. Smith EWS-3 / Bajaj Flora /
// Crompton class), hung on an abstract wall panel standing on a studio plinth.
//
// REFERENCE: A. O. Smith EWS-3 user manual, figs 1-2 and parts 1-14 —
//   outside 396 H x 245 W x 209 D mm, ABS egg-shaped cover, water connections
//   (1/2" BSP) out of the BOTTOM: hot outlet on the left, cold inlet on the
//   right carrying the multi-function safety valve (non-return + pressure
//   relief, with a lever and a discharge outlet). Inside: a vertical tank,
//   heating element hairpins rising from the bottom, magnesium anode, a short
//   "inlet pipe with diffuser" and a tall "outlet pipe", thermostat clipped to
//   the tank's right flank, thermal cut-out (manual reset) on the left flank.
//   Two lamps on the front: power and heating.
//
// PROPORTIONS — ONE scale, 1 unit = 200 mm:
//   shell  396 x 245 x 209 mm  -> 1.98 x 1.225 x 1.045 u  (H:W = 1.62 : 1)
//   tank   136 mm dia x ~210 mm -> R 0.34, flat floor + 18 mm domed top:
//          pi*68^2*192 + 2/3*pi*68^2*18 = 2.79 + 0.17 = 2.96 L  (the "3 L")
//   tank is ~55 % of the shell's width and ~68 % of its height, as drawn in
//   the manual's "without front cover" view.
//
// SECTION: shell, tank, liner, water and the valve body each exist as a full
// form and a form missing a 96 deg wedge centred on +Z (the side every revealed
// camera looks from). Swapping meshes instead of ghosting stays clear of the
// clearcoat-ignores-opacity and metal-can't-ghost traps entirely. The shell's
// control strip (below SHELL_CUT_Y) stays whole so the two lamps stay on.
//
// STATE SCALARS (one pose fn, `set(partial)`):
//   reveal  0 sealed / 1 sectioned
//   spin    whole-assembly yaw (rad); rock or whole turns per lap
//   flow    draw-circuit phase (whole cycles per lap); `draw` 0/1 shows it
//   heat    0..1 element on (sheath tint + mild emissive)
//   rise    plume phase (whole cycles per lap); `plume` 0..1 plume strength
//   warm    0..1 how hot the hot layer is
//   cline   0..1 height of the cold layer (the hot/cold boundary)
//   cool    0..1 how much cooler the bottom of the hot layer is (gradient)
//   snap    0 thermostat closed (cold) .. 1 bimetal snapped, contacts open
//   lamp    0..1 heating lamp
//   valve   0..1 relief poppet lift
//   back    expansion-creep phase (whole cycles); `backOn` 0/1
//   drip    0..1 drop phase: forms 0.35-0.62, falls 0.62-0.8, else hidden
//   kick    extra contact-arm rotation (rad): overshoot / contact bounce

const MM = 1 / 200;

// --- outside ---------------------------------------------------------------
const PLINTH_H = 0.26;
const SB = 1.0; // shell bottom
const SHELL_H = 396 * MM; // 1.98
const RMAX = (245 / 2) * MM; // 0.6125
const FRONT = 0.6; // axis -> front of cover
const BACK = 0.455; // axis -> wall (209 mm total depth = 1.045 u + mount gap)
const AX = BACK + 0.005; // axis z; the wall face is z = 0
const FS = FRONT / RMAX;
const BS = BACK / RMAX;
const MID = SB + 0.4 * SHELL_H; // widest point
const HB = 0.4 * SHELL_H;
const HT = 0.6 * SHELL_H;
const SHELL_CUT_Y = SB + 0.24; // control strip stays whole below this

// --- tank ------------------------------------------------------------------
const TANK_R = 68 * MM; // 0.34
const TB0 = SB + 0.3; // tank floor
const TT = TB0 + 192 * MM; // 2.26, top of the cylinder
const DOME = 18 * MM;
const WATER_R = TANK_R - 0.012;
const SLABS = 16;

// --- inside ------------------------------------------------------------------
const PIPE_X = 0.2; // cold inlet at +x, hot outlet at -x
const PIPE_R = 0.024;
const LEG_X = [-0.11, -0.037, 0.037, 0.11]; // element hairpin legs
const ELEM_Z = AX + 0.02;
const ELEM_TOP = TB0 + 0.74;
const ELEM_BOT_BEND = TB0 + 0.07;
const ANODE_X = 0.16;
const ANODE_Z = AX - 0.15;
const ANODE_TOP = TB0 + 0.52;
const STAT_Y = TB0 + 0.62;
const CUT_Y = TB0 + 0.34;
const DIFF_Y = TB0 + 0.1;
const OUT_MOUTH = TT + 0.04;

// --- valve ---------------------------------------------------------------------
const VX = PIPE_X;
const V_TOP = SB - 0.11;
const V_BOT = SB - 0.34;
const YR = SB - 0.2; // relief branch axis
const SEAT_X = VX + 0.05;
const SPIGOT_X = VX + 0.115;
const SPIGOT_BOT = YR - 0.12;
const WALL_Y = SB - 0.62;

// wedge, centred on +Z
const CUT_HALF = (48 * Math.PI) / 180;
const KEEP_START = CUT_HALF;
const KEEP_LEN = TAU - 2 * CUT_HALF;

const COLD = new THREE.Color(0x2f7fd6);
const HOT = new THREE.Color(0xff6a3c);

// ---------------------------------------------------------------------------
// The egg: a superellipse profile, flat-ish floor (n = 5) under an elliptical
// dome (n = 2.2), widest 40 % of the way up — the manual's front-view outline.
function eggProfile(offset = 0, n = 64) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const th = -Math.PI / 2 + (i / n) * Math.PI;
    const c = Math.max(0, Math.cos(th));
    const s = Math.sin(th);
    let r;
    let y;
    if (th < 0) {
      r = RMAX * c ** (2 / 5);
      y = MID - HB * Math.abs(s) ** (2 / 5);
    } else {
      r = RMAX * c ** (2 / 2.2);
      y = MID + HT * s ** (2 / 2.2);
    }
    pts.push([r + (r > 1e-4 ? offset : 0), y]);
  }
  return pts;
}
const EGG = eggProfile();
function eggR(y) {
  for (let i = 1; i < EGG.length; i++) {
    const [r0, y0] = EGG[i - 1];
    const [r1, y1] = EGG[i];
    if (y >= y0 && y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0 || 1);
  }
  return 0;
}
// clip a profile to a y band, interpolating the cut points
function band(profile, ya, yb) {
  const out = [];
  for (let i = 0; i < profile.length; i++) {
    const [r, y] = profile[i];
    if (i > 0) {
      const [pr, py] = profile[i - 1];
      for (const yc of [ya, yb]) {
        if ((py < yc && y > yc) || (py > yc && y < yc)) {
          out.push([pr + ((r - pr) * (yc - py)) / (y - py), yc]);
        }
      }
    }
    if (y >= ya && y <= yb) out.push([r, y]);
  }
  return out;
}

// Squash a lathe around its own axis into the real cover's section: the
// front bulges FRONT, the back only BACK (it hangs flat-ish on the wall).
// Normals are transformed exactly (n.z / s) so there is no seam at z = 0.
function eggify(geo) {
  const p = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const s = z >= 0 ? FS : BS;
    p.setZ(i, z * s);
    v.set(nrm.getX(i), nrm.getY(i), nrm.getZ(i) / s).normalize();
    nrm.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = true;
  nrm.needsUpdate = true;
  geo.computeBoundingSphere();
  return geo;
}
function eggArc(profile, material, phiStart, phiLength, segments = 72) {
  const geo = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
    phiStart,
    phiLength,
  );
  const mesh = new THREE.Mesh(eggify(geo), material);
  mesh.position.z = AX;
  mesh.castShadow = true;
  return mesh;
}
// world point on (or `off` above) the cover at height y, azimuth phi
function eggPoint(y, phi, off = 0) {
  const r = eggR(y) + off;
  const z = r * Math.cos(phi);
  return new THREE.Vector3(r * Math.sin(phi), y, AX + z * (z >= 0 ? FS : BS));
}

// plain lathe arc about a vertical axis at (x, z)
function shellArc(profile, material, phiStart, phiLength, segments = 56) {
  const mesh = new THREE.Mesh(
    new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      segments,
      phiStart,
      phiLength,
    ),
    material,
  );
  mesh.castShadow = true;
  return mesh;
}
// radial face closing a sectioned wall at azimuth phi (about the tank axis)
function cutFace(rIn, rOut, y0, y1, phi, material) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(rOut - rIn, y1 - y0), material);
  const rm = (rIn + rOut) / 2;
  mesh.rotation.y = phi - Math.PI / 2;
  mesh.position.set(Math.sin(phi) * rm, (y0 + y1) / 2, AX + Math.cos(phi) * rm);
  return mesh;
}
function domeUp(r, y, h, n = 8) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * (Math.PI / 2);
    out.push([r * Math.cos(a), y + h * Math.sin(a)]);
  }
  return out;
}
// show/hide a group AND every mesh under it: the label occlusion pass checks
// each mesh's own `visible`, not its ancestors', so a hidden group's meshes
// would still grey out callouts behind them.
function show(obj, v) {
  obj.visible = v;
  obj.traverse((o) => {
    if (o.isMesh) o.visible = v;
  });
}

export function buildInstantGeyser({ scene }) {
  const root = new THREE.Group();
  scene.add(root);
  const plinth = studioPlinth({ w: 2.1, d: 1.7 });
  plinth.position.z = 0.6;
  root.add(plinth);
  // `group` turns (wall + heater); the plinth stays put
  const group = new THREE.Group();
  root.add(group);

  // --- materials -----------------------------------------------------------
  const shellMat = materials.glossPolymer(0xf1f0eb);
  const shellCutMat = shellMat.clone();
  shellCutMat.clearcoatRoughnessMap = null;
  shellCutMat.side = THREE.DoubleSide;
  shellCutMat.clearcoat = 0;
  shellCutMat.roughness = 0.5;
  const shellInMat = new THREE.MeshStandardMaterial({
    color: 0xc9c7c0,
    roughness: 0.8,
    side: THREE.BackSide,
  });
  const badgeMat = new THREE.MeshPhysicalMaterial({
    // matte: any glossy highlight inside the dark oval reads as an eye
    color: 0x2a2e35,
    metalness: 0.1,
    roughness: 0.7,
    clearcoat: 0,
  });
  const badgeRimMat = materials.chrome(0xd7dbe0);
  const wallMat = materials.polymer(0x868b92);
  wallMat.roughness = 0.88;
  wallMat.clearcoat = 0;
  const powerLampMat = new THREE.MeshStandardMaterial({
    color: 0x2b6b3a,
    emissive: new THREE.Color(0x3dff7a),
    emissiveIntensity: 1.6,
    roughness: 0.3,
  });
  const heatLampMat = new THREE.MeshStandardMaterial({
    color: 0x6b2a1c,
    emissive: new THREE.Color(0xff5a2a),
    emissiveIntensity: 0,
    roughness: 0.3,
  });

  const tankMat = materials.brushedSteel(0xb6bcc4);
  tankMat.roughness = 0.6;
  const tankFaceMat = materials.brushedSteel(0xc4cad1);
  tankFaceMat.roughness = 0.55;
  tankFaceMat.side = THREE.DoubleSide;
  const linerMat = new THREE.MeshPhysicalMaterial({
    color: 0x173a48,
    metalness: 0.05,
    roughness: 0.32,
    clearcoat: 0.3,
    side: THREE.BackSide,
  });
  const linerEdgeMat = new THREE.MeshPhysicalMaterial({
    color: 0x1f4656,
    roughness: 0.25,
    clearcoat: 0.6,
    side: THREE.DoubleSide,
  });
  const copperMat = new THREE.MeshPhysicalMaterial({
    color: 0xb87333,
    metalness: 1,
    roughness: 0.38,
    emissive: new THREE.Color(0xff6a2a),
    emissiveIntensity: 0,
  });
  const brassMat = new THREE.MeshPhysicalMaterial({ color: 0xb8933f, metalness: 1, roughness: 0.36 });
  const brassCutMat = brassMat.clone();
  brassCutMat.side = THREE.DoubleSide;
  const brassFaceMat = new THREE.MeshPhysicalMaterial({
    color: 0xd2ab55,
    metalness: 0.9,
    roughness: 0.3,
    side: THREE.DoubleSide,
  });
  const steelMat = materials.brushedSteel(0xc0c6cd);
  steelMat.roughness = 0.5;
  // (anisoSteel tried here in the polish pass and reverted — see the
  // polish-explainer skill's anisotropy notes, 2026-11-05)
  const hoseMat = materials.brushedSteel(0xa7adb5);
  hoseMat.roughness = 0.62;
  const satinMat = materials.brushedSteel(0xd4d8dd);
  satinMat.roughness = 0.42;
  const anodeMat = new THREE.MeshPhysicalMaterial({ color: 0x9ea4aa, metalness: 0.75, roughness: 0.7 });
  const ceramicMat = new THREE.MeshPhysicalMaterial({
    color: 0xe9e4d8,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const ceramicFaceMat = new THREE.MeshStandardMaterial({
    color: 0xd8d2c2,
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  const bimetalMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9a24a,
    metalness: 0.85,
    roughness: 0.32,
    side: THREE.DoubleSide,
  });
  const contactMat = new THREE.MeshPhysicalMaterial({ color: 0xc27a45, metalness: 1, roughness: 0.3 });
  const silverMat = materials.chrome(0xe8e8e8);
  const blackMat = materials.polymer(0x1b1d22);
  const redMat = new THREE.MeshPhysicalMaterial({ color: 0xc8322a, roughness: 0.4, clearcoat: 0.4 });
  const blueTagMat = materials.polymer(0x2a62c4);
  const redTagMat = materials.polymer(0xb3302a);
  const rubberMat = materials.rubber();
  const wireRedMat = materials.polymer(0xa8282a);
  const wireBlackMat = materials.polymer(0x202226);
  const dropMat = new THREE.MeshPhysicalMaterial({
    color: 0xbfe3ff,
    emissive: new THREE.Color(0x4aa3ff),
    emissiveIntensity: 0.5,
    roughness: 0.05,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });

  // ==========================================================================
  //  WALL PANEL — an abstract mounting slab, barely wider than the heater
  // ==========================================================================
  const wall = beveledBox(1.75, 3.05, 0.12, wallMat, 0.04);
  wall.position.set(0, PLINTH_H + 3.05 / 2, -0.06);
  wall.receiveShadow = true;
  group.add(wall);

  // ==========================================================================
  //  COVER — full (reveal 0) and sectioned (reveal 1)
  // ==========================================================================
  const shellFull = new THREE.Group();
  const shellCut = new THREE.Group();
  group.add(shellFull, shellCut);
  // seam of the full lathe at the BACK (phi = pi), never facing a camera
  shellFull.add(eggArc(EGG, shellMat, Math.PI, TAU));
  const upper = band(EGG, SHELL_CUT_Y, SB + SHELL_H + 1);
  const lower = band(EGG, SB - 1, SHELL_CUT_Y);
  shellCut.add(eggArc(upper, shellCutMat, KEEP_START, KEEP_LEN));
  shellCut.add(eggArc(lower, shellMat, Math.PI, TAU));
  // a lid over the strip so the sectioned view doesn't look down into a cup
  const stripLid = new THREE.Mesh(new THREE.CircleGeometry(eggR(SHELL_CUT_Y) - 0.008, 64), shellInMat);
  stripLid.geometry.rotateX(-Math.PI / 2);
  eggify(stripLid.geometry);
  stripLid.material = new THREE.MeshStandardMaterial({ color: 0xd9d7d0, roughness: 0.75, side: THREE.DoubleSide });
  stripLid.position.set(0, SHELL_CUT_Y - 0.004, AX);
  shellCut.add(stripLid);

  // badge + control plate: dark smoked shapes bent onto the cover's curvature
  // vertex by vertex (unbranded)
  const BADGE_YC = MID + 0.2;
  // Built as a radial grid (rings x segments), NOT ShapeGeometry: earcut's long
  // thin triangles span the whole oval, and their flat middles sank ~37 mm under
  // the curved cover, letting the white shell show through half the badge.
  // superellipse |x/a|^n + |y/b|^n = 1 centred at height yc (n = 2: oval)
  function conformPlate(yc, a, b, n, off, mat) {
    const RINGS = 8;
    const SEGS = 48;
    const pos = [];
    const idx = [];
    pos.push(0, 0, 0);
    for (let k = 1; k <= RINGS; k++) {
      const f = k / RINGS;
      for (let j = 0; j < SEGS; j++) {
        const t = (j / SEGS) * TAU;
        const c = Math.cos(t);
        const sn = Math.sin(t);
        const ex = 2 / n;
        pos.push(Math.sign(c) * Math.abs(c) ** ex * a * f, Math.sign(sn) * Math.abs(sn) ** ex * b * f, 0);
      }
    }
    const ring = (k, j) => (k === 0 ? 0 : 1 + (k - 1) * SEGS + (j % SEGS));
    for (let j = 0; j < SEGS; j++) idx.push(0, ring(1, j), ring(1, j + 1));
    for (let k = 1; k < RINGS; k++) {
      for (let j = 0; j < SEGS; j++) {
        idx.push(ring(k, j), ring(k + 1, j), ring(k + 1, j + 1));
        idx.push(ring(k, j), ring(k + 1, j + 1), ring(k, j + 1));
      }
    }
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i];
      const y = yc + pos[i + 1];
      const r = eggR(y) + off;
      pos[i + 1] = y;
      pos[i + 2] = AX + Math.sqrt(Math.max(0, r * r - x * x)) * FS;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.material.side = THREE.DoubleSide;
    return m;
  }
  const badgeRim = new THREE.MeshPhysicalMaterial({ color: 0x7d858e, metalness: 0.6, roughness: 0.38 });
  shellFull.add(conformPlate(BADGE_YC, 0.208, 0.073, 2, 0.003, badgeRim));
  shellFull.add(conformPlate(BADGE_YC, 0.2, 0.066, 2, 0.006, badgeMat));

  // Indicator lamps, per the manual's front view: on the FRONT FACE just above
  // the bottom edge (heating left, power right, ~25 mm apart), on a small dark
  // control plate. They sit where the cover is near-vertical and each one is
  // aimed along the true surface normal — set lower, on the curve that turns
  // under, they read as hanging off the underside. They belong to the front
  // cover, so they leave with it in the sectioned view.
  const LAMP_Y = SB + 0.33;
  const LAMP_PHI = 0.105;
  shellFull.add(conformPlate(LAMP_Y, 0.15, 0.052, 5, 0.003, badgeRim));
  shellFull.add(conformPlate(LAMP_Y, 0.142, 0.045, 5, 0.006, badgeMat));
  function eggNormal(y, phi) {
    const dr = (eggR(y + 0.002) - eggR(y - 0.002)) / 0.004;
    return new THREE.Vector3(Math.sin(phi), -dr, Math.cos(phi) / FS).normalize();
  }
  const lensGeo = new THREE.SphereGeometry(0.022, 20, 10, 0, TAU, 0, Math.PI / 2);
  lensGeo.scale(1, 0.45, 1); // a low lens, not a bead
  function lamp(phi, mat) {
    const p = eggPoint(LAMP_Y, phi, 0.007);
    const nrm = eggNormal(LAMP_Y, phi);
    const g = new THREE.Group();
    g.position.copy(p);
    g.lookAt(p.clone().add(nrm)); // group +Z = outward normal
    const lens = new THREE.Mesh(lensGeo, mat);
    lens.rotation.x = Math.PI / 2; // dome (+Y) -> +Z
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.005, 10, 28), badgeRimMat);
    g.add(lens, bezel);
    return g;
  }
  shellFull.add(lamp(LAMP_PHI, powerLampMat), lamp(-LAMP_PHI, heatLampMat));

  // moulding parting line: where the front cover meets the rear body, a fine
  // dark groove running up one flank, over the crown and down the other
  const seamPts = [];
  for (let i = 0; i <= 40; i++) seamPts.push(eggPoint(SB + 0.02 + (i / 40) * (SHELL_H - 0.03), Math.PI / 2, 0.0005).toArray());
  for (let i = 39; i >= 0; i--) seamPts.push(eggPoint(SB + 0.02 + (i / 40) * (SHELL_H - 0.03), -Math.PI / 2, 0.0005).toArray());
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x8e8d88, roughness: 0.7 });
  const seam = tubeAlong(seamPts, 0.0032, seamMat, { tubularSegments: 240, radialSegments: 6 });
  shellFull.add(seam);
  shellCut.add(seam.clone());

  // ==========================================================================
  //  FITTINGS — always visible: nipples, safety valve, hoses, wall stops
  // ==========================================================================
  const fittings = new THREE.Group();
  group.add(fittings);

  function nipple(x, tagMat) {
    const g = new THREE.Group();
    const body = rod(0.036, 0.11, brassMat, 18);
    body.position.set(x, SB - 0.11, AX);
    g.add(body);
    const nut = hexNut(0.05, 0.035, brassMat);
    nut.position.set(x, SB - 0.02, AX);
    g.add(nut);
    const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.041, 0.018, 20), tagMat);
    tag.position.set(x, SB - 0.06, AX);
    g.add(tag);
    return g;
  }
  fittings.add(nipple(-PIPE_X, redTagMat));
  fittings.add(nipple(PIPE_X, blueTagMat));

  // braided hoses into chrome wall stops
  const coldHosePts = [
    [VX, V_BOT, AX],
    [VX, V_BOT - 0.14, AX],
    [VX, WALL_Y + 0.04, 0.24],
    [VX, WALL_Y, 0.03],
  ];
  const hotHosePts = [
    [-PIPE_X, SB - 0.11, AX],
    [-PIPE_X, SB - 0.36, AX],
    [-PIPE_X, WALL_Y + 0.06, 0.26],
    [-PIPE_X, WALL_Y, 0.03],
  ];
  fittings.add(tubeAlong(coldHosePts, 0.024, hoseMat, { tubularSegments: 60, radialSegments: 12 }));
  fittings.add(tubeAlong(hotHosePts, 0.024, hoseMat, { tubularSegments: 60, radialSegments: 12 }));
  for (const x of [-PIPE_X, PIPE_X]) {
    // brushed, not mirror chrome: a flat mirror facing the camera reflects the
    // dark studio and reads as a black hole in the wall
    // a low domed rosette in satin metal (was a flat mirror disc that
    // reflected the dark studio and read as a hole in the wall)
    const esc = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          [0.0, 0.016],
          [0.03, 0.015],
          [0.058, 0.009],
          [0.07, 0.003],
          [0.071, 0.0],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        40,
      ),
      satinMat,
    );
    esc.rotation.x = Math.PI / 2;
    esc.position.set(x, WALL_Y, 0.0);
    fittings.add(esc);
    const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.06, 24), satinMat);
    stub.rotation.x = Math.PI / 2;
    stub.position.set(x, WALL_Y, 0.04);
    fittings.add(stub);
  }

  // --- the multi-function safety valve, on the cold inlet --------------------
  // Vertical body (with a non-return disc inside) and a relief branch to +x:
  // a poppet held on its seat by a spring, a lever on top, and a discharge
  // spigot pointing down. Brass can't ghost, so the body exists full + cut.
  const valveFull = new THREE.Group();
  const valveCut = new THREE.Group();
  fittings.add(valveFull, valveCut);
  const VB_R = 0.042;
  const bodyProfile = [
    [0.0, V_BOT],
    [0.034, V_BOT],
    [0.034, V_BOT + 0.03],
    [VB_R, V_BOT + 0.035],
    [VB_R, V_TOP - 0.035],
    [0.034, V_TOP - 0.03],
    [0.034, V_TOP],
    [0.0, V_TOP],
  ];
  const vbFull = shellArc(bodyProfile, brassMat, 0, TAU, 36);
  vbFull.position.set(VX, 0, AX);
  valveFull.add(vbFull);
  const vbCut = shellArc(bodyProfile, brassCutMat, KEEP_START, KEEP_LEN, 36);
  vbCut.position.set(VX, 0, AX);
  valveCut.add(vbCut);
  // the cut faces of the body (solid brass with a bore)
  for (const phi of [KEEP_START, -CUT_HALF]) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(VB_R - 0.024, V_TOP - V_BOT - 0.07), brassFaceMat);
    const rm = (VB_R + 0.024) / 2;
    f.rotation.y = phi - Math.PI / 2;
    f.position.set(VX + Math.sin(phi) * rm, (V_TOP + V_BOT) / 2, AX + Math.cos(phi) * rm);
    valveCut.add(f);
  }
  const boreMat = new THREE.MeshStandardMaterial({ color: 0x3a2e1a, roughness: 0.6, side: THREE.BackSide });
  const bore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, V_TOP - V_BOT - 0.07, 24, 1, true, KEEP_START, KEEP_LEN),
    boreMat,
  );
  bore.position.set(VX, (V_TOP + V_BOT) / 2, AX);
  valveCut.add(bore);
  const topNut = hexNut(0.05, 0.03, brassMat);
  topNut.position.set(VX, V_TOP + 0.0, AX);
  fittings.add(topNut);

  // non-return disc: a black cartridge disc on its seat, held shut
  const checkDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.01, 24), blackMat);
  checkDisc.position.set(VX, V_BOT + 0.06, AX);
  valveCut.add(checkDisc);
  const checkSeat = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.004, 8, 24), brassFaceMat);
  checkSeat.rotation.x = Math.PI / 2;
  checkSeat.position.set(VX, V_BOT + 0.053, AX);
  valveCut.add(checkSeat);
  const checkSpring = coil({ turns: 4, radius: 0.014, length: 0.05, wireRadius: 0.0025 }, steelMat).mesh;
  checkSpring.position.set(VX, V_BOT + 0.09, AX);
  valveCut.add(checkSpring);

  // relief branch: lathe about Y, turned so its axis runs along +x
  const RB_R = 0.036;
  const RB_X0 = VX + 0.03;
  const RB_X1 = VX + 0.16;
  const branchProfile = [
    [0.0, 0],
    [RB_R, 0],
    [RB_R, RB_X1 - RB_X0],
    [0.0, RB_X1 - RB_X0],
  ];
  function branch(mat, start, len) {
    const m = shellArc(branchProfile, mat, start, len, 32);
    // rotate local +Y onto +X, keeping local +Z on world +Z (cut faces camera)
    m.rotation.z = -Math.PI / 2;
    m.position.set(RB_X0, YR, AX);
    return m;
  }
  valveFull.add(branch(brassMat, 0, TAU));
  valveCut.add(branch(brassCutMat, KEEP_START, KEEP_LEN));
  const branchBore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, RB_X1 - RB_X0 - 0.01, 24, 1, true, KEEP_START, KEEP_LEN),
    boreMat,
  );
  branchBore.rotation.z = -Math.PI / 2;
  branchBore.position.set((RB_X0 + RB_X1) / 2, YR, AX);
  valveCut.add(branchBore);
  const endCap = hexNut(0.044, 0.026, brassMat);
  endCap.rotation.z = Math.PI / 2;
  endCap.position.set(RB_X1 + 0.013, YR, AX);
  fittings.add(endCap);
  // seat + poppet + spring (inside, seen in the section)
  const seat = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.005, 8, 24), brassFaceMat);
  seat.rotation.y = Math.PI / 2;
  seat.position.set(SEAT_X, YR, AX);
  valveCut.add(seat);
  const poppet = new THREE.Group();
  poppet.position.set(SEAT_X, YR, AX);
  valveCut.add(poppet);
  const poppetFace = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.008, 24), rubberMat);
  poppetFace.rotation.z = Math.PI / 2;
  poppetFace.position.x = 0.006;
  const poppetBody = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.016, 0.018, 24), brassFaceMat);
  poppetBody.rotation.z = Math.PI / 2;
  poppetBody.position.x = 0.018;
  poppet.add(poppetFace, poppetBody);
  const SPRING_X0 = SEAT_X + 0.027; // poppet back face at rest
  const SPRING_X1 = RB_X1 - 0.004;
  const SPRING_L = SPRING_X1 - SPRING_X0;
  const reliefSpring = coil({ turns: 6, radius: 0.017, length: SPRING_L, wireRadius: 0.0032 }, steelMat).mesh;
  // coil is built along Y, centred; turn it onto x and anchor its far end on
  // the end cap so compressing = scaling toward the cap
  const springPivot = new THREE.Group();
  springPivot.position.set(SPRING_X1, YR, AX);
  reliefSpring.rotation.z = Math.PI / 2;
  reliefSpring.position.x = -SPRING_L / 2;
  const springScale = new THREE.Group();
  springScale.add(reliefSpring);
  springPivot.add(springScale);
  valveCut.add(springPivot);
  // the lever (a test/drain lever on top of the branch)
  const leverPivot = new THREE.Group();
  leverPivot.position.set(RB_X1 - 0.005, YR + RB_R + 0.008, AX);
  const lever = beveledBox(0.12, 0.012, 0.03, redMat, 0.004);
  lever.position.x = -0.058;
  leverPivot.add(lever);
  leverPivot.rotation.z = -0.08;
  fittings.add(leverPivot);
  // discharge spigot, pointing down
  const spigot = rod(0.015, YR - SPIGOT_BOT - RB_R + 0.01, brassMat, 16);
  spigot.position.set(SPIGOT_X, SPIGOT_BOT, AX);
  fittings.add(spigot);
  const spigotLip = new THREE.Mesh(new THREE.TorusGeometry(0.015, 0.004, 8, 20), brassMat);
  spigotLip.rotation.x = Math.PI / 2;
  spigotLip.position.set(SPIGOT_X, SPIGOT_BOT, AX);
  fittings.add(spigotLip);
  const drop = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), dropMat);
  drop.userData.noOcclude = true;
  fittings.add(drop);

  // ==========================================================================
  //  GUTS — only ever seen sectioned
  // ==========================================================================
  const guts = new THREE.Group();
  group.add(guts);

  // tank: flat floor with a rolled corner, domed lid
  const tankProfile = [
    [0.0, TB0],
    [TANK_R - 0.03, TB0],
    [TANK_R - 0.009, TB0 + 0.009],
    [TANK_R, TB0 + 0.03],
    [TANK_R, TT],
    ...domeUp(TANK_R, TT, DOME),
  ];
  const LR = TANK_R - 0.008;
  const linerProfile = [
    [0.0, TB0 + 0.008],
    [LR - 0.03, TB0 + 0.008],
    [LR, TB0 + 0.038],
    [LR, TT],
    ...domeUp(LR, TT, DOME * 0.92),
  ];
  // weld bead where the domed lid is seam-welded onto the cylinder: a small
  // circular profile lathed round the tank axis (same phi convention as the cut)
  const beadPts = [];
  for (let i = 0; i <= 10; i++) {
    const a = -Math.PI / 2 + (i / 10) * Math.PI;
    beadPts.push([TANK_R + Math.cos(a) * 0.0055, TT + Math.sin(a) * 0.0055]);
  }
  const beadMat = materials.brushedSteel(0x9ea4ab);
  beadMat.roughness = 0.72;
  const bead = shellArc(beadPts, beadMat, KEEP_START, KEEP_LEN, 64);
  bead.position.z = AX;
  const tank = shellArc(tankProfile, tankMat, KEEP_START, KEEP_LEN, 64);
  tank.position.z = AX;
  const liner = shellArc(linerProfile, linerMat, KEEP_START, KEEP_LEN, 64);
  liner.position.z = AX;
  guts.add(tank, liner, bead);
  for (const phi of [KEEP_START, -CUT_HALF]) {
    guts.add(cutFace(LR + 0.003, TANK_R, TB0 + 0.03, TT, phi, tankFaceMat));
    guts.add(cutFace(LR, LR + 0.003, TB0 + 0.038, TT, phi, linerEdgeMat));
  }
  // floor section edge
  const floorEdge = new THREE.Mesh(new THREE.PlaneGeometry(TANK_R * 0.92, 0.008), tankFaceMat);
  for (const phi of [KEEP_START, -CUT_HALF]) {
    const fe = floorEdge.clone();
    fe.rotation.y = phi - Math.PI / 2;
    fe.position.set(Math.sin(phi) * TANK_R * 0.46, TB0 + 0.004, AX + Math.cos(phi) * TANK_R * 0.46);
    guts.add(fe);
  }

  // bottom flange: everything enters the tank through this plate
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.022, 48), steelMat);
  flange.position.set(0, TB0 - 0.016, AX);
  guts.add(flange);
  const gasket = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.006, 48), rubberMat);
  gasket.position.set(0, TB0 - 0.003, AX);
  guts.add(gasket);
  const bolts = boltCircle(8, 0.225, 0.014, brassMat, 0.016);
  bolts.position.set(0, TB0 - 0.034, AX);
  guts.add(bolts);

  // water: stacked bands, plain transparent (the element, pipes and plumes
  // sit INSIDE it and must stay visible — never transmission)
  const waterGroup = new THREE.Group();
  guts.add(waterGroup);
  const W0 = TB0 + 0.01;
  const slabH = (TT - W0) / SLABS;
  const slabs = [];
  for (let i = 0; i < SLABS; i++) {
    const mat = new THREE.MeshPhysicalMaterial({
      color: COLD.clone(),
      emissive: COLD.clone(),
      emissiveIntensity: 0.3,
      roughness: 0.15,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const y0 = W0 + i * slabH;
    // the band and its two section faces share one material: bake them into
    // ONE geometry (16 draw calls for the water instead of 48)
    const parts = [];
    const bandGeo = new THREE.CylinderGeometry(WATER_R, WATER_R, slabH, 48, 1, true, KEEP_START, KEEP_LEN);
    bandGeo.translate(0, y0 + slabH / 2, AX);
    parts.push(bandGeo);
    for (const phi of [KEEP_START, -CUT_HALF]) {
      const f = cutFace(0, WATER_R, y0, y0 + slabH, phi, mat);
      f.updateMatrix();
      parts.push(f.geometry.clone().applyMatrix4(f.matrix));
    }
    waterGroup.add(new THREE.Mesh(mergeGeometries(parts), mat));
    slabs.push(mat);
  }
  const waterCap = shellArc(domeUp(WATER_R, TT, DOME * 0.85), slabs[SLABS - 1], KEEP_START, KEEP_LEN, 48);
  waterCap.position.z = AX;
  waterGroup.add(waterCap);
  waterGroup.traverse((o) => {
    if (o.isMesh) o.userData.noOcclude = true;
  });

  // heating element: one copper sheath folded into two hairpins (an M),
  // both ends through the flange
  const elemPts = [];
  const RB = (LEG_X[1] - LEG_X[0]) / 2;
  const legPts = (x, ya, yb) => {
    const n = 10;
    for (let i = 0; i <= n; i++) elemPts.push([x, ya + ((yb - ya) * i) / n, ELEM_Z]);
  };
  const bend = (xa, xb, yc, up) => {
    const cx = (xa + xb) / 2;
    for (let i = 1; i < 10; i++) {
      const a = (i / 10) * Math.PI;
      elemPts.push([cx - Math.cos(a) * RB * Math.sign(xb - xa), yc + (up ? 1 : -1) * Math.sin(a) * RB, ELEM_Z]);
    }
  };
  legPts(LEG_X[0], TB0 - 0.03, ELEM_TOP - RB);
  bend(LEG_X[0], LEG_X[1], ELEM_TOP - RB, true);
  legPts(LEG_X[1], ELEM_TOP - RB, ELEM_BOT_BEND + RB);
  bend(LEG_X[1], LEG_X[2], ELEM_BOT_BEND + RB, false);
  legPts(LEG_X[2], ELEM_BOT_BEND + RB, ELEM_TOP - RB);
  bend(LEG_X[2], LEG_X[3], ELEM_TOP - RB, true);
  legPts(LEG_X[3], ELEM_TOP - RB, TB0 - 0.03);
  const dedup = elemPts.filter(
    (p, i) => i === 0 || Math.hypot(p[0] - elemPts[i - 1][0], p[1] - elemPts[i - 1][1]) > 1e-4,
  );
  const element = tubeAlong(dedup, 0.019, copperMat, { tubularSegments: 420, radialSegments: 12, tension: 0.0 });
  guts.add(element);
  // terminals under the flange
  for (const x of [LEG_X[0], LEG_X[3]]) {
    const t = rod(0.012, 0.05, brassMat, 12);
    t.position.set(x, TB0 - 0.08, ELEM_Z);
    guts.add(t);
    const nut = hexNut(0.02, 0.012, brassMat);
    nut.position.set(x, TB0 - 0.052, ELEM_Z);
    guts.add(nut);
  }

  // magnesium anode on a threaded stud, toward the back
  const anode = rod(0.022, ANODE_TOP - TB0, anodeMat, 18);
  anode.position.set(ANODE_X, TB0, ANODE_Z);
  const anodeCap = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 10, 0, TAU, 0, Math.PI / 2), anodeMat);
  anodeCap.position.set(ANODE_X, ANODE_TOP, ANODE_Z);
  guts.add(anode, anodeCap);

  // inlet: short stub capped by a diffuser that sprays sideways, low
  const inletPipe = rod(PIPE_R, DIFF_Y - (SB - 0.02), steelMat, 18);
  inletPipe.position.set(PIPE_X, SB - 0.02, AX);
  guts.add(inletPipe);
  const diffuser = new THREE.Group();
  diffuser.position.set(PIPE_X, DIFF_Y, AX);
  const diffBody = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 24), steelMat);
  diffBody.position.y = 0.025;
  const diffTop = new THREE.Mesh(new THREE.SphereGeometry(0.036, 20, 10, 0, TAU, 0, Math.PI / 2), steelMat);
  diffTop.position.y = 0.05;
  diffuser.add(diffBody, diffTop);
  const holeGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.006, 10);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const h = new THREE.Mesh(holeGeo, blackMat);
    h.rotation.z = Math.PI / 2;
    h.rotation.y = -a;
    h.position.set(Math.cos(a) * 0.036, 0.026, Math.sin(a) * 0.036);
    diffuser.add(h);
  }
  guts.add(diffuser);

  // outlet: rises the full height and drinks from just under the lid
  const outletPipe = rod(PIPE_R, OUT_MOUTH - (SB - 0.02), steelMat, 18);
  outletPipe.position.set(-PIPE_X, SB - 0.02, AX);
  guts.add(outletPipe);
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(PIPE_R, 0.005, 8, 20), steelMat);
  mouth.rotation.x = Math.PI / 2;
  mouth.position.set(-PIPE_X, OUT_MOUTH, AX);
  guts.add(mouth);
  const mouthHole = new THREE.Mesh(new THREE.CircleGeometry(PIPE_R - 0.004, 20), blackMat);
  mouthHole.rotation.x = -Math.PI / 2;
  mouthHole.position.set(-PIPE_X, OUT_MOUTH - 0.004, AX);
  guts.add(mouthHole);

  // --- thermostat: a snap-disc thermostat clipped to the RIGHT flank ---------
  // Built along local +x (out from the tank wall), sectioned toward the camera.
  // Order from the wall out: mounting plate, aluminium sensing cup, bimetal
  // disc, ceramic body holding a push pin, a sprung contact arm against a
  // fixed contact, two terminals.
  const STAT_S = 1.3; // drawn ~1.3x a 25 mm KSD-class body so it reads
  const statGroup = new THREE.Group();
  statGroup.position.set(TANK_R, STAT_Y, AX);
  statGroup.scale.setScalar(STAT_S);
  guts.add(statGroup);
  const plate = beveledBox(0.01, 0.15, 0.09, steelMat, 0.003);
  plate.position.x = 0.005;
  statGroup.add(plate);
  for (const yy of [-0.058, 0.058]) {
    const scr = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.008, 6), steelMat);
    scr.rotation.z = Math.PI / 2;
    scr.position.set(0.013, yy, 0);
    statGroup.add(scr);
  }
  const alu = materials.aluminum();
  alu.side = THREE.DoubleSide;
  function axial(profile, mat, start = KEEP_START, len = KEEP_LEN, x0 = 0) {
    const m = shellArc(profile, mat, start, len, 32);
    m.rotation.z = -Math.PI / 2;
    m.position.x = x0;
    return m;
  }
  // cup: x 0.01..0.03 (local profile y = distance along the axis)
  statGroup.add(
    axial(
      [
        [0.0, 0.0],
        [0.05, 0.0],
        [0.05, 0.02],
        [0.044, 0.02],
        [0.044, 0.004],
        [0.0, 0.004],
      ],
      alu,
      KEEP_START,
      KEEP_LEN,
      0.01,
    ),
  );
  // ceramic body: x 0.03..0.09, a thick-walled cup open toward the disc
  statGroup.add(
    axial(
      [
        [0.044, 0.0],
        [0.054, 0.0],
        [0.054, 0.06],
        [0.0, 0.06],
        [0.0, 0.05],
        [0.044, 0.05],
        [0.044, 0.0],
      ],
      ceramicMat,
      KEEP_START,
      KEEP_LEN,
      0.03,
    ),
  );
  for (const phi of [KEEP_START, -CUT_HALF]) {
    // section faces of the ceramic wall, in the local (y,z) plane about +x
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.01), ceramicFaceMat);
    // lathe point (r sin phi, y, r cos phi) lands at (y, -r sin phi, r cos phi)
    // once axial() turns +Y onto +X
    f.position.set(0.06, -0.049 * Math.sin(phi), 0.049 * Math.cos(phi));
    f.rotation.x = phi + Math.PI / 2;
    statGroup.add(f);
  }
  // bimetal disc: a shallow dome that flips when it passes its set point
  const discPivot = new THREE.Group();
  discPivot.position.x = 0.031;
  statGroup.add(discPivot);
  const discPts = [];
  for (let i = 0; i <= 12; i++) {
    const r = (i / 12) * 0.042;
    discPts.push(new THREE.Vector2(r, 0.012 * (1 - (r / 0.042) ** 2)));
  }
  const bimetal = new THREE.Mesh(new THREE.LatheGeometry(discPts.reverse(), 40), bimetalMat);
  bimetal.rotation.z = Math.PI / 2; // dome (+Y) points to -x: toward the tank, cold
  const discFlip = new THREE.Group();
  discFlip.add(bimetal);
  discPivot.add(discFlip);
  // push pin (ceramic), rides the disc centre
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.036, 12), ceramicFaceMat);
  pin.rotation.z = Math.PI / 2;
  statGroup.add(pin);
  // contacts: fixed strip low-inner, sprung arm hinged at the top
  const fixedStrip = beveledBox(0.004, 0.028, 0.014, contactMat, 0.001);
  fixedStrip.position.set(0.064, -0.03, 0);
  statGroup.add(fixedStrip);
  const fixedDot = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 12, 8), silverMat);
  fixedDot.position.set(0.0685, -0.028, 0);
  statGroup.add(fixedDot);
  const armPivot = new THREE.Group();
  armPivot.position.set(0.074, 0.036, 0);
  statGroup.add(armPivot);
  const arm = beveledBox(0.004, 0.072, 0.014, contactMat, 0.001);
  arm.position.y = -0.036;
  armPivot.add(arm);
  const armDot = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 12, 8), silverMat);
  armDot.position.set(-0.004, -0.064, 0);
  armPivot.add(armDot);
  // terminals out the back
  for (const yy of [-0.022, 0.022]) {
    const tab = beveledBox(0.034, 0.005, 0.016, brassMat, 0.001);
    tab.position.set(0.106, yy, 0);
    statGroup.add(tab);
  }

  // --- thermal cut-out: same family, just below, red manual-reset button ----
  const cutGroup = new THREE.Group();
  cutGroup.position.set(TANK_R, CUT_Y, AX);
  cutGroup.scale.setScalar(STAT_S);
  guts.add(cutGroup);
  const cplate = beveledBox(0.01, 0.15, 0.09, steelMat, 0.003);
  cplate.position.x = 0.005;
  cutGroup.add(cplate);
  cutGroup.add(axial([[0.0, 0.0], [0.05, 0.0], [0.05, 0.02], [0.0, 0.02]], materials.aluminum(), 0, TAU, 0.01));
  cutGroup.add(
    axial(
      [
        [0.0, 0.0],
        [0.054, 0.0],
        [0.054, 0.056],
        [0.04, 0.062],
        [0.0, 0.062],
      ],
      ceramicMat,
      0,
      TAU,
      0.03,
    ),
  );
  const reset = axial(
    [
      [0.0, 0.0],
      [0.017, 0.0],
      [0.017, 0.016],
      [0.012, 0.022],
      [0.0, 0.022],
    ],
    redMat,
    0,
    TAU,
    0.092,
  );
  cutGroup.add(reset);
  for (const yy of [-0.03, 0.03]) {
    const tab = beveledBox(0.03, 0.005, 0.016, brassMat, 0.001);
    tab.position.set(0.1, yy, 0);
    cutGroup.add(tab);
  }

  // wiring, the series chain: mains -> cut-out -> thermostat -> element
  const TX = TANK_R + 0.106 * STAT_S + 0.02; // just past the terminal tabs
  const wire = (pts, mat) =>
    guts.add(tubeAlong(pts, 0.006, mat, { tubularSegments: 70, radialSegments: 8 }));
  // jumper: cut-out top terminal up to the thermostat's top terminal
  wire(
    [
      [TX - 0.01, CUT_Y + 0.03 * STAT_S, AX],
      [TX + 0.05, (CUT_Y + STAT_Y) / 2, AX - 0.03],
      [TX - 0.01, STAT_Y + 0.022 * STAT_S, AX],
    ],
    wireBlackMat,
  );
  // thermostat bottom terminal down to the element's right terminal
  wire(
    [
      [TX - 0.01, STAT_Y - 0.022 * STAT_S, AX],
      [TX + 0.035, STAT_Y - 0.12, AX - 0.05],
      [TX + 0.03, CUT_Y - 0.12, AX - 0.07],
      [TANK_R - 0.02, TB0 - 0.07, AX - 0.04],
      [LEG_X[3], TB0 - 0.085, ELEM_Z],
    ],
    wireRedMat,
  );
  // mains in: cut-out bottom terminal down into the control strip
  wire(
    [
      [TX - 0.01, CUT_Y - 0.03 * STAT_S, AX],
      [TX + 0.02, CUT_Y - 0.12, AX + 0.02],
      [TANK_R + 0.04, SHELL_CUT_Y + 0.02, AX + 0.05],
      [TANK_R - 0.02, SHELL_CUT_Y - 0.03, AX + 0.06],
    ],
    wireBlackMat,
  );
  // neutral: element's left terminal down into the strip
  wire(
    [
      [LEG_X[0], TB0 - 0.085, ELEM_Z],
      [LEG_X[0] - 0.06, TB0 - 0.09, ELEM_Z + 0.02],
      [-TANK_R + 0.06, SHELL_CUT_Y - 0.03, AX + 0.04],
    ],
    materials.polymer(0x2a4fa0),
  );

  // ==========================================================================
  //  DOT STREAMS — one InstancedMesh per stream (was one Mesh per dot: 72 draw
  //  calls on the busiest steps). Unlit, with HDR per-instance colour so the
  //  dots still bloom like the old emissive spheres; a hidden dot is scale 0.
  // ==========================================================================
  const _dm = new THREE.Matrix4();
  const _dq = new THREE.Quaternion();
  const _ds = new THREE.Vector3();
  const _dc = new THREE.Color();
  function dotStream(count, radius, opacity) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity, depthWrite: false });
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(radius, 12, 9), mat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; // bounds come from the geometry, not the dots
    mesh.userData.noOcclude = true;
    for (let i = 0; i < count; i++) mesh.setColorAt(i, _dc.setRGB(1, 1, 1));
    return {
      mesh,
      set(i, pos, scale, color, gain = 1.5) {
        _dm.compose(pos, _dq, _ds.setScalar(Math.max(0, scale)));
        mesh.setMatrixAt(i, _dm);
        if (color) mesh.setColorAt(i, _dc.copy(color).multiplyScalar(gain));
      },
      commit() {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      },
    };
  }

  // ==========================================================================
  //  PLUMES — warm water lifting off the element legs
  // ==========================================================================
  const PLUMES = 30;
  const plumeStream = dotStream(PLUMES, 0.014, 0.75);
  const plumeGroup = plumeStream.mesh;
  guts.add(plumeGroup);
  const PLUME_COL = new THREE.Color(0xff8a4a);
  for (let i = 0; i < PLUMES; i++) plumeStream.mesh.setColorAt(i, _dc.copy(PLUME_COL).multiplyScalar(1.6));
  const plumes = [];
  for (let i = 0; i < PLUMES; i++) {
    const k = ((i * 61) % 100) / 100;
    plumes.push({
      seed: i / PLUMES,
      x: LEG_X[i % 4] + (k - 0.5) * 0.03,
      z: ELEM_Z + 0.03 + k * 0.12,
      y0: TB0 + 0.12 + (((i * 37) % 100) / 100) * 0.45,
      wob: k * TAU,
    });
  }

  // ==========================================================================
  //  DRAW CIRCUIT — wall -> valve -> inlet -> diffuser -> up -> outlet -> wall
  // ==========================================================================
  const circuit = chainPath([
    coldHosePts.slice().reverse(),
    [
      [VX, V_BOT, AX],
      [VX, DIFF_Y + 0.03, AX],
    ],
    [
      [VX, DIFF_Y + 0.03, AX],
      [VX - 0.05, DIFF_Y + 0.0, AX + 0.12],
      [0.0, TB0 + 0.06, AX + 0.2],
      [-0.08, TB0 + 0.2, AX + 0.21],
    ],
    [
      [-0.08, TB0 + 0.2, AX + 0.21],
      [-0.04, TB0 + 0.6, AX + 0.21],
      [-0.1, TT - 0.02, AX + 0.15],
      [-PIPE_X, OUT_MOUTH + 0.035, AX + 0.03],
      [-PIPE_X, OUT_MOUTH, AX],
    ],
    [
      [-PIPE_X, OUT_MOUTH, AX],
      [-PIPE_X, SB - 0.11, AX],
    ],
    hotHosePts,
  ]);
  const PACKETS = 26;
  const packetStream = dotStream(PACKETS, 0.028, 0.95);
  const packetGroup = packetStream.mesh;
  group.add(packetGroup);
  const packets = [];
  for (let i = 0; i < PACKETS; i++) packets.push({ seed: i / PACKETS });
  // fraction of the circuit at which a packet enters/leaves the tank, used to
  // colour (cold before the diffuser, warming on the rise, hot after the mouth)
  const lenAt = (pt, path = circuit) => {
    let best = 0;
    let bd = 1e9;
    const v = new THREE.Vector3(...pt);
    for (let i = 0; i <= 400; i++) {
      const d = path.getPointAt(i / 400).distanceTo(v);
      if (d < bd) {
        bd = d;
        best = i / 400;
      }
    }
    return best;
  };
  const T_DIFF = lenAt([VX, DIFF_Y + 0.03, AX]);
  const T_MOUTH = lenAt([-PIPE_X, OUT_MOUTH, AX]);
  // Inside the tank a packet is shown ONLY where the copy says water goes: the
  // cold sideways spread along the floor, and the top layer sliding into the
  // mouth. A single ball rising inlet-to-outlet through the middle would
  // depict exactly the mixing the tank avoids.
  const T_SPREAD = lenAt([0.0, TB0 + 0.06, AX + 0.2]);
  const T_TOP = lenAt([-0.1, TT - 0.02, AX + 0.15]);

  // expansion creep: heated water pushed back DOWN the valve bore (the only
  // stretch the section shows), into the side chamber up to the relief seat —
  // and, only while the seat is lifted, on past it and down the spigot
  const backPath = chainPath([
    [
      [VX, V_TOP - 0.012, AX],
      [VX, YR + 0.012, AX],
    ],
    [
      [VX, YR + 0.012, AX],
      [VX + 0.012, YR, AX],
      [SEAT_X - 0.004, YR, AX],
    ],
    [
      [SEAT_X - 0.004, YR, AX],
      [SPIGOT_X - 0.01, YR, AX + 0.01],
      [SPIGOT_X, YR - 0.03, AX],
      [SPIGOT_X, SPIGOT_BOT + 0.01, AX],
    ],
  ]);
  const U_SEAT = lenAt([SEAT_X - 0.004, YR, AX], backPath);
  const BACKS = 16;
  const backStream = dotStream(BACKS, 0.0075, 0.9);
  const backGroup = backStream.mesh;
  group.add(backGroup);
  const BACK_COL = new THREE.Color(0xff9a5a);
  for (let i = 0; i < BACKS; i++) backStream.mesh.setColorAt(i, _dc.copy(BACK_COL).multiplyScalar(1.6));
  const backs = [];
  for (let i = 0; i < BACKS; i++) backs.push({ seed: i / BACKS });

  // verify.mjs's pose hash reads Object3D transforms, which cannot see inside
  // an InstancedMesh; this never-rendered probe mirrors the stream phases so a
  // step whose only motion is a dot stream still registers as moving.
  const phaseProbe = new THREE.Object3D();
  group.add(phaseProbe);

  // markers for moving callouts
  const clineMarker = new THREE.Object3D();
  clineMarker.position.set(0.02, TB0, AX + WATER_R * 0.9);
  guts.add(clineMarker);

  // ==========================================================================
  //  CALLOUTS
  // ==========================================================================
  const labels = calloutSets(['exterior', 'inside', 'heat', 'flow', 'draw', 'thermostat', 'valve']);
  const front = (y, phi, off = 0.01) => eggPoint(y, phi, off).toArray();

  labels.add('exterior', fittings, 'Hot water out', [-PIPE_X, SB - 0.26, AX + 0.03], 200, 70);
  labels.add('exterior', fittings, 'Cold water in', [VX, V_BOT - 0.06, AX + 0.04], -20, 90);
  labels.add('exterior', fittings, 'Safety valve', [RB_X1 - 0.02, YR + 0.02, AX + 0.03], 10, 80);
  labels.add('exterior', shellFull, 'Power lamp', front(LAMP_Y, LAMP_PHI, 0.02), 30, 110);
  labels.add('exterior', shellFull, 'Heating lamp', front(LAMP_Y, -LAMP_PHI, 0.02), 150, 70);

  labels.add('inside', guts, 'Inner tank — 3 litres', [Math.sin(CUT_HALF) * TANK_R, TT - 0.12, AX + Math.cos(CUT_HALF) * TANK_R + 0.005], 24, 100);
  labels.add('inside', guts, 'Heating element — 3,000 W', [LEG_X[3], ELEM_TOP - 0.5, ELEM_Z + 0.02], -60, 120);
  labels.add('inside', guts, 'Magnesium anode', [ANODE_X, ANODE_TOP - 0.1, ANODE_Z], -10, 120);
  labels.add('inside', guts, 'Bottom flange', [-0.12, TB0 - 0.02, AX + 0.21], -100, 70);

  labels.add('heat', guts, 'Heating element — 3,000 W', [LEG_X[3], TB0 + 0.3, ELEM_Z], -14, 130);
  labels.add('heat', guts, 'Warm water rises', [-0.02, TB0 + 0.55, AX + 0.12], 34, 120);
  labels.add('heat', guts, 'Hottest at the top', [0.05, TT - 0.07, AX + 0.2], -10, 110);

  labels.add('flow', guts, 'Inlet diffuser', [PIPE_X, DIFF_Y + 0.04, AX + 0.03], -18, 110);
  labels.add('flow', guts, 'Outlet pipe', [-PIPE_X, TB0 + 0.45, AX + 0.02], 160, 60);
  labels.add('flow', guts, 'Drinks from the top', [-PIPE_X, OUT_MOUTH, AX + 0.02], 40, 120);

  labels.add('draw', clineMarker, 'Hot / cold boundary', [0, 0, 0], 16, 120);
  labels.add('draw', guts, 'Outlet mouth', [-PIPE_X, OUT_MOUTH, AX + 0.02], 40, 120);

  labels.add('thermostat', statGroup, 'Thermostat', [0.06, 0.056, 0.03], 30, 90);
  labels.add('thermostat', discPivot, 'Bimetal disc', [0, -0.03, 0.02], -40, 90);
  labels.add('thermostat', armPivot, 'Contacts', [0, -0.064, 0.012], -10, 90);
  labels.add('thermostat', cutGroup, 'Thermal cut-out', [0.06, -0.05, 0.03], -20, 90);
  labels.add('thermostat', cutGroup, 'Reset button', [0.106, 0, 0.012], 10, 70);

  labels.add('valve', fittings, 'Relief spring', [RB_X1 - 0.05, YR, AX + 0.02], 30, 90);
  labels.add('valve', fittings, 'Non-return valve', [VX, V_BOT + 0.06, AX + 0.02], 200, 70);
  labels.add('valve', fittings, 'Drip outlet', [SPIGOT_X, SPIGOT_BOT, AX + 0.015], -20, 80);
  labels.add('valve', fittings, 'To the tank', [VX, SB - 0.06, AX + 0.052], 30, 90);

  // ==========================================================================
  //  POSE
  // ==========================================================================
  const state = {
    reveal: 0,
    spin: 0,
    flow: 0,
    draw: 0,
    heat: 0,
    rise: 0,
    plume: 0,
    warm: 1,
    cline: 0,
    cool: 0.35,
    snap: 0,
    lamp: 0,
    valve: 0,
    back: 0,
    backOn: 0,
    drip: 0,
    kick: 0,
  };

  const tmp = new THREE.Color();
  const coldCopper = new THREE.Color(0xb87333);
  const warmCopper = new THREE.Color(0xd8803e);

  // temperature 0..1 at relative tank height h
  function tempAt(h) {
    const above = win(h, state.cline - 0.06, state.cline + 0.06);
    return state.warm * above * (1 - state.cool * (1 - h));
  }

  function paintWater() {
    for (let i = 0; i < SLABS; i++) {
      const h = (i + 0.5) / SLABS;
      tmp.copy(COLD).lerp(HOT, clamp01(tempAt(h)));
      slabs[i].color.copy(tmp);
      slabs[i].emissive.copy(tmp);
    }
    clineMarker.position.y = W0 + clamp01(state.cline) * (TT - W0);
  }

  function placePackets(revealed) {
    const on = state.draw > 0.5;
    packetGroup.visible = on;
    const outTemp = tempAt(1);
    packets.forEach(({ seed }, i) => {
      const t = (state.flow + seed) % 1;
      const p = circuit.getPointAt(t);
      // cold until it reaches the top layer, then the top layer's temperature
      const w = outTemp * win(t, T_TOP - 0.01, T_TOP + 0.01);
      tmp.copy(COLD).lerp(HOT, w);
      // fade out at the end of the floor spread, back in just under the lid
      const a = 1 - win(t, T_SPREAD - 0.014, T_SPREAD + 0.002) + win(t, T_TOP - 0.004, T_TOP + 0.012);
      // sealed: only packets outside the cover are honest to show (and the
      // hoses hide those anyway)
      const vis = a > 0.03 && (revealed || p.y < SB - 0.36);
      packetStream.set(i, p, vis ? a : 0, tmp);
    });
    packetStream.commit();
  }

  const _pp = new THREE.Vector3();
  function placePlumes(revealed) {
    const on = revealed && state.plume > 0.01;
    plumeGroup.visible = on;
    // positions update even while hidden, so the pose is a pure function of
    // the scalars (verify seeks steps without activating them)
    plumes.forEach(({ seed, x, z, y0, wob }, i) => {
      const u = (state.rise + seed) % 1;
      const y = y0 + u * (TT + 0.03 - y0);
      _pp.set(x + Math.sin(u * TAU + wob) * 0.012, y, z);
      const sc = Math.sin(Math.PI * u) * state.plume;
      plumeStream.set(i, _pp, sc > 0.02 ? sc : 0);
    });
    plumeStream.commit();
  }

  function placeBack(revealed) {
    const on = revealed && state.backOn > 0.5;
    backGroup.visible = on;
    const open = state.valve > 0.3;
    backs.forEach(({ seed }, i) => {
      const u = (state.back + seed) % 1;
      // closed seat: the stream piles up against it instead of passing
      const uu = open ? u : Math.min(u, U_SEAT - 0.01 * ((seed * 7) % 1));
      const vis = open || u < U_SEAT + 0.15;
      // grow in at the top of the bore: a dot whose phase wraps 1 -> 0 must
      // not pop into existence (the wrap-pixel probe caught exactly that)
      backStream.set(i, backPath.getPointAt(uu), vis ? win(u, 0, 0.06) : 0);
    });
    backStream.commit();
  }

  function placeValve() {
    const lift = clamp01(state.valve) * 0.016;
    poppet.position.x = SEAT_X + lift;
    springScale.scale.x = (SPRING_L - lift) / SPRING_L;
    // the drop: swells on the spigot lip, then lets go
    const d = state.drip;
    if (d > 0.35 && d < 0.8) {
      drop.visible = true;
      if (d < 0.62) {
        const g = win(d, 0.35, 0.6);
        drop.scale.set(0.4 + 0.6 * g, 0.4 + 0.75 * g, 0.4 + 0.6 * g);
        drop.position.set(SPIGOT_X, SPIGOT_BOT - 0.008 - 0.012 * g, AX);
      } else {
        const f = (d - 0.62) / 0.18;
        drop.scale.set(0.95, 1.2, 0.95);
        drop.position.set(SPIGOT_X, SPIGOT_BOT - 0.02 - f * f * 0.45, AX);
      }
    } else {
      drop.visible = false;
    }
  }

  function placeThermostat() {
    const s = clamp01(state.snap);
    // the disc inverts: dome toward the tank (cold) -> dome outward (hot)
    discFlip.scale.x = 1 - 2 * s;
    // pin rests on the disc plane; the snapped dome (apex +0.012) drives it
    // out by 12 mm-scale, which tips the hinged arm off the fixed contact
    pin.position.set(0.035 + 0.018 + 0.012 * s, 0, 0);
    // + follow-through: the arm overshoots when flung open and bounces once off
    // the fixed contact when it snaps shut (real contact bounce); `kick` is
    // shaped by the step timeline, secondary to the disc
    armPivot.rotation.z = 0.31 * s + state.kick;
  }

  function apply() {
    group.rotation.y = state.spin;
    const revealed = state.reveal > 0.5;
    show(shellFull, !revealed);
    show(shellCut, revealed);
    show(guts, revealed);
    show(valveFull, !revealed);
    show(valveCut, revealed);

    paintWater();
    placePackets(revealed);
    placePlumes(revealed);
    placeBack(revealed);
    phaseProbe.position.set(state.rise % 1, state.flow % 1, state.back % 1);
    placeValve();
    placeThermostat();

    const h = clamp01(state.heat);
    copperMat.color.copy(coldCopper).lerp(warmCopper, h);
    copperMat.emissiveIntensity = 0.55 * h;
    heatLampMat.emissiveIntensity = 2.2 * clamp01(state.lamp);
    heatLampMat.color.set(state.lamp > 0.5 ? 0xff7a50 : 0x6b2a1c);
  }
  apply();

  return {
    group: root,
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    setLabels: labels.setLabels,
    parts: {
      shell: shellFull,
      section: shellCut,
      guts,
      water: waterGroup,
      element,
      anode,
      diffuser,
      outletPipe,
      thermostat: statGroup,
      bimetal: discFlip,
      contactArm: armPivot,
      cutout: cutGroup,
      valve: fittings,
      poppet,
      drop,
      packets: packetGroup,
      plumes: plumeGroup,
    },
  };
}
