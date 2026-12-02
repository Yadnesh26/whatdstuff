import * as THREE from 'three';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, tubeAlong } from '../../framework/geometry.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A generic RPG-7-pattern launcher with a PG-7V-pattern HEAT round, staged as a
// product shot. CONCEPTUAL physics only (see story.js scope note): proportions
// follow the published envelope (950 mm tube, 40 mm bore, 85 mm warhead, ~0.93 m
// round) and nothing finer. No fills, masses or liner dimensions are stated.
//
// SCALE: every launcher/round part is authored in METRES and the rig group is
// scaled by S = 2.6 (1 m = 2.6 world units). Target ratios:
//   tube length : bore           950 : 40
//   warhead dia : bore            85 : 40  (over-calibre: only the tail fits)
//   round length : tube          930 : 950
//   loaded round sticks out       ~480 mm ahead of the muzzle
//
// Axis is +X (muzzle to the right), camera on +Z. "Cut" keeps the far (-Z)
// half of turned parts and lays warm section faces on z = 0.
//
// THREE SCENES, one visible at a time (state.mode):
//   'display' — the launcher on its plinth: sway / load / fire laps
//   'flight'  — one round on a compressed treadmill range (posts scroll past)
//   'impact'  — a 6.5x cut-away warhead meeting a steel plate
// Every scalar is a lap fraction 0..1 driven by exactly one step timeline; all
// transforms update unconditionally (verify.mjs seeks without activating) and
// only VISIBILITY is gated on mode. Every lap ends on the pose it started on.

const S = 2.6; // world units per metre

// ---- launcher (metres, rig-local: x = 0 at the rear of the tube) -----------
const TUBE_L = 0.95;
const BORE_R = 0.02;
const TUBE_R = 0.0255;
const MUZZLE = TUBE_L;
const LOADED_NOSE = MUZZLE + 0.48; // warhead + motor ride outside the tube
const RIG_X = -1.55; // world x of the tube's rear end
const Y0 = 1.0; // world height of the bore axis
const PLINTH_TOP = 0.2;

// trigger group (rig-local)
const HAMMER_PIVOT = [0.508, -0.062];
const HAMMER_LEN = 0.046;
const PIN_X = 0.553; // firing pin, up through the tube wall into the booster primer
const A_STRUCK = (34 * Math.PI) / 180;
const A_COCKED = (150 * Math.PI) / 180;

// ---- round (metres, round-local: nose tip at x = 0, body toward -X) --------
const WH_R = 0.0425; // 85 mm warhead
const MOTOR_R = 0.0195;
const BOOM_R = 0.009;
const X_TIP = -0.022; // fuze cap / ogive joint
const X_OGIVE = -0.2; // ogive / body
const X_BODY = -0.29; // body / base taper
const X_BASE = -0.335; // warhead base / motor
const X_NOZ = -0.343; // ring of angled sustainer nozzles
const X_MOTOR_END = -0.5;
const X_BOOSTER = -0.68; // booster front (thread)
const X_BOOSTER_END = -0.905;
const X_TAIL_END = -0.93;
const X_HINGE = -0.668;
const FIN_SPAN = 0.11;
const FIN_CHORD = 0.008;
const N_NOZ = 6;

// ---- flight treadmill (world) ---------------------------------------------
const FN_X = 1.55; // tracked nose x
const FN_Y = 1.25;
const POST_Z = -0.95;
const K = 0.7; // world units per metre of RANGE (compressed vs the round)
const D0 = 2; // range distance at lap start (m)
const U_LIGHT = 0.4; // lap fraction at which the rocket lights (11 m)
const TAU_S = 9 / (115 * U_LIGHT); // seconds of real flight per lap unit

// ---- impact insert (metres, scaled SI) -------------------------------------
const SI = 6.5;
const IMP_X = 0.55; // world x of the insert origin
const IY = 1.15 / SI; // axis height, insert-local
const PLATE_X0 = 0.06; // plate front face (nose touches here)
const PLATE_T = 0.06;
const HOLE_R = 0.011;
const START_DX = -0.12;

const SECTION = new THREE.MeshStandardMaterial({
  color: 0xd9ad6c,
  roughness: 0.55,
  metalness: 0.2,
  side: THREE.DoubleSide,
});

// Turned part from a CCW closed polygon [[r, x], ...] (r horizontal): bottom
// edge outward, outer side forward, top edge inward, inner side back — that
// order gives LatheGeometry outward normals. Returns the full solid, the far
// (-Z) half, and the flat section faces on z = 0.
function revolved(profile, mat, { seg = 64, cast = true, secMat = SECTION } = {}) {
  const pts = [];
  for (let i = 0; i <= profile.length; i++) {
    const [r, x] = profile[i % profile.length];
    pts.push(new THREE.Vector2(r, x), new THREE.Vector2(r, x));
  }
  const mk = (phiStart, phiLen, s) => {
    const g = new THREE.LatheGeometry(pts, s, phiStart, phiLen);
    g.rotateZ(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  };
  const full = mk(0, TAU, seg);
  const half = mk(Math.PI / 2, Math.PI, Math.round(seg / 2));
  const sec = new THREE.Group();
  for (const sign of [1, -1]) {
    const shape = new THREE.Shape();
    profile.forEach(([r, x], i) => (i ? shape.lineTo(x, sign * r) : shape.moveTo(x, sign * r)));
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), secMat);
    m.position.z = 0.0004;
    sec.add(m);
  }
  return { full, half, sec };
}

// along-X cylinder (origin at its x0 end)
function rodX(r0, r1, len, mat, seg = 24) {
  const g = new THREE.CylinderGeometry(r1, r0, len, seg);
  g.rotateZ(-Math.PI / 2);
  g.translate(len / 2, 0, 0);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// hot-gas colour ramp: p = 1 white-hot, 0 dull ember (warm white top stop)
function heat(p, out) {
  if (p > 0.6) {
    const t = (p - 0.6) / 0.4;
    return out.setRGB(1.0, 0.55 + 0.23 * t, 0.16 + 0.29 * t);
  }
  const t = p / 0.6;
  return out.setRGB(0.35 + 0.65 * t, 0.08 + 0.47 * t, 0.03 + 0.13 * t);
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

function particleMesh(N) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), mat, N);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.userData.noOcclude = true;
  for (let i = 0; i < N; i++) mesh.setColorAt(i, _c.setRGB(0, 0, 0));
  return mesh;
}
function putParticle(mesh, i, x, y, z, size, color) {
  _q.identity();
  _m.compose(_p.set(x, y, z), _q, _s.setScalar(size));
  mesh.setMatrixAt(i, _m);
  mesh.setColorAt(i, color);
}
function hideParticle(mesh, i) {
  _m.compose(_p.set(0, -50, 0), _q.identity(), _s.setScalar(0));
  mesh.setMatrixAt(i, _m);
}
function flushParticles(mesh) {
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

// ============================================================================
export function buildRpg({ scene }) {
  const group = new THREE.Group();
  scene.add(group);
  const labels = calloutSets(['exterior', 'round', 'fire', 'flight', 'impact']);

  // ---- materials -------------------------------------------------------------
  // Parkerised tube steel: metalness ~0.55 so the key light actually lights it
  // (a high-metalness dark steel renders near-black in this studio).
  const mkSteel = (color, rough) =>
    new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: rough });
  const tubeMat = mkSteel(0x50565e, 0.5);
  const steelDark = mkSteel(0x3d4248, 0.48);
  const steelBright = materials.brushedSteel(0x9aa1aa);
  steelBright.roughness = 0.5;
  const woodMat = materials.wood(0xb07a4c);
  woodMat.clearcoat = 0.15;
  const gripMat = materials.polymer(0x1f2226);
  const standMat = materials.polymer(0x2a2e34);
  const olive = new THREE.MeshPhysicalMaterial({ color: 0x5d6638, metalness: 0.25, roughness: 0.55 });
  const motorMat = mkSteel(0x7b8087, 0.42);
  const boosterMat = new THREE.MeshStandardMaterial({ color: 0x8a7550, metalness: 0.05, roughness: 0.82 });
  const finMat = mkSteel(0x6c7278, 0.45);
  const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x0d1a24, metalness: 0.2, roughness: 0.08, clearcoat: 1 });
  const woodSec = new THREE.MeshStandardMaterial({ color: 0x8c5a33, roughness: 0.75, side: THREE.DoubleSide });
  const steelSec = new THREE.MeshStandardMaterial({ color: 0x8a9098, roughness: 0.55, metalness: 0.3, side: THREE.DoubleSide });

  const glowMat = (color, intensity = 2) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity });
    m.transparent = true;
    m.opacity = 0;
    m.depthWrite = false;
    return m;
  };
  const addMat = (color) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

  // ==========================================================================
  // ROUND FACTORY (shared by the launcher and the flight treadmill)
  // ==========================================================================
  function ogivePts(inset = 0, n = 9) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n; // 0 at body joint, 1 at the tip joint
      const x = X_OGIVE + (X_TIP - X_OGIVE) * f;
      const r = 0.011 + (WH_R - 0.011) * Math.pow(1 - f, 0.82) - inset;
      pts.push([r, x]);
    }
    return pts;
  }

  function makeRound() {
    const root = new THREE.Group();
    const roll = new THREE.Group();
    root.add(roll);

    // warhead (olive) — solid of revolution, rear to front
    const wh = revolved(
      [[0, X_BASE], [0.022, X_BASE], [WH_R, X_BODY], [WH_R, X_OGIVE], ...ogivePts(0).slice(1), [0, X_TIP]],
      olive,
      { seg: 56 },
    );
    roll.add(wh.full);
    // seam ring where ogive meets body
    const seam = rodX(WH_R + 0.0006, WH_R + 0.0006, 0.004, steelDark, 56);
    seam.position.x = X_OGIVE - 0.002;
    roll.add(seam);
    // fuze cap
    const cap = revolved([[0, X_TIP], [0.0112, X_TIP], [0.008, -0.006], [0.0035, 0], [0, 0]], steelBright, {
      seg: 32,
    });
    roll.add(cap.full);

    // motor + nozzle ring
    const motor = revolved(
      [
        [0, X_MOTOR_END],
        [0.016, X_MOTOR_END],
        [MOTOR_R, X_MOTOR_END + 0.005],
        [MOTOR_R, -0.43],
        [MOTOR_R - 0.0012, -0.428],
        [MOTOR_R - 0.0012, -0.424],
        [MOTOR_R, -0.422],
        [MOTOR_R, -0.352],
        [0.021, -0.349],
        [0.021, X_BASE - 0.001],
        [0, X_BASE - 0.001],
      ],
      motorMat,
      { seg: 40 },
    );
    roll.add(motor.full);
    const nozzleGeo = new THREE.CylinderGeometry(0.0032, 0.0042, 0.009, 14);
    const jetGeo = new THREE.ConeGeometry(0.0048, 1, 14, 1, true);
    jetGeo.translate(0, -0.5, 0); // apex at origin, flame toward -Y
    const jets = [];
    const nozTilt = (28 * Math.PI) / 180;
    for (let k = 0; k < N_NOZ; k++) {
      const phi = (k / N_NOZ) * TAU + 0.26;
      const holder = new THREE.Group();
      holder.rotation.x = phi;
      roll.add(holder);
      const tilt = new THREE.Group();
      tilt.position.set(X_NOZ, 0.0205, 0);
      // flame axis: backward (-X) and outward (+Y): the local -Y of the cone is
      // rotated to point (-cos, +sin)
      tilt.rotation.z = -(Math.PI / 2 + nozTilt);
      holder.add(tilt);
      const noz = new THREE.Mesh(nozzleGeo, steelDark);
      noz.position.y = -0.002;
      tilt.add(noz);
      const jet = new THREE.Mesh(jetGeo, addMat(0xffa64d));
      jet.position.y = -0.006;
      jet.userData.noOcclude = true;
      jet.visible = false;
      tilt.add(jet);
      const core = new THREE.Mesh(jetGeo, addMat(0xfff0d0));
      core.scale.set(0.45, 1, 0.45);
      core.position.y = -0.006;
      core.userData.noOcclude = true;
      core.visible = false;
      tilt.add(core);
      jets.push({ jet, core, phase: k * 1.7 });
    }

    // stabiliser boom
    const boom = rodX(BOOM_R, BOOM_R, X_MOTOR_END - X_BOOSTER + 0.004, motorMat, 20);
    boom.position.x = X_BOOSTER - 0.002;
    roll.add(boom);

    // four long narrow fins, hinged at the rear of the boom, folding forward
    const finGeo = new THREE.BoxGeometry(FIN_CHORD, FIN_SPAN, 0.0016);
    finGeo.translate(-FIN_CHORD / 2, FIN_SPAN / 2, 0);
    const tipGeo = new THREE.BoxGeometry(FIN_CHORD * 1.5, 0.016, 0.0016);
    tipGeo.translate(-FIN_CHORD * 0.75, FIN_SPAN - 0.008, 0);
    const hinges = [];
    for (let k = 0; k < 4; k++) {
      const holder = new THREE.Group();
      holder.rotation.x = (k / 4) * TAU + Math.PI / 4;
      roll.add(holder);
      const hinge = new THREE.Group();
      hinge.position.set(X_HINGE, BOOM_R, 0);
      holder.add(hinge);
      const fin = new THREE.Mesh(finGeo, finMat);
      fin.castShadow = true;
      hinge.add(fin);
      const tip = new THREE.Mesh(tipGeo, finMat);
      hinge.add(tip);
      hinges.push(hinge);
    }
    const hingeRing = rodX(0.0115, 0.0115, 0.008, steelDark, 24);
    hingeRing.position.x = X_HINGE - 0.004;
    roll.add(hingeRing);

    // booster (screws onto the boom) + tail with canted spin vanes
    const booster = new THREE.Group();
    booster.position.x = X_BOOSTER;
    roll.add(booster);
    const bst = revolved(
      [
        [0, X_BOOSTER_END - X_BOOSTER],
        [0.016, X_BOOSTER_END - X_BOOSTER],
        [MOTOR_R, X_BOOSTER_END - X_BOOSTER + 0.005],
        [MOTOR_R, -0.006],
        [0.016, 0],
        [0, 0],
      ],
      boosterMat,
      { seg: 40 },
    );
    booster.add(bst.full);
    for (const bx of [-0.06, -0.15]) {
      const band = rodX(MOTOR_R + 0.0005, MOTOR_R + 0.0005, 0.006, steelDark, 40);
      band.position.x = bx;
      booster.add(band);
    }
    const tailRod = rodX(0.0075, 0.0075, X_BOOSTER_END - X_TAIL_END + 0.002, steelDark, 16);
    tailRod.position.x = X_TAIL_END - X_BOOSTER;
    booster.add(tailRod);
    const vaneGeo = new THREE.BoxGeometry(0.02, 0.011, 0.0014);
    vaneGeo.translate(0, 0.0055, 0);
    for (let k = 0; k < 4; k++) {
      const holder = new THREE.Group();
      holder.rotation.x = (k / 4) * TAU;
      booster.add(holder);
      const vane = new THREE.Mesh(vaneGeo, finMat);
      vane.position.set(X_TAIL_END - X_BOOSTER + 0.012, 0.0072, 0);
      vane.rotation.y = 0.28; // canted: the airflow turns it slowly
      holder.add(vane);
    }

    function setFold(f) {
      // f = 1 folded forward along the boom, 0 open (raked back 10°)
      const a = THREE.MathUtils.lerp((10 * Math.PI) / 180, -Math.PI / 2, f);
      for (const h of hinges) h.rotation.z = a;
    }
    function setJets(k, t) {
      for (const j of jets) {
        const on = k > 0.002;
        j.jet.visible = on;
        j.core.visible = on;
        if (!on) continue;
        const fl = 1 + 0.12 * Math.sin(TAU * 23 * t + j.phase) + 0.06 * Math.sin(TAU * 41 * t + j.phase * 2);
        const len = 0.05 + 0.13 * k * fl;
        j.jet.scale.set(1, len, 1);
        j.core.scale.set(0.45, len * 0.55, 0.45);
        j.jet.material.opacity = 0.5 * k;
        j.core.material.opacity = 0.7 * k;
      }
    }
    setFold(1);
    return { root, roll, booster, setFold, setJets, hinges };
  }

  // ==========================================================================
  // DISPLAY: plinth + launcher rig
  // ==========================================================================
  const display = new THREE.Group();
  const PIVOT_X = 0.3;
  display.position.x = PIVOT_X;
  group.add(display);

  const plinth = studioPlinth({ w: 4.5, h: PLINTH_TOP, d: 1.5 });
  plinth.position.x = 0.32 - PIVOT_X;
  display.add(plinth);

  const rig = new THREE.Group();
  rig.position.set(RIG_X - PIVOT_X, Y0, 0);
  rig.scale.setScalar(S);
  display.add(rig);

  const cuts = []; // {full, half, sec} toggled by state.cut

  // tube wall: rear venturi + blast cone, plain tube, thickened muzzle
  const tube = revolved(
    [
      [0.046, 0.0],
      [0.052, 0.0],
      [0.052, 0.016],
      [0.031, 0.124],
      [TUBE_R, 0.15],
      [TUBE_R, 0.912],
      [0.029, 0.918],
      [0.029, 0.944],
      [0.027, MUZZLE],
      [BORE_R, MUZZLE],
      [BORE_R, 0.15],
      [0.0172, 0.126],
      [0.045, 0.006],
    ],
    tubeMat,
    { seg: 72, secMat: steelSec },
  );
  rig.add(tube.full, tube.half, tube.sec);
  cuts.push(tube);

  // wooden heat guards fore and aft of the grip band
  const woodPart = (x0, x1) =>
    revolved(
      [
        [TUBE_R, x0],
        [0.031, x0],
        [0.0352, x0 + 0.012],
        [0.0352, x1 - 0.012],
        [0.031, x1],
        [TUBE_R, x1],
      ],
      woodMat,
      { seg: 56, secMat: woodSec },
    );
  for (const [x0, x1] of [
    [0.3, 0.468],
    [0.588, 0.8],
  ]) {
    const w = woodPart(x0, x1);
    rig.add(w.full, w.half, w.sec);
    cuts.push(w);
  }
  // steel bands
  for (const [x0, x1, r] of [
    [0.468, 0.588, 0.0305],
    [0.287, 0.3, 0.0285],
    [0.8, 0.813, 0.0285],
  ]) {
    const b = revolved(
      [
        [TUBE_R, x0],
        [r, x0 + 0.002],
        [r, x1 - 0.002],
        [TUBE_R, x1],
      ],
      steelDark,
      { seg: 48, secMat: steelSec },
    );
    rig.add(b.full, b.half, b.sec);
    cuts.push(b);
  }

  // trigger housing (two halves: the near one hides in the cutaway)
  const housingFar = beveledBox(0.118, 0.05, 0.014, steelDark, 0.003);
  housingFar.position.set(0.52, -0.051, -0.007);
  rig.add(housingFar);
  const housingNear = beveledBox(0.118, 0.05, 0.014, steelDark, 0.003);
  housingNear.position.set(0.52, -0.051, 0.007);
  rig.add(housingNear);
  const grip = beveledBox(0.032, 0.115, 0.03, gripMat, 0.008);
  grip.position.set(0.476, -0.13, 0);
  grip.rotation.z = -0.27;
  rig.add(grip);
  const guard = tubeAlong(
    [
      [0.566, -0.074, 0],
      [0.569, -0.092, 0],
      [0.556, -0.106, 0],
      [0.522, -0.108, 0],
      [0.499, -0.098, 0],
    ],
    0.0026,
    steelDark,
    { tubularSegments: 24, radialSegments: 8 },
  );
  rig.add(guard);
  const trigger = new THREE.Group();
  trigger.position.set(0.541, -0.075, 0);
  rig.add(trigger);
  const trigBlade = tubeAlong(
    [
      [0, 0, 0],
      [0.002, -0.01, 0],
      [-0.002, -0.02, 0],
      [-0.008, -0.025, 0],
    ],
    0.0028,
    steelBright,
    { tubularSegments: 12, radialSegments: 8 },
  );
  trigger.add(trigBlade);

  // hammer + firing pin (only seen in the cutaway)
  const hammer = new THREE.Group();
  hammer.position.set(HAMMER_PIVOT[0], HAMMER_PIVOT[1], 0);
  rig.add(hammer);
  const hamArm = beveledBox(HAMMER_LEN, 0.008, 0.007, steelBright, 0.002);
  hamArm.position.x = HAMMER_LEN / 2;
  hammer.add(hamArm);
  const hamHead = beveledBox(0.012, 0.014, 0.009, steelBright, 0.002);
  hamHead.position.x = HAMMER_LEN;
  hammer.add(hamHead);
  const hamPivot = rodX(0.004, 0.004, 0.012, steelDark, 16);
  hamPivot.rotation.y = Math.PI / 2;
  hamPivot.position.z = 0.006;
  hammer.add(hamPivot);
  const firingPin = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.016, 12), steelBright);
  firingPin.position.set(PIN_X, -0.031, 0);
  rig.add(firingPin);
  const internals = [hammer, firingPin];

  // optical sight on the left (-Z) side bracket
  const bracket = beveledBox(0.06, 0.05, 0.008, steelDark, 0.003);
  bracket.position.set(0.53, 0.03, -0.029);
  rig.add(bracket);
  const scopeG = new THREE.Group();
  scopeG.position.set(0, 0.07, -0.046);
  rig.add(scopeG);
  const scopeBody = revolved(
    [
      [0, 0.398],
      [0.019, 0.398],
      [0.022, 0.404],
      [0.022, 0.438],
      [0.0175, 0.444],
      [0.0175, 0.6],
      [0.021, 0.606],
      [0.021, 0.632],
      [0, 0.632],
    ],
    steelDark,
    { seg: 40 },
  );
  scopeG.add(scopeBody.full);
  const eyecup = revolved(
    [
      [0, 0.37],
      [0.021, 0.37],
      [0.024, 0.376],
      [0.022, 0.4],
      [0, 0.4],
    ],
    gripMat,
    { seg: 32 },
  );
  scopeG.add(eyecup.full);
  const objLens = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.002, 32), lensMat);
  objLens.rotation.z = Math.PI / 2;
  objLens.position.x = 0.6325;
  scopeG.add(objLens);
  for (const [kx, ky, kz] of [
    [0.52, 0.02, 0],
    [0.52, 0, 0.02],
  ]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 20), steelDark);
    knob.position.set(kx, ky, kz);
    if (kz) knob.rotation.x = Math.PI / 2;
    scopeG.add(knob);
  }

  // iron sights
  const frontSight = beveledBox(0.012, 0.034, 0.008, steelDark, 0.002);
  frontSight.position.set(0.875, TUBE_R + 0.017, 0);
  rig.add(frontSight);
  const rearSight = beveledBox(0.02, 0.022, 0.016, steelDark, 0.002);
  rearSight.position.set(0.6, 0.0305 + 0.01, 0);
  rig.add(rearSight);

  // V-cradle stands on the plinth (rig-local metres)
  const standTop = -TUBE_R - 0.003;
  const standBot = (PLINTH_TOP - Y0) / S;
  for (const sx of [0.2, 0.86]) {
    const h = standTop - standBot;
    const post = beveledBox(0.04, h, 0.06, standMat, 0.006);
    post.position.set(sx, standBot + h / 2, 0);
    rig.add(post);
    for (const sz of [-1, 1]) {
      const cheek = beveledBox(0.04, 0.03, 0.012, standMat, 0.004);
      cheek.position.set(sx, standTop + 0.006, sz * 0.026);
      cheek.rotation.x = sz * 0.5;
      rig.add(cheek);
    }
  }

  // the loaded round
  const round = makeRound();
  rig.add(round.root);

  // booster gas inside the tube (seen in the cutaway)
  const gasGeo = new THREE.CylinderGeometry(BORE_R * 0.92, BORE_R * 0.92, 1, 28, 1, true, Math.PI / 2, Math.PI);
  gasGeo.rotateZ(-Math.PI / 2);
  gasGeo.translate(0.5, 0, 0);
  const tubeGas = new THREE.Mesh(gasGeo, addMat(0xff8a3a));
  tubeGas.userData.noOcclude = true;
  rig.add(tubeGas);
  const tubeGasCore = new THREE.Mesh(gasGeo, addMat(0xffe0a8));
  tubeGasCore.scale.set(1, 0.5, 0.5);
  tubeGasCore.userData.noOcclude = true;
  rig.add(tubeGasCore);

  // backblast + muzzle puff particles (rig-local)
  const NB = 650;
  const blast = particleMesh(NB);
  rig.add(blast);
  const bR = rng(7);
  const bSeed = Array.from({ length: NB }, (_, i) => ({
    j: bR() * 0.05,
    sp: 0.45 + 0.55 * bR(),
    th: Math.pow(bR(), 0.8) * ((24 * Math.PI) / 180),
    ph: bR() * TAU,
    sz: 0.7 + 0.6 * bR(),
    front: i % 7 === 0,
  }));

  // equal-and-opposite momentum arrows
  const arrowMat = new THREE.MeshBasicMaterial({
    color: 0xe6d27a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  function makeArrow(dir) {
    const a = new THREE.Group();
    const L = 0.22;
    const shaft = rodX(0.0045, 0.0045, L - 0.03, arrowMat, 12);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.03, 16), arrowMat);
    head.rotation.z = -Math.PI / 2;
    head.position.x = L - 0.015;
    shaft.castShadow = false;
    a.add(shaft, head);
    a.scale.x = dir;
    a.traverse((o) => (o.userData.noOcclude = true));
    return a;
  }
  const arrowFwd = makeArrow(1);
  arrowFwd.position.set(MUZZLE + 0.06, 0.1, 0);
  rig.add(arrowFwd);
  const arrowBack = makeArrow(-1);
  arrowBack.position.set(-0.04, 0.1, 0);
  rig.add(arrowBack);

  // ==========================================================================
  // FLIGHT TREADMILL
  // ==========================================================================
  const flight = new THREE.Group();
  group.add(flight);
  const fr = makeRound();
  fr.root.scale.setScalar(S);
  fr.root.position.set(FN_X, FN_Y, 0);
  flight.add(fr.root);
  const XREF = FN_X + X_NOZ * S; // world x of the nozzle ring (tracked)

  const trackMat = materials.polymer(0x2a2e34);
  const track = beveledBox(26, 0.02, 0.12, trackMat, 0.008);
  track.position.set(0, 0.01, POST_Z);
  flight.add(track);
  const postMat = mkSteel(0x80868e, 0.45);
  const postGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.5, 14);
  const N_POSTS = 6;
  const posts = [];
  for (let i = 0; i < N_POSTS; i++) {
    const p = new THREE.Mesh(postGeo, postMat);
    p.castShadow = true;
    p.position.set(0, 0.27, POST_Z);
    flight.add(p);
    posts.push(p);
  }
  const markMat = new THREE.MeshStandardMaterial({ color: 0xc9b458, roughness: 0.45, metalness: 0.2, emissive: 0x5a4e14, emissiveIntensity: 0.4 });
  const mark11 = new THREE.Group();
  const markPost = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.9, 16), markMat);
  markPost.position.y = 0.46;
  markPost.castShadow = true;
  const markFlag = beveledBox(0.04, 0.16, 0.26, markMat, 0.01);
  markFlag.position.set(0, 0.84, 0.13);
  mark11.add(markPost, markFlag);
  mark11.position.z = POST_Z;
  flight.add(mark11);

  // camera-speed profile: 115 m/s coasting, the rocket ramps it to 295 m/s,
  // then the "camera" eases back to 115 at the wrap while the round runs ahead.
  const vRound = (u) => (u < U_LIGHT ? 115 : 115 + 180 * smooth((u - U_LIGHT) / 0.3));
  const vCam = (u) => (u < 0.85 ? vRound(u) : 295 - 180 * smooth((u - 0.85) / 0.15));
  const DN = 2000;
  const dTable = new Float32Array(DN + 1);
  for (let i = 1; i <= DN; i++) {
    const u = (i - 0.5) / DN;
    dTable[i] = dTable[i - 1] + vCam(u) * TAU_S * (1 / DN);
  }
  const distAt = (u) => {
    const f = clamp01(u) * DN;
    const i = Math.min(DN - 1, Math.floor(f));
    return D0 + dTable[i] + (dTable[i + 1] - dTable[i]) * (f - i);
  };
  const LAP_D = dTable[DN];
  const POST_SP = LAP_D / Math.round(LAP_D / 5.2); // whole posts per lap: seamless
  const POST_PERIOD = N_POSTS * POST_SP * K;

  // ==========================================================================
  // IMPACT INSERT (cut-away warhead + plate)
  // ==========================================================================
  const impact = new THREE.Group();
  impact.position.x = IMP_X;
  impact.scale.setScalar(SI);
  group.add(impact);

  const fadeMats = []; // everything that dips out and back in at the wrap
  const fadeable = (m) => {
    m.transparent = true;
    m.userData.baseOpacity = m.opacity;
    fadeMats.push(m);
    return m;
  };
  const shellMat = fadeable(new THREE.MeshPhysicalMaterial({ color: 0x5d6638, metalness: 0.25, roughness: 0.55 }));
  const shellSec = fadeable(SECTION.clone());
  const capMat = fadeable(new THREE.MeshPhysicalMaterial({ color: 0x9aa1aa, metalness: 0.6, roughness: 0.4 }));
  const linerMat = fadeable(
    new THREE.MeshPhysicalMaterial({
      color: 0xc87a45,
      metalness: 0.75,
      roughness: 0.32,
      emissive: 0xff6a20,
      emissiveIntensity: 0,
    }),
  );
  const linerSec = fadeable(new THREE.MeshStandardMaterial({ color: 0xe0915a, roughness: 0.4, metalness: 0.4, side: THREE.DoubleSide }));
  const chargeMat = fadeable(
    new THREE.MeshStandardMaterial({ color: 0x9c9474, roughness: 0.9, metalness: 0, emissive: 0xff7a2a, emissiveIntensity: 0 }),
  );
  const chargeSec = fadeable(
    new THREE.MeshStandardMaterial({
      color: 0xb3ab88,
      roughness: 0.9,
      side: THREE.DoubleSide,
      emissive: 0xff7a2a,
      emissiveIntensity: 0,
    }),
  );
  const motorCut = fadeable(new THREE.MeshPhysicalMaterial({ color: 0x7b8087, metalness: 0.55, roughness: 0.42 }));
  const plateMat = fadeable(new THREE.MeshPhysicalMaterial({ color: 0x4a4f56, metalness: 0.55, roughness: 0.58 }));
  const standCut = fadeable(materials.polymer(0x2a2e34));

  const wh = new THREE.Group(); // the warhead, nose at its origin
  wh.position.y = IY;
  impact.add(wh);
  const addCut = (r) => {
    wh.add(r.half, r.sec);
    return r;
  };

  const T = 0.0022; // shell wall
  const ogO = ogivePts(0);
  const ogI = ogivePts(T)
    .slice()
    .reverse();
  addCut(
    revolved(
      [
        [0.0205, X_BASE],
        [0.022, X_BASE],
        [WH_R, X_BODY],
        [WH_R, X_OGIVE],
        ...ogO.slice(1),
        [0.0112 - T, X_TIP],
        ...ogI.slice(0, -1),
        [WH_R - T, X_OGIVE],
        [WH_R - T, X_BODY],
        [0.0205, X_BASE + 0.0025],
      ],
      shellMat,
      { seg: 64, secMat: shellSec },
    ),
  );
  // fuze cap, hollow, with the crystal inside
  const nose = new THREE.Group();
  wh.add(nose);
  const capCut = revolved(
    [
      [0.0062, X_TIP],
      [0.0112, X_TIP],
      [0.008, -0.006],
      [0.0035, 0],
      [0, 0],
      [0, -0.003],
      [0.0042, -0.006],
      [0.0062, -0.017],
    ],
    capMat,
    { seg: 32, secMat: shellSec },
  );
  nose.add(capCut.half, capCut.sec);
  const crystalMat = glowMat(0x9fd8ff, 0);
  crystalMat.color.set(0x7fa7c4);
  crystalMat.opacity = 1;
  crystalMat.transparent = false;
  crystalMat.depthWrite = true;
  const crystal = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 6), crystalMat);
  crystal.rotation.z = Math.PI / 2;
  crystal.position.x = -0.012;
  nose.add(crystal);

  // copper liner cone: mouth forward, apex toward the base
  const X_APEX = -0.272;
  const X_MOUTH = -0.205;
  const linerG = new THREE.Group();
  wh.add(linerG);
  const liner = revolved(
    [
      [0, X_APEX - 0.003],
      [WH_R - T, X_MOUTH - 0.0025],
      [WH_R - T, X_MOUTH],
      [0, X_APEX],
    ],
    linerMat,
    { seg: 48, secMat: linerSec },
  );
  linerG.add(liner.half, liner.sec);
  // the charge behind it
  addCut(
    revolved(
      [
        [0, X_BASE + 0.0025],
        [0.0205, X_BASE + 0.0025],
        [WH_R - T, X_BODY],
        [WH_R - T, X_MOUTH - 0.0025],
        [0, X_APEX - 0.003],
      ],
      chargeMat,
      { seg: 48, secMat: chargeSec },
    ),
  );
  // base detonator + motor stub
  const detMat = glowMat(0xffd27a, 0);
  detMat.color.set(0x3a3f47);
  detMat.opacity = 1;
  detMat.transparent = false;
  detMat.depthWrite = true;
  fadeable(detMat);
  const det = rodX(0.005, 0.005, 0.01, detMat, 16);
  det.position.x = X_BASE - 0.002;
  wh.add(det);
  addCut(
    revolved(
      [
        [0, -0.4],
        [MOTOR_R, -0.4],
        [MOTOR_R, X_BASE - 0.001],
        [0, X_BASE - 0.001],
      ],
      motorCut,
      { seg: 40, secMat: shellSec },
    ),
  );

  // electrical pulse ring running back along the nose casing
  const ringPts = [];
  for (let i = 0; i <= 24; i++) {
    const ph = Math.PI + (i / 24) * Math.PI;
    ringPts.push(new THREE.Vector3(0, Math.cos(ph), Math.sin(ph)));
  }
  const pulseMat = glowMat(0x6fd0ff, 4);
  const pulseRing = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ringPts), 32, 0.07, 8, false),
    pulseMat,
  );
  pulseRing.userData.noOcclude = true;
  wh.add(pulseRing);

  // detonation front: half-disc sweeping from the base to the liner
  const frontGeo = new THREE.CircleGeometry(1, 40, -Math.PI / 2, Math.PI);
  frontGeo.rotateY(Math.PI / 2);
  const detFront = new THREE.Mesh(frontGeo, addMat(0xffc070));
  detFront.userData.noOcclude = true;
  wh.add(detFront);

  // jet + slug (impact-local, on the axis)
  const jetGeoI = new THREE.CylinderGeometry(0.0011, 0.0034, 1, 16);
  jetGeoI.rotateZ(-Math.PI / 2);
  jetGeoI.translate(0.5, 0, 0);
  const jetMatI = new THREE.MeshStandardMaterial({
    color: 0x2a1206,
    emissive: 0xff8a3a,
    emissiveIntensity: 2.4,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  });
  const jetI = new THREE.Mesh(jetGeoI, jetMatI);
  jetI.position.y = IY;
  jetI.userData.noOcclude = true;
  impact.add(jetI);
  const slugMat = new THREE.MeshStandardMaterial({
    color: 0x4a2410,
    emissive: 0xd8602a,
    emissiveIntensity: 1.4,
    metalness: 0.4,
    roughness: 0.4,
    transparent: true,
    depthWrite: false,
  });
  const slug = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), slugMat);
  slug.scale.set(0.018, 0.0058, 0.0058);
  slug.position.y = IY;
  slug.userData.noOcclude = true;
  impact.add(slug);

  // the steel plate, cut in half like the warhead: the near half is removed so
  // the channel the jet bores shows on the section face
  const plateH = 0.24;
  const plateD = 0.1; // depth of the kept (far) half
  const plateY0 = 0.06;
  const plate = beveledBox(PLATE_T, plateH, plateD, plateMat, 0.003);
  plate.position.set(PLATE_X0 + PLATE_T / 2, plateY0 + plateH / 2, -plateD / 2);
  plate.receiveShadow = true;
  impact.add(plate);
  const plateSecMat = fadeable(
    new THREE.MeshStandardMaterial({ color: 0x8d939b, roughness: 0.48, metalness: 0.35, side: THREE.DoubleSide }),
  );
  const plateSec = new THREE.Mesh(new THREE.PlaneGeometry(PLATE_T - 0.002, plateH - 0.002), plateSecMat);
  plateSec.position.set(PLATE_X0 + PLATE_T / 2, plateY0 + plateH / 2, 0.0004);
  impact.add(plateSec);
  // the bored channel: a strip on the section face that grows with the jet
  // tip, glowing where the steel was pushed aside, then cooling dark
  const channelMat = fadeable(
    new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.9, emissive: 0xff6a20, emissiveIntensity: 0 }),
  );
  const chGeo = new THREE.PlaneGeometry(1, 2 * HOLE_R);
  chGeo.translate(0.5, 0, 0);
  const channel = new THREE.Mesh(chGeo, channelMat);
  channel.position.set(PLATE_X0, IY, 0.0009);
  channel.userData.noOcclude = true;
  impact.add(channel);
  // half-ring glows where the channel meets each face (far half only)
  const lipGeo = new THREE.TorusGeometry(HOLE_R + 0.0012, 0.0016, 10, 32, Math.PI);
  lipGeo.rotateX(-Math.PI / 2);
  lipGeo.rotateZ(Math.PI / 2);
  const lipMatF = glowMat(0xff7a2a, 2.2);
  const lipMatB = glowMat(0xff7a2a, 2.2);
  const lipF = new THREE.Mesh(lipGeo, lipMatF);
  lipF.position.set(PLATE_X0 - 0.001, IY, 0);
  const lipB = new THREE.Mesh(lipGeo, lipMatB);
  lipB.position.set(PLATE_X0 + PLATE_T + 0.001, IY, 0);
  lipF.userData.noOcclude = true;
  lipB.userData.noOcclude = true;
  impact.add(lipF, lipB);
  const pStand = beveledBox(0.1, plateY0, 0.14, standCut, 0.008);
  pStand.position.set(PLATE_X0 + PLATE_T / 2, plateY0 / 2, -0.07);
  impact.add(pStand);

  const NS = 140;
  const spall = particleMesh(NS);
  impact.add(spall);
  const sR = rng(23);
  const sSeed = Array.from({ length: NS }, (_, i) => ({
    back: i % 3 !== 0, // most spray leaves the far face
    j: sR() * 0.05,
    th: Math.pow(sR(), 0.7) * (i % 3 !== 0 ? 0.55 : 1.1),
    ph: sR() * TAU,
    sp: 0.4 + 0.6 * sR(),
    sz: 0.6 + 0.8 * sR(),
  }));

  // ==========================================================================
  // CALLOUTS
  // ==========================================================================
  labels.add('exterior', rig, 'Launch tube', [0.2, TUBE_R, 0], 100, 62);
  labels.add('exterior', rig, 'Wooden heat guard', [0.7, 0.035, 0], 80, 66);
  labels.add('exterior', rig, 'Trigger', [0.54, -0.095, 0.004], -60, 56);
  labels.add('exterior', rig, 'Optical sight', [0.52, 0.09, -0.046], 95, 52);
  labels.add('exterior', rig, 'Rear blast cone', [0.02, 0.05, 0], 70, 70);
  labels.add('exterior', round.root, 'Warhead', [-0.12, 0.03, 0], 60, 62);

  labels.add('round', round.root, 'Warhead · 85 mm', [-0.25, WH_R, 0], 120, 62);
  labels.add('round', round.root, 'Fuze tip', [-0.004, 0.0015, 0.0042], 115, 70);
  labels.add('round', round.root, 'Rocket motor', [-0.41, MOTOR_R, 0], 100, 64);
  labels.add('round', round.root, 'Folded fins', [-0.62, 0.0092, 0.0092], 120, 74);
  labels.add('round', round.booster, 'Booster charge', [-0.11, 0, MOTOR_R], -110, 60);
  labels.add('round', rig, 'Tube bore · 40 mm', [MUZZLE - 0.004, -BORE_R, 0], -60, 64);

  labels.add('fire', rig, 'Hammer', [HAMMER_PIVOT[0], HAMMER_PIVOT[1], 0.012], -120, 60);
  labels.add('fire', rig, 'Booster gas', [0.34, 0.0, 0], -70, 84);
  labels.add('fire', rig, 'Backblast', [-0.16, 0.0, 0], -110, 62);
  labels.add('fire', arrowFwd, 'Grenade forward · 115 m/s', [0.12, 0.004, 0], 80, 40);
  labels.add('fire', arrowBack, 'Gas back, just as hard', [0.12, 0.004, 0], 62, 70);

  labels.add('flight', fr.root, 'Fins spring open', [X_HINGE + 0.01, BOOM_R, 0], 100, 64);
  labels.add('flight', fr.root, 'Spin vanes', [X_TAIL_END + 0.012, 0, 0.008], -60, 60);
  labels.add('flight', fr.root, 'Rocket nozzles · light at ~11 m', [X_NOZ, 0, 0.021], -70, 64);
  const flightLabels = labels.sets.flight;
  const flightReadout = labels.add('flight', fr.root, '115 m/s · 2 m', [-0.13, WH_R, 0], 70, 58);

  labels.add('impact', nose, 'Fuze crystal', [-0.012, 0, 0.0047], -115, 84);
  labels.add('impact', wh, 'Copper cone', [-0.238, -0.0205, 0.0006], -80, 70);
  labels.add('impact', wh, 'Charge', [-0.3, 0.022, 0.0006], 110, 56);
  labels.add('impact', wh, 'Detonator', [X_BASE - 0.006, -0.002, 0.0052], -75, 66);
  labels.add('impact', impact, 'Steel plate', [PLATE_X0 + PLATE_T / 2, plateY0 + plateH - 0.03, 0.001], 70, 50);
  labels.add('impact', impact, 'Copper jet · about 8 km/s', [-0.04, IY, 0], 104, 125);

  // ==========================================================================
  // POSE
  // ==========================================================================
  const state = { mode: 'display', cut: 0, sway: 0, load: 0, fire: 0, fly: 0, hit: 0 };

  function setGroupShown(g, on) {
    g.visible = on;
    g.traverse((o) => {
      if (o.isMesh) o.userData.noOcclude = !on || o.userData.alwaysNoOcclude === true;
    });
  }
  // remember meshes that never occlude (glows/particles) before setGroupShown touches them
  group.traverse((o) => {
    if (o.isMesh && o.userData.noOcclude) o.userData.alwaysNoOcclude = true;
  });

  function poseDisplay() {
    display.rotation.y = 0.1 * Math.sin(TAU * state.sway);
    const cutOn = state.cut > 0.5;
    for (const c of cuts) {
      c.full.visible = !cutOn;
      c.half.visible = cutOn;
      c.sec.visible = cutOn;
    }
    housingNear.visible = !cutOn;
    for (const o of internals) o.visible = cutOn;

    // --- load lap: slide out, unscrew booster, screw back, slide in ---
    const L = state.load;
    const outDX = 0.56 * (win(L, 0.08, 0.34) - win(L, 0.76, 0.96));
    const unscrew = win(L, 0.4, 0.54) - win(L, 0.6, 0.74);
    round.booster.position.x = X_BOOSTER - 0.07 * unscrew;
    round.booster.rotation.x = -TAU * 3 * unscrew;

    // --- fire lap ---
    const F = state.fire;
    let fireDX = 0;
    let fold = 1;
    let gone = false;
    if (F >= 0.12 && F < 0.62) {
      const a = clamp01((F - 0.12) / 0.12);
      fireDX = F < 0.24 ? 0.6 * a * a : 0.6 + 10 * (F - 0.24);
      fold = 1 - smooth((fireDX - 0.5) / 0.35);
      gone = fireDX > 4;
    } else if (F >= 0.62) {
      fireDX = 1.9 * (1 - smooth((F - 0.64) / 0.3));
    }
    round.root.position.x = LOADED_NOSE + outDX + fireDX;
    round.root.visible = !gone;
    round.setFold(fold);
    round.roll.rotation.x = F > 0.24 && F < 0.62 ? TAU * 2 * clamp01((F - 0.24) / 0.38) : 0;
    round.setJets(0, F);

    // trigger squeeze, hammer drop, recock
    trigger.rotation.z = 0.22 * (win(F, 0.05, 0.1) - win(F, 0.2, 0.3));
    const fall = clamp01((F - 0.1) / 0.02);
    const rise = smooth((F - 0.78) / 0.1);
    hammer.rotation.z = A_COCKED + (A_STRUCK - A_COCKED) * (fall * fall) * (1 - rise);
    firingPin.position.y = -0.031 + 0.004 * Math.sin(Math.PI * clamp01((F - 0.12) / 0.04));

    // gas in the tube
    const g = win(F, 0.12, 0.14) * (1 - win(F, 0.18, 0.36));
    tubeGas.material.opacity = 0.55 * g;
    tubeGasCore.material.opacity = 0.6 * g;
    tubeGas.visible = tubeGasCore.visible = g > 0.002;
    const gx0 = 0.13;
    const gx1 = Math.min(MUZZLE, 0.75 + Math.min(fireDX, 0.4));
    tubeGas.position.x = gx0;
    tubeGas.scale.x = gx1 - gx0;
    tubeGasCore.position.x = gx0;
    tubeGasCore.scale.x = gx1 - gx0;

    // backblast and muzzle puff
    let any = false;
    for (let i = 0; i < NB; i++) {
      const b = bSeed[i];
      const age = (F - 0.12 - b.j) / (b.front ? 0.25 : 0.46);
      if (age <= 0 || age >= 1) {
        hideParticle(blast, i);
        continue;
      }
      any = true;
      const e = 1 - Math.pow(1 - age, 2.4);
      const fade = smooth(age / 0.04) * Math.pow(1 - age, 1.5);
      let x;
      let rr;
      if (b.front) {
        const d = 0.25 * b.sp * e;
        x = MUZZLE + 0.02 + d * Math.cos(b.th * 1.6);
        rr = 0.01 + d * Math.sin(b.th * 1.6);
      } else {
        const d = 0.68 * b.sp * e;
        x = -0.005 - d * Math.cos(b.th);
        rr = 0.03 * Math.sqrt(age) + d * Math.sin(b.th) * 1.15;
      }
      const sz = (b.front ? 0.011 : 0.016) * b.sz * (0.45 + 2.0 * Math.sqrt(age));
      heat(Math.pow(1 - age, 1.3), _c).multiplyScalar(fade * (b.front ? 0.07 : 0.045));
      putParticle(blast, i, x, rr * Math.cos(b.ph), rr * Math.sin(b.ph) + 0.0001, sz, _c);
    }
    blast.visible = any;
    flushParticles(blast);

    const ar = win(F, 0.13, 0.18) * (1 - win(F, 0.6, 0.7));
    arrowMat.opacity = 0.9 * ar;
    arrowFwd.visible = arrowBack.visible = ar > 0.002;
  }

  function poseFlight() {
    const u = state.fly;
    const Dc = distAt(u);
    // round relative to the tracking "camera": enters from the left, held,
    // then surges off to the right as the camera eases back
    let rx = 0;
    if (u < 0.06) rx = -7 * Math.pow(1 - u / 0.06, 2);
    else if (u > 0.85 && u <= 0.95) rx = 8 * Math.pow((u - 0.85) / 0.1, 2);
    else if (u > 0.95) rx = -7;
    fr.root.position.x = FN_X + rx;
    const held = u < 0.06 ? smooth((u - 0.03) / 0.03) : 1 - smooth((u - 0.85) / 0.03);
    const op = held > 0.999 ? '' : `opacity(${Math.max(0, held).toFixed(3)})`;
    for (const c of flightLabels) if (c.element.style.filter !== op) c.element.style.filter = op;
    const opening = smooth((u - 0.05) / 0.06);
    const over = 0.08 * Math.sin(Math.PI * clamp01((u - 0.1) / 0.04)); // tiny settle
    fr.setFold(u > 0.95 ? 1 : 1 - opening - (opening > 0.99 ? over : 0));
    fr.roll.rotation.x = u > 0.95 ? 0 : TAU * 3 * smooth((u - 0.08) / 0.87);
    const jk = smooth((u - U_LIGHT) / 0.03) * (u > 0.95 ? 0 : 1);
    fr.setJets(jk, u);

    for (let i = 0; i < N_POSTS; i++) {
      let x = (i * POST_SP - (Dc - D0)) * K;
      x = ((((x + POST_PERIOD / 2) % POST_PERIOD) + POST_PERIOD) % POST_PERIOD) - POST_PERIOD / 2;
      posts[i].position.x = XREF + x;
    }
    mark11.position.x = XREF + (11 - Dc) * K;

    const v = u > 0.85 ? 295 : vRound(u);
    const txt = `${Math.round(v / 5) * 5} m/s · ${Math.round(Dc)} m`;
    if (flightReadout.userData.txt !== txt) {
      flightReadout.userData.txt = txt;
      flightReadout.setText(txt);
    }
  }

  function poseImpact() {
    const u = state.hit;
    // approach, contact at 0.12
    const appr = clamp01(u / 0.12);
    // nose crush: the cap folds back from the front while the body keeps
    // moving forward the crushed amount, so the tip stays on the plate
    const crush = 0.55 * smooth((u - 0.12) / 0.05);
    nose.scale.x = 1 - crush;
    nose.position.x = X_TIP * crush;
    wh.position.x = PLATE_X0 + START_DX * (1 - appr) - X_TIP * crush;
    crystalMat.emissiveIntensity = 3.5 * win(u, 0.12, 0.14) * (1 - win(u, 0.2, 0.3));
    // pulse back along the casing
    const pt = clamp01((u - 0.15) / 0.13);
    const pOn = u > 0.15 && u < 0.29;
    pulseRing.visible = pOn;
    if (pOn) {
      const x = X_TIP + (X_BODY + 0.01 - X_TIP) * pt;
      let r;
      if (x > X_OGIVE) {
        const f = (x - X_OGIVE) / (X_TIP - X_OGIVE);
        r = 0.011 + (WH_R - 0.011) * Math.pow(1 - f, 0.82);
      } else r = WH_R;
      pulseRing.position.x = x;
      pulseRing.scale.setScalar(r - T - 0.0012);
      pulseMat.opacity = 0.75 * Math.sin(Math.PI * clamp01(pt * 1.05)) + 0.1;
    }
    // detonator flash, then the front sweeps forward to the liner
    detMat.emissiveIntensity = 2.2 * win(u, 0.28, 0.29) * (1 - win(u, 0.3, 0.36));
    const ft = clamp01((u - 0.29) / 0.05);
    const fOn = u > 0.29 && u < 0.35;
    detFront.visible = fOn;
    if (fOn) {
      const x = X_BASE + 0.003 + (X_APEX + 0.004 - X_BASE) * ft;
      const r = Math.min(WH_R - T, 0.02 + (WH_R - 0.02) * (ft * 1.6));
      detFront.position.x = x;
      detFront.scale.set(1, r, r);
      detFront.material.opacity = 0.85;
    }
    const chargeGlow = win(u, 0.29, 0.33) * (1 - win(u, 0.34, 0.42));
    chargeMat.emissiveIntensity = 1.6 * chargeGlow;
    chargeSec.emissiveIntensity = 1.6 * chargeGlow;

    // liner collapse onto the axis
    const col = smooth((u - 0.33) / 0.05);
    linerG.scale.set(1 + 0.6 * col, 1 - 0.93 * col, 1 - 0.93 * col);
    linerG.position.x = 0.03 * col;
    linerMat.emissiveIntensity = 1.2 * col;
    linerG.visible = u < 0.42;

    // jet: tip races ahead, slow slug behind
    const jOn = u > 0.35 && u < 0.86;
    jetI.visible = jOn;
    slug.visible = jOn;
    const plateBack = PLATE_X0 + PLATE_T;
    let tip = 0;
    if (jOn) {
      const whx = wh.position.x;
      const tail = whx + X_APEX + 0.02 + 0.05 * smooth((u - 0.35) / 0.4);
      tip = whx + X_MOUTH + (plateBack + 0.1 - (X_MOUTH + whx)) * (1 - Math.pow(1 - clamp01((u - 0.35) / 0.16), 1.6));
      jetI.position.x = tail;
      jetI.scale.set(Math.max(0.001, tip - tail), 1, 1);
      const jf = 1 - win(u, 0.7, 0.84);
      jetMatI.opacity = jf;
      jetMatI.emissiveIntensity = 2.4 * (0.4 + 0.6 * jf);
      slug.position.x = tail;
      slugMat.opacity = jf;
    }
    // channel bored from the front as the tip passes through the plate
    let eaten = 0;
    if (jOn) eaten = clamp01((tip - PLATE_X0) / PLATE_T);
    else if (u >= 0.86) eaten = 1;
    channel.visible = eaten > 0.005 && u < 0.9;
    channel.scale.x = Math.max(0.001, eaten * PLATE_T);
    channelMat.emissiveIntensity = 1.8 * (1 - win(u, 0.5, 0.8));
    const lf = win(u, 0.415, 0.43) * (1 - win(u, 0.6, 0.8));
    const lb = win(u, 0.44, 0.455) * (1 - win(u, 0.62, 0.82));
    lipMatF.opacity = lf;
    lipMatB.opacity = lb;
    lipF.visible = lf > 0.002;
    lipB.visible = lb > 0.002;

    // spray off both faces
    let any = false;
    for (let i = 0; i < NS; i++) {
      const s = sSeed[i];
      const t0 = s.back ? 0.445 : 0.42;
      const age = (u - t0 - s.j) / 0.28;
      if (age <= 0 || age >= 1) {
        hideParticle(spall, i);
        continue;
      }
      any = true;
      const d = 0.09 * s.sp * (1 - Math.pow(1 - age, 2));
      const x = s.back ? plateBack + d * Math.cos(s.th) : PLATE_X0 - d * Math.cos(s.th);
      const rr = d * Math.sin(s.th);
      heat(Math.pow(1 - age, 1.2), _c).multiplyScalar(0.55 * Math.pow(1 - age, 1.4));
      putParticle(spall, i, x, IY + rr * Math.cos(s.ph), rr * Math.sin(s.ph), 0.0016 * s.sz, _c);
    }
    spall.visible = any;
    flushParticles(spall);

    // the spent warhead ghosts once it has fired; everything dips out at the
    // wrap and fades back in on the starting pose
    const spent = win(u, 0.34, 0.42);
    const dip = win(u, 0.84, 0.9) * (1 - win(u, 0.92, 0.99));
    const reset = u >= 0.9;
    const warheadOp = reset ? 1 - dip : (1 - 0.82 * spent) * (1 - dip);
    for (const m of [shellMat, shellSec, capMat, chargeMat, chargeSec, motorCut, detMat]) {
      m.opacity = warheadOp;
      m.depthWrite = warheadOp > 0.98;
    }
    for (const m of [linerMat, linerSec]) {
      m.opacity = 1 - dip;
      m.depthWrite = m.opacity > 0.98;
    }
    for (const m of [plateMat, plateSecMat, channelMat, standCut]) {
      m.opacity = 1 - dip;
      m.depthWrite = m.opacity > 0.98;
    }
    if (reset) {
      // back on the starting pose while invisible
      wh.position.x = PLATE_X0 + START_DX;
      nose.scale.x = 1;
      nose.position.x = 0;
      linerG.scale.set(1, 1, 1);
      linerG.position.x = 0;
      linerMat.emissiveIntensity = 0;
      linerG.visible = true;
    }
  }

  function apply() {
    const m = state.mode;
    setGroupShown(display, m === 'display');
    setGroupShown(flight, m === 'flight');
    setGroupShown(impact, m === 'impact');
    poseDisplay();
    poseFlight();
    poseImpact();
  }
  apply();

  return {
    group,
    state,
    setLabels: labels.setLabels,
    pin(partial) {
      Object.assign(state, { sway: 0, load: 0, fire: 0, fly: 0, hit: 0 }, partial);
      apply();
    },
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    parts: { display, rig, round: round.root, hammer, flight, flightRound: fr.root, impact, warhead: wh, plate },
  };
}
