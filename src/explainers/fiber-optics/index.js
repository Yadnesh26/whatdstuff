import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildFiberOptics } from './model.js';

// Story (see story.js): the cable on the sea floor first, then what is inside
// it, how one fibre traps light, how fast the light goes, why colour is where
// the capacity comes from, the repeater that boosts it, how a ship lays it,
// the armoured shore end, and the whole route from one country to the next.
//
// Seamless loops: every step drives ONE scalar, setPhase(u), and every motion
// in model.js is a whole cycle of it (see the loop notes in model.js's header).

// Pin ALL scene state on entering a step (pre-flight #4).
const view =
  (state, labels = false) =>
  ({ handles }) => {
    handles.set(state);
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
    return buildFiberOptics({ scene });
  },

  steps: [
    {
      id: 'seabed',
      heading: 'The internet lies on the seabed',
      body: 'About 99 percent of the data that crosses an ocean travels through cables like this one, not through satellites. It lies on the sea floor, often four or five kilometres below the surface, in the dark and the cold. It is roughly 25 millimetres across, about as thick as a garden hose, and one length can run 6,000 kilometres from one continent to the next. Every 60 to 100 kilometres a sealed metal cylinder is spliced into it. That cylinder is a repeater.',
      hint: 'Drag to orbit · scroll to look inside.',
      camera: { position: [4.52, 3.79, 8.55], target: [-2.58, 0.29, 1.54] },
      dofAperture: 0.00003,
      focus: ['Fibre-optic cable · 25 mm'],
      onEnter: view({ view: 'seabed', sway: 0.28 }, 'exterior'),
      timeline: phaseLoop(10000),
    },
    {
      id: 'layers',
      heading: 'Mostly armour, barely any glass',
      body: 'Strip the cable back one layer at a time. A polyethylene jacket and Mylar tape go first, then a cage of steel wires that takes the strain while the cable is lowered kilometres down. Next come an aluminium water barrier, polycarbonate, and a copper tube that carries electricity to the repeaters. Inside all of that, packed in petroleum jelly, are the only parts that carry data: sixteen glass fibres, working as eight pairs.',
      camera: { position: [1.45, 1.44, 3.39], target: [-0.5, 0.54, 0.09] },
      dofAperture: 0.00012,
      focus: ['8 fibre pairs'],
      onEnter: view({ view: 'cable' }, 'layers'),
      timeline: phaseLoop(16000),
    },
    {
      id: 'fibre',
      heading: 'Light that cannot get out',
      body: 'Each fibre is solid glass in two zones. A core 9 microns across, about a tenth of a hair, sits inside 125 microns of cladding made of glass that bends light slightly less. Light skimming down the core meets that boundary at a grazing angle, and at that angle none of it can cross. All of it reflects back in. This is total internal reflection, and it holds the beam inside the core for thousands of kilometres.',
      hint: 'The core is drawn about four times too wide so the bounce shows. A real 9-micron core guides light almost dead straight.',
      camera: { position: [1.05, 1.59, 3.97], target: [-0.31, 0.79, 0.13] },
      dofAperture: 0.00022,
      focus: ['Light ray'],
      onEnter: view({ view: 'fibre', fibre: 'tir' }, 'fibre'),
      timeline: phaseLoop(4200),
    },
    {
      id: 'speed',
      heading: 'Two-thirds the speed of light',
      body: 'A laser at one end switches on and off billions of times a second. A flash is a 1, a gap is a 0. Glass slows light to about 200,000 kilometres a second, which works out to 5 microseconds for every kilometre. On the MAREA cable from Virginia to Spain, 6,600 kilometres long, the light arrives in about 33 milliseconds. A photodiode at the far end turns each flash back into a 1.',
      hint: 'Ocean links also write bits into the phase and polarisation of the light, but the principle is the same: patterns of light are bits.',
      camera: { position: [0.45, 1.96, 6.13], target: [-1.15, 0.79, 0.15] },
      dofAperture: 0.00006,
      focus: ['Pulses of light · 1s and 0s'],
      onEnter: view({ view: 'fibre', fibre: 'speed' }, 'speed'),
      timeline: phaseLoop(4000),
    },
    {
      id: 'colours',
      heading: 'Many colours share one thread',
      body: 'The capacity comes from colour, not speed. Around a hundred lasers, each tuned to a slightly different wavelength, share one core without interfering. A multiplexer merges them at one end and a demultiplexer splits them apart at the other. Each colour carries a few hundred gigabits a second, so one fibre moves about 25 terabits. One fibre in each pair sends while its partner carries the replies, and MAREA\'s eight pairs add up to about 200 terabits a second.',
      hint: 'False colours, with the lanes drawn apart. Real channels are infrared, a fraction of a nanometre apart, and share the whole core. The prisms stand in for the real multiplexer chips.',
      camera: { position: [0.48, 2.54, 6.01], target: [-1.3, 0.69, -0.26] },
      dofAperture: 0.00005,
      focus: ['Send fibre', 'Return fibre'],
      onEnter: view({ view: 'fibre', fibre: 'wdm' }, 'wdm'),
      timeline: phaseLoop(4000),
    },
    {
      id: 'repeater',
      heading: 'Turning the light back up',
      body: 'Even the purest glass absorbs light, and after 60 to 100 kilometres only a few percent is left. Inside the repeater, nothing reads the bits. The faint signal runs through a coil of fibre laced with erbium, which a pump laser keeps energised. Each passing photon makes the erbium release identical copies, so the light leaves many times brighter. The power arrives through the copper tube, up to 15,000 volts DC fed from the shore, and the sea itself carries the current back.',
      hint: 'The pump light is drawn red. At 980 nanometres it is really invisible infrared.',
      camera: { position: [0.78, 1.37, 2.06], target: [-0.46, 0.24, 0.17] },
      dofAperture: 0.0002,
      focus: ['Erbium-doped fibre'],
      onEnter: view({ view: 'seabed', reveal: 1, amp: true, water: false }, 'repeater'),
      timeline: phaseLoop(3600),
    },
    {
      id: 'laying',
      heading: 'Laid from a ship, a few knots at a time',
      body: 'A cable ship carries thousands of kilometres of cable coiled in huge tanks below deck. It steams across the ocean at a few knots and pays the cable out over a wheel at its stern. The cable sinks in a long curve and settles onto the sea floor far behind the ship. The ship lets it out slightly faster than it moves, so the cable can follow every dip and ridge of the seabed instead of hanging across them.',
      hint: 'The depth is squeezed and the ship and cable are drawn oversize. In deep water the cable touches down kilometres behind the ship.',
      camera: { position: [0.75, 1.33, 4.54], target: [-0.95, 0.65, 0.08] },
      dofAperture: 0.00003,
      focus: ['Paid out over the stern'],
      onEnter: view({ view: 'laying', sway: 0.12 }, 'laying'),
      timeline: phaseLoop(12000),
    },
    {
      id: 'shore',
      heading: 'Thin in the deep, armoured at the shore',
      body: 'Kilometres down, almost nothing disturbs a cable, so a cable ship simply lays the thin version on the sea floor. Near the coast the danger is ship anchors and fishing trawlers, which cause most cable breaks. So the shore end is wrapped in steel armour wire, and a sea plough towed behind the ship cuts a furrow a metre or more deep, drops the cable in, and lets the sand fall back over it.',
      hint: 'The furrow depth is not to scale.',
      camera: { position: [1.65, 1.76, 2.92], target: [-0.83, 0.24, 0.12] },
      dofAperture: 0.00004,
      focus: ['Shore cable · double steel armour'],
      onEnter: view({ view: 'shore', sway: 0.14 }, 'shore'),
      timeline: phaseLoop(10000),
    },
    {
      id: 'route',
      heading: 'From one country to another',
      body: 'Here is the whole journey, from a landing station at Virginia Beach to another near Bilbao in Spain. The cable is buried across the shallow shelf, laid on the abyssal plain five kilometres down, draped over the Mid-Atlantic Ridge and buried again on the Spanish side. Light leaves one coast, fades as it travels, gets boosted at every repeater, and reaches the far coast about 33 milliseconds later. The replies stream back the other way. The next time a page loads from another continent, this is the road it took.',
      hint: 'Depth is stretched about 280 times and only a few of the roughly 80 repeaters are drawn. Drag to orbit.',
      camera: { position: [1.0, 1.83, 7.79], target: [-1.52, 0.45, 0.29] },
      freeOrbit: true,
      dofAperture: 0.00002,
      focus: ['Repeater every ~80 km'],
      onEnter: view({ view: 'route', sway: 0.18 }, 'route'),
      timeline: phaseLoop(16000),
    },
  ],
});
