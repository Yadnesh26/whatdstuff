import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildApplePencil } from './model.js';

// Every step loops while active, and each timeline drives the model through
// ONE pose program (write / hold / barrel / charge), each a pure function of
// the lap fraction with u=0 and u=1 identical: the stroke draws, lifts, fades
// and the pencil glides back to the start; the barrel roll is one whole turn;
// the dock flies out and back. Signal and packet phases advance whole cycles.
//
// Every onEnter calls handles.pin(...), which resets EVERY state scalar to
// its default before merging the step's values.

export default defineExplainer({
  ...meta,

  buildScene({ scene }) {
    return buildApplePencil({ scene });
  },

  stageOptions: { dof: true },

  steps: [
    {
      id: 'overview',
      heading: '1 · A pencil with no ink',
      body: 'Nothing comes out of this tip, and the glass under it is never pressed. Yet the line lands exactly under the nib, swells when you lean on it and turns to shading when you tilt it. Everything that makes that work is inside a white stick 8.9 millimetres across, and in a grid you are looking straight through.',
      hint: 'Drag to orbit · scroll to look inside.',
      camera: { position: [2.47,1.68,4.74], target: [-0.67,0.94,0.49] },
      dofAperture: 0.00004,
      onEnter: ({ handles }) => {
        handles.pin({});
        handles.setLabels('exterior');
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 7000, ease: 'linear', onUpdate: () => handles.write(s.t, 'plain') });
      },
    },
    {
      id: 'inside',
      heading: '2 · What fits in 8.9 millimetres',
      body: 'Ghost the shell and it is packed end to end. Behind the nib sits a spring-loaded force sensor, then a logic board folded in half to fit, then a long, thin battery. Under the flat side lie a charging coil and the magnets that hold the Pencil to the iPad, and a flexible sensor wraps the front half of the barrel to feel your fingers.',
      hint: 'Layout follows teardowns of earlier Pencils; Apple has not published the Pro’s internals.',
      camera: { position: [-2.01,1.53,2.99], target: [0.1,1.13,-0.08] },
      dofAperture: 0.00006,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1 });
        handles.setLabels('internal');
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 8000, ease: 'linear', onUpdate: () => handles.hold(s.t) });
      },
    },
    {
      id: 'signal',
      heading: '3 · The tip is a transmitter',
      body: 'Here is the inversion. A finger is found because it disturbs a field the screen makes itself. The Pencil does not wait to be found: its tip broadcasts a signal of its own. Under the glass is the same grid of crossing lines that reads your finger, and the crossings nearest the nib pick the signal up hardest. Apple says that once the iPad hears the Pencil, it reads that grid 240 times a second, twice as often as it reads a finger.',
      hint: 'Grid drawn at about twice its real spacing.',
      camera: { position: [0.38,1.35,1.47], target: [-0.21,0.41,0.09] },
      dofAperture: 0.00012,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, grid: 1, rings: 1, variant: 'signal' });
        handles.setLabels('signal');
      },
      focus: ['Tip transmitting', 'Crossings that hear it'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 6000, ease: 'linear', onUpdate: () => handles.write(s.t, 'signal') });
      },
    },
    {
      id: 'tilt',
      heading: '4 · Two spots give away the angle',
      body: 'A second electrode a little way up the cone transmits too, so the iPad finds two spots: one right under the nib, one off toward the barrel. Stand the Pencil up and they nearly overlap. Lay it down and they pull apart. The spacing is the tilt, the direction from one to the other is which way it leans, and lean far enough and the line becomes a broad band of shading.',
      hint: 'The second electrode’s exact position is estimated; Apple does not publish it.',
      camera: { position: [-1.05,1.41,1.62], target: [-0.02,0.58,-0.18] },
      dofAperture: 0.00012,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, grid: 1, spots: 1, variant: 'tilt' });
        handles.setLabels('tilt');
      },
      focus: ['Spacing = tilt'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 6500, ease: 'linear', onUpdate: () => handles.write(s.t, 'tilt') });
      },
    },
    {
      id: 'press',
      heading: '5 · Pressure travels by radio',
      body: 'The screen never feels how hard you press. The nib is spring-loaded: it slides back into the body, and a sensor board behind it measures how far. That reading goes to the iPad over Bluetooth, which is why leaning on the Pencil swells the line even though the glass under the tip feels nothing at all.',
      hint: 'Nib travel drawn hugely exaggerated — the real movement is far too small to see.',
      camera: { position: [-0.16,0.82,1.38], target: [-0.01,0.47,0.03] },
      dofAperture: 0.00012,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, packets: 1, variant: 'press' });
        handles.setLabels('press');
      },
      focus: ['Nib slides in', 'To the iPad by Bluetooth'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 5000, ease: 'linear', onUpdate: () => handles.write(s.t, 'press') });
      },
    },
    {
      id: 'palm',
      heading: '6 · The palm stays silent',
      body: 'Rest your hand to write and the grid does see it: a big, soft patch where the palm blocks the screen’s own field. It does not fool the iPad, because a palm sends nothing. The Pencil does, and the iPad hears it from as high as 12 millimetres above the glass, so it knows where the pen is before the tip lands. A large, silent patch beside a transmitting tip is written off as a hand. Only the tip draws.',
      hint: 'Hover detection at 12 mm: iPad Pro with M2 or later.',
      camera: { position: [0.6,3.04,3.28], target: [-0.36,0.47,0.39] },
      dofAperture: 0.0001,
      onEnter: ({ handles }) => {
        handles.pin({ grid: 1, hoverMark: 1, variant: 'palm' });
        handles.setLabels('palm');
      },
      focus: ['Palm — silent, ignored', 'Heard from 12 mm up'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 7500, ease: 'linear', onUpdate: () => handles.write(s.t, 'palm') });
      },
    },
    {
      id: 'barrel',
      heading: '7 · Buttons with no buttons',
      body: 'The barrel of the Pencil Pro feels you as well. A flexible sensor inside the shell picks up a double tap. Squeeze, and a sensor in the barrel opens the tool palette, and a small haptic engine taps back so you know it registered. Roll the barrel and a gyroscope tracks the turn, so a flat brush rotates with your fingers, previewed on the glass while the tip still hovers.',
      hint: 'Taps and squeezes drawn as rings and arrows.',
      camera: { position: [-1.61,0.8,2.17], target: [0.08,0.8,-0.04] },
      dofAperture: 0.00014,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, variant: 'plain' });
        handles.setLabels('barrel');
      },
      focus: ['Tap + squeeze sensor', 'Haptic engine', 'Gyroscope'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 8000, ease: 'linear', onUpdate: () => handles.barrel(s.t) });
      },
    },
    {
      id: 'charge',
      heading: '8 · One click charges and pairs',
      body: 'Bring it to the edge and the magnets under the flat side pull it in and line it up. Behind the aluminium, a coil in the iPad now sits opposite a coil in the Pencil, and an alternating magnetic field across the gap charges the battery with no contacts at all. The same click does the pairing: the moment it lands, the iPad connects to it over Bluetooth, no menu needed.',
      hint: 'Edge wall removed and the Pencil shown with only its charging parts.',
      camera: { position: [0.04,1.36,3.21], target: [-0.3,0.28,1.06] },
      dofAperture: 0.00006,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, slotOpen: 1, bare: 1 });
        handles.setLabels('charge');
      },
      focus: ['iPad charging coil', 'Pencil charging coil'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 8000, ease: 'linear', onUpdate: () => handles.charge(s.t) });
      },
    },
    {
      id: 'finale',
      heading: '9 · Silent palm, transmitting tip',
      body: 'Shell on, line going down. Nothing is pushing on the glass, and the screen is not watching your hand. It is listening to a tip that transmits its position, reports its own pressure and gives away its own angle, 240 times a second. Your palm is silent. The Pencil transmits.',
      camera: { position: [3.21,1.64,4.37], target: [-0.58,0.94,0.58] },
      freeOrbit: true,
      dofAperture: 0.00004,
      onEnter: ({ handles }) => {
        handles.pin({});
        handles.setLabels(false);
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 4500, ease: 'linear', onUpdate: () => handles.write(s.t, 'finale') });
      },
    },
  ],
});
