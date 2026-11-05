import * as THREE from 'three';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, tubeAlong, bladeRing } from '../../framework/geometry.js';
import { concreteAlbedoMap } from '../../framework/textures.js';
import { clamp01, smooth, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';
import { buildRoadsterCar, WHEEL_R, CG_Y, XT } from '../tesla-roadster-fan-car/car.js';

// How the Roadster flies on air: the car (single-seat "Rocket" trim, shared
// builder) over a landing pad on a test-site apron, plus a MACRO BENCH that
// takes the thruster chain apart at enlarged scale: compressor → carbon-wrapped
// tank (cutaway) → valve → sectioned de Laval nozzle → cold plume.
//
// SCALE: built in metres, scene root scaled by SCALE. The car is true size
// (4.36 m). The bench is enlarged for legibility (real tanks ~0.6–0.9 m; the
// bench tank is 2.0 m) — the copy says so.
//
// Nozzle (bench units): chamber r 0.14 → throat r 0.055 at 0.38 → exit r 0.21
// at 0.9. Area ratio exit/throat ≈ 14.6, roughly what a full expansion from
// ~380 bar to 1 bar would want for air; ideal exit ≈ 690 m/s.
//
// ONE pose function: set({...}); the timelines own every cumulative angle and
// phase (wheel, fan, flow, roll) so each lap closes on whole turns.

export const SCALE = 0.4;
const PAD_R = 4.2;
const RUN_W = 7;
const RUN_L = 44;
const TILE = 4 * Math.PI * WHEEL_R; // runway texture tile = two wheel turns

// bench layout (bench-local metres, axis height AX)
const AX = 1.25;
const TANK_X0 = -1.8;
const TANK_X1 = 0.2;
const TANK_R = 0.4;
const NOZ_X = 0.95;
const NOZ_L = 0.9;
const nozzleR = (s) => {
  // inner radius along the nozzle, s = 0..NOZ_L
  if (s < 0.18) return 0.14;
  if (s < 0.38) {
    const t = (s - 0.18) / 0.2;
    return 0.14 + (0.055 - 0.14) * (t * t * (3 - 2 * t));
  }
  const t = (s - 0.38) / (NOZ_L - 0.38);
  return 0.055 + (0.21 - 0.055) * (1 - (1 - t) * (1 - t)) * 0.92 + 0.155 * 0.08 * t;
};

function skipAO(root) {
  // GTAO/DoF passes re-render with scene.overrideMaterial; translucent
  // overlays would become solid walls there — skip them in those passes
  root.traverse((o) => {
    if (!o.isMesh && !o.isSprite && !o.isPoints) return;
    o.userData.noOcclude = true;
    o.onBeforeRender = (r, scene, cam, geo) => {
      if (!scene.overrideMaterial) return;
      o.userData._dc = geo.drawRange.count;
      geo.drawRange.count = 0;
    };
    o.onAfterRender = (r, scene, cam, geo) => {
      if (o.userData._dc === undefined) return;
      geo.drawRange.count = o.userData._dc;
      o.userData._dc = undefined;
    };
  });
}

function canvasTex(w, h, draw, { repeat, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

// lathe profile → cutaway surface (open sector facing +z), axis along +x
function latheX(profile, mat, { cut = true } = {}) {
  const pts = profile.map(([x, r]) => new THREE.Vector2(r, x));
  const geo = cut
    ? new THREE.LatheGeometry(pts, 48, (50 * Math.PI) / 180, (260 * Math.PI) / 180)
    : new THREE.LatheGeometry(pts, 64);
  geo.rotateZ(-Math.PI / 2); // lathe axis y → x
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
// the two flat faces where a wall of thickness (inner→outer) is cut open
function cutFaces(inner, outer, mat) {
  const g = new THREE.Group();
  for (const phi of [(50 * Math.PI) / 180, (310 * Math.PI) / 180]) {
    const pos = [];
    const idx = [];
    for (let i = 0; i < inner.length; i++) {
      const [x, ri] = inner[i];
      const ro = outer[i][1];
      // lathe: (r sinφ, y, r cosφ), then rotateZ(-90°): (x', y', z') = (y, -r sinφ, r cosφ)
      pos.push(x, -ri * Math.sin(phi), ri * Math.cos(phi));
      pos.push(x, -ro * Math.sin(phi), ro * Math.cos(phi));
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, mat));
  }
  return g;
}

export function buildAirThrusters({ scene }) {
  const root = new THREE.Group();
  root.scale.setScalar(SCALE);
  scene.add(root);

  // ---- site: apron, runway, landing pad --------------------------------------
  const site = new THREE.Group();
  root.add(site);
  {
    const conc = concreteAlbedoMap().clone();
    conc.wrapS = conc.wrapT = THREE.RepeatWrapping;
    conc.repeat.set(10, 5);
    conc.needsUpdate = true;
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(40, 0.1, 20),
      new THREE.MeshPhysicalMaterial({ map: conc, color: 0x3b3d42, roughness: 0.92 }),
    );
    apron.position.y = -0.052;
    apron.receiveShadow = true;
    site.add(apron);
  }
  const runTex = canvasTex(
    512,
    256,
    (g, w, h) => {
      g.fillStyle = '#2a2c30';
      g.fillRect(0, 0, w, h);
      let seed = 3;
      const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 6000; i++) {
        const v = 30 + rnd() * 30;
        g.fillStyle = `rgba(${v},${v},${v + 4},0.5)`;
        g.fillRect(rnd() * w, rnd() * h, 2, 2);
      }
      // polish rung 3 — located wear: rubber laid down along the two wheel
      // tracks (the car runs the centre lane), soft-edged, ~15% strength
      for (const ty of [0.5 - 0.84 / RUN_W, 0.5 + 0.84 / RUN_W]) {
        const cy = ty * h;
        for (let k = 0; k < 3; k++) {
          const gr = g.createLinearGradient(0, cy - 14, 0, cy + 14);
          gr.addColorStop(0, 'rgba(8,8,9,0)');
          gr.addColorStop(0.5, `rgba(8,8,9,${0.16 + 0.04 * k})`);
          gr.addColorStop(1, 'rgba(8,8,9,0)');
          g.fillStyle = gr;
          g.fillRect(0, cy - 14 + (k - 1) * 3, w, 28);
        }
      }
      g.fillStyle = 'rgba(236,238,240,0.92)';
      g.fillRect(0, 10, w, 10); // edge lines
      g.fillRect(0, h - 20, w, 10);
      g.fillRect(0, h / 2 - 5, w * 0.55, 10); // centre dash
    },
    { repeat: [RUN_L / TILE, 1] },
  );
  const runway = new THREE.Mesh(
    new THREE.PlaneGeometry(RUN_L, RUN_W),
    new THREE.MeshPhysicalMaterial({ map: runTex, roughness: 0.85 }),
  );
  runway.rotation.x = -Math.PI / 2;
  runway.position.y = 0.002;
  runway.receiveShadow = true;
  site.add(runway);

  const pad = new THREE.Group();
  site.add(pad);
  {
    const padTex = canvasTex(1024, 1024, (g, w) => {
      const c = w / 2;
      g.fillStyle = '#34363b';
      g.fillRect(0, 0, w, w);
      let seed = 11;
      const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 20000; i++) {
        const v = 44 + rnd() * 26;
        g.fillStyle = `rgba(${v},${v},${v + 3},0.5)`;
        g.fillRect(rnd() * w, rnd() * w, 2, 2);
      }
      // scuffing where the tyres keep touching down (two faint wheelbase bands)
      for (const dx of [-0.33, 0.33]) {
        const gr2 = g.createRadialGradient(c + dx * w * 0.5, c, 10, c + dx * w * 0.5, c, w * 0.12);
        gr2.addColorStop(0, 'rgba(10,10,12,0.22)');
        gr2.addColorStop(1, 'rgba(10,10,12,0)');
        g.fillStyle = gr2;
        g.fillRect(0, 0, w, w);
      }
      // scorch/frost bloom at the centre
      const gr = g.createRadialGradient(c, c, 20, c, c, w * 0.32);
      gr.addColorStop(0, 'rgba(210,220,230,0.18)');
      gr.addColorStop(1, 'rgba(210,220,230,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, w);
      g.strokeStyle = 'rgba(240,242,244,0.95)';
      g.lineWidth = 14;
      g.beginPath();
      g.arc(c, c, w * 0.46, 0, TAU);
      g.stroke();
      g.lineWidth = 6;
      g.beginPath();
      g.arc(c, c, w * 0.42, 0, TAU);
      g.stroke();
      g.fillStyle = 'rgba(232,195,106,0.95)';
      const s = w * 0.035;
      g.fillRect(c - w * 0.22, c - s / 2, w * 0.44, s);
      g.fillRect(c - s / 2, c - w * 0.22, s, w * 0.44);
    });
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(PAD_R, PAD_R, 0.04, 96),
      [
        new THREE.MeshPhysicalMaterial({ color: 0x2c2e33, roughness: 0.7 }),
        new THREE.MeshPhysicalMaterial({ map: padTex, roughness: 0.78 }),
        new THREE.MeshPhysicalMaterial({ color: 0x2c2e33, roughness: 0.7 }),
      ],
    );
    disc.position.y = 0.02;
    disc.receiveShadow = true;
    pad.add(disc);
    const lightMat = new THREE.MeshStandardMaterial({ color: 0x223344, emissive: 0x6fc8ff, emissiveIntensity: 2.3 });
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU;
      const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.035, 16), lightMat);
      puck.position.set(Math.cos(a) * (PAD_R + 0.15), 0.025, Math.sin(a) * (PAD_R + 0.15));
      pad.add(puck);
    }
  }

  // ---- the car ---------------------------------------------------------------
  const C = buildRoadsterCar({ trim: 'rocket' });
  const { car, rig, wheels, nozzles, tanks } = C;
  root.add(car);
  for (const m of C.skirts.side.concat(C.skirts.ends)) m.position.y += 0.12; // skirts stowed
  // each nozzle ring gets its own material so a group can light up
  for (const nz of nozzles) {
    nz.ring.material = C.mats.brass.clone();
    nz.ring.material.emissive = new THREE.Color(0x7fd8ff);
    nz.ring.material.emissiveIntensity = 0;
  }
  const tankGlow = C.mats.copvMat;
  tankGlow.emissive = new THREE.Color(0x3fa8ff);
  tankGlow.emissiveIntensity = 0;

  // air flowing down the feed pipes (inside step)
  const PIPE_N = 18;
  const pipeGeo = new THREE.BufferGeometry();
  const pipePos = new Float32Array(C.pipeNet.length * PIPE_N * 3);
  const pipeCol = new Float32Array(C.pipeNet.length * PIPE_N * 3);
  pipeGeo.setAttribute('position', new THREE.BufferAttribute(pipePos, 3));
  pipeGeo.setAttribute('color', new THREE.BufferAttribute(pipeCol, 3));
  const pipeFlow = new THREE.Points(
    pipeGeo,
    new THREE.PointsMaterial({ map: null, vertexColors: true, size: 0.1, sizeAttenuation: true, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }),
  );
  pipeFlow.frustumCulled = false;
  pipeFlow.renderOrder = 16;
  pipeFlow.visible = false;
  rig.add(pipeFlow);

  // curved arrows: how the car turns. Arc in the XY plane around +Z.
  function turnArrow(radius, color) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.4, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    const ARC = Math.PI * 1.25;
    const spin = new THREE.Group();
    g.add(spin);
    const arc = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.05, 10, 64, ARC), mat);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.32, 20), mat);
    head.position.set(radius * Math.cos(ARC), radius * Math.sin(ARC), 0);
    head.rotation.z = ARC; // cone +y along the arc's tangent
    for (const m of [arc, head]) {
      m.renderOrder = 21;
      spin.add(m);
    }
    g.visible = false;
    root.add(g);
    return { g, spin, mat };
  }
  const yawArrow = turnArrow(1.55, 0x7fd8ff);
  const rollArrow = turnArrow(1.05, 0xe8c36a);
  skipAO(yawArrow.g);
  skipAO(rollArrow.g);

  // ground fog from the downward jets (pad space)
  const smokeTex = canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.42)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  });
  const glowMat = new THREE.SpriteMaterial({ map: smokeTex, color: 0x7fd8ff, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
  const glows = nozzles.map((nz) => {
    const sp = new THREE.Sprite(glowMat);
    sp.scale.setScalar(0.45);
    sp.renderOrder = 15;
    sp.visible = false;
    nz.n.add(sp);
    return sp;
  });
  pipeFlow.material.map = smokeTex; // round soft packets (the texture is built above)
  pipeFlow.material.size = 0.16;
  pipeFlow.material.needsUpdate = true;

  function fogCloud(n, seed, color = 0xe9eef4, { flat = false } = {}) {
    let s = seed;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const mat = flat
      ? new THREE.MeshBasicMaterial({ map: smokeTex, color, transparent: true, opacity: 0, depthWrite: false })
      : new THREE.SpriteMaterial({ map: smokeTex, color, transparent: true, opacity: 0, depthWrite: false });
    const flatGeo = flat ? new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2) : null;
    const g = new THREE.Group();
    const items = [];
    for (let i = 0; i < n; i++) {
      const m = flat ? new THREE.Mesh(flatGeo, mat) : new THREE.Sprite(mat);
      if (flat) m.rotation.y = rnd() * TAU;
      g.add(m);
      items.push({ m, a: rnd() * TAU, r: rnd(), sz: 0.5 + rnd() * 0.7, ph: rnd(), lane: rnd() });
    }
    g.visible = false;
    return { g, mat, items, peak: 0.5 };
  }
  // particle jets: soft additive points streaming out of every nozzle. Additive,
  // so fading the vertex colour IS fading the point; one draw for all ten.
  const JET_N = 44;
  const jetGeo = new THREE.BufferGeometry();
  const jetPos = new Float32Array(nozzles.length * JET_N * 3);
  const jetCol = new Float32Array(nozzles.length * JET_N * 3);
  jetGeo.setAttribute('position', new THREE.BufferAttribute(jetPos, 3));
  jetGeo.setAttribute('color', new THREE.BufferAttribute(jetCol, 3));
  const jetMat = new THREE.PointsMaterial({
    map: smokeTex,
    size: 0.55,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const jets = new THREE.Points(jetGeo, jetMat);
  jets.frustumCulled = false;
  jets.renderOrder = 8;
  root.add(jets);
  const jetSeed = [];
  {
    let s2 = 77;
    const rnd = () => ((s2 = (s2 * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < nozzles.length * JET_N; i++) jetSeed.push({ ph: rnd(), a: rnd() * TAU, r: rnd() });
  }
  // ground fog lies FLAT on the pad: camera-facing sprites sliced into the
  // ground plane and showed hard horizontal edges
  const groundFog = fogCloud(46, 5, 0xe9eef4, { flat: true });
  groundFog.peak = 0.3;
  root.add(groundFog.g);

  // force arrow (thrust), pointing +y in its own frame
  function forceArrow(color, emissive) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0.6, roughness: 0.35, transparent: true, opacity: 0.96, depthTest: false, depthWrite: false });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 16), mat);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.5, 24), mat);
    for (const m of [shaft, head]) {
      m.renderOrder = 20;
      g.add(m);
    }
    const tip = new THREE.Group();
    const mid = new THREE.Group();
    g.add(tip, mid);
    g.visible = false;
    return {
      g,
      tip,
      mid,
      setLength(L) {
        const s = Math.max(0.01, L - 0.5);
        shaft.scale.y = s;
        shaft.position.y = s / 2;
        head.position.y = s + 0.25;
        tip.position.y = L;
        mid.position.y = L * 0.5;
      },
    };
  }
  const thrustArrow = forceArrow(0x7fd8ff, 0x1d5f80);
  thrustArrow.g.rotation.z = -Math.PI / 2; // points car-local +x
  thrustArrow.g.position.set(-1.3, 1.4, 0);
  rig.add(thrustArrow.g);
  thrustArrow.setLength(2.6);
  skipAO(thrustArrow.g);

  // ---- macro bench -------------------------------------------------------------
  const bench = new THREE.Group();
  bench.visible = false;
  root.add(bench);
  const plinth = studioPlinth({ w: 9.4, h: 0.5, d: 2.6 });
  plinth.position.x = -0.6;
  bench.add(plinth);
  const steel = materials.brushedSteel(0xbfc5cc);
  steel.roughness = 0.42;
  const darkSteel = materials.paintedMetal(0x26292e);
  darkSteel.clearcoat = 0.35;
  const brassIn = new THREE.MeshPhysicalMaterial({ color: 0xd2a35a, metalness: 1, roughness: 0.25, side: THREE.DoubleSide });
  const liner = new THREE.MeshPhysicalMaterial({ color: 0xb7bec6, metalness: 1, roughness: 0.35, side: THREE.DoubleSide });
  const weave = canvasTex(
    256,
    256,
    (g, w) => {
      g.fillStyle = '#1b1d21';
      g.fillRect(0, 0, w, w);
      for (let i = -w; i < 2 * w; i += 16) {
        g.strokeStyle = 'rgba(70,74,82,0.9)';
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + w, w);
        g.stroke();
        g.strokeStyle = 'rgba(46,49,55,0.9)';
        g.beginPath();
        g.moveTo(i + w, 0);
        g.lineTo(i, w);
        g.stroke();
      }
    },
    { repeat: [8, 3] },
  );
  const wrapMat = new THREE.MeshPhysicalMaterial({ map: weave, roughness: 0.38, metalness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.12, side: THREE.DoubleSide });
  const cutMat = new THREE.MeshPhysicalMaterial({ color: 0x2a2d33, roughness: 0.6 });

  // tank: capsule along x, cut open toward the camera (+z)
  const capsule = (r, x0, x1, n = 18) => {
    const p = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * (Math.PI / 2);
      p.push([x0 + r - r * Math.cos(a), r * Math.sin(a)]);
    }
    for (let i = 0; i <= n; i++) {
      const a = Math.PI / 2 + (i / n) * (Math.PI / 2);
      p.push([x1 - r - r * Math.cos(a), r * Math.sin(a)]);
    }
    p[0][1] = 0.0001;
    p[p.length - 1][1] = 0.0001;
    return p;
  };
  const tank = new THREE.Group();
  tank.position.y = AX;
  bench.add(tank);
  const outerP = capsule(TANK_R, TANK_X0, TANK_X1);
  const innerP = capsule(TANK_R - 0.045, TANK_X0 + 0.045, TANK_X1 - 0.045).map(([x, r], i) => [outerP[i][0] + (x - outerP[i][0]) * 1, r]);
  tank.add(latheX(outerP, wrapMat));
  const linerMesh = latheX(innerP, liner);
  tank.add(linerMesh);
  tank.add(cutFaces(innerP, outerP, cutMat));
  for (const [x, len] of [
    [TANK_X0 - 0.06, 0.14],
    [TANK_X1 + 0.06, 0.14],
  ]) {
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, len, 24), steel);
    boss.rotation.z = Math.PI / 2;
    boss.position.x = x;
    tank.add(boss);
  }
  // micro-detail (polish rung 1): seam grooves where the domes meet the
  // barrel, following the same open sector as the cutaway wrap
  const grooveMat = new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.6 });
  for (const gx of [TANK_X0 + TANK_R, TANK_X1 - TANK_R]) {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const phi = ((50 + (260 * i) / 40) * Math.PI) / 180;
      pts.push([gx, -(TANK_R + 0.002) * Math.sin(phi), (TANK_R + 0.002) * Math.cos(phi)]);
    }
    tank.add(tubeAlong(pts, 0.008, grooveMat, { tubularSegments: 60, radialSegments: 6, tension: 0.5 }));
  }

  // air molecules: packed inside, count follows the fill
  const MOL_N = 900;
  const molMat = new THREE.MeshStandardMaterial({ color: 0x9fe3ff, emissive: 0x2f9fd8, emissiveIntensity: 0.7, roughness: 0.4 });
  const mols = new THREE.InstancedMesh(new THREE.SphereGeometry(0.022, 8, 6), molMat, MOL_N);
  mols.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mols.frustumCulled = false;
  const molBase = [];
  {
    let s = 21;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < MOL_N; i++) {
      const x = TANK_X0 + 0.12 + rnd() * (TANK_X1 - TANK_X0 - 0.24);
      const r = Math.sqrt(rnd()) * (TANK_R - 0.08);
      const a = rnd() * TAU;
      molBase.push({ x, y: r * Math.sin(a), z: r * Math.cos(a), ph: rnd(), k: 1 + Math.floor(rnd() * 3), amp: 0.02 + rnd() * 0.03 });
    }
  }
  tank.add(mols);

  // gauge on a tee above the outlet
  const gaugeTex = canvasTex(512, 512, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#f2f1ec';
    g.beginPath();
    g.arc(c, c, c - 4, 0, TAU);
    g.fill();
    g.strokeStyle = '#c4362c';
    g.lineWidth = 26;
    const ang = (v) => Math.PI * 0.75 + (v / 6000) * Math.PI * 1.5;
    g.beginPath();
    g.arc(c, c, c - 50, ang(5000), ang(6000));
    g.stroke();
    g.fillStyle = '#1b1c20';
    g.strokeStyle = '#1b1c20';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 44px sans-serif';
    for (let v = 0; v <= 6000; v += 500) {
      const a = ang(v);
      const major = v % 1000 === 0;
      g.lineWidth = major ? 8 : 4;
      g.beginPath();
      g.moveTo(c + Math.cos(a) * (c - 30), c + Math.sin(a) * (c - 30));
      g.lineTo(c + Math.cos(a) * (c - (major ? 78 : 60)), c + Math.sin(a) * (c - (major ? 78 : 60)));
      g.stroke();
      if (major) g.fillText(String(v / 1000), c + Math.cos(a) * (c - 120), c + Math.sin(a) * (c - 120));
    }
    g.font = 'bold 34px sans-serif';
    g.fillText('PSI ×1000', c, c + 120);
  });
  const gauge = new THREE.Group();
  gauge.position.set(TANK_X1 + 0.3, AX + 0.62, 0);
  bench.add(gauge);
  {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 12), steel);
    stem.position.y = -0.3;
    gauge.add(stem);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.2, 48), new THREE.MeshStandardMaterial({ map: gaugeTex, roughness: 0.5 }));
    face.position.z = 0.05;
    gauge.add(face);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.02, 12, 48), materials.chrome());
    bezel.position.z = 0.05;
    gauge.add(bezel);
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.09, 40), darkSteel);
    back.rotation.x = Math.PI / 2;
    gauge.add(back);
  }
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.01), new THREE.MeshStandardMaterial({ color: 0xc4362c }));
  needle.geometry.translate(0.07, 0, 0);
  needle.position.z = 0.062;
  gauge.add(needle);

  // pipes + valve
  // pipes: drawn tube, grain along the length (V on TubeGeometry → rotate π/2)
  const drawn = materials.anisoSteel(0xc3c9d0, Math.PI / 2);
  drawn.roughness = 0.38;
  bench.add(tubeAlong([[TANK_X1 + 0.12, AX, 0], [0.45, AX, 0]], 0.05, drawn, { tubularSegments: 8 }));
  bench.add(tubeAlong([[TANK_X1 + 0.3, AX, 0], [TANK_X1 + 0.3, AX + 0.33, 0]], 0.03, steel, { tubularSegments: 6 }));
  const valve = new THREE.Group();
  valve.position.set(0.6, AX, 0);
  bench.add(valve);
  valve.add(beveledBox(0.32, 0.3, 0.3, steel, 0.03));
  const act = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.26, 24), darkSteel);
  act.position.y = 0.28;
  valve.add(act);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x113322, emissive: 0x3dff8a, emissiveIntensity: 0 });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), lampMat);
  lamp.position.set(0, 0.28, 0.115);
  valve.add(lamp);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.04), new THREE.MeshPhysicalMaterial({ color: 0xc4362c, roughness: 0.4, clearcoat: 0.6 }));
  lever.geometry.translate(0.08, 0, 0);
  lever.position.set(0, 0.43, 0);
  valve.add(lever);
  bench.add(tubeAlong([[0.75, AX, 0], [NOZ_X + 0.02, AX, 0]], 0.06, drawn, { tubularSegments: 8 }));

  // nozzle: sectioned, gold-lined
  const nozzle = new THREE.Group();
  nozzle.position.set(NOZ_X, AX, 0);
  bench.add(nozzle);
  const nIn = [];
  const nOut = [];
  for (let i = 0; i <= 60; i++) {
    const s = (i / 60) * NOZ_L;
    const r = nozzleR(s);
    nIn.push([s, r]);
    nOut.push([s, r + 0.028 + 0.02 * (1 - s / NOZ_L)]);
  }
  nozzle.add(latheX(nIn, brassIn));
  // polish rung 2: lathe-turned nozzle body — brushed circumferentially (U wraps the lathe)
  const turned = materials.anisoSteel(0xc3c9d0, 0);
  turned.roughness = 0.4;
  nozzle.add(latheX(nOut, turned));
  nozzle.add(cutFaces(nIn, nOut, cutMat));
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 40), steel);
  flange.rotation.z = Math.PI / 2;
  flange.position.x = 0.02;
  nozzle.add(flange);
  // flange bolt circle + hose clamps + valve bolts (instanced: one draw each)
  {
    const boltGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.022, 6);
    boltGeo.rotateZ(Math.PI / 2);
    const bolts = new THREE.InstancedMesh(boltGeo, steel, 8);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2;
      m.makeTranslation(-0.012, Math.sin(a) * 0.175, Math.cos(a) * 0.175);
      bolts.setMatrixAt(i, m);
    }
    bolts.position.x = 0.02;
    nozzle.add(bolts);
    const vb = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 6).rotateX(Math.PI / 2), steel, 4);
    [[-0.11, -0.1], [0.11, -0.1], [-0.11, 0.1], [0.11, 0.1]].forEach(([x, y], i) => {
      m.makeTranslation(x, y, 0.153);
      vb.setMatrixAt(i, m);
    });
    valve.add(vb);
  }

  // frost on the exit lip
  const frostMat = new THREE.MeshPhysicalMaterial({ color: 0xf4f9ff, roughness: 0.95, transparent: true, opacity: 0, depthWrite: false });
  const frost = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 12, 56), frostMat);
  frost.rotation.y = Math.PI / 2;
  frost.position.x = NOZ_L;
  nozzle.add(frost);
  const frostSkin = latheX(
    nOut.filter(([s]) => s > 0.4).map(([s, r]) => [s, r + 0.004]),
    frostMat,
  );
  nozzle.add(frostSkin);

  // compressor: motor with cooling fins, pump head, intake filter, hose
  const comp = new THREE.Group();
  comp.position.set(-3.0, 0.5, 0);
  bench.add(comp);
  {
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.7, 40), darkSteel);
    motor.rotation.z = Math.PI / 2;
    motor.position.set(-0.3, 0.42, 0);
    comp.add(motor);
    for (let i = 0; i < 9; i++) {
      const fin = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.012, 6, 40), steel);
      fin.rotation.y = Math.PI / 2;
      fin.position.set(-0.6 + i * 0.07, 0.42, 0);
      comp.add(fin);
    }
    const head = beveledBox(0.42, 0.5, 0.42, steel, 0.04);
    head.position.set(0.3, 0.45, 0);
    comp.add(head);
    const filter = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.24, 28), new THREE.MeshPhysicalMaterial({ color: 0x3a3e45, roughness: 0.8 }));
    filter.position.set(0.3, 0.82, 0);
    comp.add(filter);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 28), darkSteel);
    cap.position.set(0.3, 0.96, 0);
    comp.add(cap);
    const feet = beveledBox(1.2, 0.06, 0.5, darkSteel, 0.02);
    feet.position.set(-0.05, 0.03, 0);
    comp.add(feet);
  }
  const compFan = new THREE.Group();
  compFan.position.set(-3.68, 0.92, 0);
  bench.add(compFan);
  {
    const { group } = bladeRing({ blades: 7, hubR: 0.05, span: 0.16, chord: 0.08, camber: 0.04, twist: 0.8, twistTip: 0.5, hubDepth: 0.05 }, steel.clone());
    group.rotation.y = -Math.PI / 2;
    compFan.add(group);
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.012, 6, 40), darkSteel);
    guard.rotation.y = Math.PI / 2;
    bench.add(guard);
    guard.position.copy(compFan.position);
  }
  const hose = tubeAlong(
    [
      [-2.48, 0.95, 0],
      [-2.2, 1.0, 0.1],
      [-2.05, AX, 0.05],
      [TANK_X0 - 0.12, AX, 0],
    ],
    0.045,
    materials.rubber(0x15161a),
    { tubularSegments: 40 },
  );
  bench.add(hose);
  for (const [x, y, z] of [[-2.44, 0.955, 0.0], [TANK_X0 - 0.16, AX, 0]]) {
    const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.012, 8, 28), steel);
    clamp.rotation.y = Math.PI / 2;
    clamp.position.set(x, y, z);
    bench.add(clamp);
  }

  // ---- smoke streamlines (bench) -------------------------------------------
  // Same technique as the race-car / fan-car explainers: a faint streamline per
  // stream, coloured along its length, plus stretched smoke streaks riding it
  // that bunch where the gas is slow and string out where it is fast.
  // Control points: [x, y, z, speed, value] — value feeds the active palette.
  const N_PER = 24;
  const PAL = {
    speed: [
      [0, new THREE.Color(0x2f6dff)],
      [0.45, new THREE.Color(0xdfe9f5)],
      [1, new THREE.Color(0xff8a2a)],
    ],
    temp: [
      [0, new THREE.Color(0xe8e4dc)],
      [0.5, new THREE.Color(0x6fd2ff)],
      [1, new THREE.Color(0x2a52ff)],
    ],
  };
  const palColor = (pal, v, out) => {
    const p = PAL[pal];
    const x = clamp01(v);
    for (let i = 0; i < p.length - 1; i++) {
      if (x <= p[i + 1][0]) return out.copy(p[i][1]).lerp(p[i + 1][1], (x - p[i][0]) / (p[i + 1][0] - p[i][0]));
    }
    return out.copy(p[p.length - 1][1]);
  };
  function makeStream(P) {
    const curve = new THREE.CatmullRomCurve3(P.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
    const L = curve.getLength();
    const M = 400;
    const lens = curve.getLengths(M);
    const uCtl = P.map((_, i) => lens[Math.round((i / (P.length - 1)) * M)] / L);
    const along = (k) => (u) => {
      for (let i = 0; i < P.length - 1; i++) {
        if (u <= uCtl[i + 1]) {
          const t = (u - uCtl[i]) / Math.max(1e-6, uCtl[i + 1] - uCtl[i]);
          return P[i][k] + (P[i + 1][k] - P[i][k]) * smooth(t);
        }
      }
      return P[P.length - 1][k];
    };
    const fAt = along(3);
    const vAt = along(4);
    const tau = new Float64Array(M + 1);
    for (let j = 0; j < M; j++) tau[j + 1] = tau[j] + L / M / ((fAt(j / M) + fAt((j + 1) / M)) / 2);
    const T = tau[M];
    const uAt = (phi) => {
      const target = phi * T;
      let lo = 0;
      let hi = M;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (tau[mid] <= target) lo = mid;
        else hi = mid;
      }
      return (lo + (target - tau[lo]) / Math.max(1e-9, tau[hi] - tau[lo])) / M;
    };
    return { curve, fAt, vAt, uAt };
  }
  // streams through the nozzle and out into the plume, at fractions of the
  // local radius (in the cut plane and just behind it)
  const nozzleStreams = [];
  for (const [rho, zf] of [
    [0, 0],
    [0.5, 0],
    [-0.5, 0],
    [0.82, 0],
    [-0.82, 0],
    [0.55, -0.6],
    [-0.55, -0.6],
  ]) {
    const P = [];
    // chamber → throat → exit: speed (rel. to exit), and 0..1 palette value
    for (const [s, f, v] of [
      [-0.35, 0.12, 0.05],
      [0.05, 0.14, 0.08],
      [0.2, 0.2, 0.15],
      [0.38, 0.45, 0.45],
      [0.6, 0.75, 0.75],
      [NOZ_L, 1.0, 1.0],
    ]) {
      const r = s < 0 ? 0.05 : nozzleR(Math.max(0, s)) * 0.9;
      P.push([NOZ_X + s, AX + rho * r, zf * r, f, v]);
    }
    // the free jet: keeps going, spreads, slows
    for (const [d, spread, f, v] of [
      [0.5, 1.35, 0.95, 1.0],
      [1.3, 2.1, 0.75, 1.0],
      [2.4, 3.2, 0.5, 1.0],
    ]) {
      const r = 0.21 * spread;
      P.push([NOZ_X + NOZ_L + d, AX + rho * r, zf * r, f, v]);
    }
    nozzleStreams.push(makeStream(P));
  }
  // compressor intake: outside air → filter → hose → tank
  const fillStreams = [];
  for (const [dz, dy] of [
    [0, 0],
    [0.25, 0.1],
    [-0.25, 0.05],
  ]) {
    fillStreams.push(
      makeStream([
        [-3.4, 2.4 + dy, dz, 0.5, 0.45],
        [-2.9, 1.9 + dy, dz * 0.6, 0.6, 0.45],
        [-2.7, 1.5, dz * 0.2, 0.8, 0.45],
        [-2.7, 1.25, 0, 0.6, 0.3],
        [-2.48, 0.95, 0, 0.9, 0.2],
        [-2.05, AX, 0.05, 1.0, 0.1],
        [TANK_X0 - 0.1, AX, 0, 0.9, 0.05],
        [TANK_X0 + 0.4, AX + dy * 0.6, dz * 0.4, 0.3, 0.05],
      ]),
    );
  }
  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const ZAX = new THREE.Vector3(0, 0, 1);
  const _m4 = new THREE.Matrix4();
  const _s3 = new THREE.Vector3();
  const _c3 = new THREE.Color();
  const streakGeo = new THREE.SphereGeometry(1, 8, 6);
  function smokeSet(defs, pal, { radius = 0.008, dot = 0.02, lineOpacity = 0.6 } = {}) {
    const g = new THREE.Group();
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const mesh = new THREE.InstancedMesh(streakGeo, dotMat, defs.length * N_PER);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    for (let i = 0; i < defs.length * N_PER; i++) mesh.setColorAt(i, _c3.set(0xffffff));
    g.add(mesh);
    const lineMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    for (const d of defs) {
      const SEG = 160;
      const geo = new THREE.TubeGeometry(d.curve, SEG, radius, 5, false);
      const n = geo.attributes.position.count;
      const col = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const u = Math.floor(i / 6) / SEG;
        palColor(pal, d.vAt(u), _c3);
        const e = Math.min(1, u / 0.06, (1 - u) / 0.2);
        col.set([_c3.r, _c3.g, _c3.b, Math.max(0, e)], i * 4);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
      const line = new THREE.Mesh(geo, lineMat);
      line.frustumCulled = false;
      line.renderOrder = 5;
      g.add(line);
    }
    g.visible = false;
    bench.add(g);
    skipAO(g);
    return { g, mesh, dotMat, lineMat, defs, pal, dot, lineOpacity };
  }
  function poseSmoke(set, phase, amount) {
    set.g.visible = amount > 0.001;
    if (!set.g.visible) return;
    set.dotMat.opacity = 0.95 * amount;
    set.lineMat.opacity = set.lineOpacity * amount;
    let k = 0;
    set.defs.forEach((d, di) => {
      for (let i = 0; i < N_PER; i++, k++) {
        let phi = (i / N_PER + phase + di * 0.371) % 1;
        if (phi < 0) phi += 1;
        const u = d.uAt(phi);
        d.curve.getPointAt(u, _p);
        d.curve.getTangentAt(u, _t);
        const f = d.fAt(u);
        const e = Math.min(1, u / 0.05, (1 - u) / 0.15);
        const sc = set.dot * Math.max(0, e);
        _q.setFromUnitVectors(ZAX, _t);
        _s3.set(sc, sc, sc * (1.5 + 4 * f));
        _m4.compose(_p, _q, _s3);
        set.mesh.setMatrixAt(k, _m4);
        set.mesh.setColorAt(k, palColor(set.pal, d.vAt(u), _c3));
      }
    });
    set.mesh.instanceMatrix.needsUpdate = true;
    set.mesh.instanceColor.needsUpdate = true;
  }
  const speedSmoke = smokeSet(nozzleStreams, 'speed', { radius: 0.007, dot: 0.022, lineOpacity: 0.7 });
  const tempSmoke = smokeSet(nozzleStreams, 'temp', { radius: 0.007, dot: 0.022, lineOpacity: 0.7 });
  const fillSmoke = smokeSet(fillStreams, 'speed', { radius: 0.007, dot: 0.026, lineOpacity: 0.55 });

  // plume fog on the bench (frozen moisture downstream of the exit)
  const benchFog = fogCloud(30, 17, 0xf2f6fa);
  bench.add(benchFog.g);

  // ---- callouts ------------------------------------------------------------------
  const labels = calloutSets(['hero', 'inside', 'tank', 'fill', 'nozzle', 'thrust', 'cold', 'jets', 'budget']);
  const nozzleOf = (group, side = 1) => nozzles.find((n) => n.group === group && Math.sign(n.n.position.z) === side);
  labels.add('hero', nozzleOf('down', 1).n, 'Cold-gas jet: no flame', [0, -0.3, 0], -30, 60);
  labels.add('hero', rig, 'Air tanks inside', [-0.4, 1.12, 0.0], 60, 60);
  labels.add('hero', pad, 'Landing pad', [2.6, 0.05, 2.6], -40, 50);

  labels.add('inside', tanks[0], 'Sphere tank (~400 L)', [0, 0.45, 0.05], 50, 70);
  labels.add('inside', rig, 'Bottle (~200 L)', [-0.98, 0.62, -0.68], 150, 70);
  labels.add('inside', nozzleOf('rear', 1).n, 'Rear nozzles', [0, 0, 0], -120, 60);

  labels.add('tank', tank, 'Carbon-fibre wrap', [-0.4, 0.38, 0.12], 70, 60);
  labels.add('tank', tank, 'Thin metal liner', [-1.45, -0.22, 0.24], -45, 55);
  labels.add('tank', tank, 'Air packed tight', [-0.9, 0.05, 0.2], -60, 70);
  const psiLabel = labels.add('tank', gauge, '5,500 psi', [0.2, 0, 0.06], 30, 50);

  labels.add('fill', comp, 'Compressor', [0.3, 0.98, 0], 100, 50);
  labels.add('fill', hose, 'Air pushed in', [-2.05, AX, 0.06], 80, 60);
  const fillLabel = labels.add('fill', gauge, 'Filling', [0.2, 0, 0.06], 30, 50);

  labels.add('nozzle', nozzle, 'Chamber', [0.1, -0.13, 0.05], -110, 50);
  labels.add('nozzle', nozzle, 'Throat: speed of sound', [0.38, 0.05, 0.02], 80, 70);
  labels.add('nozzle', nozzle, 'Exit: ~2× the speed of sound', [NOZ_L + 0.3, 0.0, 0.05], -45, 60);

  labels.add('thrust', thrustArrow.mid, 'Thrust > 80 kN', [0, 0, 0], 70, 50);
  labels.add('thrust', nozzleOf('rear', -1).n, 'Air thrown backwards', [0, -0.9, 0], 95, 70);

  labels.add('cold', nozzle, 'Gas cools as it expands', [NOZ_L * 0.7, -0.05, 0.03], -70, 65);
  labels.add('cold', frost, 'Frost on the nozzle', [0, 0.24, 0.05], 60, 60);
  const fogAnchor = new THREE.Object3D();
  fogAnchor.position.set(NOZ_X + NOZ_L + 2.0, AX + 0.15, 0.2);
  bench.add(fogAnchor);
  labels.add('cold', fogAnchor, 'Fog: frozen moisture', [0, 0, 0], -50, 55);

  labels.add('jets', tanks[0], 'Air from the tanks', [0, 0.45, 0], 100, 70);
  labels.add('jets', rig, 'Valve block', [-0.62, 0.17, 0], -110, 70);
  labels.add('jets', rig, 'Pipe to the nose jet', [1.2, 0.14, 0.3], 30, 80);
  labels.add('jets', nozzleOf('down', -1).n, 'Corner jets: lift and roll', [0, -0.05, 0], -40, 90);

  const airLabel = labels.add('budget', rig, 'Air left 100%', [-0.6, 1.1, 0], 60, 60);

  for (const o of [groundFog.g, benchFog.g, jets, pipeFlow]) skipAO(o);
  for (const g of glows) skipAO(g);
  for (const nz of nozzles) {
    skipAO(nz.plume);
    skipAO(nz.core);
  }

  // ---- state + pose ------------------------------------------------------------
  const state = {
    view: 'car', // 'car' | 'bench'
    pad: 1, // landing pad shown (0 on the runway step)
    x: 0, // car centre along the runway
    h: 0, // hover height of the wheels' ground plane
    yaw: 0,
    roll: 0,
    wheel: 0,
    ghost: 1,
    tankGlow: 0,
    thrust: { down: 0, side: 0, rear: 0, roll: 0 },
    highlight: '', // nozzle group whose rings glow
    groundFog: 0,
    runway: 0, // runway scroll (wheel turns)
    arrow: 0,
    air: 1, // fraction of air left (readout)
    secs: -1, // seconds of thrust so far (readout; <0 hides)
    pipe: 0, // air flowing down the pipes
    pipeMode: 'all', // 'all' | 'jets' (only pipes to firing nozzles)
    bump: 0, // landing squash (m)
    yawArrow: 0, // -1..1 curved arrow about the up axis
    rollArrow: 0, // -1..1 curved arrow about the car's length
    // bench
    fill: 1, // 0..1 of 5,500 psi
    valve: 0, // 0 shut … 1 open
    compress: 0, // compressor running
    fan: 0, // compressor fan angle
    flow: 0, // flow phase (whole numbers per lap)
    palette: 'speed', // nozzle smoke palette
    jet: 0, // nozzle smoke + bench fog amount
    frost: 0,
    fillLabel: '',
  };

  const _q2 = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _v = new THREE.Vector3();
  function nozzleAmount(nz) {
    const t = state.thrust;
    let a = t[nz.group] || 0;
    const z = Math.sign(nz.n.position.z);
    if (nz.group === 'down') a *= clamp01(1 + (t.roll || 0) * z);
    if (nz.group === 'side' && t.yaw) a *= clamp01(t.yaw * z);
    return a;
  }
  function groupAmount(group, z) {
    let best = 0;
    for (const nz of nozzles) if (nz.group === group && (!z || Math.sign(nz.n.position.z) === z)) best = Math.max(best, nozzleAmount(nz));
    return best;
  }

  function poseCar() {
    const s = state;
    // rotate about the centre of gravity, not the wheel contact plane
    _e.set(s.roll, s.yaw, 0, 'YXZ');
    _q2.setFromEuler(_e);
    car.quaternion.copy(_q2);
    _v.set(0, CG_Y, 0).applyQuaternion(_q2);
    car.position.set(s.x - _v.x, s.h + CG_Y - _v.y, -_v.z);
    for (const w of wheels) w.rotation.z = -s.wheel;
    rig.position.y = -s.bump; // body sinks on its springs; wheels stay planted
  }

  function puffs(cloud, amount, phase, place) {
    cloud.g.visible = amount > 0.001;
    if (!cloud.g.visible) return;
    cloud.mat.opacity = cloud.peak * Math.min(1, amount);
    cloud.items.forEach((it, i) => {
      const u = (((phase + it.ph) % 1) + 1) % 1;
      place(it, u, i);
    });
  }

  function apply() {
    const s = state;
    const isCar = s.view === 'car';
    car.visible = isCar;
    bench.visible = !isCar;
    pad.visible = isCar && s.pad > 0.5; // the bench sits on the bare apron
    poseCar();
    C.setGhost(s.ghost, { keepTanks: true });
    tankGlow.emissiveIntensity = 0.9 * s.tankGlow * (0.75 + 0.25 * Math.sin(s.flow * TAU * 2));
    runTex.offset.x = (((s.runway / 2) % 1) + 1) % 1;

    // nozzle rings
    for (const nz of nozzles) {
      const a = nozzleAmount(nz);
      nz.plume.visible = nz.core.visible = false; // particle jets below instead
      nz.ring.material.emissiveIntensity = s.highlight === nz.group ? 2.2 : 0.35 * clamp01(a * 3);
    }
    // particle jets along each nozzle's axis, in root space
    car.updateMatrixWorld(true);
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    let k = 0;
    const _o = new THREE.Vector3();
    const _d = new THREE.Vector3();
    const _x = new THREE.Vector3();
    const _y = new THREE.Vector3();
    for (const nz of nozzles) {
      const a = nozzleAmount(nz);
      nz.n.getWorldPosition(_o).applyMatrix4(inv);
      _d.set(0, -1, 0).applyQuaternion(nz.n.getWorldQuaternion(_q2)).normalize();
      _x.set(1, 0, 0);
      if (Math.abs(_d.x) > 0.9) _x.set(0, 1, 0);
      _y.crossVectors(_d, _x).normalize();
      _x.crossVectors(_y, _d).normalize();
      const len = (nz.group === 'down' ? 2.6 : 2.4) * a;
      for (let i = 0; i < JET_N; i++, k++) {
        const sd = jetSeed[k];
        const u = (((s.flow * 3 + sd.ph) % 1) + 1) % 1;
        const along = u * len;
        const spread = 0.04 + u * u * 0.9 * a;
        const ox = Math.cos(sd.a) * spread * sd.r;
        const oy = Math.sin(sd.a) * spread * sd.r;
        jetPos[k * 3] = _o.x + _d.x * along + _x.x * ox + _y.x * oy;
        jetPos[k * 3 + 1] = Math.max(0.05, _o.y + _d.y * along + _x.y * ox + _y.y * oy);
        jetPos[k * 3 + 2] = _o.z + _d.z * along + _x.z * ox + _y.z * oy;
        const f = a > 0.001 ? a * Math.min(1, u * 10) * (1 - u) ** 1.4 * 0.42 : 0;
        jetCol[k * 3] = 0.82 * f;
        jetCol[k * 3 + 1] = 0.9 * f;
        jetCol[k * 3 + 2] = f;
      }
    }
    jetGeo.attributes.position.needsUpdate = true;
    jetGeo.attributes.color.needsUpdate = true;
    jets.visible = isCar;

    // ground fog spreading out from under the hovering car
    puffs(groundFog, s.groundFog, s.flow, (it, u) => {
      const r = 0.4 + u * 4.2 * (0.6 + 0.4 * it.r);
      it.m.position.set(s.x + Math.cos(it.a) * r * 1.2, 0.06 + it.r * 0.05 + u * 0.08, Math.sin(it.a) * r);
      it.m.scale.setScalar((1.2 + 3.0 * u) * it.sz * Math.min(1, u * 5, (1 - u) * 4));
    });
    thrustArrow.g.visible = s.arrow > 0.001;
    airLabel.setText(s.secs >= 0 ? `Air left ${Math.round(s.air * 100)}% · ${s.secs.toFixed(1)} s of thrust` : `Air left ${Math.round(s.air * 100)}%`);
    for (let i = 0; i < nozzles.length; i++) glows[i].visible = isCar && (s.highlight === nozzles[i].group || (s.pipeMode === 'jets' && nozzleAmount(nozzles[i]) > 0.3));
    pipeFlow.visible = isCar && s.pipe > 0.001;
    if (pipeFlow.visible) {
      // 'all': every pipe flows evenly; 'jets': each pipe carries exactly what
      // its nozzle is firing, the feeds carry the busiest group
      const live = (p) => {
        if (s.pipeMode !== 'jets') return 1;
        if (p.group === 'feed') return Math.max(groupAmount('down'), groupAmount('side'), groupAmount('rear'));
        return groupAmount(p.group, p.z || 0);
      };
      let pk = 0;
      for (const p of C.pipeNet) {
        const amt = s.pipe * clamp01(live(p) * 1.4);
        for (let i = 0; i < PIPE_N; i++, pk++) {
          const u = (((s.flow * 2 + i / PIPE_N) % 1) + 1) % 1;
          p.curve.getPointAt(u, _p);
          pipePos.set([_p.x, _p.y, _p.z], pk * 3);
          const f = amt * Math.min(1, u * 8, (1 - u) * 8);
          pipeCol.set([0.5 * f, 0.88 * f, f], pk * 3);
        }
      }
      pipeGeo.attributes.position.needsUpdate = true;
      pipeGeo.attributes.color.needsUpdate = true;
    }
    // turning arrows ride the car's centre of gravity
    for (const [arr, amt] of [
      [yawArrow, s.yawArrow],
      [rollArrow, s.rollArrow],
    ]) {
      arr.g.visible = isCar && Math.abs(amt) > 0.02;
      if (!arr.g.visible) continue;
      arr.mat.opacity = 0.95 * Math.min(1, Math.abs(amt) * 1.5);
      arr.g.position.set(s.x, s.h + CG_Y + (arr === yawArrow ? 0.85 : 0), 0);
      arr.spin.scale.y = Math.sign(amt); // mirror = turn the other way
      arr.spin.rotation.z = s.flow * TAU * Math.sign(amt); // whole turns per lap
    }
    yawArrow.g.rotation.set(-Math.PI / 2, 0, 0); // arc flat, around the up axis
    rollArrow.g.rotation.set(0, s.yaw + Math.PI / 2, 0); // arc across the car, around its length

    // bench
    const psi = 5500 * s.fill;
    // a live gauge never sits dead still: a hair of flutter (whole cycles per lap)
    const flutter = s.fill > 0.01 ? 18 * Math.sin(TAU * s.flow * 3 + 0.7) : 0;
    needle.rotation.z = -(Math.PI * 0.75 + ((psi + flutter) / 6000) * Math.PI * 1.5);
    psiLabel.setText(`${Math.round(psi / 50) * 50} psi`.replace(/\B(?=(\d{3})+(?!\d))/g, ','));
    if (s.fillLabel) fillLabel.setText(s.fillLabel);
    lampMat.emissiveIntensity = 2.4 * Math.max(0, s.valve);
    lever.rotation.y = -(Math.PI / 2) * s.valve;
    compFan.rotation.x = s.fan;
    // molecules
    const nVis = Math.round(MOL_N * (0.06 + 0.94 * s.fill));
    mols.count = nVis;
    for (let i = 0; i < nVis; i++) {
      const b = molBase[i];
      const w = TAU * (s.flow * b.k + b.ph);
      // whole multiples of w only: anything else seams at the lap wrap
      _p.set(b.x + b.amp * Math.sin(w), b.y + b.amp * Math.cos(w * 2), b.z + b.amp * Math.sin(w * 3));
      _m4.makeTranslation(_p.x, _p.y, _p.z);
      mols.setMatrixAt(i, _m4);
    }
    mols.instanceMatrix.needsUpdate = true;
    poseSmoke(speedSmoke, s.flow, s.palette === 'speed' ? s.jet : 0);
    poseSmoke(tempSmoke, s.flow, s.palette === 'temp' ? s.jet : 0);
    poseSmoke(fillSmoke, s.flow, s.compress);
    frostMat.opacity = 0.92 * s.frost;
    frost.visible = frostSkin.visible = s.frost > 0.001;
    const fogAmt = s.palette === 'temp' ? s.jet : s.jet * 0.5;
    puffs(benchFog, fogAmt, s.flow, (it, u) => {
      const d = 0.5 + u * 3.0;
      const r = 0.21 * (1.2 + d * 0.55) * (it.lane - 0.5) * 1.6;
      it.m.position.set(NOZ_X + NOZ_L + d, AX + r * Math.cos(it.a), r * Math.sin(it.a));
      it.m.scale.setScalar((0.25 + 0.9 * u) * it.sz * Math.min(1, u * 4, (1 - u) * 3));
    });
  }
  apply();

  return {
    group: root,
    state,
    parts: { car, rig, bench, tank, nozzle, valve, gauge, wheels, nozzles, pad, runway },
    set(partial) {
      if (partial.thrust) partial = { ...partial, thrust: { down: 0, side: 0, rear: 0, roll: 0, ...partial.thrust } };
      Object.assign(state, partial);
      apply();
    },
    setLabels: labels.setLabels,
  };
}

export { XT };
