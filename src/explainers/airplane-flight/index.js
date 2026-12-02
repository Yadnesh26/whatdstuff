import { defineExplainer } from '../../framework/index.js';
import { clamp01, win, TAU } from '../../framework/motion.js';
import meta from './meta.js';
import { buildAirplane } from './model.js';

// Every step runs as a seamless loop through ONE pose call. `tick` advances a
// whole number of smoke slots per lap (a multiple of the puff spacing, 10, and
// of the stall-eddy period, 60), and `fan` a whole number of turns, so the wrap
// lands on an identical frame. Fan turns are odd so the 20%/70% verify samples
// never coincide.
const BASE = {
  tick: 0,
  fan: 0,
  pitch: 0,
  roll: 0,
  yaw: 0,
  ail: 0,
  elev: 0,
  rud: 0,
  flaps: 0,
  reveal: 0,
  cut: false,
  insert: false,
  aoa: 0,
  glow: false,
  surf: false,
  wide: false,
  vortex: false,
  jet: false,
  arrows: false,
};

function loop({ duration = 8000, ticks = 120, fan = 7, state = {}, pose } = {}) {
  return ({ tl, handles }) => {
    const s = { t: 0 };
    tl.add(s, {
      t: 1,
      duration,
      ease: 'linear',
      onUpdate: () => handles.set({ ...BASE, ...state, ...(pose ? pose(s.t) : {}), tick: s.t * ticks, fan: s.t * fan }),
    });
  };
}
const enter = (labels, state) => ({ handles }) => {
  handles.setLabels(labels);
  handles.set({ ...BASE, ...state });
};

// AoA sweep: cruise, pitch up through the stall, hold, ease back
const pitchAt = (u) => 14 * (win(u, 0.08, 0.46) - win(u, 0.66, 0.94));
// high-lift devices out, then stowed
const flapsAt = (u) => win(u, 0.1, 0.36) - win(u, 0.6, 0.86);
// controls: the surface deflection sets the RATE, so it leads the attitude
// and reverses to bring the plane back
const bump = (u, a, b) => Math.sin(Math.PI * clamp01((u - a) / (b - a))) ** 2;
const rate = (u, a, b) => {
  const x = (u - a) / (b - a);
  return x > 0 && x < 1 ? Math.sin(TAU * x) : 0;
};
const controlsAt = (u) => ({
  roll: 16 * bump(u, 0.03, 0.31),
  ail: 16 * rate(u, 0.01, 0.29),
  pitch: 8 * bump(u, 0.37, 0.63),
  elev: 14 * rate(u, 0.35, 0.61),
  yaw: 11 * bump(u, 0.69, 0.96),
  rud: 20 * rate(u, 0.67, 0.94),
});

const SLICE = { reveal: 1, insert: true, cut: 'white' };

export default defineExplainer({
  ...meta,

  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildAirplane({ scene });
  },

  steps: [
    {
      id: 'cruise',
      heading: 'Four forces, perfectly balanced',
      body: 'An airliner in cruise is not fighting gravity so much as cancelling it. Lift from the wings matches the weight, about 78 tonnes at takeoff for a plane this size. Thrust from the engines matches drag. With both pairs equal it holds its height and its speed. This is a 37-metre twinjet on a stand, with smoke streaming past it as if it were in a wind tunnel.',
      hint: 'Arrows not to scale: in cruise, drag is only about a seventeenth of the weight.',
      camera: { position: [2.67, 3.27, 6.31], target: [-0.88, 1.1, 0.72] },
      focus: ['Lift', 'Weight'],
      onEnter: enter('forces', { arrows: 'forces', wide: true }),
      timeline: loop({ duration: 9000, ticks: 120, fan: 9, state: { arrows: 'forces', wide: true } }),
    },
    {
      id: 'slice',
      heading: 'Slice the wing open',
      body: 'Cut through the wing halfway out and you find its working shape: a rounded nose, a fat front third, and a long taper to a knife-thin back edge. Two spars run along the wing like the beams of a bridge, and the space between them is a fuel tank. In flight this whole section meets the air tilted a few degrees nose-up.',
      hint: 'An airliner carries most of its fuel in tanks like this one, inside the wings.',
      camera: { position: [-0.03, 1.39, 1.63], target: [-0.34, 1.19, 0.99] },
      dofAperture: 0.00022,
      focus: ['Leading edge', 'Trailing edge'],
      onEnter: enter('cut', { reveal: 1 }),
      timeline: loop({ duration: 8000, ticks: 120, fan: 7, state: { reveal: 1 } }),
    },
    {
      id: 'myth',
      heading: 'The air on top does not wait',
      body: 'Here is that slice, scaled up, in a stream of smoke. The textbook story says air that splits at the nose must meet again at the tail, so the air over the longer top has to hurry to keep up. Release a line of smoke puffs together and watch. The top puffs do more than keep up: they reach the tail first and never rejoin the bottom ones. The air over the top really is faster. The rule that it has to meet up is simply wrong.',
      hint: 'Physicists call it the equal-transit-time fallacy. Smoke-tunnel films at Cambridge show the same race.',
      camera: { position: [-0.22, 4.33, 4.07], target: [-0.89, 3.93, 0.45] },
      dofAperture: 0.00016,
      focus: ['Over the top: already past the tail'],
      onEnter: enter('pulse', { ...SLICE, cut: 'pulse' }),
      timeline: loop({ duration: 8000, ticks: 120, fan: 7, state: { ...SLICE, cut: 'pulse' } }),
    },
    {
      id: 'pressure',
      heading: 'Bend the air, and the air pushes back',
      body: 'Look at the whole stream, not just the wing. Air rises to meet the nose before it gets there (upwash) and leaves the back edge heading down (downwash). Curving a stream of air takes a pressure difference across it, so the top of the wing sits in low pressure (blue) and the underside in a milder high (orange). Each small arrow is that pressure acting on the skin. The suction on top does most of the lifting.',
      hint: 'Spread over 123 m² of wing, that difference carries about 640 kg on every square metre.',
      camera: { position: [-0.4, 4.39, 3.63], target: [-0.7, 3.97, 0.37] },
      dofAperture: 0.00014,
      focus: ['Low pressure', 'Lift'],
      onEnter: enter('pressure', { ...SLICE, cut: 'speed', glow: true, surf: true, arrows: 'cut' }),
      timeline: loop({ duration: 8000, ticks: 120, fan: 7, state: { ...SLICE, cut: 'speed', glow: true, surf: true, arrows: 'cut' } }),
    },
    {
      id: 'stall',
      heading: 'Tilt it further, until it stalls',
      body: 'The angle between the wing and the oncoming air is the angle of attack. Tilt the slice up and it turns the air harder, and lift grows. Somewhere around 15° the air over the top can no longer follow the curve. It tears away into a churning wake and lift collapses. That is a stall, and it depends on angle, not speed: a wing that meets the air too steeply stalls however fast it is going.',
      hint: 'The tearing-away is drawn on top. The smooth-flow maths behind the smoke cannot produce it.',
      camera: { position: [-0.21, 4.32, 4.08], target: [-0.89, 3.99, 0.44] },
      dofAperture: 0.00014,
      focus: ['Lift'],
      onEnter: enter('aoa', { ...SLICE, cut: 'speed', arrows: 'cut' }),
      timeline: loop({ duration: 11000, ticks: 120, fan: 9, state: { ...SLICE, cut: 'speed', arrows: 'cut' }, pose: (u) => ({ aoa: pitchAt(u) }) }),
    },
    {
      id: 'flaps',
      heading: 'Slow down, grow more wing',
      body: 'Lift falls with the square of speed, and on approach an airliner flies at about a third of its cruising speed. So for takeoff and landing the wing reshapes itself. Slats slide forward and down off the nose, and flaps slide back and droop. The wing gets longer and far more curved, the smoke bends harder around it, and lift goes up without tilting the plane any further.',
      hint: 'You can watch this from a window seat on every landing.',
      camera: { position: [0.48, 3.68, 3.66], target: [-0.75, 3.98, 0.46] },
      dofAperture: 0.00012,
      focus: ['Slat', 'Fowler flap'],
      onEnter: enter('flaps', { ...SLICE, cut: 'speed', arrows: 'cut' }),
      timeline: loop({ duration: 9000, ticks: 120, fan: 7, state: { ...SLICE, cut: 'speed', arrows: 'cut' }, pose: (u) => ({ flaps: flapsAt(u) }) }),
    },
    {
      id: 'thrust',
      heading: 'The engines only fight drag',
      body: 'None of the lift comes from the engines. Their job is to cancel drag, and in cruise drag is small, about a seventeenth of the weight. The 36-blade fan at the front draws air in and throws it out of the back faster than it arrived. Pushing that air backward pushes the plane forward.',
      hint: 'Most of the thrust comes from fan air that bypasses the hot core.',
      camera: { position: [1.56, 1.08, 1.39], target: [0.02, 1.02, 0.66] },
      dofAperture: 0.00008,
      focus: ['Thrust', 'Fan: 36 blades'],
      onEnter: enter('thrust', { jet: true, arrows: 'thrust' }),
      timeline: loop({ duration: 8000, ticks: 120, fan: 15, state: { jet: true, arrows: 'thrust' } }),
    },
    {
      id: 'controls',
      heading: 'Steering is moving lift around',
      body: 'Each control surface is a small hinged flap that changes how much lift one part of the plane makes. Ailerons go one up and one down, so one wing lifts more and the plane rolls. The elevator on the tail pitches the nose up or down. The rudder on the fin pushes the tail sideways, so the nose yaws. Watch each surface move first, and the plane answer.',
      hint: 'Holding a surface over keeps the plane turning. It takes the opposite deflection to stop.',
      camera: { position: [-5.74, 3.66, 1.59], target: [-1.14, 1.07, -1.25] },
      focus: ['Aileron', 'Elevator', 'Rudder'],
      onEnter: enter('controls', {}),
      timeline: loop({ duration: 12000, ticks: 120, fan: 11, pose: controlsAt }),
    },
    {
      id: 'run',
      heading: 'It flies by throwing air at the ground',
      body: 'Put it all together. Behind the wing the air is still heading down: the plane stays up by turning a river of air downward, every second, the whole way across the sky. At each wingtip, air spills from the high-pressure underside round to the low-pressure top and trails behind as a spinning vortex. It flies by throwing air at the ground.',
      hint: 'Drag to orbit.',
      camera: { position: [-1.43, 2.73, -7.28], target: [0.9, 1.29, -1.26] },
      freeOrbit: true,
      focus: ['Downwash', 'Wingtip vortex'],
      onEnter: enter('run', { wide: true, vortex: true }),
      timeline: loop({ duration: 7000, ticks: 120, fan: 13, state: { wide: true, vortex: true } }),
    },
  ],
});
