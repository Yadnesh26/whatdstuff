import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildLightBulb } from './model.js';

// Build-up story (story.js beats 1-11): the finished bulb glowing beside the
// pile of sand it came from, then the build layer by layer — melt, blow,
// tungsten, stem, seal, argon, base — then switch it on, the melting point
// that lets tungsten survive, and the twist that it is mostly a heater.
//
// SEAMLESS LOOPS: every step drives ONE local scalar s.t from 0 to 1 linearly
// into handles.pose(<its own key>, t). Every pose is a pure function of the
// lap fraction whose t=0 and t=1 poses are identical (process windows close
// back to their start state, periodic jitters use whole cycles per lap).

const enter = (key) => ({ handles }) => {
  handles.enter(key);
  handles.setLabels(key);
};

function lap(key, duration) {
  return ({ tl, handles }) => {
    const s = { t: 0 };
    tl.add(s, {
      t: 1,
      duration,
      ease: 'linear',
      onUpdate: () => handles.pose(key, s.t),
    });
  };
}

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildLightBulb({ scene });
  },

  steps: [
    {
      id: 'sand',
      heading: 'This started as a pile of sand',
      body: 'The glass is melted sand. The glowing thread inside is tungsten, a metal you could not melt in any kitchen. The rest is a little more metal and a gas that refuses to burn. Scroll, and we will build one from the pile up.',
      hint: 'Drag to orbit · scroll to build the bulb.',
      camera: { position: [0.34, 1.95, 3.86], target: [-1.39, 0.89, 0.61] },
      dofAperture: 0.00003,
      focus: ['A pile of sand'],
      onEnter: enter('sand'),
      timeline: lap('sand', 5200),
    },
    {
      id: 'melt',
      heading: 'Sand, soda ash, limestone and fire',
      body: 'Sand is mostly silica, which on its own needs over 1,700 °C to melt. Soda ash drags that temperature down; limestone keeps the finished glass from dissolving in water. Heat the mix to about 1,500 °C and the grains slump into a glowing liquid: glass.',
      camera: { position: [0.49, 2.55, 2.3], target: [-0.5, 0.79, 0.28] },
      dofAperture: 0.00008,
      focus: ['1,500 °C'],
      onEnter: enter('melt'),
      timeline: lap('melt', 7600),
    },
    {
      id: 'blow',
      heading: 'Blown into a mould',
      body: 'A gob of that molten glass, gathered on a hollow pipe, is lowered into a two-part iron mould. Air down the pipe inflates it against the walls. The mould swings open and the shell cools from orange to clear. Factories now blow them by machine, through holes in a moving ribbon of glass. The idea is the same.',
      camera: { position: [1.14, 1.88, 3.48], target: [-0.74, 1.0, 0.48] },
      dofAperture: 0.00006,
      focus: ['Molten glass', 'Two-part mould'],
      onEnter: enter('blow'),
      timeline: lap('blow', 7200),
    },
    {
      id: 'tungsten',
      heading: 'Half a metre of wire, thinner than a hair',
      body: 'The filament is tungsten wire 0.046 mm thick, and a 60-watt bulb holds 580 mm of it. It is wound into a tight coil, and then the coil is wound again. Packing it into a coiled coil keeps the heat in, so the wire runs hotter and lasts longer.',
      hint: 'Drawn at the bulb’s giant scale — the hair beside it is to the same scale.',
      camera: { position: [-0.13, 1.36, 3.1], target: [-0.84, 0.57, 0.24] },
      dofAperture: 0.00005,
      focus: ['Tungsten: 0.046 mm', 'A human hair'],
      onEnter: enter('wire'),
      timeline: lap('wire', 8000),
    },
    {
      id: 'stem',
      heading: 'Two wires in, tiny hooks to hold it up',
      body: 'The coil hangs on a glass stem. Two lead-in wires are sealed through the glass to carry the current in and out, and the coil is clamped between their tips. Thin molybdenum hooks reach out from a glass button to hold its middle in the air.',
      camera: { position: [0.42, 1.33, 1.98], target: [-0.44, 0.99, 0.21] },
      dofAperture: 0.00022,
      focus: ['Lead-in wires', 'Support hooks'],
      onEnter: enter('stem'),
      timeline: lap('stem', 6000),
    },
    {
      id: 'seal',
      heading: 'Now the air has to go',
      body: 'The stem slides up into the neck, and a ring of flame fuses the two into one sealed piece of glass. But the bulb is still full of air, and a fifth of air is oxygen. Switch the filament on now and it would burn through in seconds.',
      camera: { position: [0.98, 2.18, 3.42], target: [-0.74, 1.7, 0.44] },
      dofAperture: 0.00008,
      focus: ['Air: 21% oxygen', 'Sealing flame'],
      onEnter: enter('seal'),
      timeline: lap('seal', 6400),
    },
    {
      id: 'argon',
      heading: 'Pumped out, filled with argon',
      body: 'A thin exhaust tube runs down through the stem. The pump pulls the air out through it, then argon flows back in, with a little nitrogen. Argon will not react with hot tungsten, and its pressure slows the metal from boiling away. A flame pinches the tube shut, and the bulb is sealed for life.',
      hint: 'Small bulbs, under about 25 W, are simply left as a vacuum.',
      camera: { position: [1.6, 2.17, 4.78], target: [-0.5, 1.33, 0.49] },
      dofAperture: 0.00005,
      focus: ['Air pumped out', 'Argon in'],
      onEnter: enter('argon'),
      timeline: lap('argon', 8400),
    },
    {
      id: 'base',
      heading: 'One wire to the tip, one to the thread',
      body: 'The metal cap is cemented over the neck. Its two metal parts are kept apart by black glass: one lead-in wire is soldered to the contact at the very bottom, the other to the screw shell. Screw the bulb in and the socket touches both. That is the whole circuit.',
      camera: { position: [0.75, 0.93, 3.03], target: [-0.67, 1.03, 0.36] },
      dofAperture: 0.00008,
      focus: ['Bottom contact', 'Screw shell'],
      onEnter: enter('base'),
      timeline: lap('base', 6000),
    },
    {
      id: 'glow',
      heading: 'Red, then orange, then white',
      body: 'Close the switch and current crowds through the thin tungsten. The wire resists it and heats up: dull red, then orange, then past 2,000 °C, white. Nothing is burning, because there is no oxygen in there. The wire is simply hot enough to glow.',
      camera: { position: [1.2, 1.83, 3.53], target: [-0.23, 0.95, 0.32] },
      dofAperture: 0.00005,
      focus: ['2,000 °C+'],
      onEnter: enter('glow'),
      timeline: lap('glow', 8000),
    },
    {
      id: 'melting-point',
      heading: 'Why the wire does not melt',
      body: 'Iron would have melted long before this. Tungsten melts at 3,422 °C, the highest melting point of any metal, so it can glow white-hot with room to spare. It still boils away slowly, atom by atom, and that thinning is why a bulb eventually breaks.',
      camera: { position: [1.2, 1.67, 3.61], target: [-0.49, 1.04, 0.43] },
      dofAperture: 0.00006,
      focus: ['Tungsten melts: 3,422 °C'],
      onEnter: enter('tmelt'),
      timeline: lap('tmelt', 6400),
    },
    {
      id: 'heat',
      heading: 'Mostly, it is a heater',
      body: 'Here is the twist: less than 5% of the power leaves as visible light. The rest is heat, mostly infrared that you can feel on your hands but cannot see. That waste is why bulbs like this have been phased out for LEDs. All of that, from a pile of sand.',
      camera: { position: [1.46, 2.18, 4.89], target: [-0.97, 1.32, 0.68] },
      dofAperture: 0.00003,
      focus: ['Light: under 5%'],
      freeOrbit: true,
      onEnter: enter('heat'),
      timeline: lap('heat', 6000),
    },
  ],
});
