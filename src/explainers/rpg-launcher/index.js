import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildRpg } from './model.js';

// Zoom-in / reveal story: the loaded launcher, solid -> tube cut open, the
// over-calibre round sliding out and apart -> one shot, cut open (hammer,
// booster gas, backblast, equal-and-opposite momentum) -> the round alone on a
// compressed range (fins open, rocket lights at 11 m) -> a 6.5x cut-away
// warhead against a plate (pulse, collapse, jet) -> the solid launcher firing.
//
// Each step drives ONE lap scalar (sway / load / fire / fly / hit) through a
// LOCAL tween state; onEnter pins the mode, the cutaway, the labels and zeroes
// every other scalar, so scrolling either way lands on a clean frame.
//
// Conceptual physics only (story.js scope note): no fills, masses or build
// detail anywhere in the copy.

const view =
  (mode, labels, { cut = 0 } = {}) =>
  ({ handles }) => {
    handles.pin({ mode, cut });
    handles.setLabels(labels);
  };

const lap = (key, duration) => ({ tl, handles }) => {
  const s = { t: 0 }; // LOCAL tween state — never shared across steps
  tl.add(s, {
    t: 1,
    duration,
    ease: 'linear',
    onUpdate: () => handles.set({ [key]: s.t }),
  });
};

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildRpg({ scene });
  },

  steps: [
    {
      id: 'launcher',
      heading: 'A pipe, open at both ends',
      body: 'This is an RPG-7-pattern launcher: a steel pipe a little under a metre long and 40 mm across inside, with a pistol grip, an optical sight, and a wooden guard round its middle so the gunner never touches hot metal. The back end flares into a cone and is wide open. Now look at the front: the grenade is too fat to fit in the pipe, so it sits outside, already loaded.',
      hint: 'Drag to orbit · scroll to look inside.',
      camera: { position: [0.5, 2.3, 7.0], target: [-1.0, 0.85, 0] },
      dofAperture: 0.00002,
      focus: ['Warhead'],
      onEnter: view('display', 'exterior'),
      timeline: lap('sway', 9000),
    },
    {
      id: 'round',
      heading: 'Only the tail goes in',
      body: 'The bore is 40 mm; the warhead is 85 mm. So the round goes in from the front, tail first, and only the tail fits: a thin boom with long fins folded flat against it, and a booster charge at the very back. The warhead and its rocket motor stay out in the open. The round is two pieces screwed together, and the booster is the piece that does the launching.',
      camera: { position: [2.19, 1.98, 6.02], target: [0.59, 1.0, 0] },
      dofAperture: 0.00008,
      focus: ['Booster charge'],
      onEnter: view('display', 'round', { cut: 1 }),
      timeline: lap('load', 9000),
    },
    {
      id: 'fire',
      heading: 'Fired like a gun, with no kick',
      body: 'Squeeze the trigger and a spring-loaded hammer snaps onto a pin that fires the booster. Its gas shoves the grenade out of the front at about 115 m/s, and at the same moment rushes out of the open back just as hard. The two pushes cancel, so the launcher barely moves: no recoil worth the name. The price is a cone of fire and gas behind the gunner, which is why nobody stands back there.',
      camera: { position: [-0.46, 2.21, 7.85], target: [-1.97, 0.9, 0] },
      dofAperture: 0.00003,
      focus: ['Hammer', 'Backblast'],
      onEnter: view('display', 'fire', { cut: 1 }),
      timeline: lap('fire', 5000),
    },
    {
      id: 'flight',
      heading: 'The rocket waits',
      body: 'Clear of the tube, the folded fins spring open and keep the nose pointed forward, and small angled vanes at the tail turn the round slowly so any lopsidedness evens out. Then, about 11 metres out, a delay lights the rocket. Its exhaust leaves through a ring of angled nozzles just behind the warhead, not from the tail, and pushes the grenade from 115 to about 295 m/s. The wait is for the gunner: by the time the rocket fires, it is too far away to burn them.',
      hint: 'Range compressed: the posts are spaced for clarity, not to scale.',
      camera: { position: [0.4, 1.6, 4.2], target: [-0.5, 1.0, 0] },
      dofAperture: 0.00006,
      focus: ['Rocket nozzles · light at ~11 m'],
      onEnter: view('flight', 'flight'),
      timeline: lap('fly', 7000),
    },
    {
      id: 'impact',
      heading: 'It does not melt through',
      body: 'When the nose hits, a crystal in its tip is crushed and gives off a pulse of electricity that runs back along the body to a detonator at the base. The charge goes off from behind and collapses the copper cone in front of it onto its own axis, squeezing it into a thin jet whose tip moves at about 8 km/s. Nothing melts: the jet stays solid copper, and the pressure where it lands is so great that the steel flows out of its way like a liquid.',
      hint: 'Because the copper does the work, the grenade’s own speed hardly matters.',
      camera: { position: [-0.1, 1.6, 6.6], target: [-1.0, 1.1, 0] },
      dofAperture: 0.0001,
      focus: ['Copper cone', 'Copper jet · about 8 km/s'],
      onEnter: view('impact', 'impact'),
      timeline: lap('hit', 9000),
    },
    {
      id: 'run',
      heading: 'Thrown, then rocket, then copper',
      body: 'Put back together: a pipe that throws without kicking, a rocket that waits until it is safely away, and a cone of copper that does the real work. If the grenade hits nothing, its fuze destroys it after about 4.5 seconds, some 900 metres out.',
      hint: 'Drag to orbit.',
      camera: { position: [2.6, 2.6, 6.2], target: [-0.6, 0.85, 0] },
      freeOrbit: true,
      dofAperture: 0.00002,
      onEnter: view('display', false),
      timeline: lap('fire', 3600),
    },
  ],
});
