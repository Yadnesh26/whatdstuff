import * as THREE from 'three';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, tubeAlong, boltCircle, lathe } from '../../framework/geometry.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// "How a black box works", staged as sets that share the origin (one visible
// per step; the camera flight hides the swap):
//
//   bench    the complete recorder on its mounting tray on the plinth. Reveal
//            HIDES the chassis cover (painted metal can't ghost) to show the
//            interface and power-supply boards and the cable into the CSMU.
//   cut      the crash-survivable memory unit (CSMU) alone on two V-blocks, as
//            a 270° cutaway: paint, steel, six silica bands, three thermal
//            block bands, memory board. Explode slides the layers out along
//            -x; heat drives the impact + fire test.
//   aircraft a ghosted twinjet: sensors -> FDAU -> cable -> recorders in the
//            tail behind the rear pressure bulkhead; four CVR audio lanes.
//   loop     a dial of 48 memory blocks turning under a fixed write head.
//   sea      the recorder on silt, beacon pinging.
//
// Reference (story.js has the sources): 1/2 ATR short FDR 12.6 x 5.0 x 5.5 in,
// <=4.8 kg; CSMU = stainless shell, ~1 in dry-silica insulation, thermal
// (phase-change) block, flash memory board; ED-112A 3,400 g / 6.5 ms,
// 1,100 °C / 60 min; ULB 37.5 kHz, 1 ping/s, >=90 days, 6,096 m.
//
// Scale: 1 unit = 5 in. Chassis 2.52 x 0.45 x 1.0 (L x H x W); the CSMU
// (R 0.36, length 1.35) sits on top, so the whole unit stands 1.17 tall —
// ratio L:H ≈ 2.2:1 like the real 12.6:5.5. ULB Ø0.24 x 0.7 (DK120 ≈ Ø1.3 x
// 3.9 in, a touch fat so it reads). CSMU layers (radius): paint 0.36-0.35,
// steel 0.35-0.325, silica 0.325-0.175 (≈0.75 in), thermal 0.175-0.115,
// cavity with the memory board.
//
// Loops (setPhase(u), u 0->1 per lap), every motion a whole cycle per lap:
//  - word tiles: s_i = (i + K u)/N mod 1, integer K -> identical field at wrap
//  - audio lanes: bar heights are sin() of (s*k - u*m) with integer m
//  - loop dial: turns K whole block pitches per lap (blocks are identical)
//  - explode / impact / fire: return to the u=0 pose before u=1
//  - pings: 4 per lap, each shell's age is (u - k/4) mod 1

const PLINTH_H = 0.26;
const ORANGE = 0xff5a12;
const X_AXIS = new THREE.Vector3(1, 0, 0);

// unit (chassis) dimensions
const CH_L = 2.52;
const CH_W = 1.0;
const CH_H = 0.45;
// CSMU
const CS_R = 0.36;
const CS_LEN = 1.35;
const CS_X = 0.2;
const CS_Y = CH_H + CS_R;
// beacon
const ULB_R = 0.12;
const ULB_X = -0.89;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// The GTAO normal prepass draws every mesh with an override material;
// transparent shells would write normals and darken what is behind them.
function skipTransparentInPrepass(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.onBeforeRender = function (r, sc, c, geo) {
      if (!sc.overrideMaterial || !this.material.transparent) return;
      this.userData.savedRange = [geo.drawRange.start, geo.drawRange.count];
      geo.setDrawRange(0, 0);
    };
    o.onAfterRender = function (r, sc, c, geo) {
      const d = this.userData.savedRange;
      if (!d) return;
      geo.setDrawRange(d[0], d[1]);
      this.userData.savedRange = null;
    };
  });
}

// Hidden sets must never occlude labels (label-layout only checks the mesh's
// OWN visible flag, not its ancestors').
function showSet(group, on) {
  group.visible = on;
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.alwaysNoOcclude === undefined) o.userData.alwaysNoOcclude = !!o.userData.noOcclude;
    o.userData.noOcclude = !on || o.userData.alwaysNoOcclude;
  });
}

function noOcclude(o) {
  o.traverse((m) => {
    if (m.isMesh) m.userData.noOcclude = true;
  });
  return o;
}

// X-ray ghost / sonar shell: view-dependent rim glow, additive.
function fresnelMaterial(color, { base = 0.05, rim = 0.9, power = 2.2, opacity = 1 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uBase: { value: base },
      uRim: { value: rim },
      uPow: { value: power },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uBase; uniform float uRim; uniform float uPow; uniform float uOpacity;
      varying vec3 vN; varying vec3 vV;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPow);
        float a = clamp((uBase + uRim * f) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(uColor * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function orangePaint() {
  const m = materials.paintedMetal(ORANGE);
  m.clearcoat = 0.35; // the default coat streak clips on a big flat panel
  m.clearcoatRoughness = 0.38;
  m.roughness = 0.52;
  return m;
}

function tapeMaterial() {
  // retro-reflective tape: bright, a little glittery, not a mirror
  return new THREE.MeshPhysicalMaterial({ color: 0xd9dde2, metalness: 0.35, roughness: 0.42 });
}

function stencilTexture(lines, w = 1024, h = 160, color = '#141414') {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [text, size, y, weight = 800] of lines) {
    // shrink to fit: stencil fonts vary a lot in width between machines
    let px = size;
    do {
      g.font = `${weight} ${px}px "Arial Black", "Segoe UI", Arial, sans-serif`;
      px -= 2;
    } while (g.measureText(text).width > w * 0.94 && px > 8);
    g.fillText(text, w / 2, y);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function decal(texture, w, h) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({
      map: texture,
      transparent: true,
      roughness: 0.6,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  m.userData.noOcclude = true;
  return m;
}

// Cylinder along X, centred on the origin.
function xCylinder(r, len, mat, seg = 64, rTop = r) {
  const geo = new THREE.CylinderGeometry(rTop, r, len, seg);
  geo.rotateZ(Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// Ring around the X axis.
function xTorus(r, tube, mat, arc = TAU) {
  const geo = new THREE.TorusGeometry(r, tube, 12, 72, arc);
  geo.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

// 270° annular sector extruded along X (centred), the missing quadrant is
// y>0, z>0 — the one facing an above-front-right camera. Shape point at angle
// φ maps to (y, z) = (r sinφ, -r cosφ); kept φ ∈ [π, 2.5π].
function sectorGeo(rOut, rIn, len) {
  const a0 = Math.PI;
  const a1 = Math.PI * 2.5;
  const s = new THREE.Shape();
  s.absarc(0, 0, rOut, a0, a1, false);
  if (rIn > 0) s.absarc(0, 0, rIn, a1, a0, true);
  else s.lineTo(0, 0);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 72 });
  g.translate(0, 0, -len / 2);
  g.rotateY(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function sector(rOut, rIn, len, mat) {
  const m = new THREE.Mesh(sectorGeo(rOut, rIn, len), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// Glowing word tiles riding a curve from s=0 (source) to s=1 (destination).
function tileStream(curve, count, size = 0.045, palette = [0x7fd8ff, 0xa8e6ff, 0x5fc0f0]) {
  const geo = new THREE.BoxGeometry(size * 1.7, size, size);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.userData.noOcclude = true;
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) mesh.setColorAt(i, c.setHex(palette[i % palette.length]));
  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  function update(u, K) {
    for (let i = 0; i < count; i++) {
      const s = (((i + K * u) / count) % 1 + 1) % 1;
      curve.getPointAt(s, _p);
      curve.getTangentAt(s, _t);
      _q.setFromUnitVectors(X_AXIS, _t.normalize());
      const k = Math.min(1, s * 14, (1 - s) * 14);
      _m.compose(_p, _q, _s.setScalar(Math.max(0.0001, k)));
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, update };
}

// ===========================================================================
// bench: tray + unit (chassis, boards, CSMU exterior, beacon) + data cable
function buildBench(labels) {
  const rig = new THREE.Group();
  rig.position.y = PLINTH_H;

  // --- mounting tray -------------------------------------------------------
  const tray = new THREE.Group();
  rig.add(tray);
  const trayMat = materials.aluminum(0x50555d);
  trayMat.roughness = 0.62;
  const trayPlate = beveledBox(2.74, 0.04, 1.12, trayMat, 0.012);
  trayPlate.position.y = 0.02;
  trayPlate.receiveShadow = true;
  tray.add(trayPlate);
  for (const z of [-0.56, 0.56]) {
    const lip = beveledBox(2.74, 0.08, 0.035, trayMat, 0.01);
    lip.position.set(0, 0.06, z);
    tray.add(lip);
  }
  const knurl = materials.darkMetal(0x2b2f35);
  for (const z of [-0.3, 0.3]) {
    const hook = beveledBox(0.08, 0.2, 0.06, trayMat, 0.012);
    hook.position.set(-1.33, 0.12, z);
    tray.add(hook);
    const knob = xCylinder(0.06, 0.1, knurl, 18);
    knob.position.set(-1.42, 0.17, z);
    tray.add(knob);
    const ring = xTorus(0.062, 0.01, knurl);
    ring.position.set(-1.45, 0.17, z);
    tray.add(ring);
  }
  const recept = beveledBox(0.1, 0.3, 0.62, materials.darkMetal(0x2a2d33), 0.02);
  recept.position.set(1.33, 0.19, 0);
  tray.add(recept);

  // --- the unit ------------------------------------------------------------
  const unit = new THREE.Group();
  unit.position.y = 0.04;
  rig.add(unit);

  const paint = orangePaint();
  const coverPaint = orangePaint();
  const bottom = beveledBox(CH_L, 0.03, CH_W, paint, 0.012);
  bottom.position.y = 0.015;
  const frontPanel = beveledBox(0.05, CH_H, CH_W, paint, 0.02);
  frontPanel.position.set(-CH_L / 2 + 0.025, CH_H / 2, 0);
  const rearPanel = beveledBox(0.05, CH_H, CH_W, paint, 0.02);
  rearPanel.position.set(CH_L / 2 - 0.025, CH_H / 2, 0);
  unit.add(bottom, frontPanel, rearPanel);

  const cover = new THREE.Group();
  unit.add(cover);
  const top = beveledBox(CH_L - 0.02, 0.035, CH_W, coverPaint, 0.015);
  top.position.y = CH_H - 0.0175;
  cover.add(top);
  for (const z of [-1, 1]) {
    const side = beveledBox(CH_L - 0.08, CH_H - 0.04, 0.03, coverPaint, 0.012);
    side.position.set(0, CH_H / 2, z * (CH_W / 2 - 0.015));
    cover.add(side);
  }
  // stencil: real recorders carry it in English and French
  const sten = decal(
    stencilTexture([
      ['FLIGHT RECORDER  DO NOT OPEN', 74, 56],
      ['ENREGISTREUR DE VOL  NE PAS OUVRIR', 50, 122, 700],
    ]),
    1.9,
    0.3,
  );
  sten.position.set(-0.05, CH_H * 0.5, CH_W / 2 + 0.002);
  cover.add(sten);
  // reflective stripes on the chassis sides
  const tape = tapeMaterial();
  for (const x of [-1.12, 1.12]) {
    const st = beveledBox(0.09, CH_H - 0.08, CH_W + 0.008, tape, 0.004);
    st.position.set(x, CH_H / 2, 0);
    cover.add(st);
  }

  // front handle
  const steel = materials.brushedSteel(0xbfc5cc);
  steel.roughness = 0.5;
  const fx = -CH_L / 2;
  const handle = tubeAlong(
    [
      [fx, 0.13, -0.32],
      [fx - 0.08, 0.13, -0.3],
      [fx - 0.11, 0.13, -0.15],
      [fx - 0.11, 0.13, 0.15],
      [fx - 0.08, 0.13, 0.3],
      [fx, 0.13, 0.32],
    ],
    0.018,
    steel,
    { tension: 0.3 },
  );
  unit.add(handle);
  // rear connector (ARINC 600 style)
  const conn = beveledBox(0.05, 0.2, 0.5, materials.darkMetal(0x34383f), 0.01);
  conn.position.set(CH_L / 2 + 0.02, 0.2, 0);
  unit.add(conn);
  // name plate on the bare rear deck
  const plate = beveledBox(0.3, 0.008, 0.36, materials.aluminum(0xc9ced4), 0.003);
  plate.position.set(1.05, CH_H + 0.004, 0.1);
  cover.add(plate);

  // structure that stays when the cover comes off
  const beamMat = materials.darkMetal(0x30343a);
  for (const x of [CS_X - 0.42, CS_X + 0.42, ULB_X - 0.17, ULB_X + 0.17]) {
    const beam = beveledBox(0.08, 0.05, CH_W - 0.07, beamMat, 0.01);
    beam.position.set(x, CH_H - 0.06, 0);
    unit.add(beam);
  }

  // --- boards (visible on reveal) -----------------------------------------
  const pcbMat = new THREE.MeshStandardMaterial({ color: 0x1d5a3b, roughness: 0.55, metalness: 0.1 });
  const chipMat = new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.42, metalness: 0.2 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xc9a45a, roughness: 0.35, metalness: 1 });
  const iface = new THREE.Group();
  iface.position.set(0.66, 0.09, 0);
  unit.add(iface);
  const ifPcb = beveledBox(1.0, 0.022, 0.86, pcbMat, 0.005);
  iface.add(ifPcb);
  const fpga = beveledBox(0.2, 0.03, 0.2, chipMat, 0.006);
  fpga.position.set(-0.05, 0.026, 0.14);
  const lid = beveledBox(0.13, 0.008, 0.13, materials.aluminum(0xc0c6cc), 0.003);
  lid.position.set(-0.05, 0.045, 0.14);
  iface.add(fpga, lid);
  const r1 = rng(7);
  for (let i = 0; i < 9; i++) {
    const w = 0.06 + r1() * 0.08;
    const c = beveledBox(w, 0.022, 0.05 + r1() * 0.05, chipMat, 0.004);
    c.position.set(-0.4 + (i % 3) * 0.28 + r1() * 0.05, 0.022, -0.3 + Math.floor(i / 3) * 0.17);
    iface.add(c);
  }
  const hdr = beveledBox(0.06, 0.06, 0.5, chipMat, 0.008);
  hdr.position.set(0.42, 0.04, 0);
  iface.add(hdr);
  for (let i = 0; i < 12; i++) {
    const pin = beveledBox(0.012, 0.012, 0.012, goldMat, 0.002);
    pin.position.set(0.42, 0.075, -0.22 + i * 0.04);
    iface.add(pin);
  }

  const psu = new THREE.Group();
  psu.position.set(-0.62, 0.09, 0);
  unit.add(psu);
  const psPcb = beveledBox(0.95, 0.022, 0.86, pcbMat, 0.005);
  psu.add(psPcb);
  const sleeve = new THREE.MeshStandardMaterial({ color: 0x24366b, roughness: 0.45 });
  const capTop = materials.aluminum(0xc7ccd2);
  for (let i = 0; i < 5; i++) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 24), sleeve);
    cap.position.set(-0.32 + i * 0.13, 0.09, 0.27);
    cap.castShadow = true;
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.006, 24), capTop);
    t.position.set(cap.position.x, 0.172, 0.27);
    psu.add(cap, t);
  }
  const ferrite = beveledBox(0.17, 0.14, 0.13, materials.darkMetal(0x45484d), 0.01);
  ferrite.position.set(0.18, 0.08, -0.12);
  const coilMat = materials.brushedSteel(0xc87a3e);
  coilMat.roughness = 0.45;
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.03, 12, 36), coilMat);
  coil.rotation.y = Math.PI / 2;
  coil.position.set(0.18, 0.08, -0.12);
  psu.add(ferrite, coil);
  const sinkMat = materials.aluminum(0xaab1b8);
  sinkMat.roughness = 0.55;
  for (let i = 0; i < 6; i++) {
    const fin = beveledBox(0.012, 0.13, 0.3, sinkMat, 0.003);
    fin.position.set(-0.3 + i * 0.035, 0.075, -0.2);
    psu.add(fin);
  }

  // data path inside: rear connector -> interface board -> cable -> CSMU
  const innerPath = new THREE.CatmullRomCurve3(
    [
      [1.2, 0.2, 0],
      [0.98, 0.16, 0.12],
      [0.62, 0.15, 0.3],
      [0.4, 0.2, 0.22],
      [0.34, 0.33, 0.1],
      [0.3, CH_H + 0.01, 0],
    ].map((p) => new THREE.Vector3(...p)),
  );
  const ribbon = tubeAlong(
    [
      [0.42, 0.15, 0.24],
      [0.36, 0.3, 0.14],
      [0.31, 0.43, 0.03],
    ],
    0.014,
    materials.polymer(0x8c8f96),
  );
  unit.add(ribbon);
  const innerTiles = tileStream(innerPath, 14, 0.035);
  unit.add(innerTiles.mesh);

  // --- CSMU exterior --------------------------------------------------------
  const csmu = new THREE.Group();
  csmu.position.set(CS_X, CS_Y, 0);
  unit.add(csmu);
  const csPaint = orangePaint();
  csmu.add(xCylinder(CS_R, CS_LEN, csPaint, 96));
  for (const x of [-0.5, 0.5]) {
    const rib = xTorus(CS_R + 0.004, 0.02, csPaint);
    rib.position.x = x;
    csmu.add(rib);
  }
  for (const x of [-0.24, 0.24]) {
    const band = xCylinder(CS_R + 0.004, 0.1, tape, 96);
    band.position.x = x;
    csmu.add(band);
  }
  const bolts = materials.brushedSteel(0xc8cdd3);
  bolts.roughness = 0.45;
  for (const dir of [-1, 1]) {
    const cap = xCylinder(CS_R - 0.03, 0.05, csPaint, 72);
    cap.position.x = dir * (CS_LEN / 2 + 0.02);
    csmu.add(cap);
    const bc = boltCircle(8, CS_R - 0.08, 0.022, bolts, 0.02);
    bc.rotation.z = dir < 0 ? Math.PI / 2 : -Math.PI / 2;
    bc.position.x = dir * (CS_LEN / 2 + 0.05);
    csmu.add(bc);
  }
  // hold-down straps over the top
  const strapMat = materials.darkMetal(0x2f3339);
  for (const x of [-0.42, 0.42]) {
    const strap = xTorus(CS_R + 0.016, 0.018, strapMat, Math.PI);
    strap.position.x = x;
    csmu.add(strap);
    for (const z of [-1, 1]) {
      const foot = beveledBox(0.08, 0.04, 0.08, strapMat, 0.01);
      foot.position.set(x, -CS_R + 0.02, z * (CS_R + 0.03));
      csmu.add(foot);
    }
  }
  // memory-unit stencil on the cylinder (a strip on the camera side)
  // a flat strip on the cylinder's +z tangent: at 0.065 tall it sits within
  // ~2 mm of the curved skin, between the two tape bands
  const csSten = decal(stencilTexture([['FLIGHT RECORDER', 120, 80]], 1024, 160), 0.36, 0.06);
  csSten.position.set(0, 0, CS_R + 0.004);
  csmu.add(csSten);

  // --- underwater locator beacon ---------------------------------------------
  const ulb = new THREE.Group();
  ulb.position.set(ULB_X, CS_Y, 0);
  unit.add(ulb);
  const ulbBody = materials.aluminum(0xc8ccd1);
  ulbBody.roughness = 0.5;
  ulb.add(xCylinder(ULB_R, 0.56, ulbBody, 48));
  const blackCap = materials.polymer(0x1b1d21);
  const nose = lathe(
    [
      [0, -0.36],
      [0.05, -0.355],
      [0.095, -0.335],
      [ULB_R, -0.3],
      [ULB_R, -0.28],
    ],
    blackCap,
    48,
  );
  nose.rotation.z = -Math.PI / 2; // lathe axis y -> x, so the dome faces -x
  ulb.add(nose);
  const tail = xCylinder(ULB_R - 0.01, 0.05, blackCap, 48);
  tail.position.x = 0.305;
  ulb.add(tail);
  const ulbBand = xCylinder(ULB_R + 0.003, 0.05, materials.polymer(0xe8c547), 48);
  ulbBand.position.x = -0.18;
  ulb.add(ulbBand);
  const mountPlate = xCylinder(0.16, 0.03, materials.darkMetal(0x2f3339), 36);
  mountPlate.position.x = 0.345;
  ulb.add(mountPlate);
  const tip = new THREE.Object3D();
  tip.position.x = -0.36;
  ulb.add(tip);
  const tipGlowMat = new THREE.MeshBasicMaterial({ color: 0x7fe0ff, transparent: true, opacity: 0 });
  const tipGlow = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), tipGlowMat);
  tipGlow.position.x = -0.365;
  tipGlow.userData.noOcclude = true;
  ulb.add(tipGlow);
  for (const dx of [-0.17, 0.17]) {
    const clamp = xTorus(ULB_R + 0.014, 0.016, strapMat);
    clamp.position.x = dx;
    ulb.add(clamp);
    const post = beveledBox(0.05, CS_Y - ULB_R - (CH_H - 0.06), 0.05, strapMat, 0.008);
    post.position.set(dx, -(ULB_R + (CS_Y - ULB_R - (CH_H - 0.06)) / 2), 0);
    ulb.add(post);
  }

  // --- data cable in from the aircraft ----------------------------------------
  const cablePts = [
    [4.8, -PLINTH_H + 0.025, 1.1],
    [3.2, -PLINTH_H + 0.025, 0.55],
    [2.2, -PLINTH_H + 0.03, 0.12],
    [1.93, -0.16, 0.0],
    [1.86, -0.02, 0],
    [1.68, 0.03, 0],
    [1.5, 0.1, 0],
    [1.39, 0.19, 0],
  ];
  const cable = tubeAlong(cablePts, 0.026, materials.rubber(0x1d1f23), { tubularSegments: 140 });
  rig.add(cable);
  const cableTiles = tileStream(cable.userData.curve, 46, 0.05);
  rig.add(cableTiles.mesh);

  // --- labels -------------------------------------------------------------
  labels.add('exterior', csmu, 'Crash-survivable memory unit', [0.1, CS_R, 0], 70, 60);
  labels.add('exterior', ulb, 'Underwater locator beacon', [-0.1, ULB_R, 0], 92, 84);
  labels.add('exterior', unit, 'Electronics chassis', [0.55, 0.12, CH_W / 2], -40, 54);
  labels.add('exterior', csmu, 'Reflective stripes', [0.24, -0.1, CS_R], 20, 70);
  labels.add('exterior', tray, 'Mounting tray', [-1.2, 0.06, 0.56], -75, 50);

  labels.add('internal', iface, 'Interface board', [0.1, 0.03, 0.3], -30, 56);
  labels.add('internal', psu, 'Power supply', [-0.2, 0.17, 0.27], 95, 64);
  labels.add('internal', csmu, 'Crash-survivable memory unit', [0.2, CS_R, 0], 60, 56);
  labels.add('internal', unit, 'One cable into the armour', [0.36, 0.3, 0.12], 20, 70);

  labels.add('sea', tip, 'Beacon · 37.5 kHz, one ping a second', [0, 0.05, 0], 65, 80);
  labels.add('sea', csmu, 'Memory unit', [0.1, CS_R, 0], 55, 50);

  function setReveal(r) {
    cover.visible = r < 0.5;
    showSet(cover, r < 0.5);
    for (const g of [iface, psu]) g.visible = r >= 0.5;
    ribbon.visible = r >= 0.5;
    innerTiles.mesh.visible = r >= 0.5;
  }

  const benchPose = { rig: rig.position.clone(), unitPos: unit.position.clone() };

  return {
    rig,
    tray,
    unit,
    csmu,
    ulb,
    tip,
    tipGlowMat,
    cable,
    cableTiles,
    innerTiles,
    setReveal,
    setSeaPose(on) {
      if (on) {
        rig.position.set(0.15, 0.02, 0.1);
        unit.position.set(0, 0, 0);
        unit.rotation.set(-0.08, 0.5, 0.06);
      } else {
        rig.position.copy(benchPose.rig);
        unit.position.copy(benchPose.unitPos);
        unit.rotation.set(0, 0, 0);
      }
      tray.visible = !on;
      showSet(tray, !on);
      cable.visible = !on;
      cableTiles.mesh.visible = !on;
    },
  };
}

// ===========================================================================
// cut: the CSMU alone as a stepped 270° cutaway, on two V-blocks
function buildCut(labels) {
  const group = new THREE.Group();
  group.position.set(0.5, PLINTH_H + 0.56, 0);

  const blockMat = materials.darkMetal(0x2e3238);
  for (const x of [-0.42, 0.42]) {
    const vb = beveledBox(0.16, 0.2, 0.6, blockMat, 0.02);
    vb.position.set(x, -0.46, 0);
    group.add(vb);
  }

  const body = new THREE.Group(); // jolts on impact
  group.add(body);

  // shell: paint skin + stainless
  const shell = new THREE.Group();
  body.add(shell);
  const paint = orangePaint();
  const paintBase = new THREE.Color(ORANGE);
  const steel = materials.brushedSteel(0x969da5);
  steel.roughness = 0.82; // bead-blasted; keeps the exposed concave inside from mirroring
  steel.emissive = new THREE.Color(0xff5a1e);
  steel.emissiveIntensity = 0;
  shell.add(sector(0.36, 0.35, CS_LEN, paint));
  shell.add(sector(0.35, 0.325, CS_LEN, steel));

  // silica: six bands so the heat front can be drawn
  const silica = new THREE.Group();
  body.add(silica);
  const SIL_BASE = new THREE.Color(0xdcd8cf);
  const silicaMats = [];
  for (let k = 0; k < 6; k++) {
    const rO = 0.325 - k * 0.025;
    const m = new THREE.MeshStandardMaterial({ color: SIL_BASE.clone(), roughness: 0.95, emissive: 0xff4a14, emissiveIntensity: 0 });
    silicaMats.push(m);
    silica.add(sector(rO, rO - 0.025, 1.31, m));
  }

  // thermal block: three bands so the melt front can creep inward
  const thermal = new THREE.Group();
  body.add(thermal);
  const WAX_SOLID = new THREE.Color(0xc9a961); // waxy tan: must read apart from the silica
  const WAX_MELT = new THREE.Color(0xe5871f);
  const thermalMats = [];
  for (let j = 0; j < 3; j++) {
    const rO = 0.175 - j * 0.02;
    const m = new THREE.MeshPhysicalMaterial({
      color: WAX_SOLID.clone(),
      roughness: 0.85,
      clearcoat: 0,
      emissive: 0xff8a1a,
      emissiveIntensity: 0,
    });
    thermalMats.push(m);
    thermal.add(sector(rO, rO - 0.02, 1.27, m));
  }

  // memory board in the central cavity
  const board = new THREE.Group();
  body.add(board);
  const pcb = beveledBox(0.7, 0.018, 0.17, new THREE.MeshStandardMaterial({ color: 0x1d5a3b, roughness: 0.55 }), 0.004);
  pcb.position.y = -0.01;
  board.add(pcb);
  const chipMat = new THREE.MeshStandardMaterial({
    color: 0x17191d,
    roughness: 0.4,
    metalness: 0.2,
    emissive: 0x5fd0ff,
    emissiveIntensity: 0,
  });
  for (let i = 0; i < 4; i++) {
    const c = beveledBox(0.12, 0.022, 0.11, chipMat, 0.004);
    c.position.set(-0.24 + i * 0.16, 0.01, 0);
    board.add(c);
  }
  const edge = beveledBox(0.04, 0.012, 0.15, new THREE.MeshStandardMaterial({ color: 0xc9a45a, metalness: 1, roughness: 0.35 }), 0.003);
  edge.position.set(0.37, -0.01, 0);
  board.add(edge);

  // impact shock rings
  const shockMat = new THREE.MeshBasicMaterial({
    color: 0xcfe6ff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shocks = [-0.35, 0.35].map((x) => {
    const r = xTorus(1, 0.012, shockMat);
    r.position.x = x;
    r.userData.noOcclude = true;
    group.add(r);
    return r;
  });

  // flames licking the shell during the fire test
  const flameGeo = new THREE.ConeGeometry(0.055, 0.62, 12, 1, false);
  flameGeo.translate(0, 0.31, 0);
  const flames = [];
  const fr = rng(11);
  for (let i = 0; i < 22; i++) {
    const m = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0xffc04a : 0xff6a1e,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const f = new THREE.Mesh(flameGeo, m);
    const a = Math.PI * (1.5 + fr() * 0.5); // underneath and up the BACK, never across the cut
    f.position.set(-0.6 + fr() * 1.2, Math.sin(a) * 0.4 - 0.02, -Math.cos(a) * 0.4);
    f.rotation.x = Math.cos(a) * 0.35;
    f.userData = { seed: fr(), base: 0.7 + fr() * 0.6, noOcclude: true };
    group.add(f);
    flames.push(f);
  }

  // labels — anchors on the horizontal cut face (y≈0, +z) or the top-back
  // outer skin, both visible from an above-front-right camera
  labels.add('layers', shell, 'Stainless steel armour', [0.45, 0.002, 0.34], 30, 60);
  labels.add('layers', silica, 'Dry-silica insulation', [0.25, 0.002, 0.25], 60, 70);
  labels.add('layers', thermal, 'Thermal block', [-0.35, 0.002, 0.15], 110, 60);
  labels.add('layers', board, 'Memory board', [-0.2, 0.025, 0], 95, 76);

  labels.add('survive', shell, '3,400 g impact', [-0.2, -0.17, 0.32], -150, 50);
  labels.add('survive', shell, '1,100 °C fire · 60 minutes', [0.45, 0.338, 0.002], 70, 54);
  labels.add('survive', silica, 'Silica slows the heat', [0.4, 0.002, 0.24], 20, 64);
  labels.add('survive', thermal, 'Thermal block melts', [0.0, 0.002, 0.15], 75, 76);
  labels.add('survive', board, 'Memory stays cool', [-0.2, 0.025, 0], 140, 70);

  function setExplode(e) {
    silica.position.x = -0.3 * e;
    thermal.position.x = -0.6 * e;
    board.position.x = -1.15 * e;
  }

  // heat: H 0..1 penetration, fire 0..1 flame envelope, u for flicker
  function setHeat(H, fire, u, chipsCool) {
    steel.emissiveIntensity = 1.8 * fire;
    paint.color.copy(paintBase).lerp(new THREE.Color(0x2a1c16), clamp01(H * 1.6));
    silicaMats.forEach((m, k) => {
      const T = clamp01(H * 1.5 - k * 0.24);
      m.emissiveIntensity = 1.5 * T * T;
      m.color.copy(SIL_BASE).lerp(new THREE.Color(0x9a5a3a), T * 0.6);
    });
    thermalMats.forEach((m, j) => {
      const melt = clamp01((H - 0.35 - j * 0.22) / 0.15);
      m.color.copy(WAX_SOLID).lerp(WAX_MELT, melt);
      m.roughness = 0.85 - 0.55 * melt;
      m.emissiveIntensity = 0.35 * melt;
    });
    chipMat.emissiveIntensity = chipsCool ? 0.55 : 0;
    for (const f of flames) {
      const flick = 0.75 + 0.25 * Math.sin(TAU * (u * 9 + f.userData.seed));
      const s = fire * f.userData.base * flick;
      f.scale.set(1, Math.max(0.001, s), 1);
      f.material.opacity = 0.55 * fire;
      f.visible = fire > 0.001;
    }
  }

  function setImpact(k) {
    // k: 0..1 through the impact window, -1 = none
    const on = k >= 0 && k <= 1;
    for (const r of shocks) {
      r.visible = on;
      if (!on) continue;
      const rad = 0.38 + k * 1.1;
      r.scale.setScalar(rad);
      r.material.opacity = 0.9 * (1 - k) * (1 - k);
    }
    body.position.y = on ? -0.03 * Math.sin(k * Math.PI * 3) * Math.exp(-k * 3) : 0;
  }

  setExplode(0);
  setHeat(0, 0, 0, false);
  setImpact(-1);

  return {
    group,
    parts: { shell, silica, thermal, board },
    phase(u, mode) {
      if (mode === 'layers') {
        // closed hold, slide apart, open hold, slide back
        const e = win(u, 0.08, 0.42) * (1 - win(u, 0.8, 0.98));
        setExplode(e);
        setHeat(0, 0, u, false);
        setImpact(-1);
      } else {
        setExplode(0);
        setImpact(u >= 0.03 && u <= 0.15 ? (u - 0.03) / 0.12 : -1);
        const fire = win(u, 0.16, 0.24) * (1 - win(u, 0.78, 0.86));
        const H = clamp01((u - 0.18) / 0.58) * (1 - win(u, 0.84, 0.98));
        setHeat(smooth(H), fire, u, true);
      }
    },
  };
}

// ===========================================================================
// aircraft: ghosted twinjet with the data path into the tail
const AC_L = 6.0;
const FUS = [
  [0.0, 0.0],
  [0.05, 0.08],
  [0.15, 0.14],
  [0.3, 0.2],
  [0.5, 0.25],
  [0.8, 0.29],
  [1.1, 0.3],
  [4.0, 0.3],
  [4.5, 0.27],
  [5.0, 0.2],
  [5.5, 0.12],
  [5.9, 0.04],
  [6.0, 0.0],
];
function fusR(s) {
  for (let i = 1; i < FUS.length; i++) {
    if (s <= FUS[i][0]) {
      const [s0, r0] = FUS[i - 1];
      const [s1, r1] = FUS[i];
      return r0 + ((r1 - r0) * (s - s0)) / (s1 - s0);
    }
  }
  return 0;
}
// tail upsweep: the belly rises, the crown stays level
const fusC = (s) => (s > 3.8 ? (0.3 - fusR(s)) * 0.8 : 0);
const acX = (s) => s - AC_L / 2;

function buildAircraft(labels) {
  const group = new THREE.Group();
  group.position.set(0, 1.3, 0);

  const ghost = fresnelMaterial(0x9fc7ff, { base: 0.035, rim: 0.55, power: 2.4 });
  const ghostFlat = fresnelMaterial(0x9fc7ff, { base: 0.07, rim: 0.5, power: 2.0 });

  // fuselage
  const prof = [];
  for (let i = 0; i <= 120; i++) {
    const s = (AC_L * i) / 120;
    prof.push(new THREE.Vector2(Math.max(0.0005, fusR(s)), s));
  }
  const fGeo = new THREE.LatheGeometry(prof, 56);
  fGeo.rotateZ(-Math.PI / 2); // lathe axis y -> +x, s -> x
  const pos = fGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const s = pos.getX(i);
    pos.setY(i, pos.getY(i) + fusC(s));
  }
  fGeo.translate(-AC_L / 2, 0, 0);
  fGeo.computeVertexNormals();
  group.add(new THREE.Mesh(fGeo, ghost));

  // wings (swept 25°, slight dihedral)
  const wingShape = (sign) => {
    const s = new THREE.Shape();
    s.moveTo(-0.7, 0.25 * sign);
    s.lineTo(0.42, 2.7 * sign);
    s.lineTo(0.72, 2.7 * sign);
    s.lineTo(0.35, 0.25 * sign);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: false });
    g.rotateX(Math.PI / 2); // (a, b, e) -> (a, -e, b)
    return g;
  };
  for (const sign of [1, -1]) {
    const w = new THREE.Mesh(wingShape(sign), ghostFlat);
    w.position.y = -0.2;
    w.rotation.x = -0.06 * sign;
    group.add(w);
    const eng = xCylinder(0.085, 0.42, ghost, 32, 0.095);
    eng.position.set(-0.45, -0.33, 0.95 * sign);
    group.add(eng);
    // horizontal stabiliser
    const hs = new THREE.Shape();
    hs.moveTo(2.3, 0.08 * sign);
    hs.lineTo(2.72, 1.0 * sign);
    hs.lineTo(2.95, 1.0 * sign);
    hs.lineTo(2.85, 0.08 * sign);
    hs.closePath();
    const hg = new THREE.ExtrudeGeometry(hs, { depth: 0.02, bevelEnabled: false });
    hg.rotateX(Math.PI / 2);
    const h = new THREE.Mesh(hg, ghostFlat);
    h.position.y = 0.13;
    group.add(h);
  }
  // fin
  const fs = new THREE.Shape();
  fs.moveTo(1.9, 0.26);
  fs.lineTo(2.62, 1.05);
  fs.lineTo(2.9, 1.05);
  fs.lineTo(2.88, 0.26);
  fs.closePath();
  const fg = new THREE.ExtrudeGeometry(fs, { depth: 0.025, bevelEnabled: false });
  fg.translate(0, 0, -0.0125);
  group.add(new THREE.Mesh(fg, ghostFlat));

  // rear pressure bulkhead: a dome bulging aft
  const bh = 4.5;
  const bGeo = new THREE.LatheGeometry(
    [
      [0.0005, 0.1],
      [0.1, 0.088],
      [0.18, 0.06],
      [0.24, 0.025],
      [0.262, 0],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    48,
  );
  bGeo.rotateZ(-Math.PI / 2);
  const bulk = new THREE.Mesh(bGeo, fresnelMaterial(0xffd2a8, { base: 0.12, rim: 0.8, power: 1.6 }));
  bulk.position.set(acX(bh), fusC(bh), 0);
  group.add(bulk);

  // the two recorders, glowing orange in the tail
  const recS = 5.15;
  const recMat = new THREE.MeshStandardMaterial({ color: ORANGE, emissive: ORANGE, emissiveIntensity: 0.9, roughness: 0.5 });
  const fdr = beveledBox(0.13, 0.065, 0.06, recMat, 0.008);
  fdr.position.set(acX(recS), fusC(recS) - 0.02, 0.045);
  const cvr = beveledBox(0.13, 0.065, 0.06, recMat, 0.008);
  // the CVR sits just forward of the FDR so neither hides the other side-on
  cvr.position.set(acX(recS) - 0.17, fusC(recS - 0.17) - 0.02, -0.035);
  group.add(fdr, cvr);

  // FDAU in the electronics bay under the cockpit
  const fdauMat = new THREE.MeshStandardMaterial({ color: 0x5fc8ff, emissive: 0x5fc8ff, emissiveIntensity: 0.9 });
  const fdau = beveledBox(0.12, 0.07, 0.1, fdauMat, 0.01);
  fdau.position.set(-2.36, -0.17, 0);
  group.add(fdau);

  // cockpit microphone
  const micMat = new THREE.MeshStandardMaterial({ color: 0xffd28a, emissive: 0xffc06a, emissiveIntensity: 1.1 });
  const mic = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), micMat);
  mic.position.set(-2.5, 0.15, 0);
  group.add(mic);

  // --- data: sensor lines -> FDAU -----------------------------------------
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0.32, depthWrite: false });
  const routes = [
    [
      [-2.79, -0.02, 0.16],
      [-2.62, -0.1, 0.12],
      [-2.42, -0.17, 0.02],
    ],
  ];
  for (const sign of [1, -1]) {
    routes.push([
      [0.6, -0.05, 2.6 * sign],
      [0.25, -0.12, 1.4 * sign],
      [-0.05, -0.2, 0.4 * sign],
      [-1.2, -0.22, 0.05 * sign],
      [-2.3, -0.18, 0.02 * sign],
    ]);
    routes.push([
      [-0.45, -0.25, 0.95 * sign],
      [-0.3, -0.2, 0.6 * sign],
      [-0.45, -0.22, 0.2 * sign],
      [-1.3, -0.23, 0.04 * sign],
      [-2.3, -0.19, 0.02 * sign],
    ]);
  }
  routes.push([
    [2.76, 0.98, 0],
    [2.5, 0.45, 0],
    [2.05, 0.08, 0],
    [1.0, -0.2, -0.03],
    [-1.0, -0.22, -0.03],
    [-2.3, -0.18, -0.02],
  ]);
  const dataGroup = new THREE.Group();
  group.add(dataGroup);
  const sensorMat = new THREE.MeshBasicMaterial({ color: 0xbfe8ff });
  const sensorCurves = routes.map((r) => {
    const t = tubeAlong(r, 0.007, lineMat, { tubularSegments: 60, radialSegments: 6 });
    dataGroup.add(t);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), sensorMat);
    dot.position.set(...r[0]);
    dataGroup.add(dot);
    return t.userData.curve;
  });
  const sensorDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.016, 10, 8), sensorMat, sensorCurves.length * 4);
  sensorDots.frustumCulled = false;
  dataGroup.add(sensorDots);

  // FDAU -> FDR cable with word tiles
  const cablePts = [
    [-2.3, -0.18, 0.0],
    [-1.6, -0.215, 0.05],
    [0.0, -0.225, 0.05],
    [1.3, -0.2, 0.05],
    [1.78, -0.1, 0.05],
    [2.03, fusC(recS) - 0.025, 0.045],
  ];
  dataGroup.add(tubeAlong(cablePts, 0.008, lineMat, { tubularSegments: 90, radialSegments: 6 }));
  const words = tileStream(new THREE.CatmullRomCurve3(cablePts.map((p) => new THREE.Vector3(...p))), 30, 0.032);
  dataGroup.add(words.mesh);

  // four CVR audio lanes along the cabin ceiling
  const audioCurve = new THREE.CatmullRomCurve3(
    [
      [-2.48, 0.15, 0],
      [-1.8, 0.21, 0],
      [1.0, 0.21, 0],
      [1.72, 0.16, 0],
      [acX(recS) - 0.24, fusC(recS - 0.17) - 0.01, -0.035],
    ].map((p) => new THREE.Vector3(...p)),
  );
  const LANES = [0xffc76a, 0xff8f5e, 0x9fe0a0, 0xd8a8ff];
  const BARS = 64;
  const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.018, 1, 0.012), new THREE.MeshBasicMaterial({ color: 0xffffff }), LANES.length * BARS);
  bars.frustumCulled = false;
  const _c = new THREE.Color();
  for (let l = 0; l < LANES.length; l++) for (let b = 0; b < BARS; b++) bars.setColorAt(l * BARS + b, _c.setHex(LANES[l]));
  dataGroup.add(bars);

  noOcclude(group);
  for (const m of [fdr, cvr, fdau, mic]) m.userData.noOcclude = false;

  // labels
  labels.add('tail', fdr, 'Flight data recorder', [0, 0.03, 0], 60, 70);
  labels.add('tail', cvr, 'Cockpit voice recorder', [0, -0.03, 0], -120, 60);
  labels.add('tail', bulk, 'Rear pressure bulkhead', [0.05, 0.2, 0], 85, 80);

  labels.add('data', fdau, 'Flight data acquisition unit', [0, -0.04, 0], -80, 60);
  labels.add('data', dataGroup, 'Sensors · controls, engines, air data', [0.6, -0.05, 2.6], -60, 48);
  labels.add('data', mic, 'Cockpit microphones', [0, 0.02, 0], 80, 60);
  labels.add('data', fdr, 'Recorders, in the tail', [0, 0.03, 0], 70, 60);

  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const _n = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  return {
    group,
    parts: { fdr, cvr, fdau },
    phase(u, mode) {
      const data = mode === 'data';
      dataGroup.visible = data;
      recMat.emissiveIntensity = 0.7 + 0.5 * (0.5 + 0.5 * Math.sin(TAU * u * 2));
      if (!data) return;
      // sensor pulses toward the FDAU, 4 per route, 2 laps per loop
      let k = 0;
      for (const c of sensorCurves) {
        for (let j = 0; j < 4; j++) {
          const s = (j / 4 + u * 2) % 1;
          c.getPointAt(s, _p);
          _m.compose(_p, _q.identity(), _s.setScalar(Math.min(1, s * 10, (1 - s) * 10)));
          sensorDots.setMatrixAt(k++, _m);
        }
      }
      sensorDots.instanceMatrix.needsUpdate = true;
      words.update(u, 6);
      // audio: speech-like bursts scrolling aft
      for (let l = 0; l < LANES.length; l++) {
        const zOff = (l - 1.5) * 0.026;
        for (let b = 0; b < BARS; b++) {
          const s = (b + 0.5) / BARS;
          audioCurve.getPointAt(s, _p);
          audioCurve.getTangentAt(s, _t);
          _n.crossVectors(_t, UP).normalize();
          _p.addScaledVector(_n, zOff);
          const env = Math.max(0, Math.sin(TAU * (s * 3 - u * 2) + l * 1.7));
          const a = 0.12 + 0.88 * env * Math.abs(Math.sin(TAU * (s * 17 - u * 10) + l));
          const fade = Math.min(1, s * 12, (1 - s) * 12);
          _m.compose(_p, _q.identity(), _s.set(fade, Math.max(0.002, a * 0.07 * fade), fade));
          bars.setMatrixAt(l * BARS + b, _m);
        }
      }
      bars.instanceMatrix.needsUpdate = true;
    },
  };
}

// ===========================================================================
// loop: 48 memory blocks turning under a fixed write head
function buildLoop(labels) {
  const group = new THREE.Group();
  const R = 1.08;
  const CY = PLINTH_H + 0.07 + R;
  const dial = new THREE.Group();
  dial.position.set(0.25, CY, -0.1);
  group.add(dial);

  const foot = beveledBox(1.1, 0.07, 0.55, materials.darkMetal(0x2c3036), 0.02);
  foot.position.set(0.25, PLINTH_H + 0.035, -0.1);
  group.add(foot);
  const plateGeo = new THREE.CylinderGeometry(R, R, 0.06, 128);
  plateGeo.rotateX(Math.PI / 2);
  const plate = new THREE.Mesh(plateGeo, materials.polymer(0x1c1f25));
  plate.position.z = -0.07;
  plate.castShadow = true;
  dial.add(plate);
  const bezelMat = materials.aluminum(0xb9bfc6);
  bezelMat.roughness = 0.5;
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(R, 0.022, 12, 128), bezelMat);
  bezel.position.z = -0.04;
  dial.add(bezel);

  // hub with the legend
  const hubTex = stencilTexture(
    [
      ['25 h', 230, 220, 900],
      ['OF FLIGHT, ON A LOOP', 54, 380, 800],
    ],
    1024,
    512,
    '#e9e4da',
  );
  const hub = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 0.5),
    new THREE.MeshBasicMaterial({ map: hubTex, transparent: true, depthWrite: false, opacity: 0.85 }),
  );
  hub.position.set(0, -0.02, -0.035);
  hub.userData.noOcclude = true;
  dial.add(hub);

  const wheel = new THREE.Group();
  dial.add(wheel);
  const N = 48;
  const RB = 0.86;
  const OLD = new THREE.Color(0x343b46);
  const NEW = new THREE.Color(0xffc48a);
  const blocks = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    const m = new THREE.MeshStandardMaterial({ color: OLD.clone(), roughness: 0.5, metalness: 0.15, emissive: 0xff8a3a, emissiveIntensity: 0 });
    const b = beveledBox(0.092, 0.17, 0.06, m, 0.012);
    b.position.set(Math.cos(a) * RB, Math.sin(a) * RB, 0);
    b.rotation.z = a - Math.PI / 2;
    wheel.add(b);
    blocks.push({ mesh: b, mat: m, a });
  }

  // fixed write head at 12 o'clock
  const HEAD_A = Math.PI / 2;
  const head = new THREE.Group();
  head.position.set(0, RB + 0.18, 0.02);
  dial.add(head);
  const headMat = new THREE.MeshStandardMaterial({ color: ORANGE, emissive: ORANGE, emissiveIntensity: 1.2, roughness: 0.4 });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.11, 20), headMat);
  cone.rotation.z = Math.PI;
  head.add(cone);
  const arm = beveledBox(0.16, 0.05, 0.08, materials.darkMetal(0x2c3036), 0.012);
  arm.position.y = 0.08;
  head.add(arm);

  // fixed anchors for the age labels (do not ride the wheel)
  const anchor = (ang, r) => {
    const o = new THREE.Object3D();
    o.position.set(Math.cos(ang) * r, Math.sin(ang) * r, 0.04);
    dial.add(o);
    return o;
  };
  labels.add('loop', head, 'Write head', [0, 0.06, 0], 70, 50);
  labels.add('loop', anchor(HEAD_A - 0.42, RB + 0.09), 'Newest second', [0, 0, 0], 20, 60);
  labels.add('loop', anchor(HEAD_A + 0.3, RB + 0.09), '25 hours ago · overwritten next', [0, 0, 0], 150, 50);

  const PITCH = TAU / N;
  return {
    group,
    parts: { wheel },
    phase(u) {
      const rot = -u * 8 * PITCH; // clockwise, 8 whole pitches per lap
      wheel.rotation.z = rot;
      for (const b of blocks) {
        const ang = b.a + rot;
        const age = ((((HEAD_A - ang) / TAU) % 1) + 1) % 1; // 0 just written, ->1 oldest
        const fresh = 1 - age;
        b.mat.color.copy(OLD).lerp(NEW, Math.pow(fresh, 2.2));
        const flash = age < 0.025 ? 1 - age / 0.025 : 0;
        b.mat.emissiveIntensity = 0.9 * Math.pow(fresh, 6) + 1.4 * flash;
      }
    },
  };
}

// ===========================================================================
// sea: water, silt, particles, sonar pings (the recorder itself is the bench
// unit, posed onto the silt)
function buildSea() {
  const group = new THREE.Group();

  // water: a vertex-coloured dome replaces the studio backdrop
  const domeGeo = new THREE.SphereGeometry(14, 48, 24);
  const cols = [];
  const top = new THREE.Color(0x0f4f72);
  const bot = new THREE.Color(0x020a12);
  const p = domeGeo.attributes.position;
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const t = clamp01((p.getY(i) / 14) * 0.9 + 0.35);
    c.copy(bot).lerp(top, t);
    cols.push(c.r, c.g, c.b);
  }
  domeGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const dome = new THREE.Mesh(domeGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
  dome.userData.stageChrome = true;
  group.add(dome);

  // silt floor
  const siltGeo = new THREE.PlaneGeometry(16, 16, 120, 120);
  siltGeo.rotateX(-Math.PI / 2);
  const sp = siltGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i);
    const z = sp.getZ(i);
    const h =
      0.035 * Math.sin(x * 2.1 + z * 0.7) +
      0.025 * Math.sin(z * 3.3 - x * 1.2) +
      0.012 * Math.sin(x * 9.1 + z * 7.3) -
      0.06 * smooth((Math.hypot(x, z) - 3) / 5);
    sp.setY(i, h);
  }
  siltGeo.computeVertexNormals();
  const silt = new THREE.Mesh(siltGeo, new THREE.MeshStandardMaterial({ color: 0x5e5a4e, roughness: 1 }));
  silt.receiveShadow = true;
  silt.userData.stageChrome = true;
  group.add(silt);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x3d3b36, roughness: 0.95, flatShading: true });
  const rr = rng(5);
  for (let i = 0; i < 9; i++) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.08 + rr() * 0.16, 0), rockMat);
    const a = rr() * TAU;
    const d = 1.6 + rr() * 2.4;
    rock.position.set(Math.cos(a) * d, 0.0, Math.sin(a) * d - 0.4);
    rock.scale.y = 0.55;
    rock.rotation.set(rr() * 3, rr() * 3, rr() * 3);
    rock.castShadow = true;
    group.add(rock);
  }

  // marine snow
  const PN = 160;
  const snow = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.009, 6, 4),
    new THREE.MeshBasicMaterial({ color: 0xbfd8e8, transparent: true, opacity: 0.55, depthWrite: false }),
    PN,
  );
  snow.frustumCulled = false;
  snow.userData.noOcclude = true;
  snow.userData.stageChrome = true;
  const sr = rng(9);
  const seeds = Array.from({ length: PN }, () => [(sr() - 0.5) * 7, 0.1 + sr() * 3.2, (sr() - 0.5) * 5, sr(), sr()]);
  group.add(snow);

  // sonar pings: 4 shells, one per second of a 4 s lap
  const pings = Array.from({ length: 4 }, () => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), fresnelMaterial(0x7fd8ff, { base: 0.0, rim: 0.8, power: 2.6 }));
    m.userData.noOcclude = true;
    m.userData.stageChrome = true;
    group.add(m);
    return m;
  });

  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3(1, 1, 1);

  return {
    group,
    phase(u, origin, tipGlowMat) {
      for (let i = 0; i < PN; i++) {
        const [x, y, z, a, b] = seeds[i];
        _p.set(x + 0.05 * Math.sin(TAU * (u + a)), y + 0.06 * Math.sin(TAU * (u + b)), z);
        _m.compose(_p, _q, _s);
        snow.setMatrixAt(i, _m);
      }
      snow.instanceMatrix.needsUpdate = true;
      let glow = 0;
      pings.forEach((m, k) => {
        const age = (((u - k / 4) % 1) + 1) % 1; // in laps; 1 lap = 4 s
        const sec = age * 4;
        const on = sec < 2.2;
        m.visible = on;
        if (!on) return;
        m.position.copy(origin);
        m.scale.setScalar(0.06 + sec * 1.15);
        m.material.uniforms.uOpacity.value = Math.pow(1 - sec / 2.2, 1.5);
        glow = Math.max(glow, clamp01(1 - sec / 0.25));
      });
      tipGlowMat.opacity = glow;
    },
  };
}

// ===========================================================================
export function buildFlightRecorder({ scene }) {
  const root = new THREE.Group();
  scene.add(root);

  const labels = calloutSets(['exterior', 'tail', 'data', 'loop', 'internal', 'layers', 'survive', 'sea']);

  const plinth = studioPlinth({ w: 3.6, d: 1.9 });
  root.add(plinth);
  const bench = buildBench(labels);
  root.add(bench.rig);
  const cut = buildCut(labels);
  root.add(cut.group);
  const aircraft = buildAircraft(labels);
  root.add(aircraft.group);
  const loop = buildLoop(labels);
  root.add(loop.group);
  const sea = buildSea();
  root.add(sea.group);
  skipTransparentInPrepass(root);

  const VIEWS = {
    hero: { plinth: 1, bench: 1 },
    tail: { aircraft: 1 },
    data: { aircraft: 1 },
    loop: { plinth: 1, loop: 1 },
    inside: { plinth: 1, bench: 1, reveal: 1 },
    layers: { plinth: 1, cut: 1 },
    survive: { plinth: 1, cut: 1 },
    sea: { bench: 1, sea: 1 },
    run: { plinth: 1, bench: 1 },
  };

  let view = 'hero';
  let u = 0;
  const _o = new THREE.Vector3();

  const handles = {
    group: root,
    parts: { cut: cut.parts, aircraft: aircraft.parts, loop: loop.parts, csmu: bench.csmu, ulb: bench.ulb },
    setLabels: labels.setLabels,
    // pin EVERYTHING a step depends on (pre-flight #4)
    set({ view: v = 'hero' } = {}) {
      view = v;
      const cfg = VIEWS[view];
      plinth.visible = !!cfg.plinth;
      plinth.userData.noOcclude = !cfg.plinth;
      showSet(bench.rig, !!cfg.bench);
      showSet(cut.group, !!cfg.cut);
      showSet(aircraft.group, !!cfg.aircraft);
      showSet(loop.group, !!cfg.loop);
      showSet(sea.group, !!cfg.sea);
      if (cfg.bench) {
        bench.setSeaPose(view === 'sea');
        bench.setReveal(cfg.reveal ? 1 : 0);
        bench.tipGlowMat.opacity = 0;
      }
      handles.setPhase(u);
    },
    setPhase(t) {
      u = ((t % 1) + 1) % 1;
      switch (view) {
        case 'hero':
          bench.cableTiles.update(u, 6);
          break;
        case 'run':
          bench.cableTiles.update(u, 12);
          break;
        case 'inside':
          bench.innerTiles.update(u, 4);
          break;
        case 'tail':
        case 'data':
          aircraft.phase(u, view);
          break;
        case 'loop':
          loop.phase(u);
          break;
        case 'layers':
        case 'survive':
          cut.phase(u, view);
          break;
        case 'sea':
          root.updateMatrixWorld(true);
          bench.tip.getWorldPosition(_o);
          root.worldToLocal(_o);
          sea.phase(u, _o, bench.tipGlowMat);
          break;
      }
    },
  };
  handles.set({ view: 'hero' });
  return handles;
}
