import * as THREE from 'three';
import { materials, rod, disc } from '../../framework/parts.js';
import { beveledBox, tubeAlong } from '../../framework/geometry.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// A countertop MICROWAVE and a basket AIR FRYER side by side on the studio
// floor (no plinth — comparison layout), fronts on one line, the same plate of
// leftover fries in each. The story is one contrast: the microwave heats the
// WATER inside the food and leaves the air cold; the air fryer heats the AIR
// and leaves the food to warm from the skin inwards.
//
// PROPORTIONS (one model unit = 0.2 m):
//   microwave  ~480 W x 280 H x 380 D mm -> 2.4 x 1.4 x 1.9
//              cavity ~310 x 200 x 320 mm -> 1.53 x 1.0 x 1.63, door on the
//              left, keypad bay (~120 mm) on the right; turntable ~250 mm
//   air fryer  ~300 W x 330 H x 370 D mm -> 1.5 x 1.65 x 1.85
//              basket ~200 mm dia -> r 0.5 inside a pan r 0.6
//   fry        ~10 x 10 x 70 mm -> 0.055 x 0.055 x 0.34
//
// MECHANISM (researched): microwave — a magnetron emits 2.45 GHz (12.2 cm
// wavelength) into a waveguide that opens into the cavity through a mica
// cover; the metal walls reflect it into a standing wave with antinodes ~6 cm
// apart (hot spots), so a turntable (~5-6 rpm) carries the food through them.
// Water absorbs it ~1-2 cm deep — a fry is heated right through at once —
// while the cavity air barely warms; moisture driven out of the core wets the
// crust and the surface cannot pass ~100 C while wet, so it never browns.
// Air fryer — a sheathed spiral element (~1,400-1,800 W) under a fan; the fan
// throws the air outward and down the gap between basket and pan, a star
// deflector in the pan floor turns it up through the perforated basket floor,
// past the food and back to the fan. ~200 C air dries the surface, which then
// climbs past ~140 C and browns (Maillard); the core warms by conduction, last.
//
// STATE SCALARS (one pose fn, `set({...})`):
//   reveal   0 sealed -> 1 shells ghosted (door / keypad / drawer trim hidden)
//   mwTurn   turntable angle (rad) — whole turns per lap
//   mwOn     0..1 oven running: cavity lamp
//   waves    0..1 draw the field: wave rays + hot spots (x mwOn)
//   mwHeat   0..1 fries glow from inside + steam
//   mwWet    0..1 microwave fries go glossy / soggy
//   afFan    fan angle (rad) — whole turns per lap (also the microwave's
//            cooling fan)
//   afOn     0..1 coil glow + hot-air loop
//   afBrown  0..1 air-fryer fries pale -> golden
//   flowT    0..1 phase clock: wave packets, air dots, steam, molecules —
//            every consumer runs WHOLE cycles of it per lap
//   insert   0..1 the two enlarged fry cross-sections above the machines
//   dish     0 fries on the microwave plate, 1 a bowl of soup instead
//   serve    0..1 each machine's ideal food set out in front of it (finale)

// --- one-scale layout --------------------------------------------------------
const FRONT_Z = 0.95; // both fronts on one line
const MW_X = -1.0;
const AF_X = 1.72;

// microwave (local to its group)
const MW_W = 2.4;
const MW_D = 1.9;
const MW_Y0 = 0.05;
const MW_Y1 = 1.45;
const MW_BACK = FRONT_Z - MW_D;
const SKIN = 0.04;
const CAV_X0 = -1.08;
const CAV_X1 = 0.45;
const CAV_Y0 = 0.2;
const CAV_Y1 = 1.2;
const CAV_Z0 = -0.78;
const CAV_Z1 = FRONT_Z - 0.07;
const CAV_CX = (CAV_X0 + CAV_X1) / 2;
const CAV_CZ = (CAV_Z0 + CAV_Z1) / 2;
const DOOR_X1 = 0.56;
const PLATE_Y = 0.262; // top of the glass turntable
const DISH_Y = PLATE_Y + 0.045; // top of the ceramic plate
const EMIT = new THREE.Vector3(CAV_X1 - 0.01, 0.92, -0.22); // mica cover centre

// air fryer (local to its group)
const AF_W = 1.5;
const AF_H = 1.65;
const AF_D = 1.85;
const AF_Y0 = 0.04;
const AF_Y1 = AF_Y0 + AF_H;
const AF_CZ = FRONT_Z - AF_D / 2;
const DRAWER_TOP = 1.04;
const PAN_Z = 0.1;
const PAN_R = 0.6;
const PAN_FLOOR = 0.13;
const PAN_TOP = 0.98;
const BASKET_R = 0.5;
const BASKET_FLOOR = 0.26;
const BASKET_TOP = 0.92;
const ELEM_Y = 1.1;
const FAN_Y = 1.31;
// front cutaway in pan + basket: a 120 deg wedge facing +Z (theta 0 = +Z)
const GAP = (TAU / 360) * 120;

// fries
const FRY_W = 0.055;
const FRY_L = 0.34;
const RAW = new THREE.Color(0xe8cd92);
const CRISP = new THREE.Color(0xb8701f);
const SOGGY = new THREE.Color(0xd2b170);

// fry inserts (world)
const INS_Y = 2.62;
const INS_Z = 0.55;

const WAVE = 0x8f63ff; // microwave radiation — violet, deliberately NOT a heat colour
const HOT_AIR = 0xff7a33;
const HEAT = 0xff5a1a;

// Deterministic jitter — same fries every render, so captures compare.
let seedN = 13579;
const rnd = () => {
  seedN = (seedN * 16807) % 2147483647;
  return seedN / 2147483647;
};

// --- steam: soft (N.V)^4 rim shader (proven on clothes-iron; no sprites, so
// no GTAO dark square) ---------------------------------------------------------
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
    float nearFade = smoothstep(0.35, 0.9, vD);
    gl_FragColor = vec4(uColor, uOpacity * f * f * f * f * nearFade);
  }`;
function puffMaterial(color = 0xf2f6fa, additive = false) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 } },
    vertexShader: PUFF_VS,
    fragmentShader: PUFF_FS,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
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

function fadeGlow(color, intensity) {
  const m = materials.glow(color, intensity);
  m.transparent = true;
  m.opacity = 0;
  m.depthWrite = false;
  return m;
}

// Hidden groups still block label-layout's occlusion raycast (it checks each
// mesh's own .visible only) — flag their meshes while they're hidden.
function setNoOcclude(root, on) {
  root.traverse((o) => {
    if (o.isMesh) o.userData.noOcclude = on;
  });
}

// rounded rectangle Shape, corner (x0,y0) size w x h
function roundRect(x0, y0, w, h, r) {
  const s = new THREE.Shape();
  s.moveTo(x0 + r, y0);
  s.lineTo(x0 + w - r, y0);
  s.absarc(x0 + w - r, y0 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x0 + w, y0 + h - r);
  s.absarc(x0 + w - r, y0 + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x0 + r, y0 + h);
  s.absarc(x0 + r, y0 + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x0, y0 + r);
  s.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}
function rectPath(x0, y0, w, h) {
  const p = new THREE.Path();
  p.moveTo(x0, y0);
  p.lineTo(x0, y0 + h);
  p.lineTo(x0 + w, y0 + h);
  p.lineTo(x0 + w, y0);
  p.closePath();
  return p;
}

// Staggered round holes as an alphaMap — REAL cutouts (alphaTest), so what is
// behind shows through: the door screen and the basket wall.
function perforationMap(repU, repV, holeFrac = 0.19) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#000000';
  const n = 4;
  const s = 128 / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = (i + (j % 2 ? 0.5 : 0)) * s;
      ctx.beginPath();
      ctx.arc(x % 128, j * s + s * 0.5, s * holeFrac * 2, 0, TAU);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repU, repV);
  tex.anisotropy = 8;
  return tex;
}

function screenTexture(text, color) {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 96;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#06080b';
  ctx.fillRect(0, 0, 256, 96);
  ctx.font = '700 58px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 52);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function screenMesh(text, color, w, h) {
  const tex = screenTexture(text, color);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x05070a,
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 1.3, // capped — bloom, not a clipped white patch
    roughness: 0.4,
    metalness: 0,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

// Cut-face textures for the enlarged fries. `kind` 'mw': heated all through,
// the skin a touch COOLER (it is losing water to evaporation) and wet.
// 'af': a brown crust whose heat fades towards a pale, cooler core.
function cutFaceMaps(kind) {
  const N = 256;
  const alb = document.createElement('canvas');
  const emi = document.createElement('canvas');
  alb.width = alb.height = emi.width = emi.height = N;
  const a = alb.getContext('2d');
  const e = emi.getContext('2d');
  const ia = a.createImageData(N, N);
  const ie = e.createImageData(N, N);
  const core = new THREE.Color(0xf1dfae);
  const crust = new THREE.Color(0x8a4e1c);
  const wetSkin = new THREE.Color(0xd9bd7c);
  const c = new THREE.Color();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const d = Math.min(x, y, N - 1 - x, N - 1 - y) / (N / 2); // 0 edge .. 1 centre
      const grain = 0.94 + 0.06 * Math.sin(x * 0.9 + Math.sin(y * 0.7) * 3) * Math.sin(y * 1.3);
      let heat;
      if (kind === 'mw') {
        c.copy(core).lerp(wetSkin, 1 - smooth(clamp01(d / 0.1)));
        heat = 0.86 + 0.14 * smooth(clamp01(d / 0.35));
      } else {
        c.copy(core).lerp(crust, 1 - smooth(clamp01(d / 0.13)));
        heat = 0.24 + 0.76 * Math.exp(-d / 0.16);
      }
      const k = (y * N + x) * 4;
      ia.data[k] = Math.round(c.r * 255 * grain);
      ia.data[k + 1] = Math.round(c.g * 255 * grain);
      ia.data[k + 2] = Math.round(c.b * 255 * grain);
      ia.data[k + 3] = 255;
      // heat ramp: cool = no glow (the pale potato shows), warm = deep
      // orange, hot = amber. Coloured HERE, so a cool core reads cool.
      const hv = clamp01(heat);
      const g2 = smooth(clamp01((hv - 0.35) / 0.65));
      ie.data[k] = Math.round(255 * hv);
      ie.data[k + 1] = Math.round(255 * hv * (0.28 + 0.4 * g2));
      ie.data[k + 2] = Math.round(255 * hv * (0.04 + 0.12 * g2));
      ie.data[k + 3] = 255;
    }
  }
  a.putImageData(ia, 0, 0);
  e.putImageData(ie, 0, 0);
  const map = new THREE.CanvasTexture(alb);
  map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(emi);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

export function buildComparison({ scene }) {
  const group = new THREE.Group();
  scene.add(group);

  const labels = calloutSets(['exterior', 'inside', 'micro', 'air', 'fry', 'buy']);

  // ghosting lists: each entry is a MESH; its material fades (clearcoat zeroed)
  const shellSoft = [];
  const shellHide = []; // hidden outright on reveal (doors, glass, metal trim)
  const seeThrough = []; // glass / mesh you look THROUGH — never occludes a callout

  // a fry is a rounded stick, not a crisp box
  const fryRounded = beveledBox(FRY_W, FRY_W, FRY_L, null, 0.016).geometry;

  // ============================================================================
  //  MICROWAVE
  // ============================================================================
  const mw = (() => {
    const g = new THREE.Group();
    g.position.x = MW_X;
    group.add(g);

    const caseMat = materials.paintedMetal(0xe9e8e4);
    caseMat.roughness = 0.5;
    caseMat.clearcoat = 0.45;
    caseMat.clearcoatRoughness = 0.3;
    const cavityMat = new THREE.MeshPhysicalMaterial({
      color: 0x8f8c86, // mid-grey enamel: a white cavity swallowed the fries and the field
      metalness: 0,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const doorMat = materials.glossPolymer(0x15161a);
    const panelMat = materials.glossPolymer(0x1a1c20);
    const keyMat = materials.polymer(0x30343a);
    const rubberMat = materials.rubber(0x15171a);
    const steelMat = materials.brushedSteel(0xb9bec5);
    steelMat.roughnessMap = null;
    steelMat.normalMap = null;
    steelMat.roughness = 0.5;
    const ferriteMat = materials.polymer(0x3b3d42);
    const coreMat = new THREE.MeshPhysicalMaterial({ color: 0x5f646b, metalness: 0.55, roughness: 0.58 });
    const copperMat = new THREE.MeshPhysicalMaterial({ color: 0xc27a3e, metalness: 0.7, roughness: 0.5 });
    const capMat = materials.polymer(0x2f5d8a);
    const micaMat = new THREE.MeshPhysicalMaterial({ color: 0xcdb98a, metalness: 0, roughness: 0.55 });
    const guideMat = new THREE.MeshPhysicalMaterial({ color: 0xa9aeb5, metalness: 0.5, roughness: 0.6 });
    const ceramicMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f2ec,
      metalness: 0,
      roughness: 0.32,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
    });
    // plain transparent glass — never transmission: food sits behind it
    const turnGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd6ece6,
      metalness: 0,
      roughness: 0.08,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });

    // --- the case: four panels + back, open at the front ----------------------
    const top = beveledBox(MW_W, SKIN, MW_D, caseMat, 0.02);
    top.position.set(0, MW_Y1 - SKIN / 2, FRONT_Z - MW_D / 2);
    const bottom = beveledBox(MW_W, SKIN * 2, MW_D, caseMat, 0.02);
    bottom.position.set(0, MW_Y0 + SKIN, FRONT_Z - MW_D / 2);
    const left = beveledBox(SKIN, MW_Y1 - MW_Y0, MW_D, caseMat, 0.02);
    left.position.set(-MW_W / 2 + SKIN / 2, (MW_Y0 + MW_Y1) / 2, FRONT_Z - MW_D / 2);
    const right = beveledBox(SKIN, MW_Y1 - MW_Y0, MW_D, caseMat, 0.02);
    right.position.set(MW_W / 2 - SKIN / 2, (MW_Y0 + MW_Y1) / 2, FRONT_Z - MW_D / 2);
    const back = beveledBox(MW_W, MW_Y1 - MW_Y0, SKIN, caseMat, 0.02);
    back.position.set(0, (MW_Y0 + MW_Y1) / 2, MW_BACK + SKIN / 2);
    for (const m of [top, bottom, left, right, back]) {
      g.add(m);
      shellSoft.push(m);
    }
    // front frame around the cavity mouth
    const bezelShape = roundRect(-MW_W / 2 + 0.02, MW_Y0 + 0.02, DOOR_X1 + MW_W / 2 - 0.02, MW_Y1 - MW_Y0 - 0.04, 0.03);
    bezelShape.holes.push(rectPath(CAV_X0, CAV_Y0, CAV_X1 - CAV_X0, CAV_Y1 - CAV_Y0));
    const bezel = new THREE.Mesh(new THREE.ExtrudeGeometry(bezelShape, { depth: 0.03, bevelEnabled: false }), caseMat);
    bezel.position.z = FRONT_Z - 0.06;
    g.add(bezel);
    shellSoft.push(bezel);

    // rubber feet
    for (const [fx, fz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const foot = disc(0.06, 0.05, rubberMat, 20);
      foot.position.set(fx * (MW_W / 2 - 0.18), 0.025, FRONT_Z - MW_D / 2 + fz * (MW_D / 2 - 0.18));
      g.add(foot);
      shellHide.push(foot);
    }

    // --- the cavity: five painted walls, open front ----------------------------
    const cw = CAV_X1 - CAV_X0;
    const ch = CAV_Y1 - CAV_Y0;
    const cd = CAV_Z1 - CAV_Z0;
    const wall = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cavityMat);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    wall(cw + 0.04, 0.02, cd, CAV_CX, CAV_Y0 - 0.01, CAV_CZ); // floor
    wall(cw + 0.04, 0.02, cd, CAV_CX, CAV_Y1 + 0.01, CAV_CZ); // ceiling
    wall(0.02, ch, cd, CAV_X0 - 0.01, (CAV_Y0 + CAV_Y1) / 2, CAV_CZ); // left
    const rightWall = wall(0.02, ch, cd, CAV_X1 + 0.01, (CAV_Y0 + CAV_Y1) / 2, CAV_CZ);
    wall(cw + 0.04, ch, 0.02, CAV_CX, (CAV_Y0 + CAV_Y1) / 2, CAV_Z0 - 0.01); // back
    void rightWall;

    // mica cover: where the waveguide opens into the cavity
    const mica = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.34), micaMat);
    mica.rotation.y = -Math.PI / 2;
    mica.position.copy(EMIT);
    g.add(mica);

    // lamp: a small window in the left wall + a weak light (inside closed
    // geometry a point light needs FAR less than in the open — start ~3)
    const lampWin = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.1), fadeGlow(0xfff0cf, 1.2));
    lampWin.rotation.y = Math.PI / 2;
    lampWin.position.set(CAV_X0 + 0.005, CAV_Y1 - 0.14, CAV_CZ - 0.3);
    g.add(lampWin);
    const lamp = new THREE.PointLight(0xfff0d6, 0, 2.6, 2);
    lamp.position.set(CAV_CX - 0.2, CAV_Y1 - 0.12, CAV_CZ);
    g.add(lamp);

    // --- turntable: roller ring + glass tray + ceramic plate --------------------
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.014, 8, 48), materials.polymer(0x8d9096));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(CAV_CX, CAV_Y0 + 0.03, CAV_CZ);
    g.add(ring);
    const turntable = new THREE.Group();
    turntable.position.set(CAV_CX, 0, CAV_CZ);
    g.add(turntable);
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.6, 0.03, 64), turnGlassMat);
    tray.position.y = PLATE_Y - 0.015;
    turntable.add(tray);
    const trayRim = new THREE.Mesh(new THREE.TorusGeometry(0.61, 0.012, 8, 64), turnGlassMat);
    trayRim.rotation.x = Math.PI / 2;
    trayRim.position.y = PLATE_Y + 0.004;
    turntable.add(trayRim);
    const plate = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          [0, PLATE_Y + 0.008],
          [0.3, PLATE_Y + 0.008],
          [0.34, PLATE_Y + 0.02],
          [0.44, PLATE_Y + 0.045],
          [0.45, PLATE_Y + 0.05],
          [0.44, PLATE_Y + 0.054],
          [0.33, PLATE_Y + 0.03],
          [0, PLATE_Y + 0.03],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        64,
      ),
      ceramicMat,
    );
    plate.castShadow = true;
    turntable.add(plate);

    // the fries: a loose two-layer pile on the plate
    const fries = [];
    const friesGroup = new THREE.Group();
    turntable.add(friesGroup);
    for (let i = 0; i < 11; i++) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: RAW.clone(),
        metalness: 0,
        roughness: 0.78,
        clearcoat: 0,
        clearcoatRoughness: 0.15,
        emissive: HEAT,
        emissiveIntensity: 0,
      });
      const f = new THREE.Mesh(fryRounded, mat);
      const layer = i < 7 ? 0 : 1;
      const ang = rnd() * TAU;
      const rr = (layer ? 0.08 : 0.06) + rnd() * (layer ? 0.12 : 0.2);
      f.position.set(Math.cos(ang) * rr, PLATE_Y + 0.03 + FRY_W / 2 + layer * FRY_W * 0.9, Math.sin(ang) * rr);
      f.rotation.set((rnd() - 0.5) * 0.15, rnd() * Math.PI, (rnd() - 0.5) * 0.25);
      f.castShadow = true;
      friesGroup.add(f);
      fries.push(f);
    }

    // the soup bowl (final step: what a microwave is FOR)
    const soupGroup = new THREE.Group();
    turntable.add(soupGroup);
    const bowl = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          [0, PLATE_Y + 0.03],
          [0.14, PLATE_Y + 0.03],
          [0.16, PLATE_Y + 0.05],
          [0.27, PLATE_Y + 0.17],
          [0.3, PLATE_Y + 0.25],
          [0.285, PLATE_Y + 0.255],
          [0.255, PLATE_Y + 0.18],
          [0.15, PLATE_Y + 0.08],
          [0, PLATE_Y + 0.075],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        64,
      ),
      ceramicMat,
    );
    bowl.castShadow = true;
    soupGroup.add(bowl);
    const soup = new THREE.Mesh(
      new THREE.CircleGeometry(0.262, 48),
      new THREE.MeshPhysicalMaterial({ color: 0xc4532a, roughness: 0.28, metalness: 0, clearcoat: 0.6 }),
    );
    soup.rotation.x = -Math.PI / 2;
    soup.position.y = PLATE_Y + 0.21;
    soupGroup.add(soup);

    // --- the side bay: magnetron, waveguide, transformer, capacitor ------------
    const bayX = (CAV_X1 + MW_W / 2) / 2 + 0.03; // ~0.86
    // waveguide: a steel duct on the cavity's outer wall, mica window inside
    const guide = beveledBox(0.2, 0.46, 0.44, guideMat, 0.015);
    guide.position.set(CAV_X1 + 0.12, EMIT.y, EMIT.z);
    g.add(guide);
    // magnetron: steel yoke, two ferrite ring magnets, a comb of cooling fins
    const mag = new THREE.Group();
    mag.position.set(bayX + 0.06, EMIT.y, EMIT.z);
    g.add(mag);
    const yoke = beveledBox(0.3, 0.3, 0.3, steelMat, 0.02);
    mag.add(yoke);
    for (const sy of [-1, 1]) {
      const magnet = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.05, 32), ferriteMat);
      magnet.position.y = sy * 0.175;
      mag.add(magnet);
    }
    for (let i = 0; i < 9; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.27, 0.008), materials.aluminum(0xc3c8cf));
      fin.material.roughness = 0.6;
      fin.position.set(0.2, 0, -0.13 + i * 0.0325);
      mag.add(fin);
    }
    const antenna = rod(0.035, 0.1, steelMat, 16);
    antenna.rotation.z = Math.PI / 2;
    antenna.position.set(-0.15, 0, 0);
    mag.add(antenna);
    // cooling fan behind the magnetron
    const coolFan = new THREE.Group();
    coolFan.position.set(bayX, EMIT.y, MW_BACK + 0.16);
    g.add(coolFan);
    for (let i = 0; i < 5; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.012), materials.polymer(0x2b2e33));
      b.geometry.translate(0.1, 0, 0);
      b.rotation.z = (i / 5) * TAU;
      b.rotation.x = 0.4;
      coolFan.add(b);
    }
    // high-voltage transformer: laminated core + copper windings
    const xf = new THREE.Group();
    xf.position.set(bayX, CAV_Y0 + 0.08, 0.28);
    g.add(xf);
    const core = beveledBox(0.36, 0.3, 0.3, coreMat, 0.01);
    core.position.y = 0.15;
    xf.add(core);
    for (const sy of [0.08, 0.22]) {
      const wind = beveledBox(0.42, 0.11, 0.2, copperMat, 0.03);
      wind.position.y = sy;
      xf.add(wind);
    }
    // HV capacitor lying in the front of the bay
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.24, 6, 20), capMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(bayX, CAV_Y0 + 0.5, 0.42);
    cap.castShadow = true;
    g.add(cap);

    // --- door: black frame, perforated screen, glass, pull ---------------------
    const door = new THREE.Group();
    g.add(door);
    const doorShape = roundRect(-MW_W / 2 + 0.03, MW_Y0 + 0.03, DOOR_X1 + MW_W / 2 - 0.05, MW_Y1 - MW_Y0 - 0.06, 0.05);
    const WIN_X0 = -1.02;
    const WIN_X1 = 0.32;
    const WIN_Y0 = 0.27;
    const WIN_Y1 = 1.2;
    doorShape.holes.push(rectPath(WIN_X0, WIN_Y0, WIN_X1 - WIN_X0, WIN_Y1 - WIN_Y0));
    const doorFrame = new THREE.Mesh(
      new THREE.ExtrudeGeometry(doorShape, {
        depth: 0.05,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 2,
      }),
      doorMat,
    );
    doorFrame.position.z = FRONT_Z - 0.02;
    doorFrame.castShadow = true;
    door.add(doorFrame);
    const screenMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d1f23,
      metalness: 0.4,
      roughness: 0.5,
      alphaMap: perforationMap(10, 7, 0.225),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    });
    const winW = WIN_X1 - WIN_X0;
    const winH = WIN_Y1 - WIN_Y0;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), screenMat);
    screen.position.set((WIN_X0 + WIN_X1) / 2, (WIN_Y0 + WIN_Y1) / 2, FRONT_Z - 0.005);
    door.add(screen);
    const doorGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x202428,
      metalness: 0,
      roughness: 0.06,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    });
    const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(winW + 0.1, winH + 0.1), doorGlassMat);
    doorGlass.position.set((WIN_X0 + WIN_X1) / 2, (WIN_Y0 + WIN_Y1) / 2, FRONT_Z + 0.045);
    door.add(doorGlass);
    seeThrough.push(screen, doorGlass, tray, trayRim);
    const pull = beveledBox(0.06, 0.82, 0.07, materials.polymer(0x2a2d32), 0.025);
    pull.position.set(DOOR_X1 - 0.13, (MW_Y0 + MW_Y1) / 2, FRONT_Z + 0.06);
    door.add(pull);
    shellHide.push(door);

    // --- keypad panel ------------------------------------------------------------
    const keypad = new THREE.Group();
    g.add(keypad);
    const panelW = MW_W / 2 - DOOR_X1 - 0.03;
    const panelCX = DOOR_X1 + 0.01 + panelW / 2;
    const panel = beveledBox(panelW, MW_Y1 - MW_Y0 - 0.06, 0.05, panelMat, 0.02);
    panel.position.set(panelCX, (MW_Y0 + MW_Y1) / 2, FRONT_Z + 0.0);
    keypad.add(panel);
    const display = screenMesh('1:30', '#8ff0c8', 0.44, 0.165);
    display.position.set(panelCX, MW_Y1 - 0.2, FRONT_Z + 0.027);
    keypad.add(display);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        const k = beveledBox(0.12, 0.08, 0.02, keyMat, 0.012);
        k.position.set(panelCX - 0.15 + c * 0.15, MW_Y1 - 0.42 - r * 0.12, FRONT_Z + 0.03);
        keypad.add(k);
      }
    }
    const start = beveledBox(0.42, 0.1, 0.02, materials.polymer(0x3f6b55), 0.02);
    start.position.set(panelCX, MW_Y0 + 0.2, FRONT_Z + 0.03);
    keypad.add(start);
    shellHide.push(keypad);

    // --- the microwaves themselves ----------------------------------------------
    // Three bounce paths from the mica window, off the metal walls, into the
    // food. Each is drawn as a faint sine-wiggle (12 cm wavelength = 0.61
    // units) with bright wave packets running along it.
    const LAMBDA = 0.61;
    const rays = [];
    const rayMat = fadeGlow(WAVE, 1.4);
    const bounce = [
      [EMIT, [-0.25, CAV_Y1 - 0.02, 0.2], [CAV_X0 + 0.02, 0.72, 0.35], [CAV_CX - 0.1, DISH_Y + 0.06, CAV_CZ + 0.12]],
      [EMIT, [-0.55, 0.98, CAV_Z0 + 0.02], [CAV_CX + 0.15, DISH_Y + 0.05, CAV_CZ - 0.1]],
      [EMIT, [CAV_X0 + 0.02, 1.02, -0.32], [-0.62, CAV_Y1 - 0.02, 0.42], [CAV_CX - 0.15, DISH_Y + 0.05, CAV_CZ + 0.02]],
    ];
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vT = new THREE.Vector3();
    const vP = new THREE.Vector3();
    for (const pts of bounce) {
      const corners = pts.map((p) => (p.isVector3 ? p.clone() : new THREE.Vector3(...p)));
      // straight polyline (reflection = straight segments), wiggled sideways in
      // the plane facing the camera
      const wig = [];
      for (let s = 0; s < corners.length - 1; s++) {
        vA.copy(corners[s]);
        vB.copy(corners[s + 1]);
        const len = vA.distanceTo(vB);
        vT.subVectors(vB, vA).normalize();
        vP.set(0, 0, 1).cross(vT);
        if (vP.lengthSq() < 1e-4) vP.set(0, 1, 0);
        vP.normalize();
        const n = Math.max(8, Math.round(len / 0.04));
        for (let k = s === 0 ? 0 : 1; k <= n; k++) {
          const u = k / n;
          const along = u * len;
          const amp = 0.035 * Math.sin(Math.PI * u) ** 0.4; // pinned at each wall
          const off = Math.sin((along / LAMBDA) * TAU) * amp;
          wig.push(new THREE.Vector3().copy(vA).addScaledVector(vT, along).addScaledVector(vP, off));
        }
      }
      const curve = new THREE.CatmullRomCurve3(wig, false, 'centripetal');
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, wig.length * 2, 0.007, 6, false), rayMat);
      g.add(tube);
      // straight carrier for the packets (they ride the bounce, not the wiggle)
      const carrier = new THREE.CurvePath();
      for (let s = 0; s < corners.length - 1; s++) carrier.add(new THREE.LineCurve3(corners[s], corners[s + 1]));
      const packets = [];
      for (let k = 0; k < 2; k++) {
        const pm = fadeGlow(WAVE, 2.4);
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), pm);
        g.add(p);
        packets.push({ mesh: p, off: k * 0.43 + rays.length * 0.17 });
      }
      rays.push({ tube, carrier, packets });
    }

    // standing-wave hot spots at food height: a fixed lattice ~6 cm apart that
    // the turntable carries the food through
    const spots = [];
    const spotMat = puffMaterial(WAVE, true);
    const spotGeo = new THREE.SphereGeometry(0.1, 20, 14);
    for (let iz = 0; iz < 4; iz++) {
      for (let ix = 0; ix < 5; ix++) {
        const x = CAV_CX + (ix - 2) * 0.3 + (iz % 2 ? 0.15 : 0);
        const z = CAV_CZ + (iz - 1.5) * 0.3;
        if (x > CAV_X1 - 0.1 || x < CAV_X0 + 0.1) continue;
        const s = new THREE.Mesh(spotGeo, spotMat);
        s.scale.set(1, 0.4, 1);
        s.position.set(x, DISH_Y + 0.05, z);
        g.add(s);
        spots.push(s);
      }
    }

    // steam off the hot food
    const steam = [];
    for (let i = 0; i < 5; i++) {
      const m = puffMaterial(0xf2f6fa);
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 14), m);
      g.add(p);
      steam.push({ mesh: p, off: i * 0.231, x: CAV_CX + (rnd() - 0.5) * 0.5, z: CAV_CZ + (rnd() - 0.5) * 0.4 });
    }

    // --- callouts ------------------------------------------------------------------
    labels.add('exterior', g, 'Metal mesh in the door glass', [WIN_X0 + 0.25, WIN_Y1 - 0.08, FRONT_Z + 0.05], 82, 118);
    labels.add('exterior', g, 'Leftover fries', [CAV_CX + 0.1, DISH_Y + 0.06, CAV_CZ + 0.1], -60, 70);
    labels.add('inside', mag, 'Magnetron: makes 2.45 GHz', [0, 0.2, 0], 70, 58);
    labels.add('inside', g, 'Waveguide → mica window', [EMIT.x, EMIT.y + 0.1, EMIT.z], 86, 100);
    labels.add('inside', xf, 'Transformer: ~2,000 V', [0, 0.1, 0.16], -112, 64);
    labels.add('micro', g, 'Waves bounce off the metal walls', [CAV_X0 + 0.03, 1.0, 0.2], 62, 70);
    labels.add('micro', g, 'Hot spots ~6 cm apart', [CAV_CX + 0.3, DISH_Y + 0.05, CAV_CZ + 0.45], -70, 60);
    labels.add('micro', g, 'Water in food absorbs them', [CAV_CX, DISH_Y + 0.08, CAV_CZ + 0.1], 80, 96);
    labels.add('buy', g, 'Buy for: reheats, soup, defrost', [CAV_CX - 0.2, MW_Y1, FRONT_Z - 0.2], 72, 52);
    

    const tmpW = new THREE.Vector3();
    function pose(state) {
      const on = clamp01(state.mwOn);
      turntable.rotation.y = state.mwTurn;
      lamp.intensity = on * 1.4;
      lampWin.material.opacity = on;
      lampWin.visible = on > 0.01;

      const u = state.flowT;
      // wave rays + packets: 3 trips per lap (only while `waves` is up — the
      // sealed and finale steps keep the lamp on without drawing the field)
      const wv = clamp01(state.waves) * on;
      rayMat.opacity = wv * 0.38;
      for (const r of rays) {
        r.tube.visible = wv > 0.01;
        for (const p of r.packets) {
          const s = (((u * 3 + p.off) % 1) + 1) % 1;
          r.carrier.getPointAt(s, p.mesh.position);
          p.mesh.material.opacity = wv * clamp01(win(s, 0, 0.06) * (1 - win(s, 0.9, 1)));
          p.mesh.visible = wv > 0.01;
        }
      }
      // hot spots breathe 5 times a lap (odd — see the motion-gate note)
      const breathe = 0.5 + 0.5 * Math.sin(u * 5 * TAU);
      spotMat.puff(wv * (0.45 + 0.5 * breathe));
      for (const s of spots) s.visible = wv > 0.01;

      // fries: glow from inside, brighter when they pass through a hot spot
      const heat = clamp01(state.mwHeat);
      const wet = clamp01(state.mwWet);
      const showFries = state.dish < 0.5;
      friesGroup.visible = showFries;
      soupGroup.visible = !showFries;
      for (const f of fries) {
        f.getWorldPosition(tmpW);
        g.worldToLocal(tmpW);
        let near = 0;
        for (const s of spots) {
          const dx = tmpW.x - s.position.x;
          const dz = tmpW.z - s.position.z;
          near = Math.max(near, Math.exp(-(dx * dx + dz * dz) / 0.012));
        }
        f.material.emissiveIntensity = heat * (0.22 + 0.55 * near * wv * (0.6 + 0.4 * breathe));
        f.material.color.copy(RAW).lerp(SOGGY, wet);
        f.material.roughness = 0.78 - 0.5 * wet;
        f.material.clearcoat = wet * 0.9;
      }
      // steam: 2 rises per lap per puff, staggered unevenly
      const st = heat;
      for (const p of steam) {
        const s = (u * 2 + p.off) % 1;
        p.mesh.position.set(p.x + Math.sin(s * 3 + p.off * 9) * 0.05, DISH_Y + 0.08 + s * 0.38, p.z);
        p.mesh.scale.setScalar(0.6 + s * 0.8);
        p.mesh.material.puff(st * 0.13 * win(s, 0, 0.2) * (1 - win(s, 0.55, 1)));
        p.mesh.visible = st > 0.01;
      }
      coolFan.rotation.z = state.afFan;
    }

    return { pose, parts: { turntable, magnetron: mag, fry: fries[0], door } };
  })();

  // ============================================================================
  //  AIR FRYER
  // ============================================================================
  const af = (() => {
    const g = new THREE.Group();
    g.position.x = AF_X;
    group.add(g);

    const bodyMat = materials.polymer(0x2a2d33);
    const drawerMat = materials.polymer(0x2a2d33);
    const trimMat = materials.polymer(0x111316);
    const handleMat = materials.polymer(0x3b4048);
    const panMat = new THREE.MeshPhysicalMaterial({
      color: 0x2a2c31,
      metalness: 0.12,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    const basketMat = new THREE.MeshPhysicalMaterial({
      color: 0x8a919a,
      metalness: 0.5,
      roughness: 0.8,
      side: THREE.DoubleSide,
      alphaMap: perforationMap(16, 5, 0.17),
      alphaTest: 0.5,
    });
    const basketFloorMat = new THREE.MeshPhysicalMaterial({
      color: 0x8a919a,
      metalness: 0.5,
      roughness: 0.8,
      side: THREE.DoubleSide,
    });
    const starMat = new THREE.MeshPhysicalMaterial({ color: 0x9aa0a8, metalness: 0.7, roughness: 0.7 });
    const elementMat = new THREE.MeshPhysicalMaterial({
      color: 0x4c4e53,
      metalness: 0.9,
      roughness: 0.45,
      emissive: 0xff4d1a,
      emissiveIntensity: 0,
    });
    const fanMat = new THREE.MeshPhysicalMaterial({ color: 0xc8ced5, metalness: 0.75, roughness: 0.45 });
    const motorMat = materials.polymer(0x202328);

    // --- shell ---------------------------------------------------------------------
    const body = beveledBox(AF_W, AF_H, AF_D, bodyMat, 0.17);
    body.position.set(0, AF_Y0 + AF_H / 2, AF_CZ);
    g.add(body);
    shellSoft.push(body);

    const recess = beveledBox(AF_W * 0.95, DRAWER_TOP - AF_Y0 - 0.08, 0.03, materials.rubber(0x0a0b0d), 0.012);
    recess.position.set(0, (AF_Y0 + DRAWER_TOP) / 2, FRONT_Z - 0.004);
    g.add(recess);
    shellHide.push(recess);
    const drawerFront = beveledBox(AF_W * 0.92, DRAWER_TOP - AF_Y0 - 0.14, 0.07, drawerMat, 0.045);
    drawerFront.position.set(0, (AF_Y0 + DRAWER_TOP) / 2, FRONT_Z + 0.02);
    // drawer = front, handle, pan, basket, fries; the head stays in the body
    const drawer = new THREE.Group();
    g.add(drawer);
    drawer.add(drawerFront);
    shellSoft.push(drawerFront);
    const handle = beveledBox(AF_W * 0.4, 0.13, 0.12, handleMat, 0.04);
    handle.position.set(0, DRAWER_TOP - 0.2, FRONT_Z + 0.1);
    drawer.add(handle);
    shellHide.push(handle);

    const panelY = AF_Y1 - 0.3;
    const panel = beveledBox(AF_W * 0.78, 0.32, 0.04, trimMat, 0.02);
    panel.position.set(0, panelY, FRONT_Z - 0.005);
    g.add(panel);
    shellHide.push(panel);
    const display = screenMesh('200°C', '#ff9a5e', 0.48, 0.18);
    display.position.set(0, panelY + 0.02, FRONT_Z + 0.017);
    g.add(display);
    shellHide.push(display);
    for (let i = 0; i < 4; i++) {
      const b = disc(0.026, 0.008, materials.rubber(0x2b2f36), 20);
      b.rotation.x = Math.PI / 2;
      b.position.set(-0.27 + i * 0.18, panelY - 0.115, FRONT_Z + 0.017);
      g.add(b);
      shellHide.push(b);
    }
    for (const [fx, fz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const foot = disc(0.06, 0.04, materials.rubber(0x15171a), 20);
      foot.position.set(fx * (AF_W / 2 - 0.2), 0.02, AF_CZ + fz * (AF_D / 2 - 0.2));
      g.add(foot);
    }

    // --- pan + star deflector (sectioned toward the camera) -------------------------
    const pan = new THREE.Group();
    pan.position.z = PAN_Z;
    drawer.add(pan);
    // the head (element, fan, motor) is fixed in the body above the drawer
    const head = new THREE.Group();
    head.position.z = PAN_Z;
    g.add(head);
    const panWall = new THREE.Mesh(
      new THREE.CylinderGeometry(PAN_R, PAN_R * 0.97, PAN_TOP - PAN_FLOOR, 64, 1, true, GAP / 2, TAU - GAP),
      panMat,
    );
    panWall.position.y = (PAN_FLOOR + PAN_TOP) / 2;
    pan.add(panWall);
    const panFloor = new THREE.Mesh(new THREE.CylinderGeometry(PAN_R * 0.97, PAN_R * 0.95, 0.04, 64), panMat);
    panFloor.position.y = PAN_FLOOR - 0.02;
    pan.add(panFloor);
    const rimGeo = new THREE.TorusGeometry(PAN_R - 0.01, 0.022, 10, 64, TAU - GAP);
    rimGeo.rotateX(Math.PI / 2);
    rimGeo.rotateY(-(Math.PI / 2 + GAP / 2));
    const panRim = new THREE.Mesh(rimGeo, panMat);
    panRim.position.y = PAN_TOP;
    pan.add(panRim);
    const starShape = new THREE.Shape();
    for (let si = 0; si < 10; si++) {
      const sr = si % 2 === 0 ? 0.42 : 0.2;
      const sa = (si / 10) * TAU;
      if (si === 0) starShape.moveTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
      else starShape.lineTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
    }
    starShape.closePath();
    const star = new THREE.Mesh(
      new THREE.ExtrudeGeometry(starShape, {
        depth: 0.025,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.012,
        bevelSegments: 2,
      }),
      starMat,
    );
    star.rotation.x = -Math.PI / 2;
    star.position.y = PAN_FLOOR + 0.002;
    pan.add(star);

    // --- basket: perforated floor + perforated, sectioned wall -----------------------
    const floorShape = new THREE.Shape();
    floorShape.absarc(0, 0, BASKET_R, 0, TAU, false);
    for (let ix = -5; ix <= 5; ix++) {
      for (let iz = -5; iz <= 5; iz++) {
        const hx = ix * 0.1 + (Math.abs(iz) % 2 ? 0.05 : 0);
        const hz = iz * 0.087;
        if (Math.hypot(hx, hz) > BASKET_R - 0.07) continue;
        const hole = new THREE.Path();
        hole.absarc(hx, hz, 0.028, 0, TAU, true);
        floorShape.holes.push(hole);
      }
    }
    const basketFloor = new THREE.Mesh(
      new THREE.ExtrudeGeometry(floorShape, { depth: 0.018, bevelEnabled: false, curveSegments: 12 }),
      basketFloorMat,
    );
    basketFloor.rotation.x = -Math.PI / 2;
    basketFloor.position.y = BASKET_FLOOR;
    pan.add(basketFloor);
    const basketWall = new THREE.Mesh(
      new THREE.CylinderGeometry(BASKET_R, BASKET_R * 0.97, BASKET_TOP - BASKET_FLOOR, 64, 1, true, GAP / 2, TAU - GAP),
      basketMat,
    );
    basketWall.position.y = (BASKET_FLOOR + BASKET_TOP) / 2;
    pan.add(basketWall);
    const bRimGeo = new THREE.TorusGeometry(BASKET_R, 0.014, 8, 64, TAU - GAP);
    bRimGeo.rotateX(Math.PI / 2);
    bRimGeo.rotateY(-(Math.PI / 2 + GAP / 2));
    const basketRim = new THREE.Mesh(bRimGeo, basketFloorMat);
    basketRim.position.y = BASKET_TOP;
    pan.add(basketRim);

    // the 120 deg wedges the cutaway removes — shown only while the shell is
    // solid, so the sealed fryer holds a whole pan (orbiting can see inside)
    const wedges = [];
    const panWedge = new THREE.Mesh(
      new THREE.CylinderGeometry(PAN_R, PAN_R * 0.97, PAN_TOP - PAN_FLOOR, 24, 1, true, -GAP / 2, GAP),
      panMat,
    );
    panWedge.position.y = (PAN_FLOOR + PAN_TOP) / 2;
    const wedgeBasketMat = basketMat.clone();
    wedgeBasketMat.alphaMap = perforationMap(5, 5, 0.17);
    const basketWedge = new THREE.Mesh(
      new THREE.CylinderGeometry(BASKET_R, BASKET_R * 0.97, BASKET_TOP - BASKET_FLOOR, 24, 1, true, -GAP / 2, GAP),
      wedgeBasketMat,
    );
    basketWedge.position.y = (BASKET_FLOOR + BASKET_TOP) / 2;
    const panRimW = new THREE.TorusGeometry(PAN_R - 0.01, 0.022, 10, 24, GAP);
    panRimW.rotateX(Math.PI / 2);
    panRimW.rotateY(-(Math.PI / 2 - GAP / 2));
    const panRimWedge = new THREE.Mesh(panRimW, panMat);
    panRimWedge.position.y = PAN_TOP;
    const bRimW = new THREE.TorusGeometry(BASKET_R, 0.014, 8, 24, GAP);
    bRimW.rotateX(Math.PI / 2);
    bRimW.rotateY(-(Math.PI / 2 - GAP / 2));
    const basketRimWedge = new THREE.Mesh(bRimW, basketFloorMat);
    basketRimWedge.position.y = BASKET_TOP;
    for (const m of [panWedge, basketWedge, panRimWedge, basketRimWedge]) {
      pan.add(m);
      wedges.push(m);
    }

    // fries: a single loose layer and a few on top
    const fries = [];
    const friesGroup = new THREE.Group();
    pan.add(friesGroup);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshPhysicalMaterial({ color: RAW.clone(), metalness: 0, roughness: 0.8 });
      const f = new THREE.Mesh(fryRounded, mat);
      const layer = i < 10 ? 0 : 1;
      const ang = rnd() * TAU;
      const rr = rnd() * (layer ? 0.18 : 0.3);
      f.position.set(Math.cos(ang) * rr, BASKET_FLOOR + 0.018 + FRY_W / 2 + layer * FRY_W * 0.9, Math.sin(ang) * rr);
      f.rotation.set((rnd() - 0.5) * 0.15, rnd() * Math.PI, (rnd() - 0.5) * 0.2);
      f.castShadow = true;
      friesGroup.add(f);
      fries.push(f);
    }

    // --- the head: spiral element, fan, motor ------------------------------------------
    const elemPts = [];
    const TURNS = 3.25;
    const N = 220;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const a = u * TURNS * TAU;
      const r = 0.11 + 0.36 * u;
      elemPts.push([Math.sin(a) * r, ELEM_Y, Math.cos(a) * r]);
    }
    // the outer end turns up to its terminal
    const last = elemPts[elemPts.length - 1];
    elemPts.push([last[0] * 1.02, ELEM_Y + 0.08, last[2] * 1.02]);
    elemPts.push([last[0] * 1.03, ELEM_Y + 0.22, last[2] * 1.03]);
    const element = tubeAlong(elemPts, 0.022, elementMat, { tubularSegments: 420, radialSegments: 10 });
    head.add(element);

    const fan = new THREE.Group();
    fan.position.y = FAN_Y;
    head.add(fan);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.06, 24), fanMat);
    fan.add(hub);
    for (let i = 0; i < 7; i++) {
      const blade = beveledBox(0.23, 0.012, 0.1, fanMat, 0.005);
      blade.geometry.translate(0.16, 0, 0);
      const holder = new THREE.Group();
      holder.rotation.y = (i / 7) * TAU;
      blade.rotation.x = 0.5;
      holder.add(blade);
      fan.add(holder);
    }
    const shaft = rod(0.018, 0.16, fanMat, 12);
    shaft.position.y = FAN_Y;
    head.add(shaft);
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.18, 32), motorMat);
    motor.position.y = FAN_Y + 0.2;
    motor.castShadow = true;
    head.add(motor);
    const motorCap = disc(0.155, 0.02, materials.aluminum(0x8f959c), 32);
    motorCap.position.y = FAN_Y + 0.3;
    head.add(motorCap);

    // --- the hot-air loop -----------------------------------------------------------------
    // Seven circuits in planes fanned across the open wedge: out from the fan,
    // down the gap between basket and pan, in along the pan floor, turned up by
    // the star, through the basket floor, past the fries, back to the fan.
    const loops = [];
    const dotMat = fadeGlow(HOT_AIR, 2.0);
    const dotGeo = new THREE.SphereGeometry(0.03, 10, 8);
    const pathMat = fadeGlow(HOT_AIR, 1.2);
    const az = [-62, -42, -21, 0, 21, 42, 62].map((d) => (d * Math.PI) / 180);
    az.forEach((phi, li) => {
      const rIn = 0.1 + 0.2 * ((li * 0.37) % 1);
      const prof = [
        [0.08, FAN_Y - 0.02],
        [0.3, FAN_Y - 0.03],
        [0.5, FAN_Y - 0.1],
        [0.55, BASKET_TOP + 0.02],
        [0.555, 0.6],
        [0.55, 0.3],
        [0.44, 0.19],
        [rIn + 0.08, 0.18],
        [rIn, 0.3],
        [rIn * 0.9, 0.55],
        [rIn * 0.7, 0.85],
        [0.1, ELEM_Y - 0.05],
      ];
      const pts = prof.map(([r, y]) => new THREE.Vector3(Math.sin(phi) * r, y, Math.cos(phi) * r));
      const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
      // a faint trace of the whole circuit, so the loop SHAPE reads, not just dots
      const trace = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.006, 5, true), pathMat);
      head.add(trace);
      const dots = [];
      for (let k = 0; k < 5; k++) {
        const d = new THREE.Mesh(dotGeo, dotMat);
        head.add(d);
        dots.push({ mesh: d, off: k * 0.193 + li * 0.071 });
      }
      loops.push({ curve, dots, trace });
    });

    // --- callouts ----------------------------------------------------------------------------
    labels.add('exterior', g, 'Drawer: pan + basket', [AF_W * 0.3, DRAWER_TOP - 0.35, FRONT_Z + 0.06], -30, 60);
    labels.add('exterior', g, 'Set to 200 °C', [0.2, panelY + 0.02, FRONT_Z + 0.02], 40, 56);
    labels.add('inside', head, 'Fan over a ~1,500 W coil', [0.33, ELEM_Y, 0.33], 80, 66);
    labels.add('inside', pan, 'Perforated basket', [0.42, 0.42, 0.26], -96, 118);
    labels.add('inside', pan, 'Air deflector', [0.12, PAN_FLOOR + 0.03, 0.35], -100, 52);
    labels.add('air', head, 'Coil heats air to ~200 °C', [0.33, ELEM_Y, 0.33], 80, 66);
    labels.add('air', pan, 'Fan throws it down the sides', [0.47, 0.62, 0.27], -94, 128);
    labels.add('air', pan, 'Back up through the floor', [0.05, 0.42, 0.25], -104, 62);
    labels.add('buy', g, 'Buy for: fries, wings, crisp', [0, AF_Y1 + 0.05, AF_CZ + 0.4], 70, 56);
    

    function pose(state) {
      const on = clamp01(state.afOn);
      const rv = clamp01(state.reveal);
      for (const w of wedges) w.visible = rv < 0.5;
      fan.rotation.y = state.afFan;
      // a faint warm tint on the idle coil when revealed, so it is findable
      elementMat.emissiveIntensity = Math.max(on * 1.6, rv * 0.35);
      elementMat.color.setHex(on > 0.5 ? 0x3a2a24 : 0x4c4e53);
      dotMat.opacity = on * 0.95;
      pathMat.opacity = on * 0.22;
      const u = state.flowT;
      for (const l of loops) {
        l.trace.visible = on > 0.01;
        for (const d of l.dots) {
          const s = (u * 3 + d.off) % 1;
          l.curve.getPointAt(s, d.mesh.position);
          d.mesh.visible = on > 0.01;
        }
      }
      const b = clamp01(state.afBrown);
      for (const f of fries) {
        f.material.color.copy(RAW).lerp(CRISP, b);
        f.material.roughness = 0.8 + 0.12 * b;
      }
    }
    return { pose, parts: { fan, element, fry: fries[0], basket: basketWall, drawer } };
  })();

  // ============================================================================
  //  FRY INSERTS — one enlarged fry from each machine, cut open
  // ============================================================================
  const inserts = (() => {
    const root = new THREE.Group();
    group.add(root);
    const SEC = 0.6; // cross-section edge
    const LEN = 1.15;

    function makeFry(kind, x) {
      const g = new THREE.Group();
      g.position.set(x, INS_Y, INS_Z);
      g.rotation.set(0.3, -0.55, 0);
      root.add(g);
      const sideMat =
        kind === 'mw'
          ? new THREE.MeshPhysicalMaterial({
              color: 0xe0c27c,
              metalness: 0,
              roughness: 0.25,
              clearcoat: 1,
              clearcoatRoughness: 0.08,
              emissive: HEAT,
              emissiveIntensity: 0,
            })
          : new THREE.MeshPhysicalMaterial({
              color: 0xb06a26,
              metalness: 0,
              roughness: 0.9,
              emissive: HEAT,
              emissiveIntensity: 0,
            });
      const body = beveledBox(SEC, SEC, LEN, sideMat, 0.06);
      g.add(body);
      const { map, emissiveMap } = cutFaceMaps(kind);
      const faceMat = new THREE.MeshPhysicalMaterial({
        map,
        color: 0xa8a8a8, // dims the potato so the heat map, not the lighting, sets the colour
        emissive: 0xffffff,
        emissiveMap,
        emissiveIntensity: 0,
        roughness: kind === 'mw' ? 0.4 : 0.8,
        metalness: 0,
      });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(SEC - 0.02, SEC - 0.02), faceMat);
      face.position.z = LEN / 2 + 0.002;
      g.add(face);
      return { g, sideMat, faceMat };
    }

    const mwFry = makeFry('mw', MW_X - 0.05);
    const afFry = makeFry('af', AF_X - 0.05);

    // microwave fry: water molecules flipping in the field, all through the
    // section; beads of water on the skin; steam leaving it
    const molecules = [];
    const oMat = new THREE.MeshPhysicalMaterial({ color: 0xe0483a, roughness: 0.35, metalness: 0 });
    const hMat = new THREE.MeshPhysicalMaterial({ color: 0xf4f6f8, roughness: 0.35, metalness: 0 });
    const oGeo = new THREE.SphereGeometry(0.03, 16, 12);
    const hGeo = new THREE.SphereGeometry(0.019, 12, 10);
    const molSpots = [
      [-0.15, 0.14], [0.02, 0.16], [0.16, 0.12], [-0.12, -0.01], [0.05, 0.02],
      [0.17, -0.04], [-0.16, -0.16], [-0.01, -0.13], [0.14, -0.17],
    ];
    molSpots.forEach(([mx, my], i) => {
      const m = new THREE.Group();
      m.position.set(mx * 1.2, my * 1.2, LEN / 2 + 0.045);
      const o = new THREE.Mesh(oGeo, oMat);
      m.add(o);
      for (const s of [-1, 1]) {
        const h = new THREE.Mesh(hGeo, hMat);
        const a = -Math.PI / 2 + s * 0.91; // 104.5 deg H-O-H
        h.position.set(Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0);
        m.add(h);
      }
      mwFry.g.add(m);
      molecules.push({ m, off: i * 0.137 });
    });
    const beadMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff1ff,
      roughness: 0.05,
      metalness: 0,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      clearcoat: 1,
    });
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.018 + rnd() * 0.012, 12, 8), beadMat);
      b.scale.y = 0.6;
      b.position.set((rnd() - 0.5) * 0.48, SEC / 2 + 0.004, (rnd() - 0.5) * 0.95);
      mwFry.g.add(b);
    }
    const mwSteam = [];
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), puffMaterial(0xf2f6fa));
      mwFry.g.add(p);
      mwSteam.push({ mesh: p, off: i * 0.27, x: (rnd() - 0.5) * 0.3, z: (rnd() - 0.5) * 0.7 });
    }

    // air-fryer fry: hot-air streaks sweeping the skin, carrying vapour off
    const streaks = [];
    const streakMat = fadeGlow(HOT_AIR, 2.0);
    const streakGeo = new THREE.CapsuleGeometry(0.008, 0.34, 4, 8);
    streakGeo.rotateX(Math.PI / 2);
    const E = SEC / 2 + 0.06; // just off the skin
    const lanes = [
      [-0.17, E], [0.05, E + 0.02], [0.22, E], [E, 0.17], [E + 0.02, -0.06], [E, -0.24], [-E, 0.14],
    ];
    lanes.forEach(([lx, ly], i) => {
      const s = new THREE.Mesh(streakGeo, streakMat);
      afFry.g.add(s);
      streaks.push({ mesh: s, x: lx, y: ly, off: i * 0.311 });
    });

    // callouts — anchored ON the inserts
    labels.add('fry', mwFry.g, 'Skin stuck near 100 °C: wet', [0.0, SEC / 2, -0.1], 84, 74);
    labels.add('fry', mwFry.g, 'Hot all the way through', [0.0, -0.05, LEN / 2], -78, 64);
    labels.add('fry', afFry.g, 'Crust passes 140 °C: browns', [0.0, SEC / 2, 0.0], 100, 40);
    labels.add('fry', afFry.g, 'Core warms last', [0.0, -0.02, LEN / 2], -100, 92);

    function pose(state) {
      const vis = clamp01(state.insert);
      const shown = vis > 0.01;
      if (root.visible !== shown) setNoOcclude(root, !shown);
      root.visible = shown;
      const u = state.flowT;
      // gentle bob, whole cycles
      mwFry.g.position.y = INS_Y + Math.sin(u * TAU) * 0.02;
      afFry.g.position.y = INS_Y + Math.sin(u * TAU + 1.3) * 0.02;
      const glow = vis * (0.9 + 0.1 * Math.sin(u * 3 * TAU));
      mwFry.faceMat.emissiveIntensity = glow * 1.7;
      afFry.faceMat.emissiveIntensity = glow * 1.7;
      mwFry.sideMat.emissiveIntensity = vis * 0.18;
      afFry.sideMat.emissiveIntensity = vis * 0.12;
      for (const mo of molecules) {
        mo.m.rotation.z = 0.95 * Math.sin((u * 9 + mo.off) * TAU);
      }
      for (const p of mwSteam) {
        const s = (u * 2 + p.off) % 1;
        p.mesh.position.set(p.x + Math.sin(s * 4 + p.off * 7) * 0.04, SEC / 2 + 0.05 + s * 0.6, p.z);
        p.mesh.scale.setScalar(0.5 + s * 1.2);
        p.mesh.material.puff(vis * 0.15 * win(s, 0, 0.2) * (1 - win(s, 0.5, 1)));
      }
      streakMat.opacity = vis * 0.6;
      for (const sk of streaks) {
        const s = (u * 5 + sk.off) % 1;
        sk.mesh.position.set(sk.x, sk.y, -0.95 + s * 1.9);
        sk.mesh.scale.setScalar(clamp01(win(s, 0, 0.15) * (1 - win(s, 0.8, 1))) * 0.9 + 0.1);
      }
    }
    return { pose, parts: { mw: mwFry.g, af: afFry.g } };
  })();

  // ============================================================================
  //  SERVING PROPS (finale) — a steaming bowl of soup in front of the microwave,
  //  a plate of crisp golden fries in front of the air fryer
  // ============================================================================
  const serve = (() => {
    const root = new THREE.Group();
    group.add(root);
    const ceramic = new THREE.MeshPhysicalMaterial({
      color: 0xf4f2ec,
      metalness: 0,
      roughness: 0.32,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
    });
    const SZ = FRONT_Z + 0.62;
    // soup bowl
    const bowl = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          [0, 0.0],
          [0.13, 0.0],
          [0.15, 0.02],
          [0.27, 0.15],
          [0.3, 0.24],
          [0.285, 0.245],
          [0.255, 0.17],
          [0.15, 0.06],
          [0, 0.055],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        64,
      ),
      ceramic,
    );
    bowl.castShadow = true;
    bowl.position.set(MW_X - 0.25, 0.0, SZ);
    root.add(bowl);
    const soupTop = new THREE.Mesh(
      new THREE.CircleGeometry(0.262, 48),
      new THREE.MeshPhysicalMaterial({ color: 0xc4532a, roughness: 0.28, metalness: 0, clearcoat: 0.6 }),
    );
    soupTop.rotation.x = -Math.PI / 2;
    soupTop.position.y = 0.2;
    bowl.add(soupTop);
    const steam = [];
    for (let i = 0; i < 3; i++) {
      const pm = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), puffMaterial(0xf2f6fa));
      bowl.add(pm);
      steam.push({ mesh: pm, off: i * 0.33, x: (i - 1) * 0.09 });
    }
    // plate of fries
    const plate = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          [0, 0.008],
          [0.26, 0.008],
          [0.3, 0.02],
          [0.4, 0.045],
          [0.41, 0.05],
          [0.4, 0.054],
          [0.29, 0.03],
          [0, 0.03],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        64,
      ),
      ceramic,
    );
    plate.castShadow = true;
    plate.position.set(AF_X, 0, SZ);
    root.add(plate);
    const crispMat = new THREE.MeshPhysicalMaterial({ color: CRISP.clone(), metalness: 0, roughness: 0.9 });
    for (let i = 0; i < 13; i++) {
      const f = new THREE.Mesh(fryRounded, crispMat);
      const layer = i < 8 ? 0 : i < 12 ? 1 : 2;
      const ang = rnd() * TAU;
      const rr = rnd() * (0.22 - layer * 0.07);
      f.position.set(Math.cos(ang) * rr, 0.03 + FRY_W / 2 + layer * FRY_W * 0.85, Math.sin(ang) * rr);
      f.rotation.set((rnd() - 0.5) * 0.2, rnd() * Math.PI, (rnd() - 0.5) * 0.3);
      f.castShadow = true;
      plate.add(f);
    }

    function pose(state) {
      const v = clamp01(state.serve);
      const shown = v > 0.01;
      if (root.visible !== shown) setNoOcclude(root, !shown);
      root.visible = shown;
      const u = state.flowT;
      for (const p of steam) {
        const s2 = (u * 2 + p.off) % 1;
        p.mesh.position.set(p.x + Math.sin(s2 * 4 + p.off * 7) * 0.03, 0.24 + s2 * 0.5, 0);
        p.mesh.scale.setScalar(0.6 + s2 * 0.9);
        p.mesh.material.puff(v * 0.16 * win(s2, 0, 0.2) * (1 - win(s2, 0.55, 1)));
      }
    }
    return { pose, parts: { bowl, plate } };
  })();

  labels.add('buy', serve.parts.bowl, 'Fastest: ~1–2 min', [0.2, 0.18, 0.1], -40, 44);
  labels.add('buy', serve.parts.plate, 'Crispest: ~4–5 min', [0.25, 0.08, 0.1], -40, 40);

  // ============================================================================
  //  POSE
  // ============================================================================
  const state = {
    reveal: 0,
    mwTurn: 0,
    mwOn: 0,
    waves: 0,
    mwHeat: 0,
    mwWet: 0,
    afFan: 0,
    afOn: 0,
    afBrown: 0,
    flowT: 0,
    insert: 0,
    dish: 0,
    serve: 0,
  };

  for (const m of shellSoft) {
    const mat = m.material;
    if ('clearcoat' in mat && mat.userData.coat === undefined) mat.userData.coat = mat.clearcoat;
  }

  function apply() {
    const r = clamp01(state.reveal);
    mw.pose(state);
    af.pose(state);
    inserts.pose(state);
    serve.pose(state);
    for (const m of shellSoft) {
      const mat = m.material;
      mat.transparent = r > 0.02;
      mat.opacity = 1 - r * 0.9;
      mat.depthWrite = r < 0.4;
      if ('clearcoat' in mat) mat.clearcoat = r > 0.5 ? 0 : mat.userData.coat;
      m.castShadow = r < 0.5;
      m.userData.noOcclude = r >= 0.5; // a ghosted shell must not grey out labels
    }
    for (const m of shellHide) {
      m.visible = r < 0.5;
      setNoOcclude(m, r >= 0.5);
    }
    for (const m of seeThrough) m.userData.noOcclude = true;
  }
  apply();

  return {
    group,
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    setLabels: labels.setLabels,
    parts: {
      turntable: mw.parts.turntable,
      magnetron: mw.parts.magnetron,
      mwFry: mw.parts.fry,
      door: mw.parts.door,
      fan: af.parts.fan,
      element: af.parts.element,
      afFry: af.parts.fry,
      basket: af.parts.basket,
      insertMW: inserts.parts.mw,
      insertAF: inserts.parts.af,
    },
  };
}
