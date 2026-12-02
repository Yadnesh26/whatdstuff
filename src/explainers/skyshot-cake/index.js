import { defineExplainer } from '../../framework/index.js';
import { clamp01, win, TAU } from '../../framework/motion.js';
import meta from './meta.js';
import { buildSkyshotCake } from './model.js';

// Reveal story: the sealed box -> thirty paper mortars under the wrapper ->
// one tube cut in half -> the fuse is the clock (plan section, the burn walks
// the grid) -> each tube is a mortar (lift, slow motion) -> the shell's own
// time fuse burns while it climbs -> the burst -> the whole box, sealed again.
//
// CAMERAS sit on the +z side (the cut tube keeps its back half, so its section
// faces the lens) and target a point LEFT of the subject, pushing it into the
// right two-thirds, clear of the text panel. The "in the air" steps hold one
// shell far above the box (model HOLD_Y) with streaks for relative wind.
//
// LOOPS: every step is one linear tween of a local t, and every frame PINS the
// whole pose (defaults + the step's base + the lap function), so a step seeked
// without activation still poses correctly. One-shot events (fuse, lift,
// burst) are choreographed demos that dim before any scalar resets and re-arm
// with a fade, so the wrap never pops a lit surface.

const view =
  (base, labels = false) =>
  ({ handles }) => {
    handles.pin(base);
    handles.setLabels(labels);
  };

const lap = (base, duration, fn) => ({ tl, handles }) => {
  const s = { t: 0 }; // LOCAL tween state — never shared across steps
  tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.pin({ ...base, ...fn(s.t, handles) }) });
};

const SEALED = {};
const BARE = { wrap: 0 };
const CUT = { wrap: 0, cut: 1 };
const SECTION = { wrap: 0, section: 1 };
const CLIMB = { mode: 'hold', hold: 'cut' };
const BURST = { mode: 'hold', hold: 'full' };

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildSkyshotCake({ scene });
  },

  steps: [
    {
      id: 'sealed',
      heading: 'Thirty shots, one match',
      body: 'A sky shot box is printed card with a paper top and a single green fuse coming out of one side. Light that fuse and the box throws thirty shells into the sky, one after another, for about half a minute. There is no battery in it, no switch and no clockwork. All of the timing is already built into what sits under the wrapper.',
      hint: 'Drag to orbit · scroll to strip the wrapper.',
      camera: { position: [2.12, 2.26, 5.25], target: [-1.63, 0.8, 0.1] },
      dofAperture: 0.00002,
      onEnter: view(SEALED, 'exterior'),
      timeline: lap(SEALED, 10000, (t) => ({ spin: 0.35 * Math.sin(TAU * t) })),
    },
    {
      id: 'tubes',
      heading: 'Thirty paper mortars',
      body: 'Under the wrapper is a block of thirty rolled paper tubes, glued side by side on a card base and closed at the top with paper caps. Each tube is a small mortar holding one shell. The columns stand in pairs with a narrow gap between them, and down at the very bottom of each gap runs the fuse.',
      camera: { position: [2.0, 3.0, 3.6], target: [-0.75, 0.75, 0] },
      dofAperture: 0.00002,
      focus: ['Rolled paper tube'],
      onEnter: view(BARE, 'tubes'),
      timeline: lap(BARE, 9000, (t) => ({ spin: 0.22 * Math.sin(TAU * t) })),
    },
    {
      id: 'inside',
      heading: 'Cut one tube in half',
      body: 'From the bottom up: a clay plug that seals the floor. A layer of lift charge, the powder that will throw the shell. A hole in the wall where the fuse comes in. Then the shell itself, a paper ball lined with coloured pellets called stars around a core of burst charge. The shell carries its own short fuse, and it points down into the lift charge.',
      camera: { position: [1.07, 0.75, 1.49], target: [0.54, 0.5, 0.57] },
      dofAperture: 0.00014,
      focus: ['Time fuse'],
      onEnter: view(CUT, 'internal'),
      timeline: lap(CUT, 8000, (t) => ({ spin: 0.1 * Math.sin(TAU * t) })),
    },
    {
      id: 'chain',
      heading: 'The fuse is the clock',
      body: 'Sliced off at the base, the block shows the fuse snaking down one gap, round the end, and back up the next. Each tube has a short branch leaving the main fuse and running into its port. The burn moves at a steady pace, so a tube fires when the burn reaches its branch, and the gap between two shots is just the length of fuse between two branches. Where the fuse loops round the end of a row there is more of it, and a longer pause.',
      hint: 'Sped up. In a real box each gap is about a second of fuse.',
      camera: { position: [1.1, 3.4, 2.7], target: [-0.55, 0.3, 0.05] },
      dofAperture: 0.00002,
      focus: ['Burning front'],
      onEnter: view(SECTION, 'chain'),
      timeline: lap(SECTION, 18000, (t) => ({ seq: t })),
    },
    {
      id: 'lift',
      heading: 'Every tube is a mortar',
      body: 'Fire comes through the port and lights the lift charge. Burning powder makes hot gas far faster than it can leak out. The clay floor holds and the walls hold, so the only thing that can move is the shell. The gas throws it up the tube and out of the mouth like a cannonball. The same flash lights the shell’s time fuse on its way out.',
      hint: 'Slow motion. In a real tube this takes a fraction of a second.',
      camera: { position: [1.87, 1.63, 3.07], target: [0.25, 1.12, 0.72] },
      dofAperture: 0.00006,
      focus: ['Lift charge', 'Hot gas'],
      onEnter: view(CUT, 'lift'),
      timeline: lap(CUT, 7000, (t, h) => {
        const uj = h.constants.F_UJ;
        const live = t >= 0.2 && t < 0.8;
        return {
          spark: t < 0.22 ? 1 : 0,
          fuse: uj + 0.035 * (Math.min(t, 0.22) / 0.09 - 1),
          stubF: clamp01((t - 0.09) / 0.1),
          ash: win(t, 0, 0.05) * (1 - win(t, 0.82, 0.95)),
          lift: win(t, 0.19, 0.21) * (1 - win(t, 0.42, 0.55)),
          liftLeft: clamp01(1 - 0.96 * win(t, 0.2, 0.34) + 0.96 * win(t, 0.8, 0.95)),
          gas: win(t, 0.2, 0.22) * (1 - win(t, 0.4, 0.5)),
          rise: t >= 0.22 && t < 0.8 ? 1.6 * ((Math.min(t, 0.45) - 0.22) / 0.2) ** 2 : 0,
          shellVisible: t < 0.45 || t >= 0.8 ? 1 : 0,
          shellFade: t >= 0.8 ? Math.max(0.001, win(t, 0.8, 0.95)) : 1,
          tf: live ? 0.2 * clamp01((t - 0.2) / 0.3) : 0,
          tfGlow: live ? win(t, 0.2, 0.22) : 0,
          capF: t < 0.37 ? 1 : t >= 0.8 ? Math.max(0.001, win(t, 0.8, 0.95)) : 0,
          muzzle: win(t, 0.365, 0.38) * (1 - win(t, 0.39, 0.48)),
          flow: t * 9,
        };
      }),
    },
    {
      id: 'climb',
      heading: 'The second timer',
      body: 'Once the shell leaves the tube, nothing pushes it. It climbs on the speed it left with, slowing all the way up, while its time fuse burns inward from the outside, spitting a faint trail of sparks. The fuse is just long enough to reach the burst charge at about the moment the shell stops rising. That is why the burst comes near the top of the climb.',
      camera: { position: [0.146, 7.018, 0.582], target: [-0.107, 7, 0.027] },
      dofAperture: 0.00016,
      focus: ['Time fuse burning'],
      onEnter: view(CLIMB, 'climb'),
      timeline: lap(CLIMB, 6500, (t) => {
        const tc = Math.min(t, 0.8);
        return {
          wind: t < 0.8 ? 1 - t / 0.8 : 0,
          windPhase: 5 * (tc - (tc * tc) / 1.6), // two whole streak cycles per lap
          holdTf: 0.25 + 0.75 * clamp01(t / 0.78),
          holdTfGlow: 1 - win(t, 0.86, 0.95),
          charge: win(t, 0.76, 0.8) * (1 - win(t, 0.88, 0.96)),
          flow: t * 7,
        };
      }),
    },
    {
      id: 'burst',
      heading: 'The burst',
      body: 'The burst charge fires inside the sealed paper ball. The ball splits, and the stars are flung out in every direction, already burning. Each star’s colour comes from a metal salt in its mix: strontium burns red, barium green, copper blue. Because the shell bursts near the top of its climb it is barely moving, so the stars spread into an even ball.',
      camera: { position: [0.85, 6.9, 5.64], target: [-1.31, 6.9, 0.2] },
      dofAperture: 0.00002,
      focus: ['Burning stars'],
      onEnter: view(BURST, 'burst'),
      timeline: lap(BURST, 7000, (t) => {
        const incoming = t >= 0.86 || t < 0.12;
        const s = t + 0.14 - Math.floor(t + 0.14); // 0 .. 0.26 while the next shell coasts in
        return {
          hold: incoming || t < 0.32 ? 'full' : 'none',
          holdRise: incoming ? -2.4 * ((0.26 - s) / 0.26) ** 2 : 0,
          holdTf: incoming ? 0.75 + 0.25 * (s / 0.26) : 1,
          holdTfGlow: incoming ? 1 : 0,
          open: t >= 0.12 && t < 0.86 ? win(t, 0.12, 0.15) : 0,
          burst: t >= 0.12 && t < 0.84 ? (t - 0.12) / 0.7 : -1,
          wind: incoming ? 0.4 * win(s, 0, 0.05) * ((0.26 - s) / 0.26) : 0,
          windPhase: t * 3,
          flow: t * 7,
        };
      }),
    },
    {
      id: 'show',
      heading: 'Thirty mortars. One match.',
      body: 'Light it once and the burn walks the grid, lane by lane, each branch handing fire to its own tube in turn. Thirty lift charges, thirty time fuses, thirty bursts, and nothing times any of it except lengths of fuse burning at a known speed. Thirty mortars. One match.',
      hint: 'Drag to orbit. Set it on flat open ground, light it at arm’s length, step well back, and never lean over a box that has not finished.',
      camera: { position: [2.7, 3.7, 12.2], target: [-2.5, 2.6, 0.6] },
      dofAperture: 0.00002,
      freeOrbit: true,
      onEnter: view({ finale: 0 }),
      timeline: lap({}, 30000, (t) => ({ finale: t })),
    },
  ],
});
