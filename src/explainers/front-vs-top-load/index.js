import { defineExplainer } from '../../framework/index.js';
import { TAU } from '../../framework/motion.js';
import meta from './meta.js';
import { buildWasherComparison } from './model.js';

// A side-by-side comparison: both machines are on screen in every step and run
// in parallel, so each idea is always shown as "this one does X, that one Y".
// Every camera is straight-on from the front (no yaw), both machines in a
// row like a showroom lineup — the comparison reads at a glance.
// Story: two sealed boxes -> the same drum-in-a-tub with the axis turned 90
// degrees (and what gravity does to each) -> how each one moves the clothes ->
// the two fill levels -> both spins -> sealed again, running.
//
// Seamless loops: every step drives ONE linear 0-1 phase `t`. The front drum
// and the top basket advance WHOLE turns per lap, the agitator is A*sin of a
// whole number of strokes, the top loader's rollover runs whole cycles, and
// `flow` (droplets, slosh) is t itself — so every lap ends on its start pose.

const AGIT_AMP = 1.25; // rad either side — a ~145 deg stroke

// Every scalar the model owns, so each step pins ALL of them (pre-flight #4).
const DEFAULTS = {
  reveal: 0,
  axisVis: 0,
  flow: 0,
  tlBasket: 0,
  tlAgit: 0,
  tlRoll: 0,
  tlRest: 0,
  tlSpin: 0,
  tlFill: 0,
  flDrum: 0,
  flSpin: 0,
  flFill: 0,
  sprayVis: 0,
  shake: 0,
};

const view =
  ({ labels = false, ...rest }) =>
  ({ handles }) => {
    handles.set({ ...DEFAULTS, ...rest });
    handles.setLabels(labels);
  };

// One linear phase per lap. flTurns / basketTurns / strokes / rolls are whole.
function run({ duration, flTurns = 0, basketTurns = 0, strokes = 0, rolls = 0 }) {
  return ({ tl, handles }) => {
    const s = { t: 0 }; // LOCAL state — never share tween targets across steps
    tl.add(s, {
      t: 1,
      duration,
      ease: 'linear',
      onUpdate: () =>
        handles.set({
          flow: s.t,
          flDrum: s.t * flTurns * TAU,
          tlBasket: s.t * basketTurns * TAU,
          tlAgit: AGIT_AMP * Math.sin(s.t * strokes * TAU),
          tlRoll: s.t * rolls,
        }),
    });
  };
}

const WASH = { tlFill: 1, flFill: 1 };

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildWasherComparison({ scene });
  },

  steps: [
    {
      id: 'sealed',
      heading: 'Same job, two doors',
      body: 'Two washers, both 27 inches wide, both doing the same work: wet the clothes, push soapy water through them, rinse, then throw the water back out. One opens on top and one opens on the front. That looks like a styling choice. Underneath, it decides which way the drum points, and that decides how much water the machine needs.',
      hint: 'Drag to orbit · scroll to look inside both.',
      camera: { position: [-1.27, 4.28, 6.03], target: [-1.27, 1.17, 0.01] },
      dofAperture: 0.00003,
      onEnter: view({ labels: 'exterior', ...WASH }),
      timeline: run({ duration: 6000, flTurns: 2, strokes: 5, rolls: 1 }),
    },
    {
      id: 'axis',
      heading: 'The same drum, turned ninety degrees',
      body: "Take the cabinets off and both are built the same way: a perforated steel drum that turns inside a plastic tub, and the tub holds the water. The top loader's drum stands upright. The front loader's lies on its side, pointing straight at you. Turn both slowly and watch the clothes. Upright, gravity points along the axis, so the load just sits on the floor and rides round like passengers on a carousel. On its side, gravity points across the axis, and every turn carries the clothes up the wall and drops them.",
      camera: { position: [-1.25, 2.88, 6.46], target: [-1.25, 1.22, -0.01] },
      dofAperture: 0.00004,
      focus: ['Gravity: along the axis', 'Gravity: across the axis'],
      onEnter: view({ reveal: 1, axisVis: 1, tlRest: 1, labels: 'axis' }),
      timeline: run({ duration: 6000, flTurns: 2, basketTurns: 2 }),
    },
    {
      id: 'front',
      heading: 'Front loader: gravity does the scrubbing',
      body: 'Three ridges inside the front drum catch the clothes, carry them up the wall and let go near the top. The load falls back through the water and slaps into the bottom, which flexes the fabric and forces soapy water in and out of the weave. All the drum has to do is keep that fall going, so it turns slowly, around 50 rpm. The clothes are carried through the water rather than floating in it, so the water only has to fill the bottom of the drum.',
      camera: { position: [-1.23, 1.36, 6.24], target: [-1.23, 1.18, 0] },
      dofAperture: 0.00005,
      focus: ['Lifters carry the load up'],
      onEnter: view({ reveal: 1, labels: 'front', ...WASH }),
      timeline: run({ duration: 4400, flTurns: 3, strokes: 4, rolls: 1 }),
    },
    {
      id: 'top',
      heading: 'Top loader: a post has to do the work',
      body: "Upright, the basket can't lift anything. So a classic top loader holds the basket still and twists a finned post in the middle back and forth instead. The fins at its base shove the load outward along the floor, the clothes rise up the wall, and they get pulled back down the middle. That rolling only works if the clothes can move freely, which means floating them, which means filling the tub until the whole load is under water.",
      camera: { position: [-1.23, 5.46, 4.86], target: [-1.23, 1.22, -0.02] },
      dofAperture: 0.00004,
      focus: ['Agitator — twists back and forth'],
      onEnter: view({ reveal: 1, labels: 'top', ...WASH }),
      timeline: run({ duration: 4800, flTurns: 3, strokes: 4, rolls: 1 }),
    },
    {
      id: 'water',
      heading: 'Fill them both and compare',
      body: 'Here are the two fill levels side by side. The front loader wets a load with roughly 10 to 15 gallons. A classic agitator top loader floats the same load in 30 to 40, about three times as much. Most of the energy a washer uses goes into heating its water, so the gap shows up on the power bill as well as the water bill.',
      hint: 'High-efficiency top loaders swap the tall post for a low impeller plate and get down to about 15–20 gallons, between the two.',
      camera: { position: [-1.23, 1.44, 6.14], target: [-1.23, 1.22, 0] },
      dofAperture: 0.00003,
      onEnter: view({ reveal: 1, labels: 'water', ...WASH }),
      timeline: run({ duration: 4800, flTurns: 3, strokes: 4, rolls: 1 }),
    },
    {
      id: 'spin',
      heading: 'Then both throw the water out',
      body: "To finish, the wash water drains away and each drum spins up, so the water flies off the fabric and out through the holes. In the top loader a clutch locks the basket to the agitator, and the motor underneath spins them together at around 700 rpm, about 150 times gravity at the wall. The front loader goes to around 1,300 rpm, roughly 500 g, so its clothes come out noticeably drier and spend less time in the dryer. The top loader's tub hangs from four rods at the cabinet corners, so it can sway instead of shaking the cabinet.",
      camera: { position: [-1.23, 1.49, 6.17], target: [-1.23, 1.05, 0] },
      dofAperture: 0.00004,
      focus: ['~1,300 rpm ≈ 500 g', '~700 rpm ≈ 150 g'],
      onEnter: view({ reveal: 1, labels: 'spin', tlSpin: 1, flSpin: 1, sprayVis: 1, shake: 1 }),
      timeline: run({ duration: 3200, flTurns: 12, basketTurns: 6 }),
    },
    {
      id: 'run',
      heading: 'Run them both',
      body: "The top loader finishes sooner, costs less, and saves you bending down. The front loader uses about a third of the water and less energy heating it, and spins clothes drier. The catch is the rubber seal around its door, which stays damp, so leave the door open between loads. Under all of that is one difference: the same drum, turned ninety degrees.",
      hint: 'Drag to orbit while they run.',
      camera: { position: [-1.27, 5.53, 5.35], target: [-1.27, 1.23, -0.02] },
      dofAperture: 0.00003,
      freeOrbit: true,
      onEnter: view({ ...WASH }),
      timeline: run({ duration: 3600, flTurns: 3, strokes: 3, rolls: 1 }),
    },
  ],
});
