import { defineExplainer } from '../../framework/index.js';
import { clamp01, win, TAU } from '../../framework/motion.js';
import meta from './meta.js';
import { buildSkyshot } from './model.js';

// Reveal story: the sealed rocket in its bottle -> cut in half -> the fuse
// lights the INSIDE of the core -> the core wall burns outward and the gas
// leaves through the narrow throat -> the stick is a tail fin -> the delay
// that has been burning since ignition -> the burst at the top -> the whole
// flight, sealed again.
//
// CAMERAS sit on the +z side (the cutaway keeps the back half, so section faces
// face the lens) and target a point LEFT of the rocket, pushing it into the
// right two-thirds, clear of the text panel. The "in flight" steps hold the
// rocket far above the plinth (model HOLD_Y) with air streaks for motion.
//
// LOOPS: every step is one linear tween of a local t. Continuous phases
// (`flow`, sway) advance whole cycles per lap; one-shot events (fuse, ignition,
// burst) are choreographed demos that start and end on the same cold pose —
// glow dims to zero BEFORE any scalar resets, so the wrap never pops a lit
// surface. Cycle counts are odd: verify.mjs samples at 20% and 70% of a lap.

const view =
  ({ labels = false, ...pose }) =>
  ({ handles }) => {
    handles.pin(pose);
    handles.setLabels(labels);
  };

const lap = (duration, fn) => ({ tl, handles }) => {
  const s = { t: 0 }; // LOCAL tween state — never shared across steps
  tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.set(fn(s.t)) });
};

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildSkyshot({ scene });
  },

  steps: [
    {
      id: 'sealed',
      heading: 'One fuse, three timers',
      body: 'A skyshot rocket has no switch, no battery and no moving parts. Everything it does in the next few seconds is already packed inside this paper tube, in the order it will happen: leave the bottle, climb, coast, burst. Once the green fuse is lit, the only thing left to decide is when each part catches fire, and that is set by how fast powder burns.',
      hint: 'Drag to orbit · scroll to cut it open.',
      camera: { position: [1.5, 2.3, 4.3], target: [-0.52, 1.85, 0] },
      dofAperture: 0.00002,
      onEnter: view({ labels: 'exterior' }),
      timeline: lap(9000, (t) => ({ spin: 0.5 * Math.sin(TAU * t) })),
    },
    {
      id: 'inside',
      heading: 'Cut it in half',
      body: 'From the bottom up: a clay nozzle with a narrow throat. A column of pressed black powder with a cone-shaped hole up its middle. A short solid plug above the tip of that hole, which is the delay. A clay cap with a pin-hole through it, called the passfire. Then the head, packed with a loose bursting charge and a ring of pellets called stars. Each layer catches fire only when the burn below reaches it.',
      camera: { position: [0.42, 3.0, 1.55], target: [-0.3, 2.9, 0] },
      dofAperture: 0.00012,
      focus: ['Hollow core'],
      onEnter: view({ reveal: 1, labels: 'internal' }),
      timeline: lap(8000, (t) => ({ spin: 0.22 * Math.sin(TAU * t) })),
    },
    {
      id: 'ignite',
      heading: 'It lights from the inside',
      body: 'The fuse does not stop at the bottom of the powder. It runs up through the nozzle and into the hollow core, so when the spark gets there, flame flashes up the whole inside of the hole at once. The rocket starts its burn on the largest surface it has, all of it, in a fraction of a second.',
      camera: { position: [0.3, 2.62, 1.05], target: [-0.2, 2.6, 0] },
      dofAperture: 0.00016,
      focus: ['Fuse', 'Flame front'],
      onEnter: view({ reveal: 1, labels: 'ignite' }),
      timeline: lap(6500, (t) => {
        const out = 1 - win(t, 0.86, 0.95); // everything dims before the reset
        const reset = t > 0.975;
        return {
          fuse: reset ? 0 : clamp01((t - 0.06) / 0.44),
          ash: 1 - win(t, 0.9, 0.975),
          ignite: reset ? 0 : win(t, 0.42, 0.56),
          glow: win(t, 0.42, 0.5) * out,
          burn: reset ? 0 : 0.12 * win(t, 0.55, 0.9),
          thrust: 0.6 * win(t, 0.52, 0.58) * out,
          delayGlow: win(t, 0.55, 0.6) * out,
          flow: t * 9,
        };
      }),
    },
    {
      id: 'thrust',
      heading: 'The hole is the engine',
      body: 'Powder burns layer by layer at a steady pace, so the amount of gas depends on how much surface is burning. A solid stick of powder would burn only on its end. The core gives it a whole cone of wall instead, all burning outward at once. That gas has one way out, the narrow clay throat, so it leaves as a fast jet and pushes the rocket the other way. Burning flecks of charcoal ride out with it, which is the gold trail you see. In about a second the walls are gone and the push is over.',
      hint: 'Watch the hole widen as the wall burns back.',
      camera: { position: [0.35, 6.1, 1.45], target: [-0.3, 6.05, 0] },
      dofAperture: 0.0001,
      focus: ['Burning core wall', 'Narrow throat'],
      onEnter: view({ reveal: 1, mode: 'hold', ignite: 1, wind: 0.8, fuseVisible: 0, labels: 'thrust' }),
      timeline: lap(6000, (t) => {
        const env = win(t, 0, 0.05) * (1 - win(t, 0.84, 0.9));
        const b = clamp01((t - 0.02) / 0.84);
        return {
          ignite: 1,
          burn: 0.04 + 0.96 * b,
          glow: env,
          thrust: env,
          delay: 0.35 * b,
          delayGlow: win(t, 0, 0.04) * (1 - win(t, 0.9, 0.96)),
          wind: 0.8,
          flow: t * 13,
        };
      }),
    },
    {
      id: 'stability',
      heading: 'The stick is a tail fin',
      body: 'A rocket with no fins tumbles. Here most of the weight is up in the motor and head, so the balance point sits right by the nozzle, while most of the surface the air can push on is the long stick trailing below it. When a gust tips the nose, the air hits the stick side-on and pushes the tail back into line, the way a weathervane swings round to face the wind. Arrows carry feathers at the back for the same reason.',
      camera: { position: [0.9, 5.6, 4.2], target: [-0.62, 5.4, 0] },
      dofAperture: 0.00002,
      focus: ['Centre of mass', 'Air pushes the tail back'],
      onEnter: view({ mode: 'hold', thrust: 1, wind: 1, forces: 1, fuseVisible: 0, labels: 'stability' }),
      timeline: lap(7500, (t) => {
        // three gusts per lap, alternating sides; phase-shifted so a gust is
        // peaking at the 30% review/verify sample (seamless: same g, tau at 0 and 1)
        const x = 3 * (t - 0.25);
        const g = ((Math.floor(x) % 3) + 3) % 3;
        const tau = x - Math.floor(x);
        const sign = g === 1 ? -1 : 1;
        return {
          wobble: sign * 0.32 * Math.exp(-3 * tau) * Math.sin(3 * Math.PI * tau),
          thrust: 1,
          wind: 1,
          forces: 1,
          flow: t * 15,
        };
      }),
    },
    {
      id: 'delay',
      heading: 'The timer started at ignition',
      body: 'The solid plug above the core caught fire the moment the flame reached the top of the hole, and it has been burning ever since. It burns on one face only, so it creeps upward slowly. Once the core burns out the push stops, and the rocket keeps climbing on its own momentum, slowing as it goes. The plug is just long enough that the flame reaches the pin-hole at about the moment the rocket stops rising. Then fire goes through the passfire into the head.',
      camera: { position: [0.22, 6.36, 0.85], target: [-0.18, 6.4, 0] },
      dofAperture: 0.00018,
      focus: ['Delay burning', 'Passfire'],
      onEnter: view({ reveal: 1, mode: 'hold', ignite: 1, burn: 1, delay: 0.35, wind: 0.35, fuseVisible: 0, labels: 'delay' }),
      timeline: lap(7000, (t) => ({
        ignite: 1,
        burn: 1,
        delay: 0.35 + 0.65 * clamp01((t - 0.03) / 0.72),
        delayGlow: win(t, 0, 0.03) * (1 - win(t, 0.76, 0.8)),
        passfire: win(t, 0.73, 0.76) * (1 - win(t, 0.8, 0.86)),
        charge: win(t, 0.77, 0.81) * (1 - win(t, 0.9, 0.96)),
        wind: 0.35,
        flow: t * 7,
      })),
    },
    {
      id: 'burst',
      heading: 'The burst at the top',
      body: 'Flame through the pin-hole lights the bursting charge. Sealed inside the head, it burns fast enough to split the paper open and throw the stars outward, already burning. Each star gets its colour from a metal salt mixed into it: strontium burns red, barium green, and charcoal throws gold sparks. The empty motor falls away. Because the burst comes near the top of the climb, the rocket is barely moving when it opens, so the stars spread into an even ball.',
      camera: { position: [1.2, 6.3, 5.6], target: [-1.2, 6.3, 0] },
      dofAperture: 0.00002,
      focus: ['Stars'],
      onEnter: view({ mode: 'hold', wind: 0.25, fuseVisible: 0, labels: 'burst' }),
      timeline: lap(7000, (t) => {
        const fresh = t >= 0.72; // a new rocket coasts up into frame for the wrap
        let rise = 0;
        let wobble = 0;
        if (t > 0.16 && t < 0.72) {
          rise = -26 * (t - 0.16) ** 2;
          wobble = 1.4 * (t - 0.16);
        }
        if (fresh) rise = -3 * (1 - (t - 0.72) / 0.28) ** 2;
        const bt = t >= 0.1 ? (t - 0.1) / 0.62 : -1;
        return {
          burst: bt > 1 ? -1 : bt,
          open: fresh ? 0 : win(t, 0.1, 0.125),
          rise,
          wobble,
          bodyVisible: t < 0.55 || fresh ? 1 : 0,
          wind: 0.25,
          flow: t * 5,
        };
      }),
    },
    {
      id: 'flight',
      heading: 'The whole flight',
      body: 'About a second of thrust, a couple of seconds of coasting on the delay, then the burst. Nothing inside it measures time. The fuse, the core and the delay are all powder burning at a known speed, stacked in the order they need to go, and the passfire carries the last flame into the head. One fuse. Three timers. No electronics.',
      hint: 'Drag to orbit while it flies. Launch from a bottle on open ground, step well back, and never hold one.',
      camera: { position: [2.6, 4.3, 10.6], target: [-1.6, 4.7, 0] },
      dofAperture: 0.00002,
      freeOrbit: true,
      onEnter: view({ finale: 0 }),
      timeline: lap(10000, (t) => ({ finale: t })),
    },
  ],
});
