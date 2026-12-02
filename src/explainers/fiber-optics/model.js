import * as THREE from 'three';
import { materials, rod } from '../../framework/parts.js';
import { beveledBox, lathe, tubeAlong, chainPath } from '../../framework/geometry.js';
import { clamp01, smooth, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import { smudgeMap } from '../../framework/textures.js';

// "How fibre optics and undersea cables work", staged as four sets that
// share the origin (one visible per step; the camera move hides the swap):
//
//   seabed  a stretch of deep-sea cable lying on silt with one repeater
//           spliced in. Reveal hides the repeater's pressure housing (metal
//           can't ghost) to show the amplifier inside.
//   cable   a stepped cutaway of the cable, every layer stripped back further
//           than the one outside it, down to the 16 fibres (8 pairs).
//   fibre   a macro insert of ONE fibre: TIR ray / bit train / colour lanes.
//   shore   the shore end: double-armoured cable in a plough furrow, next to
//           the thin deep-sea cable lying bare.
//
// Reference facts (Wikipedia "Submarine communications cable" + "MAREA",
// submarinenetworks.com, NeoPhotonics/Infinera DWDM figures — see story.js):
//  - modern cable ~25 mm across, ~1.4 t/km in deep water; layers outside-in:
//    polyethylene, Mylar tape, stranded steel wires, aluminium water barrier,
//    polycarbonate, copper (or aluminium) tube, petroleum jelly, fibres.
//  - single-mode fibre: 9 µm core, 125 µm cladding, 250 µm coating, n ≈ 1.47
//    → light at ~204,000 km/s, ~5 µs per km.
//  - repeaters every ~60–100 km: erbium-doped fibre pumped by a 980 nm laser
//    amplifies the light directly; powered in series over the copper tube at
//    3–15 kV DC from the shore stations, seawater as the return.
//  - MAREA: 6,600 km, 8 fibre pairs, ~200 Tbps; ~25–30 Tbps per pair from
//    ~100 DWDM wavelengths carrying hundreds of Gbps each.
//
// Scales (each set is self-consistent; sets are never on screen together):
//  - seabed: cable radius 0.026 vs repeater housing 0.315 — the true ~1:12
//    diameter ratio (25 mm vs ~300 mm). The repeater is SHORTENED (~2.4 u
//    total vs a real 2–3 m at this scale) so it fits the plinth.
//  - cable: OD 0.84; layer radii follow the real proportions loosely, fibres
//    drawn ~2x thicker than true so 16 strands stay readable.
//  - fibre: core:cladding:coating drawn 0.075:0.28:0.40 (true 9:125:250) —
//    the core is ~4x too fat so the ray's bounce can be seen. Disclosed in
//    the step hint. WDM colours are false colour (real channels are infrared,
//    ~1530–1565 nm) and the lanes are separated for legibility (real
//    wavelengths share the whole core).
//
// Loops (setPhase(u), u 0→1 per lap): every motion is a whole cycle per lap.
//  - turntables: sway = sin(TAU u) or whole turns.
//  - pulses ride chainPath()s at (u*k + i/n) mod 1 with integer k, so the
//    field is identical at the wrap.
//  - bit trains: 32 pulse slots shift 16 slots per lap; the bit pattern has
//    period 16, so slot j+16 lands where slot j was carrying the same bit.

const PLINTH_H = 0.26;
const X_AXIS = new THREE.Vector3(1, 0, 0);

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

// Hidden groups' meshes still block label-occlusion raycasts (label-layout
// checks only each mesh's own .visible) — flag them noOcclude while hidden.
function showSet(group, on) {
  group.visible = on;
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.alwaysNoOcclude === undefined) o.userData.alwaysNoOcclude = !!o.userData.noOcclude;
    o.userData.noOcclude = !on || o.userData.alwaysNoOcclude;
  });
}

function glowLine(points, radius, color, opacity = 0.5) {
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = tubeAlong(points, radius, mat, { tubularSegments: 64, radialSegments: 8 });
  mesh.castShadow = false;
  mesh.userData.noOcclude = true;
  return mesh;
}

// Instanced additive light blobs. Colour channels may exceed 1 (HDR) so the
// brightest pulses reach the stage's bloom threshold.
function lightDots(count, radius = 1) {
  const geo = new THREE.SphereGeometry(radius, 14, 10);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.userData.noOcclude = true;
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _c = new THREE.Color();
  for (let i = 0; i < count; i++) mesh.setColorAt(i, _c.setRGB(0, 0, 0));
  function set(i, pos, sx, sy, sz, color, k = 1, tangent = null) {
    if (tangent) _q.setFromUnitVectors(X_AXIS, tangent);
    else _q.identity();
    _m.compose(pos, _q, _s.set(sx, sy, sz));
    mesh.setMatrixAt(i, _m);
    _c.set(color).multiplyScalar(k);
    mesh.setColorAt(i, _c);
  }
  function hide(i) {
    _m.makeScale(0, 0, 0);
    mesh.setMatrixAt(i, _m);
  }
  function commit() {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }
  return { mesh, set, hide, commit };
}

// Sand slab from a heightfield: displaced top + four side skirts down to
// `base`, vertex-coloured (grain noise on top, darker strata down the sides).
function sandBlock({ w, d, base, top, h, color, seed = 1, segX = 180, segZ = 90 }) {
  const rand = rng(seed);
  const c0 = new THREE.Color(color);
  const tmp = new THREE.Color();
  const g = new THREE.Group();

  const topGeo = new THREE.PlaneGeometry(w, d, segX, segZ);
  topGeo.rotateX(-Math.PI / 2);
  const pos = topGeo.attributes.position;
  const cols = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = top + h(x, z);
    pos.setY(i, y);
    const n = 0.9 + rand() * 0.16 + (y - top) * 1.5;
    tmp.copy(c0).multiplyScalar(n);
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  topGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  topGeo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  const topMesh = new THREE.Mesh(topGeo, mat);
  topMesh.receiveShadow = true;
  g.add(topMesh);
  g.userData.topGeo = topGeo;

  // skirts: walk each edge, two verts per sample (base, surface)
  const edges = [
    [(t) => [-w / 2 + w * t, d / 2], segX],
    [(t) => [w / 2, d / 2 - d * t], segZ],
    [(t) => [w / 2 - w * t, -d / 2], segX],
    [(t) => [-w / 2, -d / 2 + d * t], segZ],
  ];
  const sideMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.97,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  for (const [edge, n] of edges) {
    const p = [];
    const c = [];
    const idx = [];
    for (let i = 0; i <= n; i++) {
      const [x, z] = edge(i / n);
      const yt = top + h(x, z);
      p.push(x, base, z, x, yt, z);
      // banded strata: darker and greyer with depth
      const band = 0.82 + 0.08 * Math.sin(yt * 60 + x * 0.7);
      tmp.copy(c0).multiplyScalar(0.55);
      c.push(tmp.r, tmp.g, tmp.b);
      tmp.copy(c0).multiplyScalar(band);
      c.push(tmp.r, tmp.g, tmp.b);
      if (i < n) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const skirt = new THREE.Mesh(geo, sideMat);
    skirt.receiveShadow = true;
    g.add(skirt);
  }
  return g;
}

// Albedo map for a horizontal cylinder: white (no tint) except a soft band of
// speckled silt centred on u = 0.75, the upward-facing line. Colour map, not
// roughness — at roughness ~0.8 a roughness map has nothing to modulate.
function siltTexture() {
  const W = 256;
  const H = 64;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const rand = rng(31);
  const silt = [196, 182, 150];
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const du = i / W - 0.75;
      const band = Math.exp(-((du / 0.11) ** 2));
      const k = clamp01(band * (0.32 + 0.22 * rand()));
      const o = (i + j * W) * 4;
      for (let ch = 0; ch < 3; ch++) img.data[o + ch] = Math.round(255 * (1 - k) + silt[ch] * k);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------
// underwater dressing shared by the seabed, laying and route sets
// ---------------------------------------------------------------------------

// Tileable caustic web (integer frequencies on a 0..1 torus, so the texture
// wraps seamlessly and can be scrolled whole tiles per lap).
function causticTexture() {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(N, N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const u = i / N;
      const v = j / N;
      const a = Math.sin(TAU * (3 * u + 0.35 * Math.sin(TAU * 2 * v)));
      const b = Math.sin(TAU * (3 * v + 0.35 * Math.sin(TAU * (2 * u + v))));
      const s = Math.sin(TAU * (2 * u + 2 * v + 0.3 * Math.sin(TAU * 3 * u)));
      const line = Math.pow(1 - Math.abs((a + b + s) / 3), 9);
      const k = (i + j * N) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = Math.min(255, line * 300);
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Additive caustic light laid over a sand top (same heightfield geometry).
// Two layers drifting different ways; set(u) advances whole tiles per lap.
// `scrollX` (tiles per lap) slides both with a scrolling seabed (ship frame).
function caustics(topGeo, repeat = [3, 1.5], { scrollX = 0 } = {}) {
  const base = causticTexture();
  const layers = [
    [repeat, 0x5fb4d8, 0.26],
    [[repeat[0] * 0.7, repeat[1] * 0.7], 0x4aa0c8, 0.18],
  ].map(([rep, color, k]) => {
    const map = base.clone();
    map.needsUpdate = true;
    map.repeat.set(rep[0], rep[1]);
    const mat = new THREE.MeshBasicMaterial({
      map,
      color: new THREE.Color(color).multiplyScalar(k),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const m = new THREE.Mesh(topGeo, mat);
    m.userData.noOcclude = true;
    return m;
  });
  const group = new THREE.Group();
  layers.forEach((m) => group.add(m));
  return {
    group,
    set(u) {
      const [a, b] = layers.map((m) => m.material.map);
      a.offset.set(u * scrollX, u);
      b.offset.set(scrollX ? u * scrollX : -u, 0);
    },
  };
}

// A block of sea: four side walls whose bottom edge follows the ground, and a
// wave-displaced surface. FrontSide only (the winding faces outward) so the
// viewer always looks through exactly one wall.
function waterColumn({ w, d, ground, top, color = 0x2a86b8, opacity = 0.15, segX = 72, segZ = 36 }) {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.06,
    metalness: 0,
    transparent: true,
    opacity,
    depthWrite: false,
    vertexColors: true,
  });
  const deep = new THREE.Color(0x5a7c92);
  const shallow = new THREE.Color(0xffffff);
  const edges = [
    [(t) => [-w / 2 + w * t, d / 2], segX],
    [(t) => [w / 2, d / 2 - d * t], segZ],
    [(t) => [w / 2 - w * t, -d / 2], segX],
    [(t) => [-w / 2, -d / 2 + d * t], segZ],
  ];
  for (const [edge, n] of edges) {
    const p = [];
    const c = [];
    const idx = [];
    for (let i = 0; i <= n; i++) {
      const [x, z] = edge(i / n);
      p.push(x, ground(x, z), z, x, top, z);
      c.push(deep.r, deep.g, deep.b, shallow.r, shallow.g, shallow.b);
      if (i < n) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const wall = new THREE.Mesh(geo, wallMat);
    wall.userData.noOcclude = true;
    g.add(wall);
  }
  const surfGeo = new THREE.PlaneGeometry(w, d, segX, segZ);
  surfGeo.rotateX(-Math.PI / 2);
  const surfMat = new THREE.MeshPhysicalMaterial({
    color: 0x3d93c4,
    roughness: 0.28, // 0.04 bloomed the key light into blown sun-glints at low angles
    metalness: 0,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const surf = new THREE.Mesh(surfGeo, surfMat);
  surf.userData.noOcclude = true;
  g.add(surf);
  const pos = surfGeo.attributes.position;
  const base = Float32Array.from(pos.array);
  return {
    group: g,
    // whole wave cycles per lap
    set(u) {
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3];
        const z = base[i * 3 + 2];
        const y = 0.012 * Math.sin(5 * x + 2 * z - TAU * u) + 0.007 * Math.sin(-3 * x + 7 * z - TAU * 2 * u);
        pos.setY(i, top + y);
      }
      pos.needsUpdate = true;
      surfGeo.computeVertexNormals();
    },
  };
}

// Marine snow: pale specks sinking through the column, one full drop per lap
// (wraps mod the column height), shrunk to nothing near top and bottom so the
// wrap never pops.
function marineSnow(count, { w, d, y0, y1, seed = 5 }) {
  const rand = rng(seed);
  const geo = new THREE.SphereGeometry(0.006, 6, 4);
  const mat = new THREE.MeshStandardMaterial({ color: 0xdfe9ee, roughness: 1, emissive: 0x9fb8c4, emissiveIntensity: 0.25 });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.userData.noOcclude = true;
  const seeds = Array.from({ length: count }, () => [(rand() - 0.5) * w * 0.96, (rand() - 0.5) * d * 0.96, rand(), 0.5 + rand()]);
  const _m = new THREE.Matrix4();
  const _v = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const H = y1 - y0;
  return {
    mesh,
    set(u) {
      seeds.forEach(([x, z, f, sz], i) => {
        const t = (((f - u) % 1) + 1) % 1; // 1 = top, 0 = bottom
        const fade = Math.min(1, t * 8, (1 - t) * 8);
        _v.set(x + 0.02 * Math.sin(TAU * (u + f)), y0 + H * t, z);
        _m.compose(_v, _q, _s.setScalar(sz * fade));
        mesh.setMatrixAt(i, _m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ring-section shell between radii, along +X from x0 to x1 (a lathe about Y,
// turned onto X). Optional tiny chamfer on the exposed outer edge.
function shell(rOut, rIn, x0, x1, material, segments = 64) {
  const ch = Math.min(0.006, (rOut - rIn) * 0.3);
  const prof = [
    [rIn, 0],
    [rOut - ch, 0],
    [rOut, ch],
    [rOut, x1 - x0 - ch],
    [rOut - ch, x1 - x0],
    [rIn, x1 - x0],
  ];
  if (rIn > 0) prof.push([rIn, 0]);
  const m = lathe(prof, material, segments);
  m.rotation.z = -Math.PI / 2;
  m.position.x = x0;
  m.receiveShadow = true;
  return m;
}

function cableMaterials() {
  const pe = new THREE.MeshPhysicalMaterial({ color: 0x15171b, roughness: 0.5, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  const steel = materials.brushedSteel(0xaeb6bf);
  steel.roughness = 0.55;
  const copper = new THREE.MeshPhysicalMaterial({ color: 0xc87443, metalness: 1, roughness: 0.38 });
  return { pe, steel, copper };
}

const FIBRE_COLOURS = [
  0x2a6fdb, 0xf08a24, 0x2fae4e, 0x8a5a33, 0x8d969e, 0xf2f2ee, 0xd9342b, 0x222326,
  0xf2d22e, 0x7d4bc2, 0xf39ab6, 0x3fd0d4, 0x2a6fdb, 0xf08a24, 0x2fae4e, 0x8a5a33,
];

// ===========================================================================
// SET 1 — seabed + repeater
// ===========================================================================
const SAND_TOP = PLINTH_H + 0.09;
const CAB_R = 0.026;
const REP_R = 0.315;
const BODY_L = 1.3;
const CAP_L = 0.14;
const LIMIT_L = 0.42;
const NECK_X = BODY_L / 2 + CAP_L + LIMIT_L; // 1.21
const REP_Y = SAND_TOP + REP_R - 0.04;
const SEA_TOP = SAND_TOP + 1.25;

const seabedH = (x, z) =>
  0.006 * Math.sin(x * 10 + 1.5 * Math.sin(z * 1.6)) +
  0.01 * Math.sin(x * 1.7 + z * 2.3) +
  0.007 * Math.cos(z * 3.1 - x * 0.8);
const onSand = (x, z, lift = CAB_R * 0.55) => SAND_TOP + seabedH(x, z) + lift;

function buildSeabed(labels) {
  const group = new THREE.Group();
  const { pe, steel, copper } = cableMaterials();

  const sand = sandBlock({ w: 4.6, d: 2.3, base: PLINTH_H, top: SAND_TOP, h: seabedH, color: 0x8f8570, seed: 7 });
  group.add(sand);
  // the sea above it: a cut-out column of water, caustics, sinking silt
  const light = caustics(sand.userData.topGeo);
  group.add(light.group);
  const sea = waterColumn({ w: 4.6, d: 2.3, ground: (x, z) => SAND_TOP + seabedH(x, z), top: SEA_TOP });
  group.add(sea.group);
  const snow = marineSnow(110, { w: 4.6, d: 2.3, y0: SAND_TOP + 0.02, y1: SEA_TOP - 0.03 });
  group.add(snow.mesh);

  // --- cable centreline: dive point → neck (left), mirrored on the right
  const leftXZ = [
    [-2.12, 0.7, -0.07],
    [-1.95, 0.66, 0],
    [-1.75, 0.5, 0],
    [-1.58, 0.22, 0],
    [-1.45, 0.06, 0.004],
  ];
  const leftPts = leftXZ.map(([x, z, dy]) => [x, onSand(x, z) + dy, z]);
  leftPts.push([-1.33, REP_Y - 0.1, 0.01], [-NECK_X, REP_Y, 0]);
  const rightPts = leftPts.map(([x, y, z]) => [-x, y, -z]).reverse();
  const cableL = tubeAlong(leftPts, CAB_R, pe, { tubularSegments: 120, radialSegments: 14 });
  const cableR = tubeAlong(rightPts, CAB_R, pe, { tubularSegments: 120, radialSegments: 14 });
  group.add(cableL, cableR);

  // sand mounds hiding where the cable burrows in
  const moundMat = new THREE.MeshStandardMaterial({ color: 0x8a806b, roughness: 0.97 });
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 12), moundMat);
    m.scale.set(1.3, 0.32, 1);
    m.position.set(-2.06 * s, onSand(-2.06 * s, 0.68 * s, 0) - 0.005, 0.68 * s);
    m.receiveShadow = true;
    group.add(m);
  }

  // pebbles, kept off the cable and the repeater footprint
  const rand = rng(11);
  const pebbleMat = new THREE.MeshStandardMaterial({ color: 0x5d5850, roughness: 0.9 });
  const pathSamples = [...leftPts, ...rightPts];
  for (let i = 0, placed = 0; i < 200 && placed < 28; i++) {
    const x = (rand() - 0.5) * 4.3;
    const z = (rand() - 0.5) * 2.0;
    if (Math.abs(x) < 1.45 && Math.abs(z) < 0.45) continue;
    if (pathSamples.some(([px, , pz]) => Math.hypot(px - x, pz - z) < 0.16)) continue;
    const r = 0.012 + rand() * 0.035;
    const p = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), pebbleMat);
    p.scale.set(1, 0.55, 0.8 + rand() * 0.4);
    p.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    p.position.set(x, onSand(x, z, r * 0.25), z);
    p.castShadow = true;
    group.add(p);
    placed++;
  }

  // --- repeater -------------------------------------------------------------
  const rep = new THREE.Group();
  rep.position.y = REP_Y;
  group.add(rep);
  // beryllium-copper pressure housing: the cast preset's grain (roughness +
  // normal maps) so it reads as a forged part, not a CG cylinder. roughnessMap
  // multiplies, so the base is raised to land near the old 0.48.
  const bronze = materials.aluminum(0xb58a5c);
  bronze.roughness = 0.85;
  bronze.normalScale.set(0.5, 0.5);
  const bronzeCap = materials.aluminum(0xa9804f);
  bronzeCap.roughness = 0.78;
  bronzeCap.side = THREE.DoubleSide;
  const bootMat = new THREE.MeshPhysicalMaterial({ color: 0x1c1e22, roughness: 0.7, metalness: 0 });

  const bodyGeo = new THREE.CylinderGeometry(REP_R, REP_R, BODY_L, 72, 1, true);
  bodyGeo.rotateZ(-Math.PI / 2);
  // located wear (polish rung 3): silt settles on the housing's UPWARD face
  // only. After rotateZ(-PI/2) the cylinder's world-up seam sits at u = 0.75.
  const siltMat = bronze.clone();
  siltMat.map = siltTexture();
  const body = new THREE.Mesh(bodyGeo, siltMat);
  body.castShadow = true;
  rep.add(body);
  // weld / clamp bands on the housing
  const bandGeo = new THREE.TorusGeometry(REP_R + 0.004, 0.008, 8, 72);
  bandGeo.rotateY(Math.PI / 2);
  for (const x of [-0.42, 0, 0.42]) {
    const b = new THREE.Mesh(bandGeo, bronzeCap);
    b.position.x = x;
    body.add(b);
  }
  const housingBits = [body];

  // the cut-open housing shown on reveal: the back half (z < 0) of body and
  // caps, a dark liner inside (no concave bare metal), solid section faces
  const sectionMat = new THREE.MeshPhysicalMaterial({ color: 0x6e5238, metalness: 0.5, roughness: 0.75, side: THREE.DoubleSide });
  const linerMat = new THREE.MeshPhysicalMaterial({ color: 0x24262b, metalness: 0, roughness: 0.85, side: THREE.DoubleSide });
  const cutBits = [];
  const halfGeo = (r) => {
    const g = new THREE.CylinderGeometry(r, r, BODY_L, 48, 1, true, Math.PI / 2, Math.PI);
    g.rotateZ(-Math.PI / 2);
    return g;
  };
  const halfBody = new THREE.Mesh(halfGeo(REP_R), bronze);
  const liner = new THREE.Mesh(halfGeo(REP_R - 0.012), linerMat);
  rep.add(halfBody, liner);
  cutBits.push(halfBody, liner);
  for (const sy of [1, -1]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(BODY_L, 0.012, 0.004), sectionMat);
    edge.position.set(0, sy * (REP_R - 0.006), 0);
    rep.add(edge);
    cutBits.push(edge);
  }
  const capProfile = [
    [0, 0],
    [REP_R + 0.014, 0],
    [REP_R + 0.014, 0.045],
    [REP_R * 0.9, 0.08],
    [0.2, 0.125],
    [0.13, CAP_L],
    [0, CAP_L],
  ];
  // flange bolts, both ends, ONE instanced mesh (polish rung 1); they belong
  // to the sealed housing, so they hide with it on reveal
  const BOLTS = 18;
  const boltGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.012, 6);
  boltGeo.rotateZ(Math.PI / 2);
  const bolts = new THREE.InstancedMesh(boltGeo, materials.brushedSteel(0x9aa3ad), BOLTS * 2);
  const _bm = new THREE.Matrix4();
  for (let e = 0; e < 2; e++) {
    const s = e ? 1 : -1;
    for (let i = 0; i < BOLTS; i++) {
      const a = (i / BOLTS) * TAU;
      _bm.makeRotationX(a);
      _bm.setPosition(s * (BODY_L / 2 + 0.051), (REP_R - 0.012) * Math.cos(a), (REP_R - 0.012) * Math.sin(a));
      bolts.setMatrixAt(e * BOLTS + i, _bm);
    }
  }
  bolts.castShadow = true;
  rep.add(bolts);
  housingBits.push(bolts);
  const sectionShape = new THREE.Shape();
  const ring = [...capProfile.map(([r, y]) => [r, y]), ...capProfile.map(([r, y]) => [-r, y]).reverse()];
  ring.forEach(([x, y], i) => (i ? sectionShape.lineTo(x, y) : sectionShape.moveTo(x, y)));

  for (const s of [-1, 1]) {
    // end cap: bulkhead face, flange, dome down to the boot
    const cap = lathe(capProfile, bronzeCap, 72);
    cap.rotation.z = -s * (Math.PI / 2);
    cap.position.x = s * (BODY_L / 2);
    rep.add(cap);
    housingBits.push(cap);
    const halfCap = new THREE.Mesh(
      new THREE.LatheGeometry(capProfile.map(([r, y]) => new THREE.Vector2(r, y)), 36, Math.PI / 2, Math.PI),
      bronzeCap,
    );
    halfCap.castShadow = true;
    halfCap.add(new THREE.Mesh(new THREE.ShapeGeometry(sectionShape), sectionMat));
    halfCap.rotation.copy(cap.rotation);
    halfCap.position.copy(cap.position);
    rep.add(halfCap);
    cutBits.push(halfCap);
    // ribbed bend-limiter boot, tapering onto the cable
    const prof = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const r = 0.125 - (0.125 - 0.034) * smooth(t) + 0.007 * Math.max(0, Math.sin(t * TAU * 9));
      prof.push([r, t * LIMIT_L]);
    }
    prof.unshift([0, 0]);
    prof.push([0, LIMIT_L]);
    const boot = lathe(prof, bootMat, 40);
    boot.rotation.z = -s * (Math.PI / 2);
    boot.position.x = s * (BODY_L / 2 + CAP_L);
    rep.add(boot);
  }

  // --- repeater internals (shown on reveal) --------------------------------
  const inner = new THREE.Group();
  rep.add(inner);
  const plateY = -0.13;
  const plate = beveledBox(1.22, 0.022, 0.46, materials.aluminum(0xa9b1ba), 0.008);
  plate.material.roughness = 0.6;
  plate.position.y = plateY;
  plate.receiveShadow = true;
  inner.add(plate);
  const deck = plateY + 0.011;
  const fy = deck + 0.03;

  const erbium = new THREE.MeshPhysicalMaterial({ color: 0xe0587e, roughness: 0.45, metalness: 0, emissive: 0xe0587e, emissiveIntensity: 0.12 });
  const hubMat = new THREE.MeshPhysicalMaterial({ color: 0x2a2d33, roughness: 0.6, metalness: 0.2 });
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xd2a94e, metalness: 1, roughness: 0.32 });
  const pinMat = materials.chrome(0xd8dde3);
  const COIL_R = 0.085;
  const coilY = deck + 0.04;

  const fibreMat = new THREE.MeshPhysicalMaterial({ color: 0x5fb6ff, roughness: 0.35, metalness: 0, emissive: 0x2a6fdb, emissiveIntensity: 0.25 });
  const pumpGlow = [];
  const fibrePaths = [];
  const pumpPaths = [];

  // one amplifier per direction; the second is the first rotated 180° about Y
  for (const s of [1, -1]) {
    const M = (x, y, z) => [s * x, y, s * z];
    const cx = -0.28;
    const cz = 0.1;
    // spool: dark hub + wound erbium-doped fibre pack
    const hub = rod(0.05, 0.07, hubMat, 28);
    hub.position.set(...M(cx, deck, cz));
    inner.add(hub);
    const pack = new THREE.Mesh(new THREE.TorusGeometry(COIL_R, 0.03, 16, 48), erbium);
    pack.rotation.x = Math.PI / 2;
    pack.scale.z = 1.25;
    pack.position.set(...M(cx, coilY, cz));
    pack.castShadow = true;
    inner.add(pack);
    if (s === 1) pack.userData.labelA = true;

    // 980 nm pump laser: butterfly package with pins
    const pump = beveledBox(0.11, 0.035, 0.07, gold, 0.006);
    pump.position.set(...M(-0.5, deck + 0.018, 0.2));
    inner.add(pump);
    for (let i = 0; i < 4; i++) {
      for (const side of [-1, 1]) {
        const pin = rod(0.0025, 0.03, pinMat, 6);
        pin.rotation.x = Math.PI / 2;
        pin.position.set(...M(-0.535 + i * 0.023, deck + 0.012, 0.2 + side * 0.05));
        inner.add(pin);
      }
    }
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), materials.glow(0xff3030, 2.5));
    glow.position.set(...M(-0.443, deck + 0.02, 0.185));
    inner.add(glow);
    pumpGlow.push(glow);

    // WDM coupler where pump light joins the signal fibre
    const coupler = rod(0.011, 0.07, materials.brushedSteel(), 12);
    coupler.rotation.z = -Math.PI / 2;
    coupler.position.set(...M(-0.44, fy, 0.08));
    inner.add(coupler);

    // signal fibre: bulkhead → coupler → 3 turns of the coil → far bulkhead
    const entry = [M(-0.65, 0, 0.02), M(-0.6, -0.05, 0.05), M(-0.5, fy, 0.08), M(-0.37, fy, 0.09)];
    const helix = [];
    for (let i = 0; i <= 72; i++) {
      const t = i / 72;
      const a = Math.PI + t * 3 * TAU;
      helix.push(M(cx + COIL_R * Math.cos(a), coilY - 0.018 + 0.036 * t, cz + COIL_R * Math.sin(a)));
    }
    const exit = [
      helix[helix.length - 1],
      M(-0.3, coilY + 0.06, 0.17),
      M(-0.1, coilY + 0.055, 0.2),
      M(0.3, coilY + 0.055, 0.205),
      M(0.57, -0.03, 0.07),
      M(0.65, 0, 0.02),
    ];
    entry[entry.length - 1] = helix[0];
    const path = chainPath([entry, helix, exit], { tension: 0.4 });
    fibrePaths.push(path);
    for (const pts of [entry, exit]) inner.add(tubeAlong(pts, 0.006, fibreMat, { tubularSegments: 60, radialSegments: 6, tension: 0.4 }));
    inner.add(tubeAlong(helix, 0.0055, fibreMat, { tubularSegments: 220, radialSegments: 6 }));

    // pump light path (false colour: 980 nm is invisible)
    const pumpPts = [M(-0.445, fy - 0.01, 0.185), M(-0.44, fy, 0.13), M(-0.42, fy, 0.085)];
    inner.add(glowLine(pumpPts, 0.004, 0xff3030, 0.6));
    pumpPaths.push(chainPath([pumpPts]));

    // power: copper from the cable's conductor into the supply block
    const cu = [M(-0.65, 0.05, 0), M(-0.55, 0.04, -0.12), M(-0.2, fy, -0.135), M(-0.11, fy, -0.05)];
    inner.add(tubeAlong(cu, 0.011, copper, { tubularSegments: 40, radialSegments: 10 }));
  }
  // power-separation / supply block between the two amplifiers
  const psu = beveledBox(0.2, 0.09, 0.14, new THREE.MeshPhysicalMaterial({ color: 0x30343b, roughness: 0.55, metalness: 0.3 }), 0.01);
  psu.position.set(0, deck + 0.045, 0);
  inner.add(psu);
  for (let i = 0; i < 6; i++) {
    const fin = beveledBox(0.012, 0.035, 0.12, materials.aluminum(), 0.003);
    fin.position.set(-0.075 + i * 0.03, deck + 0.105, 0);
    inner.add(fin);
  }
  // copper current path for the flow dots: left feed → PSU → right feed
  const cuLeft = [[-0.65, 0.05, 0], [-0.55, 0.04, -0.12], [-0.2, fy, -0.135], [-0.11, fy, -0.05]];
  const cuRight = cuLeft.map(([x, y, z]) => [-x, y, -z]).reverse();
  const powerPath = chainPath([cuLeft, [[-0.11, fy, -0.05], [0.11, fy, 0.05]], cuRight]);

  // --- light dots --------------------------------------------------------
  const ampDots = lightDots(2 * 12 + 2 * 6 + 14, 1);
  rep.add(ampDots.mesh);
  // --- labels --------------------------------------------------------------
  const a1 = new THREE.Object3D();
  a1.position.set(rightPts[3][0], rightPts[3][1] + CAB_R, rightPts[3][2]);
  group.add(a1);
  labels.add('exterior', a1, 'Fibre-optic cable · 25 mm', [0, 0, 0], 70, 60);
  labels.add('exterior', rep, 'Repeater', [0.15, REP_R, 0], 80, 55);
  labels.add('exterior', group, 'Seabed · ~4 km down', [1.6, onSand(1.6, 0.75, 0), 0.75], -20, 50);

  const pack1 = inner.children.find((o) => o.userData.labelA);
  labels.add('repeater', pack1, 'Erbium-doped fibre', [0, 0, -0.04], 100, 60); // local -z = world up (torus is turned flat)
  labels.add('repeater', inner, 'Pump laser · 980 nm', [-0.5, deck + 0.018, 0.237], -55, 120);
  labels.add('repeater', inner, 'Power from the copper tube', [0.2, fy + 0.011, 0.135], 60, 80);
  labels.add('repeater', inner, 'Faded light in', [-0.5, fy + 0.006, 0.08], 280, 95);
  labels.add('repeater', inner, 'Boosted light out', [0.57, -0.03, 0.07], 20, 50);

  const _p = new THREE.Vector3();
  let mode = { reveal: 0, amp: false, sway: 0, water: true };

  function setReveal(r) {
    const open = r > 0.5;
    for (const m of housingBits) m.visible = !open;
    for (const m of cutBits) m.visible = open;
    inner.visible = open;
    pumpGlow.forEach((g) => (g.visible = open));
  }

  function phase(u) {
    group.rotation.y = mode.sway * Math.sin(TAU * u);
    light.set(u);
    snow.set(u);
    if (mode.water) sea.set(u);

    // amplifier: dim signal in, bright out; pump + power flowing
    let k = 0;
    if (mode.amp) {
      for (const path of fibrePaths) {
        const [b0, b1] = path.bounds;
        for (let i = 0; i < 12; i++) {
          const s = (u + i / 12) % 1;
          _p.copy(path.getPointAt(s));
          const g = s < b0 ? 0 : s > b1 ? 1 : (s - b0) / (b1 - b0);
          const bright = 0.35 + 2.6 * g;
          const r = 0.009 + 0.008 * g;
          ampDots.set(k++, _p, r * 1.8, r, r, 0x7fd0ff, bright);
        }
      }
      for (const path of pumpPaths) {
        for (let i = 0; i < 6; i++) {
          const s = (2 * u + i / 6) % 1;
          _p.copy(path.getPointAt(s));
          ampDots.set(k++, _p, 0.006, 0.006, 0.006, 0xff3a30, 2);
        }
      }
      for (let i = 0; i < 14; i++) {
        const s = (u + i / 14) % 1;
        _p.copy(powerPath.getPointAt(s));
        ampDots.set(k++, _p, 0.008, 0.008, 0.008, 0xffa040, 1.4);
      }
    }
    while (k < ampDots.mesh.count) ampDots.hide(k++);
    ampDots.commit();

  }

  return {
    group,
    parts: { repeater: rep, internals: inner, body },
    set({ reveal = 0, amp = false, sway = 0, water = true } = {}) {
      mode = { reveal, amp, sway, water };
      setReveal(reveal);
      sea.group.visible = snow.mesh.visible = light.group.visible = water;
    },
    phase,
  };
}

// ===========================================================================
// SET 2 — stepped cable cutaway
// ===========================================================================
const CUT_Y = PLINTH_H + 0.12 + 0.42;
const CUT_X0 = -1.7;

function buildCutaway(labels) {
  const group = new THREE.Group();
  const spin = new THREE.Group(); // rotates about the cable axis
  spin.position.y = CUT_Y;
  group.add(spin);
  const { pe, copper } = cableMaterials();
  // a cable someone has handled: smudges live in the coat, not the base
  pe.clearcoat = 0.3;
  pe.clearcoatRoughness = 0.32; // 0.45/0.22 bloomed a glint on the jacket rim
  pe.clearcoatRoughnessMap = smudgeMap();
  const mylar = new THREE.MeshPhysicalMaterial({ color: 0xc3c6c2, metalness: 0.3, roughness: 0.5, sheen: 0.4 });
  const alu = materials.aluminum(0xdde2e8);
  alu.roughness = 0.3;
  const pc = new THREE.MeshPhysicalMaterial({ color: 0xe9e5d8, roughness: 0.55, metalness: 0, clearcoat: 0.2 });
  const jelly = new THREE.MeshPhysicalMaterial({ color: 0xd9a441, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.42, depthWrite: false });

  // [outer r, inner r, exposed-band end x]
  const L = {
    pe: [0.42, 0.336, -0.75],
    mylar: [0.336, 0.322, -0.5],
    alu: [0.25, 0.237, 0.1],
    pc: [0.237, 0.193, 0.35],
    cu: [0.193, 0.16, 0.62],
    jelly: [0.16, 0, 0.9],
  };
  spin.add(shell(L.pe[0], L.pe[1], CUT_X0, L.pe[2], pe));
  spin.add(shell(L.mylar[0], L.mylar[1], CUT_X0, L.mylar[2], mylar));
  spin.add(shell(L.alu[0], L.alu[1], CUT_X0, L.alu[2], alu));
  spin.add(shell(L.pc[0], L.pc[1], CUT_X0, L.pc[2], pc));
  spin.add(shell(L.cu[0], L.cu[1], CUT_X0, L.cu[2], copper));
  spin.add(shell(L.jelly[0], 0, CUT_X0, L.jelly[2], jelly, 48));

  // 24 stranded steel wires, helical, lay length 6 (~17° lay angle). Drawn
  // wire: grain runs along the tube (V), hence the PI/2 anisotropy rotation.
  const wireSteel = materials.anisoSteel(0xb3bbc4, Math.PI / 2);
  wireSteel.roughness = 0.5;
  const WIRE_X1 = -0.15;
  const WR = 0.034;
  const WC = 0.286;
  for (let w = 0; w < 24; w++) {
    const a0 = (w / 24) * TAU;
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const x = CUT_X0 + ((WIRE_X1 - CUT_X0) * i) / 24;
      const a = a0 + (TAU * (x - CUT_X0)) / 6;
      pts.push([x, WC * Math.cos(a), WC * Math.sin(a)]);
    }
    const wire = tubeAlong(pts, WR, wireSteel, { tubularSegments: 40, radialSegments: 10 });
    spin.add(wire);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(WR, 10, 8), wireSteel);
    cap.position.set(...pts[pts.length - 1]);
    spin.add(cap);
  }

  // 16 fibres (8 pairs): two rings in the jelly, fanning out past it
  const tips = [];
  const fibreGroupMats = FIBRE_COLOURS.map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.35, metalness: 0, clearcoat: 0.4 }));
  const tipGeo = new THREE.SphereGeometry(0.016, 12, 8);
  for (let f = 0; f < 16; f++) {
    const ring = f < 6 ? 0.055 : 0.118;
    const a = f < 6 ? (f / 6) * TAU : ((f - 6) / 10) * TAU + 0.3;
    const y = ring * Math.cos(a);
    const z = ring * Math.sin(a);
    const fan = 1.6;
    const end = 1.38 + (f % 3) * 0.04;
    const pts = [
      [CUT_X0 + 0.01, y, z],
      [L.jelly[2], y, z],
      [L.jelly[2] + 0.2, y * 1.25, z * 1.25],
      [end, y * fan, z * fan],
    ];
    spin.add(tubeAlong(pts, 0.014, fibreGroupMats[f], { tubularSegments: 60, radialSegments: 8 }));
    const tip = new THREE.Mesh(tipGeo, materials.glow(0x9fe0ff, 3));
    tip.position.set(end, y * fan, z * fan);
    tip.userData.noOcclude = true;
    spin.add(tip);
    tips.push(tip);
  }

  // display cradles under the jacket and the copper band
  const cradleMat = materials.polymer(0x2a2d33);
  for (const [x, r] of [[-1.25, L.pe[0]], [0.48, L.cu[0]]]) {
    const hgt = CUT_Y - r - PLINTH_H;
    const c = beveledBox(0.16, hgt, 0.32, cradleMat, 0.02);
    c.position.set(x, PLINTH_H + hgt / 2, 0);
    c.receiveShadow = true;
    group.add(c);
  }

  // labels on a NON-spinning parent, at the top of each exposed band
  // alternate: odd layers labelled on the top, even ones on the front face
  const tag = (text, x, r, dir, len) => labels.add('layers', group, text, [x, CUT_Y + r, 0], dir, len);
  const front = (text, x, r, dir, len) => labels.add('layers', group, text, [x, CUT_Y - r * 0.25, r * 0.97], dir, len);
  tag('Polyethylene jacket', -1.0, L.pe[0], 90, 55);
  front('Mylar tape', -0.62, L.mylar[0], -80, 95);
  tag('Steel strength wires', -0.32, WC + WR, 80, 95);
  front('Aluminium water barrier', -0.02, L.alu[0], -70, 120);
  tag('Polycarbonate', 0.22, L.pc[0], 80, 120);
  front('Copper tube · carries power', 0.48, L.cu[0], -55, 110);
  tag('Petroleum jelly', 0.76, L.jelly[0], 70, 150);
  tag('8 fibre pairs', 1.3, 0.2, 30, 60);

  // per-fibre blink pattern (bits): fixed 8-step pattern each
  const PAT = '1101001011100110';
  function phase(u) {
    spin.rotation.x = TAU * u;
    const step = Math.floor(u * 16) % 16;
    tips.forEach((t, f) => (t.visible = PAT[(step + f * 3) % 16] === '1'));
  }
  return { group, parts: { spin }, set() {}, phase };
}

// ===========================================================================
// SET 3 — one fibre, enlarged
// ===========================================================================
const FY = 1.05;
const F0 = -1.6;
const F1 = 1.6;
const COAT = 0.4;
const CLAD = 0.28;
const CORE = 0.075;
const SLOT = 0.2;
const NS = 32; // pulse slots per lane (16 visible + 16 off-stage)
// WDM view fattens both fibres radially (x1.7) so five colour lanes fit
// legibly; lane offsets above are in that fattened core (0.1275).
const WDM_K = 1.7;
const PZ = -1.25; // partner (return) fibre
const PATTERNS = ['1011001110100101', '1100101101011001', '1001110100110110', '1110010110010011', '1010011011001101'];
const LANES = [
  { color: 0xff5a4a, dy: -0.09 },
  { color: 0xffae3a, dy: -0.045 },
  { color: 0x5aff8a, dy: 0 },
  { color: 0x45b8ff, dy: 0.045 },
  { color: 0xb07bff, dy: 0.09 },
];

function makeFibre({ coat }) {
  const g = new THREE.Group();
  const coatMat = new THREE.MeshPhysicalMaterial({ color: 0x2f62c9, roughness: 0.4, metalness: 0, clearcoat: 0.3 });
  const cladMat = new THREE.MeshPhysicalMaterial({ color: 0xdff2fb, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
  const coreMat = new THREE.MeshPhysicalMaterial({ color: 0x8fe4ff, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false, emissive: 0x2a8fd0, emissiveIntensity: 0.25 });
  const coatMesh = coat ? shell(COAT, CLAD + 0.002, F0, -0.7, coatMat) : null;
  if (coatMesh) g.add(coatMesh);
  const clad = shell(CLAD, CORE + 0.002, F0, F1 - 0.15, cladMat);
  const core = shell(CORE, 0, F0, F1 - 0.04, coreMat, 32);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(CORE, 24, 12, 0, TAU, 0, Math.PI / 2), coreMat);
  dome.rotation.z = -Math.PI / 2;
  dome.position.x = F1 - 0.04;
  g.add(clad, core, dome);
  return { group: g, coatMesh, clad, core };
}

function buildFibre(labels) {
  const group = new THREE.Group();
  const main = makeFibre({ coat: true });
  main.group.position.y = FY;
  group.add(main.group);
  const partner = makeFibre({ coat: false });
  partner.group.position.set(0, FY, PZ);
  partner.group.scale.set(1, WDM_K, WDM_K);
  group.add(partner.group);

  const postMat = materials.brushedSteel(0xb9c0c8);
  postMat.roughness = 0.5;
  const footMat = materials.polymer(0x2a2d33);
  const posts = (z) => {
    const g = new THREE.Group();
    for (const x of [-1.15, 1.1]) {
      const h = FY - CLAD - PLINTH_H;
      const p = rod(0.018, h, postMat, 16);
      p.position.set(x, PLINTH_H, z);
      const foot = rod(0.07, 0.02, footMat, 28);
      foot.position.set(x, PLINTH_H, z);
      const saddle = beveledBox(0.06, 0.03, 0.16, footMat, 0.008);
      saddle.position.set(x, FY - CLAD - 0.012, z);
      g.add(p, foot, saddle);
    }
    return g;
  };
  const mainPosts = posts(0);
  group.add(mainPosts);
  const partnerPosts = posts(PZ);
  group.add(partnerPosts);

  // ---- TIR ray: exact zigzag between the core walls, θ = 13° --------------
  const ri = CORE - 0.01;
  const theta = (13 * Math.PI) / 180;
  const dx = (2 * ri) / Math.tan(theta);
  const zig = [[F0, -ri, 0]];
  let x = F0;
  let sgn = 1;
  while (x + dx < F1 - 0.06) {
    x += dx;
    zig.push([x, sgn * ri, 0]);
    sgn = -sgn;
  }
  const xe = F1 - 0.06;
  const lastY = zig[zig.length - 1][1];
  zig.push([xe, lastY + ((xe - x) / dx) * 2 * ri * -Math.sign(lastY), 0]);
  const rayPath = chainPath(zig.slice(0, -1).map((p, i) => [p, zig[i + 1]]));
  const ray = new THREE.Group();
  ray.position.y = FY;
  for (let i = 0; i < zig.length - 1; i++) ray.add(glowLine([zig[i], zig[i + 1]], 0.005, 0x7fe3ff, 0.35));
  // bounce flashes on the core wall
  const bounceFlash = zig.slice(1, -1).map((p) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 8), new THREE.MeshBasicMaterial({ color: 0xbff3ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(...p);
    m.userData.noOcclude = true;
    ray.add(m);
    return m;
  });
  group.add(ray);

  // ---- transmitter / receiver modules (speed + wdm) -----------------------
  const modMat = new THREE.MeshPhysicalMaterial({ color: 0x3a3e45, roughness: 0.45, metalness: 0.5 });
  const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x111316, roughness: 0.2, metalness: 0.2 });
  const tx = new THREE.Group();
  const txBody = beveledBox(0.42, 0.34, 0.34, modMat, 0.03);
  txBody.position.set(F0 - 0.24, FY, 0);
  const txNose = rod(0.09, 0.06, lensMat, 24);
  txNose.rotation.z = -Math.PI / 2;
  txNose.position.set(F0 - 0.04, FY, 0);
  const txLamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 10), new THREE.MeshBasicMaterial({ color: 0xff4040, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  txLamp.position.set(F0 - 0.005, FY, 0);
  txLamp.userData.noOcclude = true;
  tx.add(txBody, txNose, txLamp);
  const rx = new THREE.Group();
  const rxBody = beveledBox(0.42, 0.34, 0.34, modMat, 0.03);
  rxBody.position.set(F1 + 0.24, FY, 0);
  const rxFace = rod(0.1, 0.02, new THREE.MeshPhysicalMaterial({ color: 0x1b2433, roughness: 0.25, metalness: 0.4 }), 24);
  rxFace.rotation.z = Math.PI / 2;
  rxFace.position.set(F1 + 0.035, FY, 0);
  const rxLamp = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 10), new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  rxLamp.position.set(F1 + 0.24, FY + 0.175, 0.12);
  rxLamp.userData.noOcclude = true;
  rx.add(rxBody, rxFace, rxLamp);
  group.add(tx, rx);

  // ---- WDM: five lasers → mux prism; demux prism → five detectors ---------
  const wdm = new THREE.Group();
  group.add(wdm);
  const prismMat = new THREE.MeshPhysicalMaterial({ color: 0xe8f6ff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false, clearcoat: 0 });
  const prismGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.42, 3);
  prismGeo.rotateX(Math.PI / 2);
  const muxX = F0 - 0.3;
  const demuxX = F1 + 0.3;
  const fanX = 0.5;
  const fanY = (k) => FY + (k - 2) * 0.17;
  const mux = new THREE.Mesh(prismGeo, prismMat);
  mux.position.set(muxX, FY, 0);
  mux.rotation.z = Math.PI / 2;
  const demux = new THREE.Mesh(prismGeo, prismMat);
  demux.position.set(demuxX, FY, 0);
  demux.rotation.z = -Math.PI / 2;
  wdm.add(mux, demux);
  const detLamps = [];
  const laserLamps = [];
  LANES.forEach((lane, k) => {
    const lx = muxX - fanX;
    const las = beveledBox(0.16, 0.08, 0.1, modMat, 0.012);
    las.position.set(lx - 0.06, fanY(k), 0);
    const det = beveledBox(0.12, 0.08, 0.1, modMat, 0.012);
    det.position.set(demuxX + fanX + 0.05, fanY(k), 0);
    wdm.add(las, det);
    wdm.add(glowLine([[lx + 0.02, fanY(k), 0], [muxX, FY + lane.dy * 0.4, 0], [F0, FY + lane.dy, 0]], 0.006, lane.color, 0.55));
    wdm.add(glowLine([[F1 - 0.04, FY + lane.dy, 0], [demuxX, FY + lane.dy * 0.4, 0], [demuxX + fanX - 0.01, fanY(k), 0]], 0.006, lane.color, 0.55));
    const mk = (px) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), new THREE.MeshBasicMaterial({ color: lane.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.position.set(px, fanY(k), 0.052);
      m.userData.noOcclude = true;
      wdm.add(m);
      return m;
    };
    wdm.add(glowLine([[F0, FY + lane.dy, 0], [F1 - 0.04, FY + lane.dy, 0]], 0.008, lane.color, 0.3));
    wdm.add(glowLine([[F0, FY + lane.dy, PZ], [F1 - 0.04, FY + lane.dy, PZ]], 0.008, lane.color, 0.25));
    laserLamps.push(mk(lx - 0.06));
    detLamps.push(mk(demuxX + fanX + 0.05));
  });
  // partner fibre's end modules (it sends the other way)
  const pModL = beveledBox(0.5, 0.56, 0.56, modMat, 0.04);
  pModL.position.set(F0 - 0.27, FY, PZ);
  const pModR = beveledBox(0.5, 0.56, 0.56, modMat, 0.04);
  pModR.position.set(F1 + 0.27, FY, PZ);
  wdm.add(pModL, pModR);

  const dots = lightDots(LANES.length * NS * 2 + NS + 3 * 6, 1);
  group.add(dots.mesh);

  // ---- labels ---------------------------------------------------------------
  labels.add('fibre', group, 'Core · 9 µm', [F1 - 0.02, FY + CORE, 0], 115, 60);
  labels.add('fibre', group, 'Cladding · 125 µm', [0.75, FY + CLAD, 0], 80, 55);
  labels.add('fibre', group, 'Coating · 250 µm', [-0.82, FY + COAT, 0], 75, 60);
  labels.add('fibre', group, 'Light ray', [zig[3][0], FY + zig[3][1], 0], -70, 70);
  labels.add('speed', group, 'Laser', [F0 - 0.24, FY + 0.17, 0], 70, 45);
  labels.add('speed', group, 'Photodiode', [F1 + 0.24, FY + 0.17, 0], 105, 45);
  labels.add('speed', group, 'Pulses of light · 1s and 0s', [0.4, FY - CLAD, 0], -70, 55);
  labels.add('wdm', wdm, 'Multiplexer', [muxX, FY + 0.2, 0], 75, 75);
  labels.add('wdm', wdm, 'Demultiplexer', [demuxX, FY + 0.2, 0], 80, 75);
  labels.add('wdm', group, 'Send fibre', [0.5, FY - CLAD * WDM_K, 0], -75, 45);
  labels.add('wdm', group, 'Return fibre', [0.6, FY + CLAD * WDM_K, PZ], 70, 50);

  let mode = 'tir';
  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const isOne = (pat, j) => pat[((j % 16) + 16) % 16] === '1';

  function set({ fibre = 'tir' } = {}) {
    mode = fibre;
    main.coatMesh.visible = mode === 'tir';
    ray.visible = mode === 'tir';
    tx.visible = rx.visible = mode === 'speed';
    wdm.visible = mode === 'wdm';
    partner.group.visible = mode === 'wdm';
    partnerPosts.visible = false; // fattened fibres float free in the WDM view
    mainPosts.visible = mode !== 'wdm';
    main.group.scale.set(1, mode === 'wdm' ? WDM_K : 1, mode === 'wdm' ? WDM_K : 1);
  }

  // slot j's x at lap u (lane travelling +x from F0)
  const slotX = (j, u) => F0 + (((j + 16 * u) % NS) + NS) % NS * SLOT;

  function phase(u) {
    let k = 0;
    if (mode === 'tir') {
      // three photons, each with a short trail, one path per lap
      for (let h = 0; h < 3; h++) {
        for (let tr = 0; tr < 6; tr++) {
          const s = (u + h / 3 - tr * 0.006 + 1) % 1;
          _p.copy(rayPath.getPointAt(s));
          _p.y += FY;
          const r = 0.016 * (1 - tr * 0.13);
          dots.set(k++, _p, r, r, r, 0xbff3ff, 2.8 * (1 - tr * 0.15));
        }
      }
      // flash a wall bounce as a photon passes it
      const heads = [0, 1, 2].map((h) => rayPath.getPointAt((u + h / 3) % 1).x);
      bounceFlash.forEach((m) => {
        const d = Math.min(...heads.map((hx) => Math.abs(hx - m.position.x)));
        m.material.opacity = clamp01(1 - d / 0.12) * 0.9;
      });
    } else if (mode === 'speed') {
      let lit = 0;
      let fire = 0;
      for (let j = 0; j < NS; j++) {
        const px = slotX(j, u);
        if (!isOne(PATTERNS[0], j) || px > F1 - 0.04) continue;
        _p.set(px, FY, 0);
        dots.set(k++, _p, 0.085, 0.05, 0.05, 0x9fe6ff, 2.4);
        if (px > F1 - 0.04 - SLOT) lit = 1;
        if (px < F0 + SLOT * 0.6) fire = 1;
      }
      rxLamp.material.opacity = lit ? 1 : 0.08;
      txLamp.material.opacity = fire ? 1 : 0.08;
    } else {
      LANES.forEach((lane, li) => {
        const pat = PATTERNS[li];
        let lit = 0;
        let fire = 0;
        for (let j = 0; j < NS; j++) {
          if (!isOne(pat, j)) continue;
          const px = slotX(j, u);
          if (px > F1 - 0.04) continue;
          _p.set(px, FY + lane.dy, 0);
          dots.set(k++, _p, 0.07, 0.02, 0.02, lane.color, 1.25);
          if (px > F1 - 0.04 - SLOT) lit = 1;
          if (px < F0 + SLOT * 0.6) fire = 1;
          // partner: the same field mirrored, travelling −x
          _p.set(-px, FY + lane.dy, PZ);
          dots.set(k++, _p, 0.07, 0.02, 0.02, lane.color, 1.0);
        }
        detLamps[li].material.opacity = lit ? 1 : 0.1;
        laserLamps[li].material.opacity = fire ? 1 : 0.1;
      });
    }
    while (k < dots.mesh.count) dots.hide(k++);
    dots.commit();
  }

  return { group, parts: { main: main.group, partner: partner.group, ray }, set, phase };
}

// ===========================================================================
// SET 4 — shore end: plough furrow + armoured cable vs bare deep-sea cable
// ===========================================================================
const SHORE_TOP = PLINTH_H + 0.38;
const TRENCH_Z = 0.25;
const ARM_R = 0.07;
const shoreH = (x, z) => {
  const ripple = 0.006 * Math.sin(x * 8 + z * 3) + 0.008 * Math.sin(x * 1.3 - z * 2.2);
  const f = Math.exp(-(((z - TRENCH_Z) / 0.17) ** 2));
  const fill = win(x, -0.35, 0.35); // 0 open furrow → 1 backfilled
  return ripple + f * (-0.2 * (1 - fill) + 0.028 * fill);
};

function buildShore(labels) {
  const group = new THREE.Group();
  group.add(sandBlock({ w: 4.4, d: 2.2, base: PLINTH_H, top: SHORE_TOP, h: shoreH, color: 0xc4ad84, seed: 3 }));
  const { pe, steel } = cableMaterials();
  const yarn = new THREE.MeshPhysicalMaterial({ color: 0x2b241d, roughness: 0.92, metalness: 0 });

  // double-armoured cable lying at the furrow floor, running under the backfill
  const ARM_Y = SHORE_TOP - 0.2 + ARM_R + 0.004;
  const XE = -2.2;
  const jacket = shell(ARM_R - 0.004, 0, 0.35, 2.0, yarn, 40); // tar-yarn serving, under the backfill
  jacket.position.y = ARM_Y; // shell() builds on the X axis — lift onto the furrow
  jacket.position.z = TRENCH_Z;
  group.add(jacket);
  // two counter-laid rings of armour wire, stepped out of the cut face
  const ring = (count, rc, wr, x0, x1, lay) => {
    for (let w = 0; w < count; w++) {
      const a0 = (w / count) * TAU;
      const pts = [];
      const n = Math.max(8, Math.ceil((x1 - x0) * 30));
      for (let i = 0; i <= n; i++) {
        const xx = x0 + ((x1 - x0) * i) / n;
        const a = a0 + (lay * TAU * (xx - x0)) / 1.2;
        pts.push([xx, ARM_Y + rc * Math.cos(a), TRENCH_Z + rc * Math.sin(a)]);
      }
      group.add(tubeAlong(pts, wr, steel, { tubularSegments: pts.length * 2, radialSegments: 8 }));
    }
  };
  ring(18, 0.056, 0.0115, XE - 0.1, 0.45, 1); // outer armour, exposed along the open furrow
  ring(14, 0.036, 0.009, XE - 0.17, XE + 0.03, -1);
  const coreCab = shell(0.026, 0, XE - 0.24, XE + 0.03, pe, 24);
  coreCab.position.y = ARM_Y;
  coreCab.position.z = TRENCH_Z;
  group.add(coreCab);
  const tipDome = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 10, 0, TAU, 0, Math.PI / 2), pe);
  tipDome.rotation.z = Math.PI / 2;
  tipDome.position.set(XE - 0.24, ARM_Y, TRENCH_Z);
  group.add(tipDome);

  // thin deep-sea cable lying bare, burrowing in at both ends
  const thinPts = [];
  for (let i = 0; i <= 12; i++) {
    const xx = -1.9 + (3.8 * i) / 12;
    const zz = -0.55 + 0.08 * Math.sin(xx * 1.4);
    const dive = i === 0 || i === 12 ? -0.06 : 0;
    thinPts.push([xx, SHORE_TOP + shoreH(xx, zz) + CAB_R * 0.55 + dive, zz]);
  }
  group.add(tubeAlong(thinPts, CAB_R, pe, { tubularSegments: 140, radialSegments: 14 }));

  labels.add('shore', group, 'Shore cable · double steel armour', [-0.6, ARM_Y + ARM_R, TRENCH_Z], 65, 80);
  labels.add('shore', group, 'Plough furrow · backfilled', [0.9, SHORE_TOP + 0.03, TRENCH_Z], 50, 70);
  labels.add('shore', group, 'Deep-sea cable · 25 mm', [thinPts[9][0], thinPts[9][1] + CAB_R, thinPts[9][2]], -40, 60);

  let sway = 0;
  return {
    group,
    parts: { jacket },
    set({ sway: s = 0.3 } = {}) {
      sway = s;
    },
    phase(u) {
      group.rotation.y = sway * Math.sin(TAU * u);
    },
  };
}

// ===========================================================================
// SET 5 — laying: a cable ship paying cable out over its stern
// ===========================================================================
// Ship frame: the ship holds still while the seabed, its pebbles, the caustics
// and the cable's tick marks all slide aft at one speed — LAY_SCROLL units per
// lap, which equals the sand block's width, so every scrolled thing (wrapped
// mod LAY_W) is back where it started at the wrap. Depth is squeezed: a real
// cable touches down kilometres astern, not one ship-length.
const LAY_W = 4.4;
const LAY_D = 1.8;
const LAY_SEA = SAND_TOP + 1.05;
const LAY_SCROLL = LAY_W;
const TICK = 0.11; // tick-mark pitch on the cable; LAY_SCROLL / TICK = 40
const layH = (x, z) => 0.004 * Math.sin(x * 9 + z * 2) + 0.006 * Math.sin(z * 2.6 - x * 0.7);

function tickTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 8;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#16181c';
  ctx.fillRect(0, 0, 64, 8);
  ctx.fillStyle = '#d8d2b8';
  ctx.fillRect(0, 0, 9, 8);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// hull: a segmented box pinched into a bow and flared at the bilge; vertex
// colours paint the antifouling red below the waterline and a white boot-top
function hullMesh(L, H, B, draft) {
  const geo = new THREE.BoxGeometry(L, H, B, 40, 6, 10);
  const pos = geo.attributes.position;
  const cols = [];
  const red = new THREE.Color(0x8e2b22);
  const navy = new THREE.Color(0x1f2f48);
  const white = new THREE.Color(0xe9ecef);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = (x + L / 2) / L; // 0 stern → 1 bow
    const yb = clamp01((y + H / 2) / H); // 0 keel → 1 deck
    const bow = t > 0.72 ? Math.sqrt(Math.max(0, 1 - ((t - 0.72) / 0.28) ** 2)) : 1;
    const stern = t < 0.06 ? 0.86 + (t / 0.06) * 0.14 : 1;
    const bilge = 0.62 + 0.38 * Math.sqrt(yb);
    pos.setZ(i, pos.getZ(i) * Math.max(0.03, bow) * stern * bilge);
    // sheer: bow rises a touch; raked stem: the forefoot sweeps back below
    // the deck line, so the bow reads as a bow from the side too
    pos.setY(i, y + (yb > 0.5 ? 0.03 * t * t : 0));
    if (t > 0.8) pos.setX(i, x - (1 - yb) ** 1.5 * 0.22 * ((t - 0.8) / 0.2));
    const wl = y + H / 2; // height above keel
    const c = wl < draft ? red : wl < draft + 0.012 ? white : navy;
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1, clearcoat: 0.3, clearcoatRoughness: 0.4 });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

function buildLaying(labels) {
  const group = new THREE.Group();
  const { pe } = cableMaterials();
  const sand = sandBlock({ w: LAY_W, d: LAY_D, base: PLINTH_H, top: SAND_TOP, h: layH, color: 0x8a8170, seed: 9 });
  group.add(sand);
  const light = caustics(sand.userData.topGeo, [3, 1.2], { scrollX: 3 });
  group.add(light.group);
  const sea = waterColumn({ w: LAY_W, d: LAY_D, ground: (x, z) => SAND_TOP + layH(x, z), top: LAY_SEA });
  group.add(sea.group);
  const snow = marineSnow(80, { w: LAY_W, d: LAY_D, y0: SAND_TOP + 0.02, y1: LAY_SEA - 0.05, seed: 13 });
  group.add(snow.mesh);

  // pebbles that scroll aft with the seabed
  const rand = rng(21);
  const pebbleMat = new THREE.MeshStandardMaterial({ color: 0x5d5850, roughness: 0.9 });
  const pebbles = [];
  for (let i = 0; i < 34; i++) {
    const z = (rand() - 0.5) * LAY_D * 0.9;
    if (Math.abs(z) < 0.1) continue;
    const r = 0.012 + rand() * 0.03;
    const p = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), pebbleMat);
    p.scale.set(1, 0.55, 0.9);
    p.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    p.castShadow = true;
    group.add(p);
    pebbles.push({ p, x0: (rand() - 0.5) * LAY_W, z, r });
  }

  // --- the ship ------------------------------------------------------------
  const SHIP_K = 1.3; // ship drawn ~2x large against the squeezed depth
  const SHIP_L = 1.5;
  const SHIP_H = 0.2;
  const DRAFT = 0.085;
  const ship = new THREE.Group();
  ship.position.set(0.55, LAY_SEA - DRAFT * SHIP_K + (SHIP_H / 2) * SHIP_K, 0);
  ship.scale.setScalar(SHIP_K);
  group.add(ship);
  ship.add(hullMesh(SHIP_L, SHIP_H, 0.3, DRAFT));
  const deckY = SHIP_H / 2;
  const whitePaint = materials.paintedMetal(0xeef0f2);
  whitePaint.clearcoat = 0.3;
  const greyDeck = materials.polymer(0x5b6168);
  const deck = beveledBox(SHIP_L * 0.82, 0.012, 0.26, greyDeck, 0.004);
  deck.position.set(-0.08, deckY + 0.004, 0);
  ship.add(deck);
  // forward superstructure + bridge windows + mast
  const house = beveledBox(0.3, 0.16, 0.24, whitePaint, 0.015);
  house.position.set(0.38, deckY + 0.09, 0);
  const bridge = beveledBox(0.2, 0.07, 0.25, whitePaint, 0.012);
  bridge.position.set(0.4, deckY + 0.205, 0);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0e1a26, roughness: 0.1, metalness: 0.3, clearcoat: 0.6 });
  const windows = beveledBox(0.205, 0.022, 0.255, glass, 0.004);
  windows.position.set(0.4, deckY + 0.21, 0);
  const mast = rod(0.006, 0.16, materials.brushedSteel(), 8);
  mast.position.set(0.42, deckY + 0.24, 0);
  const funnel = beveledBox(0.08, 0.1, 0.09, whitePaint, 0.01);
  funnel.position.set(0.18, deckY + 0.2, 0);
  const band = beveledBox(0.082, 0.02, 0.092, materials.paintedMetal(0x2a6fdb), 0.005);
  band.position.set(0.18, deckY + 0.23, 0);
  ship.add(house, bridge, windows, mast, funnel, band);
  // porthole rows on both sides of the deckhouse, instanced
  const PORTS = 6;
  const portGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.004, 14);
  portGeo.rotateX(Math.PI / 2);
  const ports = new THREE.InstancedMesh(portGeo, glass, PORTS * 2);
  const _pm = new THREE.Matrix4();
  for (let i = 0; i < PORTS * 2; i++) {
    const side = i < PORTS ? 1 : -1;
    _pm.makeTranslation(0.27 + (i % PORTS) * 0.042, deckY + 0.1, side * 0.121);
    ports.setMatrixAt(i, _pm);
  }
  ship.add(ports);
  // cable tank hatches
  for (const x of [-0.15, 0.05]) {
    const tank = rod(0.08, 0.03, materials.paintedMetal(0x3b4a5c), 28);
    tank.position.set(x, deckY + 0.008, 0);
    ship.add(tank);
  }
  // cable engine drum (spins as cable pays out) + stern sheave + A-frame
  const drum = new THREE.Group();
  drum.position.set(-0.43, deckY + 0.06, 0);
  const drumBody = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 28), materials.paintedMetal(0xd8b23a));
  drumBody.rotation.x = Math.PI / 2;
  drum.add(drumBody);
  for (const s of [-1, 1]) {
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.012, 28), materials.paintedMetal(0x2b2f36));
    flange.rotation.x = Math.PI / 2;
    flange.position.z = s * 0.075;
    drum.add(flange);
  }
  const spoke = beveledBox(0.1, 0.012, 0.15, materials.paintedMetal(0x2b2f36), 0.003);
  drum.add(spoke);
  ship.add(drum);
  const sheave = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 10, 24), materials.brushedSteel());
  sheave.position.set(-SHIP_L / 2 - 0.02, deckY + 0.01, 0);
  ship.add(sheave);
  const steelA = materials.paintedMetal(0xd8b23a);
  for (const s of [-1, 1]) {
    const leg = tubeAlong([[-SHIP_L / 2 + 0.06, deckY, s * 0.12], [-SHIP_L / 2 - 0.04, deckY + 0.2, s * 0.03]], 0.01, steelA, { tubularSegments: 4, radialSegments: 8 });
    ship.add(leg);
  }
  const lifeboat = beveledBox(0.08, 0.03, 0.035, materials.polymer(0xf07a1f), 0.012);
  lifeboat.position.set(0.3, deckY + 0.12, 0.14);
  ship.add(lifeboat);

  // --- the cable: drum → over the sheave → down to the seabed ---------------
  const ticks = tickTexture();
  const sheaveW = new THREE.Vector3(ship.position.x + (-SHIP_L / 2 - 0.07) * SHIP_K, ship.position.y + (deckY + 0.01) * SHIP_K, 0);
  const yBed = SAND_TOP + CAB_R * 0.6;
  const xT = -1.55; // touchdown
  const fall = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    const x = sheaveW.x + (xT - sheaveW.x) * t;
    // tangent horizontal at touchdown: parabola in (1 - t)
    fall.push([x, yBed + (sheaveW.y - yBed) * (1 - t) ** 2, 0]);
  }
  const deckRun = [
    [ship.position.x - 0.43 * SHIP_K, ship.position.y + (deckY + 0.11) * SHIP_K, 0],
    [ship.position.x - 0.6 * SHIP_K, ship.position.y + (deckY + 0.07) * SHIP_K, 0],
    [sheaveW.x + 0.02, sheaveW.y + 0.05, 0],
    [sheaveW.x - 0.01, sheaveW.y, 0],
  ];
  const bed = [
    [xT, yBed, 0],
    [-LAY_W / 2 + 0.02, yBed, 0],
  ];
  const cableParts = [deckRun, fall, bed].map((pts) => {
    const mat = pe.clone();
    mat.map = ticks.clone();
    mat.map.needsUpdate = true;
    const m = tubeAlong(pts, CAB_R, mat, { tubularSegments: 90, radialSegments: 12, tension: 0.3 });
    const len = m.userData.curve.getLength();
    mat.map.repeat.set(len / TICK, 1);
    group.add(m);
    return m;
  });
  // the end of the laid cable ducks into the sand at the block edge
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 8), new THREE.MeshStandardMaterial({ color: 0x8a8170, roughness: 0.97 }));
  tail.scale.set(1.2, 0.3, 1);
  tail.position.set(-LAY_W / 2 + 0.05, SAND_TOP, 0);
  group.add(tail);

  labels.add('laying', ship, 'Cable ship', [0.4, deckY + 0.3, 0], 70, 55);
  labels.add('laying', group, 'Paid out over the stern', [fall[6][0], fall[6][1], 0], 15, 70);
  labels.add('laying', group, 'Settles onto the seabed', [xT + 0.35, yBed + CAB_R, 0], -60, 60);

  let sway = 0;
  return {
    group,
    parts: { ship, drum },
    set({ sway: s = 0 } = {}) {
      sway = s;
    },
    phase(u) {
      group.rotation.y = sway * Math.sin(TAU * u);
      light.set(u);
      sea.set(u);
      snow.set(u);
      // ship pitch/heave: whole cycles
      ship.rotation.z = 0.012 * Math.sin(TAU * 2 * u);
      ship.position.y = LAY_SEA + (SHIP_H / 2 - DRAFT) * SHIP_K + 0.006 * Math.sin(TAU * 2 * u + 1);
      drum.rotation.z = -TAU * 12 * u;
      // cable flows aft: LAY_SCROLL / TICK = 40 whole tick pitches per lap
      for (const m of cableParts) m.material.map.offset.x = -40 * u;
      for (const { p, x0, z, r } of pebbles) {
        const x = ((((x0 + LAY_W / 2 - LAY_SCROLL * u) % LAY_W) + LAY_W) % LAY_W) - LAY_W / 2;
        const edge = clamp01((LAY_W / 2 - Math.abs(x)) / 0.15);
        p.position.set(x, SAND_TOP + layH(x, z) + r * 0.25, z);
        p.scale.set(edge, 0.55 * edge, 0.9 * edge);
      }
    },
  };
}

// ===========================================================================
// SET 6 — route: an Atlantic cross-section, Virginia Beach to Bilbao
// ===========================================================================
// Width 4.8 ~ 6,600 km, depth 0.95 ~ 5 km: vertical exaggeration ~280x
// (disclosed in the step hint). Profile: continental shelf, slope, abyssal
// plain, the Mid-Atlantic Ridge with its rift valley, and back up to Spain.
const RW = 4.8;
const RD = 0.7;
const R_SEA = PLINTH_H + 1.15;
const R_PROFILE = [
  [-2.4, -0.1], [-2.15, -0.085], [-2.0, -0.04], [-1.94, 0.04], [-1.55, 0.1], [-1.3, 0.55], [-1.12, 0.86],
  [-0.8, 0.93], [-0.4, 0.9], [-0.12, 0.66], [0.06, 0.47], [0.13, 0.56], [0.2, 0.46], [0.42, 0.68], [0.85, 0.92],
  [1.25, 0.88], [1.42, 0.5], [1.6, 0.1], [1.94, 0.04], [2.0, -0.04], [2.15, -0.09], [2.4, -0.11],
];

function buildRoute(labels) {
  const group = new THREE.Group();
  const prof = new THREE.CatmullRomCurve3(R_PROFILE.map(([x, d]) => new THREE.Vector3(x, R_SEA - d, 0)), false, 'catmullrom', 0.3);
  const top = prof.getPoints(260); // x ascending
  const yAt = (x) => {
    let i = 1;
    while (i < top.length - 1 && top[i].x < x) i++;
    const a = top[i - 1];
    const b = top[i];
    return a.y + ((x - a.x) / (b.x - a.x || 1)) * (b.y - a.y);
  };

  // seabed slab: cross-section shape extruded through the depth
  const ground = new THREE.Shape();
  ground.moveTo(-RW / 2, PLINTH_H);
  top.forEach((p) => ground.lineTo(p.x, p.y));
  ground.lineTo(RW / 2, PLINTH_H);
  ground.lineTo(-RW / 2, PLINTH_H);
  const gGeo = new THREE.ExtrudeGeometry(ground, { depth: RD, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 2, curveSegments: 1 });
  gGeo.translate(0, 0, -RD / 2);
  // colour by height and facing: land green-tan, sediment on the floor,
  // darker rock down the cut face
  const gp = gGeo.attributes.position;
  const gn = gGeo.attributes.normal;
  const cols = [];
  const land = new THREE.Color(0x7e8a55);
  const sed = new THREE.Color(0x8c8068);
  const rock = new THREE.Color(0x4b4038);
  const tmp = new THREE.Color();
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i);
    const y = gp.getY(i);
    if (gn.getY(i) > 0.3) tmp.copy(y > R_SEA ? land : sed);
    else tmp.copy(rock).lerp(sed, clamp01((y - PLINTH_H) / Math.max(0.05, yAt(x) - PLINTH_H)) ** 2);
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  gGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const gMesh = new THREE.Mesh(gGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  gMesh.receiveShadow = true;
  gMesh.castShadow = true;
  group.add(gMesh);

  // the ocean: between the profile and sea level, shelf edge to shelf edge
  const wet = top.filter((p) => p.y < R_SEA);
  const water = new THREE.Shape();
  water.moveTo(wet[0].x, R_SEA);
  wet.forEach((p) => water.lineTo(p.x, p.y + 0.001));
  water.lineTo(wet[wet.length - 1].x, R_SEA);
  water.lineTo(wet[0].x, R_SEA);
  const wGeo = new THREE.ExtrudeGeometry(water, { depth: RD - 0.004, bevelEnabled: false, curveSegments: 1 });
  wGeo.translate(0, 0, -(RD - 0.004) / 2);
  const wMat = new THREE.MeshPhysicalMaterial({ color: 0x2a7fb5, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false });
  const wMesh = new THREE.Mesh(wGeo, wMat);
  wMesh.userData.noOcclude = true;
  group.add(wMesh);

  // landing stations + beach manholes
  const stationMat = materials.paintedMetal(0xd9dde2);
  stationMat.clearcoat = 0.2;
  const roofMat = materials.polymer(0x3a3f47);
  const stations = [];
  for (const s of [-1, 1]) {
    const x = s * 2.24;
    const st = new THREE.Group();
    st.position.set(x, yAt(x), -0.05);
    const body = beveledBox(0.16, 0.08, 0.14, stationMat, 0.01);
    body.position.y = 0.04;
    const roof = beveledBox(0.17, 0.012, 0.15, roofMat, 0.004);
    roof.position.y = 0.084;
    const vent = beveledBox(0.03, 0.02, 0.03, materials.aluminum(), 0.004);
    vent.position.set(0.03, 0.1, 0.02);
    st.add(body, roof, vent);
    group.add(st);
    stations.push(st);
  }

  // cable on the cut face: buried across the shelves, laid on the deep floor
  const FZ = RD / 2 + 0.006;
  const burial = (x) => {
    const depth = R_SEA - yAt(x);
    return depth < 0.3 ? -0.028 : 0.006; // shallower than ~1.5 km: buried
  };
  const cablePts = [[-2.24, yAt(-2.24) + 0.02, -0.05], [-2.2, yAt(-2.2) - 0.03, FZ - 0.01]];
  for (let x = -2.1; x <= 2.1001; x += 0.035) cablePts.push([x, yAt(x) + burial(x), FZ]);
  cablePts.push([2.2, yAt(2.2) - 0.03, FZ - 0.01], [2.24, yAt(2.24) + 0.02, -0.05]);
  const cableMat = new THREE.MeshPhysicalMaterial({ color: 0x15171b, roughness: 0.5, metalness: 0, clearcoat: 0.25 });
  const cable = tubeAlong(cablePts, 0.011, cableMat, { tubularSegments: 400, radialSegments: 8, tension: 0.2 });
  group.add(cable);
  const path = cable.userData.curve;

  // repeaters strung along the deep part
  const REP_S = [];
  const repMeshes = [];
  for (let i = 0; i < 11; i++) {
    const s = 0.2 + (i * 0.6) / 10;
    REP_S.push(s);
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.07, 6, 14), new THREE.MeshPhysicalMaterial({ color: 0xb58a5c, metalness: 1, roughness: 0.45, emissive: 0x3fb8ff, emissiveIntensity: 0 }));
    m.position.copy(path.getPointAt(s));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), path.getTangentAt(s));
    group.add(m);
    repMeshes.push(m);
  }
  // fraction of the way from the last gain stage (shore station or repeater)
  const stages = [0, ...REP_S, 1];
  const sinceGain = (s, dir) => {
    for (let i = 0; i < stages.length - 1; i++) {
      if (s >= stages[i] && s <= stages[i + 1]) {
        const f = (s - stages[i]) / (stages[i + 1] - stages[i]);
        return dir > 0 ? f : 1 - f;
      }
    }
    return 0;
  };
  const N = 36;
  const dots = lightDots(N * 2, 1);
  group.add(dots.mesh);
  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();

  const lt = (x) => [x, yAt(x) + 0.12, -0.05];
  labels.add('route', group, 'Virginia Beach, USA', lt(-2.24), 60, 55);
  labels.add('route', group, 'Bilbao, Spain', lt(2.24), 85, 55);
  labels.add('route', group, 'Repeater every ~80 km', [path.getPointAt(REP_S[7]).x, path.getPointAt(REP_S[7]).y + 0.02, FZ], -70, 70);
  labels.add('route', group, 'Mid-Atlantic Ridge', [0.06, yAt(0.06) + 0.01, 0], 95, 70);
  labels.add('route', group, 'Abyssal plain · ~5 km down', [-0.55, yAt(-0.55) + 0.008, FZ], -80, 55);
  labels.add('route', group, 'Buried on the shelf', [-1.75, yAt(-1.75) - 0.02, FZ], -62, 150);

  let sway = 0;
  return {
    group,
    parts: { cable, stations },
    set({ sway: s = 0 } = {}) {
      sway = s;
    },
    phase(u) {
      group.rotation.y = sway * Math.sin(TAU * u);
      let k = 0;
      const glow = repMeshes.map(() => 0);
      for (const dir of [1, -1]) {
        for (let i = 0; i < N; i++) {
          const f = (u + i / N) % 1;
          const s = dir > 0 ? f : 1 - f;
          _p.copy(path.getPointAt(s));
          _t.copy(path.getTangentAt(s)).multiplyScalar(dir);
          _p.z += 0.012;
          _p.y += dir * 0.006;
          const g = sinceGain(s, dir);
          dots.set(k++, _p, 0.035, 0.011, 0.011, dir > 0 ? 0x7fd8ff : 0xffc76a, 2.6 * (1 - 0.8 * g), _t);
          REP_S.forEach((r, j) => (glow[j] = Math.max(glow[j], clamp01(1 - Math.abs(s - r) / 0.012))));
        }
      }
      dots.commit();
      repMeshes.forEach((m, j) => (m.material.emissiveIntensity = 1.6 * glow[j]));
    },
  };
}

// ===========================================================================
export function buildFiberOptics({ scene }) {
  // No plinth (by request): every set keeps its PLINTH_H-based layout and the
  // root drops by that height, so each one stands on the stage's shadow floor.
  const root = new THREE.Group();
  root.position.y = -PLINTH_H;
  scene.add(root);

  const labels = calloutSets(['exterior', 'layers', 'fibre', 'speed', 'wdm', 'repeater', 'laying', 'shore', 'route']);
  const sets = {
    seabed: buildSeabed(labels),
    cable: buildCutaway(labels),
    fibre: buildFibre(labels),
    shore: buildShore(labels),
    laying: buildLaying(labels),
    route: buildRoute(labels),
  };
  Object.values(sets).forEach((s) => root.add(s.group));
  skipTransparentInPrepass(root);

  let view = 'seabed';
  let u = 0;
  const handles = {
    group: root,
    parts: Object.fromEntries(Object.entries(sets).map(([k, s]) => [k, s.parts])),
    setLabels: labels.setLabels,
    // pin EVERYTHING a step depends on (pre-flight #4)
    set({ view: v = 'seabed', reveal = 0, amp = false, sway = 0, water = true, fibre = 'tir' } = {}) {
      view = v;
      for (const [k, s] of Object.entries(sets)) showSet(s.group, k === view);
      sets.seabed.set({ reveal, amp, sway, water });
      sets.fibre.set({ fibre });
      for (const k of ['shore', 'laying', 'route']) sets[k].set({ sway: view === k ? sway : 0 });
      handles.setPhase(u);
    },
    setPhase(t) {
      u = ((t % 1) + 1) % 1;
      sets[view].phase(u);
    },
  };
  handles.set({ view: 'seabed' });
  return handles;
}
