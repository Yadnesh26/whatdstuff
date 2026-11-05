import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildStarlink } from './model.js';

// Story (see story.js): the sealed dish first, then why low orbit, the price
// of it (a shell of thousands), the array under the cover, how delay steers
// the beam, the satellite itself, lasers across the ocean, the gateway, and a
// final run of the whole re-planning route.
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
    return buildStarlink({ scene });
  },

  steps: [
    {
      id: 'dish',
      heading: 'A flat panel that never moves',
      body: 'This is all you install: a white panel about 59 by 38 centimetres, propped on a kickstand. It has no motor, and there is no curved dish. Yet it holds a conversation with satellites crossing the sky at 27,000 km/h, each one in view for only a few minutes. The faint beam above it is the only thing that moves.',
      hint: 'Drag to orbit · scroll to follow your data.',
      camera: { position: [2.9, 2.45, 4.3], target: [-0.65, 1.2, -0.25] },
      dofAperture: 0.00003,
      focus: ['Phased-array face'],
      onEnter: view({ view: 'dish', reveal: 0, beam: 1 }, 'exterior'),
      timeline: phaseLoop(8000),
    },
    {
      id: 'orbits',
      heading: 'Why 550 km matters',
      body: 'A TV satellite sits 35,786 km up, high enough to hang over one spot. Even at the speed of light, a signal\'s trip up and back down from there takes about a quarter of a second, and a question plus its answer makes that trip twice. Starlink flies at 550 km, about 65 times closer. Both pulses here move at the same speed: while one gets to the far ring and back, the other makes 65 round trips.',
      hint: 'Altitudes are to scale; the satellites are not.',
      camera: { position: [5.0, 5.4, 8.6], target: [-1.6, 1.95, 0.2] },
      focus: ['Starlink · 550 km'],
      onEnter: view({ view: 'globe', geo: true, shell: 1 }, 'orbits'),
      timeline: phaseLoop(9000),
    },
    {
      id: 'shell',
      heading: 'Close means fast, and fast means many',
      body: 'The price of a low orbit is speed. To stay up at 550 km a satellite has to travel about 7.6 km every second, so it crosses your patch of sky in minutes. Your dish only uses satellites more than 25° above the horizon: the small blue cap above you. Keeping a cap like that filled everywhere on Earth at once takes thousands of satellites in tilted rings like the gold one, about 1,600 in this shell alone.',
      hint: 'Each lap is a few minutes of real motion.',
      camera: { position: [1.43, 3.47, 1.11], target: [0.2, 2.45, 0.5] },
      dofAperture: 0.00006,
      focus: ['Your sky (above 25°)'],
      onEnter: view({ view: 'globe', shell: 1, cap: true }, 'shell'),
      timeline: phaseLoop(7000),
    },
    {
      id: 'inside',
      heading: 'Under the white cover',
      body: 'Lift the cover and there is no dish shape at all. Behind it is a flat sheet of more than a thousand small metal patches laid out in a hexagon grid, each one a tiny antenna. They sit about 1.25 cm apart, half the wavelength of the signal. The circuit board behind them can drive every patch separately, and that is the whole trick.',
      hint: 'The original round dish had 1,280 elements; newer counts are unpublished.',
      camera: { position: [2.3, 2.5, 3.6], target: [-0.45, 1.05, 0.3] },
      dofAperture: 0.00008,
      focus: ['Antenna elements'],
      onEnter: view({ view: 'dish', reveal: 1, explode: 1 }, 'inside'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'steer',
      heading: 'Steering with delay',
      body: 'This is one row of the array, cut open. Every patch sends out its own ripple. Fire them all together and the ripples merge into one flat wave heading straight up. Delay each patch a little more than its neighbour and the merged wave tilts toward the late side. The chips under the board set those delays, tens of trillionths of a second apart. So the beam follows a satellite across the sky with nothing moving, and when that satellite drops away the beam jumps to the next one instantly.',
      hint: 'The glowing bars show each patch\'s delay.',
      camera: { position: [0.9, 1.85, 4.9], target: [-0.95, 1.5, 0] },
      focus: ['Combined wavefront', 'Delay per antenna'],
      onEnter: view({ view: 'steer' }, 'steer'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'satellite',
      heading: 'The other end',
      body: 'Each satellite is a flat body about 4.1 by 2.7 metres, with two solar wings that stretch about 30 metres tip to tip. Its Earth-facing side carries more phased arrays, which talk to dishes like yours, and separate antennas for the ground stations. Three laser terminals link it to its neighbours. An argon thruster holds its orbit, and after about five years it lowers the satellite into the atmosphere to burn up.',
      camera: { position: [1.6, 2.35, 2.6], target: [-0.45, 1.88, 0] },
      dofAperture: 0.00005,
      focus: ['Laser terminal', 'Phased arrays (to users)'],
      onEnter: view({ view: 'sat' }, 'sat'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'lasers',
      heading: 'Lasers over the ocean',
      body: 'Far out at sea, no ground station is in reach. So the satellite above you passes your data sideways, by laser, to the next satellite, and that one to the next, until one is above land. Each link carries up to 200 gigabits per second. In a vacuum, light travels about half as fast again as it does in glass fibre, so on long routes this path through space can beat a cable under the sea.',
      hint: 'Red: laser links. Blue: radio to the ground.',
      camera: { position: [1.38, 3.29, 0.6], target: [0.38, 2.45, 0.33] },
      dofAperture: 0.00005,
      focus: ['Laser link · up to 200 Gbps'],
      onEnter: view({ view: 'globe', shell: 1, route: true, packet: true, mesh: true }, 'route'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'gateway',
      heading: 'Down to the ground',
      body: 'The last satellite beams your data down to a ground station: a fenced pad of white domes, each with a dish inside that turns to follow a satellite across the sky. While one group of dishes tracks one satellite, the other is already locked onto the next. Here your data finally joins ordinary fibre, which is where the internet actually lives. The answer comes back the same way.',
      hint: 'Two domes are see-through so you can watch the dishes track.',
      camera: { position: [3.0, 2.7, 4.7], target: [-1.0, 1.15, -0.2] },
      dofAperture: 0.00003,
      focus: ['Tracking dish'],
      onEnter: view({ view: 'gateway' }, 'gateway'),
      timeline: phaseLoop(7000),
    },
    {
      id: 'run',
      heading: 'Run it',
      body: 'Everything here is moving, so no route lasts long. Measurements show the network re-plans who serves whom about every 15 seconds: which satellite your dish uses, which lasers carry your data, which ground station it lands at. The beam jumps, the lasers re-aim, and the call you are on never notices. It aims with timing, not with motors.',
      hint: 'Sped up: each re-plan here is one lap.',
      camera: { position: [1.65, 3.42, -0.05], target: [0.44, 2.45, 0.34] },
      focus: ['Ground station'],
      freeOrbit: true,
      onEnter: view({ view: 'globe', shell: 1, route: true, packet: true, mesh: true }, 'route'),
      timeline: phaseLoop(4000),
    },
  ],
});
