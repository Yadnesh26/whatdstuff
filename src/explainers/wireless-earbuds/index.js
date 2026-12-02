import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildWirelessEarbuds } from './model.js';

// Every step loops while active and drives the model through ONE pose
// program (overview, inside, radio, driver, seal, anc, dock, finale), each a
// pure function of the lap fraction with u=0 and u=1 identical: spins are
// whole turns, the driver and waves advance whole cycles, the dock flies in
// and back out to the same hover.
//
// Every onEnter calls handles.pin(...), which resets EVERY state scalar to
// its default before merging the step's values.

export default defineExplainer({
  ...meta,

  buildScene({ scene }) {
    return buildWirelessEarbuds({ scene });
  },

  stageOptions: { dof: true },

  steps: [
    {
      id: 'overview',
      heading: '1 · Four machines in five grams',
      body: 'One bud weighs about five grams, and it is not just a small speaker. Inside the white shell are a radio receiver, a computer, a rechargeable battery and a loudspeaker, plus microphones listening out and in. The case beside it is mostly a bigger battery.',
      hint: 'Drag to orbit · scroll to look inside.',
      camera: { position: [1.28, 3.99, 6.92], target: [-1.42, 1.15, 0.15] },
      dofAperture: 0.00003,
      onEnter: ({ handles }) => {
        handles.pin({});
        handles.setLabels('exterior');
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 9000, ease: 'linear', onUpdate: () => handles.overview(s.t) });
      },
    },
    {
      id: 'inside',
      heading: '2 · Packed by shape',
      body: 'Fade the shell and the layout follows the space. The round head holds the two round parts: a coin-cell battery and, just behind the ear tip, the speaker. The stem is long and thin, so that is where the circuit board, the main chip and the antenna go. A tiny microphone in front of the speaker faces into your ear.',
      hint: 'A generic stem-style layout, based on published teardowns; brands differ in detail.',
      camera: { position: [3.07, 2.06, 4.19], target: [0.59, 1.06, 0.88] },
      dofAperture: 0.00008,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, caseOn: 0 });
        handles.setLabels('internal');
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 8000, ease: 'linear', onUpdate: () => handles.inside(s.t) });
      },
    },
    {
      id: 'radio',
      heading: '3 · The music arrives as radio',
      body: 'Your phone sends the song over Bluetooth: radio at 2.4 gigahertz, the band Wi-Fi uses too. Classic Bluetooth, which most earbuds still use, jumps between 79 narrow channels 1,600 times a second, so a busy channel only costs a moment. The antenna in the stem picks up the packets, and the chip keeps a few in reserve while it unpacks them back into a sound wave.',
      hint: 'Rings and packets are drawn; the real signal is invisible. The other bud gets the same music, relayed by this one or by listening in on the same link.',
      camera: { position: [0.91, 3.56, 4.92], target: [0.23, 1.06, 0.38] },
      dofAperture: 0.0001,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, radio: 1, caseOn: 0 });
        handles.setLabels('radio');
      },
      focus: ['Antenna', 'Chip unpacks the packets'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 8000, ease: 'linear', onUpdate: () => handles.radio(s.t) });
      },
    },
    {
      id: 'driver',
      heading: '4 · A coil in a magnet',
      body: 'The speaker is a ring of copper wire sitting in the narrow gap of a magnet, glued to a thin plastic dome. The chip sends current through the coil one way, then the other, and each time the magnet shoves the coil out or pulls it back. The dome goes with it and pushes on the air. Music is that push changing thousands of times a second.',
      hint: 'Driver cut in half and drawn about twice its size; its motion is exaggerated hundreds of times.',
      camera: { position: [1.96, 2.62, 4.81], target: [0.94, 1.39, 0.71] },
      dofAperture: 0.00008,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, lift: 1, cut: 1, caseOn: 0 });
        handles.setLabels('driver');
      },
      focus: ['Voice coil', 'Diaphragm'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 4000, ease: 'linear', onUpdate: () => handles.driver(s.t) });
      },
    },
    {
      id: 'seal',
      heading: '5 · Why one micrometre is enough',
      body: 'A room speaker shoves air that can escape in every direction. The silicone tip closes off your ear canal, so this dome pushes on a sealed pocket of about two cubic centimetres, and trapped air is easy to squeeze. For a loud bass note the dome travels about one micrometre, a hundredth of the width of a hair. Break the seal and the bass leaks away.',
      hint: 'The tube stands in for your ear canal. Dome and air motion exaggerated.',
      camera: { position: [1.28, 2.46, 4.72], target: [1.07, 1.17, 0.44] },
      dofAperture: 0.00008,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, canal: 1, caseOn: 0 });
        handles.setLabels('seal');
      },
      focus: ['Sealed air pocket', 'Tip seals the canal'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 5000, ease: 'linear', onUpdate: () => handles.seal(s.t) });
      },
    },
    {
      id: 'anc',
      heading: '6 · Sound cancelled with sound',
      body: 'A microphone on the outside hears the hum of the bus before it gets in. The chip flips that wave upside down and plays it through the speaker, so where the leaking noise pushes, the dome pulls. Added together, the two come to almost nothing. The inner microphone listens to what is left and corrects the next moment.',
      hint: 'Works best on low, steady hum; higher sounds are left mostly to the seal.',
      camera: { position: [0.78, 2.76, 5.56], target: [0.52, 1.22, 0.43] },
      dofAperture: 0.00006,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, canal: 1, anc: 1, caseOn: 0 });
        handles.setLabels('anc');
      },
      focus: ['Flipped wave from the driver', 'Almost nothing left'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 6000, ease: 'linear', onUpdate: () => handles.anc(s.t) });
      },
    },
    {
      id: 'case',
      heading: '7 · Back in the case',
      body: 'Drop the bud in and a magnet beside the slot pulls it down the last few millimetres, onto two spring pins under the stem. Those pins connect the case battery to the coin cell in the bud. The case holds roughly ten times the charge of one bud, enough to refill both several times. A magnetic sensor at the rim notices when the lid opens.',
      hint: 'Case shell faded to show the battery, magnets and pins.',
      camera: { position: [0.44, 4.49, 6.4], target: [-1.69, 1.75, 0.31] },
      dofAperture: 0.00004,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, caseGhost: 1, place: 'case' });
        handles.setLabels('case');
      },
      focus: ['Magnet pulls the bud in', 'Spring pins'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 8000, ease: 'linear', onUpdate: () => handles.dock(s.t) });
      },
    },
    {
      id: 'finale',
      heading: '8 · A radio, a computer, one micrometre',
      body: 'Shell back on. Every song arrives as radio, gets rebuilt by a chip and comes out of a dome that barely moves. That small a movement is enough because the bud seals your ear canal, and squeezing a closed pocket of air takes almost nothing.',
      camera: { position: [-3.87, 4.65, 6.09], target: [-1.46, 1.21, -0.79] },
      freeOrbit: true,
      dofAperture: 0.00003,
      onEnter: ({ handles }) => {
        handles.pin({});
        handles.setLabels(false);
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 5000, ease: 'linear', onUpdate: () => handles.finale(s.t) });
      },
    },
  ],
});
