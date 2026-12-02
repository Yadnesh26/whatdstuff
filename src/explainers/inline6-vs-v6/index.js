import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildEngineComparison } from './model.js';

// Side-by-side comparison (see memory: comparison-explainer-layout): both
// engines in every step, every camera straight-on from the front with no yaw,
// no plinth. The ENGINES turn for the end-on step (`yaw`), never the camera.
// Story: two sealed sixes -> same pistons, same 120° beat -> end-on: one
// column vs a 60° V -> why the inline doesn't shake (mirror pairs) and the V6
// does (rocking couple) -> what the V6 buys: a third less length -> run.
//
// Seamless loops: every step drives ONE linear phase `t` and `theta` advances
// a whole number of 720° cycles per lap; cams (half speed) and the V6 rock
// (1:1 with the crank) are periodic in that, so every lap wraps on its start pose.

const DEFAULTS = { theta: 0, reveal: 0, yaw: 0, pairGlow: 0, rock: 0, dims: 0 };

const view =
  ({ labels = false, ...rest }) =>
  ({ handles }) => {
    handles.set({ ...DEFAULTS, ...rest });
    handles.setLabels(labels);
  };

function run({ duration, cycles }) {
  return ({ tl, handles }) => {
    const s = { t: 0 }; // LOCAL state — never share tween targets across steps
    tl.add(s, {
      t: 1,
      duration,
      ease: 'linear',
      onUpdate: () => handles.set({ theta: s.t * 720 * cycles }),
    });
  };
}

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildEngineComparison({ scene });
  },

  steps: [
    {
      id: 'sealed',
      heading: 'Six cylinders, two ways to line them up',
      body: 'Both of these are six-cylinder engines, and both make their power the same way. The one on the left stands its six cylinders in a single row under one long head. The one on the right splits them into two rows of three and leans those rows apart. Car people will tell you the inline-six is the smoother of the two. The reason is a kind of symmetry, and the V6 gives it up on purpose.',
      hint: 'Drag to orbit · scroll to look inside both.',
      camera: { position: [-2.1, 4.08, 7.93], target: [-2.1, 1.12, -0.04] },
      dofAperture: 0.00002,
      onEnter: view({ labels: 'exterior' }),
      timeline: run({ duration: 6000, cycles: 2 }),
    },
    {
      id: 'inside',
      heading: 'Same six pistons, same 120° beat',
      body: 'With the castings off, the two engines do identical work. Six pistons hang off one crankshaft, and each fires once every two turns. Spread six firings evenly over those two turns and one lands every 120 degrees of crank rotation, so in both engines a fresh power stroke starts before the last one has finished pushing. Only the order differs: 1-5-3-6-2-4 along the row, and 1-2-3-4-5-6 hopping between the V6’s two banks.',
      camera: { position: [-1.92, 2.9, 8.1], target: [-1.92, 1.05, -0.01] },
      dofAperture: 0.00002,
      focus: ['Fires 1-5-3-6-2-4', 'Fires 1-2-3-4-5-6'],
      onEnter: view({ reveal: 1, labels: 'inside' }),
      timeline: run({ duration: 7200, cycles: 1 }),
    },
    {
      id: 'fold',
      heading: 'End-on: one column, or a 60° V',
      body: 'Turn both engines to face you and the difference is plain. The inline-six is a single column standing over its crank. The V6 is two three-cylinder engines leaning 30 degrees either side of upright, 60 degrees apart, sharing one crankshaft. Each cylinder in one bank sits right beside its partner in the other on a split crankpin, which is how six cylinders fold into barely more than the length of three.',
      camera: { position: [-1.31, 2.23, 7.62], target: [-1.31, 0.93, 0.01] },
      dofAperture: 0.00002,
      focus: ['60° between the banks'],
      onEnter: view({ reveal: 1, yaw: 1, labels: 'fold' }),
      timeline: run({ duration: 4800, cycles: 1 }),
    },
    {
      id: 'balance',
      heading: 'Why the inline-six doesn’t shake',
      body: 'Watch the coloured pistons on the left. Cylinders 1 and 6 move together, so do 2 and 5, and so do 3 and 4. The front three are a mirror image of the back three, so whenever one end tries to lift, the other end pulls it back down, and every shaking force inside the engine cancels out on its own. Each bank of the V6 is an inline-three, and a three-cylinder rocks end to end. Folded together they still leave a rocking couple, so a V6 crank carries heavy counterweights and many engines add a balance shaft to fight it.',
      hint: 'The V6’s rocking is exaggerated here so you can see it.',
      camera: { position: [-1.91, 3.53, 8.14], target: [-1.91, 1.19, -0.06] },
      dofAperture: 0.00002,
      focus: ['Mirror pairs: 1-6 · 2-5 · 3-4', 'Rocking couple (exaggerated)'],
      onEnter: view({ reveal: 1, pairGlow: 1, rock: 1, labels: 'balance' }),
      timeline: run({ duration: 4800, cycles: 2 }),
    },
    {
      id: 'length',
      heading: 'What the V6 buys: a third less length',
      body: 'Here is the trade. The inline-six’s row of cylinders runs about 54 centimetres. The V6’s runs about 34, roughly a third shorter. That is short enough to sit sideways between the front wheels of a front-wheel-drive car, where an inline-six rarely fits. It is why many carmakers swapped their straight-sixes for V6s through the 1980s and 1990s, and why the inline-six mostly survived in cars with the engine pointing front to back.',
      hint: 'Row lengths from bore spacing: BMW B58 (91 mm pitch) vs Toyota 2GR (105.5 mm pitch plus a 36.6 mm bank offset).',
      camera: { position: [-1.92, 1.72, 8.14], target: [-1.92, 1.25, 0] },
      dofAperture: 0.00002,
      onEnter: view({ reveal: 1, dims: 1, labels: 'length' }),
      timeline: run({ duration: 4800, cycles: 2 }),
    },
    {
      id: 'run',
      heading: 'Run them both',
      body: 'Six in a row is smooth by symmetry, but long. Six folded is compact, with a shake it has to cancel by hand. Same six cylinders, same 120-degree beat, and two answers to where to put them.',
      hint: 'Drag to orbit while they run. The V6’s rock is exaggerated.',
      camera: { position: [-1.99, 5.01, 7.92], target: [-1.99, 1.13, -0.06] },
      dofAperture: 0.00002,
      freeOrbit: true,
      onEnter: view({ rock: 0.4 }),
      timeline: run({ duration: 3000, cycles: 4 }),
    },
  ],
});
