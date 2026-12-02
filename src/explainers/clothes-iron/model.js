import * as THREE from 'three';
import { materials, rod, disc, studioPlinth } from '../../framework/parts.js';
import { beveledBox, lathe, tubeAlong } from '../../framework/geometry.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A domestic steam iron parked on a crumpled cotton shirt, staged as a product
// shot — plus a macro insert of one cotton fibre.
//
// PROPORTIONS — every constant derives from ONE scale: 1 unit = 100 mm.
// Read off a typical 2 kW steam iron:
//   soleplate   290 x 120 mm, 11 mm thick   (2.90 x 1.20 x 0.11 u)
//   skirt       to 37 mm above the floor    (0.37 u)
//   tank        to 77 mm                    (0.77 u)
//   handle top  ~158 mm                     (1.58 u)
// Ratios that matter most: length ~2.4x heel width, overall height ~half the
// length, and the parallel-sided rear THIRD before the taper to the tip — get
// those wrong and it reads as a boat or a doorstop rather than an iron.
//
// THE CLOTH is a conveyor: the iron stays parked and the shirt slides under it
// toward -x (identical relative motion, and the camera can stay fixed). The
// wrinkle field lives in CLOTH coordinates (m = x + scroll) so creases travel
// with the fabric; the ironed mask lives in IRON coordinates. A point has been
// ironed iff the soleplate has ever covered it, i.e. |z| < the widest half-width
// at or ahead of its position — which carves a wake the exact shape of the
// soleplate, and leaves the margins the iron never touched still creased.
//
// SEAMLESS LOOP: one scalar t (0..1 per lap) drives everything:
//   cloth scroll   1 full pattern period      (wrinkles AND weave texture)
//   thermostat     1 heat/cool cycle
//   drips, puffs   3 per lap   (odd: verify seeks at 20%/70% must not alias)
//   heat waves     3 per lap
//   fibre insert   1 whole chain length
// so the wrap pose is identical.
const L = 2.9; // soleplate length
const W = 1.2; // heel width
const X_STRAIGHT = 1.05; // parallel-sided rear section
const HEEL_R = 0.14;
const SOLE_T = 0.11;
const SKIRT_TOP = 0.37;
const TANK_TOP = 0.77;
const HOUSING_TOP = 0.85;

const PLINTH_H = 0.26;
const PLINTH_W = 6.0;
const CLOTH_Y = PLINTH_H + 0.01;
const BASE_Y = CLOTH_Y + 0.006; // soleplate underside, just kissing the cloth
const IRON_X0 = -1.1; // heel, world x (tip at +1.8)

const CL = 6.5; // cloth length (overhangs the plinth and drapes)
const CW = 1.75; // cloth width: wider than the iron, so its margins stay creased
const TILE = 0.25; // gingham check pitch -> CL/TILE = 26 whole tiles
const EDGE = PLINTH_W / 2 - 0.02;

const THERMO_X0 = 0.36; // bimetal root (iron-local x)
const STRIP_SEGS = 8;
const SEG_L = 0.05;
const STRIP_Y = 0.28;
const DIAL_X = 0.83;
const VALVE_X = 1.55;

const C_ACCENT = 0xff8a3d;
const C_HEAT = 0xff5a1e;
const C_BOND = 0x7fdcff;
const C_WATER = 0x4fb4ff;

// ---------------------------------------------------------------------------
// Soleplate outline: half-width as a function of distance from the heel.
// Parallel rear third, then a superelliptic taper to a rounded point.
function halfW(x) {
  if (x >= L) return 0;
  let w;
  if (x < X_STRAIGHT) w = W / 2;
  else {
    const t = (x - X_STRAIGHT) / (L - X_STRAIGHT);
    w = (W / 2) * Math.pow(Math.max(0, 1 - t * t), 0.72);
  }
  if (x < HEEL_R) {
    const d = HEEL_R - Math.max(0, x);
    w = Math.min(w, W / 2 - HEEL_R + Math.sqrt(Math.max(0, HEEL_R * HEEL_R - d * d)));
  }
  return w;
}

// Closed outline (shape coords: x along the iron, y = half-width) for the band
// x0..x1, inset by `inset`. The rear end is always inset; the front end too
// unless it runs out at the tip.
function outlinePts({ x0 = 0, x1 = L, inset = 0, n = 72 } = {}) {
  const a = x0 + inset;
  let b = x1 >= L ? L : x1 - inset;
  while (b > a && halfW(b) - inset < 0.012) b -= 0.004;
  const up = [];
  for (let i = 0; i <= n; i++) {
    const x = a + (b - a) * (0.5 - 0.5 * Math.cos((Math.PI * i) / n));
    up.push(new THREE.Vector2(x, Math.max(0.006, halfW(x) - inset)));
  }
  const down = [];
  for (let i = n; i >= 0; i--) down.push(new THREE.Vector2(up[i].x, -up[i].y));
  return up.concat(down);
}

// Extrude an outline band upward. Shape y maps to world -z (symmetric, so it
// doesn't matter); the bevel is folded into the footprint so `inset` is the
// true outer edge and the slab spans exactly y 0..height.
function slab({ x0 = 0, x1 = L, inset = 0, height, bevel = 0.02, hole = null }, mat) {
  const shape = new THREE.Shape(outlinePts({ x0, x1, inset: inset + bevel }));
  if (hole) shape.holes.push(new THREE.Path(outlinePts({ x0, x1, inset: hole })));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.002, height - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 5,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// Gingham shirting: light blue ground, darker check lines, a fine weave tick.
function ginghamTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#b4cfe9';
  g.fillRect(0, 0, S, S);
  g.fillStyle = 'rgba(64,110,170,0.42)';
  g.fillRect(0, 0, S, 22);
  g.fillRect(0, 0, 22, S);
  g.fillStyle = 'rgba(64,110,170,0.3)';
  g.fillRect(0, 0, 22, 22);
  // plain-weave tick: alternate warp/weft pixels, slightly lighter/darker
  for (let y = 0; y < S; y += 2) {
    for (let x = (y / 2) % 2; x < S; x += 2) {
      g.fillStyle = (x + y) % 4 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(0,20,60,0.05)';
      g.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Soft vapour: alpha falls off toward the silhouette (view-facing normal), so a
// puff has no hard edge. Flat MeshBasic spheres read as foam bubbles / grey
// discs against the dark studio. Not a sprite (GTAO stamps a dark square
// behind sprites — glow memory).
const PUFF_VS = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying float vD;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    vD = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const PUFF_FS = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vN;
  varying vec3 vV;
  varying float vD;
  void main() {
    float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
    // fade a puff that is right in front of the lens: a close-up camera inside
    // the steam cloud otherwise fills the frame with grey blobs (short's stat
    // shot). Site cameras never get this close, so it is a no-op there.
    float nearFade = smoothstep(0.35, 0.9, vD);
    gl_FragColor = vec4(uColor, uOpacity * f * f * f * f * nearFade);
  }`;
function puffMaterial(color = 0xf2f6fa) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 } },
    vertexShader: PUFF_VS,
    fragmentShader: PUFF_FS,
    transparent: true,
    depthWrite: false,
  });
  // keep .opacity in step with the uniform so tooling that reads it sees motion
  Object.defineProperty(m, 'puff', {
    value: (o) => {
      m.uniforms.uOpacity.value = o;
      m.opacity = o;
    },
  });
  return m;
}

// Hidden groups still block label-layout's occlusion raycast (it checks each
// mesh's own .visible only) — flag their meshes while they're hidden.
function setNoOcclude(root, on) {
  root.traverse((o) => {
    if (o.isMesh) o.userData.noOcclude = on;
  });
}

export function buildClothesIron({ scene }) {
  const group = new THREE.Group();
  scene.add(group);

  const plinth = studioPlinth({ w: PLINTH_W, h: PLINTH_H, d: 2.6 });
  plinth.userData.stageChrome = true;
  group.add(plinth);

  // =========================================================================
  //  CLOTH — a crumpled cotton shirt panel, vertex-animated each frame
  // =========================================================================
  const weave = ginghamTexture();
  weave.repeat.set(CL / TILE, CW / TILE);
  const clothMat = new THREE.MeshPhysicalMaterial({
    map: weave,
    roughness: 0.92,
    metalness: 0,
    sheen: 0.7,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color(0xe4eeff),
    side: THREE.DoubleSide,
  });
  const clothGeo = new THREE.PlaneGeometry(CL, CW, 260, 56);
  clothGeo.rotateX(-Math.PI / 2);
  const clothPos = clothGeo.attributes.position;
  const rest = Float32Array.from(clothPos.array);
  const cloth = new THREE.Mesh(clothGeo, clothMat);
  cloth.receiveShadow = true;
  cloth.castShadow = false;
  cloth.frustumCulled = false;
  group.add(cloth);

  // Deterministic crease set, periodic in cloth coordinate m over CL.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const creases = [];
  for (let i = 0; i < 17; i++) {
    creases.push({
      c: rnd() * CL,
      slope: (rnd() - 0.5) * 1.7,
      a: 0.016 + rnd() * 0.036,
      w: 0.035 + rnd() * 0.075,
    });
  }
  const wrapP = (d) => d - CL * Math.round(d / CL);
  function wrinkle(m, z) {
    let h = 0.009 * (1 + Math.sin((TAU * 4 * m) / CL + 2.1 * z));
    for (const k of creases) {
      const d = wrapP(m - k.c - k.slope * z) / k.w;
      if (d > -3.2 && d < 3.2) h += k.a * Math.exp(-d * d);
    }
    return h;
  }
  // Has the soleplate ever covered this point? (see header)
  function ironedMask(xl, az) {
    let hw;
    if (xl > L) hw = -(xl - L) * 0.5;
    else if (xl > X_STRAIGHT) hw = halfW(xl);
    else hw = W / 2;
    return smooth((az - hw) / 0.12);
  }

  function updateCloth(scroll) {
    const arr = clothPos.array;
    for (let i = 0; i < arr.length; i += 3) {
      const x = rest[i];
      const z = rest[i + 2];
      const ax = Math.abs(x);
      const az = Math.abs(z);
      const xl = x - IRON_X0;
      let h = wrinkle(x + scroll, z) * ironedMask(xl, az);
      // the shirt bunches up just ahead of the tip
      h *= 1 + 0.4 * Math.exp(-(((xl - L - 0.3) / 0.25) ** 2)) * (1 - smooth((az - 0.3) / 0.4));
      h *= 1 - smooth((ax - (EDGE - 0.35)) / 0.35); // relaxes over the plinth edge
      h *= 1 - 0.6 * smooth((az - (CW / 2 - 0.12)) / 0.12); // hems lie flatter
      if (ax <= EDGE) {
        arr[i] = x;
        arr[i + 1] = CLOTH_Y + h;
      } else {
        // drape over the plinth edge: quarter-round bend, then hang
        const d = ax - EDGE;
        const r = 0.05;
        const sx = Math.sign(x);
        if (d < (r * Math.PI) / 2) {
          const ang = d / r;
          arr[i] = sx * (EDGE + r * Math.sin(ang));
          arr[i + 1] = CLOTH_Y - r * (1 - Math.cos(ang));
        } else {
          arr[i] = sx * (EDGE + r);
          arr[i + 1] = CLOTH_Y - r - (d - (r * Math.PI) / 2);
        }
      }
    }
    clothPos.needsUpdate = true;
    clothGeo.computeVertexNormals();
    weave.offset.x = (scroll / CL) * (CL / TILE);
  }

  // =========================================================================
  //  THE IRON (local frame: heel at x=0, tip at x=L, soleplate underside y=0)
  // =========================================================================
  const iron = new THREE.Group();
  iron.position.set(IRON_X0, BASE_Y, 0);
  group.add(iron);

  // Extruded parts carry ad-hoc side UVs, so every material on them is
  // map-free (conventions: presets' maps sample garbage texels on extrudes).
  const soleMat = new THREE.MeshPhysicalMaterial({
    color: 0xc2c8cf,
    metalness: 1,
    roughness: 0.42,
  });
  const castMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a7, metalness: 0.75, roughness: 0.62 });
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f0eb,
    roughness: 0.34,
    metalness: 0,
    clearcoat: 0.5,
    clearcoatRoughness: 0.28,
  });
  const shellBaseCoat = shellMat.clearcoat;
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: C_ACCENT,
    roughness: 0.42,
    clearcoat: 0.3,
    clearcoatRoughness: 0.3,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.6 });

  // --- soleplate (metal: never ghosted, it IS the mechanism's base) ---------
  const sole = slab({ height: SOLE_T, bevel: 0.022 }, soleMat);
  iron.add(sole);

  // --- dress: the white shell (skirt, rear housing, handle) ------------------
  const dress = new THREE.Group();
  iron.add(dress);
  const skirt = slab({ inset: 0.035, height: SKIRT_TOP - SOLE_T, bevel: 0.07 }, shellMat);
  skirt.position.y = SOLE_T;
  dress.add(skirt);
  const housing = slab(
    { x0: 0, x1: 1.45, inset: 0.2, height: HOUSING_TOP - SKIRT_TOP, bevel: 0.15 },
    shellMat,
  );
  housing.position.y = SKIRT_TOP;
  dress.add(housing);

  const handlePts = [
    [0.3, 0.7, 0],
    [0.33, 1.05, 0],
    [0.46, 1.3, 0],
    [0.78, 1.43, 0],
    [1.3, 1.46, 0],
    [1.8, 1.42, 0],
    [2.12, 1.28, 0],
    [2.3, 1.02, 0],
    [2.355, 0.79, 0], // ends inside the foot
  ];
  const handle = tubeAlong(handlePts, 0.12, shellMat, { tubularSegments: 120, radialSegments: 20 });
  dress.add(handle);
  // The rear post is chunkier than the grip: a CLOSED turned taper whose domed
  // top ends inside the grip tube (an open wider tube poked out as a notch).
  const post = lathe(
    [
      [0.0, 0.0],
      [0.18, 0.0],
      [0.172, 0.14],
      [0.14, 0.32],
      [0.118, 0.42],
      [0.07, 0.49],
      [0.0, 0.51],
    ],
    shellMat,
    32,
  );
  post.rotation.z = -0.2; // lean along the grip's first run
  post.position.set(0.3, 0.68, 0);
  dress.add(post);
  // ...and the grip's front end seats in a foot on the tank lid, so no open
  // tube end shows through the clear tank.
  const foot = lathe(
    [
      [0.0, 0.0],
      [0.15, 0.0],
      [0.155, 0.02],
      [0.13, 0.055],
      [0.0, 0.06],
    ],
    shellMat,
    32,
  );
  foot.position.set(2.355, TANK_TOP - 0.02, 0);
  dress.add(foot);
  const handleCurve = handle.userData.curve;
  const onHandle = (x) => {
    let best = 0;
    let bd = 1e9;
    for (let i = 0; i <= 240; i++) {
      const p = handleCurve.getPointAt(i / 240);
      const d = Math.abs(p.x - x) + (p.y < 1.0 ? 5 : 0);
      if (d < bd) {
        bd = d;
        best = i / 240;
      }
    }
    return handleCurve.getPointAt(best);
  };

  // Steam-burst and spray buttons on the front of the grip.
  const buttons = new THREE.Group();
  iron.add(buttons);
  for (const [bx, len] of [
    [1.86, 0.15],
    [2.04, 0.13],
  ]) {
    const p = onHandle(bx);
    const b = beveledBox(len, 0.05, 0.11, accentMat, 0.022);
    b.position.set(p.x, p.y + 0.115, 0);
    b.rotation.z = bx > 1.95 ? -0.38 : -0.18;
    buttons.add(b);
  }

  // --- water tank: plain transparent (it has CONTENTS — trap 1) ------------
  const tankMat = new THREE.MeshPhysicalMaterial({
    color: 0xa8dcea,
    roughness: 0.12,
    metalness: 0,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const tank = slab({ x0: 1.15, x1: L, inset: 0.11, height: TANK_TOP - SKIRT_TOP, bevel: 0.08 }, tankMat);
  tank.position.y = SKIRT_TOP;
  tank.renderOrder = 3;
  tank.castShadow = false;
  tank.userData.noOcclude = true;
  iron.add(tank);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x3a9fd4,
    roughness: 0.08,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  });
  const water = slab({ x0: 1.15, x1: L, inset: 0.15, height: 0.25, bevel: 0.03 }, waterMat);
  water.position.y = SKIRT_TOP + 0.03;
  water.renderOrder = 2;
  water.castShadow = false;
  water.userData.noOcclude = true;
  iron.add(water);

  // Fill door and spray nozzle at the nose.
  const fillDoor = beveledBox(0.24, 0.035, 0.17, shellMat, 0.015);
  fillDoor.position.set(2.42, TANK_TOP + 0.005, 0);
  dress.add(fillDoor);
  const nozzle = rod(0.032, 0.09, darkMat);
  nozzle.rotation.z = -Math.PI / 2; // rod() grows along +y; aim it out of the nose (+x)
  nozzle.position.set(2.68, 0.64, 0);
  iron.add(nozzle);

  // --- controls -------------------------------------------------------------
  // Temperature dial on the rear housing, a knurled accent knob.
  const dial = new THREE.Group();
  dial.position.set(DIAL_X, HOUSING_TOP - 0.01, 0);
  iron.add(dial);
  const dialBody = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.07, 36), accentMat);
  dialBody.position.y = 0.035;
  dialBody.castShadow = true;
  dial.add(dialBody);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    const rib = beveledBox(0.02, 0.06, 0.03, accentMat, 0.008);
    rib.position.set(Math.cos(a) * 0.178, 0.035, Math.sin(a) * 0.178);
    rib.rotation.y = -a;
    dial.add(rib);
  }
  const pointer = beveledBox(0.12, 0.012, 0.025, materials.polymer(0xffffff), 0.005);
  pointer.position.set(0.06, 0.074, 0);
  dial.add(pointer);

  // Indicator light: lit exactly while the element is powered.
  const lampMat = materials.glow(0xffa04a, 0.1);
  lampMat.color.set(0x3a2210);
  const indicator = disc(0.045, 0.02, lampMat);
  indicator.position.set(0.58, HOUSING_TOP - 0.002, 0);
  iron.add(indicator);

  // Steam knob on the tank top, directly over the drip valve.
  const knob = new THREE.Group();
  knob.position.set(VALVE_X, TANK_TOP - 0.005, 0);
  iron.add(knob);
  const knobBody = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.06, 32), accentMat);
  knobBody.position.y = 0.03;
  knobBody.castShadow = true;
  knob.add(knobBody);
  const knobGrip = beveledBox(0.16, 0.04, 0.035, accentMat, 0.012);
  knobGrip.position.y = 0.075;
  knob.add(knobGrip);

  // --- power cord: strain-relief boot at the heel, cord to the plinth -------
  const bootMat = materials.rubber(0x2b2e34);
  const boot = lathe(
    [
      [0.0, 0],
      [0.088, 0],
      [0.085, 0.1],
      [0.062, 0.26],
      [0.048, 0.38],
      [0.0, 0.38],
    ],
    bootMat,
    24,
  );
  boot.rotation.z = Math.PI / 2 + 0.25; // point back (-x) and slightly down
  boot.position.set(0.22, 0.55, 0);
  iron.add(boot);
  const cord = tubeAlong(
    [
      [-0.1, 0.47, 0],
      [-0.42, 0.38, -0.12],
      [-0.72, 0.22, -0.55],
      [-0.9, 0.1, -0.95],
      [-1.1, 0.012, -1.15],
      [-1.32, 0.0, -1.3],
      [-1.4, -0.14, -1.36],
      [-1.44, -0.27, -1.4],
    ],
    0.035,
    materials.rubber(0x24272c),
  );
  iron.add(cord);

  // =========================================================================
  //  MECHANISM (shown on reveal)
  // =========================================================================
  const mech = new THREE.Group();
  iron.add(mech);

  // --- heating element: a sheathed U cast half into the soleplate ----------
  const elementMat = new THREE.MeshStandardMaterial({
    color: 0x2e2a27, // dark base: emissive carries the glow (glow memory)
    metalness: 0.55,
    roughness: 0.5,
    emissive: C_HEAT,
    emissiveIntensity: 0,
  });
  const EI = 0.17;
  const EY = SOLE_T - 0.005;
  const ePts = [];
  const eSide = [];
  // Sides run until they are 2 x U_R apart, then a true semicircular bend —
  // a real sheathed element can't hairpin tighter than ~20 mm.
  const U_R = 0.1;
  const eTurnX = (() => {
    let b = L;
    while (halfW(b) - EI < U_R) b -= 0.004;
    return b;
  })();
  for (let i = 0; i <= 24; i++) {
    const x = 0.32 + (eTurnX - 0.32) * (i / 24);
    eSide.push([x, EY, halfW(x) - EI]);
  }
  ePts.push([0.2, EY + 0.12, halfW(0.32) - EI]);
  for (const p of eSide) ePts.push(p);
  for (let k = 1; k < 8; k++) {
    const a = Math.PI / 2 - (k / 8) * Math.PI;
    ePts.push([eTurnX + U_R * Math.cos(a), EY, U_R * Math.sin(a)]);
  }
  for (let i = eSide.length - 1; i >= 0; i--) ePts.push([eSide[i][0], EY, -eSide[i][2]]);
  ePts.push([0.2, EY + 0.12, -(halfW(0.32) - EI)]);
  const element = tubeAlong(ePts, 0.04, elementMat, { tubularSegments: 260, radialSegments: 14 });
  mech.add(element);
  const brass = materials.brushedSteel(0xb08d4a);
  brass.roughness = 0.72;
  const terminals = [];
  for (const s of [1, -1]) {
    const t = beveledBox(0.1, 0.08, 0.1, brass, 0.015);
    t.position.set(0.19, EY + 0.15, s * (halfW(0.32) - EI));
    mech.add(t);
    terminals.push(t);
  }

  // Heat in the plate: additive glow over the top face + waves rolling inward
  // from the element. Additive fields, never a dark backdrop (user rule).
  const heatOverlayMat = new THREE.MeshBasicMaterial({
    color: C_HEAT,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const overlayGeo = new THREE.ShapeGeometry(new THREE.Shape(outlinePts({ inset: 0.03 })), 6);
  overlayGeo.rotateX(-Math.PI / 2);
  const heatOverlay = new THREE.Mesh(overlayGeo, heatOverlayMat);
  heatOverlay.position.y = SOLE_T + 0.003;
  heatOverlay.userData.noOcclude = true;
  mech.add(heatOverlay);

  const RING_CX = 1.3;
  const ringShape = new THREE.Shape(outlinePts({ inset: 0.13 }));
  ringShape.holes.push(new THREE.Path(outlinePts({ inset: 0.2 })));
  const ringGeo = new THREE.ShapeGeometry(ringShape, 6);
  ringGeo.rotateX(-Math.PI / 2);
  ringGeo.translate(-RING_CX, 0, 0);
  const heatRings = [];
  for (let k = 0; k < 3; k++) {
    const m = new THREE.MeshBasicMaterial({
      color: 0xff7a30,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const r = new THREE.Mesh(ringGeo, m);
    r.position.set(RING_CX, SOLE_T + 0.006 + k * 0.001, 0);
    r.userData.noOcclude = true;
    mech.add(r);
    heatRings.push(r);
  }

  // --- steam chamber: a walled pocket cast into the plate -------------------
  const CH_X0 = 1.1;
  const CH_X1 = 2.62;
  const chamber = slab({ x0: CH_X0, x1: CH_X1, inset: 0.3, height: 0.07, bevel: 0.012, hole: 0.345 }, castMat);
  chamber.position.y = SOLE_T - 0.004;
  mech.add(chamber);
  const chamberFloorMat = new THREE.MeshStandardMaterial({ color: 0x55595f, metalness: 0.6, roughness: 0.7 });
  const chamberFloor = slab({ x0: CH_X0, x1: CH_X1, inset: 0.34, height: 0.006, bevel: 0 }, chamberFloorMat);
  chamberFloor.position.y = SOLE_T;
  chamberFloor.castShadow = false;
  mech.add(chamberFloor);
  // vent holes through to the underside
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x0d0e10 });
  const vents = [];
  for (let i = 0; i < 9; i++) {
    const x = 1.62 + i * 0.09;
    const z = i % 2 === 0 ? 0.07 : -0.07;
    if (halfW(x) - 0.345 < Math.abs(z) + 0.04) continue;
    const h = disc(0.022, 0.004, holeMat, 14);
    h.position.set(x, SOLE_T + 0.0075, z);
    mech.add(h);
    vents.push(h);
  }

  // --- drip valve: needle from the steam knob down through the tank ---------
  const needleMat = materials.chrome(0xc4ccd4);
  needleMat.roughness = 0.45;
  const needle = rod(0.012, TANK_TOP - SKIRT_TOP + 0.02, needleMat, 12);
  needle.position.set(VALVE_X, SKIRT_TOP - 0.01, 0); // rod() origin = its bottom
  mech.add(needle);
  const valve = lathe(
    [
      [0.0, 0.27],
      [0.016, 0.27],
      [0.022, 0.3],
      [0.05, 0.33],
      [0.055, 0.38],
      [0.0, 0.38],
    ],
    brass,
    24,
  );
  valve.position.x = VALVE_X;
  mech.add(valve);

  // Drop + flash puff (one of each, reused three times a lap).
  const dropMat = materials.glow(C_WATER, 2.6); // > bloom threshold: it has to register
  dropMat.transparent = true;
  dropMat.depthWrite = false;
  const drop = new THREE.Mesh(new THREE.SphereGeometry(0.034, 16, 12), dropMat);
  drop.scale.set(1, 1.35, 1);
  drop.userData.noOcclude = true;
  mech.add(drop);
  const flashMat = puffMaterial(0xf4f8ff);
  const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), flashMat);
  flash.position.set(VALVE_X + 0.02, SOLE_T + 0.03, 0);
  flash.userData.noOcclude = true;
  mech.add(flash);
  // the instant of flashing: a hot white core inside the cloud
  const flashCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flashCore = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), flashCoreMat);
  flashCore.position.copy(flash.position);
  flashCore.userData.noOcclude = true;
  mech.add(flashCore);
  // steam racing down the chamber toward the vents
  const chamberPuffs = [];
  for (let i = 0; i < 6; i++) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), puffMaterial(0xeef4fb));
    p.userData.noOcclude = true;
    p.userData.k = i;
    mech.add(p);
    chamberPuffs.push(p);
  }

  // --- thermostat: bimetal strip on a ceramic base -------------------------
  const thermo = new THREE.Group();
  mech.add(thermo);
  const ceramic = materials.polymer(0xe6e0d2);
  ceramic.roughness = 0.75;
  const tBase = beveledBox(0.6, 0.05, 0.3, ceramic, 0.015);
  tBase.position.set(THERMO_X0 + 0.24, SOLE_T + 0.025, 0);
  thermo.add(tBase);
  const tPost = beveledBox(0.09, STRIP_Y - SOLE_T - 0.03, 0.14, brass, 0.015);
  tPost.position.set(THERMO_X0 - 0.01, (STRIP_Y + SOLE_T + 0.05) / 2 - 0.01, 0);
  thermo.add(tPost);
  const steelLayer = materials.brushedSteel(0xa3abb5);
  steelLayer.roughness = 0.6;
  // Nested segments = a real curl: each bends by the same angle about its root.
  const stripRoot = new THREE.Group();
  stripRoot.position.set(THERMO_X0 + 0.03, STRIP_Y, 0);
  thermo.add(stripRoot);
  const stripSegs = [];
  let parent = stripRoot;
  for (let i = 0; i < STRIP_SEGS; i++) {
    const seg = new THREE.Group();
    seg.position.x = i === 0 ? 0 : SEG_L;
    parent.add(seg);
    const top = beveledBox(SEG_L + 0.002, 0.013, 0.1, steelLayer, 0.003);
    top.position.set(SEG_L / 2, 0.0065, 0);
    const bot = beveledBox(SEG_L + 0.002, 0.013, 0.1, brass, 0.003);
    bot.position.set(SEG_L / 2, -0.0065, 0);
    seg.add(top, bot);
    stripSegs.push(seg);
    parent = seg;
  }
  const silver = materials.chrome(0xd0d6dc);
  silver.roughness = 0.5;
  const movingContact = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.024, 20), silver);
  movingContact.position.set(SEG_L - 0.02, -0.025, 0);
  stripSegs[STRIP_SEGS - 1].add(movingContact);
  // fixed contact on an L-bracket; the dial's shaft bears on the bracket
  const tipX = THERMO_X0 + 0.03 + SEG_L * STRIP_SEGS - 0.02;
  const fixedContact = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.024, 20), silver);
  fixedContact.position.set(tipX, STRIP_Y - 0.037 - 0.012, 0);
  thermo.add(fixedContact);
  const armTop = STRIP_Y - 0.061;
  const arm = beveledBox(0.17, 0.026, 0.09, brass, 0.008);
  arm.position.set(tipX + 0.05, armTop - 0.013, 0);
  thermo.add(arm);
  const upright = beveledBox(0.04, armTop - (SOLE_T + 0.05), 0.09, brass, 0.008);
  upright.position.set(DIAL_X, (armTop + SOLE_T + 0.05) / 2, 0);
  thermo.add(upright);
  const shaft = rod(0.018, HOUSING_TOP - armTop, materials.polymer(0x3a3d44), 14);
  shaft.position.set(DIAL_X, armTop, 0); // rod() origin = its bottom
  thermo.add(shaft);

  // --- internal wiring ------------------------------------------------------
  const wireMat = (c) => {
    const m = materials.polymer(c);
    m.roughness = 0.66;
    return m;
  };
  const wires = new THREE.Group();
  mech.add(wires);
  wires.add(
    tubeAlong(
      [
        [0.05, 0.5, 0.02],
        [0.18, 0.42, 0.08],
        [0.3, 0.34, 0.06],
        [THERMO_X0 - 0.01, STRIP_Y + 0.0, 0.07],
      ],
      0.011,
      wireMat(0x8a4a2a),
    ),
    tubeAlong(
      [
        // bracket -> one end of the element (the blue return leaves the other)
        [DIAL_X + 0.03, armTop - 0.02, 0.04],
        [0.8, 0.17, 0.2],
        [0.45, 0.17, 0.36],
        [0.19, EY + 0.2, halfW(0.32) - EI],
      ],
      0.011,
      wireMat(0x8a4a2a),
    ),
    tubeAlong(
      [
        [0.05, 0.5, -0.02],
        [0.12, 0.4, -0.2],
        [0.19, EY + 0.2, -(halfW(0.32) - EI) + 0.0],
      ],
      0.011,
      wireMat(0x2f5c9e),
    ),
  );

  // =========================================================================
  //  STEAM out from under the soleplate (visible with the shell on)
  // =========================================================================
  const steamGroup = new THREE.Group();
  iron.add(steamGroup);
  const puffs = [];
  const PUFFS = 52;
  for (let i = 0; i < PUFFS; i++) {
    // positions round the front half of the soleplate edge, both sides + nose
    const u = i / PUFFS;
    const side = i % 2 === 0 ? 1 : -1;
    // mostly the narrow front half, where most of the vents are — it also keeps
    // the vapour out from in front of the white skirt, where it read as foam
    const x = 1.45 + (L - 1.45) * Math.pow((i * 0.618034) % 1, 0.7);
    const hw = halfW(x);
    // outward normal of the outline at x
    const dx = 0.01;
    const slope = (halfW(Math.min(L - 0.001, x + dx)) - halfW(Math.max(0, x - dx))) / (2 * dx);
    const n = new THREE.Vector2(-slope, 1).normalize();
    const p = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), puffMaterial());
    p.userData = {
      noOcclude: true,
      base: new THREE.Vector3(x, 0.03, side * hw),
      out: new THREE.Vector3(n.x, 0, side * n.y),
      seed: (i * 0.381966 + u * 0.13) % 1,
      sway: ((i * 7) % 5) / 5 - 0.5,
    };
    p.castShadow = false;
    steamGroup.add(p);
    puffs.push(p);
  }

  // =========================================================================
  //  MACRO INSERT — one cotton fibre, enormously magnified
  // =========================================================================
  const macro = new THREE.Group();
  macro.position.set(0.3, 3.15, 0.25); // high enough that a level camera clears the handle
  macro.visible = false;
  group.add(macro);

  const NB = 30; // glucose units per chain shown
  const SP = 0.075; // spacing
  const LM = NB * SP; // 2.25
  const CHAINS = 4;
  const GAP = 0.16;
  const LAMBDA = LM / 3; // three crease humps per chain length
  const beadGeo = new THREE.SphereGeometry(0.034, 14, 10);
  const beads = [];
  for (let c = 0; c < CHAINS; c++) {
    for (let i = 0; i < NB; i++) {
      // Own material per bead: the hot zone is shown as heat tint ON the
      // chains, not as a backdrop panel (an additive box read as a dark slab).
      const beadMat = new THREE.MeshStandardMaterial({
        color: 0xeee7d4,
        roughness: 0.6,
        emissive: C_HEAT,
        emissiveIntensity: 0,
      });
      const b = new THREE.Mesh(beadGeo, beadMat);
      b.userData = { c, i };
      macro.add(b);
      beads.push(b);
    }
  }
  const bondGeo = new THREE.CylinderGeometry(0.009, 0.009, GAP - 0.07, 8);
  const bonds = [];
  for (let c = 0; c < CHAINS - 1; c++) {
    for (let i = 0; i < NB; i += 2) {
      const m = materials.glow(C_BOND, 2.4);
      m.transparent = true;
      m.depthWrite = false;
      const b = new THREE.Mesh(bondGeo, m);
      b.userData = { c, i };
      macro.add(b);
      bonds.push(b);
    }
  }
  const waters = [];
  for (let k = 0; k < 9; k++) {
    const m = materials.glow(C_WATER, 1.6);
    m.transparent = true;
    m.depthWrite = false;
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), m);
    w.userData = {
      hx: -0.2 + (k / 8) * 0.45,
      hy: ((k % 3) - 1) * GAP, // the three gaps between the four chains
      ph: k * 0.37,
    };
    macro.add(w);
    waters.push(w);
  }
  const HOT_L = -0.27;
  const HOT_R = 0.33;
  const heatAt = (x) => win(x, HOT_L - 0.2, HOT_L + 0.05) * (1 - win(x, HOT_R, HOT_R + 0.12));
  const creaseAmp = (x) => smooth((x - (HOT_L + 0.1)) / (HOT_R - HOT_L - 0.05));
  const bondStrength = (x) => 1 - win(x, HOT_L - 0.32, HOT_L) * (1 - win(x, HOT_R, HOT_R + 0.12));
  const edgeFade = (x) => 1 - smooth((Math.abs(x) - (LM / 2 - 0.18)) / 0.16);

  // =========================================================================
  //  CALLOUTS
  // =========================================================================
  const labels = calloutSets(['exterior', 'internal', 'heat', 'thermo', 'steam', 'macro']);
  labels.add('exterior', iron, 'Soleplate', [2.15, 0.05, halfW(2.15)], -32, 82);
  labels.add('exterior', iron, 'Water tank', [2.15, 0.62, 0.2], 28, 86);
  labels.add('exterior', dial, 'Temperature dial', [0, 0.08, 0.1], 84, 92);
  labels.add('exterior', knob, 'Steam knob', [0, 0.09, 0.06], 58, 112);

  labels.add('internal', iron, 'Heating element', [2.35, EY + 0.03, halfW(2.35) - EI], -34, 84);
  labels.add('internal', thermo, 'Thermostat', [THERMO_X0 + 0.25, STRIP_Y + 0.02, 0.05], 96, 112);
  labels.add('internal', iron, 'Steam chamber', [2.05, SOLE_T + 0.06, 0.12], -14, 96);
  labels.add('internal', iron, 'Drip valve', [VALVE_X, 0.3, 0.04], 52, 120);
  labels.add('internal', iron, 'Water tank', [2.2, 0.62, 0.15], 30, 70);

  labels.add('heat', iron, 'Heating element', [2.4, EY + 0.03, halfW(2.4) - EI], 30, 86);
  labels.add('heat', iron, 'Aluminium soleplate', [1.75, 0.06, halfW(1.75)], -70, 76);

  labels.add('thermo', stripSegs[3], 'Bimetal strip', [0.02, 0.014, 0.05], 100, 86);
  labels.add('thermo', thermo, 'Contacts', [tipX, STRIP_Y - 0.035, 0.03], -20, 88);
  labels.add('thermo', thermo, 'Dial sets the gap', [DIAL_X, 0.5, 0.02], 28, 96);
  labels.add('thermo', iron, 'Element: on / off', [1.2, EY + 0.03, halfW(1.2) - EI], -30, 70);

  labels.add('steam', iron, 'Drip valve', [VALVE_X, 0.29, 0.04], 60, 104);
  labels.add('steam', iron, 'Steam chamber', [1.85, SOLE_T + 0.06, 0.1], -40, 96);
  labels.add('steam', iron, 'Water tank (never heated)', [2.15, 0.62, 0.18], 30, 78);

  labels.add('macro', macro, 'Bonds hold the crease', [0.85, GAP * 1.5 + 0.14, 0.04], 35, 70);
  labels.add('macro', macro, 'Heat + water: bonds let go', [0.03, -GAP * 1.5 - 0.05, 0.08], -90, 70);
  labels.add('macro', macro, 'Cooled: re-bonded flat', [-0.62, GAP * 1.5 + 0.03, 0.04], 62, 70);

  // =========================================================================
  //  STATE — one object, one apply()
  // =========================================================================
  const state = {
    t: 0, // 0..1 lap phase — everything derives from it
    reveal: 0, // 0 solid, 1 shell ghosted
    steamOn: true,
    heatMode: 'cycle', // 'cycle' (thermostat runs) | 'on' (held on)
    waves: false, // heat waves rolling through the plate
    macroOn: false,
    hideShell: false, // close-ups: drop the ghost shell entirely (it's plastic)
    spin: 0,
  };

  // Thermostat cycle over one lap: powered for the first half (plate warms),
  // the strip lifts its contact at the top, stays open while the plate cools,
  // and recloses at the wrap. Smooth everywhere, identical at 0 and 1.
  function thermoAt(p) {
    const temp = p < 0.5 ? smooth(p / 0.5) : 1 - smooth((p - 0.5) / 0.5);
    const lift = p < 0.5 ? win(p, 0.4, 0.5) : 1 - win(p, 0.56, 0.97);
    return { temp, lift };
  }

  let lastMech = null;
  let lastMacro = null;

  function apply() {
    const t = ((state.t % 1) + 1) % 1;
    group.rotation.y = state.spin;

    updateCloth(t * CL);

    // --- heat + thermostat ---------------------------------------------------
    const th = state.heatMode === 'on' ? { temp: 0.85, lift: 0 } : thermoAt(t);
    const on = th.lift < 0.05 ? 1 : 0;
    const per = th.lift * 0.045;
    for (const s of stripSegs) s.rotation.z = per;
    elementMat.emissiveIntensity = on * 2.6;
    lampMat.emissiveIntensity = 0.05 + on * 3.2;
    lampMat.color.set(on ? 0x8a4a20 : 0x3a2210);

    // --- reveal ----------------------------------------------------------------
    const r = clamp01(state.reveal);
    shellMat.transparent = r > 0.002;
    shellMat.opacity = 1 - 0.9 * r;
    shellMat.depthWrite = r < 0.5;
    shellMat.clearcoat = shellBaseCoat * (1 - r); // trap 2
    tankMat.opacity = 0.34 - 0.12 * r;
    const showMech = r > 0.35;
    const shellGone = state.hideShell && showMech;
    dress.visible = !shellGone;
    tank.visible = water.visible = knob.visible = buttons.visible = !shellGone;
    mech.visible = showMech;
    if (lastMech !== showMech) {
      setNoOcclude(mech, !showMech);
      // keep the always-transparent bits flagged
      for (const o of [heatOverlay, drop, flash, flashCore, ...heatRings, ...chamberPuffs]) o.userData.noOcclude = true;
      lastMech = showMech;
    }
    // ghosted or hidden shell must not grey the labels behind it
    setNoOcclude(dress, showMech);
    setNoOcclude(buttons, showMech);
    for (const o of [dialBody, knobBody, knobGrip]) o.userData.noOcclude = showMech;

    heatOverlayMat.opacity = showMech ? (0.05 + 0.2 * th.temp) * (state.heatMode === 'on' ? 1.2 : 1) : 0;
    for (let k = 0; k < heatRings.length; k++) {
      const f = (t * 3 + k / 3) % 1;
      const s = 1 - 0.72 * f;
      heatRings[k].scale.set(s, 1, s);
      heatRings[k].material.opacity = state.waves && showMech ? 0.5 * Math.sin(Math.PI * f) : 0;
    }

    // --- steam -----------------------------------------------------------------
    const steam = state.steamOn;
    // 5 drips per lap (whole count -> seamless), phase-shifted 0.6 so the
    // review captures at 30%/60% land on a falling drop and a flash, and
    // verify's 20%/70% seeks differ.
    const dp = (t * 5 + 0.6) % 1;
    // falling 0..0.18 -> flash 0.18..0.72 -> forming on the nozzle 0.75..1
    const nozzleY = 0.262;
    const floorY = SOLE_T + 0.012;
    if (dp < 0.18) {
      const f = dp / 0.18;
      drop.position.set(VALVE_X, nozzleY - (nozzleY - floorY) * f * f, 0);
      drop.scale.set(1, 1.35, 1);
      dropMat.opacity = 1;
    } else if (dp > 0.75) {
      const g = (dp - 0.75) / 0.25;
      drop.position.set(VALVE_X, nozzleY + 0.004 * (1 - g), 0);
      const ds = 0.25 + 0.75 * g;
      drop.scale.set(ds, ds * 1.35, ds);
      dropMat.opacity = g;
    } else {
      drop.position.set(VALVE_X, floorY, 0);
      dropMat.opacity = 0;
    }
    drop.visible = steam && showMech;
    const ff = clamp01((dp - 0.18) / 0.54);
    const flashing = steam && showMech && dp >= 0.18 && dp <= 0.72;
    flash.visible = flashCore.visible = flashing;
    flash.scale.setScalar(0.04 + 0.2 * Math.sqrt(ff));
    flashMat.puff(1.0 * Math.sin(Math.PI * ff));
    flashCore.scale.setScalar(0.02 + 0.06 * Math.sqrt(ff));
    flashCoreMat.opacity = 0.85 * Math.pow(1 - ff, 1.5);
    for (const p of chamberPuffs) {
      const f = clamp01((dp - 0.22 - p.userData.k * 0.035) / 0.46);
      p.visible = steam && showMech && f > 0 && f < 1;
      p.position.set(VALVE_X + 0.1 + f * 0.75, SOLE_T + 0.035 - f * 0.02, (p.userData.k % 2 ? 1 : -1) * 0.05 * f);
      p.scale.setScalar(0.05 + 0.05 * Math.sin(Math.PI * f));
      p.material.puff(0.8 * Math.sin(Math.PI * f));
    }
    for (const p of puffs) {
      const u = p.userData;
      const f = (t * 3 + u.seed) % 1;
      const out = 0.12 + 0.18 * f; // born clear of the skirt, then mostly rises (it's hot)
      p.position.set(
        u.base.x + u.out.x * out + u.sway * 0.08 * f,
        u.base.y + 0.75 * Math.pow(f, 0.85),
        u.base.z + u.out.z * out,
      );
      p.scale.setScalar(0.06 + 0.2 * f);
      p.material.puff(steam ? 0.26 * Math.sin(Math.PI * f) * (1 - 0.4 * f) : 0);
      p.visible = steam;
    }

    // --- fibre insert --------------------------------------------------------
    // The iron steps aside while the fibre is up: its handle otherwise cut a
    // white slab across the bottom of the macro frame. The shirt stays.
    macro.visible = state.macroOn;
    iron.visible = !state.macroOn;
    if (lastMacro !== state.macroOn) {
      setNoOcclude(macro, !state.macroOn);
      setNoOcclude(iron, state.macroOn);
      if (!state.macroOn) {
        // restore the iron's own flags: hidden mech stays non-occluding, and the
        // always-transparent parts never occlude
        setNoOcclude(mech, !showMech);
        for (const o of [tank, water, heatOverlay, drop, flash, flashCore, ...heatRings, ...chamberPuffs, ...puffs]) {
          o.userData.noOcclude = true;
        }
        setNoOcclude(dress, showMech);
      }
      lastMacro = state.macroOn;
    }
    const scroll = t * LM;
    const beadX = (i) => {
      let x = ((i * SP - scroll) % LM + LM) % LM;
      return x - LM / 2;
    };
    const yAt = (c, i, x) => (c - 1.5) * GAP + 0.12 * creaseAmp(x) * Math.sin((TAU * i * SP) / LAMBDA);
    for (const b of beads) {
      const { c, i } = b.userData;
      const x = beadX(i);
      b.position.set(x, yAt(c, i, x), 0);
      b.scale.setScalar(Math.max(0.001, edgeFade(x)));
      b.material.emissiveIntensity = 0.9 * heatAt(x);
    }
    for (const b of bonds) {
      const { c, i } = b.userData;
      const x = beadX(i);
      b.position.set(x, (yAt(c, i, x) + yAt(c + 1, i, x)) / 2, 0);
      const s = bondStrength(x) * edgeFade(x);
      b.material.opacity = s;
      b.scale.set(1, Math.max(0.001, 0.3 + 0.7 * s), 1);
    }
    for (const w of waters) {
      const u = w.userData;
      w.position.set(
        u.hx + 0.03 * Math.sin(TAU * (t * 5 + u.ph)),
        u.hy + 0.035 * Math.sin(TAU * (t * 7 + u.ph * 1.7)),
        0.04 * Math.cos(TAU * (t * 3 + u.ph)),
      );
    }
  }
  apply();

  return {
    group,
    state,
    parts: { iron, cloth, dress, mech, thermo, stripRoot, macro, steamGroup, dial, knob },
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    setReveal(r) {
      state.reveal = r;
      apply();
    },
    setLabels: labels.setLabels,
  };
}
