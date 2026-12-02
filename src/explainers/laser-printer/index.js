import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildLaserPrinter } from './model.js';

// Story (story.js is the contract): the sealed printer, the S-shaped paper
// path, the charge roller, the laser scanner, the invisible charge picture,
// toner, transfer + cleaning, the fuser, then everything running. Every step
// drives ONE lap function (one sheet of paper travel) through a local tween
// object; setView picks the printer (A) or the enlarged engine slice (D) and
// pins every look.

const view =
  (opts, labelMode) =>
  ({ handles }) => {
    handles.setView(opts);
    handles.setLabels(labelMode);
  };

// phase shifts where in the sheet the 30%/60% poses land (still one whole
// sheet per lap, so the loop stays seamless)
function lap(duration, phase = 0) {
  return ({ tl, handles }) => {
    const s = { t: 0 }; // LOCAL state, never shared across steps
    tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.setLap((s.t + phase) % 1) });
  };
}

export default defineExplainer({
  ...meta,

  buildScene({ scene }) {
    return buildLaserPrinter({ scene });
  },

  steps: [
    {
      id: 'machine',
      heading: 'There is no ink in here',
      body: 'A desktop laser printer, the kind in every office. Finished pages leave through the slot at the back of the top and land face down in the tray. Nothing inside sprays, drips or touches the paper with a pen. Each page is drawn in static electricity first, then dusted with powder, then ironed.',
      hint: 'Drag to orbit.',
      camera: { position: [4.1, 3.51, 7.63], target: [-2.03, 0.73, 1.64] },
      onEnter: view({ scene: 'A', shell: 'sealed' }, 'exterior'),
      timeline: lap(9000),
    },
    {
      id: 'path',
      heading: 'The paper takes an S',
      body: 'With the side and the cover off, follow a sheet. The pickup roller pulls it off the stack, it turns up at the front, runs back under the drum, passes through the fuser, turns up again at the back and slides out on top. The whole print happens in two places: under the drum, and inside the fuser.',
      hint: 'The red line traces the path. Three sheets are in it at once.',
      focus: ['Drum', 'Fuser'],
      camera: { position: [4.82, 2.12, 1.32], target: [0.11, 0.75, 0.64] },
      onEnter: view({ scene: 'A', shell: 'cut' }, 'inside'),
      timeline: lap(9000),
    },
    {
      id: 'charge',
      heading: 'Charge the drum',
      body: 'This is a slice through the middle of the cartridge, enlarged and seen from behind. The green tube is the drum. Its coating holds electric charge in the dark and lets it leak away wherever light hits it. A rubber charge roller presses against the turning drum and leaves the surface behind it evenly charged, negative, several hundred volts. Green goes in under the roller; blue comes out.',
      hint: 'Blue marks negative charge. The laser is switched off here.',
      focus: ['Charge roller'],
      camera: { position: [3.91, 3.75, -3.17], target: [1.39, 1.61, 0.23] },
      onEnter: view({ scene: 'D', charge: 1, print: false }, 'charge'),
      timeline: lap(14000),
    },
    {
      id: 'scanner',
      heading: 'A laser and a spinning mirror',
      body: 'Above the drum sits the laser scanner, lid off here. A laser diode fires at a six-sided mirror spinning at over 20,000 rpm. Each face of the mirror swings the beam across the full width of the drum once, drawing one thin line of the page. The long lens keeps the spot moving at an even speed, and a last mirror turns the beam down through a slot.',
      hint: 'The real beam is infrared and invisible; it is drawn red.',
      focus: ['Spinning mirror'],
      camera: { position: [1.22, 3.56, 2.29], target: [-0.49, 1.24, 0.37] },
      onEnter: view({ scene: 'A', shell: 'lsu' }, 'scanner'),
      timeline: lap(12000),
    },
    {
      id: 'latent',
      heading: 'A picture made of missing charge',
      body: 'The laser switches on only where the page should be black. Wherever it lands, the drum’s charge drains away. Past the laser line, the blue charge now has the page cut out of it: the word, the dots of the picture, every line of text. In normal light this part of the drum looks exactly the same as the rest. The page exists, and you cannot see it.',
      hint: 'Blue marks charge. The dark letters are where the light hit.',
      focus: ['Charge drained by light'],
      camera: { position: [1.39, 5.9, 2.11], target: [-0.01, 1.71, 0.43] },
      onEnter: view({ scene: 'D', charge: 1 }, 'latent'),
      timeline: lap(14000),
    },
    {
      id: 'toner',
      heading: 'Dust it with plastic',
      body: 'Toner is not ink. It is a powder of plastic and black pigment, each grain a fraction of a hair wide, and it carries a negative charge too. A paddle stirs it, a sponge roller feeds it onto the developer roller, and a thin blade scrapes that coat even. Where the drum is still charged, the toner is pushed away. Where the laser drained it, the toner jumps across. The invisible picture turns black.',
      hint: 'Watch the letters appear on the drum below the developer roller.',
      focus: ['Developer roller'],
      camera: { position: [1.41, 2.26, 5.22], target: [-0.38, 1.59, 0.98] },
      onEnter: view({ scene: 'D', charge: 0.35 }, 'toner'),
      timeline: lap(14000),
    },
    {
      id: 'transfer',
      heading: 'Pull it onto the paper',
      body: 'The paper slides between the drum and the transfer roller underneath. That roller carries a positive charge, so it pulls the negative toner off the drum and onto the paper. A little always stays behind. A rubbery blade scrapes it off into a waste bin, and the clean drum rolls round to be charged again.',
      hint: 'Red marks positive charge.',
      focus: ['Transfer roller (+)'],
      camera: { position: [5.49, 3.97, -3.08], target: [1.16, 1.19, 0.31] },
      onEnter: view({ scene: 'D', positive: true }, 'transfer'),
      timeline: lap(14000),
    },
    {
      id: 'fuser',
      heading: 'Iron it in at 200 °C',
      body: 'Right now the toner is only resting on the paper; a finger would smear it. The fuser fixes that. A thin metal roller, heated from inside by a halogen lamp (some printers use a heated film instead) to about 200 °C, presses the page against a rubber roller. The plastic melts and soaks into the paper fibres. Grainy powder goes in, solid shiny black comes out. That is why the page is warm.',
      hint: 'Grainy before the rollers, glossy after.',
      focus: ['Heat roller: about 200 °C'],
      camera: { position: [5.41, 3.22, -1.95], target: [0.36, 1.08, -2.57] },
      onEnter: view({ scene: 'D' }, 'fuser'),
      timeline: lap(14000, 0.326),
    },
    {
      id: 'run',
      heading: 'Static, light and a hot iron',
      body: 'Back together and printing. Charge the drum, draw on it with light, dust it with plastic, pull the powder onto the paper, melt it in. Every page you have pulled warm off an office printer went through exactly this. No ink. Just static, light, and a hot iron.',
      hint: 'Drag to orbit while it prints.',
      camera: { position: [-7.45, 3.07, 5.8], target: [-1.16, 0.53, -1.39] },
      freeOrbit: true,
      onEnter: view({ scene: 'A', shell: 'sealed' }, false),
      timeline: lap(5000),
    },
  ],
});
