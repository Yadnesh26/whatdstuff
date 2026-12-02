import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildFastag } from './model.js';

// Zoom-in story (story.js is the contract): the toll lane as you know it, the
// sticker peeled into layers, the reader's wave powering the chip, the chip's
// reflected reply, the lane's local list check, the bank chain that runs after
// you have gone, and the barrier-free gantry at 60 km/h. Every step drives the
// model through ONE call, handles.set({ scene, u }), from a local tween
// object; the model derives every visibility and pose from those two values,
// so nothing can leak between steps.

const PLAZA_LAP = 9000; // car run with the slow-down (lengths baked into model.js)
const MLFF_LAP = 4463; // 74.39 m at 60 km/h

const view =
  (scene, labels) =>
  ({ handles }) => {
    handles.set({ scene, u: 0 });
    handles.setLabels(labels);
  };

function lap(scene, duration) {
  return ({ tl, handles }) => {
    const s = { t: 0 };
    tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.set({ scene, u: s.t % 1 }) });
  };
}

export default defineExplainer({
  ...meta,

  buildScene({ scene }) {
    return buildFastag({ scene });
  },

  stageOptions: { dof: true },

  steps: [
    {
      id: 'lane',
      heading: 'A sticker pays the toll',
      body: 'A car slows into a toll lane, the arm lifts before it arrives, and somewhere a bank account is charged. Nobody wound down a window. The only thing doing the paying is a white sticker about the size of a business card, stuck inside the windshield behind the rear-view mirror.',
      hint: 'Drag to orbit. Scroll to peel the sticker open.',
      camera: { position: [3.53, 3.88, 18.1], target: [-4.84, 2.02, 0.41] },
      onEnter: view('hero', 'exterior'),
      timeline: lap('hero', PLAZA_LAP),
    },
    {
      id: 'inside',
      heading: 'No battery, no money',
      body: 'Peel it apart and there are three layers. A printed face. An adhesive slit with cuts, so the tag tears itself apart if anyone tries to move it to another car. And in between, a flat aluminium antenna folded back and forth to fit, with a chip the size of a grain of sand at its centre. There is no battery and no balance: the chip holds a 96-bit number. Your money stays at your bank.',
      hint: 'Tag shown 18× life size; the chip drawn larger still.',
      camera: { position: [2.91, 2.78, -1.22], target: [-0.12, 2.42, 5.02] },
      dofAperture: 0.00006,
      focus: ['Aluminium antenna', 'Chip'],
      onEnter: view('tag', 'tag'),
      timeline: lap('tag', 7000),
    },
    {
      id: 'power',
      heading: 'The beam is the battery',
      body: 'The reader on the gantry pours out a steady radio wave at 865 MHz, each wave about 35 cm long. When it washes over the windshield, the antenna catches a sliver of it, around ten millionths of a watt. That sliver is the chip\'s entire power supply. It wakes up and runs, and the moment the car leaves the beam it goes dead again.',
      hint: 'Waves slowed down enormously. The real ones cross that gap in 26 nanoseconds.',
      camera: { position: [1.87, 3.89, -4.25], target: [0.22, 3.54, 4.68] },
      focus: ['Reader: 865 MHz wave', 'Chip wakes'],
      onEnter: view('power', 'power'),
      timeline: lap('power', 8000),
    },
    {
      id: 'reply',
      heading: 'It answers like a mirror',
      body: 'The chip has nothing to transmit with, so it doesn\'t transmit. A tiny switch connects and disconnects its antenna, so the sticker alternately soaks up the reader\'s wave and bounces it back. The reader, still beaming, watches its own reflection flicker. Each flicker is a bit, and 96 of them spell out the tag\'s ID.',
      hint: 'Engineers call it backscatter. A real read takes a few thousandths of a second.',
      camera: { position: [2.03, 3.66, -4.47], target: [0.22, 3.57, 5.0] },
      focus: ['Reflected reply', '96-bit ID'],
      onEnter: view('reply', 'reply'),
      timeline: lap('reply', 8000),
    },
    {
      id: 'list',
      heading: 'The barrier only checks a list',
      body: 'Here is the surprise: the barrier never asks your bank anything. A computer in the lane checks the ID against a blocklist it keeps on site, of tags that are blacklisted or out of money, refreshed every ten minutes. Not on it? The arm lifts. The decision takes a fraction of a second, and nobody looked at your balance.',
      hint: 'NHAI’s lane procedure has vehicles under 40 km/h in a lane with a barrier.',
      camera: { position: [4.62, 3.3, 1.14], target: [2.01, 2.2, -2.7] },
      focus: ['Local blocklist'],
      onEnter: view('list', 'list'),
      timeline: lap('list', PLAZA_LAP),
    },
    {
      id: 'bank',
      heading: 'Your bank finds out later',
      body: 'Only after you have gone does any money move. The plaza sends the toll to its own bank, which hands it to NPCI\'s NETC switch, which passes it to the bank that issued your tag. Your bank takes the toll from your wallet and texts you, often when you are already kilometres down the road. If your bank is slow to answer, the toll counts as paid anyway.',
      hint: 'Minutes squeezed into seconds. Plazas forward their reads within about 10 minutes.',
      camera: { position: [15.6, 8.6, 5.7], target: [4.3, 0.3, -9.45] },
      focus: ['Issuer: your bank'],
      onEnter: view('bank', 'bank'),
      timeline: lap('bank', 9000),
    },
    {
      id: 'free-flow',
      heading: 'So why have a barrier at all?',
      body: 'If the decision is a list check and the money moves later, the arm is only a formality, and several NHAI plazas have already removed it. Since May 2026, barrier-free gantries read the tag at full speed. At 60 km/h a car spends about a third of a second in the beam, time enough for dozens of reads, one every 10 cm of road. A camera reads the number plate as a second witness. No battery. No money. No waiting.',
      hint: 'Drag to orbit. Each amber tick on the road is one read.',
      camera: { position: [19.87, 7.42, 20.22], target: [-4.19, 2.8, 9.42] },
      freeOrbit: true,
      focus: ['Read zone: 1 tick = 1 read'],
      onEnter: view('mlff', 'mlff'),
      timeline: lap('mlff', MLFF_LAP),
    },
  ],
});
