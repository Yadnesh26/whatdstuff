import * as THREE from 'three';
import { materials, rod, box, studioPlinth } from '../../framework/parts.js';
import { beveledBox, lathe, tubeAlong } from '../../framework/geometry.js';
import { smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import { concreteAlbedoMap } from '../../framework/textures.js';

// "How Starlink works", staged as five interchangeable sets that share the
// origin (only one is visible per step; the camera move hides the swap):
//
//   dish     the Gen-3 style user terminal on its kickstand, solid first, then
//            exploded to show the hex grid of antenna elements under the cover
//   steer    a macro cross-section of one ROW of that array: patches, PCB,
//            delay chips underneath, and the ripples each element radiates
//   globe    a studio globe with the 53° shell, the far GEO ring, your sky,
//            and the laser route across the Atlantic to a gateway in Portugal
//   sat      a v2-mini style satellite on a display mast
//   gateway  a fenced pad of radomes whose dishes track two satellite passes
//
// Reference facts (Wikipedia "Starlink" technology tables, starlink.com,
// Spaceflight Now, Powertec UT sheets, Ofcom UK gateway filing, Tanveer et al.
// 2023 / Mohan et al. 2024 measurement studies; full list in story.js):
//  - main shell 550 km, 53.05° inclination, 72 planes x 22 satellites; GEO
//    35,786 km, a 65x longer hop (ratio 65.07). Earth radius 6,371 km.
//  - v2 mini bus 4.1 x 2.7 m, two wings 12.8 m each, ~30 m span.
//  - 3 space lasers per satellite, up to 200 Gbps.
//  - dish: Ku band, rx 10.7–12.7 GHz (lambda ~2.5 cm at 12 GHz); elements on
//    a ~lambda/2 grid. Gen-1 published count 1,280; we draw a ~1,260 hex grid.
//  - 25° minimum elevation: at 550 km you can only "see" satellites within a
//    ~8.5° central angle (~940 km) of you.
//
// Scales (each set is self-consistent; sets are never on screen together):
//  - dish: 3.4 units/m  -> 594 x 383 mm face = 2.02 x 1.30
//  - globe: Earth R 0.62 -> LEO shell 0.6735, GEO ring 4.10 (true ratios)
//  - sat: 0.16 units/m  -> bus 0.656 x 0.432, wing 2.05 x 0.72
//
// Loops (setPhase(u), u 0->1 per lap): every motion is a whole cycle per lap.
//  - beam steering: tracked satellite sweeps +45° -> -45°; the next one sits
//    exactly 90° behind, so at the wrap the beam jumps to it (a real
//    electronic handoff, which IS instant) and the frame is identical.
//  - ripples: W whole wave periods per lap.
//  - shell: every satellite advances exactly one slot (360/22°) per lap; the
//    satellites are identical, so the field repeats.
//  - pulses: GEO pulse makes 1 round trip, LEO pulse 65, per lap.
//  - gateway: each dish group tracks a pass for 80% of the lap, slews back for
//    20%; the next satellite arrives exactly at the wrap.

const ACCENT = 0xa9c8ff;
const LASER = 0xff7a59;
const PLINTH_H = 0.26;
const D2R = Math.PI / 180;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------------------
// shared bits
// ---------------------------------------------------------------------------

// deterministic RNG — review captures must be byte-stable between runs
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function glowMat(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

// Plastic that can fade: reveal traps #2 and #7 (clearcoat off and
// depthWrite off whenever it is see-through).
function setGhost(mat, k, { floor = 0.1, coat = 0.15 } = {}) {
  const ghost = k > 0.001;
  if (mat.transparent !== ghost) {
    mat.transparent = ghost;
    mat.depthWrite = !ghost;
    mat.needsUpdate = true;
  }
  mat.opacity = 1 - (1 - floor) * k;
  mat.clearcoat = ghost ? 0 : coat;
}

// unit cylinder (height 1 along +Y, centred) stretched between two points
const _dir = new THREE.Vector3();
function stretch(mesh, a, b) {
  _dir.subVectors(b, a);
  const len = _dir.length();
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  if (len > 1e-6) mesh.quaternion.setFromUnitVectors(Y_AXIS, _dir.multiplyScalar(1 / len));
  mesh.scale.set(1, Math.max(len, 1e-4), 1);
}

// vertical alpha ramp: opaque at the base (v=0) fading to nothing at the tip
function fadeTexture() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, '#777777');
  g.addColorStop(1, '#000000');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  return t;
}

// Radio beam: an open cone, apex at the origin, opening along +Y, fading out
// along its length. Aim it with quaternion.setFromUnitVectors(Y_AXIS, dir).
function makeBeam(length, radius, color = ACCENT, opacity = 0.22) {
  const geo = new THREE.ConeGeometry(radius, length, 40, 1, true);
  geo.rotateX(Math.PI); // apex at +len/2 -> flip so the apex is at the bottom
  geo.translate(0, length / 2, 0);
  const mat = glowMat(color, opacity);
  mat.alphaMap = fadeTexture();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noOcclude = true;
  mesh.userData.baseOpacity = opacity;
  return mesh;
}

function miniSat(scale = 1) {
  const g = new THREE.Group();
  const busMat = materials.paintedMetal(0x8d939b);
  busMat.roughness = 0.5;
  busMat.clearcoat = 0.2;
  const bus = beveledBox(0.16 * scale, 0.03 * scale, 0.1 * scale, busMat, 0.006 * scale);
  g.add(bus);
  const wingMat = materials.paintedMetal(0x1a2a4a);
  wingMat.roughness = 0.35;
  wingMat.clearcoat = 0.3;
  [-1, 1].forEach((s) => {
    const w = box(0.3 * scale, 0.006 * scale, 0.085 * scale, wingMat);
    w.position.set(s * 0.24 * scale, 0.01 * scale, 0);
    g.add(w);
  });
  return g;
}

// GTAO (and the DoF depth pass) re-render the scene with an override
// material, drawing every mesh as an opaque surface — a translucent beam or a
// ghosted cover becomes a dark wedge on whatever is behind it. Skip the draw
// for transparent meshes during that prepass only (same trick as seasons /
// tesla-roadster-fan-car).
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

// Hide/show a set — and keep hidden sets' meshes out of the label occlusion
// raycast (label-layout only checks each mesh's OWN .visible flag).
function showSet(group, on) {
  group.visible = on;
  group.traverse((o) => {
    if (!o.isMesh && !o.isLine && !o.isLineSegments) return;
    if (o.userData.alwaysNoOcclude === undefined) o.userData.alwaysNoOcclude = !!o.userData.noOcclude;
    o.userData.noOcclude = !on || o.userData.alwaysNoOcclude;
  });
}

// Beam steering shared by the dish and the cross-section: the tracked
// satellite sweeps from +45° to -45° off the panel normal, once per lap.
const steerAngle = (u) => (45 - 90 * u) * D2R;

// ===========================================================================
// SET 1 — the dish
// ===========================================================================
const DISH_W = 2.02;
const DISH_H = 1.3;
const DISH_T = 0.14;
const LEAN = 35 * D2R; // panel leans back; face normal sits 35° above horizontal

function buildDish(labels) {
  const set = new THREE.Group();
  set.name = 'dishSet';
  set.add(studioPlinth());

  // root pivots about the panel's bottom edge; local panel frame:
  // x across, y up the face, z out of the face (front at z=0, back at -T)
  const root = new THREE.Group();
  root.position.set(0, PLINTH_H + DISH_T * Math.sin(LEAN) + 0.004, 0.28);
  root.rotation.x = -LEAN;
  set.add(root);

  const shellMat = materials.polymer(0xe7e9ec);
  shellMat.roughness = 0.6;
  const housing = beveledBox(DISH_W, DISH_H, DISH_T - 0.075, shellMat, 0.03);
  housing.position.set(0, DISH_H / 2, -0.075 - (DISH_T - 0.075) / 2);
  housing.receiveShadow = true;
  root.add(housing);

  // seam lip between cover and housing
  const lipMat = materials.polymer(0xbfc3c8);
  const lip = beveledBox(DISH_W - 0.01, DISH_H - 0.01, 0.012, lipMat, 0.005);
  lip.position.set(0, DISH_H / 2, -0.07);
  root.add(lip);

  // circuit board behind the elements
  const pcbMat = materials.polymer(0x163223);
  pcbMat.roughness = 0.5;
  const pcb = box(DISH_W - 0.08, DISH_H - 0.08, 0.008, pcbMat);
  pcb.position.set(0, DISH_H / 2, -0.06);
  root.add(pcb);
  // fine copper ground-plane grid printed on the board
  const gridTex = (() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 330;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#163223';
    ctx.fillRect(0, 0, 512, 330);
    ctx.strokeStyle = 'rgba(190,150,80,0.35)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 512; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 330);
      ctx.stroke();
    }
    for (let y = 0; y < 330; y += 12) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  pcbMat.map = gridTex;
  pcbMat.color.set(0xffffff);

  // hex grid of antenna elements (~1,260 on a lambda/2 pitch)
  const elements = new THREE.Group();
  const ELEM_Z = -0.05;
  elements.position.z = ELEM_Z;
  root.add(elements);
  const pitch = 0.045;
  const rowPitch = (pitch * Math.sqrt(3)) / 2;
  const cols = 42;
  const rows = 30;
  const elemGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.004, 18);
  elemGeo.rotateX(Math.PI / 2);
  const elemMat = materials.aluminum(0xd7a466);
  elemMat.roughness = 0.75;
  elemMat.roughnessMap = null;
  const elems = new THREE.InstancedMesh(elemGeo, elemMat, cols * rows);
  const m4 = new THREE.Matrix4();
  let n = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c - (cols - 1) / 2) * pitch + (r % 2 ? pitch / 2 : 0) - pitch / 4;
      const y = DISH_H / 2 + (r - (rows - 1) / 2) * rowPitch;
      m4.makeTranslation(x, y, 0);
      elems.setMatrixAt(n++, m4);
    }
  }
  elems.castShadow = true;
  // per-patch brightness: a drive pattern sweeping across the grid shows
  // that every patch is fed on its own
  const elemX = new Float32Array(cols * rows);
  for (let i = 0; i < cols * rows; i++) {
    elems.getMatrixAt(i, m4);
    elemX[i] = m4.elements[12];
  }
  elems.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cols * rows * 3).fill(1), 3);
  elements.add(elems);

  // the white front cover (radome)
  const coverMat = materials.polymer(0xf1f2f4);
  coverMat.roughness = 0.55;
  const cover = beveledBox(DISH_W, DISH_H, 0.05, coverMat, 0.024);
  const COVER_Z = -0.026;
  cover.position.set(0, DISH_H / 2, COVER_Z);
  cover.receiveShadow = true;
  root.add(cover);

  // kickstand: hinge high on the back, foot on the plinth behind
  const hingeLocal = new THREE.Vector3(0, DISH_H * 0.6, -DISH_T);
  root.updateMatrix();
  const hinge = hingeLocal.clone().applyMatrix4(root.matrix);
  const foot = new THREE.Vector3(0, PLINTH_H + 0.02, hinge.z - 0.62);
  const legMat = materials.polymer(0xd9dce0);
  const leg = beveledBox(0.16, hinge.distanceTo(foot), 0.035, legMat, 0.012);
  leg.position.addVectors(hinge, foot).multiplyScalar(0.5);
  leg.quaternion.setFromUnitVectors(Y_AXIS, _dir.subVectors(hinge, foot).normalize());
  set.add(leg);
  const footPad = beveledBox(0.3, 0.03, 0.12, materials.rubber(0x2a2c30), 0.01);
  footPad.position.copy(foot).setY(PLINTH_H + 0.015);
  set.add(footPad);
  const hingeBlock = beveledBox(0.26, 0.07, 0.05, lipMat, 0.015);
  hingeBlock.position.copy(hingeLocal).add(new THREE.Vector3(0, 0, -0.02));
  root.add(hingeBlock);

  // cable from the back port, down to the plinth and off its edge
  const port = new THREE.Vector3(0.62, 0.18, -DISH_T).applyMatrix4(root.matrix);
  const cable = tubeAlong(
    [
      [port.x, port.y, port.z],
      [port.x + 0.05, port.y - 0.1, port.z - 0.12],
      [port.x + 0.15, PLINTH_H + 0.025, port.z - 0.35],
      [1.2, PLINTH_H + 0.022, -0.55],
      [1.75, PLINTH_H + 0.02, -0.6],
      [1.86, PLINTH_H - 0.06, -0.62],
      [1.9, 0.02, -0.64],
      [2.4, 0.016, -0.72],
    ],
    0.022,
    materials.rubber(0xdfe2e6),
    { tubularSegments: 120 },
  );
  set.add(cable);

  // the beam above the face: same steering law as the cross-section
  const beam = makeBeam(2.3, 0.22, ACCENT, 0.2);
  beam.position.set(0, DISH_H / 2, 0.01);
  root.add(beam);

  labels.add('exterior', cover, 'Phased-array face', [0.55, 0.15, 0.03], 30, 60);
  labels.add('exterior', set, 'Power and data cable', [1.35, PLINTH_H + 0.03, -0.56], -30, 50);
  labels.add('inside', cover, 'Radome cover', [0.88, 0.56, 0.03], 40, 50);
  const elemAnchor = new THREE.Object3D();
  elemAnchor.position.set(0.55, DISH_H / 2 + 0.05, 0.004);
  elements.add(elemAnchor);
  labels.add('inside', elemAnchor, 'Antenna elements', [0, 0, 0], 15, 70);
  labels.add('inside', pcb, 'Circuit board', [0.85, -0.45, 0.005], -25, 60);

  let explode = 0;
  let beamOn = 0;
  return {
    group: set,
    parts: { root, cover, elements, beam, leg, cable },
    setReveal(k) {
      setGhost(coverMat, k, { floor: 0.07, coat: 0.15 });
      setGhost(lipMat, k, { floor: 0.0, coat: 0.15 });
      lip.visible = k < 0.5;
    },
    setExplode(k) {
      explode = k;
      cover.position.z = COVER_Z + 0.95 * k;
      elements.position.z = ELEM_Z + 0.3 * k;
    },
    setBeam(k) {
      beamOn = k;
      beam.visible = k > 0;
      beam.material.opacity = beam.userData.baseOpacity * k;
    },
    phase(u) {
      const th = steerAngle(u);
      beam.quaternion.setFromUnitVectors(
        Y_AXIS,
        _dir.set(Math.sin(th), 0, Math.cos(th)).normalize(),
      );
      // the beam leaves through the face: keep it clear of the exploded cover
      beam.position.z = 0.01 + 0.95 * explode;
      void beamOn;
      if (explode > 0) {
        // 2 whole sweeps per lap
        for (let i = 0; i < elemX.length; i++) {
          const w = 0.5 + 0.5 * Math.sin(TAU * (elemX[i] / DISH_W * 1.5 - 2 * u));
          const b = 0.75 + 0.9 * w * w * w;
          elems.instanceColor.setXYZ(i, b, b, b);
        }
        elems.instanceColor.needsUpdate = true;
      }
    },
  };
}

// ===========================================================================
// SET 2 — the steering cross-section
// ===========================================================================
const N_EL = 12;
const EL_PITCH = 0.18;
const LAMBDA = 0.36; // element pitch is lambda/2, like the real array
const ARRAY_Y = 0.66;
const RINGS = 6;
const SKY_R = 2.45;
const WAVES_PER_LAP = 12;

function buildSteer(labels) {
  const set = new THREE.Group();
  set.name = 'steerSet';
  set.add(studioPlinth());
  const elX = (i) => (i - (N_EL - 1) / 2) * EL_PITCH;
  const SLAB_W = N_EL * EL_PITCH + 0.2;
  const SLAB_D = 0.32;

  // housing tray + feet
  const trayMat = materials.polymer(0xd9dce0);
  const tray = beveledBox(SLAB_W + 0.08, 0.06, SLAB_D + 0.04, trayMat, 0.02);
  tray.position.set(0, 0.42, 0);
  set.add(tray);
  [-1, 1].forEach((s) => {
    const f = beveledBox(0.3, 0.13, 0.26, materials.polymer(0x2a2d32), 0.02);
    f.position.set(s * 0.8, PLINTH_H + 0.065, 0);
    set.add(f);
  });
  // delay chips under the board: 3 chips, 4 channels each
  const chipMat = materials.polymer(0x1d1f23);
  chipMat.roughness = 0.4;
  const chips = [];
  for (let c = 0; c < 3; c++) {
    const chip = beveledBox(0.5, 0.045, 0.2, chipMat, 0.008);
    chip.position.set((c - 1) * 0.72, 0.4725 + 0.0225, 0);
    set.add(chip);
    chips.push(chip);
  }
  // decoupling capacitors scattered along the board's underside
  const capGeo = new THREE.BoxGeometry(0.024, 0.012, 0.014);
  const caps = new THREE.InstancedMesh(capGeo, materials.polymer(0x9a7f5a), 22);
  const capRand = rng(3);
  const cm = new THREE.Matrix4();
  for (let i = 0; i < 22; i++) {
    const x = (i / 21 - 0.5) * (SLAB_W - 0.12);
    const nearChip = [-0.72, 0, 0.72].some((c) => Math.abs(x - c) < 0.28);
    cm.makeTranslation(x, nearChip ? -10 : 0.511, (capRand() - 0.5) * 0.22);
    caps.setMatrixAt(i, cm);
  }
  caps.castShadow = true;
  set.add(caps);
  // board
  const pcbMat = materials.polymer(0x1c3a29);
  pcbMat.roughness = 0.5;
  const pcb = beveledBox(SLAB_W, 0.025, SLAB_D, pcbMat, 0.006);
  pcb.position.set(0, 0.53, 0);
  set.add(pcb);
  // spacer the patches sit on
  const spacerMat = materials.polymer(0x3a3f46);
  const spacer = beveledBox(SLAB_W, ARRAY_Y - 0.5485, SLAB_D, spacerMat, 0.01);
  spacer.position.set(0, (0.5425 + ARRAY_Y - 0.006) / 2, 0);
  set.add(spacer);
  // feed vias + patches
  const patchMat = materials.aluminum(0xd7a466);
  patchMat.roughness = 0.6;
  patchMat.roughnessMap = null;
  const viaMat = materials.aluminum(0xc9a060);
  viaMat.roughnessMap = null;
  const patches = [];
  for (let i = 0; i < N_EL; i++) {
    const p = beveledBox(0.11, 0.012, 0.11, patchMat, 0.004);
    p.position.set(elX(i), ARRAY_Y, 0);
    set.add(p);
    patches.push(p);
    // via runs up through the spacer on the cut face so you can see it
    const via = rod(0.008, ARRAY_Y - 0.5, viaMat, 8);
    via.position.set(elX(i), 0.5, SLAB_D / 2 - 0.02);
    set.add(via);
    // trace from the chip's channel to the via
    const chipX = (Math.floor(i / 4) - 1) * 0.72;
    const tr = box(Math.abs(elX(i) - chipX) + 0.012, 0.006, 0.012, viaMat);
    tr.position.set((elX(i) + chipX) / 2, 0.5, SLAB_D / 2 - 0.02);
    set.add(tr);
  }
  // ghosted radome strip over the patches
  const coverMat = materials.polymer(0xf1f2f4);
  setGhost(coverMat, 1, { floor: 0.22 });
  const coverStrip = beveledBox(SLAB_W, 0.04, SLAB_D, coverMat, 0.015);
  coverStrip.position.set(0, ARRAY_Y + 0.04, 0);
  coverStrip.userData.noOcclude = true;
  set.add(coverStrip);

  // timing display: one bar per element, height = that element's delay
  const railMat = materials.polymer(0x15171b);
  const rail = beveledBox(SLAB_W, 0.24, 0.03, railMat, 0.01);
  rail.position.set(0, PLINTH_H + 0.125, SLAB_D / 2 + 0.07);
  set.add(rail);
  const barMat = glowMat(ACCENT, 0.95);
  const bars = [];
  for (let i = 0; i < N_EL; i++) {
    const b = box(0.1, 1, 0.01, barMat);
    b.geometry.translate(0, 0.5, 0);
    b.position.set(elX(i), rail.position.y - 0.105, rail.position.z + 0.02);
    b.userData.noOcclude = true;
    set.add(b);
    bars.push(b);
  }

  // ripples: RINGS per element, semicircles in the z=0 plane. One instanced
  // draw: blending is additive, so per-instance colour doubles as opacity.
  const ringGeo = new THREE.RingGeometry(0.982, 1, 72, 1, 0, Math.PI);
  const rings = new THREE.InstancedMesh(ringGeo, glowMat(0xffffff, 1), N_EL * RINGS);
  rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rings.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N_EL * RINGS * 3), 3);
  rings.frustumCulled = false;
  rings.userData.noOcclude = true;
  set.add(rings);
  const RING_COL = new THREE.Color(ACCENT);
  // the merged wavefronts (plane-wave crests), same trick
  const crestGeo = new THREE.PlaneGeometry(1, 1);
  const crests = new THREE.InstancedMesh(crestGeo, glowMat(0xffffff, 1), RINGS);
  crests.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  crests.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 3), 3);
  crests.frustumCulled = false;
  crests.userData.noOcclude = true;
  set.add(crests);
  const CREST_COL = new THREE.Color(0xe6f0ff);
  const _im = new THREE.Matrix4();
  const _iq = new THREE.Quaternion();
  const _is = new THREE.Vector3();
  const _ip = new THREE.Vector3();
  const _ic = new THREE.Color();
  const Z_AXIS = new THREE.Vector3(0, 0, 1);
  const center = new THREE.Vector3(0, ARRAY_Y, 0);
  const beam = makeBeam(SKY_R - 0.15, 0.32, ACCENT, 0.13);
  beam.position.copy(center);
  set.add(beam);

  // satellites on a sky arc: k=0 is the one being tracked
  const sats = [-1, 0, 1].map((k) => {
    const s = miniSat(1.2);
    set.add(s);
    return { s, k };
  });

  const crestAnchor = new THREE.Object3D();
  set.add(crestAnchor);
  labels.add('steer', patches[9], 'Antenna element', [0.0, 0.01, 0.05], 55, 90);
  labels.add('steer', chips[2], 'Delay chip', [0.15, -0.02, 0.1], -5, 70);
  labels.add('steer', bars[11], 'Delay per antenna', [0.05, 0.04, 0.0], -55, 60);
  labels.add('steer', crestAnchor, 'Combined wavefront', [0, 0, 0], 25, 60);
  labels.add('steer', sats[1].s, 'Tracked satellite', [0.1, 0.02, 0], 25, 50);

  const _p = new THREE.Vector3();
  return {
    group: set,
    parts: { patches, chips, bars, crests, beam },
    phase(u) {
      const th = steerAngle(u);
      const s = Math.sin(th);
      const c = Math.cos(th);
      const n = _p.set(s, c, 0);
      // element i lags by x_i*sin(th)/lambda cycles: the circles of every
      // element are then tangent to lines perpendicular to n (Huygens)
      const base = (u * WAVES_PER_LAP) % 1;
      let minDelay = Infinity;
      for (let i = 0; i < N_EL; i++) minDelay = Math.min(minDelay, elX(i) * s);
      _iq.identity();
      for (let i = 0; i < N_EL; i++) {
        const lag = (elX(i) * s) / LAMBDA;
        const a = (((base - lag) % 1) + 1) % 1;
        for (let m = 0; m < RINGS; m++) {
          const rad = (a + m) * LAMBDA;
          const r = Math.max(rad, 0.001);
          _im.compose(_ip.set(elX(i), ARRAY_Y + 0.008, 0), _iq, _is.set(r, r, r));
          const k = i * RINGS + m;
          rings.setMatrixAt(k, _im);
          const fade = 1 - rad / (RINGS * LAMBDA);
          rings.setColorAt(k, _ic.copy(RING_COL).multiplyScalar(0.32 * fade * fade));
        }
      }
      rings.instanceMatrix.needsUpdate = true;
      rings.instanceColor.needsUpdate = true;
      _iq.setFromAxisAngle(Z_AXIS, -th);
      for (let m = 0; m < RINGS; m++) {
        const d = (base + m) * LAMBDA;
        _im.compose(_ip.set(center.x + n.x * d, center.y + n.y * d, 0.001), _iq, _is.set(SLAB_W - 0.1, 0.018, 1));
        crests.setMatrixAt(m, _im);
        const fadeIn = win(d, 0.28, 0.7);
        const fadeOut = 1 - win(d, 1.5, RINGS * LAMBDA);
        crests.setColorAt(m, _ic.copy(CREST_COL).multiplyScalar(0.7 * fadeIn * fadeOut));
      }
      crests.instanceMatrix.needsUpdate = true;
      crests.instanceColor.needsUpdate = true;
      crestAnchor.position.set(center.x + n.x * 1.2, center.y + n.y * 1.2, 0);
      beam.quaternion.setFromUnitVectors(Y_AXIS, n);
      for (let i = 0; i < N_EL; i++) {
        const delay = elX(i) * s - minDelay; // 0 .. ~1.4 element-widths
        bars[i].scale.y = 0.008 + 0.2 * (delay / (EL_PITCH * (N_EL - 1)));
      }
      for (const { s: sat, k } of sats) {
        const a = th + k * 90 * D2R;
        sat.visible = Math.abs(a) < 74 * D2R;
        sat.position.set(Math.sin(a) * SKY_R, ARRAY_Y + Math.cos(a) * SKY_R, 0);
        sat.rotation.set(0, 0, -a);
      }
    },
  };
}

// ===========================================================================
// SET 3 — the globe
// ===========================================================================
const EARTH_R = 0.62;
const R_KM = 6371;
const LEO_R = EARTH_R * (1 + 550 / R_KM);
const GEO_R = EARTH_R * (1 + 35786 / R_KM);
const GLOBE_C = new THREE.Vector3(0, 2.05, 0);
const PLANES = 72;
const PER_PLANE = 22;
const INC = 53.05 * D2R;
const WALKER = (17 * 360) / (PLANES * PER_PLANE); // deg phase offset per plane
const CAP = 8.46 * D2R; // 25° elevation mask at 550 km
const USER = { lat: 38, lon: -38 }; // open Atlantic, a ship's dish
const GATE = { lat: 39.4, lon: -8.6 }; // central Portugal
const EQ_PIN = { lat: 0, lon: -50 };

// geographic -> three (matches SphereGeometry's equirect UV layout)
function geoDir(lat, lon, out = new THREE.Vector3()) {
  const la = lat * D2R;
  const lo = lon * D2R;
  return out.set(Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo));
}

// unit vector of satellite (plane j, slot k) at lap phase u
function satDir(j, k, u, out = new THREE.Vector3()) {
  const om = j * (360 / PLANES) * D2R;
  const nu = ((k + u) * (360 / PER_PLANE) + j * WALKER) * D2R;
  const x = Math.cos(om) * Math.cos(nu) - Math.sin(om) * Math.sin(nu) * Math.cos(INC);
  const y = Math.sin(om) * Math.cos(nu) + Math.cos(om) * Math.sin(nu) * Math.cos(INC);
  const z = Math.sin(nu) * Math.sin(INC);
  return out.set(x, z, -y);
}

function earthTexture() {
  const W = 2048;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const sea = ctx.createLinearGradient(0, 0, 0, H);
  sea.addColorStop(0, '#0d3550');
  sea.addColorStop(0.5, '#0b3f66');
  sea.addColorStop(1, '#0c2c47');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, W, H);
  // roughness twin of the colour map: glossy sea, matte land (green channel)
  const rc = document.createElement('canvas');
  rc.width = W / 2;
  rc.height = H / 2;
  const rctx = rc.getContext('2d');
  rctx.fillStyle = '#7c7c7c';
  rctx.fillRect(0, 0, W / 2, H / 2);
  const P = (lon, lat) => [((lon + 180) / 360) * W, ((90 - lat) / 180) * H];
  const jit = rng(11);
  const ROUGH = { '#3d6b3e': '#ebebeb', '#8a7b4e': '#f2f2f2', '#9eafbd': '#a8a8a8' };
  const poly = (pts, fill) => {
    const path = [];
    for (let i = 0; i < pts.length; i++) {
      const [lo0, la0] = pts[i];
      const [lo1, la1] = pts[(i + 1) % pts.length];
      const len = Math.hypot(lo1 - lo0, la1 - la0);
      for (let s = 0; s < 6; s++) {
        const t = s / 6;
        const amp = s === 0 ? 0 : Math.min(2.2, len * 0.09);
        path.push(P(lo0 + (lo1 - lo0) * t + (jit() - 0.5) * amp, la0 + (la1 - la0) * t + (jit() - 0.5) * amp));
      }
    }
    [
      [ctx, fill, 1],
      [rctx, ROUGH[fill], 0.5],
    ].forEach(([g, col, k]) => {
      g.fillStyle = col;
      g.beginPath();
      path.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k)));
      g.closePath();
      g.fill();
    });
  };
  ctx.filter = 'blur(2px)';
  rctx.filter = 'blur(2px)';
  const land = '#3d6b3e';
  const dry = '#8a7b4e';
  const ice = '#9eafbd';
  // coarse continents — recognisable, not cartographic
  poly([[-168, 66], [-140, 70], [-95, 72], [-80, 63], [-62, 58], [-55, 50], [-66, 44], [-76, 35], [-81, 25], [-97, 26], [-97, 18], [-87, 15], [-83, 9], [-78, 8], [-90, 14], [-105, 20], [-115, 30], [-124, 40], [-125, 49], [-135, 58], [-150, 60], [-165, 60]], land);
  poly([[-115, 30], [-105, 20], [-97, 26], [-100, 34], [-112, 37]], dry);
  poly([[-80, 9], [-72, 12], [-60, 9], [-50, 0], [-35, -6], [-40, -22], [-48, -28], [-58, -38], [-65, -42], [-68, -55], [-75, -50], [-73, -35], [-71, -18], [-81, -5]], land);
  poly([[-10, 36], [-9, 43], [-2, 44], [-5, 48], [0, 50], [5, 54], [8, 57], [5, 62], [15, 69], [28, 71], [40, 67], [40, 55], [30, 46], [28, 41], [23, 37], [15, 38], [10, 44], [3, 43], [-5, 36]], land);
  poly([[-6, 50], [1, 51], [2, 53], [-3, 58], [-6, 57], [-5, 54]], land);
  poly([[-17, 15], [-17, 21], [-10, 30], [-5, 36], [10, 37], [20, 32], [32, 31], [35, 28], [43, 12], [51, 12], [42, -2], [40, -15], [35, -25], [20, -35], [17, -29], [12, -17], [13, -5], [9, 4], [-8, 5], [-15, 10]], land);
  poly([[-15, 18], [-8, 29], [10, 33], [30, 30], [33, 22], [20, 14], [0, 14]], dry);
  poly([[28, 41], [40, 55], [40, 67], [60, 70], [80, 73], [110, 77], [140, 72], [170, 68], [180, 66], [160, 60], [142, 52], [130, 42], [122, 38], [121, 30], [110, 20], [106, 10], [100, 14], [98, 8], [92, 20], [80, 15], [77, 8], [72, 20], [60, 25], [57, 25], [50, 30], [48, 30], [44, 38], [36, 36]], land);
  poly([[35, 28], [43, 12], [52, 16], [58, 22], [50, 30], [36, 32]], dry);
  poly([[114, -22], [122, -18], [131, -12], [137, -12], [142, -11], [146, -19], [153, -26], [150, -37], [140, -38], [132, -32], [115, -34]], dry);
  poly([[-50, 62], [-42, 60], [-28, 69], [-24, 77], [-40, 81], [-56, 78], [-58, 70]], ice);
  ctx.fillStyle = ice;
  ctx.fillRect(0, P(0, -70)[1], W, H);
  rctx.fillStyle = ROUGH[ice];
  rctx.fillRect(0, P(0, -70)[1] / 2, W / 2, H / 2);
  ctx.filter = 'none';
  // seeded cloud wisps
  const rand = rng(7);
  ctx.globalAlpha = 0.07;
  ctx.strokeStyle = '#ffffff';
  for (let i = 0; i < 90; i++) {
    const y = rand() * H;
    const x0 = rand() * W;
    ctx.lineWidth = 2 + rand() * 5;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.bezierCurveTo(x0 + 80, y + 14, x0 + 160, y - 14, x0 + 260, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const rough = new THREE.CanvasTexture(rc);
  return { map: t, rough };
}

function pin(color, h = 0.035) {
  const g = new THREE.Group();
  const stem = rod(0.003, h, materials.chrome(), 8);
  g.add(stem);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), materials.glow(color, 2.2));
  head.position.y = h;
  g.add(head);
  return g;
}

function placeOnGlobe(obj, dir, r = EARTH_R) {
  obj.position.copy(dir).multiplyScalar(r).add(GLOBE_C);
  obj.quaternion.setFromUnitVectors(Y_AXIS, dir);
}

function buildGlobe(labels) {
  const set = new THREE.Group();
  set.name = 'globeSet';
  set.add(studioPlinth({ w: 2.3, d: 2.3 }));

  // stand
  const standMat = materials.chrome(0xc7cdd6);
  standMat.roughness = 0.3;
  const len = GLOBE_C.y - EARTH_R - PLINTH_H + 0.02;
  const stand = lathe(
    [[0.26, 0], [0.26, 0.03], [0.07, 0.08], [0.05, len - 0.2], [0.08, len - 0.12], [0.05, len - 0.02], [0.05, len]],
    standMat,
    32,
  );
  stand.position.y = PLINTH_H;
  set.add(stand);

  const tex = earthTexture();
  // roughnessMap multiplies: sea ~0.49, land ~0.92
  const earthMat = new THREE.MeshStandardMaterial({ map: tex.map, roughnessMap: tex.rough, roughness: 1, metalness: 0 });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 96, 64), earthMat);
  earth.position.copy(GLOBE_C);
  earth.castShadow = true;
  earth.receiveShadow = true;
  set.add(earth);
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_R * 1.02, 64, 48),
    new THREE.MeshBasicMaterial({ color: 0x8fc4ff, transparent: true, opacity: 0.12, side: THREE.BackSide, depthWrite: false }),
  );
  atmo.position.copy(GLOBE_C);
  atmo.userData.noOcclude = true;
  set.add(atmo);

  // ---- the shell: 1,584 instanced satellites ------------------------------
  const COUNT = PLANES * PER_PLANE;
  const satGeo = new THREE.IcosahedronGeometry(0.0045, 0);
  const satMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const shell = new THREE.InstancedMesh(satGeo, satMat, COUNT);
  shell.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shell.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3);
  shell.frustumCulled = false;
  shell.userData.noOcclude = true;
  set.add(shell);
  const DIM = new THREE.Color(0x8e98a6);
  const LIT = new THREE.Color(ACCENT).multiplyScalar(1.6);
  const HOP = new THREE.Color(LASER).multiplyScalar(1.4);

  // ---- pins ----------------------------------------------------------------
  const userDir = geoDir(USER.lat, USER.lon);
  const gateDir = geoDir(GATE.lat, GATE.lon);
  const eqDir = geoDir(EQ_PIN.lat, EQ_PIN.lon);
  const userPin = pin(ACCENT);
  placeOnGlobe(userPin, userDir);
  set.add(userPin);
  const gatePin = pin(0xffffff);
  placeOnGlobe(gatePin, gateDir);
  set.add(gatePin);
  const eqPin = pin(ACCENT, 0.02);
  placeOnGlobe(eqPin, eqDir);
  set.add(eqPin);

  // ---- your sky: the cap of the shell you can see above 25° ----------------
  const capGroup = new THREE.Group();
  placeOnGlobe(capGroup, userDir, 0);
  capGroup.position.copy(GLOBE_C);
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(LEO_R * 1.002, 48, 6, 0, TAU, 0, CAP),
    glowMat(ACCENT, 0.16),
  );
  cap.userData.noOcclude = true;
  capGroup.add(cap);
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(LEO_R * Math.sin(CAP), 0.0016, 6, 96),
    glowMat(ACCENT, 0.9),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = LEO_R * Math.cos(CAP);
  rim.userData.noOcclude = true;
  capGroup.add(rim);
  set.add(capGroup);

  // ---- GEO ring + its satellite --------------------------------------------
  const geoGroup = new THREE.Group();
  const geoRing = new THREE.Mesh(new THREE.TorusGeometry(GEO_R, 0.006, 6, 256), glowMat(0xffc27a, 0.5));
  geoRing.rotation.x = Math.PI / 2;
  geoRing.position.copy(GLOBE_C);
  geoRing.userData.noOcclude = true;
  geoGroup.add(geoRing);
  const geoSat = miniSat(0.9);
  geoSat.position.copy(eqDir).multiplyScalar(GEO_R).add(GLOBE_C);
  geoSat.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), eqDir.clone().negate());
  geoGroup.add(geoSat);
  const leoRing = new THREE.Mesh(new THREE.TorusGeometry(LEO_R, 0.003, 6, 192), glowMat(ACCENT, 0.6));
  leoRing.rotation.x = Math.PI / 2;
  leoRing.position.copy(GLOBE_C);
  leoRing.userData.noOcclude = true;
  geoGroup.add(leoRing);
  // guide lines + pulses
  const guideMat = glowMat(0xffffff, 0.12);
  const geoGuide = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 1, 6), guideMat);
  stretch(geoGuide, eqDir.clone().multiplyScalar(EARTH_R).add(GLOBE_C), geoSat.position);
  geoGuide.userData.noOcclude = true;
  geoGroup.add(geoGuide);
  const pulseGeo = new THREE.SphereGeometry(1, 16, 12);
  const geoPulse = new THREE.Mesh(pulseGeo, materials.glow(0xffc27a, 3));
  geoPulse.scale.setScalar(0.035);
  geoPulse.userData.noOcclude = true;
  geoGroup.add(geoPulse);
  const leoPulse = new THREE.Mesh(pulseGeo, materials.glow(ACCENT, 3));
  leoPulse.scale.setScalar(0.014);
  leoPulse.userData.noOcclude = true;
  geoGroup.add(leoPulse);
  const leoSatMark = miniSat(0.18);
  leoSatMark.position.copy(eqDir).multiplyScalar(LEO_R).add(GLOBE_C);
  leoSatMark.quaternion.copy(geoSat.quaternion);
  geoGroup.add(leoSatMark);
  set.add(geoGroup);

  // ---- laser route: user -> satellites -> gateway --------------------------
  // Chosen once at mid-lap by greedy hops (fore/aft in-plane, or to the
  // nearest satellite of an adjacent plane), each hop closing on the
  // satellite nearest the gateway.
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const nearest = (dir, u, planes = null) => {
    let best = null;
    let bd = Infinity;
    const js = planes ?? [...Array(PLANES).keys()];
    for (const j of js) {
      for (let k = 0; k < PER_PLANE; k++) {
        const d = satDir(j, k, u, tmp).angleTo(dir);
        if (d < bd) {
          bd = d;
          best = { j, k };
        }
      }
    }
    return best;
  };
  const up = nearest(userDir, 0.5);
  const down = nearest(gateDir, 0.5);
  const downDir = satDir(down.j, down.k, 0.5, new THREE.Vector3());
  const route = [up];
  for (let guard = 0; guard < 24; guard++) {
    const cur = route[route.length - 1];
    if (cur.j === down.j && cur.k === down.k) break;
    const curDir = satDir(cur.j, cur.k, 0.5, new THREE.Vector3());
    const cand = [
      { j: cur.j, k: (cur.k + 1) % PER_PLANE },
      { j: cur.j, k: (cur.k + PER_PLANE - 1) % PER_PLANE },
    ];
    for (const dj of [-1, 1]) {
      const j = (cur.j + dj + PLANES) % PLANES;
      cand.push(nearest(curDir, 0.5, [j]));
    }
    let best = cand[0];
    let bd = Infinity;
    for (const c of cand) {
      const d = satDir(c.j, c.k, 0.5, tmp2).angleTo(downDir);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    route.push(best);
  }
  const routeKey = new Set(route.map((r) => r.j * PER_PLANE + r.k));

  // one ring picked out for the shell step: the plane serving you
  const ringPts = [];
  for (let i = 0; i <= 256; i++) ringPts.push(satDir(up.j, (i / 256) * PER_PLANE, 0).multiplyScalar(LEO_R).add(GLOBE_C));
  const planeLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(ringPts),
    new THREE.LineBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  planeLine.userData.noOcclude = true;
  set.add(planeLine);
  const RING = new THREE.Color(0xffd58a).multiplyScalar(1.5);

  const laserMat = glowMat(LASER, 0.95);
  const radioMat = glowMat(0x3f8cff, 1);
  const cylGeo = new THREE.CylinderGeometry(0.0035, 0.0035, 1, 8);
  const links = route.slice(1).map(() => {
    const m = new THREE.Mesh(cylGeo, laserMat);
    m.userData.noOcclude = true;
    set.add(m);
    return m;
  });
  const upLink = new THREE.Mesh(cylGeo, radioMat);
  const downLink = new THREE.Mesh(cylGeo, radioMat);
  upLink.userData.noOcclude = true;
  downLink.userData.noOcclude = true;
  set.add(upLink, downLink);
  const packet = new THREE.Mesh(pulseGeo, materials.glow(0xffffff, 4));
  packet.scale.setScalar(0.012);
  packet.userData.noOcclude = true;
  set.add(packet);

  // faint background mesh of laser links around the route
  const routeMid = userDir.clone().add(gateDir).normalize();
  const meshPairs = [];
  for (let j = 0; j < PLANES; j++) {
    for (let k = 0; k < PER_PLANE; k++) {
      if (satDir(j, k, 0.5, tmp).angleTo(routeMid) > 26 * D2R) continue;
      meshPairs.push([j, k, j, (k + 1) % PER_PLANE]);
      const nb = nearest(satDir(j, k, 0.5, new THREE.Vector3()), 0.5, [(j + 1) % PLANES]);
      meshPairs.push([j, k, nb.j, nb.k]);
    }
  }
  const meshGeo = new THREE.BufferGeometry();
  const meshPos = new Float32Array(meshPairs.length * 6);
  meshGeo.setAttribute('position', new THREE.BufferAttribute(meshPos, 3));
  const meshLines = new THREE.LineSegments(
    meshGeo,
    new THREE.LineBasicMaterial({ color: LASER, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  meshLines.frustumCulled = false;
  meshLines.userData.noOcclude = true;
  set.add(meshLines);

  // ---- labels --------------------------------------------------------------
  const leoAnchor = new THREE.Object3D();
  leoAnchor.position.copy(leoSatMark.position);
  set.add(leoAnchor);
  const geoAnchor = new THREE.Object3D();
  geoAnchor.position.copy(geoSat.position);
  set.add(geoAnchor);
  const leoLabel = labels.add('orbits', leoAnchor, 'Starlink · 550 km', [0, 0, 0], 40, 70);
  const geoLabel = labels.add('orbits', geoAnchor, 'TV satellite · 35,786 km', [0, 0.04, 0], -25, 50);
  labels.add('shell', userPin, 'Your dish', [0, 0.04, 0], -35, 60);
  const capAnchor = new THREE.Object3D();
  capAnchor.position.set(LEO_R * Math.sin(CAP), LEO_R * Math.cos(CAP), 0);
  capGroup.add(capAnchor);
  labels.add('shell', capAnchor, 'Your sky (above 25°)', [0, 0, 0], 30, 60);
  const shellAnchor = new THREE.Object3D();
  shellAnchor.position.copy(geoDir(10, -5)).multiplyScalar(LEO_R).add(GLOBE_C);
  set.add(shellAnchor);
  labels.add('shell', shellAnchor, 'Satellites in 53° rings · 7.6 km/s', [0, 0, 0], 20, 60);
  labels.add('route', userPin, 'Your dish, at sea', [0, 0.02, 0], -55, 95);
  labels.add('route', gatePin, 'Ground station', [0, 0.04, 0], 35, 55);
  const laserAnchor = new THREE.Object3D();
  set.add(laserAnchor);
  labels.add('route', laserAnchor, 'Laser link · up to 200 Gbps', [0, 0, 0], 75, 55);

  // ---- state ---------------------------------------------------------------
  const state = { shell: 1, cap: false, route: false, packet: false, mesh: false, geo: false };
  const _q = new THREE.Quaternion();
  const _m = new THREE.Matrix4();
  const _s = new THREE.Vector3(1, 1, 1);
  const _v = new THREE.Vector3();
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _o = new THREE.Vector3();
  const pts = [];
  let lastTrips = -1;
  let lastPct = -1;

  const satWorld = (j, k, u, out) => satDir(j, k, u, out).multiplyScalar(LEO_R).add(GLOBE_C);

  return {
    group: set,
    parts: { earth, shell, cap: capGroup, geo: geoGroup, links, packet, route },
    set(s) {
      Object.assign(state, s);
      capGroup.visible = !!state.cap;
      planeLine.visible = !!state.cap;
      geoGroup.visible = !!state.geo;
      eqPin.visible = !!state.geo;
      userPin.visible = !state.geo;
      gatePin.visible = !!state.route;
      links.forEach((l) => (l.visible = !!state.route));
      upLink.visible = downLink.visible = !!state.route;
      packet.visible = !!state.packet;
      meshLines.visible = !!state.mesh;
      shell.visible = state.shell > 0;
    },
    phase(u) {
      // shell: each satellite moves one slot per lap
      let n = 0;
      // route tint follows the links' fade, so the re-plan at the wrap is clean
      const hl = state.route && win(u, 0.0, 0.06) * (1 - win(u, 0.94, 1.0)) > 0.5 ? routeKey : null;
      for (let j = 0; j < PLANES; j++) {
        for (let k = 0; k < PER_PLANE; k++) {
          satDir(j, k, u, _v);
          _q.setFromUnitVectors(Y_AXIS, _v); // nadir face toward Earth
          _o.copy(_v).multiplyScalar(LEO_R).add(GLOBE_C);
          _m.compose(_o, _q, _s);
          shell.setMatrixAt(n, _m);
          let col = DIM;
          if (state.cap && j === up.j) col = RING;
          if (state.cap && _v.angleTo(userDir) < CAP) col = LIT;
          if (hl && hl.has(n)) col = HOP;
          shell.setColorAt(n, col);
          n++;
        }
      }
      shell.instanceMatrix.needsUpdate = true;
      shell.instanceColor.needsUpdate = true;

      if (state.geo) {
        // GEO: 1 round trip per lap; LEO: 65 (35,786 / 550 = 65.07)
        const e = eqDir;
        const g = 1 - Math.abs(1 - 2 * u); // 0 -> 1 -> 0
        geoPulse.position.copy(e).multiplyScalar(EARTH_R + (GEO_R - EARTH_R) * g).add(GLOBE_C);
        const lt = u * 65;
        const lf = lt % 1;
        const l = 1 - Math.abs(1 - 2 * lf);
        leoPulse.position.copy(e).multiplyScalar(EARTH_R + (LEO_R - EARTH_R) * l).add(GLOBE_C);
        const trips = Math.min(65, Math.floor(lt) + 1);
        if (trips !== lastTrips) {
          lastTrips = trips;
          leoLabel.setText(`Starlink · 550 km · round trip ${trips}`);
        }
        const pct = Math.round(u * 100);
        if (pct !== lastPct) {
          lastPct = pct;
          geoLabel.setText(`TV satellite · 35,786 km · ${pct}% of one round trip`);
        }
      }

      if (state.route || state.packet) {
        // links fade at the wrap: the route is re-planned there
        const vis = win(u, 0.0, 0.06) * (1 - win(u, 0.94, 1.0));
        laserMat.opacity = 0.95 * vis;
        radioMat.opacity = 1 * vis;
        pts.length = 0;
        pts.push(_a.copy(userDir).multiplyScalar(EARTH_R).add(GLOBE_C).clone());
        route.forEach((r) => pts.push(satWorld(r.j, r.k, u, new THREE.Vector3())));
        pts.push(_b.copy(gateDir).multiplyScalar(EARTH_R).add(GLOBE_C).clone());
        stretch(upLink, pts[0], pts[1]);
        for (let i = 0; i < links.length; i++) stretch(links[i], pts[i + 1], pts[i + 2]);
        stretch(downLink, pts[pts.length - 2], pts[pts.length - 1]);
        const li = Math.min(1, links.length - 1);
        laserAnchor.position.addVectors(pts[li + 1], pts[li + 2]).multiplyScalar(0.5);
        // packet: rides the whole route once, between 0.08 and 0.9 of the lap
        const t = (u - 0.08) / 0.82;
        packet.visible = !!state.packet && t >= 0 && t <= 1;
        if (packet.visible) {
          let total = 0;
          for (let i = 1; i < pts.length; i++) total += pts[i].distanceTo(pts[i - 1]);
          let d = smooth(t) * 0.15 + t * 0.85;
          d *= total;
          for (let i = 1; i < pts.length; i++) {
            const seg = pts[i].distanceTo(pts[i - 1]);
            if (d <= seg || i === pts.length - 1) {
              packet.position.lerpVectors(pts[i - 1], pts[i], Math.min(1, d / seg));
              break;
            }
            d -= seg;
          }
        }
      }
      if (state.mesh) {
        meshLines.material.opacity = 0.28 * win(u, 0, 0.06) * (1 - win(u, 0.94, 1));
        for (let i = 0; i < meshPairs.length; i++) {
          const [j1, k1, j2, k2] = meshPairs[i];
          satWorld(j1, k1, u, _a);
          satWorld(j2, k2, u, _b);
          meshPos.set([_a.x, _a.y, _a.z, _b.x, _b.y, _b.z], i * 6);
        }
        meshGeo.attributes.position.needsUpdate = true;
      }
    },
  };
}

// ===========================================================================
// SET 4 — the satellite
// ===========================================================================
const SAT_S = 0.16; // units per metre
const BUS_L = 4.1 * SAT_S;
const BUS_W = 2.7 * SAT_S;
const BUS_T = 0.42 * SAT_S;
const WING_L = 12.8 * SAT_S;
const WING_W = 4.5 * SAT_S;
const SAT_Y = 1.95;

function solarTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3a404a';
  ctx.fillRect(0, 0, 1024, 256);
  const cw = 1024 / 40;
  const ch = 256 / 10;
  for (let i = 0; i < 40; i++) {
    for (let j = 0; j < 10; j++) {
      const g = ctx.createLinearGradient(i * cw, j * ch, (i + 1) * cw, (j + 1) * ch);
      g.addColorStop(0, '#16264a');
      g.addColorStop(1, '#0d1833');
      ctx.fillStyle = g;
      ctx.fillRect(i * cw + 1.2, j * ch + 1.2, cw - 2.4, ch - 2.4);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function arrayTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#25282e';
  ctx.fillRect(0, 0, 256, 320);
  ctx.fillStyle = '#5a5f68';
  for (let y = 8; y < 320; y += 11) {
    for (let x = 8 + ((y / 11) % 2) * 5.5; x < 250; x += 11) {
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, TAU);
      ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function buildSat(labels) {
  const set = new THREE.Group();
  set.name = 'satSet';
  set.add(studioPlinth({ w: 1.6, d: 1.2 }));
  const mast = rod(0.016, SAT_Y - PLINTH_H - 0.02, materials.polymer(0x1c1e22), 16);
  mast.position.set(0, PLINTH_H, -BUS_T / 2 - 0.12);
  set.add(mast);
  const mastBase = lathe([[0.22, 0], [0.22, 0.03], [0.05, 0.07], [0.045, 0.08]], materials.chrome(0xc7cdd6), 32);
  mastBase.position.set(0, PLINTH_H, mast.position.z);
  set.add(mastBase);

  // satellite frame: X = long axis (wings), Y = width, +Z = nadir (Earth face)
  const sat = new THREE.Group();
  sat.position.set(0, SAT_Y, 0);
  set.add(sat);
  const arm = rod(0.025, 0.12, materials.chrome(0xc7cdd6), 12);
  arm.rotation.x = Math.PI / 2;
  arm.position.set(0, 0, -BUS_T / 2 - 0.12);
  sat.add(arm);

  const busMat = materials.paintedMetal(0x30343b);
  busMat.roughness = 0.55;
  busMat.clearcoat = 0.25;
  const bus = beveledBox(BUS_L, BUS_W, BUS_T, busMat, 0.012);
  sat.add(bus);
  // silver structural edge
  const edgeMat = materials.aluminum(0xbfc5cc);
  edgeMat.roughness = 0.75;
  const edge = beveledBox(BUS_L + 0.012, BUS_W + 0.012, BUS_T * 0.35, edgeMat, 0.006);
  sat.add(edge);

  // nadir face: four user phased arrays + two gateway dishes
  const arrMat = new THREE.MeshPhysicalMaterial({ map: arrayTexture(), roughness: 0.55, metalness: 0.2 });
  const arrays = new THREE.Group();
  [[-0.2, -0.095], [-0.2, 0.095], [-0.04, -0.095], [-0.04, 0.095]].forEach(([x, y]) => {
    const a = beveledBox(0.145, 0.175, 0.014, arrMat, 0.004);
    a.position.set(x, y, BUS_T / 2 + 0.007);
    arrays.add(a);
  });
  sat.add(arrays);
  const dishMat = materials.paintedMetal(0xe8eaed);
  dishMat.metalness = 0.05;
  dishMat.roughness = 0.6;
  dishMat.clearcoat = 0.1;
  dishMat.side = THREE.DoubleSide;
  const gwDishes = [];
  [-0.1, 0.1].forEach((y) => {
    const g = new THREE.Group();
    g.position.set(0.19, y, BUS_T / 2 + 0.02);
    const gimbal = rod(0.012, 0.025, edgeMat, 12);
    gimbal.rotation.x = Math.PI / 2;
    gimbal.position.z = -0.02;
    g.add(gimbal);
    const prof = [];
    for (let i = 0; i <= 10; i++) {
      const r = (i / 10) * 0.06;
      prof.push([r, (r * r) / (4 * 0.05)]);
    }
    const d = lathe(prof, dishMat, 32);
    d.rotation.x = Math.PI / 2;
    g.add(d);
    const feed = rod(0.004, 0.045, edgeMat, 6);
    feed.rotation.x = Math.PI / 2;
    g.add(feed);
    sat.add(g);
    gwDishes.push(g);
  });

  // three laser terminals: fore (+Y edge), aft (-Y edge), cross-plane (+X/+Y corner)
  const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0d12, roughness: 0.1, metalness: 0.3, clearcoat: 1 });
  const laserBeams = [];
  const lasers = [];
  const mkLaser = (pos, dir) => {
    const g = new THREE.Group();
    g.position.copy(pos);
    g.quaternion.setFromUnitVectors(Y_AXIS, dir);
    const body = rod(0.032, 0.045, edgeMat, 20);
    g.add(body);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 12, 0, TAU, 0, Math.PI / 2), lensMat);
    dome.position.y = 0.045;
    const lens = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 8, 32), materials.glow(LASER, 2.5));
    lens.rotation.x = Math.PI / 2;
    lens.position.y = 0.047;
    g.add(lens);
    g.add(dome);
    const beam = makeBeam(0.4, 0.006, LASER, 0.9);
    // flipped like the cone, so the alpha ramp is opaque at the terminal
    beam.geometry = new THREE.CylinderGeometry(0.007, 0.007, 0.4, 8, 1, true).rotateX(Math.PI).translate(0, 0.2, 0);
    beam.position.y = 0.07;
    g.add(beam);
    laserBeams.push(beam);
    lasers.push(g);
    sat.add(g);
  };
  mkLaser(new THREE.Vector3(-0.12, BUS_W / 2 + 0.002, 0), new THREE.Vector3(0, 1, 0));
  mkLaser(new THREE.Vector3(0.12, -BUS_W / 2 - 0.002, 0), new THREE.Vector3(0, -1, 0));
  mkLaser(new THREE.Vector3(BUS_L / 2 - 0.06, BUS_W / 2 - 0.02, BUS_T / 2 + 0.002), new THREE.Vector3(0.35, 0.55, 0.75).normalize());

  // argon Hall thruster on the +Y edge: annular channel + violet plume
  const thr = new THREE.Group();
  thr.position.set(0.12, BUS_W / 2 + 0.002, 0);
  const thrBody = lathe([[0.03, 0], [0.034, 0.01], [0.034, 0.035], [0.028, 0.04]], edgeMat, 28);
  thr.add(thrBody);
  const channel = new THREE.Mesh(new THREE.RingGeometry(0.011, 0.026, 32), materials.glow(0xb79bff, 2.4));
  channel.rotation.x = -Math.PI / 2;
  channel.position.y = 0.041;
  thr.add(channel);
  const plume = makeBeam(0.26, 0.07, 0x9a7dff, 0.45);
  plume.position.y = 0.042;
  thr.add(plume);
  sat.add(thr);
  const baffleMat = materials.polymer(0x15171b);
  [-0.22, -0.16].forEach((x, i) => {
    const st = new THREE.Group();
    st.position.set(x, BUS_W / 2, -BUS_T / 4);
    st.rotation.x = -0.35 - i * 0.2;
    const body = beveledBox(0.04, 0.03, 0.04, edgeMat, 0.006);
    body.position.y = 0.015;
    st.add(body);
    const baffle = lathe([[0.012, 0], [0.014, 0.004], [0.02, 0.05], [0.017, 0.05], [0.011, 0.006]], baffleMat, 24);
    baffle.position.y = 0.03;
    st.add(baffle);
    sat.add(st);
  });

  // solar wings on booms, tilting about X to follow the sun
  const solarMat = new THREE.MeshPhysicalMaterial({
    map: solarTexture(),
    roughness: 0.38,
    metalness: 0.15,
    clearcoat: 0.12,
    clearcoatRoughness: 0.35,
  });
  const backMat = materials.polymer(0xd8dadf);
  const wings = [];
  [-1, 1].forEach((s) => {
    const boom = rod(0.012, 0.09, edgeMat, 10);
    boom.rotation.z = (-s * Math.PI) / 2;
    boom.position.set(s * BUS_L / 2, 0, -BUS_T / 2 + 0.01);
    sat.add(boom);
    const pivot = new THREE.Group();
    pivot.position.set(s * (BUS_L / 2 + 0.09), 0, -BUS_T / 2 + 0.01);
    sat.add(pivot);
    const front = beveledBox(WING_L, WING_W, 0.006, solarMat, 0.003);
    front.position.set((s * WING_L) / 2, 0, 0.003);
    // thin panels self-shadow into acne that flickers with tiny tilts
    front.castShadow = false;
    front.receiveShadow = false;
    pivot.add(front);
    const back = box(WING_L, WING_W, 0.004, backMat);
    back.position.set((s * WING_L) / 2, 0, -0.002);
    pivot.add(back);
    // stiffener rails
    [-1, 1].forEach((e) => {
      const r = beveledBox(WING_L, 0.014, 0.017, edgeMat, 0.004); // proud of the cell face: no z-fight
      r.position.set((s * WING_L) / 2, (e * WING_W) / 2, 0);
      pivot.add(r);
    });
    wings.push(pivot);
  });

  labels.add('sat', wings[1].children[0], 'Solar wing · ~12.8 m', [-0.2, -0.22, 0.01], -25, 55);
  labels.add('sat', arrays.children[2], 'Phased arrays (to users)', [0, -0.05, 0.01], -40, 70);
  labels.add('sat', gwDishes[0], 'Gateway antennas', [0, 0, 0.02], -20, 75);
  labels.add('sat', lasers[2], 'Laser terminal', [0, 0.04, 0], 30, 60);
  labels.add('sat', thr, 'Argon Hall thruster', [0, 0.05, 0], 70, 60);

  return {
    group: set,
    parts: { sat, wings, lasers, thruster: thr, arrays },
    phase(u) {
      sat.rotation.y = 14 * D2R * Math.sin(u * TAU); // slow display sway
      const tilt = 18 * D2R * Math.sin(u * TAU);
      wings.forEach((w) => (w.rotation.x = tilt));
      const flick = 0.85 + 0.15 * Math.sin(u * TAU * 6);
      plume.material.opacity = 0.45 * flick;
      channel.material.emissiveIntensity = 2.2 + 0.6 * Math.sin(u * TAU * 6);
      laserBeams.forEach((b, i) => (b.material.opacity = 0.75 + 0.2 * Math.sin(u * TAU * 4 + i * 2)));
    },
  };
}

// ===========================================================================
// SET 5 — the gateway
// ===========================================================================
const GW_SKY_R = 2.7;
const GW_SKY_C = new THREE.Vector3(0, 0.35, -0.2);
const TRACK = 0.8; // fraction of a lap spent tracking; the rest is slewing back

function buildGateway(labels) {
  const set = new THREE.Group();
  set.name = 'gatewaySet';
  set.add(studioPlinth({ w: 3.8, d: 2.0 }));
  const padY = PLINTH_H + 0.02;
  // poured slab: the albedo map's lift joints read as saw-cut control joints
  const padTex = concreteAlbedoMap().clone();
  padTex.needsUpdate = true;
  padTex.wrapS = padTex.wrapT = THREE.RepeatWrapping;
  padTex.repeat.set(3, 1.5);
  padTex.colorSpace = THREE.SRGBColorSpace;
  const padMat = new THREE.MeshStandardMaterial({ color: 0x9a9c9f, map: padTex, roughness: 0.9, metalness: 0 });
  const pad = beveledBox(3.4, 0.04, 1.7, padMat, 0.01);
  pad.position.set(0, padY, 0);
  pad.receiveShadow = true;
  set.add(pad);
  const top = padY + 0.02;

  // fence
  const postMat = materials.aluminum(0x9aa1a9);
  postMat.roughness = 0.7;
  const fenceTex = (() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.strokeStyle = 'rgba(200,205,212,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 32);
    ctx.lineTo(32, 0);
    ctx.lineTo(64, 32);
    ctx.lineTo(32, 64);
    ctx.closePath();
    ctx.stroke();
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  })();
  const FW = 3.3;
  const FD = 1.6;
  const FH = 0.26;
  const fenceSide = (len, rotY, pos) => {
    const t = fenceTex.clone();
    t.needsUpdate = true;
    t.repeat.set(len / 0.05, FH / 0.05);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(len, FH),
      new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.5 }),
    );
    m.rotation.y = rotY;
    m.position.copy(pos);
    m.userData.noOcclude = true;
    set.add(m);
  };
  fenceSide(FW, 0, new THREE.Vector3(0, top + FH / 2, -FD / 2));
  fenceSide(FW, 0, new THREE.Vector3(0, top + FH / 2, FD / 2));
  fenceSide(FD, Math.PI / 2, new THREE.Vector3(-FW / 2, top + FH / 2, 0));
  fenceSide(FD, Math.PI / 2, new THREE.Vector3(FW / 2, top + FH / 2, 0));
  for (let i = 0; i <= 8; i++) {
    const x = -FW / 2 + (i / 8) * FW;
    [-1, 1].forEach((s) => {
      const p = rod(0.008, FH + 0.02, postMat, 8);
      p.position.set(x, top, (s * FD) / 2);
      set.add(p);
    });
  }
  for (let i = 1; i < 4; i++) {
    const z = -FD / 2 + (i / 4) * FD;
    [-1, 1].forEach((s) => {
      const p = rod(0.008, FH + 0.02, postMat, 8);
      p.position.set((s * FW) / 2, top, z);
      set.add(p);
    });
  }

  // equipment shelter
  const shelter = beveledBox(0.42, 0.26, 0.3, materials.polymer(0xd0d3d6), 0.015);
  shelter.position.set(1.35, top + 0.13, -0.45);
  set.add(shelter);
  const hvac = beveledBox(0.12, 0.08, 0.04, materials.polymer(0x8a8f96), 0.01);
  hvac.position.set(1.35, top + 0.14, -0.28);
  set.add(hvac);

  // radomes: 2 rows x 4, checkerboard into two tracking groups
  const domeMat = materials.polymer(0xf2f3f5);
  domeMat.roughness = 0.5;
  const ghostDomeMat = materials.polymer(0xf2f3f5);
  setGhost(ghostDomeMat, 1, { floor: 0.42 });
  ghostDomeMat.roughness = 0.25;
  const baseMat = materials.polymer(0xb4b8bd);
  const dishMat = materials.paintedMetal(0xeceef0);
  dishMat.metalness = 0.05;
  dishMat.roughness = 0.55;
  dishMat.clearcoat = 0.1;
  dishMat.side = THREE.DoubleSide;
  const yokeMat = materials.aluminum(0xaeb5bd);
  yokeMat.roughness = 0.7;
  const DOME_R = 0.29;
  const antennas = [];
  const xs = [-1.35, -0.65, 0.05, 0.75];
  const zs = [-0.38, 0.38];
  zs.forEach((z, zi) => {
    xs.forEach((x, xi) => {
      const grp = (xi + zi) % 2;
      const ghost = zi === 1 && (xi === 2 || xi === 3);
      const g = new THREE.Group();
      g.position.set(x, top, z);
      set.add(g);
      const base = lathe([[0.25, 0], [0.25, 0.1], [0.23, 0.11]], baseMat, 40);
      g.add(base);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(DOME_R, 48, 32, 0, TAU, 0, Math.PI * 0.62),
        ghost ? ghostDomeMat : domeMat,
      );
      dome.position.y = 0.11 + DOME_R * 0.37;
      dome.castShadow = !ghost;
      if (ghost) dome.userData.noOcclude = true;
      g.add(dome);
      // pedestal -> azimuth yoke -> elevation cradle -> dish
      const ped = rod(0.03, 0.14, yokeMat, 16);
      ped.position.y = 0.1;
      g.add(ped);
      const az = new THREE.Group();
      az.position.y = 0.26;
      g.add(az);
      const yoke = beveledBox(0.1, 0.05, 0.05, yokeMat, 0.01);
      az.add(yoke);
      const el = new THREE.Group();
      el.position.y = 0.03;
      az.add(el);
      const prof = [];
      for (let i = 0; i <= 12; i++) {
        const r = (i / 12) * 0.2;
        prof.push([r, (r * r) / (4 * 0.11)]);
      }
      const dish = lathe(prof, dishMat, 40);
      dish.position.y = 0.01;
      el.add(dish);
      const horn = lathe([[0.012, 0], [0.02, 0.03]], yokeMat, 16);
      horn.position.y = 0.11 - 0.02;
      el.add(horn);
      [0, 1, 2].forEach((i) => {
        const a = (i / 3) * TAU;
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 1, 6), yokeMat);
        stretch(strut, new THREE.Vector3(Math.cos(a) * 0.17, 0.08, Math.sin(a) * 0.17), new THREE.Vector3(0, 0.1, 0));
        el.add(strut);
      });
      antennas.push({ g, az, el, grp, ghost, x, z });
    });
  });

  // sky passes: group 0 and group 1 each track their own train, half a lap apart
  const passes = [
    { a: new THREE.Vector3(-0.92, 0.38, -0.1).normalize(), b: new THREE.Vector3(0.75, 0.45, -0.5).normalize(), off: 0 },
    { a: new THREE.Vector3(-0.5, 0.42, -0.75).normalize(), b: new THREE.Vector3(0.95, 0.32, 0.05).normalize(), off: 0.5 },
  ];
  const slerpDir = (a, b, t, out) => {
    const ang = a.angleTo(b);
    const s = Math.sin(ang);
    return out
      .copy(a)
      .multiplyScalar(Math.sin((1 - t) * ang) / s)
      .addScaledVector(b, Math.sin(t * ang) / s);
  };
  const trains = passes.map((p) => {
    const sats = [0, 1].map(() => {
      const s = miniSat(0.75);
      set.add(s);
      return s;
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 8), glowMat(ACCENT, 0.6));
    beam.userData.noOcclude = true;
    set.add(beam);
    const cone = makeBeam(1, 0.32, ACCENT, 0.1);
    set.add(cone);
    return { ...p, sats, beam, cone };
  });

  // fiber: from the ghosted group-0 dish's base to the shelter and off the plinth
  const gA = antennas.find((a) => a.ghost && a.grp === 0) ?? antennas[6];
  const fiberPts = [
    [gA.x, top + 0.005, gA.z],
    [gA.x + 0.35, top + 0.005, gA.z - 0.05],
    [1.1, top + 0.005, 0.0],
    [1.35, top + 0.005, -0.28],
    [1.55, top + 0.005, -0.6],
    [1.75, top + 0.005, -0.72],
    [1.93, top - 0.02, -0.8],
    [2.0, 0.02, -0.84],
    [2.6, 0.012, -1.0],
  ];
  const fiber = tubeAlong(fiberPts, 0.009, materials.glow(0xffb36b, 0.6), { tubularSegments: 160 });
  fiber.userData.noOcclude = true;
  set.add(fiber);
  const fiberCurve = fiber.userData.curve;
  const fiberDots = [];
  const dotGeo = new THREE.SphereGeometry(0.016, 12, 8);
  for (let i = 0; i < 6; i++) {
    const d = new THREE.Mesh(dotGeo, materials.glow(0xffe0b8, 3));
    d.userData.noOcclude = true;
    set.add(d);
    fiberDots.push(d);
  }
  const beamDots = [];
  for (let i = 0; i < 4; i++) {
    const d = new THREE.Mesh(dotGeo, materials.glow(0xffffff, 3));
    d.userData.noOcclude = true;
    set.add(d);
    beamDots.push(d);
  }

  const ghostA = antennas.find((a) => a.ghost && a.grp === 0);
  const ghostB = antennas.find((a) => a.ghost && a.grp === 1);
  labels.add('gateway', antennas[3].g, 'Radome', [0.12, 0.55, 0.1], 50, 45);
  labels.add('gateway', ghostA.el, 'Tracking dish', [0.12, 0.06, 0], -30, 70);
  labels.add('gateway', shelter, 'Equipment shelter', [0, 0.16, 0], 60, 50);
  labels.add('gateway', set, 'Fiber to the internet', [2.0, 0.05, -0.84], -30, 45);

  const _d = new THREE.Vector3();
  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  return {
    group: set,
    parts: { antennas, trains, fiber },
    phase(u) {
      trains.forEach((tr, ti) => {
        const f = (((u + tr.off) % 1) + 1) % 1;
        // satellites on this pass: p = (f + k) / TRACK, k = 0 (current), -1 (next)
        tr.sats.forEach((s, si) => {
          const p = (f - si) / TRACK;
          s.visible = p > -0.12 && p < 1.18;
          slerpDir(tr.a, tr.b, Math.min(1.25, Math.max(-0.25, p)), _d);
          s.position.copy(_d).multiplyScalar(GW_SKY_R).add(GW_SKY_C);
          s.lookAt(GW_SKY_C);
          s.rotateX(-Math.PI / 2);
        });
        // where this group's dishes point: track, then slew back
        let aim;
        const tracking = f < TRACK;
        if (tracking) aim = slerpDir(tr.a, tr.b, f / TRACK, _d);
        else aim = slerpDir(tr.b, tr.a, smooth((f - TRACK) / (1 - TRACK)), _d);
        const azA = Math.atan2(aim.x, aim.z);
        const elA = Math.asin(Math.min(1, aim.y));
        antennas.forEach((a) => {
          if (a.grp !== ti) return;
          a.az.rotation.y = azA;
          a.el.rotation.x = Math.PI / 2 - elA;
        });
        // downlink: tracked satellite -> centre of the group
        const sat = tr.sats[0];
        const vis = tracking ? win(f, 0, 0.05) * (1 - win(f, TRACK - 0.05, TRACK)) : 0;
        tr.beam.visible = tr.cone.visible = vis > 0.001;
        const ghost = ti === 0 ? ghostA : ghostB;
        _t.set(ghost.x, top + 0.3, ghost.z);
        stretch(tr.beam, sat.position, _t);
        tr.beam.material.opacity = 0.6 * vis;
        tr.cone.position.copy(sat.position);
        tr.cone.quaternion.setFromUnitVectors(Y_AXIS, _p.subVectors(_t, sat.position).normalize());
        tr.cone.scale.set(1, sat.position.distanceTo(_t) + 0.3, 1);
        tr.cone.material.opacity = 0.1 * vis;
        if (ti === 0) {
          beamDots.forEach((d, i) => {
            const q = (u * 8 + i / beamDots.length) % 1;
            d.visible = vis > 0.3;
            d.position.lerpVectors(sat.position, _t, q);
          });
        }
      });
      fiberDots.forEach((d, i) => {
        const q = (u * 3 + i / fiberDots.length) % 1;
        fiberCurve.getPointAt(q, d.position);
      });
    },
  };
}

// ===========================================================================
// assembly
// ===========================================================================
export function buildStarlink({ scene }) {
  const root = new THREE.Group();
  scene.add(root);
  const labels = calloutSets(['exterior', 'inside', 'orbits', 'shell', 'steer', 'sat', 'route', 'gateway']);

  const dish = buildDish(labels);
  const steer = buildSteer(labels);
  const globe = buildGlobe(labels);
  const sat = buildSat(labels);
  const gateway = buildGateway(labels);
  const sets = { dish, steer, globe, sat, gateway };
  Object.values(sets).forEach((s) => root.add(s.group));
  skipTransparentInPrepass(root);

  let view = 'dish';
  let u = 0;
  const handles = {
    group: root,
    parts: { dish: dish.parts, steer: steer.parts, globe: globe.parts, sat: sat.parts, gateway: gateway.parts },
    setLabels: labels.setLabels,
    // pin EVERYTHING a step depends on (pre-flight #4)
    set({
      view: v = 'dish',
      reveal = 0,
      explode = 0,
      beam = 0,
      shell = 1,
      cap = false,
      route = false,
      packet = false,
      mesh = false,
      geo = false,
    } = {}) {
      view = v;
      for (const [k, s] of Object.entries(sets)) showSet(s.group, k === view);
      dish.setReveal(reveal);
      dish.setExplode(explode);
      dish.setBeam(beam);
      globe.set({ shell, cap, route, packet, mesh, geo });
      handles.setPhase(u);
    },
    setPhase(t) {
      u = ((t % 1) + 1) % 1;
      sets[view].phase(u);
    },
  };
  handles.set({ view: 'dish' });
  return handles;
}
