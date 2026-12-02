import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { materials } from '../../framework/parts.js';
import { lathe } from '../../framework/geometry.js';
import { calloutSets } from '../../framework/callouts.js';
import { clamp01, smooth, TAU } from '../../framework/motion.js';

// A dual-fisheye 360 camera on a selfie stick, plus the three things software
// does with its pictures: map each fisheye circle onto half a sphere, sew the
// halves along one seam, and unroll the sphere into a flat 2:1 frame.
//
// Proportions come from one scale, 1.3 units = the 123.6 mm body height of an
// Insta360 X4 (46 x 26.3 mm body, 37.6 mm deep over the lenses, 1/2" sensors):
//   body H:W:D = 2.69 : 1 : 0.57, lens axis 100 mm above the body's base.
// The front domes protrude ~9 mm rather than the real ~5.6 mm so the extreme
// 97.5° rays clear the bezel visibly — the one disclosed exaggeration.
//
// Frames: `rig` turns on the plinth (spin), `cam` is the lens-centre frame
// (origin on the lens axis halfway between the two lenses, lens A looks +z,
// lens B looks -z). `world` holds the stitching scene, centred on the same
// point but NOT turning — every step that shows it pins spin = 0.
//
// The stitch geometry (steps 4-5) is literal. Each lens keeps only its own
// half of the world (directions on its side of the seam plane z = 0). Lens A's
// entrance pupil sits at z = +PUPIL, so every ray it keeps travels at z >=
// +PUPIL; lens B's at z <= -PUPIL. The slab |z| < PUPIL is therefore never in
// the stitched picture: a hairline at a distance, a missing strip up close,
// and the hiding place of anything thinner than the lens spacing lined up
// with the seam — a selfie stick.
//
// The unwrap (step 6) is one mesh per lens on a longitude/latitude grid, so the
// same vertices, carrying the same texels, pass through all four states:
//   u=0 fisheye disc  (equidistant fisheye: radius ∝ angle off the lens axis)
//   u=1 sphere        (each vertex at its own viewing direction)
//   u=2 cylinder      (equirect: height ∝ latitude)
//   u=3 flat frame    (the cylinder unrolled about its back meridian)
// Seen from outside, a sphere shows the mirror image of what the camera saw, so
// the viewer looks at the INSIDE of the back wall (front faces point inward,
// verified by construction in the winding check) and the unroll keeps that
// back meridian fixed — every state reads un-mirrored.

const MM = 1.3 / 123.6; // world units per millimetre
const PLINTH_H = 0; // no plinth: the tripod stands on the studio floor
const BODY_W = 46 * MM; // 0.484
const BODY_H = 123.6 * MM; // 1.3
const BODY_D = 26.3 * MM; // 0.277
const FACE_Z = BODY_D / 2;
const BODY_Y0 = 1.25; // body base, world y
const LENS_Y = BODY_Y0 + 100 * MM; // lens axis, world y
const BODY_CY = BODY_Y0 + BODY_H / 2 - LENS_Y; // body centre, cam frame
const BODY_BOT = BODY_Y0 - LENS_Y; // body base, cam frame
// front element: a wide, shallow dome whose glass fills ~0.88 of its ring (as
// on the real camera), apex 9 mm proud of the face. Sphere radius from the
// sagitta: glass radius 0.182 at the bezel lip (z ≈ 0.147) up to the apex.
const DOME_APEX = 0.235;
const DOME_R = 0.2325;
const DOME_C = DOME_APEX - DOME_R; // sphere centre on the axis
const DOME_CAP = Math.asin(0.182 / DOME_R); // rim tucked under the bezel lip
const PUPIL = 0.18; // entrance pupil: chief rays aim here; half the lens spacing
const FOV = THREE.MathUtils.degToRad(97.5); // half of the ~195° each lens sees
const APER_Z = 0.085;
const SENSOR_Z = 0.031;
const SENSOR_W = 6.4 * MM; // 1/2-inch sensor, 6.4 x 4.8 mm
const SENSOR_H = 4.8 * MM;
const CIRCLE_R = SENSOR_H / 2; // the image circle fills the short side
const STICK_BOT = 0.62; // tripod collar, world y
const DOME_RD = 2.0; // radius of the drawn fields of view
const SLAB_TOP = 2.2; // the drawn slab band fades out above the ball
const BALL_R = 0.5;
const BALL_Y = 1.0; // step 4's ball bobs above the camera, on the seam
const R_SPHERE = 1.25;
const R_CYL = 0.78; // flat frame = 2πR x πR = 4.9 x 2.45
const FLAT_BACK = 0.35; // the unrolled frame slides back behind the camera

const LENS_A_COL = 0x47d7ff;
const LENS_B_COL = 0xff5ea8;
const DROP_COL = 0xff3b30;
const DROP_HOT = 0xffd2c4; // step 5's dropped rays: near-white so they read on the orange slab
const SLAB_COL = 0xff9a3c;
const RAY_COL = { 0: 0xffe14d, 30: 0x8cff6a, 60: 0x3fd2ff, 90: 0x9a86ff, 97.5: 0xff5ea8 };
const RAY_ANGLES = [-90, -60, -30, 0, 30, 60, 90, 97.5]; // + = arriving from above
const RAY_OUT = 0.28;

const _yAxis = new THREE.Vector3(0, 1, 0);

// Thin straight cylinder between two points (rays, frustum edges).
function segment(a, b, r, mat) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8, 1, true), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(_yAxis, b.clone().sub(a).normalize());
  return m;
}

// Arc-length sampler along a polyline, for light packets riding a ray.
function polyline(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const total = cum.at(-1);
  return (t, out) => {
    const d = t * total;
    let i = 1;
    while (i < pts.length - 1 && cum[i] < d) i++;
    const f = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return out.copy(pts[i - 1]).lerp(pts[i], f);
  };
}

// Show/hide a group AND keep its meshes out of the label occluder pass while
// hidden (label-layout checks each mesh's own .visible, never its ancestors').
function setShown(obj, on) {
  obj.visible = on;
  obj.traverse((o) => {
    if (o.isMesh) o.userData.noOcclude = !on || !!o.userData.alwaysClear;
  });
}

function clearOf(obj) {
  obj.traverse((o) => {
    if (o.isMesh) o.userData.alwaysClear = o.userData.noOcclude = true;
  });
  return obj;
}

// --- the scene the camera records: one equirectangular painting ------------
// u = longitude/2π + 0.5 with longitude 0 at the camera's -x side (the back
// seam), lens A's centre (+z) at u = 0.25 and lens B's (-z) at u = 0.75.
// Everything is drawn in angle space, so it wraps seamlessly at u = 0/1: the
// ridge lines use whole sine cycles, the plaza is 24 columns of 15°, and
// anything crossing the edge is drawn again one width over.
function panoramaCanvas() {
  const W = 2048;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const yOf = (latDeg) => (0.5 - latDeg / 180) * H;
  const xOf = (lam) => (lam / TAU + 0.5) * W;

  const sky = g.createLinearGradient(0, 0, 0, H / 2);
  sky.addColorStop(0, '#2c62b4');
  sky.addColorStop(0.45, '#4f92dd');
  sky.addColorStop(0.86, '#a6d6fb');
  sky.addColorStop(1, '#ffe0b8');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H / 2 + 1);

  const sx = xOf(-0.55);
  const sy = yOf(24);
  const sun = g.createRadialGradient(sx, sy, 0, sx, sy, 150);
  sun.addColorStop(0, 'rgba(255,252,236,1)');
  sun.addColorStop(0.12, 'rgba(255,243,196,0.95)');
  sun.addColorStop(0.35, 'rgba(255,214,140,0.32)');
  sun.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = sun;
  g.fillRect(sx - 150, sy - 150, 300, 300);

  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i < 16; i++) {
    const cx = rnd() * W;
    const cy = yOf(26 + rnd() * 36);
    const rx = 50 + rnd() * 110;
    const ry = 12 + rnd() * 14;
    for (const off of [-W, 0, W]) {
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.ellipse(cx + off + (k - 1.5) * rx * 0.45, cy - (k % 2) * ry * 0.5, rx * 0.6, ry, 0, 0, TAU);
        g.fill();
      }
    }
  }

  const hz = yOf(0);
  const ridge = (amp, base, col, ph) => {
    g.beginPath();
    g.moveTo(0, hz);
    for (let x = 0; x <= W; x += 4) {
      const t = x / W;
      const h =
        base +
        amp *
          (0.55 * Math.sin(TAU * 3 * t + ph) +
            0.3 * Math.sin(TAU * 7 * t + ph * 2.1) +
            0.15 * Math.sin(TAU * 17 * t + ph * 0.7));
      g.lineTo(x, hz - h);
    }
    g.lineTo(W, hz);
    g.closePath();
    g.fillStyle = col;
    g.fill();
  };
  ridge(24, 40, '#7392bf', 0.4);
  ridge(18, 20, '#46638f', 2.2);

  // plaza: rings and radial lines around the camera's foot — straight lines
  // in this frame, curves in a fisheye
  for (let row = 0; row < 7; row++) {
    for (let k = 0; k < 24; k++) {
      const x0 = (k / 24) * W;
      const la = -row * 10;
      g.fillStyle = (k + row) % 2 ? '#cdb58c' : '#a7895f';
      g.fillRect(x0, yOf(la), W / 24 + 1, yOf(la - 10) - yOf(la) + 1);
    }
  }
  g.fillStyle = '#5c8b46';
  g.fillRect(0, hz, W, yOf(-3.5) - hz);
  const nad = g.createLinearGradient(0, yOf(-52), 0, H);
  nad.addColorStop(0, 'rgba(108,92,70,0)');
  nad.addColorStop(0.35, 'rgba(108,92,70,1)');
  nad.addColorStop(1, 'rgba(108,92,70,1)');
  g.fillStyle = nad;
  g.fillRect(0, yOf(-52), W, H - yOf(-52));

  // four towers, one centred on each lens and one on each end of the seam
  const tower = (lam, col, dark) => {
    const w = (7 / 360) * W;
    for (const off of [-W, 0, W]) {
      const x = xOf(lam) + off - w / 2;
      g.fillStyle = col;
      g.fillRect(x, yOf(40), w, yOf(-7) - yOf(40));
      g.fillStyle = dark;
      for (let la = 35; la > -2; la -= 6) g.fillRect(x + w * 0.2, yOf(la), w * 0.6, yOf(la - 2.4) - yOf(la));
    }
  };
  tower(-Math.PI / 2, '#ff5a4f', '#9c2d27');
  tower(0, '#ffcf3f', '#9c7612');
  tower(Math.PI / 2, '#2fd3c6', '#13766d');
  tower(Math.PI, '#9b6bff', '#51319c');
  return c;
}

// The camera's own screen: a live 360 preview strip and a REC timer.
function screenCanvas(pano) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 388;
  const g = c.getContext('2d');
  g.fillStyle = '#06080c';
  g.fillRect(0, 0, 256, 388);
  g.drawImage(pano, 0, 0, 2048, 1024, 8, 92, 240, 120);
  g.drawImage(pano, 380, 250, 300, 330, 8, 226, 240, 150);
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 2;
  g.strokeRect(8, 226, 240, 150);
  g.fillStyle = '#ff3b3b';
  g.beginPath();
  g.arc(28, 44, 9, 0, TAU);
  g.fill();
  g.fillStyle = '#e8eaf0';
  g.font = '600 26px "Segoe UI", sans-serif';
  g.fillText('00:12', 46, 53);
  g.font = '700 22px "Segoe UI", sans-serif';
  g.fillText('8K', 204, 52);
  return c;
}

export function buildCamera360({ scene }) {
  const group = new THREE.Group();
  scene.add(group);

  const panoCanvas = panoramaCanvas();
  const panoTex = new THREE.CanvasTexture(panoCanvas);
  panoTex.colorSpace = THREE.SRGBColorSpace;
  panoTex.wrapS = THREE.RepeatWrapping;
  panoTex.anisotropy = 8;

  // --- materials ------------------------------------------------------------
  const bodyMat = materials.polymer(0x1d2026);
  bodyMat.roughness = 0.62;
  const gripMat = materials.polymer(0x2a2e35);
  gripMat.roughness = 0.9;
  gripMat.clearcoat = 0;
  const bezelMat = materials.polymer(0x30343b);
  bezelMat.roughness = 0.42;
  bezelMat.clearcoat = 0.3;
  const trimMat = materials.aluminum(0x9aa1ab);
  trimMat.roughness = 0.55;
  const stickMat = materials.polymer(0x16181c);
  stickMat.roughness = 0.45;
  stickMat.clearcoat = 0;
  const collarMat = materials.polymer(0x3b4048);
  collarMat.roughness = 0.4;
  collarMat.clearcoat = 0;
  const footMat = materials.rubber(0x111215);
  // the tripod gets its own copies: only the stick fades in step 5
  const legMat = stickMat.clone();
  const hubMat = collarMat.clone();
  const domeGlass = materials.opticalGlass({ color: 0xe6eeff, thickness: 0.12, ior: 1.6, coating: 0.4 });
  const domeClear = materials.glass(0xcfe6ff, 0.12);
  const elemGlass = materials.glass(0xbfe2ff, 0.22);
  const ghostMat = new THREE.MeshStandardMaterial({
    color: 0xb4bfd0,
    roughness: 0.4,
    metalness: 0,
    transparent: true,
    opacity: 0.085,
    depthWrite: false,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x07080b, roughness: 0.9, side: THREE.DoubleSide });
  const coatedMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b0d16,
    roughness: 0.08,
    metalness: 0,
    clearcoat: 1,
    iridescence: 1,
    iridescenceIOR: 1.55,
    iridescenceThicknessRange: [260, 640],
  });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.8, side: THREE.DoubleSide });
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x0a2a30, emissive: 0x3fe0ff, emissiveIntensity: 1.2 });

  // --- rig: tripod + stick + camera, turning together -----------------------
  const rig = new THREE.Group();
  group.add(rig);
  const cam = new THREE.Group();
  cam.position.y = LENS_Y;
  rig.add(cam);
  const shell = new THREE.Group(); // exterior skin — ghosts on reveal
  cam.add(shell);
  const trims = []; // metal — hidden on reveal, metal can't be ghosted

  {
    // body: a slab with a near-semicircular top, every edge filleted
    const bev = 0.03;
    const w = BODY_W - 2 * bev;
    const h = BODY_H - 2 * bev;
    const rT = 0.17;
    const rB = 0.05;
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + rB, -h / 2);
    s.lineTo(w / 2 - rB, -h / 2);
    s.absarc(w / 2 - rB, -h / 2 + rB, rB, -Math.PI / 2, 0);
    s.lineTo(w / 2, h / 2 - rT);
    s.absarc(w / 2 - rT, h / 2 - rT, rT, 0, Math.PI / 2);
    s.lineTo(-w / 2 + rT, h / 2);
    s.absarc(-w / 2 + rT, h / 2 - rT, rT, Math.PI / 2, Math.PI);
    s.lineTo(-w / 2, -h / 2 + rB);
    s.absarc(-w / 2 + rB, -h / 2 + rB, rB, Math.PI, Math.PI * 1.5);
    const depth = BODY_D - 2 * bev;
    const geo = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: bev,
      bevelSize: bev,
      bevelSegments: 5,
      curveSegments: 40,
    });
    geo.translate(0, 0, -depth / 2);
    const body = new THREE.Mesh(geo, bodyMat);
    body.position.y = BODY_CY;
    body.castShadow = true;
    body.receiveShadow = true;
    shell.add(body);
  }

  // lens A face: rubber grip panel + status LED
  {
    const grip = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.6, 0.016, 2, 0.007), gripMat);
    grip.position.set(0, -0.63, FACE_Z);
    shell.add(grip);
    const led = new THREE.Mesh(new THREE.CircleGeometry(0.009, 20), ledMat);
    led.position.set(0, -0.262, FACE_Z + 0.001);
    shell.add(led);
  }

  // lens B face: 2.5-inch touchscreen + shutter button
  const screenCv = screenCanvas(panoCanvas);
  const screenTex = new THREE.CanvasTexture(screenCv);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xffffff,
    emissiveMap: screenTex,
    emissiveIntensity: 0.85,
    roughness: 0.12,
    metalness: 0,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.5), screenMat);
  {
    const glassPlate = new THREE.Mesh(
      new RoundedBoxGeometry(0.37, 0.555, 0.01, 2, 0.02),
      new THREE.MeshPhysicalMaterial({ color: 0x050608, roughness: 0.08, metalness: 0, clearcoat: 1 }),
    );
    glassPlate.position.set(0, -0.55, -FACE_Z - 0.002);
    shell.add(glassPlate);
    screen.rotation.y = Math.PI;
    screen.position.set(0, -0.55, -FACE_Z - 0.0075);
    shell.add(screen);
    // shutter + lens buttons under the screen, status LED on the bottom edge
    for (const x of [0.075, -0.075]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.012, 32), bezelMat);
      b.rotation.x = Math.PI / 2;
      b.position.set(x, -0.925, -FACE_Z - 0.004);
      shell.add(b);
    }
    const statusLed = new THREE.Mesh(new THREE.CircleGeometry(0.01, 20), ledMat);
    statusLed.rotation.y = Math.PI;
    statusLed.position.set(0, -1.005, -FACE_Z - 0.001);
    shell.add(statusLed);
    // power + quick buttons, both on the screen side's right-hand edge
    const pwr = new THREE.Mesh(new RoundedBoxGeometry(0.018, 0.12, 0.07, 2, 0.006), bezelMat);
    pwr.position.set(-BODY_W / 2 - 0.004, -0.1, 0);
    shell.add(pwr);
    const q = new THREE.Mesh(new RoundedBoxGeometry(0.018, 0.08, 0.07, 2, 0.006), bezelMat);
    q.position.set(-BODY_W / 2 - 0.004, -0.28, 0);
    shell.add(q);
    // 1/4"-20 socket boss underneath, where the stick threads in
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.066, 0.02, 32), bezelMat);
    boss.position.set(0, BODY_BOT - 0.006, 0);
    shell.add(boss);
  }

  // --- the two lenses ---------------------------------------------------------
  // Built for lens A along +z, then turned half a turn about y for lens B.
  const lensParts = [];
  for (const s of [1, -1]) {
    const lg = new THREE.Group();
    if (s < 0) lg.rotation.y = Math.PI;
    cam.add(lg);

    // thin seat ring: the glass, not the bezel, owns the lens face
    const bez = lathe(
      [
        [0.174, 0],
        [0.2, 0],
        [0.204, 0.005],
        [0.2025, 0.0095],
        [0.193, 0.0125],
        [0.181, 0.0125],
        [0.1765, 0.0095],
      ],
      bezelMat,
      96,
    );
    bez.rotation.x = Math.PI / 2;
    bez.position.z = FACE_Z - 0.002;
    lg.add(bez);

    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.1975, 0.0042, 10, 120), trimMat);
    trim.position.z = FACE_Z + 0.0085;
    lg.add(trim);
    trims.push(trim);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_R, 96, 32, 0, TAU, 0, DOME_CAP), domeGlass);
    dome.rotation.x = Math.PI / 2;
    dome.position.z = DOME_C;
    lg.add(dome);

    // what you see through the closed dome: a black well and a coated
    // inner element throwing violet-green reflections
    const throat = new THREE.Group();
    const well = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 48, 1, true), darkMat);
    well.rotation.x = Math.PI / 2;
    well.position.z = 0.1;
    throat.add(well);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.17, 48), darkMat);
    floor.position.z = 0.05;
    throat.add(floor);
    const coated = new THREE.Mesh(new THREE.SphereGeometry(0.12, 48, 20, 0, TAU, 0, 0.9), coatedMat);
    coated.rotation.x = Math.PI / 2;
    coated.position.z = 0.03;
    throat.add(coated);
    lg.add(throat);

    // colour key for steps 3-5: lens A cyan, lens B pink
    const glow = new THREE.Mesh(
      new THREE.TorusGeometry(0.212, 0.0065, 8, 120),
      new THREE.MeshBasicMaterial({ color: s > 0 ? LENS_A_COL : LENS_B_COL }),
    );
    glow.position.z = FACE_Z + 0.003;
    glow.userData.alwaysClear = true;
    lg.add(glow);

    // cutaway internals: meniscus, inner group, stop, rear group, sensor
    const intern = new THREE.Group();
    lg.add(intern);
    const el2 = new THREE.Mesh(new THREE.SphereGeometry(0.088, 48, 20, 0, TAU, 0, 1.05), elemGlass);
    el2.rotation.x = Math.PI / 2;
    el2.position.z = 0.072;
    intern.add(el2);
    const biconvex = (r, t) =>
      lathe(
        [
          [0.0001, -t],
          [r * 0.7, -t * 0.62],
          [r, -t * 0.12],
          [r, t * 0.12],
          [r * 0.7, t * 0.62],
          [0.0001, t],
        ],
        elemGlass,
        48,
      );
    const el3 = biconvex(0.052, 0.012);
    el3.rotation.x = Math.PI / 2;
    el3.position.z = 0.112;
    el3.castShadow = false;
    intern.add(el3);
    const stop = new THREE.Mesh(new THREE.RingGeometry(0.011, 0.056, 48), darkMat);
    stop.position.z = APER_Z;
    intern.add(stop);
    const rear = biconvex(0.04, 0.01);
    rear.rotation.x = Math.PI / 2;
    rear.position.z = 0.058;
    rear.castShadow = false;
    intern.add(rear);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.135, 40, 1, true, 0, Math.PI), barrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 0.1;
    intern.add(barrel);
    const pkg = new THREE.Mesh(
      new THREE.BoxGeometry(SENSOR_W + 0.026, SENSOR_H + 0.026, 0.01),
      new THREE.MeshStandardMaterial({ color: 0x2c2823, roughness: 0.6 }),
    );
    pkg.position.z = SENSOR_Z - 0.0055;
    intern.add(pkg);
    const die = new THREE.Mesh(
      new THREE.PlaneGeometry(SENSOR_W, SENSOR_H),
      new THREE.MeshStandardMaterial({
        color: 0x191338,
        emissive: 0x2a1c6a,
        emissiveIntensity: 0.7,
        roughness: 0.22,
        metalness: 0.3,
      }),
    );
    die.position.z = SENSOR_Z;
    intern.add(die);
    const circle = new THREE.Mesh(
      new THREE.TorusGeometry(CIRCLE_R, 0.0011, 6, 64),
      new THREE.MeshBasicMaterial({ color: 0xdfe8ff }),
    );
    circle.position.z = SENSOR_Z + 0.0008;
    intern.add(circle);

    lensParts.push({ group: lg, bez, dome, throat, intern, el3, die, glow });
  }

  // main board + battery between the sensors (cutaway only)
  const core = new THREE.Group();
  cam.add(core);
  {
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.66, 0.012),
      new THREE.MeshStandardMaterial({ color: 0x0f4a2c, roughness: 0.55 }),
    );
    board.position.y = -0.24;
    core.add(board);
    const chipMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.4 });
    for (const [x, y, w, h] of [
      [-0.07, -0.22, 0.12, 0.12],
      [0.1, -0.3, 0.08, 0.06],
      [0.08, -0.44, 0.1, 0.07],
    ]) {
      for (const zs of [1, -1]) {
        const chip = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), chipMat);
        chip.position.set(x, y, zs * 0.012);
        core.add(chip);
      }
    }
    const batt = new THREE.Mesh(
      new RoundedBoxGeometry(0.4, 0.36, 0.2, 2, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x3a3d44, roughness: 0.5 }),
    );
    batt.position.y = -0.8;
    core.add(batt);
  }

  // --- stick + tripod (world coordinates inside the turning rig) -------------
  const stick = new THREE.Group();
  rig.add(stick);
  {
    const secs = [
      [STICK_BOT, 0.86, 0.05],
      [0.86, 1.05, 0.044],
      [1.05, BODY_Y0 - 0.04, 0.038],
    ];
    for (const [y0, y1, r] of secs) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, y1 - y0, 28), stickMat);
      m.position.y = (y0 + y1) / 2;
      m.castShadow = true;
      stick.add(m);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.008, r + 0.008, 0.035, 28), collarMat);
      col.position.y = y1 - 0.012;
      stick.add(col);
    }
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.045, 0.04, 28), collarMat);
    head.position.y = BODY_Y0 - 0.02;
    stick.add(head);
  }
  const tripod = new THREE.Group();
  rig.add(tripod);
  {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.07, 0.07, 28), hubMat);
    hub.position.y = STICK_BOT;
    tripod.add(hub);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      const top = new THREE.Vector3(Math.cos(a) * 0.05, STICK_BOT - 0.02, Math.sin(a) * 0.05);
      const foot = new THREE.Vector3(Math.cos(a) * 0.3, PLINTH_H + 0.018, Math.sin(a) * 0.3);
      const leg = segment(top, foot, 0.016, legMat);
      leg.castShadow = true;
      tripod.add(leg);
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 10), footMat);
      f.position.copy(foot);
      f.position.y = PLINTH_H + 0.016;
      tripod.add(f);
    }
  }

  // --- step 2: light paths through lens A --------------------------------------
  const rays = new THREE.Group();
  cam.add(rays);
  const rayPaths = [];
  const packets = [];
  {
    const pupil = new THREE.Vector3(0, 0, PUPIL);
    const dc = new THREE.Vector3(0, 0, DOME_C);
    const m = new THREE.Vector3(0, 0, APER_Z);
    for (const deg of RAY_ANGLES) {
      const a = THREE.MathUtils.degToRad(deg);
      const d = new THREE.Vector3(0, Math.sin(a), Math.cos(a));
      // where the chief ray aimed at the pupil meets the front dome
      const pc = pupil.clone().sub(dc);
      const b = pc.dot(d);
      const sHit = -b + Math.sqrt(b * b - (pc.lengthSq() - DOME_R * DOME_R));
      const e = pupil.clone().addScaledVector(d, sHit);
      const far = e.clone().addScaledVector(d, RAY_OUT);
      // equidistant fisheye: image height ∝ field angle; inverted through the stop
      const img = new THREE.Vector3(0, -Math.sign(a) * CIRCLE_R * (Math.abs(deg) / 97.5), SENSOR_Z + 0.002);
      const col = RAY_COL[Math.abs(deg)];
      const outMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9 });
      rays.add(segment(far, e, 0.0034, outMat));
      rays.add(segment(e, m, 0.0022, outMat));
      rays.add(segment(m, img, 0.0016, outMat));
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0034, 16), new THREE.MeshBasicMaterial({ color: col }));
      dot.position.copy(img);
      rays.add(dot);
      const path = polyline([far, e, m, img]);
      rayPaths.push({ deg, far, e });
      const pm = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.4) });
      for (let k = 0; k < 3; k++) {
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), pm);
        rays.add(p);
        packets.push({ mesh: p, path, phase: k / 3 });
      }
    }
  }
  clearOf(rays);
  const ray975 = rayPaths.find((r) => r.deg === 97.5);

  // --- step 3: what each lens can see ----------------------------------------------
  const domeVert = /* glsl */ `
    uniform float uRd;
    varying float vPolar;
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      vPolar = acos(clamp(position.y / uRd, -1.0, 1.0));
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`;
  const domeFrag = /* glsl */ `
    uniform vec3 uColor;
    uniform float uPhase;
    uniform float uOpacity;
    uniform float uMax;
    uniform float uOverlap;
    varying float vPolar;
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
      float fres = f * f * f;
      float x = vPolar / uMax;
      float w = fract(x * 3.0 - uPhase);
      float band = smoothstep(0.0, 0.06, w) * (1.0 - smoothstep(0.06, 0.32, w));
      float rim = smoothstep(0.9, 1.0, x);
      float over = smoothstep(uOverlap - 0.012, uOverlap + 0.012, vPolar);
      float a = uOpacity * (0.045 + 0.5 * fres + 0.2 * band + 0.3 * rim + 0.22 * over);
      gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.35 * over) * a, 1.0);
    }`;
  // on dome A, the part lens B also sees starts ~92.8° off A's axis (pupils
  // 2·PUPIL apart, both fields 97.5°, drawn at radius DOME_RD)
  const overlapStart = Math.acos((0.1305 * DOME_RD - 2 * PUPIL) / DOME_RD);
  const domes = new THREE.Group();
  cam.add(domes);
  const domeMats = [];
  for (const [s, col] of [
    [1, LENS_A_COL],
    [-1, LENS_B_COL],
  ]) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uRd: { value: DOME_RD },
        uColor: { value: new THREE.Color(col) },
        uPhase: { value: 0 },
        uOpacity: { value: 1 },
        uMax: { value: FOV },
        uOverlap: { value: overlapStart },
      },
      vertexShader: domeVert,
      fragmentShader: domeFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    mat.opacity = 0.01; // read by label-layout's "is this clear glass?" test
    domeMats.push(mat);
    const m = new THREE.Mesh(new THREE.SphereGeometry(DOME_RD, 96, 64, 0, TAU, 0, FOV), mat);
    m.rotation.x = (s * Math.PI) / 2;
    m.position.z = s * PUPIL;
    domes.add(m);
  }
  const stitchRingMat = new THREE.MeshBasicMaterial({
    color: 0xffc4e4,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const stitchRing = new THREE.Mesh(
    new THREE.TorusGeometry(Math.sqrt(DOME_RD * DOME_RD - PUPIL * PUPIL), 0.009, 8, 200),
    stitchRingMat,
  );
  domes.add(stitchRing);
  clearOf(domes);

  // --- steps 4-5: the slab between the lens planes ------------------------------
  // Drawn as its cross-section through the camera's axis — a vertical band
  // exactly as wide as the lens spacing, edges on the two lens planes. Seen
  // from the side (both steps' cameras) that IS what the slab looks like:
  // the body sits inside it, the lens domes poke out either side.
  const slab = new THREE.Group();
  cam.add(slab);
  const SLAB_BOT = PLINTH_H - LENS_Y;
  // A thin glowing box: z = ±PUPIL (the lens planes) and wide enough in x to
  // enclose the body and the step-4 ball. Its four long edges carry the glow,
  // so side-on it reads as a band with bright borders and from any other
  // angle as a sheet of space with the camera inside it.
  const SLAB_X = 0.56;
  const slabMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(SLAB_COL) },
      uOpacity: { value: 1 },
      uPhase: { value: 0 },
      uHalfZ: { value: PUPIL },
      uHalfX: { value: SLAB_X },
      uTop: { value: SLAB_TOP },
      uYOff: { value: (SLAB_TOP + SLAB_BOT) / 2 },
    },
    vertexShader: /* glsl */ `
      uniform float uYOff;
      varying vec3 vL;
      void main() {
        vL = position + vec3(0.0, uYOff, 0.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; uniform float uPhase;
      uniform float uHalfZ; uniform float uHalfX; uniform float uTop;
      varying vec3 vL;
      void main() {
        float ex = smoothstep(uHalfX - 0.035, uHalfX, abs(vL.x));
        float ez = smoothstep(uHalfZ - 0.03, uHalfZ, abs(vL.z));
        float edge = ex * ez;
        float fade = 1.0 - smoothstep(uTop - 0.55, uTop, vL.y);
        float w = fract(vL.y * 2.4 - uPhase * 3.0);
        float dash = smoothstep(0.0, 0.06, w) * (1.0 - smoothstep(0.06, 0.3, w));
        float a = uOpacity * fade * (0.05 + 0.05 * dash + 0.7 * edge);
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  slabMat.opacity = 0.01;
  {
    const boxGeo = new THREE.BoxGeometry(2 * SLAB_X, SLAB_TOP - SLAB_BOT, 2 * PUPIL);
    const band = new THREE.Mesh(boxGeo, slabMat);
    band.position.y = (SLAB_TOP + SLAB_BOT) / 2;
    slab.add(band);
  }
  clearOf(slab);

  // --- step 5: rays each lens keeps vs the ones the stitch drops -----------------
  const keep = new THREE.Group();
  cam.add(keep);
  const keepPackets = [];
  const keepAnchors = {};
  {
    const floorY = PLINTH_H - LENS_Y + 0.002;
    const fan = [
      [0, 0],
      [-17, 0],
      [17, 0],
      [0, 13],
      [-12, 9],
      [12, 9],
    ];
    for (const [s, col] of [
      [1, LENS_A_COL],
      [-1, LENS_B_COL],
    ]) {
      const pupil = new THREE.Vector3(0, 0, s * PUPIL);
      const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8 });
      const pm = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.3) });
      fan.forEach(([psi, beta], i) => {
        const d = new THREE.Vector3(
          Math.tan(THREE.MathUtils.degToRad(psi)),
          -1,
          s * Math.tan(THREE.MathUtils.degToRad(beta)),
        ).normalize();
        const end = pupil.clone().addScaledVector(d, (floorY - pupil.y) / d.y);
        keep.add(segment(end, pupil, 0.0042, mat));
        const path = polyline([end, pupil]);
        for (let k = 0; k < 3; k++) {
          const p = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), pm);
          keep.add(p);
          keepPackets.push({ mesh: p, path, phase: k / 3 + i * 0.07 });
        }
        if (i === 0) {
          const a = new THREE.Object3D();
          a.position.lerpVectors(pupil, end, 0.62);
          keep.add(a);
          keepAnchors[s > 0 ? 'A' : 'B'] = a;
        }
      });
      // Rays that tip past 90° into the slab. The pupil sits only ~4 mm
      // outside the body face, so every one of them lands on the camera's
      // OWN face (grip panel / screen glass) long before it could reach the
      // stick: the stick hides in the body's shadow from both lenses, and the
      // stitch throws these rim pixels away. Drawn hot and thick on purpose.
      const dropMat = new THREE.MeshBasicMaterial({ color: DROP_HOT });
      const faceZ = FACE_Z + 0.0075; // grip panel (A) / screen glass (B) front
      for (const tilt of [3, 5]) {
        const d = new THREE.Vector3(0, -1, -s * Math.tan(THREE.MathUtils.degToRad(tilt))).normalize();
        const travel = (PUPIL - faceZ) / Math.abs(d.z);
        const hit = pupil.clone().addScaledVector(d, travel);
        keep.add(segment(hit, pupil, 0.0062, dropMat));
        const x = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), dropMat);
        x.position.copy(hit);
        keep.add(x);
        if (s > 0 && tilt === 5) {
          const a = new THREE.Object3D();
          a.position.lerpVectors(pupil, hit, 0.55);
          keep.add(a);
          keepAnchors.drop = a;
        }
      }
    }
  }
  clearOf(keep);

  // --- the stitching scene (not turning) -------------------------------------------
  const world = new THREE.Group();
  world.position.y = LENS_Y;
  group.add(world);

  // near object for step 4: a beach ball the slab slices
  const ballPos = new THREE.Group();
  world.add(ballPos);
  const ball = new THREE.Group();
  ballPos.add(ball);
  const slabCut = (keepInside) => (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace(
        'void main() {',
        `void main() {\n  if (${keepInside ? 'abs(vWP.z) > ' : 'abs(vWP.z) < '}${PUPIL.toFixed(4)}) discard;`,
      );
  };
  {
    const geo = new THREE.SphereGeometry(BALL_R, 64, 40);
    const cols = [0xf4f1ea, 0x2d7dff, 0xf4f1ea, 0x2fd3a0, 0xf4f1ea, 0xffc72a];
    const colAttr = [];
    const p = geo.attributes.position;
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const lon = Math.atan2(p.getZ(i), p.getX(i)) + Math.PI;
      c.set(cols[Math.floor((lon / TAU) * 6) % 6]);
      colAttr.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colAttr, 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0 });
    mat.onBeforeCompile = slabCut(false);
    ball.add(new THREE.Mesh(geo, mat));
    const ghost = new THREE.MeshBasicMaterial({
      color: DROP_COL,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ghost.onBeforeCompile = slabCut(true);
    const gm = new THREE.Mesh(geo, ghost);
    gm.userData.alwaysClear = true;
    ball.add(gm);
    // the two cut edges, where the lens planes slice the ball — on the
    // non-spinning parent, since the planes don't turn with the ball
    // coloured like their lenses: the cyan edge bounds what lens A keeps,
    // the pink edge what lens B keeps
    const cutR = Math.sqrt(BALL_R * BALL_R - PUPIL * PUPIL);
    for (const s of [1, -1]) {
      const cutMat = new THREE.MeshBasicMaterial({ color: s > 0 ? LENS_A_COL : LENS_B_COL });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(cutR, 0.0075, 8, 96), cutMat);
      ring.position.z = s * PUPIL;
      ring.userData.alwaysClear = true;
      ballPos.add(ring);
    }
  }
  const ballAnchors = { strip: new THREE.Object3D() };
  ballAnchors.strip.position.set(BALL_R * 0.97, 0.12, 0);
  ballPos.add(ballAnchors.strip);

  // the two fisheye images, as one morphable mesh per lens
  const NL = 72; // longitude segments per half
  const NT = 64; // latitude segments
  const lensFrame = (s) => ({ n: new THREE.Vector3(0, 0, s), X: new THREE.Vector3(-s, 0, 0) });

  // per-vertex record: direction, longitude, latitude, angle off its lens
  // axis (th) and azimuth round it (ph), which lens owns it
  function makeRecord(count) {
    return {
      count,
      dir: new Float32Array(count * 3),
      lam: new Float32Array(count),
      lat: new Float32Array(count),
      th: new Float32Array(count),
      ph: new Float32Array(count),
      lens: new Int8Array(count),
      ring: new Uint8Array(count),
    };
  }
  function fillAngles(rec, k, s) {
    const dx = rec.dir[k * 3];
    const dy = rec.dir[k * 3 + 1];
    const dz = rec.dir[k * 3 + 2];
    rec.th[k] = Math.acos(THREE.MathUtils.clamp(dz * s, -1, 1));
    rec.ph[k] = Math.atan2(dy, -s * dx);
    rec.lens[k] = s;
  }
  function gridIndex(nu, nv, closeU = false) {
    const idx = [];
    const row = nu + 1;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * row + i;
        const b = closeU && i === nu - 1 ? j * row : a + 1;
        const c = a + row;
        const d = closeU && i === nu - 1 ? (j + 1) * row : c + 1;
        idx.push(a, b, d, a, d, c);
      }
    }
    return idx;
  }

  function hemiRecord(s) {
    const rec = makeRecord((NL + 1) * (NT + 1));
    const uv = new Float32Array(rec.count * 2);
    const l0 = s > 0 ? -Math.PI : 0;
    for (let j = 0; j <= NT; j++) {
      for (let i = 0; i <= NL; i++) {
        const k = j * (NL + 1) + i;
        const lam = l0 + (Math.PI * i) / NL;
        const lat = -Math.PI / 2 + (Math.PI * j) / NT;
        rec.lam[k] = lam;
        rec.lat[k] = lat;
        rec.dir[k * 3] = -Math.cos(lat) * Math.cos(lam);
        rec.dir[k * 3 + 1] = Math.sin(lat);
        rec.dir[k * 3 + 2] = -Math.cos(lat) * Math.sin(lam);
        fillAngles(rec, k, s);
        uv[k * 2] = lam / TAU + 0.5;
        uv[k * 2 + 1] = lat / Math.PI + 0.5;
      }
    }
    return { rec, uv, index: gridIndex(NL, NT) };
  }

  // the slice of each fisheye beyond 90°: the overlap rim
  const NPH = 160;
  const NTR = 4;
  function ringRecord(s) {
    const rec = makeRecord((NPH + 1) * (NTR + 1));
    const uv = new Float32Array(rec.count * 2);
    const { n, X } = lensFrame(s);
    for (let j = 0; j <= NTR; j++) {
      const th = Math.PI / 2 + ((FOV - Math.PI / 2) * j) / NTR;
      for (let i = 0; i <= NPH; i++) {
        const k = j * (NPH + 1) + i;
        const ph = (TAU * i) / NPH;
        const dx = Math.sin(th) * Math.cos(ph) * X.x + Math.cos(th) * n.x;
        const dy = Math.sin(th) * Math.sin(ph);
        const dz = Math.sin(th) * Math.cos(ph) * X.z + Math.cos(th) * n.z;
        rec.dir.set([dx, dy, dz], k * 3);
        rec.th[k] = th;
        rec.ph[k] = ph;
        rec.lens[k] = s;
        rec.ring[k] = 1;
        // these directions sit just behind the lens plane, on the OTHER
        // lens's side — keep their longitude on that side without wrapping
        const lam = s > 0 ? Math.atan2(Math.max(-dz, 0), -dx) : -Math.atan2(Math.max(dz, 0), -dx);
        rec.lam[k] = lam;
        rec.lat[k] = Math.asin(THREE.MathUtils.clamp(dy, -1, 1));
        uv[k * 2] = lam / TAU + 0.5;
        uv[k * 2 + 1] = rec.lat[k] / Math.PI + 0.5;
      }
    }
    return { rec, uv, index: gridIndex(NPH, NTR) };
  }

  // the seam: thin strips either side of longitude 0 (back) and ±π (front)
  const SEAM_W = 0.022;
  function seamRecord() {
    const spans = [
      [-SEAM_W, 0],
      [0, SEAM_W],
      [Math.PI - SEAM_W, Math.PI],
      [-Math.PI, -Math.PI + SEAM_W],
    ];
    const per = 2 * (NT + 1);
    const rec = makeRecord(per * spans.length);
    const index = [];
    spans.forEach(([l0, l1], si) => {
      for (let j = 0; j <= NT; j++) {
        for (let i = 0; i < 2; i++) {
          const k = si * per + j * 2 + i;
          const lam = i ? l1 : l0;
          const lat = -Math.PI / 2 + (Math.PI * j) / NT;
          rec.lam[k] = lam;
          rec.lat[k] = lat;
          rec.dir[k * 3] = -Math.cos(lat) * Math.cos(lam);
          rec.dir[k * 3 + 1] = Math.sin(lat);
          rec.dir[k * 3 + 2] = -Math.cos(lat) * Math.sin(lam);
          rec.lens[k] = 1;
        }
      }
      for (let j = 0; j < NT; j++) {
        const a = si * per + j * 2;
        index.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    });
    return { rec, uv: null, index };
  }

  // disc layouts for the fisheye state: centre, image-right, image-up, radius
  const layouts = {
    pair: {
      1: { c: new THREE.Vector3(0, 0, 1.45), R: new THREE.Vector3(0, 0, -1), U: new THREE.Vector3(0, 1, 0), r: 0.85 },
      [-1]: { c: new THREE.Vector3(0, 0, -1.45), R: new THREE.Vector3(0, 0, -1), U: new THREE.Vector3(0, 1, 0), r: 0.85 },
    },
    single: {
      1: { c: new THREE.Vector3(0, 0.03, 0.86), R: new THREE.Vector3(0, 0, 1), U: new THREE.Vector3(0, 1, 0), r: 0.3 },
      [-1]: { c: new THREE.Vector3(0, 0.03, -0.86), R: new THREE.Vector3(0, 0, -1), U: new THREE.Vector3(0, 1, 0), r: 0.3 },
    },
  };

  // one vertex, any state u ∈ [0, 3]
  function place(rec, k, u, layout, out, o) {
    const dx = rec.dir[o];
    const dy = rec.dir[o + 1];
    const dz = rec.dir[o + 2];
    const lam = rec.lam[k];
    const lat = rec.lat[k];
    if (u <= 1) {
      const f = layout[rec.lens[k]];
      const thn = rec.th[k] / FOV;
      const rho = f.r * thn;
      const cp = Math.cos(rec.ph[k]);
      const sp = Math.sin(rec.ph[k]);
      const fx = f.c.x + rho * (cp * f.R.x + sp * f.U.x);
      const fy = f.c.y + rho * (cp * f.R.y + sp * f.U.y);
      const fz = f.c.z + rho * (cp * f.R.z + sp * f.U.z);
      // centre leads, rim follows: the circle bulges, then wraps
      const kv = smooth(clamp01((u - 0.3 * Math.min(thn, 1)) / 0.7));
      let sx = dx;
      let sy = dy;
      let sz = dz;
      if (rec.ring[k]) {
        // the overlap rim folds down onto the seam as the halves meet
        const s = rec.lens[k];
        sx = -s * Math.cos(rec.ph[k]);
        sy = Math.sin(rec.ph[k]);
        sz = 0;
      }
      out[o] = fx + (sx * R_SPHERE - fx) * kv;
      out[o + 1] = fy + (sy * R_SPHERE - fy) * kv;
      out[o + 2] = fz + (sz * R_SPHERE - fz) * kv;
      return;
    }
    if (u <= 2) {
      const k2 = smooth(u - 1);
      const cx = -R_CYL * Math.cos(lam);
      const cy = lat * R_CYL;
      const cz = -R_CYL * Math.sin(lam);
      out[o] = dx * R_SPHERE + (cx - dx * R_SPHERE) * k2;
      out[o + 1] = dy * R_SPHERE + (cy - dy * R_SPHERE) * k2;
      out[o + 2] = dz * R_SPHERE + (cz - dz * R_SPHERE) * k2;
      return;
    }
    // unroll about the back meridian: curvature (1-k)/R goes to zero
    const k3 = smooth(Math.min(u, 3) - 2);
    const kap = (1 - k3) / R_CYL;
    const sArc = lam * R_CYL;
    let x;
    let z;
    if (kap > 1e-5) {
      x = -R_CYL + (1 - Math.cos(sArc * kap)) / kap;
      z = -Math.sin(sArc * kap) / kap;
    } else {
      x = -R_CYL + 0.5 * sArc * sArc * kap;
      z = -sArc;
    }
    out[o] = x - FLAT_BACK * k3;
    out[o + 1] = lat * R_CYL;
    out[o + 2] = z;
  }

  function morphGeo(geo, rec, u, layout) {
    const arr = geo.attributes.position.array;
    for (let k = 0; k < rec.count; k++) place(rec, k, u, layout, arr, k * 3);
    geo.attributes.position.needsUpdate = true;
    geo.computeBoundingSphere();
  }

  function buildMorphGeo({ rec, uv, index }) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rec.count * 3), 3));
    if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    return geo;
  }

  // Make the disc's front face point along R×U (toward its viewer). The
  // param-space orientation then carries over: front faces point INTO the
  // sphere and out of the flat frame toward +x (see header).
  function orientFront(geo, rec, s) {
    const f = layouts.pair[s];
    morphGeo(geo, rec, 0, layouts.pair);
    const want = new THREE.Vector3().crossVectors(f.R, f.U);
    const p = geo.attributes.position;
    const idx = geo.index.array;
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vc = new THREE.Vector3();
    let sum = 0;
    for (let t = 0; t < idx.length; t += 3) {
      va.fromBufferAttribute(p, idx[t]);
      vb.fromBufferAttribute(p, idx[t + 1]).sub(va);
      vc.fromBufferAttribute(p, idx[t + 2]).sub(va);
      sum += vb.cross(vc).dot(want);
    }
    if (sum < 0) {
      for (let t = 0; t < idx.length; t += 3) {
        const tmp = idx[t + 1];
        idx[t + 1] = idx[t + 2];
        idx[t + 2] = tmp;
      }
      geo.index.needsUpdate = true;
    }
  }

  const hemiMat = new THREE.MeshBasicMaterial({ map: panoTex, color: 0xe9edf2 });
  const shellMat = new THREE.MeshBasicMaterial({
    map: panoTex,
    color: 0xb8c4d6,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.06,
    depthWrite: false,
  });
  const rimMat = new THREE.MeshBasicMaterial({ map: panoTex, color: 0xffa6d2, side: THREE.DoubleSide });
  const seamMat = new THREE.MeshBasicMaterial({
    color: 0xff5ea8,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -6,
  });

  const morphs = [];
  const hemis = {};
  const rims = {};
  for (const s of [1, -1]) {
    const h = hemiRecord(s);
    const geo = buildMorphGeo(h);
    orientFront(geo, h.rec, s);
    const inner = new THREE.Mesh(geo, hemiMat);
    const outer = new THREE.Mesh(geo, shellMat);
    outer.userData.alwaysClear = true;
    for (const m of [inner, outer]) m.frustumCulled = false;
    const hg = new THREE.Group();
    hg.add(inner, outer);
    world.add(hg);
    hemis[s] = hg;
    morphs.push({ geo, rec: h.rec, kind: 'hemi', s });

    const r = ringRecord(s);
    const rgeo = buildMorphGeo(r);
    const rm = new THREE.Mesh(rgeo, rimMat);
    rm.frustumCulled = false;
    world.add(rm);
    rims[s] = rm;
    morphs.push({ geo: rgeo, rec: r.rec, kind: 'rim', s });
  }
  const seamData = seamRecord();
  const seamGeo = buildMorphGeo(seamData);
  const seam = new THREE.Mesh(seamGeo, seamMat);
  seam.frustumCulled = false;
  seam.renderOrder = 2;
  world.add(seam);
  clearOf(seam);
  morphs.push({ geo: seamGeo, rec: seamData.rec, kind: 'seam' });

  // step 2's colour key: rings on the enlarged circle at each ray's angle
  const discRings = new THREE.Group();
  world.add(discRings);
  {
    const f = layouts.single[1];
    discRings.position.copy(f.c);
    discRings.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(f.R, f.U, new THREE.Vector3().crossVectors(f.R, f.U)),
    );
    for (const deg of [30, 60, 90, 97.5]) {
      const t = new THREE.Mesh(
        new THREE.TorusGeometry((f.r * deg) / 97.5, deg === 97.5 ? 0.0045 : 0.0032, 6, 96),
        new THREE.MeshBasicMaterial({ color: RAY_COL[deg], transparent: true, opacity: 0.95 }),
      );
      t.position.z = 0.004;
      discRings.add(t);
    }
    const ctr = new THREE.Mesh(new THREE.CircleGeometry(0.012, 20), new THREE.MeshBasicMaterial({ color: RAY_COL[0] }));
    ctr.position.z = 0.005;
    discRings.add(ctr);
  }
  clearOf(discRings);

  // --- step 7: a virtual camera inside the sphere, and the view it makes ------------
  const H_FOV = THREE.MathUtils.degToRad(74);
  const TAN_H = Math.tan(H_FOV / 2);
  const TAN_V = TAN_H * (9 / 16);
  const frustum = new THREE.Group();
  world.add(frustum);
  const aim = new THREE.Group();
  frustum.add(aim);
  {
    const F = new THREE.Vector3(-1, 0, 0);
    const Rv = new THREE.Vector3(0, 0, -1);
    const Uv = new THREE.Vector3(0, 1, 0);
    const dirAt = (a, b) => F.clone().addScaledVector(Rv, a * TAN_H).addScaledVector(Uv, b * TAN_V).normalize();
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a, b]) => dirAt(a, b).multiplyScalar(R_SPHERE * 0.975));
    const beamMat = new THREE.MeshBasicMaterial({
      color: LENS_B_COL,
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pos = [];
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      pos.push(0, 0, 0, a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    aim.add(new THREE.Mesh(bg, beamMat));
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xffb3d9, transparent: true, opacity: 0.85 });
    for (const c of corners) aim.add(segment(new THREE.Vector3(), c, 0.004, edgeMat));

    // the patch of sphere wall it frames, edges glowing
    const NU = 24;
    const NV = 14;
    const pp = [];
    const pu = [];
    for (let j = 0; j <= NV; j++) {
      for (let i = 0; i <= NU; i++) {
        const d = dirAt((i / NU) * 2 - 1, (j / NV) * 2 - 1).multiplyScalar(R_SPHERE * 0.982);
        pp.push(d.x, d.y, d.z);
        pu.push(i / NU, j / NV);
      }
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
    pg.setAttribute('uv', new THREE.Float32BufferAttribute(pu, 2));
    pg.setIndex(gridIndex(NU, NV));
    const patchMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xff7dbb) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying vec2 vUv;
        void main() {
          float e = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
          float edge = 1.0 - smoothstep(0.0, 0.035, e);
          gl_FragColor = vec4(uColor * (0.06 + 0.75 * edge), 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    patchMat.opacity = 0.01;
    aim.add(new THREE.Mesh(pg, patchMat));
  }
  clearOf(frustum);
  const vcamAnchor = new THREE.Object3D();
  vcamAnchor.position.set(0, 0.36, 0);
  world.add(vcamAnchor);

  // the reframed view: a phone-shaped screen rendering the panorama through a
  // perspective camera that looks wherever the frustum looks
  const insetUniforms = {
    uPano: { value: panoTex },
    uF: { value: new THREE.Vector3(-1, 0, 0) },
    uR: { value: new THREE.Vector3(0, 0, -1) },
    uU: { value: new THREE.Vector3(0, 1, 0) },
    uTanH: { value: TAN_H },
    uTanV: { value: TAN_V },
  };
  const inset = new THREE.Group();
  world.add(inset);
  {
    const bezelBox = new THREE.Mesh(new RoundedBoxGeometry(1.74, 1.02, 0.05, 3, 0.05), materials.polymer(0x111317));
    inset.add(bezelBox);
    const scr = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 0.9),
      new THREE.ShaderMaterial({
        uniforms: insetUniforms,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uPano; uniform vec3 uF; uniform vec3 uR; uniform vec3 uU;
          uniform float uTanH; uniform float uTanV;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv * 2.0 - 1.0;
            vec3 d = normalize(uF + p.x * uTanH * uR + p.y * uTanV * uU);
            float lam = atan(-d.z, -d.x);
            float lat = asin(clamp(d.y, -1.0, 1.0));
            vec2 st = vec2(lam / 6.2831853 + 0.5, lat / 3.14159265 + 0.5);
            vec3 c = textureGrad(uPano, st, dFdx(vUv) * 0.25, dFdy(vUv) * 0.25).rgb;
            gl_FragColor = vec4(c * 0.92, 1.0);
          }`,
      }),
    );
    scr.position.z = 0.0262;
    inset.add(scr);
  }
  inset.position.set(0.2, 1.42, -2.25);
  inset.rotation.y = 1.18;
  const insetAnchor = new THREE.Object3D();
  insetAnchor.position.set(0.4, 0.51, 0.03);
  inset.add(insetAnchor);

  // --- callouts -------------------------------------------------------------------
  const labels = calloutSets(['exterior', 'optics', 'coverage', 'slab', 'stick', 'fish', 'sphere', 'flat', 'reframe']);
  // exterior (anchors ride the turning rig)
  labels.add('exterior', cam, 'Fisheye lens', [0, 0.06, -0.226], 20, 70);
  labels.add('exterior', cam, 'Touch screen', [0.06, -0.47, -FACE_Z - 0.01], -12, 80);
  labels.add('exterior', cam, 'Shutter & lens buttons', [0, -0.925, -FACE_Z - 0.012], -32, 48);
  labels.add('exterior', rig, 'Selfie stick', [0, 0.92, -0.045], -20, 80);
  // optics (lens A, cut open)
  labels.add('optics', lensParts[0].group, 'Front element', [0, DOME_R * Math.sin(0.7), DOME_C + DOME_R * Math.cos(0.7)], 60, 64);
  labels.add('optics', lensParts[0].group, 'Lens group', [0, 0.045, 0.112], 115, 70);
  labels.add('optics', lensParts[0].group, 'Image sensor, 6 mm', [0, -0.018, SENSOR_Z], -70, 90);
  labels.add('optics', rays, 'Light from behind the lens', ray975.far.toArray(), 115, 56);
  labels.add(
    'optics',
    world,
    'The circle the chip records',
    layouts.single[1].c.clone().add(new THREE.Vector3(0, layouts.single[1].r, 0)).toArray(),
    70,
    46,
  );
  // coverage (anchors on each dome's upper shoulder and on the ring's front)
  labels.add('coverage', cam, 'Lens A sees ~195°', [0, DOME_RD * 0.86, PUPIL + DOME_RD * 0.51], 120, 44);
  labels.add('coverage', cam, 'Lens B sees ~195°', [0, DOME_RD * 0.72, -PUPIL - DOME_RD * 0.69], 45, 40);
  {
    const a = THREE.MathUtils.degToRad(-25);
    const rr = Math.sqrt(DOME_RD * DOME_RD - PUPIL * PUPIL);
    labels.add('coverage', cam, 'Overlap ring: the stitch', [rr * Math.cos(a), rr * Math.sin(a), 0], -30, 56);
  }
  // slab
  labels.add('slab', cam, 'Slab neither lens keeps', [BODY_W / 2 + 0.01, -0.62, 0.1], -15, 70);
  labels.add('slab', ballAnchors.strip, 'Missing from the picture', [0, 0, 0], 80, 105);
  labels.add('slab', lensParts[0].group, 'Lens A', [0, 0.03, DOME_APEX - 0.004], 165, 60);
  labels.add('slab', lensParts[1].group, 'Lens B', [0, 0.03, DOME_APEX - 0.004], -20, 60);
  // stick
  labels.add('stick', rig, 'Stick, inside the slab', [0.05, 0.98, 0], -10, 90);
  labels.add('stick', keepAnchors.A, 'Rays lens A keeps', [0, 0, 0], 150, 60);
  labels.add('stick', keepAnchors.B, 'Rays lens B keeps', [0, 0, 0], -20, 60);
  labels.add('stick', keepAnchors.drop, 'Rays the stitch drops', [0, 0, 0], -30, 90);
  // unwrap states
  const pair = layouts.pair;
  labels.add('fish', world, 'Lens A circle', pair[1].c.clone().add(new THREE.Vector3(0, pair[1].r * 0.86, 0)).toArray(), 75, 48);
  labels.add('fish', world, 'Lens B circle', pair[-1].c.clone().add(new THREE.Vector3(0, pair[-1].r * 0.86, 0)).toArray(), 75, 48);
  labels.add('fish', world, 'Overlap rim', pair[-1].c.clone().add(new THREE.Vector3(0, -pair[-1].r * 0.7, -pair[-1].r * 0.68)).toArray(), -40, 56);
  {
    const wall = new THREE.Vector3(-0.62, 0.55, -0.56).normalize().multiplyScalar(R_SPHERE * 0.99);
    labels.add('sphere', world, 'Stitched sphere', wall.toArray(), 30, 60);
    const seamPt = new THREE.Vector3(-Math.cos(0.5), Math.sin(0.5), 0).multiplyScalar(R_SPHERE * 0.99);
    labels.add('sphere', world, 'Seam', seamPt.toArray(), 75, 70);
    const fx = -R_CYL - FLAT_BACK;
    labels.add('flat', world, 'Flat frame, 2 : 1', [fx, 0.75 * R_CYL, -1.85 * R_CYL], 30, 50);
    labels.add('flat', world, 'Seam', [fx, 0.42 * R_CYL, 0], 80, 60);
    labels.add('flat', world, 'Straight up, stretched along the top', [fx, (Math.PI / 2) * R_CYL, -0.75 * R_CYL], 60, 40);
    labels.add('reframe', vcamAnchor, 'Virtual camera', [0, 0, 0], 110, 60);
    labels.add('reframe', insetAnchor, 'Your view, picked afterwards', [0, 0, 0], 60, 40);
    labels.add('reframe', world, 'Stitched sphere', new THREE.Vector3(-0.5, -0.62, -0.6).normalize().multiplyScalar(R_SPHERE).toArray(), -30, 60);
  }

  // --- pose ------------------------------------------------------------------------
  const state = {
    spin: 0,
    reveal: 0,
    rays: false,
    flow: 0,
    domes: 0,
    wave: 0,
    slab: 0,
    ball: false,
    ballT: 0,
    keep: false,
    stickGhost: 0,
    world: false,
    u: 0,
    layout: 'pair',
    seam: 0,
    frustum: false,
    yaw: 0,
    pitch: 0,
    labels: false,
  };

  const shellMeshes = [];
  shell.traverse((o) => o.isMesh && shellMeshes.push(o));
  for (const lp of lensParts) shellMeshes.push(lp.bez);
  for (const m of shellMeshes) m.userData.mat = m.material;
  let revealed = null;
  function applyReveal(on) {
    if (revealed === on) return;
    revealed = on;
    for (const m of shellMeshes) m.material = on ? ghostMat : m.userData.mat;
    for (const lp of lensParts) {
      lp.dome.material = on ? domeClear : domeGlass;
      setShown(lp.throat, !on);
      setShown(lp.intern, on);
    }
    for (const t of trims) setShown(t, !on);
    setShown(core, on);
    screen.material = on ? ghostMat : screenMat;
  }

  let stickAlpha = null;
  function applyStick(g) {
    if (stickAlpha === g) return;
    stickAlpha = g;
    const on = g > 0.001;
    for (const m of [stickMat, collarMat]) {
      if (m.transparent !== on) {
        m.transparent = on;
        m.needsUpdate = true;
      }
      m.opacity = 1 - 0.9 * g;
      m.depthWrite = !on;
    }
  }

  let lastMorph = '';
  function applyWorld() {
    const { u, layout } = state;
    const key = `${u.toFixed(5)}|${layout}`;
    if (key === lastMorph) return;
    lastMorph = key;
    const L = layouts[layout];
    for (const m of morphs) {
      if (m.kind === 'seam' && u < 1) continue;
      if (m.kind === 'rim' && u >= 0.999) continue;
      morphGeo(m.geo, m.rec, u, L);
    }
  }

  const _F = new THREE.Vector3();
  const _R = new THREE.Vector3();
  const _U = new THREE.Vector3();
  function apply() {
    const s = state;
    rig.rotation.y = s.spin;
    applyReveal(s.reveal > 0.5);

    // transforms update whether or not their group is showing — cheap, and it
    // keeps verify.mjs's seek-and-hash motion probe honest for every step
    setShown(rays, s.rays);
    for (const p of packets) p.path((s.flow * 3 + p.phase) % 1, p.mesh.position);

    for (const lp of lensParts) setShown(lp.glow, s.domes > 0 || s.slab > 0 || s.keep);

    setShown(domes, s.domes > 0);
    for (const m of domeMats) {
      m.uniforms.uOpacity.value = s.domes;
      m.uniforms.uPhase.value = s.wave;
    }
    stitchRingMat.opacity = 0.85 * s.domes;

    setShown(slab, s.slab > 0);
    slabMat.uniforms.uOpacity.value = s.slab;
    slabMat.uniforms.uPhase.value = s.flow;

    setShown(keep, s.keep);
    for (const p of keepPackets) p.path((s.flow * 3 + p.phase) % 1, p.mesh.position);
    applyStick(s.stickGhost);

    // the stitching scene
    const single = s.layout === 'single';
    setShown(world, s.world || s.ball || s.frustum);
    if (s.world) applyWorld();
    setShown(hemis[1], s.world);
    setShown(hemis[-1], s.world && !single);
    setShown(rims[1], s.world && s.u < 0.999);
    setShown(rims[-1], s.world && !single && s.u < 0.999);
    setShown(seam, s.world && s.u >= 0.999 && s.seam > 0);
    seamMat.opacity = 0.9 * s.seam;
    setShown(discRings, s.world && single);

    setShown(ballPos, s.ball);
    ballPos.position.set(0, BALL_Y + 0.12 * Math.cos(TAU * s.ballT), 0);
    ball.rotation.y = TAU * s.ballT;

    setShown(frustum, s.frustum);
    setShown(inset, s.frustum);
    setShown(vcamAnchor, s.frustum);
    frustum.rotation.y = -s.yaw;
    aim.rotation.z = -s.pitch;
    if (s.frustum) {
      frustum.updateMatrixWorld(true);
      const q = aim.getWorldQuaternion(new THREE.Quaternion());
      _F.set(-1, 0, 0).applyQuaternion(q);
      _R.set(0, 0, -1).applyQuaternion(q);
      _U.set(0, 1, 0).applyQuaternion(q);
      insetUniforms.uF.value.copy(_F);
      insetUniforms.uR.value.copy(_R);
      insetUniforms.uU.value.copy(_U);
    }

    let mode = s.labels;
    if (mode === 'unwrap') {
      mode = Math.abs(s.u) < 1e-3 ? 'fish' : Math.abs(s.u - 1) < 1e-3 ? 'sphere' : Math.abs(s.u - 3) < 1e-3 ? 'flat' : false;
    }
    labels.setLabels(mode);
  }
  apply();

  return {
    group,
    state,
    set(partial) {
      Object.assign(state, partial);
      apply();
    },
    setLabels: (mode) => {
      state.labels = mode;
      labels.setLabels(mode);
    },
    parts: { rig, cam, stick, domes, slab, ball: ballPos, world, frustum, inset },
  };
}
