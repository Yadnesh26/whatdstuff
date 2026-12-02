import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildBoat } from './model.js';

// Story (see story.js): the loaded ship riding the swell, the same steel as a
// sinking cube, pressure growing with depth, Archimedes' displaced water,
// the air inside, loading down to the load line, why it rights itself, run.
//
// Seamless loops: every step drives ONE scalar, setPhase(u); every motion in
// model.js is a whole cycle of it (see the loop notes in model.js's header).

// Pin ALL scene state on entering a step (pre-flight #4).
const view =
  (state, labels = false) =>
  ({ handles }) => {
    handles.set({ sea: 1, load: 1, propTurns: 0, reveal: 0, xray: false, u: 0, ...state });
    handles.setLabels(labels);
  };

function phaseLoop(duration) {
  return ({ tl, handles }) => {
    const s = { t: 0 }; // LOCAL state — never share tween targets across steps
    tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.setPhase(s.t) });
  };
}

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene, stage }) {
    return buildBoat({ scene, stage });
  },

  steps: [
    {
      id: 'ship',
      heading: '4,200 tonnes, sitting on water',
      body: 'This is an ordinary 80-metre coastal cargo ship, loaded with 105 containers. With its cargo, it weighs about 4,200 tonnes. Most of that is steel, and steel sinks. Yet it rides the swell like a cork, with just over five metres of hull below the surface.',
      hint: 'Drag to orbit · scroll to sink into it.',
      camera: { position: [2.21, 2.39, 5.73], target: [-1.28, 0.81, 0.55] },
      dofAperture: 0.00003,
      focus: ['Waterline'],
      onEnter: view({ mode: 'hero' }, 'exterior'),
      timeline: phaseLoop(9000),
    },
    {
      id: 'steel',
      heading: 'The same steel, as a block, sinks',
      body: 'The hull is built from about 1,100 tonnes of steel plate. Squash that plate into a solid block and you get this cube, about 5 metres on a side, sitting on the seabed. Steel is almost eight times denser than water. The block and the ship are made of exactly the same material, so the material is not the difference.',
      camera: { position: [2.99, 1.51, 5.32], target: [-0.47, 0.68, 0.8] },
      dofAperture: 0.00006,
      focus: ['1,100 t of steel · sinks'],
      onEnter: view({ mode: 'steel' }, 'steel'),
      timeline: phaseLoop(9000),
    },
    {
      id: 'pressure',
      heading: 'Water pushes harder the deeper you go',
      body: 'Water presses on every surface it touches, and the deeper the surface, the harder it presses: about one extra tonne on every square metre for each metre down. The pushes on the two sides of the hull are equal and cancel out. The bottom sits deepest and nothing pushes back on it from inside, so what is left over is one big push straight up.',
      hint: 'A slice through the middle of the ship.',
      camera: { position: [1.68, 1.96, 1.44], target: [-0.26, 0.84, 0.47] },
      focus: ['Net push up'],
      onEnter: view({ mode: 'pressure', sea: 0, xray: true }, 'pressure'),
      timeline: phaseLoop(5000),
    },
    {
      id: 'archimedes',
      heading: 'The push equals the water it shoved aside',
      body: 'Add that push up over the whole hull and you get Archimedes\' rule: it equals the weight of the water the hull has pushed out of the way. The glowing shape is that water, the exact underwater shape of the hull. The ship keeps sinking until that hole in the sea weighs as much as the ship. For this one, both come to about 4,200 tonnes.',
      camera: { position: [1.9, 2.83, 5.03], target: [-0.97, 1.04, 0.31] },
      focus: ['Water pushed aside · 4,200 t'],
      onEnter: view({ mode: 'weigh' }, 'weigh'),
      timeline: phaseLoop(8000),
    },
    {
      id: 'inside',
      heading: 'Inside, it is mostly air',
      body: 'Cut the hull open and the trick shows itself. A thin steel skin, braced by frames and a double bottom, wrapped around a cargo hold full of air. Empty, this ship weighs 1,500 tonnes but encloses about 6,000 cubic metres, so on average it is about a quarter as dense as water. Average density is the only thing the sea cares about.',
      camera: { position: [0.2, 2.43, 3.39], target: [-1.06, 1.11, 0.11] },
      dofAperture: 0.00004,
      focus: ['Cargo hold · air'],
      onEnter: view({ mode: 'inside', load: 0, sea: 0.4, reveal: 1 }, 'internal'),
      timeline: phaseLoop(9000),
    },
    {
      id: 'load',
      heading: 'Load it and it sinks, but only so far',
      body: 'Each container that lands pushes the hull deeper, until the ship has shoved aside one extra tonne of water for every tonne of cargo. Empty, it draws about 2 metres. Full, about 5.2, and the waterline reaches the load-line mark painted on its side. In fresh river water, which is about 2.5% lighter, the same ship floats deeper, so the mark has a separate line for that.',
      camera: { position: [0.57, 1.29, 2.73], target: [-0.27, 1.05, 0.4] },
      dofAperture: 0.00006,
      hint: 'Inset: the load-line mark, magnified 4×. On the hull it is true size.',
      focus: ['Load line mark · 4× inset'],
      onEnter: view({ mode: 'load', load: 0, sea: 0.5 }, 'load'),
      timeline: phaseLoop(12000),
    },
    {
      id: 'stability',
      heading: 'Why it rolls back upright',
      body: 'Tip the ship and the underwater shape changes: more hull goes under on the low side, so B, the centre of the pushed-aside water, slides that way. G, the ship\'s centre of weight, stays where it is. Now the push up through B and the weight down through G are no longer in line, and together they twist the ship back upright.',
      hint: 'Empty ship, sliced through the middle.',
      camera: { position: [1.79, 1.13, 0.38], target: [0, 1.02, 0.38] },
      focus: ['B · centre of buoyancy'],
      onEnter: view({ mode: 'stability', load: 0, sea: 0 }, 'stability'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'run',
      heading: 'A hole in the sea',
      body: 'That is the whole secret. A steel ship floats because it is a hollow shape pressed into the water, and the sea pushes up, trying to fill the hole. Load it heavier and it presses deeper, until the hole weighs as much as the ship.',
      hint: 'Drag to orbit while it runs.',
      camera: { position: [-3.35, 1.84, 3.26], target: [-1.02, 0.85, -0.6] },
      freeOrbit: true,
      onEnter: view({ mode: 'run', propTurns: 12 }),
      timeline: phaseLoop(6000),
    },
  ],
});
