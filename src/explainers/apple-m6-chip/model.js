import * as THREE from 'three';
import { materials } from '../../framework/parts.js';
import { beveledBox } from '../../framework/geometry.js';
import { clamp01, smooth, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// Apple M6, product-shot straight on the studio floor: one package substrate
// carrying the polished SoC die and two black unified-memory packages a few
// millimetres beside it. Reveal ghosts the die's silicon backside to show the
// floorplan, and the memory moulding to show the stacked DRAM dies inside.
//
// Reference facts (Apple Newsroom, Aug 25 2026; Wikipedia "Apple M6"):
//  - TSMC 2 nm. 12-core CPU = 2 super + 4 performance + 6 efficiency cores.
//  - 12-core GPU with a Neural Accelerator in each core.
//  - Dual 16-core Neural Engine; "system frameworks can automatically utilize
//    both engines simultaneously". Up to 2x peak compute.
//  - Up to 32 GB unified memory (16 / 24 / 32), up to 170 GB/s.
//  - Apple publishes NO die shot, die size, SLC size, memory part or package
//    count. The floorplan below is an honest ILLUSTRATION of the published
//    block counts; the two memory packages beside the die follow every base
//    M-series package so far (M1–M5).
//
// ---------------------------------------------------------------------------
// Proportions. ONE scale: 1 scene unit = 10 mm.
//   substrate 32 x 23 mm, die 13.6 x 11.6 mm (~158 mm^2), each memory
//   package 8.6 x 10 mm, die-to-memory gap 3.5 mm. Heights are true-ish:
//   0.8 mm substrate, 0.5 mm die, 1.0 mm memory moulding.
// ---------------------------------------------------------------------------
const BALL_H = 0.014; // BGA solder-ball standoff under the substrate
const PKG_Y = BALL_H;

const SUB_L = 3.2; // along X
const SUB_W = 2.3; // along Z
const SUB_H = 0.08;

const DIE_L = 1.36;
const DIE_W = 1.16;
const DIE_H = 0.05;
const DIE_X = -0.62;
const DIE_Y0 = SUB_H + 0.012; // die underside (bumps + underfill below it)
const DIE_TOP = DIE_Y0 + DIE_H;
const FLOOR_Y = DIE_Y0 + 0.012; // floorplan plates, seen through the ghosted backside
const FLOOR_H = 0.008;

const MEM_L = 0.86;
const MEM_W = 1.0;
const MEM_H = 0.1;
const MEM_X = 0.84;
const MEM_ZS = [-0.56, 0.56]; // [far, near]
const MEM_TOP = SUB_H + MEM_H;

const FLOW_Y = DIE_TOP + 0.022; // traffic rides just above the ghosted die

// die-local floorplan rectangles: [x0, x1, z0, z1]; memory sits on +X
const R_MC = [
  [0.56, 0.66, -0.54, -0.03],
  [0.56, 0.66, 0.03, 0.54],
];
const R_GPU = [-0.64, -0.12, -0.54, 0.36];
const R_MEDIA = [-0.64, -0.12, 0.4, 0.54];
const R_SLC = [-0.08, 0.52, -0.09, 0.05];
const R_NE = [
  [-0.08, 0.205, 0.09, 0.54],
  [0.235, 0.52, 0.09, 0.54],
];
const R_CPU = [-0.08, 0.52, -0.54, -0.12];

const ACCENT = 0x8ab4ff;
const CPU_COLOR = 0x6ee7d0;
const GPU_COLOR = 0xa58bff;
const NA_COLOR = 0xffb36b;
const NE_COLOR = 0xff9a4a;
const SLC_COLOR = 0x4f9fe0;
const MC_COLOR = 0xe6c45a;
const MEDIA_COLOR = 0x7fd18b;
const DATA_COLOR = 0xcfe2ff;
const SUM_COLOR = 0xffc27a;

// Neural Engine macro insert
const INS_P = 0.3; // MAC cell pitch
const INS_N = 4; // 4 x 4 cells
const INS_HALF = 0.68;
const INS_POS = new THREE.Vector3(-0.42, 1.12, 0.16); // pkg-local
const INS_TICKS = 7; // whole ticks per lap — odd, so 20%/70% seeks don't alias
const HERO_NE = { grid: 0, i: 2, j: 1 }; // the core the insert enlarges

const frac = (x) => x - Math.floor(x);
const rectCenter = (r) => [(r[0] + r[1]) / 2, (r[2] + r[3]) / 2];

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function etchTexture(lines, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round((1024 * h) / w);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const { text, size, y, weight = 600, alpha = 1, x = 0.04 } of lines) {
    ctx.font = `${weight} ${Math.round(canvas.height * size)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = `rgba(214, 220, 230, ${alpha})`;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width * x, canvas.height * y);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function etchPlate(lines, w, h) {
  const mat = new THREE.MeshBasicMaterial({
    map: etchTexture(lines, w, h),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 3;
  return mesh;
}

function glowPlate(w, d, color, intensity, h = FLOOR_H) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x0f1216,
    emissive: color,
    emissiveIntensity: intensity,
    metalness: 0.15,
    roughness: 0.5,
  });
  const mesh = beveledBox(w, h, d, mat, Math.min(0.003, h / 2.2));
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.base = intensity;
  return mesh;
}

// A stream of dots riding a curve. Dots share one geometry + material; the
// ends fade by SCALE so the whole stream can share a material. Positions
// update unconditionally (verify.mjs seeks steps without activating them).
function makeStream(parent, points, n, color, radius = 0.022) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...p)),
    false,
    'catmullrom',
    0.3,
  );
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    toneMapped: false,
  });
  const geo = new THREE.SphereGeometry(radius, 10, 8);
  const dots = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.userData.noOcclude = true;
    m.castShadow = false;
    parent.add(m);
    dots.push(m);
  }
  // a faint trace so the route reads even between dots
  const trace = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 64, radius * 0.28, 6, false),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  trace.userData.noOcclude = true;
  parent.add(trace);

  function set(phase, on, gain = 1) {
    trace.visible = on && gain > 0.01;
    trace.material.opacity = 0.35 * gain;
    dots.forEach((m, i) => {
      const u = frac(phase + i / n);
      m.position.copy(curve.getPointAt(u));
      const env = Math.sin(Math.PI * u);
      const s = Math.max(0.001, Math.sqrt(env) * gain);
      m.scale.setScalar(s);
      m.visible = on && gain > 0.01;
    });
  }
  return { curve, dots, trace, set };
}

// ---------------------------------------------------------------------------
export function buildM6({ scene }) {
  const group = new THREE.Group();
  scene.add(group);

  const spinGroup = new THREE.Group();
  group.add(spinGroup);

  const pkgGroup = new THREE.Group();
  pkgGroup.position.y = PKG_Y;
  spinGroup.add(pkgGroup);

  const labels = calloutSets(['package', 'anatomy', 'floor', 'handoff', 'bandwidth', 'mac', 'dual']);

  // =========================================================================
  // Substrate, solder balls, capacitors
  // =========================================================================
  const substrateMat = new THREE.MeshPhysicalMaterial({
    color: 0x1b211e,
    metalness: 0,
    roughness: 0.58,
    clearcoat: 0.25,
    clearcoatRoughness: 0.5,
  });
  const substrate = beveledBox(SUB_L, SUB_H, SUB_W, substrateMat, 0.012);
  substrate.position.y = SUB_H / 2;
  substrate.receiveShadow = true;
  pkgGroup.add(substrate);

  // gold fiducials in two corners
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd8b25e, metalness: 1, roughness: 0.32 });
  for (const [x, z] of [
    [-1.48, -1.03],
    [1.48, 1.03],
  ]) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.004, 20), goldMat);
    f.position.set(x, SUB_H + 0.002, z);
    pkgGroup.add(f);
  }

  // BGA balls (only their edge rows ever show)
  {
    const cols = 34;
    const rows = 24;
    const balls = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.024, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xb9bcc0, metalness: 1, roughness: 0.35 }),
      cols * rows,
    );
    const d = new THREE.Object3D();
    let k = 0;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        d.position.set((i - (cols - 1) / 2) * 0.09, -BALL_H / 2, (j - (rows - 1) / 2) * 0.09);
        d.updateMatrix();
        balls.setMatrixAt(k++, d.matrix);
      }
    }
    balls.instanceMatrix.needsUpdate = true;
    balls.castShadow = false;
    pkgGroup.add(balls);
  }

  // decoupling capacitors: ceramic bodies + silver terminations, instanced
  const capSpots = [];
  for (let i = 0; i < 9; i++) capSpots.push([-1.46, -0.86 + i * 0.215, true]); // left column
  for (let i = 0; i < 11; i++) capSpots.push([-1.2 + i * 0.13, -1.0, false]); // far row
  for (let i = 0; i < 11; i++) capSpots.push([-1.2 + i * 0.13, 1.0, false]); // near row
  for (let i = 0; i < 7; i++) capSpots.push([1.44, -0.84 + i * 0.28, true]); // right column
  {
    const bodies = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.05, 0.026, 0.034),
      new THREE.MeshStandardMaterial({ color: 0x9a8566, roughness: 0.6, metalness: 0 }),
      capSpots.length,
    );
    const ends = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.016, 0.03, 0.036),
      new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.3, metalness: 1 }),
      capSpots.length * 2,
    );
    const d = new THREE.Object3D();
    capSpots.forEach(([x, z, rot], k) => {
      d.position.set(x, SUB_H + 0.013, z);
      d.rotation.set(0, rot ? Math.PI / 2 : 0, 0);
      d.updateMatrix();
      bodies.setMatrixAt(k, d.matrix);
      for (const s of [-1, 1]) {
        const off = 0.03 * s;
        d.position.set(x + (rot ? 0 : off), SUB_H + 0.015, z + (rot ? off : 0));
        d.updateMatrix();
        ends.setMatrixAt(k * 2 + (s > 0 ? 1 : 0), d.matrix);
      }
    });
    bodies.instanceMatrix.needsUpdate = true;
    ends.instanceMatrix.needsUpdate = true;
    pkgGroup.add(bodies, ends);
  }
  const capAnchor = new THREE.Object3D();
  capAnchor.position.set(0.1, SUB_H + 0.03, 1.0);
  pkgGroup.add(capAnchor);

  // =========================================================================
  // The SoC die
  // =========================================================================
  const dieGroup = new THREE.Group();
  dieGroup.position.set(DIE_X, 0, 0);
  pkgGroup.add(dieGroup);

  const underfill = beveledBox(DIE_L + 0.06, 0.016, DIE_W + 0.06, new THREE.MeshStandardMaterial({ color: 0x2f2a24, roughness: 0.7 }), 0.006);
  underfill.position.y = SUB_H + 0.008;
  dieGroup.add(underfill);

  // polished silicon backside (flip-chip: the circuits face DOWN, so what you
  // see on a real package is the back of the silicon)
  const siliconMat = new THREE.MeshPhysicalMaterial({
    color: 0x2c313a,
    metalness: 0.6,
    roughness: 0.2,
    clearcoat: 0.3,
    clearcoatRoughness: 0.2,
  });
  const dieShell = beveledBox(DIE_L, DIE_H, DIE_W, siliconMat, 0.006);
  dieShell.position.y = DIE_Y0 + DIE_H / 2;
  dieShell.renderOrder = 2;
  dieGroup.add(dieShell);

  const dieEtch = etchPlate(
    [
      { text: 'M6', size: 0.42, y: 0.34, weight: 600 },
      { text: 'APL 1M06  ·  2634', size: 0.1, y: 0.72, weight: 500, alpha: 0.8 },
      { text: 'TAIWAN', size: 0.1, y: 0.86, weight: 500, alpha: 0.8 },
    ],
    0.8,
    0.44,
  );
  dieEtch.position.set(-0.18, DIE_TOP + 0.0015, 0.2);
  dieGroup.add(dieEtch);

  // --- floorplan (hidden under the backside until reveal)
  const floorGroup = new THREE.Group();
  floorGroup.position.y = FLOOR_Y + FLOOR_H / 2;
  dieGroup.add(floorGroup);

  const base = glowPlate(DIE_L - 0.04, DIE_W - 0.04, 0x1a2230, 0.12, 0.004);
  base.position.y = -FLOOR_H / 2 - 0.002;
  floorGroup.add(base);

  const placeRect = (r, color, intensity, h) => {
    const m = glowPlate(r[1] - r[0], r[3] - r[2], color, intensity, h);
    m.position.set((r[0] + r[1]) / 2, 0, (r[2] + r[3]) / 2);
    floorGroup.add(m);
    return m;
  };

  // memory controllers: the die's door to the memory packages
  const mcs = R_MC.map((r) => placeRect(r, MC_COLOR, 0.45));

  // GPU: 12 cores, 3 x 4, each with a neural accelerator tile
  const gpuCores = [];
  const gpuNAs = [];
  {
    const [x0, x1, z0, z1] = R_GPU;
    const pw = (x1 - x0) / 3;
    const pd = (z1 - z0) / 4;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 4; j++) {
        const cx0 = x0 + i * pw + 0.01;
        const cz0 = z0 + j * pd + 0.01;
        const core = placeRect([cx0, cx0 + pw - 0.02, cz0, cz0 + pd - 0.02], GPU_COLOR, 0.34);
        gpuCores.push(core);
        const na = glowPlate(pw - 0.05, (pd - 0.02) * 0.26, NA_COLOR, 0.42, 0.005);
        na.position.set(cx0 + (pw - 0.02) / 2, FLOOR_H / 2 + 0.002, cz0 + (pd - 0.02) * 0.82);
        floorGroup.add(na);
        gpuNAs.push(na);
      }
    }
  }
  const media = placeRect([R_MEDIA[0] + 0.01, R_MEDIA[1] - 0.01, R_MEDIA[2], R_MEDIA[3]], MEDIA_COLOR, 0.3);

  // CPU: 2 super cores + shared L2, 4 performance cores, 6 efficiency cores
  const cpuCores = [];
  const superCores = [
    placeRect([-0.08, 0.1, -0.54, -0.33], CPU_COLOR, 0.5),
    placeRect([0.12, 0.3, -0.54, -0.33], CPU_COLOR, 0.5),
  ];
  const cpuL2 = placeRect([0.32, 0.52, -0.54, -0.33], 0x5fb8c9, 0.22);
  const pCores = [0, 1, 2, 3].map((k) => placeRect([-0.08 + k * 0.096, -0.0 + k * 0.096, -0.3, -0.13], CPU_COLOR, 0.38));
  const eCores = [];
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 2; r++) {
      const x0 = 0.31 + c * 0.072;
      const z0 = -0.3 + r * 0.088;
      eCores.push(placeRect([x0, x0 + 0.06, z0, z0 + 0.078], CPU_COLOR, 0.26));
    }
  }
  cpuCores.push(...superCores, ...pCores, ...eCores);

  const slc = placeRect(R_SLC, SLC_COLOR, 0.32);

  // Dual 16-core Neural Engine
  const neGrids = R_NE.map((r) => {
    const frame = placeRect(r, NE_COLOR, 0.08, 0.004);
    frame.position.y = -0.002;
    const cores = [];
    const pw = (r[1] - r[0]) / 4;
    const pd = (r[3] - r[2]) / 4;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const x0 = r[0] + i * pw + 0.007;
        const z0 = r[2] + j * pd + 0.008;
        const m = placeRect([x0, x0 + pw - 0.014, z0, z0 + pd - 0.016], NE_COLOR, 0.32);
        m.userData.i = i;
        m.userData.j = j;
        cores.push(m);
      }
    }
    return { rect: r, frame, cores, pw, pd };
  });

  // hero-core outline (the core the insert enlarges)
  const heroGrid = neGrids[HERO_NE.grid];
  const heroCore = heroGrid.cores[HERO_NE.i * 4 + HERO_NE.j];
  const heroRing = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(heroGrid.pw + 0.004, 0.012, heroGrid.pd + 0.004)),
    new THREE.LineBasicMaterial({ color: 0xffe2b8, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
  );
  heroRing.position.copy(heroCore.position);
  floorGroup.add(heroRing);

  // =========================================================================
  // Memory packages (moulding + stacked DRAM dies inside)
  // =========================================================================
  const mouldMats = [];
  const memGroups = [];
  let dataBlock = null;
  MEM_ZS.forEach((z, k) => {
    const g = new THREE.Group();
    g.position.set(MEM_X, 0, z);
    pkgGroup.add(g);
    memGroups.push(g);

    const sub = beveledBox(MEM_L, 0.02, MEM_W, new THREE.MeshStandardMaterial({ color: 0x23282a, roughness: 0.6 }), 0.004);
    sub.position.y = SUB_H + 0.01;
    g.add(sub);

    // four stacked DRAM dies, offset like a real staircase stack
    for (let s = 0; s < 4; s++) {
      const dm = new THREE.MeshStandardMaterial({
        color: 0x262b33,
        metalness: 0.5,
        roughness: 0.3,
        emissive: 0x2a4a80,
        emissiveIntensity: s === 3 ? 0.0 : 0.06,
      });
      const d = beveledBox(MEM_L - 0.18 - s * 0.02, 0.012, MEM_W - 0.2, dm, 0.003);
      d.position.set(-0.03 + s * 0.012, SUB_H + 0.03 + s * 0.016, 0);
      d.castShadow = false;
      g.add(d);
    }
    // bank grid on the top die (read as stored data once revealed)
    const cellMat = new THREE.MeshStandardMaterial({
      color: 0x07090c,
      emissive: ACCENT,
      emissiveIntensity: 0.0,
      metalness: 0,
      roughness: 0.85,
    });
    const cells = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.003, 0.075), cellMat, 8 * 10);
    const dd = new THREE.Object3D();
    let c = 0;
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 10; j++) {
        dd.position.set(-0.03 + 0.036 + (i - 3.5) * 0.078, SUB_H + 0.03 + 3 * 0.016 + 0.008, (j - 4.5) * 0.08);
        dd.updateMatrix();
        cells.setMatrixAt(c++, dd.matrix);
      }
    }
    cells.instanceMatrix.needsUpdate = true;
    cells.castShadow = false;
    cells.userData.noOcclude = true;
    g.add(cells);
    g.userData.cellMat = cellMat;

    if (k === 1) {
      // THE block of data the handoff step follows: one bright tile that never moves
      dataBlock = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, 0.008, 0.155),
        new THREE.MeshStandardMaterial({
          color: 0x10141a,
          emissive: DATA_COLOR,
          emissiveIntensity: 0,
          roughness: 0.4,
        }),
      );
      dataBlock.position.set(-0.03 + 0.036 - 0.117, SUB_H + 0.03 + 3 * 0.016 + 0.01, 0.0);
      dataBlock.castShadow = false;
      g.add(dataBlock);
    }

    // the moulding
    const mouldMat = new THREE.MeshPhysicalMaterial({
      color: 0x131416,
      metalness: 0,
      roughness: 0.55,
      clearcoat: 0.12,
      clearcoatRoughness: 0.6,
    });
    mouldMats.push(mouldMat);
    const mould = beveledBox(MEM_L, MEM_H - 0.02, MEM_W, mouldMat, 0.01);
    mould.position.y = SUB_H + 0.02 + (MEM_H - 0.02) / 2;
    mould.renderOrder = 2;
    g.add(mould);
    g.userData.mould = mould;

    // pin-1 dimple
    const pin = new THREE.Mesh(new THREE.CircleGeometry(0.03, 24), new THREE.MeshStandardMaterial({ color: 0x0b0c0d, roughness: 0.9, transparent: true }));
    pin.rotation.x = -Math.PI / 2;
    pin.position.set(-MEM_L / 2 + 0.09, MEM_TOP + 0.001, -MEM_W / 2 + 0.09);
    g.add(pin);
    g.userData.pin = pin;
  });

  // =========================================================================
  // Traffic
  // =========================================================================
  const flowGroup = new THREE.Group();
  pkgGroup.add(flowGroup);

  const W = (lx, lz) => [DIE_X + lx, FLOW_Y, lz]; // die-local -> pkg-local on the flow plane
  const blockLocal = [MEM_X + dataBlock.position.x, dataBlock.position.y + 0.01, MEM_ZS[1]];
  const gapExit = [MEM_X - MEM_L / 2 - 0.02, MEM_TOP + 0.03, 0.34];
  const mcIn = W(0.6, 0.3);
  const slcC = W(...rectCenter(R_SLC));
  const cpuC = W(0.2, -0.36);
  const gpuC = W(...rectCenter(R_GPU));
  const neC = W(0.22, 0.3);
  const neA = W(...rectCenter(R_NE[0]));
  const neB = W(...rectCenter(R_NE[1]));

  const lift = (p, dy) => [p[0], p[1] + dy, p[2]];
  const head = [blockLocal, lift(blockLocal, 0.1), gapExit, mcIn];

  // step 4: the same block, read in turn by CPU, GPU, Neural Engine
  const handoff = [
    makeStream(flowGroup, [...head, [slcC[0] + 0.12, FLOW_Y, 0.0], [cpuC[0] + 0.1, FLOW_Y, -0.2], cpuC], 9, DATA_COLOR),
    makeStream(flowGroup, [...head, [slcC[0], FLOW_Y, -0.02], [-0.26 + DIE_X, FLOW_Y, -0.06], gpuC], 9, DATA_COLOR),
    makeStream(flowGroup, [...head, [slcC[0] + 0.1, FLOW_Y, 0.02], [neC[0] + 0.12, FLOW_Y, 0.18], neC], 9, DATA_COLOR),
  ];

  // step 5: the wide road — 8 lanes per memory package into the controllers
  const lanes = [];
  MEM_ZS.forEach((mz) => {
    for (let l = 0; l < 8; l++) {
      const z = mz + (l - 3.5) * 0.1; // spread across the package edge
      const zc = (mz < 0 ? -0.285 : 0.285) + (l - 3.5) * 0.06; // into its controller
      const pts = [
        [MEM_X - 0.1, MEM_TOP + 0.02, z],
        [MEM_X - MEM_L / 2 - 0.04, SUB_H + 0.06, z],
        [DIE_X + DIE_L / 2 + 0.04, DIE_TOP + 0.02, zc],
        [DIE_X + 0.6, FLOW_Y, zc],
      ];
      const st = makeStream(flowGroup, pts, 5, DATA_COLOR, 0.016);
      lanes.push({ stream: st, offset: ((l * 3 + (mz > 0 ? 1 : 0)) % 8) / 8 });
    }
  });
  const laneAnchor = new THREE.Object3D();
  laneAnchor.position.set((MEM_X - MEM_L / 2 + DIE_X + DIE_L / 2) / 2, SUB_H + 0.01, 0.62);
  pkgGroup.add(laneAnchor);

  // step 7: work tiles from memory to both engines at once
  const dual = [
    makeStream(flowGroup, [...head, [slcC[0] - 0.05, FLOW_Y, 0.0], neA], 7, DATA_COLOR),
    makeStream(flowGroup, [[MEM_X - 0.12, MEM_TOP + 0.02, MEM_ZS[0] + 0.2], [MEM_X - MEM_L / 2 - 0.02, MEM_TOP + 0.03, -0.3], W(0.6, -0.26), [slcC[0] + 0.15, FLOW_Y, -0.02], neB], 7, DATA_COLOR),
  ];

  // =========================================================================
  // Neural Engine macro insert — one core, enlarged
  // =========================================================================
  const insGroup = new THREE.Group();
  insGroup.position.copy(INS_POS);
  pkgGroup.add(insGroup);

  const insBaseMat = new THREE.MeshStandardMaterial({ color: 0x1c2027, metalness: 0.5, roughness: 0.34 });
  const insBase = beveledBox(INS_HALF * 2, 0.05, INS_HALF * 2, insBaseMat, 0.02);
  insBase.position.y = -0.025;
  insGroup.add(insBase);
  // a thin NE-orange rim so the slab reads as "the core", not a tray
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x1a1410, emissive: NE_COLOR, emissiveIntensity: 0.55 });
  for (const [w, d, x, z] of [
    [INS_HALF * 2, 0.02, 0, -INS_HALF + 0.01],
    [INS_HALF * 2, 0.02, 0, INS_HALF - 0.01],
    [0.02, INS_HALF * 2, -INS_HALF + 0.01, 0],
    [0.02, INS_HALF * 2, INS_HALF - 0.01, 0],
  ]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), rimMat);
    r.position.set(x, 0.006, z);
    insGroup.add(r);
  }

  const cellPos = (k) => (k - (INS_N - 1) / 2) * INS_P;
  const macCells = [];
  for (let i = 0; i < INS_N; i++) {
    for (let j = 0; j < INS_N; j++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x17130f,
        emissive: NE_COLOR,
        emissiveIntensity: 0.25,
        metalness: 0.2,
        roughness: 0.45,
      });
      const cell = beveledBox(0.2, 0.05, 0.2, mat, 0.012);
      cell.position.set(cellPos(i), 0.025, cellPos(j));
      insGroup.add(cell);
      // the stored weight: a small amber block that never moves
      const w = beveledBox(0.06, 0.04, 0.06, new THREE.MeshStandardMaterial({ color: 0x0c1a12, emissive: 0x7ee8a2, emissiveIntensity: 0.6 }), 0.01);
      w.position.set(cellPos(i) + 0.055, 0.07, cellPos(j) - 0.055);
      insGroup.add(w);
      macCells.push({ mat, i, j, weight: w });
    }
  }
  // input buffer (left) and output accumulator bar (front)
  const inBar = beveledBox(0.08, 0.05, INS_HALF * 1.7, new THREE.MeshStandardMaterial({ color: 0x10141a, emissive: DATA_COLOR, emissiveIntensity: 0.35 }), 0.015);
  inBar.position.set(-INS_HALF + 0.07, 0.025, 0);
  insGroup.add(inBar);
  const outBarMat = new THREE.MeshStandardMaterial({ color: 0x1a140c, emissive: SUM_COLOR, emissiveIntensity: 0.4 });
  const outBar = beveledBox(INS_HALF * 1.7, 0.05, 0.08, outBarMat, 0.015);
  outBar.position.set(0, 0.025, INS_HALF - 0.07);
  insGroup.add(outBar);

  // rails: faint guides for the inputs (along X) and the running sums (along Z)
  const railMat = new THREE.MeshBasicMaterial({ color: 0x9db8d8, transparent: true, opacity: 0.18, depthWrite: false });
  for (let k = 0; k < INS_N; k++) {
    const rx = new THREE.Mesh(new THREE.BoxGeometry(INS_HALF * 1.8, 0.004, 0.008), railMat);
    rx.position.set(0, 0.11, cellPos(k) - 0.05);
    insGroup.add(rx);
    const rz = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.004, INS_HALF * 1.8), railMat);
    rz.position.set(cellPos(k) - 0.05, 0.11, 0);
    insGroup.add(rz);
  }

  const dotGeo = new THREE.SphereGeometry(1, 12, 10);
  const inDotMat = new THREE.MeshBasicMaterial({ color: DATA_COLOR, toneMapped: false });
  const sumDotMat = new THREE.MeshBasicMaterial({ color: SUM_COLOR, toneMapped: false });
  const DOTS_PER_LINE = 6;
  const inDots = [];
  const sumDots = [];
  for (let k = 0; k < INS_N; k++) {
    for (let d = 0; d < DOTS_PER_LINE; d++) {
      const a = new THREE.Mesh(dotGeo, inDotMat);
      a.userData = { row: k, d };
      insGroup.add(a);
      inDots.push(a);
      const b = new THREE.Mesh(dotGeo, sumDotMat);
      b.userData = { col: k, d };
      insGroup.add(b);
      sumDots.push(b);
    }
  }

  // tether: four hairlines from the insert's corners down to the real core
  const tetherMat = new THREE.LineBasicMaterial({ color: 0xffd7a8, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false });
  const tetherGeo = new THREE.BufferGeometry();
  {
    const hc = heroCore.position;
    const cx = DIE_X + hc.x;
    const cz = hc.z;
    const cy = FLOOR_Y + FLOOR_H - INS_POS.y;
    const hw = heroGrid.pw / 2;
    const hd = heroGrid.pd / 2;
    const pts = [];
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      pts.push(sx * INS_HALF, -0.05, sz * INS_HALF);
      pts.push(cx - INS_POS.x + sx * hw, cy, cz - INS_POS.z + sz * hd);
    }
    tetherGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  }
  const tether = new THREE.LineSegments(tetherGeo, tetherMat);
  tether.userData.noOcclude = true;
  insGroup.add(tether);

  // dimension bracket across the die-to-memory gap (step 2 only)
  const bracket = new THREE.Group();
  {
    const bm = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false });
    const x0 = DIE_X + DIE_L / 2;
    const x1 = MEM_X - MEM_L / 2;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.006, 0.006), bm);
    bar.position.set((x0 + x1) / 2, SUB_H + 0.05, 0.45);
    bracket.add(bar);
    for (const x of [x0, x1]) {
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.07, 0.006), bm);
      tick.position.set(x, SUB_H + 0.035, 0.45);
      bracket.add(tick);
    }
    bracket.traverse((o) => (o.userData.noOcclude = true));
  }
  pkgGroup.add(bracket);

  // =========================================================================
  // Callouts
  // =========================================================================
  const anchor = (parent, x, y, z) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const dieTop = anchor(dieGroup, 0.34, DIE_TOP, -0.3);
  const memNearTop = anchor(memGroups[1], 0.12, MEM_TOP, 0.2);
  const memFarTop = anchor(memGroups[0], 0.15, MEM_TOP, -0.15);
  const subEdge = anchor(pkgGroup, -0.45, SUB_H, 1.14);
  // midway across the die-to-memory gap, level with the near package
  const gapMid = anchor(pkgGroup, (DIE_X + DIE_L / 2 + MEM_X - MEM_L / 2) / 2, SUB_H + 0.05, 0.45);

  labels.add('package', dieTop, 'M6 — the processor die', [0, 0, 0], 95, 70);
  labels.add('package', memNearTop, 'Unified memory', [0, 0, 0], 70, 70);

  labels.add('anatomy', dieTop, 'SoC die · CPU + GPU + Neural Engine', [0, 0, 0], 78, 75);
  labels.add('anatomy', memFarTop, 'Memory packages', [0, 0, 0], 70, 60);
  labels.add('anatomy', gapMid, '~3.5 mm gap', [0, 0, 0], 55, 130);
  labels.add('anatomy', subEdge, 'Package substrate', [0, 0, 0], -60, 50);
  labels.add('anatomy', capAnchor, 'Capacitors', [0, 0, 0], -35, 60);

  const fy = FLOOR_H / 2;
  const fA = (x, z) => anchor(floorGroup, x, fy, z);
  labels.add('floor', fA(0.2, -0.36), '12-core CPU', [0, 0, 0], 55, 85);
  labels.add('floor', fA(-0.45, -0.3), '12-core GPU', [0, 0, 0], 92, 100);
  labels.add('floor', fA(gpuNAs[8].position.x, gpuNAs[8].position.z), 'Neural accelerator (each GPU core)', [0, 0, 0], 80, 150);
  labels.add('floor', fA(0.06, 0.4), 'Neural Engine 1 · 16 cores', [0, 0, 0], -105, 60);
  labels.add('floor', fA(0.38, 0.4), 'Neural Engine 2 · 16 cores', [0, 0, 0], -75, 105);
  labels.add('floor', fA(0.05, -0.02), 'System level cache', [0, 0, 0], -10, 75);
  labels.add('floor', fA(0.61, 0.3), 'Memory controllers', [0, 0, 0], -15, 50);

  labels.add('handoff', dataBlock, 'One copy of the data', [0, 0.01, 0], 15, 60);
  labels.add('handoff', fA(0.2, -0.36), 'CPU reads it', [0, 0, 0], 80, 55);
  labels.add('handoff', fA(-0.38, -0.09), 'GPU reads it', [0, 0, 0], 140, 55);
  labels.add('handoff', fA(0.22, 0.32), 'Neural Engine reads it', [0, 0, 0], -70, 55);

  labels.add('bandwidth', laneAnchor, '170 GB/s · both packages together', [0, 0, 0], -60, 60);
  labels.add('bandwidth', fA(0.61, -0.3), 'Memory controllers', [0, 0, 0], 100, 60);
  labels.add('bandwidth', memNearTop, 'Unified memory', [0, 0, 0], 15, 60);

  const insLab = (x, y, z) => anchor(insGroup, x, y, z);
  labels.add('mac', insLab(INS_HALF - 0.05, 0.02, -INS_HALF + 0.05), 'One Neural Engine core', [0, 0, 0], 50, 95);
  labels.add('mac', insLab(-INS_HALF + 0.07, 0.05, -0.2), 'Numbers stream in', [0, 0, 0], 135, 90);
  labels.add('mac', macCells[0].weight, 'Weights stay put', [0, 0.02, 0], 95, 95);
  labels.add('mac', insLab(0.2, 0.05, INS_HALF - 0.07), 'Sums flow out', [0, 0, 0], -35, 85);

  labels.add('dual', fA(0.06, 0.42), 'Neural Engine 1', [0, 0, 0], 95, 115);
  labels.add('dual', fA(0.38, 0.42), 'Neural Engine 2', [0, 0, 0], -95, 75);
  labels.add('dual', memNearTop, 'Shared memory', [0, 0, 0], 20, 60);

  // =========================================================================
  // State + pose
  // =========================================================================
  const state = {
    spin: 0,
    reveal: 0,
    mode: 'pkg', // pkg | floor | handoff | bandwidth | mac | dual | run
    shimmer: 0, // floorplan idle pulse (laps)
    handoff: 0, // 0..1 per lap: CPU, GPU, NE in turn
    bw: 0, // lane traffic (laps)
    mac: 0, // insert ticks (laps)
    ne: 0, // dual-engine waves (laps)
  };

  const setNoOcclude = (obj, v) =>
    obj.traverse((o) => {
      if (o.isMesh || o.isLineSegments) o.userData.noOcclude = v;
    });

  const neWave = (grid, i, j, phase) => {
    // a diagonal wave sweeping each 4 x 4 grid; grid 2 runs half a wave behind
    const w = Math.cos(TAU * (phase - (i + j) / 8 - grid * 0.5));
    return Math.pow(Math.max(0, w), 3);
  };

  function apply() {
    const s = state;
    spinGroup.rotation.y = s.spin;

    // --- reveal: ghost the silicon backside and the memory moulding
    const rv = clamp01(s.reveal);
    const ghost = rv > 0.001;
    siliconMat.transparent = ghost;
    siliconMat.opacity = 1 - 0.9 * rv;
    siliconMat.metalness = 0.6 * (1 - rv);
    siliconMat.clearcoat = 0.3 * (1 - rv);
    siliconMat.depthWrite = !ghost;
    dieEtch.material.opacity = 0.55 * (1 - rv);
    dieEtch.visible = rv < 0.99;
    floorGroup.visible = ghost;
    mouldMats.forEach((m) => {
      m.transparent = ghost;
      m.opacity = 1 - 0.86 * rv;
      m.clearcoat = 0.12 * (1 - rv);
      m.depthWrite = !ghost;
    });
    memGroups.forEach((g) => {
      g.userData.pin.visible = !ghost;
    });

    const mode = s.mode;
    const flowing = ['handoff', 'bandwidth', 'dual'].includes(mode);
    // sealed steps: memory traffic idles across the gap instead of a turntable
    const idleLanes = mode === 'pkg' || mode === 'gap' || mode === 'run';

    bracket.visible = mode === 'gap';

    // --- floorplan glow
    const sh = (k) => 0.82 + 0.18 * Math.sin(TAU * (s.shimmer + k * 0.137));
    const hk = frac(s.handoff) * 3;
    const phaseIdx = Math.floor(hk) % 3;
    const phaseEnv = Math.sin(Math.PI * frac(hk)); // 0 at each handover
    const reader = (k) => (mode === 'handoff' && phaseIdx === k ? phaseEnv : 0);
    const dimOthers = mode === 'handoff' || mode === 'dual' ? 0.55 : 1;

    cpuCores.forEach((m, k) => {
      m.material.emissiveIntensity = m.userData.base * (dimOthers * sh(k) + 1.6 * reader(0));
    });
    cpuL2.material.emissiveIntensity = cpuL2.userData.base * (dimOthers + 1.2 * reader(0));
    gpuCores.forEach((m, k) => {
      m.material.emissiveIntensity = m.userData.base * (dimOthers * sh(k + 3) + 1.6 * reader(1));
    });
    gpuNAs.forEach((m) => {
      m.material.emissiveIntensity = m.userData.base * (dimOthers + 1.2 * reader(1));
    });
    media.material.emissiveIntensity = media.userData.base * dimOthers;
    slc.material.emissiveIntensity = slc.userData.base * (flowing ? 1.6 : sh(7));
    mcs.forEach((m) => {
      m.material.emissiveIntensity = m.userData.base * (mode === 'bandwidth' ? 1.9 : flowing ? 1.3 : 1);
    });
    neGrids.forEach((g, gi) => {
      g.cores.forEach((m) => {
        const { i, j } = m.userData;
        let k = dimOthers * sh(i * 4 + j);
        if (mode === 'handoff') k += 1.6 * reader(2);
        if (mode === 'dual') k = 0.5 + 2.6 * neWave(gi, i, j, s.ne * 3);
        if (mode === 'mac') k = m === heroCore ? 2.2 : 0.55;
        m.material.emissiveIntensity = m.userData.base * k;
      });
      g.frame.material.emissiveIntensity = g.frame.userData.base * (mode === 'dual' ? 2.2 : 1);
    });
    heroRing.material.opacity = mode === 'mac' ? 0.9 : 0;

    // --- memory: the data block and the bank grid
    const memLit = ghost ? 1 : 0;
    memGroups.forEach((g, k) => {
      const busy = mode === 'bandwidth' ? 0.16 + 0.08 * Math.sin(TAU * (s.bw * 5 + k * 0.5)) : mode === 'dual' ? 0.1 : 0.04;
      g.userData.cellMat.emissiveIntensity = memLit * busy;
    });
    dataBlock.material.emissiveIntensity = mode === 'handoff' ? 1.6 + 0.4 * phaseEnv : 0;
    dataBlock.visible = mode === 'handoff';

    // --- streams (transforms always update; visibility gated by mode)
    handoff.forEach((st, k) => {
      const gain = mode === 'handoff' && phaseIdx === k ? smooth(phaseEnv * 2.2) : 0;
      st.set(s.handoff * 9, mode === 'handoff', gain);
    });
    lanes.forEach(({ stream, offset }) =>
      stream.set(s.bw * 5 + offset, mode === 'bandwidth' || idleLanes, mode === 'bandwidth' ? 1 : 0.7),
    );
    dual.forEach((st, k) => st.set(s.ne * 5 + k * 0.5, mode === 'dual', 1));

    // --- insert
    const insOn = mode === 'mac';
    insGroup.visible = insOn;
    setNoOcclude(insGroup, !insOn);
    const ticks = s.mac * INS_TICKS;
    const span = INS_P * (DOTS_PER_LINE - 1);
    inDots.forEach((m) => {
      const { row, d } = m.userData;
      const f = frac(ticks - row * 0.2);
      const x = -span / 2 + (d + f) * INS_P - INS_P / 2;
      m.position.set(x, 0.13, cellPos(row) - 0.05);
      const edge = clamp01((INS_HALF - Math.abs(x)) / 0.12);
      m.scale.setScalar(0.02 * Math.max(0.02, edge));
    });
    sumDots.forEach((m) => {
      const { col, d } = m.userData;
      const f = frac(ticks - col * 0.2 - 0.5);
      const z = -span / 2 + (d + f) * INS_P - INS_P / 2;
      m.position.set(cellPos(col) - 0.05, 0.13, z);
      const edge = clamp01((INS_HALF - Math.abs(z)) / 0.12);
      // a running sum grows as it collects one product per cell
      const grow = 0.011 + 0.016 * clamp01((z + INS_HALF) / (INS_HALF * 2));
      m.scale.setScalar(grow * Math.max(0.02, edge));
    });
    macCells.forEach(({ mat, i, j }) => {
      // a cell fires when the input on its row reaches it (inputs ride ticks)
      const f = frac(ticks - j * 0.2 + 0.5);
      const hit = Math.pow(Math.cos(Math.PI * f) ** 2, 6);
      mat.emissiveIntensity = 0.22 + 0.55 * hit;
    });
    outBarMat.emissiveIntensity = 0.35 + 0.5 * Math.pow(Math.cos(Math.PI * frac(ticks - 0.5)) ** 2, 4);
  }

  apply();

  return {
    group,
    parts: { spinGroup, pkgGroup, dieGroup, floorGroup, memGroups, insGroup, neGrids, dataBlock },
    setLabels: labels.setLabels,
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
  };
}
