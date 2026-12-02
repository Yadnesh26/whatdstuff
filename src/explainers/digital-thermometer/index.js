import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildThermometer } from './model.js';

// Every step loops while active and drives the model through ONE pose call,
// tick(u), a pure function of the lap fraction. Every onEnter calls
// handles.pin(...), which resets EVERY state flag to its default before
// merging the step's own.

const loop = (ms) => ({ tl, handles }) => {
  const s = { t: 0 };
  tl.add(s, { t: 1, duration: ms, ease: 'linear', onUpdate: () => handles.tick(s.t) });
};

export default defineExplainer({
  ...meta,

  buildScene({ scene }) {
    return buildThermometer({ scene });
  },

  stageOptions: { dof: true },

  steps: [
    {
      id: 'overview',
      heading: '1 · A plastic stick with a steel tip',
      body: 'One button, a grey screen, and a short steel cap at the end. The cap is the only part that touches you. Yet this thermometer never reads your temperature directly. It times a race between two resistors, turns the result into degrees, and decides by itself when you have waited long enough.',
      hint: 'Drag to orbit · scroll to look inside.',
      camera: { position: [-0.16, 2.58, 3.79], target: [-1.05, 0.36, 0.21] },
      dofAperture: 0.00003,
      onEnter: ({ handles }) => {
        handles.pin({ swing: 1 });
        handles.setLabels('exterior');
      },
      focus: ['Steel tip'],
      timeline: loop(8000),
    },
    {
      id: 'inside',
      heading: '2 · Almost nothing inside',
      body: 'Ghost the shell and very little is left: a 1.5-volt button cell, a small board with the chip hidden under a blob of black epoxy, a piezo disc for the beep, and the screen. Two hair-thin wires run the whole length of the probe to the steel cap. Everything this thermometer learns about you comes up those two wires.',
      hint: 'The dots are the tiny measuring current: out along one wire, back along the other.',
      camera: { position: [0.09, 2.76, 2.92], target: [-0.85, 0.22, 0.24] },
      dofAperture: 0.00005,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, wires: 1 });
        handles.setLabels('internal');
      },
      focus: ['Two sensor wires', 'Chip under black epoxy'],
      timeline: loop(5000),
    },
    {
      id: 'tip',
      heading: '3 · A bead that conducts better when warm',
      body: 'Glued inside the steel cap, in heat-conducting epoxy, sits a bead of ceramic semiconductor about a millimetre across: a thermistor. Warmth soaks in through the steel and frees more charge carriers inside the bead, so current gets through more easily. Its resistance falls about 4 % for every degree, from 50 kΩ at room temperature to about 30 kΩ at 37 °C.',
      hint: 'The tip cut in half and magnified about five times. The dots stand in for free charge carriers.',
      camera: { position: [1.29, 1.33, 3.23], target: [0.34, 0.63, 0.06] },
      dofAperture: 0.00008,
      onEnter: ({ handles }) => {
        handles.pin({ tip: 1 });
        handles.setLabels('tip');
      },
      focus: ['Thermistor bead'],
      timeline: loop(6000),
    },
    {
      id: 'race',
      heading: '4 · A race against a 37 °C twin',
      body: 'The chip fills one tiny capacitor over and over, first through the bead, then through a reference resistor on the board. That resistor was chosen to match the bead at exactly 37.00 °C. Lower resistance fills faster, so at 37 °C the race is a dead heat. Here the bead is at 39 °C and gets through the same four fills about 8 % sooner. Both lanes share one capacitor and one battery, so their drift cancels out.',
      hint: 'A magnified sketch of the parts on the board, slowed down enormously. The real one refills far faster than you could see.',
      camera: { position: [-0.11, 1.68, 2.96], target: [-0.7, 0.94, -0.03] },
      dofAperture: 0.00001,
      onEnter: ({ handles }) => {
        handles.pin({ race: 1, lcd: '39.0' });
        handles.setLabels('race');
      },
      focus: ['Reference: twin at 37.00 °C', 'Same 4 fills, ~8 % sooner'],
      timeline: loop(6400),
    },
    {
      id: 'curve',
      heading: '5 · Bending the answer back into degrees',
      body: 'The race gives a ratio, and 1.00 means 37.00 °C. But the bead does not change in a straight line: each degree takes off a little less resistance than the one before, so the curve sags. Treat it as a straight line from 32 to 43 °C and you would be 0.7 °C off in the middle, seven times the ±0.1 °C this thermometer promises. So the chip follows the real curve before it writes any digits.',
      hint: 'Coral: the bead’s real curve. Dashed: the straight-line guess, with the gap between them shaded. Above the thermometer, its own screen magnified, following the coral dot.',
      camera: { position: [0.45, 2.02, 3.42], target: [-0.4, 1.17, 0.01] },
      dofAperture: 0.00001,
      onEnter: ({ handles }) => {
        handles.pin({ curve: 1 });
        handles.setLabels('curve');
      },
      focus: ['Straight line: ≤ 0.7 °C off'],
      timeline: loop(8000),
    },
    {
      id: 'beep',
      heading: '6 · The beep means “stopped climbing”',
      body: 'Dipped into 39 °C water, the bead warms quickly at first, then creeps. The screen only ever shows the highest number so far, and every time that number moves, a timer starts again. Once it has stood still for 8 seconds, the chip calls it done and beeps. The bead can still be creeping upward, so the reading lands a touch short: 38.9 here. That is why manuals warn it may rise if you leave it in.',
      hint: 'Time sped up about 13 times. The big screen is the thermometer’s own, magnified. Out of the water the bead cools, but the screen holds its peak.',
      camera: { position: [0.18, 2.23, 4.19], target: [-0.64, 0.79, 0.08] },
      dofAperture: 0.00003,
      onEnter: ({ handles }) => {
        handles.pin({ beep: 1 });
        handles.setLabels('beep');
      },
      focus: ['8 s with no change → beep'],
      timeline: loop(10000),
    },
    {
      id: 'finale',
      heading: '7 · A tie at 37',
      body: 'Shell back on. One cell, one chip, a bead in a steel cap and its twin on the board. It never reads your temperature directly: it times a race, bends the answer along a curve, and beeps when the number stops moving. A tie at 37. A fever wins the race.',
      camera: { position: [0.87, 2.29, 4.85], target: [-1.25, 0.17, 0.62] },
      freeOrbit: true,
      dofAperture: 0.00003,
      onEnter: ({ handles }) => {
        handles.pin({ spin: 1 });
        handles.setLabels(false);
      },
      timeline: loop(9000),
    },
  ],
});
