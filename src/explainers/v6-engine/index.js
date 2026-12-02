import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildV6 } from './model.js';

// Every step loops a whole number of 720° four-stroke cycles — the true
// period of the engine (cams turn once, every cylinder fires once, the chain
// advances whole link pitches) — so the wrap is invisible. `start` puts the
// moment a step teaches right where it lands. Each timeline owns its LOCAL
// state object; sharing one makes anime.js kill the earlier tween.
function run({ duration, start = 0, cycles = 1 }) {
  return ({ tl, handles }) => {
    const s = { a: 0 };
    tl.add(s, {
      a: 720 * cycles,
      duration,
      ease: 'linear',
      onUpdate: () => handles.setCycle(start + s.a),
    });
  };
}

// Pin EVERY piece of scene state on entry, so no step inherits another's.
function pin({ reveal = 1, labels = false, emphasis = null, ghost = false }) {
  return ({ handles }) => {
    handles.setReveal(reveal);
    handles.setLabels(labels);
    handles.setEmphasis(emphasis);
    handles.setGhost(ghost);
  };
}

export default defineExplainer({
  ...meta,

  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildV6({ scene });
  },

  steps: [
    {
      id: 'anatomy',
      heading: 'The anatomy',
      body: 'A 3.5-litre V6, the kind under the bonnet of a lot of family cars and SUVs. Six cylinders, but not in a line: two cylinder heads lean away from each other in a 60° V. The intake plenum sits in the valley between them, and each bank breathes out through its own exhaust manifold. The pulley turning at the front is the nose of the crankshaft.',
      hint: 'Drag to orbit · scroll to open it up.',
      camera: { position: [3.2, 3.86, 4.84], target: [-0.82, 1.23, 0.99] },
      focus: ['Intake plenum', 'Cam cover'],
      onEnter: pin({ reveal: 0, labels: 'exterior' }),
      timeline: run({ duration: 9000 }),
    },
    {
      id: 'inside',
      heading: '1 · Two threes, one crank',
      body: 'Take the castings away and a V6 turns out to be two three-cylinder engines. Bank A holds cylinders 1, 3 and 5. Bank B holds 2, 4 and 6. They lean 60° apart, and all six connecting rods come down onto one crankshaft. At the front, a chain carries the crank\'s rotation up to four camshafts, two on top of each bank.',
      camera: { position: [2.29, 2.74, 4.04], target: [-0.7, 1.09, 0.75] },
      focus: ['Bank A · 1-3-5', 'Bank B · 2-4-6'],
      onEnter: pin({ labels: 'internal' }),
      timeline: run({ duration: 8000 }),
    },
    {
      id: 'cylinder',
      heading: '2 · Every cylinder, four strokes',
      body: 'Watch cylinder 1. The intake valves open and the falling piston draws in air and fuel (blue). Everything shuts and the piston squeezes it. The plug fires, the burn (orange) drives the piston down, then the exhaust valves open and the rising piston pushes the spent gas out (grey). That takes two full turns of the crank, so the cams are geared to half speed: one turn of the cam opens each valve once.',
      camera: { position: [-1.82, 4.33, -0.78], target: [-0.1, 1.46, -0.06] },
      dofAperture: 0.00022,
      focus: ['Cylinder 1'],
      onEnter: pin({ labels: 'cylinder' }),
      timeline: run({ duration: 6000 }),
    },
    {
      id: 'crank',
      heading: '3 · Six pins, split in pairs',
      body: 'A V-twin can hang both of its rods on one crankpin. Do that in a V6 and the bangs come in uneven bunches. So every cylinder gets its own pin. The pins come in pairs, one for each bank, offset 60° and joined by a thin flying arm, and the three pairs sit 120° apart around the shaft. The heavy lobe opposite each pin is a counterweight. Between them they cancel most of the shake that two banks of three would otherwise make.',
      camera: { position: [1.26, 2.64, 2.49], target: [-0.51, 0.75, 0.73] },
      dofAperture: 0.00024,
      focus: ['Split pins · 60° apart', 'Counterweight'],
      onEnter: pin({ labels: 'crank', emphasis: 'crank' }),
      timeline: run({ duration: 6000 }),
    },
    {
      id: 'firing',
      heading: '4 · 1-2-3-4-5-6',
      body: 'Follow the numbers. The plugs fire in order, 1-2-3-4-5-6, and because the odd cylinders live on one bank and the even ones on the other, every spark jumps across the V. The split pins space those sparks exactly 120° of crank apart: six bangs in two turns, evenly spaced.',
      camera: { position: [0.11, 4.74, 3.05], target: [-0.9, 1.38, 0.36] },
      focus: ['Spark'],
      onEnter: pin({ labels: 'firing' }),
      timeline: run({ duration: 7200, start: 330 }),
    },
    {
      id: 'overlap',
      heading: '5 · Never coasting',
      body: 'Here is what that spacing buys. A power stroke lasts half a turn, 180°, but a new one starts every 120°, so they overlap. For half of every interval two pistons are pushing at once, and there is never a moment when none is. The cylinders glowing orange are the ones driving the crank right now. At 3,000 rpm that is 150 power strokes every second.',
      hint: 'A four-cylinder fires every 180°, so its power strokes only just join up end to end.',
      camera: { position: [-1.74, 4.58, 2.23], target: [-0.74, 1.27, -0.26] },
      focus: ['Pushing now'],
      onEnter: pin({ labels: 'overlap', emphasis: 'power' }),
      timeline: run({ duration: 7200 }),
    },
    {
      id: 'compact',
      heading: '6 · Why fold it',
      body: 'Stand those six bores in a row at this engine\'s spacing and they need about 62 cm of block. Folded into two banks of three they need about 34 cm, less than four cylinders in a row would. That is the V6\'s reason to exist: six cylinders\' worth of smoothness in a block short enough to sit sideways between the front wheels of a car designed around a four.',
      camera: { position: [5.43, 4.02, 3.42], target: [-0.04, 1.29, 1.13] },
      focus: ['V6 · 34 cm of cylinders', 'In a row · 62 cm'],
      onEnter: pin({ reveal: 0, labels: 'compact', ghost: true }),
      timeline: run({ duration: 8000 }),
    },
    {
      id: 'run',
      heading: 'Run it',
      body: 'Six cylinders on two banks, one crankshaft between them, and a fresh push every 120° that takes over before the last one has finished. That overlap is the smoothness you feel at idle. Six cylinders, always one pushing.',
      hint: 'Drag to orbit the running engine.',
      camera: { position: [-4.65, 3.77, 3.46], target: [-1.05, 1.23, -0.78] },
      freeOrbit: true,
      onEnter: pin({ reveal: 0 }),
      timeline: run({ duration: 2400, cycles: 2 }),
    },
  ],
});
