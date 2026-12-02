import { defineExplainer } from '../../framework/index.js';
import { win, TAU } from '../../framework/motion.js';
import meta from './meta.js';
import { buildHelicopter } from './model.js';

// Every step runs as a seamless loop through ONE pose call. `spin` (main rotor
// turns) advances a whole, ODD number of turns per lap: whole so the wrap pose
// is identical, odd so verify's 20%/70% samples (half a lap apart) never land
// on the same four-fold-symmetric pose, the amber-tipped blade gives it away.
// The tail rotor is geared 5:1, so it also lands on whole turns. Collective
// and cyclic return to their start values at the wrap; a swept cyclic
// direction sweeps a whole 360°.
const BASE = { spin: 0, coll: 6, cyc: 0, dir: 270, reveal: 0, lift: false, liftR: 1.0, liftK: 0.04, ring: false };

function loop({ duration, turns, phase = 0, state = {}, pose } = {}) {
  return ({ tl, handles }) => {
    const s = { t: 0 };
    tl.add(s, {
      t: 1,
      duration,
      ease: 'linear',
      onUpdate: () =>
        handles.set({ ...BASE, ...state, ...(pose ? pose(s.t) : {}), spin: phase + s.t * turns }),
    });
  };
}
const enter = (labels, state, pose, phase = 0) => ({ handles }) => {
  handles.setLabels(labels);
  handles.set({ ...BASE, ...state, ...(pose ? pose(0) : {}), spin: phase });
};

const sin2 = (x) => Math.sin(Math.PI * Math.min(1, Math.max(0, x))) ** 2;

// step 2: the pitch breathes once per lap so the horn visibly rides its link
const breathe = (u) => ({ coll: 8 - 6 * Math.cos(TAU * u) });
// step 3: collective from 2° to 14° and back, with holds at both ends
const collective = (u) => ({ coll: 2 + 12 * (win(u, 0.08, 0.36) - win(u, 0.58, 0.86)) });
// step 4: the plate tilts in, holds, and levels out again at the wrap
const cyclicIn = (u) => ({ coll: 8, cyc: 8 * (win(u, 0.03, 0.2) - win(u, 0.84, 0.98)) });
// step 6: three rods together (collective), then unequally, stirring the tilt
// once all the way round
const stir = (u) => ({
  coll: 6 + 7 * sin2(u / 0.4),
  cyc: 7 * sin2((u - 0.45) / 0.55),
  dir: 270 + 360 * Math.min(1, Math.max(0, (u - 0.45) / 0.55)),
});

const FWD = { coll: 8, cyc: 8, dir: 270 };
const WIDE_LIFT = { ...FWD, lift: true, liftR: 3.0, liftK: 0.08, ring: true };

export default defineExplainer({
  ...meta,

  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildHelicopter({ scene });
  },

  steps: [
    {
      id: 'hero',
      heading: 'One rotor, every direction',
      body: 'A light helicopter like this one hangs from a single 10.7-metre rotor. That one spinning disc has to hold it up, push it forward and lean it into a turn. Yet the mast it sits on never tilts, and the rotor turns at the same speed the whole flight. Keep an eye on the blade with the amber tip. Everything the rotor does, it does by twisting its blades.',
      hint: 'The rotor here turns about twelve times slower than life. Drag to orbit.',
      camera: { position: [3.57, 1.98, 5.85], target: [-0.53, 0.53, 0.91] },
      focus: ['Main rotor'],
      onEnter: enter('exterior', {}),
      timeline: loop({ duration: 9000, turns: 5 }),
    },
    {
      id: 'grip',
      heading: 'Every blade can twist',
      body: 'Up close, each blade is bolted into a grip that can turn on the blade\'s long axis, the feathering axis. Turning it changes the blade\'s pitch, the angle it meets the air at, and pitch decides how much the blade lifts. A short arm on the grip, the pitch horn, rests on top of a pitch link. Push the link up and the front edge of the blade tips up.',
      camera: { position: [1.21, 1.29, 0.83], target: [0.6, 1.09, 0.15] },
      dofAperture: 0.00025,
      focus: ['Pitch horn', 'Pitch link'],
      onEnter: enter('head', {}, breathe, -0.761),
      timeline: loop({ duration: 10000, turns: 3, phase: -0.761, pose: breathe }),
    },
    {
      id: 'collective',
      heading: 'Collective: slide the plate',
      body: 'All four pitch links stand on the swashplate, a ring around the mast. Slide it up and every link rises together, so all four blades steepen by the same amount and the whole rotor lifts harder: watch the arrows grow as one. The pilot does this with the collective lever by their left hand. The plate only travels about four centimetres, from 2° of pitch to 14°.',
      camera: { position: [1.35, 1.05, 1.03], target: [0.57, 1.23, 0.18] },
      dofAperture: 0.0002,
      focus: ['Swashplate slides'],
      onEnter: enter('collective', { lift: true }, collective),
      timeline: loop({ duration: 10000, turns: 3, state: { lift: true }, pose: collective }),
    },
    {
      id: 'cyclic',
      heading: 'Cyclic: tilt the plate',
      body: 'Now tilt the plate instead. Each link rides up over the high side and back down over the low side, so every blade steepens and flattens once per lap, here from 16° down to flat. The pilot\'s cyclic stick does the tilting. The arrows show the result: lots of lift on one side of the circle, almost none on the other.',
      camera: { position: [1.47, 1.05, -0.3], target: [0.85, 1.14, 0.14] },
      dofAperture: 0.0002,
      focus: ['High side', 'Pitch link'],
      onEnter: enter('cyclic', { lift: true }, cyclicIn, -0.347),
      timeline: loop({ duration: 12000, turns: 3, phase: -0.347, state: { lift: true }, pose: cyclicIn }),
    },
    {
      id: 'phase',
      heading: 'A quarter-turn late',
      body: 'You would expect the rotor to rise on the side where the blades lift most. It doesn\'t. A blade given extra lift starts to climb, but it is spinning, so it reaches the top of its climb a quarter-turn later. To tip the disc forward, the plate gives each blade its steepest pitch over the left side, and the blades rise highest over the tail. The amber ring traces the tips: high at the back, low at the nose.',
      hint: 'Pilots call this phase lag. The controls are rigged a quarter-turn early, so pushing the stick forward still tips the nose down.',
      camera: { position: [0.92, 1.91, -6.01], target: [1.8, 0.59, -0.26] },
      focus: ['Steepest pitch', 'Highest point, a quarter-turn later'],
      onEnter: enter('phase', WIDE_LIFT),
      timeline: loop({ duration: 12000, turns: 3, state: WIDE_LIFT }),
    },
    {
      id: 'plates',
      heading: 'Two plates and a bearing',
      body: 'The swashplate is really two plates with a bearing between them. The bottom one never spins: three hydraulic servo rods push it, and a scissor link stops it turning with the rotor. The top one spins with the blades, dragged round by a second scissor on the mast, and carries the pitch links. Move all three rods together and the plate slides, which is collective. Move them unequally and it tilts, which is cyclic.',
      hint: 'With the cowling off you can see the main gearbox the mast rises out of.',
      camera: { position: [1.31, 1.06, -0.45], target: [0.87, 1.07, 0.1] },
      dofAperture: 0.00025,
      focus: ['Servo rods', 'Rotating scissor', 'Stationary scissor'],
      onEnter: enter('plates', { reveal: 1 }, stir, -0.458),
      timeline: loop({ duration: 12000, turns: 3, phase: -0.458, state: { reveal: 1 }, pose: stir }),
    },
    {
      id: 'run',
      heading: 'A quarter-turn early, seven times a second',
      body: 'At its real speed of about 400 rpm, each blade twists up and back down almost seven times a second, all of it set by a plate about the size of a serving tray. Collective sets how hard the rotor lifts. Cyclic sets which way the disc leans, and the helicopter follows the disc. Here it runs about three times slower than life, its disc leaning forward as it would in flight.',
      hint: 'Drag to orbit.',
      camera: { position: [4.66, 1.88, -2.2], target: [1.32, 0.38, 0.88] },
      freeOrbit: true,
      onEnter: enter(false, { ...FWD, cyc: 7 }),
      timeline: loop({ duration: 6500, turns: 13, state: { ...FWD, cyc: 7 } }),
    },
  ],
});
