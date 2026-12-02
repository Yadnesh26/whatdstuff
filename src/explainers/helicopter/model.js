import * as THREE from 'three';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, lathe, tubeAlong } from '../../framework/geometry.js';
import { TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A generic light four-blade helicopter (Bell 407 class) standing on its skids
// on the studio plinth. Everything is built in METRES inside `heli`, which is
// scaled by S, so every ratio below is the real one:
//
//   main rotor Ø 10.66 m (R 5.33) · hub 3.35 m above the skids · cabin 4.2 m
//   long, 1.66 m wide · overall fuselage + boom ~10.7 m · tail rotor Ø 1.65 m
//   swashplate ~0.6 m across (with its arms), its rotating face ~0.3 m below the hub
//
// Azimuth ψ (the rotorcraft convention): 0° over the TAIL, 90° over the right
// (advancing) side, 180° over the nose, 270° over the left (retreating) side.
// The rotor turns anticlockwise seen from above, so ψ increases with time.
// Nose is +x, up +y, right side +z: a point at azimuth ψ, radius r sits at
// (-r cos ψ, ·, r sin ψ) in the head frame.
//
// Pitch is never authored per blade. The state says what the PILOT asks for
// (collective θ0, cyclic amplitude A, the azimuth where pitch should peak);
// the model turns that into a swashplate height + tilt, then reads each
// blade's pitch back OFF the plate through its pitch link and horn. So the
// links, horns and blade angles are always geometrically consistent.
//
// Flapping: in hover a blade with a centred hinge flaps up by the same angle
// its cyclic pitch changes, with its highest point 90° after its steepest
// pitch. So the tip-path plane tilts by A, high at ψ = dir + 90°.

export const S = 0.28; // world units per metre
const DEG = Math.PI / 180;

// --- rotor head geometry (metres, head frame: mast axis = y) -----------------
const HH = 3.35; // hub centre height above the skid bottoms
const R_TIP = 5.33; // rotor radius
const HINGE = 0.16; // flap hinge radius
// The horn ball sits close to the flap-hinge line, as real heads place it so
// flapping does not feed back into pitch (zero delta-3); the pitch maths treats
// it as exactly on the line, and the ~1 cm it rides up at full flap is absorbed
// by the drawn link.
const HORN_X = 0.05; // horn arm root, measured from the hinge (radius 0.21)
const HORN_LEAD = 0.18; // horn ball ahead of the feathering axis (leading edge side)
const HORN_DROP = 0.04; // horn ball below the feathering axis at zero pitch
const HR = Math.hypot(HORN_LEAD, HORN_DROP); // ball lever arm about the axis
const PHI0 = Math.atan2(HORN_DROP, HORN_LEAD); // ball's angle below level at θ = 0
const ARM_R = Math.hypot(HINGE + HORN_X, HORN_LEAD); // 0.277: plate arm radius under the ball
const LEAD = Math.atan2(HORN_LEAD, HINGE + HORN_X); // 40.6°: link sits this far ahead of its blade
const ARM_Y = 0.045; // arm ball height above the plate centre
const LINK = 0.28; // pitch link length
const MAST = new THREE.Vector3(0.1, 0, 0); // mast position in the heli frame

const UP = new THREE.Vector3(0, 1, 0);
const az = (deg, r, y) => new THREE.Vector3(-r * Math.cos(deg * DEG), y, r * Math.sin(deg * DEG));

// --- a fuselage-style loft along x ------------------------------------------
// keys: [x, bottom, top, halfWidth, superellipseExp], interpolated with a
// Catmull-Rom through all fields so the skin has no creases. `classify`
// returns a material index per quad (0 paint, 1 glass, 2 stripe) by its centre.
function loftX(keys, mats, { along = 110, around = 96, classify = () => 0 } = {}) {
  const pts = keys.map((k) => new THREE.Vector4(...k.slice(0, 4)));
  const exps = keys.map((k) => k[4]);
  const K = keys.length;
  const at = (t) => {
    const i = Math.min(K - 2, Math.floor(t));
    const f = t - i;
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(K - 1, i + 2)];
    const cr = (a, b, c, d) =>
      0.5 * (2 * b + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
    const e = exps[i] + (exps[i + 1] - exps[i]) * f;
    return {
      x: cr(p0.x, p1.x, p2.x, p3.x),
      bot: cr(p0.y, p1.y, p2.y, p3.y),
      top: cr(p0.z, p1.z, p2.z, p3.z),
      w: Math.max(0.005, cr(p0.w, p1.w, p2.w, p3.w)),
      e,
    };
  };
  const pos = [];
  const uv = [];
  for (let i = 0; i <= along; i++) {
    const r = at((i / along) * (K - 1));
    const yc = (r.top + r.bot) / 2;
    const hh = Math.max(0.005, (r.top - r.bot) / 2);
    for (let j = 0; j < around; j++) {
      const a = (j / around) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const z = r.w * Math.sign(c) * Math.abs(c) ** (2 / r.e);
      const y = yc + hh * Math.sign(s) * Math.abs(s) ** (2 / r.e);
      pos.push(r.x, y, z);
      uv.push(j / around, i / along);
    }
  }
  const buckets = mats.map(() => []);
  const P = (i, j) => i * around + (j % around);
  const v = (k) => [pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]];
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < around; j++) {
      const a = P(i, j);
      const b = P(i, j + 1);
      const c = P(i + 1, j);
      const d = P(i + 1, j + 1);
      const [x0, y0, z0] = v(a);
      const [x1, y1, z1] = v(d);
      const m = classify((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      buckets[m].push(a, b, c, c, b, d);
    }
  }
  // end caps (fans to each end ring's centroid)
  const cap = (i, outwardPlusX) => {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let j = 0; j < around; j++) {
      const [x, y, z] = v(P(i, j));
      cx += x;
      cy += y;
      cz += z;
    }
    const ci = pos.length / 3;
    pos.push(cx / around, cy / around, cz / around);
    uv.push(0.5, 0.5);
    for (let j = 0; j < around; j++) {
      if (outwardPlusX) buckets[0].push(ci, P(i, j + 1), P(i, j));
      else buckets[0].push(ci, P(i, j), P(i, j + 1));
    }
  };
  cap(0, keys[0][0] > keys[K - 1][0]);
  cap(along, keys[0][0] < keys[K - 1][0]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const idx = [];
  buckets.forEach((b, m) => {
    if (!b.length) return;
    geo.addGroup(idx.length, b.length, m);
    for (const k of b) idx.push(k); // no spread: ~0.5M indices overflow the call stack
  });
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mats);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// NACA 0012 section, chord c, as a closed Shape in (chordwise, thickness)
function airfoilShape(c, t = 0.12, n = 22) {
  const yt = (x) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const shape = new THREE.Shape();
  const xs = [];
  for (let i = 0; i <= n; i++) xs.push(0.5 * (1 - Math.cos((i / n) * Math.PI)));
  shape.moveTo(c, 0);
  for (let i = n - 1; i >= 0; i--) shape.lineTo(xs[i] * c, yt(xs[i]) * c);
  for (let i = 1; i < n; i++) shape.lineTo(xs[i] * c, -yt(xs[i]) * c);
  shape.closePath();
  return shape;
}

// A blade panel from radius-from-hinge x0 to x0+len, chord along local z with
// the leading edge at -z and the feathering axis at the quarter chord.
function bladePanel(x0, len, chord, mat, bevel = 0) {
  const geo = new THREE.ExtrudeGeometry(airfoilShape(chord), {
    depth: len,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.25,
    bevelSegments: 3,
    steps: 1,
    curveSegments: 4,
  });
  // (u chordwise, v thickness, w span) → (x = w + x0, y = -v, z = u - c/4); det +1
  const m = new THREE.Matrix4().set(0, 0, 1, x0, 0, -1, 0, 0, 1, 0, 0, -0.25 * chord, 0, 0, 0, 1);
  geo.applyMatrix4(m);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

// cylinder along +x from x0 to x1
function xRod(x0, x1, r0, r1, mat, seg = 20) {
  const g = new THREE.CylinderGeometry(r1, r0, x1 - x0, seg);
  g.rotateZ(-Math.PI / 2);
  g.translate((x0 + x1) / 2, 0, 0);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}
function yRod(y0, y1, r, mat, seg = 20) {
  const g = new THREE.CylinderGeometry(r, r, y1 - y0, seg);
  g.translate(0, (y0 + y1) / 2, 0);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}
function ball(r, mat) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat);
  m.castShadow = true;
  return m;
}
// a unit rod (+y, length 1, origin at its bottom) re-aimed between two points
function strut(r, mat, seg = 14) {
  const g = new THREE.CylinderGeometry(r, r, 1, seg);
  g.translate(0, 0.5, 0);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}
const _d = new THREE.Vector3();
function aim(mesh, a, b) {
  _d.subVectors(b, a);
  const len = Math.max(1e-4, _d.length());
  mesh.position.copy(a);
  mesh.quaternion.setFromUnitVectors(UP, _d.divideScalar(len));
  mesh.scale.set(1, len, 1);
}
// annulus lathe: [rIn, rOut] × [y0, y1] with softened outer corners
function ring(rIn, rOut, y0, y1, mat, seg = 64) {
  const e = Math.min(0.008, (y1 - y0) / 4);
  return lathe(
    [
      [rIn, y0],
      [rOut - e, y0],
      [rOut, y0 + e],
      [rOut, y1 - e],
      [rOut - e, y1],
      [rIn, y1],
      [rIn, y0],
    ],
    mat,
    seg,
  );
}

export function buildHelicopter({ scene }) {
  const group = new THREE.Group();
  scene.add(group);

  const plinth = studioPlinth({ w: 3.7, d: 1.35 });
  group.add(plinth);
  const PH = 0.26;

  const heli = new THREE.Group();
  heli.scale.setScalar(S);
  heli.position.set(0.72, PH, 0); // centres the 10.7 m length on the plinth
  group.add(heli);

  // --- materials -------------------------------------------------------------
  const paint = materials.paintedMetal(0xd9dce1);
  paint.roughness = 0.48;
  paint.clearcoat = 0.35;
  paint.clearcoatRoughness = 0.3;
  const stripe = materials.paintedMetal(0x1d2a3c);
  stripe.clearcoat = 0.6;
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0f1720,
    metalness: 0.1,
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  });
    const darkTrim = materials.polymer(0x202328);
  const bladeMat = materials.polymer(0x30333a);
  bladeMat.roughness = 0.6;
  const tipWhite = materials.polymer(0xe4e4e2);
  const tipAccent = materials.polymer(0xffa630);
  tipAccent.roughness = 0.55;
  const alu = materials.aluminum(0xc3c9d0);
  alu.roughness = 0.85;
  const aluDark = materials.aluminum(0x7c838c);
  aluDark.roughness = 0.8;
  const steel = materials.brushedSteel(0xc8cdd4);
  steel.roughness = 0.6;
  const gunmetal = new THREE.MeshPhysicalMaterial({ color: 0x3a3f47, metalness: 0.85, roughness: 0.45 });
  const chromeRod = materials.chrome(0xd5dade);
  chromeRod.roughness = 0.22;
  const rubber = materials.rubber(0x15171a);
  const skidMat = materials.aluminum(0xaab1ba);
  skidMat.roughness = 0.6;
  const gearbox = materials.grimyAluminum(0x8d949c);
  gearbox.roughness = 1.0;
  const liftMat = new THREE.MeshStandardMaterial({
    color: 0x5a3200,
    emissive: 0xffa438,
    emissiveIntensity: 1.25,
    roughness: 0.5,
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffb347,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff2a1a, emissiveIntensity: 0.9 });

  // --- fuselage --------------------------------------------------------------
  const cabin = loftX(
    [
      [2.78, 1.02, 1.12, 0.04, 2.2],
      [2.68, 0.86, 1.42, 0.32, 2.2],
      [2.45, 0.72, 1.78, 0.58, 2.4],
      [2.1, 0.64, 2.05, 0.72, 2.6],
      [1.6, 0.6, 2.28, 0.8, 2.8],
      [0.9, 0.6, 2.36, 0.83, 3.0],
      [-0.2, 0.6, 2.36, 0.83, 3.0],
      [-0.9, 0.64, 2.32, 0.8, 2.9],
      [-1.45, 0.9, 2.24, 0.62, 2.6],
      [-1.95, 1.38, 2.14, 0.38, 2.3],
      [-2.35, 1.62, 2.06, 0.25, 2.1],
    ],
    [paint, glass, stripe],
    {
      // fine grid: window/stripe edges are snapped to quads, so the quads must
      // be ~1.5 cm or the paint/glass boundary stair-steps in the wide shots
      along: 340,
      around: 256,
      classify: (x, y, z) => {
        const side = Math.abs(z) > 0.5;
        if (x > 1.52 && y > 1.24) return 1; // windshield bubble
        if (x > 2.05 && y > 0.72 && y < 1.0 && Math.abs(z) > 0.12) return 1; // chin windows
        if (side && y > 1.5 && y < 2.1 && ((x > 0.42 && x < 1.46) || (x > -0.86 && x < 0.3))) return 1; // doors
        if (side && y > 1.08 && y < 1.2 && x < 1.52) return 2;
        return 0;
      },
    },
  );
  heli.add(cabin);

  // tail boom: a tapered tube rising gently toward the fin
  {
    const len = 5.0;
    const g = new THREE.CylinderGeometry(0.11, 0.22, len, 40);
    g.rotateZ(Math.PI / 2 - 0.028);
    const boom = new THREE.Mesh(g, paint);
    boom.position.set(-4.6, 1.91, 0);
    boom.castShadow = true;
    heli.add(boom);
    const tailCap = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 16), paint);
    tailCap.scale.set(1.8, 1, 1);
    tailCap.position.set(-7.1, 1.98, 0);
    heli.add(tailCap);
  }
  // vertical fin (swept, with a lower ventral skeg)
  {
    const sh = new THREE.Shape();
    sh.moveTo(-6.45, 1.98);
    sh.lineTo(-6.92, 3.02);
    sh.quadraticCurveTo(-7.12, 3.12, -7.32, 3.04);
    sh.lineTo(-7.3, 2.0);
    sh.lineTo(-7.18, 1.38);
    sh.quadraticCurveTo(-7.0, 1.32, -6.92, 1.46);
    sh.lineTo(-6.6, 1.9);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
    g.translate(0, 0, -0.035);
    const fin = new THREE.Mesh(g, paint);
    fin.castShadow = true;
    heli.add(fin);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 10), beaconMat);
    beacon.position.set(-7.12, 3.13, 0);
    heli.add(beacon);
  }
  // horizontal stabiliser with end plates
  {
    const stab = beveledBox(0.52, 0.06, 2.1, paint, 0.025);
    stab.position.set(-5.35, 1.92, 0);
    heli.add(stab);
    for (const z of [-1.06, 1.06]) {
      const plate = beveledBox(0.5, 0.42, 0.05, stripe, 0.02);
      plate.position.set(-5.4, 1.98, z);
      heli.add(plate);
    }
  }
  // skids + cross tubes
  for (const z of [-1.08, 1.08]) {
    heli.add(
      tubeAlong(
        [
          [2.32, 0.26, z],
          [2.12, 0.1, z],
          [1.75, 0.05, z],
          [-1.7, 0.05, z],
          [-1.86, 0.08, z],
        ],
        0.045,
        skidMat,
        { tubularSegments: 60, radialSegments: 14 },
      ),
    );
  }
  for (const x of [1.15, -0.95]) {
    heli.add(
      tubeAlong(
        [
          [x, 0.05, 1.08],
          [x, 0.42, 1.03],
          [x, 0.66, 0.6],
          [x, 0.66, -0.6],
          [x, 0.42, -1.03],
          [x, 0.05, -1.08],
        ],
        0.04,
        skidMat,
        { tubularSegments: 60, radialSegments: 12, tension: 0.3 },
      ),
    );
  }

  // --- engine/transmission cowling (the "skin" that ghosts on reveal) --------
  const cowl = new THREE.Group();
  heli.add(cowl);
  const cowlShell = loftX(
    [
      [0.98, 2.26, 2.4, 0.14, 2.4],
      [0.75, 2.22, 2.62, 0.42, 3],
      [0.3, 2.22, 2.74, 0.5, 3.4],
      [-0.6, 2.22, 2.74, 0.5, 3.4],
      [-1.3, 2.2, 2.66, 0.44, 3],
      [-1.85, 2.18, 2.48, 0.28, 2.6],
      [-2.06, 2.2, 2.32, 0.1, 2.4],
    ],
    [paint],
    { along: 80, around: 72 },
  );
  cowl.add(cowlShell);
  for (const z of [-0.5, 0.5]) {
    const grille = beveledBox(0.62, 0.14, 0.03, darkTrim, 0.012);
    grille.position.set(-0.95, 2.5, z * 0.985);
    cowl.add(grille);
  }
  {
    const g = new THREE.CylinderGeometry(0.1, 0.12, 0.34, 24, 1, true);
    const exhaust = new THREE.Mesh(g, materials.heatBluedSteel('v'));
    exhaust.material.side = THREE.DoubleSide;
    exhaust.material.roughness = 0.55;
    exhaust.position.set(-1.78, 2.55, 0);
    exhaust.rotation.z = 0.9;
    cowl.add(exhaust);
  }
  const cowlMeshes = [];
  cowl.traverse((m) => m.isMesh && cowlMeshes.push(m));

  // --- rotor head: everything about the mast lives in `head` ------------------
  const head = new THREE.Group();
  head.position.copy(MAST);
  heli.add(head);

  // transmission (inside the cowl) and the stationary column the plate rides
  const trans = lathe(
    [
      [0.001, 2.24],
      [0.3, 2.24],
      [0.33, 2.32],
      [0.32, 2.46],
      [0.26, 2.58],
      [0.16, 2.68],
      [0.11, 2.78],
      [0.001, 2.78],
    ],
    gearbox,
    48,
  );
  head.add(trans);
  head.add(yRod(2.76, 3.1, 0.072, steel, 32)); // guide sleeve
  const boot = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 10, 36), rubber);
  boot.rotation.x = Math.PI / 2;
  boot.position.y = 2.765;
  head.add(boot);

  // three hydraulic servos at 0/120/240° (aft, front-left, front-right)
  const SERVO_AZ = [0, 120, 240];
  const servoTop = SERVO_AZ.map((a) => az(a, 0.27, 2.66));
  const servoRods = [];
  SERVO_AZ.forEach((a, i) => {
    const body = yRod(2.36, 2.66, 0.045, aluDark, 24);
    const p = az(a, 0.27, 0);
    body.position.x = p.x;
    body.position.z = p.z;
    head.add(body);
    const cap = yRod(2.62, 2.68, 0.05, gunmetal, 24);
    cap.position.copy(body.position);
    head.add(cap);
    // hydraulic hose off each servo down into the transmission deck
    const q = az(a, 0.27, 0);
    head.add(
      tubeAlong(
        [
          [q.x * 1.18, 2.5, q.z * 1.18],
          [q.x * 1.35, 2.42, q.z * 1.35],
          [q.x * 1.3, 2.3, q.z * 1.3],
        ],
        0.012,
        rubber,
        { tubularSegments: 16, radialSegments: 8 },
      ),
    );
    const rod = strut(0.016, chromeRod);
    head.add(rod);
    const end = ball(0.024, steel);
    head.add(end);
    servoRods.push({ rod, end, top: servoTop[i] });
  });

  // ---- swashplate: stationary (tilts, never spins) + rotating (spins on it)
  const swashTilt = new THREE.Group();
  head.add(swashTilt);
  const uniball = ball(0.09, steel);
  swashTilt.add(uniball);
  const spRing = ring(0.1, 0.245, -0.058, -0.016, gunmetal);
  swashTilt.add(spRing);
  const spLugs = [];
  for (const a of SERVO_AZ) {
    const lug = beveledBox(0.1, 0.03, 0.05, gunmetal, 0.01);
    const p = az(a, 0.262, -0.052);
    lug.position.copy(p);
    lug.rotation.y = a * DEG + Math.PI; // radial
    swashTilt.add(lug);
    const attach = new THREE.Object3D();
    attach.position.copy(az(a, 0.27, -0.066));
    swashTilt.add(attach);
    spLugs.push(attach);
  }
  // stationary scissor lug, front (180°)
  const SCIS_S_AZ = 180;
  {
    const lug = beveledBox(0.07, 0.03, 0.045, gunmetal, 0.01);
    lug.position.copy(az(SCIS_S_AZ, 0.25, -0.05));
    lug.rotation.y = SCIS_S_AZ * DEG + Math.PI;
    swashTilt.add(lug);
  }
  const sScisTop = new THREE.Object3D();
  sScisTop.position.copy(az(SCIS_S_AZ, 0.262, -0.055));
  swashTilt.add(sScisTop);
  // the bearing between the plates: a bright race with a dark seal line
  const bearing = ring(0.17, 0.218, -0.017, 0.003, steel);
  swashTilt.add(bearing);
  const seal = ring(0.205, 0.221, -0.01, -0.004, rubber);
  swashTilt.add(seal);

  const swashSpin = new THREE.Group();
  swashTilt.add(swashSpin);
  const rpRing = ring(0.11, 0.212, 0.003, 0.04, alu);
  swashSpin.add(rpRing);
  const rpArms = [];
  for (let i = 0; i < 4; i++) {
    const a = i * 90 + LEAD / DEG;
    const arm = beveledBox(0.13, 0.026, 0.05, alu, 0.01);
    arm.position.copy(az(a, 0.225, 0.024));
    arm.rotation.y = a * DEG + Math.PI;
    swashSpin.add(arm);
    const attach = new THREE.Object3D();
    attach.position.copy(az(a, ARM_R, ARM_Y));
    swashSpin.add(attach);
    const knob = ball(0.022, steel);
    knob.position.copy(attach.position);
    swashSpin.add(knob);
    rpArms.push(attach);
  }
  const SCIS_R_AZ = LEAD / DEG + 45; // the rotating scissor sits between two arms
  {
    const lug = beveledBox(0.06, 0.03, 0.04, alu, 0.01);
    lug.position.copy(az(SCIS_R_AZ, 0.175, 0.05));
    lug.rotation.y = SCIS_R_AZ * DEG + Math.PI;
    swashSpin.add(lug);
  }
  const rScisBot = new THREE.Object3D();
  rScisBot.position.copy(az(SCIS_R_AZ, 0.18, 0.058));
  swashSpin.add(rScisBot);

  // ---- the spinning hub: mast, collar, hub, four articulated blades
  const hubSpin = new THREE.Group();
  head.add(hubSpin);
  hubSpin.add(yRod(2.7, 3.44, 0.055, steel, 28)); // mast (spins inside the sleeve)
  const collar = yRod(3.16, 3.22, 0.075, alu, 32);
  hubSpin.add(collar);
  {
    const lug = beveledBox(0.06, 0.04, 0.035, alu, 0.01);
    lug.position.copy(az(SCIS_R_AZ, 0.09, 3.19));
    lug.rotation.y = SCIS_R_AZ * DEG + Math.PI;
    hubSpin.add(lug);
  }
  const rScisTop = new THREE.Object3D();
  rScisTop.position.copy(az(SCIS_R_AZ, 0.1, 3.19));
  hubSpin.add(rScisTop);
  const hubBody = lathe(
    [
      [0.001, HH - 0.075],
      [0.15, HH - 0.075],
      [0.17, HH - 0.05],
      [0.17, HH + 0.04],
      [0.14, HH + 0.065],
      [0.001, HH + 0.065],
    ],
    alu,
    48,
  );
  hubSpin.add(hubBody);
  const dome = lathe(
    [
      [0.001, HH + 0.065],
      [0.1, HH + 0.065],
      [0.09, HH + 0.11],
      [0.06, HH + 0.145],
      [0.001, HH + 0.16],
    ],
    gunmetal,
    40,
  );
  hubSpin.add(dome);

  const blades = [];
  for (let i = 0; i < 4; i++) {
    const root = new THREE.Group();
    root.position.y = HH;
    root.rotation.y = i * (Math.PI / 2) + Math.PI; // local +x = radially out at ψ = i·90°
    hubSpin.add(root);
    // yoke clevis (fixed to the hub)
    for (const z of [-0.055, 0.055]) {
      const cheek = beveledBox(0.13, 0.11, 0.024, alu, 0.008);
      cheek.position.set(HINGE - 0.03, 0, z);
      root.add(cheek);
    }
    const flap = new THREE.Group();
    flap.position.x = HINGE;
    root.add(flap);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.15, 16), steel);
    pin.rotation.x = Math.PI / 2;
    flap.add(pin);
    const knuckle = xRod(-0.02, 0.05, 0.045, 0.05, gunmetal);
    flap.add(knuckle);
    const feather = new THREE.Group();
    flap.add(feather);
    // pitch housing (the blade grip) and blade root straps
    feather.add(xRod(0.04, 0.42, 0.064, 0.054, alu, 28));
    feather.add(xRod(0.03, 0.06, 0.07, 0.07, gunmetal, 28));
    for (const y of [-0.03, 0.03]) {
      const strap = beveledBox(0.26, 0.016, 0.16, steel, 0.006);
      strap.position.set(0.5, y, 0);
      feather.add(strap);
    }
    // pitch horn reaching to the leading-edge side, ball end on top of the link
    const horn = beveledBox(0.04, 0.03, 0.14, alu, 0.01);
    horn.position.set(HORN_X, -HORN_DROP / 2, -0.11);
    horn.rotation.x = -Math.atan2(HORN_DROP, 0.12);
    feather.add(horn);
    const hornBall = ball(0.022, steel);
    hornBall.position.set(HORN_X, -HORN_DROP, -HORN_LEAD);
    feather.add(hornBall);
    // the blade: 0.3 m chord NACA 0012, painted tip (the followed blade's is amber)
    const tipLen = 0.42;
    const span0 = 0.5;
    const spanLen = R_TIP - HINGE - span0 - tipLen;
    feather.add(bladePanel(span0, spanLen, 0.3, bladeMat));
    feather.add(bladePanel(span0 + spanLen - 0.001, tipLen, 0.3, i === 0 ? tipAccent : tipWhite, 0.02));
    // lift arrow (rides the flap, not the feathering — it is perpendicular to the disc)
    const lift = new THREE.Group();
    lift.position.set(1 - HINGE, 0.03, 0);
    flap.add(lift);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 12).translate(0, 0.5, 0), liftMat);
    const head3 = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 16).translate(0, 0.06, 0), liftMat);
    lift.add(shaft, head3);
    blades.push({ root, flap, feather, hornBall, lift, shaft, cone: head3 });
  }

  // pitch links: plate arm ball → horn ball, with a turnbuckle in the middle
  const links = [];
  const linkMat = gunmetal;
  for (let i = 0; i < 4; i++) {
    const rod = strut(0.013, linkMat);
    const buckle = strut(0.019, steel);
    head.add(rod, buckle);
    links.push({ rod, buckle });
  }
  const link0Mid = new THREE.Object3D();
  head.add(link0Mid);

  // scissors: two links each, knee bowing outward
  const mkScissor = (r) => {
    const a = strut(r, alu);
    const b = strut(r, alu);
    const knee = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.5, r * 1.5, 0.05, 14), steel);
    head.add(a, b, knee);
    return { a, b, knee };
  };
  const rScis = mkScissor(0.014);
  const sScis = mkScissor(0.016);
  // stationary scissor's fixed bracket on the transmission top
  const sScisBase = az(SCIS_S_AZ, 0.16, 2.79);
  {
    const bracket = beveledBox(0.1, 0.05, 0.05, gearbox, 0.01);
    bracket.position.copy(az(SCIS_S_AZ, 0.13, 2.79));
    head.add(bracket);
  }

  // --- tail rotor (two blades on the left of the fin) -------------------------
  const tailSpin = new THREE.Group();
  tailSpin.position.set(-7.1, 2.45, -0.17);
  heli.add(tailSpin);
  {
    const gb = lathe(
      [
        [0.001, -0.16],
        [0.1, -0.16],
        [0.12, -0.08],
        [0.09, 0.02],
        [0.001, 0.03],
      ],
      gearbox,
      32,
    );
    gb.rotation.x = -Math.PI / 2;
    gb.position.set(-7.1, 2.45, -0.04);
    heli.add(gb);
    const tHub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 20), gunmetal);
    tHub.rotation.x = Math.PI / 2;
    tailSpin.add(tHub);
    for (const sgn of [1, -1]) {
      const g = new THREE.ExtrudeGeometry(airfoilShape(0.15), { depth: 0.76, bevelEnabled: false });
      // (u chord, v thickness, w span) → (x = u, y = w, z = -v): span along +y, det +1
      g.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, -0.04, 0, 0, 1, 0.06, 0, -1, 0, 0, 0, 0, 0, 1));
      const blade = new THREE.Mesh(g, bladeMat);
      blade.castShadow = true;
      const holder = new THREE.Group();
      holder.rotation.z = sgn > 0 ? 0 : Math.PI;
      holder.add(blade);
      const tip = beveledBox(0.15, 0.1, 0.03, tipWhite, 0.01);
      tip.position.set(0.035, 0.79, 0);
      holder.add(tip);
      blade.rotation.y = 0.12;
      tailSpin.add(holder);
    }
  }

  // --- tip-path ring (the disc the blade tips trace) --------------------------
  const disc = new THREE.Group();
  disc.position.y = HH;
  head.add(disc);
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(R_TIP - 0.04, 0.03, 8, 160).rotateX(Math.PI / 2), ringMat);
  ringMesh.userData.noOcclude = true;
  disc.add(ringMesh);
  const steepA = new THREE.Object3D();
  const highA = new THREE.Object3D();
  disc.add(steepA, highA);

  // plate high/low anchors (in the tilt frame)
  const plateHigh = new THREE.Object3D();
  const plateLow = new THREE.Object3D();
  swashTilt.add(plateHigh, plateLow);

  // --- callouts ----------------------------------------------------------------
  const labels = calloutSets(['exterior', 'head', 'collective', 'cyclic', 'phase', 'plates']);
  // exterior (hero)
  labels.add('exterior', hubSpin, 'Main rotor', [0, HH + 0.16, 0], 70, 60);
  labels.add('exterior', swashTilt, 'Swashplate', az(90, 0.245, -0.04).toArray(), -20, 70);
  labels.add('exterior', tailSpin, 'Tail rotor', [0, 0, -0.06], 60, 60);
  labels.add('exterior', heli, 'Skids', [2.0, 0.08, 1.08], -30, 50);
  // head macro
  labels.add('head', blades[0].feather, 'Blade grip', [0.3, 0.06, 0], 60, 56);
  labels.add('head', blades[0].hornBall, 'Pitch horn', [0, 0, 0], 150, 60);
  labels.add('head', link0Mid, 'Pitch link', [0, 0, 0], -35, 60);
  labels.add('head', blades[0].feather, 'Feathering axis', [1.05, 0, 0], 40, 50);
  // collective
  labels.add('collective', swashTilt, 'Swashplate slides', az(90, 0.25, -0.03).toArray(), -25, 70);
  labels.add('collective', head, 'Mast', [0, 3.13, 0], 25, 80);
  // cyclic
  labels.add('cyclic', plateHigh, 'High side', [0, 0, 0], -30, 60);
  labels.add('cyclic', plateLow, 'Low side', [0, 0, 0], -150, 50);
  labels.add('cyclic', link0Mid, 'Pitch link', [0, 0, 0], 30, 60);
  // the quarter-turn
  labels.add('phase', steepA, 'Steepest pitch', [0, 0, 0], -60, 60);
  labels.add('phase', highA, 'Highest point, a quarter-turn later', [0, 0, 0], 60, 50);
  // the two plates
  labels.add('plates', swashTilt, 'Rotating plate', az(200, 0.212, 0.03).toArray(), 50, 70);
  labels.add('plates', swashTilt, 'Stationary plate', az(300, 0.245, -0.045).toArray(), -40, 60);
  labels.add('plates', swashTilt, 'Bearing', az(250, 0.219, -0.007).toArray(), -15, 80);
  labels.add('plates', head, 'Servo rods', az(240, 0.27, 2.82).toArray(), -60, 50);
  labels.add('plates', rScis.knee, 'Rotating scissor', [0, 0, 0], 35, 60);
  labels.add('plates', sScis.knee, 'Stationary scissor', [0, 0, 0], 160, 60);

  group.traverse((m) => {
    if (m.isMesh && m !== ringMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });

  // --- state + pose --------------------------------------------------------------
  const state = {
    spin: 0, // main rotor turns
    coll: 6, // collective pitch, degrees
    cyc: 0, // cyclic pitch amplitude, degrees
    dir: 270, // azimuth where pitch peaks (270 = left side → disc tips forward)
    reveal: 0, // 0 cowling on, 1 cowling off
    lift: false, // lift arrows
    liftR: 1.0, // radius the arrows stand at (m)
    liftK: 0.04, // metres of arrow per degree of pitch
    ring: false, // tip-path ring
  };

  const _n = new THREE.Vector3();
  const _h = new THREE.Vector3();
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _k = new THREE.Vector3();
  const _e = new THREE.Vector3();
  const toHead = (obj, out) => head.worldToLocal(obj.getWorldPosition(out));
  const pitches = [0, 0, 0, 0];
  const flaps = [0, 0, 0, 0];

  function scissor(sc, p1, p2, len, outward) {
    // knee in the vertical plane through the mast axis and the scissor's azimuth
    const mid = _k.addVectors(p1, p2).multiplyScalar(0.5);
    const d = p1.distanceTo(p2);
    const h = Math.sqrt(Math.max(0, len * len - (d * d) / 4));
    const axis = _d.subVectors(p2, p1).normalize();
    // outward radial direction, made perpendicular to the p1→p2 chord
    _e.copy(outward).addScaledVector(axis, -outward.dot(axis)).normalize();
    const knee = mid.addScaledVector(_e, h);
    const kneeC = knee.clone();
    aim(sc.a, p1, kneeC);
    aim(sc.b, kneeC, p2);
    sc.knee.position.copy(kneeC);
    sc.knee.quaternion.setFromUnitVectors(UP, _e.set(-outward.z, 0, outward.x));
  }

  function apply() {
    const s = state;
    const psi = s.spin * TAU;
    hubSpin.rotation.y = psi;
    tailSpin.rotation.z = -s.spin * 5 * TAU;

    // pilot inputs → plate height and tilt
    const th0 = s.coll * DEG;
    const A = s.cyc * DEG;
    const u0 = HR * Math.sin(th0 - PHI0);
    const du = (HR * (Math.sin(th0 + A - PHI0) - Math.sin(th0 - A - PHI0))) / 2;
    const hC = HH + u0 - LINK - ARM_Y;
    const tau = Math.asin(du / ARM_R);
    const highAz = s.dir + LEAD / DEG;
    _h.copy(az(highAz, 1, 0));
    _n.copy(UP).multiplyScalar(Math.cos(tau)).addScaledVector(_h, -Math.sin(tau)).normalize();
    swashTilt.position.set(0, hC, 0);
    swashTilt.quaternion.setFromUnitVectors(UP, _n);
    swashSpin.rotation.y = psi;
    // anchors sit 25° round from the true high/low points, toward the
    // front-left side the cyclic step films from, so neither lands on the
    // plate's silhouette edge (where the rim itself would hide it)
    plateHigh.position.copy(az(highAz - 25, 0.262, -0.037));
    plateLow.position.copy(az(highAz + 205, 0.262, -0.037));

    // flapping: same amplitude as the cyclic, highest 90° after the steepest pitch
    const beta0 = (1.5 + 0.18 * s.coll) * DEG;
    const psiTop = (s.dir + 90) * DEG;
    for (let i = 0; i < 4; i++) {
      flaps[i] = beta0 + A * Math.cos(psi + (i * TAU) / 4 - psiTop);
      blades[i].flap.rotation.z = flaps[i];
    }
    heli.updateMatrixWorld(true);

    // read each blade's pitch back off the plate through its link
    for (let i = 0; i < 4; i++) {
      toHead(rpArms[i], _a);
      const u = _a.y + LINK - HH;
      pitches[i] = PHI0 + Math.asin(Math.max(-1, Math.min(1, u / HR)));
      blades[i].feather.rotation.x = pitches[i];
    }
    heli.updateMatrixWorld(true);
    for (let i = 0; i < 4; i++) {
      toHead(rpArms[i], _a);
      toHead(blades[i].hornBall, _b);
      aim(links[i].rod, _a, _b);
      const m1 = _k.lerpVectors(_a, _b, 0.38);
      const m2 = _e.lerpVectors(_a, _b, 0.62);
      aim(links[i].buckle, m1, m2);
      if (i === 0) link0Mid.position.lerpVectors(_a, _b, 0.5);
      // lift arrow: stands at s.liftR on the blade, length ∝ pitch; thickness
      // scales with liftK so the wide shot's longer arrows stay in proportion
      const f = s.liftK / 0.04;
      const L = Math.max(0.12 * f + 0.02, s.liftK * (pitches[i] / DEG));
      const bl = blades[i];
      bl.lift.position.x = s.liftR - HINGE;
      bl.lift.scale.set(f, 1, f);
      bl.shaft.scale.y = Math.max(0.001, L - 0.12 * f);
      bl.cone.position.y = Math.max(0.001, L - 0.12 * f);
      bl.cone.scale.y = f;
      bl.lift.visible = s.lift;
      bl.shaft.userData.noOcclude = bl.cone.userData.noOcclude = !s.lift;
    }

    // servo rods: fixed servo tops → stationary plate lugs (they extend/retract)
    for (let i = 0; i < 3; i++) {
      toHead(spLugs[i], _a);
      aim(servoRods[i].rod, servoRods[i].top, _a);
      servoRods[i].end.position.copy(_a);
    }
    // scissors
    toHead(rScisTop, _a);
    toHead(rScisBot, _b);
    _h.copy(az(SCIS_R_AZ + psi / DEG, 1, 0));
    scissor(rScis, _a.clone(), _b.clone(), 0.115, _h.clone());
    toHead(sScisTop, _b);
    _h.copy(az(SCIS_S_AZ, 1, 0));
    scissor(sScis, sScisBase, _b.clone(), 0.13, _h.clone());

    // tip-path plane
    disc.visible = s.ring;
    ringMesh.userData.noOcclude = true;
    _h.copy(az((psiTop / DEG), 1, 0));
    _n.copy(UP).multiplyScalar(Math.cos(A)).addScaledVector(_h, -Math.sin(A)).normalize();
    disc.quaternion.setFromUnitVectors(UP, _n);
    disc.position.set(0, HH, 0).addScaledVector(_n, (R_TIP - HINGE) * Math.sin(beta0));
    steepA.position.copy(az(s.dir, R_TIP - 0.04, 0));
    highA.position.copy(az(psiTop / DEG, R_TIP - 0.04, 0));

    // reveal: the cowling comes off. A ghosted white shell this size reads as
    // milky fog over the gearbox, so it is removed outright (the camera
    // flight covers the pop) and stops occluding callouts.
    const off = s.reveal > 0.5;
    cowl.visible = !off;
    for (const m of cowlMeshes) m.userData.noOcclude = off;
  }
  apply();

  return {
    group,
    state,
    parts: { heli, head, hubSpin, swashTilt, swashSpin, blades: blades.map((b) => b.root), links: links.map((l) => l.rod), cowl, tailSpin, disc },
    facts: { R_TIP, HH, ARM_R, LEAD_DEG: LEAD / DEG, S },
    pitchesDeg: () => pitches.map((p) => p / DEG),
    flapsDeg: () => flaps.map((p) => p / DEG),
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    setLabels: labels.setLabels,
  };
}

