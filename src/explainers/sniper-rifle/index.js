import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildSniperRifle } from './model.js';

// Zoom-in / reveal story: the complete rifle, the bolt, the shot, then the
// scope lifted off and cut open (optics, zoom, turrets), the range where the
// bullet falls, recoil, and the whole rifle again.
//
// Conceptual physics only (see story.js). Every scene scalar is pinned on
// entry so scrolling either way lands on a clean frame.

const BASE = {
  cyc: 0,
  reveal: 0,
  bcut: 0,
  lift: 0,
  scut: 0,
  rays: 0,
  beads: 0,
  zoom: 17.3,
  clicks: 0,
  raise: 0,
  inset: 0,
  pupil: 0,
  range: 0,
  recoil: 0,
};
const INSET_AT = [2.3, 2.2, 0.25];

const view =
  (labels, o = {}) =>
  ({ handles }) => {
    handles.set({ ...BASE, ...o });
    if (o.inset) handles.insetAt(...(o.insetAt ?? INSET_AT));
    handles.setLabels(labels);
  };

// one lap of the shot + manual reload
const cycLap = (duration, phase = 0) => ({ tl, handles }) => {
  const s = { t: 0 }; // LOCAL tween state, one per step
  tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.set({ cyc: (s.t + phase + 1) % 1 }) });
};

// same lap, time-warped: the first 72% of it is the 0.11 of the cycle that
// holds the shot (striker, ignition, the bullet's trip down the bore), the
// rest replays the bolt quickly so the loop still closes on an identical pose
const fireLap = (duration) => ({ tl, handles }) => {
  const s = { t: 0 };
  const W = 0.72;
  const C = 0.11;
  tl.add(s, {
    t: 1,
    duration,
    ease: 'linear',
    onUpdate: () => handles.set({ cyc: s.t < W ? (s.t / W) * C : C + ((s.t - W) / (1 - W)) * (1 - C) }),
  });
};

const beadLap = (duration) => ({ tl, handles }) => {
  const s = { t: 0 };
  tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.set({ beads: s.t * 2 }) });
};

const zoomLap = (duration) => ({ tl, handles }) => {
  const s = { t: 0 };
  tl.add(s, {
    t: 1,
    duration,
    ease: 'linear',
    // phase-shifted: 5x at 15% of the lap, 25x at 65%
    onUpdate: () => handles.set({ zoom: 5 + 20 * (0.5 - 0.5 * Math.cos(2 * Math.PI * (s.t - 0.15))) }),
  });
};

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const win = (u, a, b) => smooth((u - a) / (b - a));

// dial 125 clicks, raise the rifle 12.5 mil to put the crosshair back on the
// target, then wind both back together (the target stays centred)
const turretLap = (duration) => ({ tl, handles }) => {
  const s = { t: 0 };
  tl.add(s, {
    t: 1,
    duration,
    ease: 'linear',
    onUpdate: () => {
      const back = win(s.t, 0.9, 0.99);
      handles.set({
        clicks: 125 * (win(s.t, 0.08, 0.5) - back),
        raise: 12.485 * (win(s.t, 0.6, 0.76) - back),
      });
    },
  });
};

// range: range = 1 + lap fraction (any value > 0 means "show the range")
const rangeLap = (duration) => ({ tl, handles }) => {
  const s = { t: 0 };
  tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.set({ range: 1 + s.t }) });
};

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene, stage }) {
    return buildSniperRifle({ scene, stage });
  },

  steps: [
    {
      id: 'rifle',
      heading: 'A rifle built to repeat itself',
      body: 'A precision rifle is three things bolted together: a long, heavy barrel, a bolt you work by hand, and a telescope. None of it is about power. Every part is there so the next shot leaves exactly the way the last one did, because a difference too small to see at the rifle grows into a miss at a kilometre.',
      hint: 'Drag to orbit · scroll to look inside.',
      camera: { position: [0.06, 2.4, 5.95], target: [-1.14, 0.92, 0] },
      dofAperture: 0.00002,
      focus: ['Scope'],
      onEnter: view('exterior'),
      timeline: cycLap(7000),
    },
    {
      id: 'bolt',
      heading: '1 · The bolt: a lock you turn by hand',
      body: 'Lift the handle and the bolt turns a quarter turn. Two lugs on its nose swing out from behind steel shoulders in the receiver, so it can slide back, dragging the empty case out to be flicked clear. Push it forward and it strips the next cartridge off the magazine into the chamber; turn it down and the lugs lock again. Lifting the handle also re-cocks the striker.',
      hint: 'Nothing moves on its own while the bullet is in the barrel.',
      camera: { position: [-1.0, 1.4, 1.75], target: [-1.22, 1.07, 0] },
      dofAperture: 0.00012,
      focus: ['Locking lugs'],
      onEnter: view('internal', { reveal: 1 }),
      timeline: cycLap(6500),
    },
    {
      id: 'fire',
      heading: '2 · Fire: a spinning bullet at 790 m/s',
      body: 'The trigger lets go of the striker, a spring-loaded pin inside the bolt. It snaps forward into the primer, the powder burns, and the gas drives the bullet down the bore. Spiral grooves, one turn every 25 centimetres, spin it about 3,100 times a second so it flies nose-first. It leaves at about 790 m/s, over twice the speed of sound. The barrel touches nothing but the receiver, so no grip or rest can bend it.',
      hint: 'The trip down the barrel, slowed about 2,500 times.',
      camera: { position: [-0.4, 1.65, 5.4], target: [-0.62, 1.08, 0] },
      dofAperture: 0.0001,
      focus: ['Bullet'],
      onEnter: view('fire', { reveal: 1, bcut: 1 }),
      timeline: fireLap(8000),
    },
    {
      id: 'optics',
      heading: '3 · The scope is a telescope with a ruler inside',
      body: 'Take the scope off and cut it open. The big front lens bends the light into a small, upside-down image partway down the tube. A pair of erector lenses relays it, flipping it upright, and the eyepiece magnifies it for your eye. The crosshair is etched on a glass plate sitting exactly where that first image forms, so target and crosshair are sharp together.',
      hint: 'Scope shown enlarged · rays traced at 17x.',
      camera: { position: [-0.1, 2.0, 5.2], target: [-0.29, 1.65, 0] },
      dofAperture: 0.00004,
      focus: ['Reticle + upside-down image'],
      onEnter: view('optics', { lift: 1, scut: 1, rays: 1, inset: 1, insetAt: [1.45, 2.45, 0.2] }),
      timeline: beadLap(6000),
    },
    {
      id: 'zoom',
      heading: '4 · Zoom: sliding lenses, a crosshair that grows',
      body: 'Turn the zoom ring and a sleeve inside turns with it. Two spiral slots in the sleeve push the erector lenses along the tube, apart or together, from 5x to 25x. The view narrows and dims: the beam leaving the eyepiece shrinks from 11 mm, wider than your pupil, to 2.2 mm. In this first-focal-plane scope the crosshair grows with the image, so its marks measure true at every zoom.',
      camera: { position: [1.3, 2.1, 5.9], target: [-0.28, 1.65, 0] },
      dofAperture: 0.00004,
      focus: ['Zoom ring', 'Erector lenses'],
      onEnter: view('zoom', { lift: 1, scut: 1, inset: 1, pupil: 1, zoom: 5, insetAt: [1.3, 2.45, 0.2] }),
      timeline: zoomLap(9000),
    },
    {
      id: 'turret',
      heading: '5 · Turrets: a centimetre at 100 metres',
      body: 'The big top knob is a screw pressing on the erector tube, with a spring pushing back from below. Each click tilts the tube a hair, and the view slides under the crosshair by 0.1 mil: one centimetre at 100 metres, ten at a kilometre. Dial 125 clicks for 1,000 m, raise the rifle until the crosshair is back on the target, and the barrel now points 12.5 mil high.',
      camera: { position: [0.75, 2.05, 3.75], target: [0.55, 1.7, 0] },
      dofAperture: 0.00004,
      focus: ['Elevation turret'],
      onEnter: view('turret', { lift: 1, scut: 1, inset: 1, zoom: 10, insetAt: [1.82, 2.4, 0.2] }),
      timeline: turretLap(10000),
    },
    {
      id: 'range',
      heading: '6 · Range: the bullet starts falling at once',
      body: 'Gravity pulls from the moment the bullet leaves the muzzle. Aim straight at a target 1,000 m away and the bullet is in the air for 1.9 seconds, slows from 790 to 334 m/s, about the speed of sound, and lands 12.5 m low. A 4 m/s crosswind pushes it 2.6 m sideways. Dial 12.5 mil up and 2.6 mil into the wind and the same bullet arcs onto the target.',
      hint: 'Shown in real time. Heights and drift stretched about 19 times.',
      camera: { position: [-1.0, 4.6, 9.2], target: [-1.92, 1.05, 0] },
      dofAperture: 0.00002,
      focus: ['Line of sight'],
      onEnter: view('range', { range: 1 }),
      timeline: rangeLap(9000),
    },
    {
      id: 'recoil',
      heading: '7 · Recoil: the same push, backwards',
      body: 'The bullet and the hot gas behind it go forward, so the rifle goes back with the same momentum, about 12 kg·m/s. Spread over a 6.5 kg rifle, that is 1.9 m/s. The brake throws part of the gas out sideways and slightly back, pulling the barrel forward and cutting the kick by up to about half. The scope sits about 9 cm from the eye so it never reaches it.',
      camera: { position: [-0.4, 2.6, 7.6], target: [-1.65, 1.0, 0] },
      dofAperture: 0.00002,
      focus: ['Bullet + gas: forward', 'Rifle: back at 1.9 m/s'],
      onEnter: view('recoil', { recoil: 1, cyc: 0.82 }),
      // phased so the shot (and the brake jets) land a quarter of the way in
      timeline: cycLap(6000, -0.18),
    },
    {
      id: 'run',
      heading: 'Run it',
      body: 'Close it up: a bolt that locks the same way every time, a barrel nothing touches, and a telescope that is really a measuring instrument. The rifle only has to repeat itself. The shooter does the arithmetic: read the distance and the wind, dial high and upwind, then hold still.',
      hint: 'Drag to orbit.',
      camera: { position: [1.6, 2.7, 5.8], target: [-0.9, 0.95, 0] },
      freeOrbit: true,
      dofAperture: 0.00002,
      onEnter: view(false),
      timeline: cycLap(4500),
    },
  ],
});
