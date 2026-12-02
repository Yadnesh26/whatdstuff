import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildFluidRig } from './model.js';

// Anatomy-first story (story.js is the contract): the rig has no skin to
// peel — its "inside" is clear acrylic and glass from the start. The whole
// bench runs, then still water, continuity, Bernoulli, the no-slip wall,
// Reynolds' laminar→turbulent break, and run it.
//
// Seamless loops: every step drives ONE scalar, setPhase(u); model.js's
// PROGRAMS make every flow rate, column height, tracer and dye position a
// whole-cycle function of it.

// Pin ALL scene state on entering a step (pre-flight #4). No turntable.
const view =
  (mode, labels = false) =>
  ({ handles }) => {
    handles.set({ mode, u: 0 });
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

  buildScene({ scene }) {
    return buildFluidRig({ scene });
  },

  steps: [
    {
      id: 'rig',
      heading: 'One pipe, six columns of water',
      body: 'Water runs left to right through a clear pipe that pinches to a narrow throat and opens out again. Six thin glass columns stand on top of it, and the water in each climbs only as high as the pressure underneath can push it. Look at the one over the throat. It is the lowest. Beside it stands a tall glass tube like the one Osborne Reynolds built in 1883.',
      hint: 'Drag to orbit · tracer specks slowed about 20×.',
      camera: { position: [-0.86, 2.39, 6.33], target: [-1.42, 1.58, 0.09] },
      dofAperture: 0.00002,
      focus: ['Venturi throat'],
      onEnter: view('overview', 'exterior'),
      timeline: phaseLoop(9000),
    },
    {
      id: 'still',
      heading: 'Still water only knows depth',
      body: 'Shut the outlet valve and the flow stops. After a brief wobble every column settles at the same height, over the wide pipe and over the narrow throat alike. In still water the pressure depends only on how deep you are, and at any point it pushes equally in every direction: sideways and upwards just as hard as down.',
      camera: { position: [0.47, 1.72, 3.89], target: [-1.31, 1.22, 0.34] },
      dofAperture: 0.00004,
      focus: ['All columns level'],
      onEnter: view('still', 'still'),
      timeline: phaseLoop(10000),
    },
    {
      id: 'continuity',
      heading: 'What goes in must come out',
      body: 'Follow the pink slug of dyed water. The throat has 2.64 times less cross-section than the pipe, and water can’t be squeezed or stored along the way, so the same volume has to cross it 2.64 times faster. The slug stretches long and thin to get through, then fattens again as the pipe widens. It is the trick behind a thumb over a garden hose.',
      camera: { position: [0.22, 1.27, 3.29], target: [-1.14, 0.6, 0.3] },
      dofAperture: 0.0001,
      focus: ['Dyed slug of water'],
      onEnter: view('continuity', 'continuity'),
      timeline: phaseLoop(9000),
    },
    {
      id: 'bernoulli',
      heading: 'Speed is paid for in pressure',
      body: 'Now the valve opens wider and closes again. To speed up into the throat, the water must be pushed harder from behind than from in front, so the pressure has to fall where the speed rises. That is Bernoulli’s principle, and the throat column shows it: at 1.7 metres per second it stands about 13 cm below the inlet. Past the throat the water slows and wins most of that pressure back, but never quite all.',
      camera: { position: [-1.76, 1.85, 3.01], target: [-1.26, 1.4, 0.18] },
      dofAperture: 0.00005,
      focus: ['Pressure drop'],
      onEnter: view('bernoulli', 'bernoulli'),
      timeline: phaseLoop(11000),
    },
    {
      id: 'wall',
      heading: 'Water sticks to the wall',
      body: 'A wire thinner than a hair, stretched across the tube, puffs out a straight line of tiny bubbles every few seconds. As the water carries each line down, it bends into a curve. Bubbles on the centreline travel at twice the average speed, while the ones touching the glass barely move. Water right at a wall does not slide; each layer drags on the next, and that drag is the friction that kept the last column short.',
      hint: 'Hydrogen-bubble method · tube drawn wider than life.',
      camera: { position: [2.05, 1.67, 2.3], target: [0.77, 1.37, 0.12] },
      dofAperture: 0.00012,
      focus: ['Centre: 2× average speed'],
      onEnter: view('wall', 'wall'),
      timeline: phaseLoop(9000),
    },
    {
      id: 'reynolds',
      heading: 'Too fast, and the order breaks',
      body: 'A needle feeds a thread of dye into the middle of the flow. While the water is slow, the thread runs straight as a ruled line, because each layer slides smoothly past the next. Speed up to about 9 cm per second, a Reynolds number near 2,300, and the thread starts to waver. A little faster and it bursts into swirling eddies that fill the whole tube. The number weighs speed times tube width against the water’s stickiness.',
      camera: { position: [2.27, 1.79, 3.87], target: [0.42, 1.49, 0.17] },
      dofAperture: 0.00005,
      focus: ['Reynolds number'],
      onEnter: view('reynolds', 'reynolds'),
      timeline: phaseLoop(14000),
    },
    {
      id: 'run',
      heading: 'Run it',
      body: 'Still water presses by depth alone. Moving water cannot pile up, so it speeds up wherever the pipe narrows, and it pays for that speed in pressure. The walls hold the edges back, and speed decides whether the flow stays smooth or turns to chaos. Every tap, hose and artery runs on the same five rules. Speed is paid for in pressure.',
      hint: 'Drag to orbit while it runs.',
      camera: { position: [1.94, 2.54, 6.04], target: [-1.1, 1.43, 0.27] },
      dofAperture: 0.00002,
      freeOrbit: true,
      onEnter: view('run', false),
      timeline: phaseLoop(7000),
    },
  ],
});
