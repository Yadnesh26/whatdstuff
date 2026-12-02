import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildTableSaw, monoCubic, MS_START, MS_END } from './model.js';

// Zoom-in / reveal story, opening on the payoff (user-requested hook): a
// finger touches the blade and the saw stops dead. Then: under the table, the
// blade as a sensor, skin draining the signal, the cartridge firing, the stop
// and the drop, the nick, and the whole event again.
//
// Every step plays the SAME event (-800 ms .. 400 ms around the touch),
// time-warped so the part the step is about takes most of the lap. A warp is a
// monotone curve from event fraction to milliseconds. Each lap ends with a
// rewind — the HUD fades, the rig scrubs back to the start — so the wrap pose
// is identical.

const U_EVENT = 0.9;
const U_FADE = 0.93;
const U_BACK = 0.985;

function eventPose(u, warp) {
  if (u < U_EVENT) return { ms: warp(u / U_EVENT), alpha: 1 };
  if (u < U_FADE) return { ms: MS_END, alpha: 1 - (u - U_EVENT) / (U_FADE - U_EVENT) };
  if (u < U_BACK) {
    const k = (u - U_FADE) / (U_BACK - U_FADE);
    return { ms: MS_END + (MS_START - MS_END) * k * k * (3 - 2 * k), alpha: 0 };
  }
  return { ms: MS_START, alpha: Math.min(1, (u - U_BACK) / (1 - U_BACK)) };
}

const lap = (duration, keys) => {
  const warp = monoCubic([[0, MS_START], ...keys, [1, MS_END]]);
  return ({ tl, handles }) => {
    const s = { u: 0 }; // LOCAL state — one tween target per step
    tl.add(s, {
      u: 1,
      duration,
      ease: 'linear',
      onUpdate: () => handles.set(eventPose(s.u, warp)),
    });
  };
};

// Pin EVERY piece of scene state on entry.
const view =
  (labels, { reveal = 0, cut = 0, sig = 0, impact = 0, hudOn = 1 } = {}) =>
  ({ handles }) => {
    handles.set({ ms: MS_START, alpha: 1, reveal, cut, sig, impact, hudOn });
    handles.setLabels(labels);
  };

export default defineExplainer({
  ...meta,

  buildScene({ scene, stage }) {
    return buildTableSaw({ scene, stage });
  },

  stageOptions: { dof: true },

  steps: [
    {
      id: 'hook',
      heading: '1 · It stopped before the finger moved',
      body: 'An ordinary-looking cabinet table saw: a 10-inch blade at about 4000 rpm, its teeth passing at nearly 190 km/h. Watch the finger on the board. The moment it brushes a tooth, the spray of sawdust cuts off, the blade goes from 4000 rpm to zero and drops out of sight, and the whole saw jolts. It takes about 3 milliseconds. Even slowed down here, it is over in a blink.',
      hint: 'Drag to orbit · scroll to see how it knew.',
      camera: { position: [-1.69, 3.28, 1.19], target: [-0.1, 2.98, -0.1] },
      dofAperture: 0.00003,
      focus: ['Fingertip'],
      onEnter: view('exterior', { impact: 1 }),
      // a long approach with the blade a full-speed blur, a slight speed ramp
      // at the bite (the stop lasts ~0.2 s on screen), then a hold on the
      // empty slot until the flinch
      timeline: lap(12000, [
        [0.4, -40],
        [0.42, 0],
        [0.424, 0.55],
        [0.443, 3.2],
        [0.47, 12],
        [0.68, 190],
        [0.78, 260],
      ]),
    },
    {
      id: 'inside',
      heading: '2 · Under the table',
      body: 'Open the cabinet. A motor turns the blade through a belt, and the blade’s shaft, the arbor, rides on a cast-iron block that pivots at the back. Two small plates sit beside the blade without touching it. Behind the blade, a plastic cartridge is clipped to the block, its aluminium face a few millimetres from the teeth.',
      camera: { position: [-3.69, 2.63, -0.08], target: [-0.37, 2.27, -0.85] },
      focus: ['Brake cartridge', 'Coupling plates'],
      onEnter: view('inside', { reveal: 1, cut: 2 }),
      timeline: lap(12000, [
        [0.55, -14],
        [0.6, -1],
        [0.63, 0.6],
        [0.7, 3.2],
        [0.76, 12],
        [0.9, 230],
      ]),
    },
    {
      id: 'sense',
      heading: '3 · The blade is a sensor',
      body: 'One plate puts a small signal on the blade, about 12 volts pulsing 200,000 times a second, straight across the air gap: plate and blade together act as a capacitor. The plate on the other side reads it back. Dry wood barely conducts, so the board can feed through the teeth and the reading on the scope does not change.',
      hint: 'Wet or green timber can conduct enough to trip it.',
      camera: { position: [0.0, 2.5, 0.7], target: [-0.115, 2.57, 0.15] },
      dofAperture: 0.00015,
      focus: ['Drive plate · 200 kHz in', 'Sense plate'],
      onEnter: view('sense', { reveal: 1, sig: 1 }),
      timeline: lap(12000, [
        [0.62, -14],
        [0.7, -0.01],
        [0.76, 0.03],
        [0.82, 0.6],
        [0.88, 12],
        [0.95, 230],
      ]),
    },
    {
      id: 'touch',
      heading: '4 · Skin drains it',
      body: 'Your body is mostly salty water, which conducts, and it is big enough to act as a capacitor of its own. When a fingertip touches a tooth, part of the signal drains into it and the reading falls under the threshold. A tooth stays on a fingertip for only about 100 microseconds. If the signal stays low for 25 of them, the saw fires.',
      camera: { position: [-0.7, 3.18, 0.67], target: [-0.1, 2.96, 0.13] },
      dofAperture: 0.00022,
      focus: ['Skin drains the signal'],
      onEnter: view('touch', { sig: 1 }),
      timeline: lap(13000, [
        [0.2, -1],
        [0.3, -0.005],
        [0.62, 0.03],
        [0.7, 0.1],
        [0.78, 0.6],
        [0.86, 12],
        [0.94, 230],
      ]),
    },
    {
      id: 'fire',
      heading: '5 · A wire, a spring, a block of aluminium',
      body: 'Inside the cartridge, a spring squeezed to about 150 pounds pushes on an aluminium pawl. A lever holds the pawl back, and a fuse wire a quarter of a millimetre thick holds the lever. On the fire signal, a capacitor dumps a surge of current through that wire. It melts in microseconds, and the spring swings the pawl across its gap into the teeth.',
      hint: 'The fuse wire is drawn thicker than life so you can see it.',
      camera: { position: [0.81, 2.5, -0.11], target: [-0.05, 2.39, -0.32] },
      dofAperture: 0.00018,
      focus: ['Fuse wire · 0.25 mm', 'Spring · ~150 lb', 'Aluminium pawl'],
      onEnter: view('cartridge', { cut: 1 }),
      timeline: lap(13000, [
        [0.12, -0.5],
        [0.2, 0.01],
        [0.3, 0.03],
        [0.45, 0.08],
        [0.68, 0.55],
        [0.78, 3.2],
        [0.88, 30],
      ]),
    },
    {
      id: 'stop',
      heading: '6 · The blade stops, then drops',
      body: 'The teeth bite into the soft aluminium and jam. The blade goes from about 4000 rpm to nothing in under 5 milliseconds. All that spin has to go somewhere: it swings the whole arbor block down around its rear pivot, and the blade drops below the table. The motor’s power is cut at the same instant.',
      camera: { position: [-2.21, 2.62, -0.44], target: [-0.05, 2.52, -0.62] },
      focus: ['Pawl in the teeth', 'Arbor block drops'],
      onEnter: view('stop', { reveal: 1, cut: 2 }),
      timeline: lap(12000, [
        [0.2, -14],
        [0.28, -0.5],
        [0.34, 0.55],
        [0.5, 3.2],
        [0.68, 12],
        [0.85, 230],
      ]),
    },
    {
      id: 'nick',
      heading: '7 · A nick, not a finger',
      body: 'From touch to a stopped blade takes under 5 ms. A hand feeding a board at a normal pace moves about a millimetre and a half in that time, so the fingertip comes away with a small cut. A human reflex takes around 200 ms just to begin, forty times longer. Watch the hand: it only flinches long after the blade is gone.',
      hint: 'Resetting costs a new cartridge and usually a new blade. Makers demo it with a hot dog, which conducts much like a finger.',
      camera: { position: [-0.61, 3.12, 0.57], target: [-0.02, 2.99, 0.11] },
      dofAperture: 0.00008,
      focus: ['A nick, not a finger'],
      onEnter: view('nick', { reveal: 1 }),
      timeline: lap(12000, [
        [0.2, -14],
        [0.26, -0.5],
        [0.32, 0.6],
        [0.4, 3.2],
        [0.5, 12],
        [0.68, 190],
        [0.8, 260],
      ]),
    },
    {
      id: 'run',
      heading: '8 · Over before you flinch',
      body: 'Put it back together and run it again: a board, a finger, a signal that drops, a wire that melts, a spring, a block of aluminium. All of it over in 5 milliseconds, while your nerves are still working out what happened.',
      hint: 'Drag to orbit while it runs.',
      camera: { position: [3.9, 4.4, 6.0], target: [-0.4, 2.0, 0.6] },
      freeOrbit: true,
      onEnter: view(false),
      timeline: lap(9000, [
        [0.3, -14],
        [0.36, -1],
        [0.4, 0.6],
        [0.48, 3.2],
        [0.56, 12],
        [0.8, 230],
      ]),
    },
  ],
});
