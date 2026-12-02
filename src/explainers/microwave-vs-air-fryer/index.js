import { defineExplainer } from '../../framework/index.js';
import { TAU } from '../../framework/motion.js';
import meta from './meta.js';
import { buildComparison } from './model.js';

// A side-by-side comparison: both machines are on screen in every step and run
// in parallel, so each idea reads as "this one does X, that one Y". Every
// camera is straight-on from the front (no yaw), like a showroom row — only
// height and distance change between steps.
// Story: two sealed boxes, one plate of fries each -> what is inside -> the
// microwave heats the water -> the air fryer heats the air -> one fry from each,
// cut open -> which one to buy.
//
// Seamless loops: every step drives ONE linear 0-1 phase `t`. The turntable and
// the fan advance WHOLE turns per lap, and every flowT consumer in the model
// runs whole cycles of it, so every lap ends on its start pose.

// Every scalar the model owns, so each step pins ALL of them (pre-flight #4).
const DEFAULTS = {
  reveal: 0,
  mwTurn: 0,
  mwOn: 0,
  waves: 0,
  mwHeat: 0,
  mwWet: 0,
  afFan: 0,
  afOn: 0,
  afBrown: 0.15,
  flowT: 0,
  insert: 0,
  dish: 0,
  serve: 0,
};

const view =
  ({ labels = false, ...rest }) =>
  ({ handles }) => {
    handles.set({ ...DEFAULTS, ...rest });
    handles.setLabels(labels);
  };

// One linear phase per lap. turns / fanTurns are whole.
function run({ duration, turns = 1, fanTurns = 15 }) {
  return ({ tl, handles }) => {
    const s = { t: 0 }; // LOCAL state — never share tween targets across steps
    tl.add(s, {
      t: 1,
      duration,
      ease: 'linear',
      onUpdate: () =>
        handles.set({
          flowT: s.t,
          mwTurn: s.t * turns * TAU,
          afFan: s.t * fanTurns * TAU,
        }),
    });
  };
}

const BOTH_ON = { reveal: 1, mwOn: 1, waves: 1, mwHeat: 1, afOn: 1 };

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildComparison({ scene });
  },

  steps: [
    {
      id: 'sealed',
      heading: 'One plate of fries, two boxes',
      body: "The same plate of last night's fries, about to be reheated two ways. On the left, a microwave: a minute and a half. On the right, an air fryer set to 200 °C: about five minutes. The microwave hands them back hot and limp. The air fryer hands them back crunchy. The difference comes down to what each box actually heats.",
      hint: 'Drag to orbit · scroll to look inside both.',
      camera: { position: [-2.22, 3.13, 9.43], target: [-2.22, 0.78, 0.03] },
      dofAperture: 0.00003,
      onEnter: view({ labels: 'exterior', mwOn: 1 }),
      timeline: run({ duration: 7000 }),
    },
    {
      id: 'inside',
      heading: 'A radio transmitter and a fan heater',
      body: 'Take the cases off. The microwave is a radio transmitter in a metal box. A transformer steps the mains up to a couple of thousand volts for the magnetron, which turns it into radio waves at 2.45 gigahertz, and a short metal duct pipes them into the cooking box. The air fryer is much simpler: a heating coil with a fan above it, over a pan with a perforated basket inside.',
      camera: { position: [-1.45, 2.24, 8.4], target: [-1.45, 0.76, 0.02] },
      dofAperture: 0.00003,
      focus: ['Magnetron: makes 2.45 GHz', 'Fan over a ~1,500 W coil'],
      onEnter: view({ reveal: 1, labels: 'inside' }),
      timeline: run({ duration: 7000, fanTurns: 5 }),
    },
    {
      id: 'microwave',
      heading: 'The microwave heats the water',
      body: 'The waves bounce around the metal box until something absorbs them. Water does. Its molecules are lopsided, so they twist back and forth with the field, and that jostling is heat. The waves reach a couple of centimetres into food, so a fry warms all the way through at once, while the air in the box stays cool. The bouncing waves overlap into fixed hot spots about 6 cm apart, which is why the plate turns.',
      camera: { position: [-1.36, 1.61, 8.02], target: [-1.36, 0.77, 0] },
      dofAperture: 0.00004,
      focus: ['Water in food absorbs them'],
      onEnter: view({ ...BOTH_ON, labels: 'micro', mwWet: 0.4, afOn: 0.45 }),
      timeline: run({ duration: 6000 }),
    },
    {
      id: 'air-fryer',
      heading: 'The air fryer heats the air',
      body: 'The coil heats the air to about 200 °C and the fan throws it outward and down the gap between basket and pan. The star moulded into the pan floor turns it back up through the holes in the basket, past every fry and back to the fan, over and over. That hot air only ever touches the outside of the food. Heat reaches the middle the slow way, soaking in from the skin.',
      camera: { position: [-1.36, 3.63, 7.73], target: [-1.36, 0.77, 0.03] },
      dofAperture: 0.00004,
      focus: ['Fan throws it down the sides'],
      onEnter: view({ ...BOTH_ON, labels: 'air', mwWet: 0.6, afBrown: 0.7, waves: 0.35 }),
      timeline: run({ duration: 6000 }),
    },
    {
      id: 'fry',
      heading: 'Cut one fry from each',
      body: 'Heated from inside, the microwaved fry turns its water to steam, and the steam pushes out into the crust. While a surface is wet it cannot get much past 100 °C, and browning, the reaction that makes food golden and crisp, needs about 140 °C. So the crust goes soft. In the air fryer, dry 200 °C air carries the steam away as fast as it appears. The skin dries, passes 140 °C and browns, and the middle heats last.',
      camera: { position: [-1.45, 2.42, 8.5], target: [-1.45, 1.5, -0.01] },
      dofAperture: 0.00003,
      focus: ['Skin stuck near 100 °C: wet', 'Crust passes 140 °C: browns'],
      onEnter: view({ ...BOTH_ON, labels: 'fry', mwWet: 1, afBrown: 0.95, insert: 1 }),
      timeline: run({ duration: 6000 }),
    },
    {
      id: 'buy',
      heading: 'So which one should you buy?',
      body: "Buy a microwave if you mostly reheat leftovers, soup, rice or coffee, or defrost things: it is the fastest, and for small portions it uses the least electricity. Buy an air fryer if you want food to crunch: fries, wings, frozen snacks, roast vegetables, yesterday's pizza. Cooking for a family, or doing both? Plenty of kitchens end up with one of each. It comes down to whether you want to heat the water or heat the air.",
      hint: 'Short on space? A combination microwave with a convection fan does both, though a small air fryer usually crisps faster.',
      camera: { position: [-1.45, 3.04, 9.27], target: [-1.45, 0.78, 0.04] },
      dofAperture: 0.00003,
      freeOrbit: true,
      onEnter: view({ labels: 'buy', mwOn: 1, mwHeat: 1, afOn: 1, afBrown: 1, dish: 1, serve: 1 }),
      timeline: run({ duration: 5000 }),
    },
  ],
});
