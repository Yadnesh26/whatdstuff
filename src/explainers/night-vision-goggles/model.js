import * as THREE from 'three';
import { materials, studioPlinth } from '../../framework/parts.js';
import { beveledBox, tubeAlong } from '../../framework/geometry.js';
import { clamp01, win, TAU } from '../../framework/motion.js';
import { calloutSets } from '../../framework/callouts.js';

// "Inside night vision goggles": a binocular FUSION goggle (generic, ENVG-B
// style) looking at a small night scene, with a big "what you see" disc that
// shows the scene as the eye gets it at each stage. Every step uses the same
// colour language:
//
//   blue = light (photons)   gold = electrons   green = the picture
//   orange = heat (long-wave infrared, false colour)
//
//   scene    a scale-model car + tree under starlight, in front of the goggle
//            (+Z). Its engine, tyres and exhaust glow orange in the heat steps.
//   goggle   on the plinth, objectives toward +Z. Reveal opens a milled
//            window in the -X pod's outer flank (camera side) and lifts the
//            thermal module's lid + -X wall.
//   tube     the intensifier tube ENLARGED, floating straight above the pod it
//            comes from, light still travelling -Z. Zoom lines tie it to its
//            barrel. A further insert above it shows ONE microchannel.
//   viewer   the round "what you see" image, turned to face each step's camera.
//
// Reference facts (story.js has the angle):
//  - Gen 3 photocathode: GaAs on the back of the glass window; responds out to
//    ~900 nm; best quantum efficiency ~30 %.
//  - MCP: ~0.3 mm lead-glass disc, channels ~6 µm, biased 5-12° off the face
//    normal, L/D 40-60; ~1,000 electrons out per electron in.
//  - P43 green phosphor on a fibre-optic twister that rotates the image 180°
//    to undo the objective's inversion. Luminous gain tens of thousands.
//  - Thermal: germanium optics (glass is opaque at 8-14 µm); VOx
//    microbolometer pixels ~12 µm whose resistance falls ~2 %/K; NETD
//    < 50 mK; a shutter closes periodically for flat-field correction (the
//    click).
//
// Scale: goggle 1 u = 50 mm. The tube is drawn ~2.6x the pod's tube (gaps
// stretched), the channel enlarged enormously, the car a toy-scale model;
// all disclosed in the step hints.
//
// Loops: everything is driven by setPhase(u), u 0→1 per lap; every flow is a
// whole number of cycles per lap. Offsets are deliberately UNEVEN (verify's
// summed motion hash cancels on evenly spaced phasors).

const PLINTH_H = 0.26;
const Y0 = 0.78; // pod axis height
const PX = 0.64; // pod x offset (half IPD)
const CX = -PX; // the CUT pod (camera side, -X)
const TY = Y0 + 0.56; // thermal module centre height
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const X_AXIS = new THREE.Vector3(1, 0, 0);

export const COL = { light: 0x5a8cff, electron: 0xffc24a, image: 0x5dff7c, heat: 0xff7a2a };

// scene (diorama) placement
const SC = new THREE.Vector3(0.1, 0, 3.4);
const GY = 0.22; // diorama ground height
const CAR = new THREE.Vector3(SC.x + 0.12, GY, SC.z + 0.02);

// enlarged tube placement: tube-local +X (light direction) → world -Z
const TUBE_POS = new THREE.Vector3(CX, 2.2, -0.55);
const TUBE_C_Y = 1.32;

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

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function additive(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function glowLine(points, radius, color, opacity = 0.5) {
  const mesh = tubeAlong(points, radius, additive(color, opacity), { tubularSegments: 48, radialSegments: 6, tension: 0 });
  mesh.castShadow = false;
  mesh.userData.noOcclude = true;
  return mesh;
}

// Instanced additive light blobs; colour channels may exceed 1 (HDR) so the
// brightest reach the stage bloom.
function lightDots(count, radius = 1) {
  const geo = new THREE.SphereGeometry(radius, 12, 8);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.userData.noOcclude = true;
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    mesh.setColorAt(i, _c.setRGB(0, 0, 0));
    _m.makeScale(0, 0, 0);
    mesh.setMatrixAt(i, _m);
  }
  let n = 0;
  return {
    mesh,
    begin() {
      n = 0;
    },
    // stretch along `dir` (unit vector) by sx, cross-section sy
    push(pos, sx, sy, color, k = 1, dir = null) {
      if (n >= count || k <= 0.001) return;
      if (dir) _q.setFromUnitVectors(X_AXIS, dir);
      else _q.identity();
      _m.compose(pos, _q, _s.set(sx, sy, sy));
      mesh.setMatrixAt(n, _m);
      _c.set(color).multiplyScalar(k);
      mesh.setColorAt(n, _c);
      n++;
    },
    end() {
      _m.makeScale(0, 0, 0);
      for (let i = n; i < count; i++) mesh.setMatrixAt(i, _m);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    },
  };
}

// Point at fraction f along a polyline (array of Vector3), plus its tangent.
function polyline(points) {
  const segs = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const L = points[i].distanceTo(points[i + 1]);
    segs.push({ a: points[i], b: points[i + 1], L, s0: total });
    total += L;
  }
  return {
    total,
    points,
    at(f, out, tan) {
      const d = clamp01(f) * total;
      let s = segs[segs.length - 1];
      for (const sg of segs) {
        if (d <= sg.s0 + sg.L) {
          s = sg;
          break;
        }
      }
      const t = s.L > 0 ? (d - s.s0) / s.L : 0;
      out.copy(s.a).lerp(s.b, t);
      if (tan) tan.copy(s.b).sub(s.a).normalize();
      return out;
    },
  };
}

// Lathe of a CLOSED cross-section profile [[r, h], ...] over a partial sweep,
// with flat caps on the two cut faces (machined section faces). Lathe axis is
// local +Y; φ=0 points local +Z, φ=π/2 local +X.
function sectorLathe(profile, phiStart, phiLen, mat, segs = 64) {
  const g = new THREE.Group();
  const pts = profile.map(([r, h]) => new THREE.Vector2(r, h));
  const n = Math.max(6, Math.round((segs * phiLen) / TAU));
  const lat = new THREE.Mesh(new THREE.LatheGeometry([...pts, pts[0]], n, phiStart, phiLen), mat);
  lat.castShadow = true;
  lat.receiveShadow = true;
  g.add(lat);
  if (phiLen < TAU - 1e-3) {
    const shape = new THREE.Shape(pts);
    for (const a of [phiStart, phiStart + phiLen]) {
      const cap = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
      cap.rotation.y = a - Math.PI / 2;
      g.add(cap);
    }
  }
  return g;
}

// A ring of grip flutes (focus / diopter rings), axis local +Y, centred.
function flutedRing(R, len, flutes, mat, thetaStart = 0, thetaLen = TAU) {
  const segs = flutes * 6;
  const geo = new THREE.CylinderGeometry(R, R, len, segs, 1, true, thetaStart, thetaLen);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.x, v.z);
    const k = 1 + 0.03 * Math.pow(Math.max(0, Math.cos(a * flutes)), 0.6);
    p.setXYZ(i, v.x * k, v.y, v.z * k);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

// Lens element: biconvex solid of revolution, axis local +Y, centred.
function lensGeo(R, tc, te) {
  const pts = [];
  const N = 10;
  for (let i = 0; i <= N; i++) {
    const r = (R * i) / N;
    pts.push(new THREE.Vector2(r, tc / 2 - ((tc - te) / 2) * (r / R) ** 2));
  }
  for (let i = N; i >= 0; i--) {
    const r = (R * i) / N;
    pts.push(new THREE.Vector2(r, -(tc / 2 - ((tc - te) / 2) * (r / R) ** 2)));
  }
  return new THREE.LatheGeometry(pts.reverse(), 48);
}

function lensGlass({ color = 0xd8ecff, opacity = 0.26, coat = 0.55 } = {}) {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: 0.04,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    iridescence: coat,
    iridescenceIOR: 1.35,
    iridescenceThicknessRange: [220, 480],
  });
}

// =========================================================================
// THE VIEW — the same night scene the 3D diorama shows, as the eye gets it.
// Looking from the goggle toward +Z, world -X is on the RIGHT: so the tree
// (at -X) sits right, the car's engine end (+X) points left (then the whole
// drawing is mirrored, see below). Moonless: starlight only.
// kinds: eye (no goggle, almost black) · green (intensified) · heat
// (thermal; the sky is cold, so the stars vanish) · fused.
// =========================================================================
function drawView(ctx, w, h, kind, { flip = false } = {}) {
  const r = rng(7);
  ctx.save();
  if (flip) {
    ctx.translate(w / 2, h / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-w / 2, -h / 2);
  }
  // drawn below with the engine LEFT / tree RIGHT, then mirrored as a whole:
  // seen from the goggle the car's engine end (-X) is on the right, the tree
  // (+X) on the left.
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, w / 2, 0, TAU);
  ctx.clip();
  const P = {
    eye: { sky0: '#04060c', sky1: '#0e1322', g0: '#080a0f', g1: '#0b0d12', tree: '#05070a', car: '#121722', glass: '#080a0e', star: 'rgba(150,160,190,0.5)', moon: null, wheel: '#040506' },
    green: { sky0: '#06180c', sky1: '#2a7638', g0: '#2c7036', g1: '#56b864', tree: '#0d3315', car: '#174c22', glass: '#0b2810', star: '#d2ffd2', moon: null, wheel: '#06160a', edge: '#86e892' },
    heat: { sky0: '#05050c', sky1: '#0d0b18', g0: '#24182c', g1: '#3e2236', tree: '#1e1630', car: '#5a2440', glass: '#3a1a34', star: null, moon: null, wheel: '#5a2440' },
  };
  const p = P[kind === 'fused' ? 'green' : kind];
  const H = h * 0.64; // horizon
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, p.sky0);
  sky.addColorStop(1, p.sky1);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, H);
  if (p.star) {
    ctx.fillStyle = p.star;
    for (let i = 0; i < 55; i++) {
      const s = r() < 0.2 ? 3 : 2;
      ctx.fillRect(r() * w, r() * H * 0.85, s, s);
    }
  }
  if (p.moon) {
    if (kind !== 'eye') {
      const g = ctx.createRadialGradient(w * 0.27, h * 0.2, 0, w * 0.27, h * 0.2, w * 0.14);
      g.addColorStop(0, 'rgba(200,255,200,0.45)');
      g.addColorStop(1, 'rgba(200,255,200,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, H);
    }
    ctx.fillStyle = p.moon;
    ctx.beginPath();
    ctx.arc(w * 0.27, h * 0.2, w * 0.05, 0, TAU);
    ctx.fill();
  }
  // distant treeline + ground
  ctx.fillStyle = p.tree;
  ctx.beginPath();
  ctx.moveTo(0, H + 2);
  for (let x = 0; x <= w; x += 8) ctx.lineTo(x, H - 10 - r() * 22 - 10 * Math.sin(x / 30));
  ctx.lineTo(w, H + 2);
  ctx.closePath();
  ctx.fill();
  const gr = ctx.createLinearGradient(0, H, 0, h);
  gr.addColorStop(0, p.g0);
  gr.addColorStop(1, p.g1);
  ctx.fillStyle = gr;
  ctx.fillRect(0, H, w, h - H);
  // the tree (right)
  ctx.fillStyle = p.tree;
  ctx.fillRect(w * 0.755, H - h * 0.06, w * 0.02, h * 0.14);
  for (const [x, y, rr] of [
    [0.765, -0.1, 0.1],
    [0.74, -0.2, 0.08],
    [0.79, -0.23, 0.07],
    [0.765, -0.31, 0.055],
  ]) {
    ctx.beginPath();
    ctx.arc(w * x, H + h * y, w * rr, 0, TAU);
    ctx.fill();
  }
  // the car, broadside, engine end on the LEFT
  const base = h * 0.79;
  const X = (f) => w * f;
  const Y = (f) => base - h * f;
  const carPath = () => {
    ctx.beginPath();
    ctx.moveTo(X(0.16), base);
    ctx.lineTo(X(0.16), Y(0.07));
    ctx.lineTo(X(0.18), Y(0.1));
    ctx.lineTo(X(0.33), Y(0.115));
    ctx.lineTo(X(0.38), Y(0.195));
    ctx.lineTo(X(0.55), Y(0.195));
    ctx.lineTo(X(0.6), Y(0.11));
    ctx.lineTo(X(0.64), Y(0.1));
    ctx.lineTo(X(0.64), base);
    ctx.closePath();
  };
  ctx.fillStyle = p.car;
  carPath();
  ctx.fill();
  if (p.edge) {
    ctx.strokeStyle = p.edge;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    carPath();
    ctx.stroke();
  }
  ctx.fillStyle = p.glass;
  ctx.beginPath();
  ctx.moveTo(X(0.355), Y(0.12));
  ctx.lineTo(X(0.392), Y(0.18));
  ctx.lineTo(X(0.54), Y(0.18));
  ctx.lineTo(X(0.575), Y(0.12));
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = p.wheel;
  for (const x of [0.25, 0.55]) {
    ctx.beginPath();
    ctx.arc(X(x), base, w * 0.042, 0, TAU);
    ctx.fill();
  }
  // heat: engine, tyres, exhaust (the parts that are actually warm)
  if (kind === 'heat' || kind === 'fused') {
    const fused = kind === 'fused';
    const hot = (x, y, rad, core) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      if (fused) {
        g.addColorStop(0, 'rgba(255,190,90,0.95)');
        g.addColorStop(0.45, 'rgba(255,120,40,0.75)');
      } else {
        g.addColorStop(0, core);
        g.addColorStop(0.45, 'rgba(255,140,50,0.9)');
      }
      g.addColorStop(1, 'rgba(255,90,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, TAU);
      ctx.fill();
    };
    if (!fused) {
      // the cabin is still a little warm
      ctx.fillStyle = 'rgba(255,120,60,0.18)';
      carPath();
      ctx.fill();
    }
    hot(X(0.24), Y(0.07), w * 0.1, 'rgba(255,236,190,1)');
    hot(X(0.25), base, w * 0.068, 'rgba(255,200,120,1)');
    hot(X(0.55), base, w * 0.068, 'rgba(255,200,120,1)');
    hot(X(0.655), Y(0.015), w * 0.035, 'rgba(255,210,140,1)');
    // exhaust plume drifting right
    for (let i = 0; i < 5; i++) hot(X(0.69 + i * 0.035), Y(0.02 + i * 0.012), w * (0.03 + i * 0.006), 'rgba(255,160,70,0.6)');
  }
  // grain + tube vignette
  if (kind !== 'eye') {
    for (let i = 0; i < 2600; i++) {
      const a = r() * 0.18;
      ctx.fillStyle = kind === 'heat' ? `rgba(255,220,200,${a * 0.5})` : `rgba(210,255,210,${a})`;
      ctx.fillRect(r() * w, r() * h, 1.5, 1.5);
    }
  }
  const v = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w / 2);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.75)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

const CAPTIONS = {
  eye: ['YOUR EYE, NO GOGGLE', '#8d97a8'],
  green: ['THROUGH THE GOGGLE', '#5dff7c'],
  heat: ['THROUGH THE HEAT CAMERA', '#ff8a3a'],
  fused: ['FUSED: LIGHT + HEAT', '#5dff7c'],
};
function drawCaption(ctx, w, h, kind) {
  const [text, col] = CAPTIONS[kind];
  ctx.clearRect(0, 0, w, h);
  ctx.font = '600 34px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#b4bcc6';
  ctx.fillText(text, w / 2, h * 0.42);
  ctx.fillStyle = col;
  ctx.fillRect(w / 2 - 60, h * 0.78, kind === 'fused' ? 60 : 120, 5);
  if (kind === 'fused') {
    ctx.fillStyle = '#ff8a3a';
    ctx.fillRect(w / 2, h * 0.78, 60, 5);
  }
}

function buildViewer(labels) {
  const group = new THREE.Group();
  const R = 0.62;
  const kinds = ['eye', 'green', 'heat', 'fused'];
  const texs = Object.fromEntries(kinds.map((k) => [k, canvasTex(512, 512, (c, w, h) => drawView(c, w, h, k))]));
  const caps = Object.fromEntries(kinds.map((k) => [k, canvasTex(512, 96, (c, w, h) => drawCaption(c, w, h, k))]));
  const frameMat = new THREE.MeshPhysicalMaterial({ color: 0x2a2d31, metalness: 0.7, roughness: 0.35, clearcoat: 0.6 });
  const back = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.04, R + 0.04, 0.05, 72), frameMat);
  back.rotation.x = Math.PI / 2;
  back.position.z = -0.03;
  group.add(back);
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(R + 0.025, 0.03, 14, 96), frameMat);
  group.add(bezel);
  const imgMat = new THREE.MeshBasicMaterial({ map: texs.eye, toneMapped: false });
  const img = new THREE.Mesh(new THREE.CircleGeometry(R, 72), imgMat);
  img.position.z = 0.002;
  group.add(img);
  // live scintillation over the intensified image (scrolls whole tiles)
  const noiseTex = canvasTex(128, 128, (ctx, w, h) => {
    const r = rng(3);
    const d = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = r() < 0.05 ? 255 : r() * 50;
      d.data[i * 4] = v * 0.7;
      d.data[i * 4 + 1] = v;
      d.data[i * 4 + 2] = v * 0.7;
      d.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(d, 0, 0);
  });
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.repeat.set(3, 3);
  const noiseMat = additive(0xffffff, 0);
  noiseMat.map = noiseTex;
  const noise = new THREE.Mesh(new THREE.CircleGeometry(R, 72), noiseMat);
  noise.position.z = 0.004;
  group.add(noise);
  // soft coloured rim (the colour of what is being shown)
  const rimMat = additive(0x8d97a8, 0.35);
  const rim = new THREE.Mesh(new THREE.RingGeometry(R + 0.075, R + 0.09, 96), rimMat);
  group.add(rim);
  const capMat = new THREE.MeshBasicMaterial({ map: caps.eye, transparent: true, depthWrite: false, toneMapped: false });
  const cap = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.216), capMat);
  cap.position.y = -R - 0.2;
  group.add(cap);
  group.traverse((o) => {
    o.castShadow = false;
    if (o.isMesh) o.userData.noOcclude = true;
  });

  // labels ride the image: canvas fraction (fx, fy) → local (x, y)
  const at = (fx, fy) => [(fx - 0.5) * 2 * R, (0.5 - fy) * 2 * R, 0.02];
  labels.add('fusion', group, 'Orange: heat', at(0.76, 0.72), -70, 85);
  labels.add('fusion', group, 'Green: brightened starlight', at(0.25, 0.42), 150, 45);

  let kind = 'eye';
  const _look = new THREE.Vector3();
  function set({ show = false, pos = null, look = null, img: k = 'eye' } = {}) {
    showSet(group, show);
    if (!show) return;
    kind = k;
    group.position.fromArray(pos);
    group.lookAt(_look.fromArray(look));
    imgMat.map = texs[k];
    imgMat.needsUpdate = true;
    capMat.map = caps[k];
    capMat.needsUpdate = true;
    rimMat.color.set({ eye: 0x8d97a8, green: COL.image, heat: COL.heat, fused: COL.image }[k]);
    rimMat.opacity = k === 'eye' ? 0.25 : 0.55;
  }
  function phase(u) {
    noiseTex.offset.set((u * 5) % 1, (u * 3) % 1);
    noiseMat.opacity = kind === 'green' || kind === 'fused' ? 0.22 : kind === 'heat' ? 0.06 : 0;
  }
  return { group, set, phase, R };
}

// =========================================================================
// THE NIGHT SCENE — a scale-model car and tree on a round base, starlight only.
// =========================================================================
function buildDiorama() {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.6, metalness: 0.1 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.3, 0.2, 72), baseMat);
  base.position.set(SC.x, 0.1, SC.z);
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x18241e, roughness: 0.97 });
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.02, 72), grassMat);
  ground.position.set(SC.x, GY - 0.01, SC.z);
  ground.receiveShadow = true;
  group.add(ground);

  // car: built with its engine at local +X and the goggle-facing side at
  // local +Z, then turned so the engine points at the camera side (-X) and
  // a little toward the goggle; its flank still faces the goggle.
  const car = new THREE.Group();
  car.position.copy(CAR);
  car.rotation.y = Math.PI - 0.35;
  group.add(car);
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x1d2c48, metalness: 0.5, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 });
  const hoodMat = paint.clone();
  hoodMat.emissive = new THREE.Color(0xff9a3a);
  hoodMat.emissiveIntensity = 0;
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0a0d12, metalness: 0.2, roughness: 0.05, clearcoat: 1 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.9, emissive: new THREE.Color(0xff6a1a), emissiveIntensity: 0 });
  const chrome = new THREE.MeshPhysicalMaterial({ color: 0x9aa0a8, metalness: 1, roughness: 0.25 });
  const exhMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.5, metalness: 0.6, emissive: new THREE.Color(0xff7a2a), emissiveIntensity: 0 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x3a0c0c, roughness: 0.3 });
  const lower = beveledBox(1.36, 0.22, 0.6, paint, 0.07);
  lower.position.set(0, 0.22, 0);
  car.add(lower);
  const hood = beveledBox(0.44, 0.03, 0.56, hoodMat, 0.012);
  hood.position.set(0.44, 0.335, 0);
  car.add(hood);
  const cabin = beveledBox(0.68, 0.2, 0.54, paint, 0.08);
  cabin.position.set(-0.1, 0.41, 0);
  car.add(cabin);
  const windows = beveledBox(0.7, 0.12, 0.555, glassMat, 0.05);
  windows.position.set(-0.1, 0.43, 0);
  car.add(windows);
  for (const wx of [-0.44, 0.44]) {
    for (const wz of [-0.29, 0.29]) {
      const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 28), tyreMat);
      tyre.rotation.x = Math.PI / 2;
      tyre.position.set(wx, 0.13, wz);
      tyre.castShadow = true;
      car.add(tyre);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.104, 20), chrome);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(wx, 0.13, wz);
      car.add(hub);
    }
  }
  for (const wz of [-0.2, 0.2]) {
    const lamp = beveledBox(0.03, 0.05, 0.12, chrome, 0.01);
    lamp.position.set(0.68, 0.26, wz);
    car.add(lamp);
    const tail = beveledBox(0.03, 0.05, 0.1, tailMat, 0.01);
    tail.position.set(-0.68, 0.27, wz);
    car.add(tail);
  }
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.14, 14), exhMat);
  exhaust.rotation.z = Math.PI / 2;
  exhaust.position.set(-0.68, 0.1, 0.18);
  car.add(exhaust);

  // tree behind the car (at +X: left in the goggle's view)
  const bark = new THREE.MeshStandardMaterial({ color: 0x2b2119, roughness: 0.9 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x1c3526, roughness: 0.9, flatShading: true });
  const tree = new THREE.Group();
  tree.position.set(SC.x + 0.72, GY, SC.z + 0.5);
  group.add(tree);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.065, 0.6, 12), bark);
  trunk.position.y = 0.3;
  trunk.castShadow = true;
  tree.add(trunk);
  for (const [x, y, z, rr] of [
    [0, 0.7, 0, 0.32],
    [0.1, 0.95, 0.05, 0.25],
    [-0.08, 1.12, -0.03, 0.2],
    [0.02, 1.3, 0, 0.13],
  ]) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(rr, 1), leaf);
    b.position.set(x, y, z);
    b.castShadow = true;
    tree.add(b);
  }

  // a few stars behind the scene (a moonless night: starlight only)
  const stars = new THREE.InstancedMesh(new THREE.SphereGeometry(0.012, 6, 4), new THREE.MeshBasicMaterial({ color: 0x8f9dc0 }), 40);
  {
    const r = rng(19);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 40; i++) {
      m.makeTranslation(SC.x - 1.5 + r() * 3.2, 1.7 + r() * 1.3, SC.z + 0.7 + r() * 0.6);
      stars.setMatrixAt(i, m);
    }
  }
  stars.castShadow = false;
  stars.userData.noOcclude = true;
  group.add(stars);

  // world-space spots that give off light / heat (paths start here)
  group.updateMatrixWorld(true);
  const W = (x, y, z) => car.localToWorld(new THREE.Vector3(x, y, z));
  const lightSrc = [
    [0.5, 0.24],
    [0.15, 0.4],
    [-0.25, 0.43],
    [-0.5, 0.22],
    [0.05, 0.18],
  ].map(([x, y]) => W(x, y, 0.32));
  lightSrc.push(new THREE.Vector3(tree.position.x - 0.1, GY + 0.8, tree.position.z - 0.3));
  const heatSrc = [
    W(0.44, 0.36, 0.2), // engine / hood
    W(0.44, 0.13, 0.35), // front tyre
    W(-0.44, 0.13, 0.35), // rear tyre
    W(-0.72, 0.1, 0.18), // exhaust
  ];

  function set({ heat = 0 } = {}) {
    hoodMat.emissiveIntensity = 1.3 * heat;
    tyreMat.emissiveIntensity = 0.9 * heat;
    exhMat.emissiveIntensity = 1.2 * heat;
  }
  return { group, set, lightSrc, heatSrc, hood: W(0.44, 0.36, 0) };
}

// =========================================================================
// GOGGLE
// =========================================================================
function buildGoggle(labels) {
  const group = new THREE.Group();
  const body = new THREE.Group(); // everything that sways on the turntable
  group.add(body);

  const shellMat = materials.polymer(0x30342d);
  shellMat.side = THREE.DoubleSide;
  const ringMat = materials.polymer(0x1c1f1b);
  ringMat.side = THREE.DoubleSide;
  ringMat.roughness = 0.82;
  const rubber = materials.rubber(0x141518);
  rubber.side = THREE.DoubleSide;
  const darkMetal = new THREE.MeshPhysicalMaterial({ color: 0x3b3e42, metalness: 0.6, roughness: 0.48 });
  const liner = new THREE.MeshStandardMaterial({ color: 0x0f1012, roughness: 0.95, side: THREE.DoubleSide });
  const glass = lensGlass();
  // objective front element: deep, coated, near-black glass
  const frontGlass = new THREE.MeshPhysicalMaterial({
    color: 0x1a2c26,
    metalness: 0,
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    iridescence: 0.95,
    iridescenceIOR: 1.4,
    iridescenceThicknessRange: [300, 520],
  });
  const germanium = new THREE.MeshPhysicalMaterial({
    color: 0x9a9ea6,
    metalness: 0.85,
    roughness: 0.3,
    iridescence: 0.85,
    iridescenceIOR: 1.6,
    iridescenceThicknessRange: [260, 420],
  });
  const ceramic = new THREE.MeshStandardMaterial({ color: 0xd9d3c4, roughness: 0.55 });
  const kovar = new THREE.MeshPhysicalMaterial({ color: 0xa3a6a8, metalness: 0.75, roughness: 0.4 });

  // ---- one pod. Axis +Z (objective forward), centred at (x, Y0, 0) -------
  // `cut`: the -X pod gets a milled window on its outer (-X) flank, facing
  // the camera; the "lid" pieces cover it when sealed and hide on reveal.
  // Lathe φ after the x-rotation: φ=π/2 → +X, φ=-π/2 → -X, φ=0 → -Y.
  const W = (150 * Math.PI) / 180; // window width
  const PHI_C = (-105 * Math.PI) / 180; // window centre: -X, tipped 15° up
  function pod(x, cut) {
    const g = new THREE.Group();
    g.position.set(x, Y0, 0);
    const shellG = new THREE.Group();
    shellG.rotation.x = Math.PI / 2; // lathe +Y → world +Z
    g.add(shellG);
    const lids = [];
    const piece = (profile, mat) => {
      if (!cut) {
        shellG.add(sectorLathe(profile, 0, TAU, mat));
        return;
      }
      shellG.add(sectorLathe(profile, PHI_C + W / 2, TAU - W, mat));
      const lid = sectorLathe(profile, PHI_C - W / 2, W, mat);
      shellG.add(lid);
      lids.push(lid);
    };
    piece(
      [
        [0.36, -1.0],
        [0.43, -1.0],
        [0.45, -1.1],
        [0.48, -1.2],
        [0.47, -1.24],
        [0.43, -1.25],
        [0.39, -1.22],
        [0.36, -1.12],
      ],
      rubber,
    ); // eyecup
    piece(
      [
        [0.38, -1.0],
        [0.43, -1.0],
        [0.43, -0.6],
        [0.38, -0.6],
      ],
      shellMat,
    ); // eyepiece housing
    piece(
      [
        [0.41, -0.62],
        [0.46, -0.62],
        [0.5, -0.54],
        [0.5, 0.36],
        [0.47, 0.46],
        [0.41, 0.46],
      ],
      shellMat,
    ); // main body
    piece(
      [
        [0.39, 0.44],
        [0.44, 0.44],
        [0.44, 0.98],
        [0.47, 1.0],
        [0.47, 1.05],
        [0.44, 1.07],
        [0.37, 1.07],
        [0.37, 1.02],
        [0.39, 1.0],
      ],
      shellMat,
    ); // objective barrel + front lip
    const rings = [
      [0.46, 0.22, 0.73, 40],
      [0.445, 0.14, -0.85, 32],
    ];
    for (const [R, len, z, n] of rings) {
      if (!cut) {
        const m = flutedRing(R, len, n, ringMat);
        m.position.y = z;
        shellG.add(m);
      } else {
        const a = flutedRing(R, len, n, ringMat, PHI_C + W / 2, TAU - W);
        a.position.y = z;
        shellG.add(a);
        const b = flutedRing(R, len, n, ringMat, PHI_C - W / 2, W);
        b.position.y = z;
        shellG.add(b);
        lids.push(b);
      }
    }
    const front = new THREE.Mesh(lensGeo(0.37, 0.07, 0.02), frontGlass);
    front.rotation.x = Math.PI / 2;
    front.position.z = 1.0;
    g.add(front);
    if (!cut) {
      const baffle = new THREE.Mesh(new THREE.CircleGeometry(0.38, 40), liner);
      baffle.position.z = 0.6;
      g.add(baffle);
      const eyeBaffle = new THREE.Mesh(new THREE.CircleGeometry(0.38, 40), liner);
      eyeBaffle.position.z = -0.7;
      eyeBaffle.rotation.y = Math.PI;
      g.add(eyeBaffle);
    }
    return { g, lids };
  }

  const cutPod = pod(CX, true);
  const sealedPod = pod(-CX, false);
  body.add(cutPod.g, sealedPod.g);

  // ---- bridge + thermal module + mount + battery ---------------------------
  const bridge = beveledBox(0.5, 0.42, 0.95, shellMat, 0.06);
  bridge.position.set(0, Y0 + 0.08, -0.05);
  body.add(bridge);
  const irBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.05, 28), darkMetal);
  irBezel.rotation.x = Math.PI / 2;
  irBezel.position.set(0, Y0 + 0.02, 0.44);
  body.add(irBezel);
  const irLens = new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 12, 0, TAU, 0, Math.PI / 2), lensGlass({ color: 0x401018, opacity: 0.7, coat: 0.3 }));
  irLens.rotation.x = Math.PI / 2;
  irLens.position.set(0, Y0 + 0.02, 0.465);
  body.add(irLens);

  // Thermal module: a box of walls so the lid + -X wall can lift.
  const TW = 0.62;
  const TH = 0.46;
  const TD = 1.0;
  const tz0 = -0.48; // rear face z
  const therm = new THREE.Group();
  therm.position.set(0, TY, tz0 + TD / 2);
  body.add(therm);
  const wall = (w, h, d, x, y, z) => {
    const m = beveledBox(w, h, d, shellMat, 0.025);
    m.position.set(x, y, z);
    therm.add(m);
    return m;
  };
  const t = 0.04;
  wall(TW, t, TD, 0, -TH / 2 + t / 2, 0); // floor
  wall(t, TH, TD, TW / 2 - t / 2, 0, 0); // +X wall (fixed)
  wall(TW, TH, t, 0, 0, -TD / 2 + t / 2); // back
  const lidTop = wall(TW, t, TD, 0, TH / 2 - t / 2, 0);
  const lidSide = wall(t, TH, TD, -TW / 2 + t / 2, 0, 0);
  {
    const s = new THREE.Shape();
    const hw = TW / 2;
    const hh = TH / 2;
    s.moveTo(-hw, -hh);
    s.lineTo(hw, -hh);
    s.lineTo(hw, hh);
    s.lineTo(-hw, hh);
    s.closePath();
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.2, 0, TAU, true);
    s.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 40 });
    const fp = new THREE.Mesh(geo, shellMat);
    fp.position.z = TD / 2 - t;
    fp.castShadow = true;
    therm.add(fp);
  }
  const barrel = sectorLathe(
    [
      [0.17, -0.12],
      [0.21, -0.12],
      [0.21, 0.0],
      [0.24, 0.0],
      [0.24, 0.2],
      [0.26, 0.22],
      [0.26, 0.27],
      [0.2, 0.27],
      [0.19, 0.25],
    ],
    0,
    TAU,
    darkMetal,
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = TD / 2;
  therm.add(barrel);
  const geFront = new THREE.Mesh(lensGeo(0.2, 0.06, 0.025), germanium);
  geFront.rotation.x = Math.PI / 2;
  geFront.position.z = TD / 2 + 0.22;
  therm.add(geFront);
  const geRear = new THREE.Mesh(lensGeo(0.18, 0.05, 0.02), germanium);
  geRear.rotation.x = Math.PI / 2;
  geRear.position.z = TD / 2 - 0.07;
  therm.add(geRear);
  // shutter flag: a door hinged on the fixed +X wall. Closed it blanks the
  // sensor; open it folds back flat against the wall.
  const shutterPivot = new THREE.Group();
  shutterPivot.position.set(TW / 2 - 0.06, 0, 0.16);
  therm.add(shutterPivot);
  const shutterMat = new THREE.MeshPhysicalMaterial({ color: 0x24262a, metalness: 0.3, roughness: 0.6 });
  const flag = beveledBox(0.5, 0.32, 0.012, shutterMat, 0.005);
  flag.position.x = -0.25;
  shutterPivot.add(flag);
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.36, 12), darkMetal);
  shutterPivot.add(hinge);
  const SZ = -0.12; // sensor plane
  const pkg = beveledBox(0.4, 0.36, 0.06, ceramic, 0.012);
  pkg.position.set(0, 0, SZ - 0.04);
  therm.add(pkg);
  const seal = beveledBox(0.3, 0.26, 0.012, new THREE.MeshPhysicalMaterial({ color: 0xc9a14a, metalness: 0.9, roughness: 0.4 }), 0.004);
  seal.position.set(0, 0, SZ - 0.006);
  therm.add(seal);
  const arrTex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#0d0b18';
    ctx.fillRect(0, 0, w, h);
    drawView(ctx, w, h, 'heat', { flip: true });
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= w; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(w, i);
      ctx.stroke();
    }
  });
  const arrMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveMap: arrTex, emissiveIntensity: 0.25, roughness: 0.35 });
  const array = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), arrMat);
  array.position.set(0, 0, SZ + 0.002);
  therm.add(array);
  const nucMat = new THREE.MeshBasicMaterial({ color: 0x2a1830, transparent: true, opacity: 0, depthWrite: false });
  const nuc = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), nucMat);
  nuc.position.set(0, 0, SZ + 0.004);
  nuc.userData.noOcclude = true;
  therm.add(nuc);
  const pcbMat = new THREE.MeshStandardMaterial({ color: 0x1f4a2c, roughness: 0.6 });
  const pcb = beveledBox(0.44, 0.36, 0.03, pcbMat, 0.008);
  pcb.position.set(0, 0, -0.34);
  therm.add(pcb);
  const chipMat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.5 });
  for (const [cx, cy, s] of [
    [-0.1, 0.06, 0.12],
    [0.12, -0.06, 0.09],
    [0.12, 0.1, 0.06],
  ]) {
    const c = beveledBox(s, s, 0.02, chipMat, 0.004);
    c.position.set(cx, cy, -0.315);
    therm.add(c);
  }
  const thermLids = [lidTop, lidSide];

  const shoe = beveledBox(0.34, 0.12, 0.42, darkMetal, 0.02);
  shoe.position.set(0, TY + TH / 2 + 0.06, -0.18);
  body.add(shoe);
  const dovetail = beveledBox(0.22, 0.06, 0.48, darkMetal, 0.015);
  dovetail.position.set(0, TY + TH / 2 + 0.15, -0.18);
  body.add(dovetail);
  const batt = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.86, 32), shellMat);
  batt.rotation.z = Math.PI / 2;
  batt.position.set(-0.08, Y0 + 0.36, -0.72);
  batt.castShadow = true;
  body.add(batt);
  const cap = flutedRing(0.145, 0.12, 20, ringMat);
  cap.rotation.z = Math.PI / 2;
  cap.position.set(-0.57, Y0 + 0.36, -0.72);
  body.add(cap);
  const capEnd = new THREE.Mesh(new THREE.CircleGeometry(0.145, 32), ringMat);
  capEnd.rotation.y = -Math.PI / 2;
  capEnd.position.set(-0.63, Y0 + 0.36, -0.72);
  body.add(capEnd);

  // ---- cut pod internals (seen through the window) ----------------------
  const inside = new THREE.Group();
  inside.position.set(CX, Y0, 0);
  body.add(inside);
  for (const [z, R, tc] of [
    [0.86, 0.34, 0.09],
    [0.72, 0.31, 0.06],
    [0.58, 0.28, 0.08],
  ]) {
    const l = new THREE.Mesh(lensGeo(R, tc, 0.02), glass);
    l.rotation.x = Math.PI / 2;
    l.position.z = z;
    inside.add(l);
  }
  const TUBE_R = 0.3;
  for (const [z0, z1, m] of [
    [0.26, 0.34, kovar],
    [0.08, 0.26, ceramic],
    [0.02, 0.08, kovar],
    [-0.16, 0.02, ceramic],
    [-0.24, -0.16, kovar],
  ]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(TUBE_R, TUBE_R, z1 - z0, 40), m);
    c.rotation.x = Math.PI / 2;
    c.position.z = (z0 + z1) / 2;
    c.castShadow = true;
    inside.add(c);
  }
  const cathodeMat = new THREE.MeshStandardMaterial({ color: 0x3a2433, roughness: 0.35, metalness: 0.3 });
  const cathodeFace = new THREE.Mesh(new THREE.CircleGeometry(0.24, 40), cathodeMat);
  cathodeFace.position.z = 0.345;
  inside.add(cathodeFace);
  const outMat = new THREE.MeshStandardMaterial({ color: 0x0a1a0e, emissive: 0x4dff74, emissiveIntensity: 0.6, roughness: 0.3 });
  const outFace = new THREE.Mesh(new THREE.CircleGeometry(0.24, 40), outMat);
  outFace.position.z = -0.245;
  outFace.rotation.y = Math.PI;
  inside.add(outFace);
  const potMat = new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.8 });
  const hv = beveledBox(0.22, 0.08, 0.5, potMat, 0.02);
  hv.position.set(-0.05, -0.36, 0.05);
  inside.add(hv);
  for (const [z, R, tc] of [
    [-0.66, 0.3, 0.08],
    [-0.78, 0.33, 0.06],
    [-0.9, 0.33, 0.09],
  ]) {
    const l = new THREE.Mesh(lensGeo(R, tc, 0.02), glass);
    l.rotation.x = Math.PI / 2;
    l.position.z = z;
    inside.add(l);
  }
  // highlight shell: "this is the tube shown enlarged above"
  const tubeHiMat = additive(0xffffff, 0.0);
  const tubeHi = new THREE.Mesh(new THREE.CylinderGeometry(TUBE_R + 0.025, TUBE_R + 0.025, 0.6, 40, 1, true), tubeHiMat);
  tubeHi.rotation.x = Math.PI / 2;
  tubeHi.position.z = 0.05;
  tubeHi.userData.noOcclude = true;
  inside.add(tubeHi);

  // ---- callouts ------------------------------------------------------------
  labels.add('eye', cutPod.g, 'Light amplifier ×2', [-0.47, -0.1, 0.25], -40, 55);
  labels.add('eye', therm, 'Heat camera', [-0.1, 0.2, TD / 2 + 0.26], 100, 55);

  labels.add('amplify', inside, 'A few photons in', [-0.12, 0.3, 0.8], 60, 60);
  labels.add('amplify', inside, 'Intensifier tube', [-0.3, -0.15, 0.05], -70, 75);
  labels.add('amplify', inside, 'Bright picture out', [-0.12, 0.28, -0.82], 75, 75);

  labels.add('heat', therm, 'Germanium lens', [-0.12, 0.16, TD / 2 + 0.24], 80, 55);
  labels.add('heat', sealedPod.g, 'Glass blocks heat', [0.15, 0.22, 1.06], 60, 55);
  labels.add('heat', therm, 'Heat sensor', [-0.1, -0.06, SZ + 0.01], -110, 60);

  // ---- world points the flows use (goggle at the origin, no sway) ---------
  const pts = {
    lens: new THREE.Vector3(CX, Y0, 1.02),
    cathodeZ: 0.345,
    outZ: -0.245,
    eyeZ: -1.28,
    ge: new THREE.Vector3(0, TY, therm.position.z + TD / 2 + 0.24),
    arrayZ: therm.position.z + SZ + 0.01,
    sealedLens: new THREE.Vector3(-CX, Y0, 1.07),
    thermBack: new THREE.Vector3(0, TY, tz0 - 0.02),
  };

  const st = { sway: 0 };
  function set({ podReveal = 0, thermReveal = 0, tubeHi: hi = false, sway = 0 } = {}) {
    for (const l of cutPod.lids) showSet(l, !podReveal);
    for (const l of thermLids) showSet(l, !thermReveal);
    showSet(inside, !!podReveal);
    tubeHiMat.opacity = hi ? 0.16 : 0;
    st.sway = sway;
  }

  function phase(u, { shutter = false, heatImg = 0 } = {}) {
    body.rotation.y = st.sway * Math.sin(TAU * u);
    const closed = shutter ? win(u, 0.5, 0.55) * (1 - win(u, 0.68, 0.73)) : 0;
    shutterPivot.rotation.y = -(Math.PI / 2) * (1 - closed);
    nucMat.opacity = 0.85 * closed;
    arrMat.emissiveIntensity = 0.25 + 0.75 * heatImg;
  }

  return { group, parts: { body, cutPod: cutPod.g, sealedPod: sealedPod.g, therm, shutter: shutterPivot, inside }, set, phase, pts };
}

// =========================================================================
// TUBE — the pod's intensifier tube ENLARGED, floating above its barrel.
// Built along local +X (light travels +X), then turned so +X → world -Z.
// The cut window faces local -Z → world -X (the camera side).
// =========================================================================
function buildTube(labels) {
  const group = new THREE.Group();
  group.position.copy(TUBE_POS);
  group.rotation.y = Math.PI / 2;
  const tube = new THREE.Group();
  tube.position.set(0, TUBE_C_Y, 0);
  group.add(tube);

  const R = 0.78;
  const X_WIN = -2.0;
  const X_CATH = -1.84;
  const X_MCP_IN = -1.4;
  const X_MCP_OUT = -1.24;
  const X_PHOS = -0.54;
  const X_OUT = 0.86;

  const axisX = (mesh) => {
    mesh.rotation.z = -Math.PI / 2;
    return mesh;
  };
  const glassMat = lensGlass({ color: 0x8696a8, opacity: 0.1, coat: 0.6 });
  const faceplate = axisX(new THREE.Mesh(new THREE.CylinderGeometry(R + 0.02, R + 0.02, 0.15, 64), glassMat));
  faceplate.position.x = (X_WIN + X_CATH) / 2 - 0.005;
  tube.add(faceplate);
  const cathMat = new THREE.MeshStandardMaterial({ color: 0x2c2440, roughness: 0.32, metalness: 0.35, emissive: 0x6f8fff, emissiveIntensity: 0.12 });
  const cathode = axisX(new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.02, 64), cathMat));
  cathode.position.x = X_CATH + 0.01;
  tube.add(cathode);

  const mcpTex = canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#5b5f66';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#121316';
    const p = 9;
    for (let row = 0, y = 0; y < h + p; row++, y += p * 0.866) {
      for (let x = row % 2 ? p / 2 : 0; x < w + p; x += p) {
        ctx.beginPath();
        ctx.arc(x, y, p * 0.36, 0, TAU);
        ctx.fill();
      }
    }
  });
  const mcpFace = new THREE.MeshStandardMaterial({ color: 0xffffff, map: mcpTex, roughness: 0.45, metalness: 0.4 });
  const mcpEdge = new THREE.MeshStandardMaterial({ color: 0x2c2420, roughness: 0.5 });
  const mcp = axisX(new THREE.Mesh(new THREE.CylinderGeometry(R, R, X_MCP_OUT - X_MCP_IN, 64), [mcpEdge, mcpFace, mcpFace]));
  mcp.position.x = (X_MCP_IN + X_MCP_OUT) / 2;
  tube.add(mcp);
  const kovar = new THREE.MeshPhysicalMaterial({ color: 0xa6a9ab, metalness: 0.8, roughness: 0.38 });
  // gold rim glow marks "this plate" in the channel step
  const mcpGlow = new THREE.Mesh(new THREE.TorusGeometry(R + 0.03, 0.03, 10, 72), additive(COL.electron, 0.7));
  mcpGlow.rotation.y = Math.PI / 2;
  mcpGlow.position.x = (X_MCP_IN + X_MCP_OUT) / 2;
  mcpGlow.userData.noOcclude = true;
  mcpGlow.visible = false;
  tube.add(mcpGlow);
  labels.add('cascade', tube, 'This plate: one channel enlarged above', [(X_MCP_IN + X_MCP_OUT) / 2, R + 0.03, -0.25], -25, 60);
  for (const x of [X_MCP_IN, X_MCP_OUT]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 0.015, 0.025, 10, 64), kovar);
    ring.rotation.set(0, Math.PI / 2, 0);
    ring.position.x = x;
    tube.add(ring);
  }

  // fibre-optic twister with the phosphor on its front face
  const twistMat = new THREE.MeshPhysicalMaterial({ color: 0x1a2e28, roughness: 0.16, metalness: 0.05, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
  const twister = axisX(new THREE.Mesh(new THREE.CylinderGeometry(R, R, X_OUT - X_PHOS, 64, 1, true), twistMat));
  twister.position.x = (X_PHOS + X_OUT) / 2;
  tube.add(twister);
  // the phosphor carries the picture UPSIDE DOWN (the objective inverted it)
  const phosTex = canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    drawView(ctx, w, h, 'green', { flip: true });
  });
  const phosMat = new THREE.MeshStandardMaterial({ color: 0x0c1d10, emissive: 0xffffff, emissiveMap: phosTex, emissiveIntensity: 0.05, roughness: 0.6 });
  const phos = new THREE.Mesh(new THREE.CircleGeometry(R, 64), phosMat);
  phos.rotation.y = -Math.PI / 2; // faces -X (toward the MCP)
  phos.position.x = X_PHOS;
  tube.add(phos);
  const outMat = new THREE.MeshStandardMaterial({ color: 0x0c1d10, emissive: 0x3dff6a, emissiveIntensity: 0.12, roughness: 0.3 });
  const outFace = new THREE.Mesh(new THREE.CircleGeometry(R, 64), outMat);
  outFace.rotation.y = Math.PI / 2;
  outFace.position.x = X_OUT;
  tube.add(outFace);
  // fibres on the surface: 30 strands, each twisting half a turn end to end.
  // θ from +Y toward +Z; the twist runs toward -Z (the camera side) so the
  // highlighted strand sweeps across the visible face, top → bottom.
  const strandMat = new THREE.MeshStandardMaterial({ color: 0x2e5246, roughness: 0.3, metalness: 0.1 });
  const hiMat = new THREE.MeshStandardMaterial({ color: 0x1d3a26, emissive: 0x4dff74, emissiveIntensity: 0.9, roughness: 0.3 });
  const NS = 30;
  const strandAt = (theta0, f, out) => {
    const a = theta0 - Math.PI * f;
    return out.set(X_PHOS + (X_OUT - X_PHOS) * f, Math.cos(a) * (R + 0.008), Math.sin(a) * (R + 0.008));
  };
  const HI_THETA = 0.05;
  for (let i = 0; i < NS; i++) {
    const th = (i / NS) * TAU + (i === 0 ? HI_THETA : 0);
    const ptsS = [];
    const v = new THREE.Vector3();
    for (let k = 0; k <= 30; k++) ptsS.push(strandAt(th, k / 30, v).toArray());
    tube.add(tubeAlong(ptsS, i === 0 ? 0.018 : 0.009, i === 0 ? hiMat : strandMat, { tubularSegments: 60, radialSegments: 6 }));
  }

  // envelope: kovar / ceramic bands with a milled window toward local -Z
  const ceramic = new THREE.MeshStandardMaterial({ color: 0xbdb6a6, roughness: 0.6, side: THREE.DoubleSide });
  const kovarD = kovar.clone();
  kovarD.side = THREE.DoubleSide;
  const env = new THREE.Group();
  env.rotation.z = -Math.PI / 2; // lathe +Y → +X; φ=0 → +Z, φ=-π/2 → +Y, φ=π → -Z
  tube.add(env);
  const WIN = (215 * Math.PI) / 180;
  const PHI_C = -Math.PI + 0.35; // window centred toward -Z, tipped 20° up
  for (const [x0, x1, m, ro] of [
    [-2.08, -1.78, kovarD, 0.96],
    [-1.78, -1.46, ceramic, 0.95],
    [-1.46, -1.36, kovarD, 0.97],
    [-1.36, -1.28, ceramic, 0.95],
    [-1.28, -1.18, kovarD, 0.97],
    [-1.18, -0.9, ceramic, 0.95],
    [-0.9, -0.36, kovarD, 0.96],
  ]) {
    const prof = [
      [0.9, x0],
      [ro, x0],
      [ro, x1],
      [0.9, x1],
    ];
    env.add(sectorLathe(prof, PHI_C + WIN / 2, TAU - WIN, m, 72));
  }

  // ---- photon → electron events (hits biased toward the camera side) ------
  const K = 7;
  const er = rng(5);
  const events = Array.from({ length: K }, (_, i) => {
    const a = -1.0 + er() * 2.0;
    const rad = 0.42 + er() * 0.26;
    return { t0: (i * 0.143 + er() * 0.05) % 1, y: Math.sin(a) * rad, z: -Math.cos(a) * rad };
  });
  const flow = lightDots(K * 14, 1);
  tube.add(flow.mesh);
  const spots = lightDots(K * 3, 1);
  tube.add(spots.mesh);

  labels.add('cathode', tube, 'Light hits this coating', [X_CATH + 0.02, 0.2, -0.45], 115, 60);
  labels.add('cathode', tube, 'An electron flies off', [X_CATH + 0.1, -0.42, -0.42], -60, 70);
  labels.add('screen', tube, 'Screen glows green', [X_PHOS - 0.01, 0.3, -0.45], 115, 55);
  {
    // on the bright fibre, part-way down its sweep across the camera side
    const a = strandAt(HI_THETA, 0.55, new THREE.Vector3());
    labels.add('screen', tube, 'Fibres twisted half a turn', a.toArray(), -40, 55);
  }

  const st = { mode: 'none' };
  const _p = new THREE.Vector3();
  const DX = new THREE.Vector3(1, 0, 0);

  function set({ mode = 'none' } = {}) {
    st.mode = mode;
    mcpGlow.visible = mode === 'cascade';
  }

  // the MCP face spot (tube-group space) for the insert's zoom lines
  const mcpSpotLocal = new THREE.Vector3((X_MCP_IN + X_MCP_OUT) / 2, TUBE_C_Y + R * 0.9, -0.12);

  function phase(u) {
    flow.begin();
    spots.begin();
    let cathGlow = 0;
    let phosGlow = 0;
    const screen = st.mode === 'screen';
    for (const ev of events) {
      const f = (u - ev.t0 + 1) % 1;
      // a: photon 0-0.1 travelling in from the scene side
      if (f < 0.1) {
        for (let k = 0; k < 4; k++) {
          const x = -2.9 + (X_CATH + 2.9) * (f / 0.1) - k * 0.07;
          if (x < -2.9) break;
          _p.set(x, ev.y, ev.z);
          flow.push(_p, 0.13 - k * 0.02, 0.04 - k * 0.007, COL.light, 1.8 * (1 - k * 0.22), DX);
        }
      }
      const cf = clamp01(1 - Math.abs(f - 0.1) / 0.04);
      if (cf > 0) {
        _p.set(X_CATH + 0.03, ev.y, ev.z);
        spots.push(_p, 0.012, 0.07 * cf + 0.01, COL.light, 2.0 * cf);
        cathGlow = Math.max(cathGlow, cf);
      }
      // b: one electron 0.1-0.2 across the gap to the MCP
      if (f >= 0.1 && f < 0.2) {
        for (let k = 0; k < 3; k++) {
          const x = X_CATH + 0.03 + (X_MCP_IN - X_CATH - 0.03) * ((f - 0.1) / 0.1) - k * 0.05;
          if (x < X_CATH + 0.03) break;
          _p.set(x, ev.y, ev.z);
          flow.push(_p, 0.09 - k * 0.02, 0.09 - k * 0.02, 0xffa820, 1.0 * (1 - k * 0.3));
        }
      }
      // c: inside the plate (hidden); d: cloud 0.2-0.28
      if (f >= 0.2 && f < 0.28) {
        const g = (f - 0.2) / 0.08;
        for (let j = 0; j < 9; j++) {
          const a = j * 2.4 + ev.t0 * 10;
          const sp = 0.02 + 0.09 * g;
          _p.set(X_MCP_OUT + 0.02 + (X_PHOS - X_MCP_OUT - 0.02) * g + 0.03 * Math.sin(j * 1.7), ev.y + Math.cos(a) * sp, ev.z + Math.sin(a) * sp);
          flow.push(_p, 0.036, 0.036, COL.electron, 2.8);
        }
      }
      // e: phosphor flash
      const pf = f >= 0.27 ? clamp01(1 - (f - 0.28) / 0.14) * win(f, 0.27, 0.285) : 0;
      if (pf > 0) {
        _p.set(X_PHOS - 0.01, ev.y, ev.z);
        spots.push(_p, 0.012, 0.08 * pf + 0.02, COL.image, 2.8 * pf);
        phosGlow = Math.max(phosGlow, pf);
      }
      // f: green light rides the twister 0.28-0.38, turning half a turn
      if (f >= 0.28 && f < 0.38) {
        const g = (f - 0.28) / 0.1;
        const a0 = Math.atan2(ev.z, ev.y);
        const rad = Math.hypot(ev.y, ev.z);
        const a = a0 - Math.PI * g;
        _p.set(X_PHOS + (X_OUT - X_PHOS) * g, Math.cos(a) * rad, Math.sin(a) * rad);
        flow.push(_p, 0.036, 0.036, COL.image, 2.5);
      }
      const of = f >= 0.375 ? clamp01(1 - (f - 0.38) / 0.12) * win(f, 0.375, 0.385) : 0;
      if (of > 0) {
        _p.set(X_OUT + 0.01, -ev.y, -ev.z);
        spots.push(_p, 0.012, 0.07 * of + 0.02, COL.image, 2.8 * of);
      }
    }
    flow.end();
    spots.end();
    cathMat.emissiveIntensity = 0.12 + 0.45 * cathGlow;
    // the picture builds up on the screen in the screen step
    phosMat.emissiveIntensity = screen ? 0.75 + 0.15 * phosGlow : 0.06;
    outMat.emissiveIntensity = 0.1 + 0.04 * phosGlow;
    hiMat.emissiveIntensity = 0.7 + 0.5 * Math.sin(TAU * u) ** 2;
  }

  return { group, tube, set, phase, mcpSpotLocal };
}

// =========================================================================
// ONE MICROCHANNEL, enlarged — floats above the tube. Channel axis along
// world +X (electrons travel left → right on screen), open toward +Z.
// =========================================================================
function textTex(text, color, cw = 256) {
  return canvasTex(cw, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.font = '700 76px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, w / 2, h / 2 + 4);
  });
}

function buildChannel(labels) {
  const ins = new THREE.Group();
  ins.position.set(-0.55, 5.55, 0.85);
  const CH_R = 0.2;
  const CH_L = 2.4;
  const TILT = (8 * Math.PI) / 180;
  const kovar = new THREE.MeshPhysicalMaterial({ color: 0xa6a9ab, metalness: 0.8, roughness: 0.38 });
  const leadGlass = new THREE.MeshPhysicalMaterial({ color: 0x4a3f38, roughness: 0.3, metalness: 0.1, side: THREE.DoubleSide, transparent: true, opacity: 0.5, depthWrite: false });
  const chans = new THREE.Group();
  chans.rotation.z = TILT;
  ins.add(chans);
  const sideGlass = leadGlass.clone();
  sideGlass.opacity = 0.07;
  for (const dy of [-0.52, 0, 0.52]) {
    const geo = new THREE.CylinderGeometry(CH_R, CH_R, CH_L, 40, 1, true, Math.PI / 2, Math.PI);
    const m = new THREE.Mesh(geo, dy === 0 ? leadGlass : sideGlass);
    m.rotation.z = -Math.PI / 2;
    m.position.y = dy;
    chans.add(m);
    for (const sx of dy === 0 ? [-CH_L / 2, CH_L / 2] : []) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(CH_R, 0.018, 8, 40, Math.PI), kovar);
      rim.rotation.set(0, -Math.PI / 2, Math.PI / 2);
      rim.position.set(sx, dy, 0);
      chans.add(rim);
    }
  }
  const slabMat = new THREE.MeshPhysicalMaterial({ color: 0x2a2420, roughness: 0.5, metalness: 0.1 });
  const back = beveledBox(CH_L, 0.62, 0.04, slabMat, 0.01);
  back.position.z = -CH_R - 0.03;
  chans.add(back);
  const STRIKES = 6;
  const strikes = [];
  for (let k = 0; k < STRIKES; k++) {
    const s = -CH_L / 2 + 0.25 + k * 0.38;
    const side = k % 2 === 0 ? -1 : 1;
    strikes.push(new THREE.Vector3(s, side * (CH_R - 0.02), -0.04));
  }
  const entryCh = strikes[0].clone().addScaledVector(new THREE.Vector3(Math.cos(-TILT), Math.sin(-TILT), 0), -1.1);
  const exitX = CH_L / 2 + 0.35;
  const flashes = lightDots(STRIKES, 1);
  chans.add(flashes.mesh);
  const cascade = lightDots(140, 1);
  chans.add(cascade.mesh);
  const r = rng(11);
  const jit = Array.from({ length: 140 }, () => [r() - 0.5, r() - 0.5, r() - 0.5]);
  // running count above the channel: 1, then 2, 4, 8 ... 64 after each hit
  const counts = [];
  for (let k = 0; k < STRIKES; k++) {
    const mat = new THREE.MeshBasicMaterial({ map: textTex(String(2 ** (k + 1)), '#ffc24a'), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), mat);
    m.position.set(strikes[k].x + 0.12, CH_R + 0.62, 0.02);
    m.rotation.z = -TILT;
    m.userData.noOcclude = true;
    chans.add(m);
    counts.push(mat);
  }
  const one = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 0.25),
    new THREE.MeshBasicMaterial({ map: textTex('1', '#ffc24a'), transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }),
  );
  one.position.set(strikes[0].x - 0.3, CH_R + 0.62, 0.02);
  one.rotation.z = -TILT;
  one.userData.noOcclude = true;
  chans.add(one);

  // after the last drawn hit: "...1,000" (a real channel keeps going)
  const thouMat = new THREE.MeshBasicMaterial({ map: textTex('…1,000', '#ffc24a', 512), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const thou = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.225), thouMat);
  thou.position.set(exitX + 0.3, CH_R + 0.62, 0.02);
  thou.rotation.z = -TILT;
  thou.userData.noOcclude = true;
  chans.add(thou);

  labels.add('cascade', chans, '1 electron in', [-CH_L / 2 - 0.1, -0.12, -0.04], -80, 60);
  labels.add('cascade', chans, 'Every hit knocks out more', [strikes[3].x, strikes[3].y - 0.4, -0.1], -75, 45);

  const _p = new THREE.Vector3();
  const _q = new THREE.Vector3();
  function phase(u) {
    cascade.begin();
    flashes.begin();
    if (u >= 0.025 && u < 0.105) {
      _p.copy(entryCh).lerp(strikes[0], (u - 0.025) / 0.08);
      cascade.push(_p, 0.045, 0.045, COL.electron, 2.4);
    }
    let idx = 0;
    for (let k = 0; k < STRIKES; k++) {
      const t0 = 0.105 + 0.11 * k;
      const g = (u - t0) / 0.11;
      const fl = clamp01(1 - Math.abs(u - t0) / 0.035);
      flashes.push(strikes[k], 0.03 + 0.06 * fl, 0.03 + 0.06 * fl, 0xffe08a, 1.8 * fl);
      counts[k].opacity = 0.9 * win(u, t0 - 0.005, t0 + 0.02) * (1 - win(u, 0.93, 0.99));
      if (g < 0 || g >= 1) continue;
      const n = Math.min(64, 2 ** (k + 1));
      const from = strikes[k];
      const last = k === STRIKES - 1;
      for (let j = 0; j < n; j++) {
        const jj = jit[idx++ % jit.length];
        const spread = 0.06 + 0.05 * k;
        if (last) {
          _q.set(exitX, 0.36 * jj[0], 0.3 * jj[2]);
        } else {
          _q.copy(strikes[k + 1]);
          _q.z += 0.24 * jj[2];
          _q.x += spread * 2 * jj[0];
        }
        _p.copy(from).lerp(_q, g);
        _p.y *= 1 - 0.35 * Math.sin(Math.PI * g);
        _p.y += 0.08 * jj[1];
        cascade.push(_p, 0.034, 0.034, COL.electron, 0.8);
      }
    }
    if (u >= 0.765 && u < 0.93) {
      const g = (u - 0.765) / 0.165;
      for (let j = 0; j < 64; j++) {
        const jj = jit[j];
        _p.set(exitX + 0.15 * g + 0.2 * jj[1], 0.36 * jj[0] * (1 + 0.4 * g), 0.3 * jj[2]);
        cascade.push(_p, 0.034, 0.034, COL.electron, 0.8 * (1 - g));
      }
    }
    thouMat.opacity = 0.9 * win(u, 0.76, 0.79) * (1 - win(u, 0.93, 0.99));
    cascade.end();
    flashes.end();
  }
  // bottom corners of the back slab (zoom-line targets), in insert space
  const corners = [-1, 1].map((ex) => new THREE.Vector3(ex * (CH_L / 2), -0.31, -CH_R).applyAxisAngle(Z_AXIS, TILT));
  return { group: ins, phase, corners };
}

// =========================================================================
export function buildNightVision({ scene }) {
  const root = new THREE.Group();
  scene.add(root);
  const plinth = studioPlinth({ w: 3.4, d: 3.1, h: PLINTH_H, color: 0x17181b });
  root.add(plinth);

  const labels = calloutSets(['eye', 'amplify', 'cathode', 'cascade', 'screen', 'heat', 'fusion']);
  const diorama = buildDiorama();
  const goggle = buildGoggle(labels);
  const tube = buildTube(labels);
  const channel = buildChannel(labels);
  const viewer = buildViewer(labels);
  root.add(diorama.group, goggle.group, tube.group, channel.group, viewer.group);

  // zoom ladder: pod's tube → enlarged tube (camera side, -X)
  const ladder = new THREE.Group();
  root.add(ladder);
  const ladTop = TUBE_POS.y + TUBE_C_Y - 0.9;
  for (const [zs, zb] of [
    [0.34, 1.53],
    [-0.24, -1.45],
  ]) {
    ladder.add(glowLine([[CX - 0.2, Y0 + 0.24, zs], [CX - 0.12, ladTop, zb]], 0.005, 0xffffff, 0.22));
  }
  labels.add('cathode', ladder, 'Same tube, enlarged', [CX - 0.16, (Y0 + 0.24 + ladTop) / 2, (0.34 + 1.53) / 2], 30, 50);
  // tube MCP → channel insert
  const chanZoom = new THREE.Group();
  root.add(chanZoom);
  {
    tube.group.updateMatrixWorld(true);
    const spot = tube.mcpSpotLocal.clone().applyMatrix4(tube.group.matrixWorld);
    for (const c of channel.corners) {
      const tgt = c.clone().add(channel.group.position);
      chanZoom.add(glowLine([spot.toArray(), tgt.toArray()], 0.005, 0xffffff, 0.2));
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.08, 32), additive(0xffffff, 0.6));
    ring.position.copy(spot);
    ring.lookAt(spot.clone().add(new THREE.Vector3(-1, 0.4, 0.3)));
    ring.userData.noOcclude = true;
    chanZoom.add(ring);
  }

  // the eyepiece → viewer link (rebuilt when the viewer moves)
  const link = new THREE.Group();
  root.add(link);

  skipTransparentInPrepass(root);

  // The view disc always faces whatever camera is rendering (desktop fly-tos,
  // free orbit, and the portrait export cameras alike). scene.onBeforeRender
  // runs after the scene's matrix update, so refresh the disc's own matrices.
  {
    const prev = scene.onBeforeRender;
    scene.onBeforeRender = function (renderer, sc, camera, ...rest) {
      prev.call(this, renderer, sc, camera, ...rest);
      if (!viewer.group.visible || !camera || !camera.isPerspectiveCamera || root.parent !== scene) return;
      viewer.group.quaternion.copy(camera.quaternion);
      viewer.group.updateMatrixWorld(true);
    };
  }

  const dots = lightDots(520);
  root.add(dots.mesh);

  // ---- flow paths (world) --------------------------------------------------
  const P = goggle.pts;
  // light: scene → objective → (inverted) onto the photocathode
  const lightPaths = diorama.lightSrc.map((s, i) => {
    const o = [
      [0.18, 0.1],
      [-0.15, 0.16],
      [0.05, -0.2],
      [-0.2, -0.05],
      [0.12, -0.12],
      [-0.05, 0.2],
    ][i % 6];
    const lp = P.lens.clone().add(new THREE.Vector3(o[0], o[1], 0));
    const img = new THREE.Vector3(CX - 0.09 * (s.x - CX), Y0 - 0.12 * (s.y - Y0) - 0.03, P.cathodeZ + 0.01);
    return polyline([s, lp, img]);
  });
  // heat: scene → germanium lens → sensor; and the same heat stopped by glass
  const heatPaths = diorama.heatSrc.map((s, i) => {
    const o = [-0.1, 0.06, -0.03, 0.1][i];
    const gp = P.ge.clone().add(new THREE.Vector3(o, o * 0.6, 0));
    const ip = new THREE.Vector3(-o * 0.4, TY - o * 0.3, P.arrayZ);
    return polyline([s, gp, ip]);
  });
  const blockedPaths = diorama.heatSrc.slice(0, 3).map((s, i) => {
    const o = [0.14, -0.1, 0.02][i];
    return polyline([s, P.sealedLens.clone().add(new THREE.Vector3(o, -o * 0.8, 0))]);
  });
  let greenPaths = [];
  let thermPaths = [];

  const st = { mode: 'eye', tubeView: false, insert: false, link: 'none' };
  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();

  function buildLinks(discPos) {
    link.clear();
    greenPaths = [];
    thermPaths = [];
    if (!discPos || st.link === 'none') return;
    const d = new THREE.Vector3().fromArray(discPos);
    if (st.link === 'green' || st.link === 'both') {
      const eye = new THREE.Vector3(CX, Y0, P.eyeZ);
      link.add(glowLine([eye.toArray(), d.toArray()], 0.006, COL.image, 0.25));
      greenPaths = [
        [0.12, 0.1],
        [-0.1, 0.14],
        [0.06, -0.13],
        [-0.14, -0.06],
        [0.0, 0.02],
      ].map(([x, y]) =>
        polyline([
          new THREE.Vector3(CX + x, Y0 + y, P.outZ),
          new THREE.Vector3(CX + x * 0.6, Y0 + y * 0.6, P.eyeZ),
          d.clone().add(new THREE.Vector3(x * 2.5, y * 2.5, 0)),
        ]),
      );
    }
    if (st.link === 'heat' || st.link === 'both') {
      link.add(glowLine([P.thermBack.toArray(), d.toArray()], 0.006, COL.heat, 0.25));
      thermPaths = [
        [0.05, 0.04],
        [-0.06, -0.02],
        [0.0, -0.07],
      ].map(([x, y]) => polyline([P.thermBack.clone().add(new THREE.Vector3(x, y, 0)), d.clone().add(new THREE.Vector3(x * 4, y * 4, 0))]));
    }
    link.traverse((o) => {
      if (o.isMesh) o.userData.noOcclude = true;
    });
  }

  let u = 0;
  const handles = {
    group: root,
    parts: { goggle: goggle.parts, tube: tube.tube, channel: channel.group, viewer: viewer.group, diorama: diorama.group },
    setLabels: labels.setLabels,
    // pin EVERYTHING a step depends on (pre-flight #4)
    set({
      mode = 'eye',
      podReveal = 0,
      thermReveal = 0,
      tubeView = false,
      insert = false,
      sway = 0,
      heat = 0,
      disc = null,
      look = null,
      img = 'eye',
      link: lk = 'none',
    } = {}) {
      Object.assign(st, { mode, tubeView, insert, link: lk });
      goggle.set({ podReveal, thermReveal, tubeHi: tubeView, sway });
      diorama.set({ heat });
      showSet(tube.group, tubeView);
      showSet(ladder, tubeView);
      tube.set({ mode });
      showSet(channel.group, insert);
      showSet(chanZoom, insert);
      viewer.set({ show: !!disc, pos: disc, look, img });
      buildLinks(disc);
      showSet(link, !!disc && lk !== 'none');
      handles.setPhase(u);
    },
    setPhase(tt) {
      u = ((tt % 1) + 1) % 1;
      const m = st.mode;
      goggle.phase(u, { shutter: m === 'heat', heatImg: m === 'heat' || m === 'fusion' ? 1 : 0 });
      viewer.phase(u);
      if (st.tubeView) tube.phase(u);
      if (st.insert) channel.phase(u);

      dots.begin();
      const light = m === 'amplify' || m === 'fusion';
      const heat = m === 'heat' || m === 'fusion';
      if (light) {
        // sparse photons in…
        lightPaths.forEach((pl, i) => {
          for (let j = 0; j < (m === 'amplify' ? 2 : 1); j++) {
            const f = (u * (j + 1) + i * 0.173 + j * 0.41) % 1;
            if (f > 0.97) continue;
            pl.at(f, _p, _t);
            dots.push(_p, 0.075, 0.016, COL.light, 1.7, _t);
          }
        });
      }
      // …many out: the brightened picture streams to the eye
      greenPaths.forEach((pl, i) => {
        for (let j = 0; j < 6; j++) {
          const f = (u * 3 + i * 0.137 + j * 0.163) % 1;
          pl.at(f, _p, _t);
          dots.push(_p, 0.05, 0.016, COL.image, 2.0, _t);
        }
      });
      thermPaths.forEach((pl, i) => {
        for (let j = 0; j < 4; j++) {
          const f = (u * 3 + i * 0.29 + j * 0.21) % 1;
          pl.at(f, _p, _t);
          dots.push(_p, 0.05, 0.016, COL.heat, 1.8, _t);
        }
      });
      if (heat) {
        heatPaths.forEach((pl, i) => {
          for (let j = 0; j < 4; j++) {
            const f = (u * 2 + i * 0.23 + j * 0.27) % 1;
            pl.at(f, _p, _t);
            _p.y += 0.035 * Math.sin(f * 50 + i);
            dots.push(_p, 0.08, 0.015, COL.heat, 2.0 * (1 - win(f, 0.94, 1)), _t);
          }
        });
        // heat shimmer rising off the hot hood
        for (let i = 0; i < 10; i++) {
          const f = (u * 2 + i * 0.113) % 1;
          const hx = diorama.hood.x - 0.18 + (i % 5) * 0.09;
          _p.set(hx + 0.03 * Math.sin(f * 14 + i), diorama.hood.y + 0.05 + f * 0.55, diorama.hood.z - 0.12 + (i % 3) * 0.12);
          dots.push(_p, 0.05, 0.016, COL.heat, 1.6 * Math.sin(Math.PI * f), _t.set(0, 1, 0));
        }
      }
      if (m === 'heat') {
        blockedPaths.forEach((pl, i) => {
          for (let j = 0; j < 3; j++) {
            const f = (u * 2 + i * 0.31 + j * 0.37) % 1;
            pl.at(f, _p, _t);
            _p.y += 0.035 * Math.sin(f * 50 + i);
            dots.push(_p, 0.08, 0.015, COL.heat, 2.0 * (1 - win(f, 0.88, 1)), _t);
          }
        });
      }
      dots.end();
    },
  };
  handles.set({});
  return handles;
}
