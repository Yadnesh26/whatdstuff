import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildNightVision } from './model.js';

// Story (see story.js): one goggle, two ways of seeing, told against a small
// night scene with a round "what you see" view that changes step by step.
// Colour language throughout: blue = light, gold = electrons, green = the
// picture, orange = heat.
//
// Seamless loops: every step drives ONE scalar, setPhase(u); every motion in
// model.js is a whole number of cycles of it (see model.js's header).

// Each step's camera, defined once: the view disc turns to face it.
const CAM = {
  eye: { position: [-7.4, 5.0, 2.2], target: [-1.0, 1.1, -0.25] },
  amplify: { position: [-6.6, 3.0, 1.2], target: [-1.0, 1.1, -0.15] },
  cathode: { position: [-6.2, 4.2, 3.2], target: [-2.4, 3.1, 0.4] },
  cascade: { position: [-1.9, 6.5, 7.6], target: [-1.8, 5.2, 0.8] },
  screen: { position: [-5.6, 4.6, 3.4], target: [-2.2, 3.3, -0.4] },
  heat: { position: [-7.0, 3.6, 1.8], target: [-0.9, 1.3, -0.1] },
  fusion: { position: [-7.4, 5.0, 2.2], target: [-1.0, 1.1, -0.25] },
};

// Pin ALL scene state on entering a step (pre-flight #4).
const view =
  (cam, state, labels = false) =>
  ({ handles }) => {
    handles.set({ ...state, look: cam.position });
    handles.setLabels(labels);
  };

// `t0` starts the loop part-way through its lap (seamless: every motion is
// periodic in the phase). Used to land a loop event on a narrated word.
function phaseLoop(duration, t0 = 0) {
  return ({ tl, handles }) => {
    const s = { t: 0 }; // LOCAL state — never share tween targets across steps
    tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.setPhase(s.t + t0) });
  };
}

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildNightVision({ scene });
  },

  steps: [
    {
      id: 'two-eyes',
      heading: 'Two ways to see in the dark',
      body: "This goggle has two kinds of eye. The two big barrels are light amplifiers: they take the faint starlight that's around even on a dark night and make it bright. The small grey lens between them belongs to a heat camera, which needs no light at all. The circle shows what your own eye gets out here on a moonless night: almost nothing.",
      hint: 'Colour key for every step: blue = light, gold = electrons, green = the picture, orange = heat. The car is a small model. Drag to orbit.',
      camera: CAM.eye,
      dofAperture: 0.00003,
      focus: ['Light amplifier ×2'],
      onEnter: view(CAM.eye, { mode: 'eye', sway: 0.14, disc: [0.0, 3.05, 2.4], img: 'eye' }, 'eye'),
      timeline: phaseLoop(9000),
    },
    {
      id: 'amplify',
      heading: 'A light multiplier',
      body: 'Open one barrel and the heart of it is a sealed tube. A lens gathers the few photons (tiny packets of light) coming off the car and focuses them onto the front of the tube. Out of the back comes the same picture, tens of thousands of times brighter, and the eyepiece enlarges it for your eye.',
      hint: 'Only a few blue photons go in; a stream of green comes out. The next three steps go inside the tube.',
      camera: CAM.amplify,
      dofAperture: 0.00004,
      focus: ['Intensifier tube'],
      onEnter: view(CAM.amplify, { mode: 'amplify', podReveal: 1, disc: [0.0, 2.55, 2.0], img: 'green', link: 'green' }, 'amplify'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'photocathode',
      heading: 'Light turns into electrons',
      body: 'Here is that tube, enlarged. The back of its glass window is coated with a thin layer of gallium arsenide. When a photon hits the coating it can knock out an electron, a tiny particle of electricity. A voltage pulls each electron on toward the next layer.',
      hint: 'Drawn about five times life size; the real tube is 18 mm across. Not every photon frees an electron: the best tubes manage about one in three.',
      camera: CAM.cathode,
      dofAperture: 0.00005,
      focus: ['Light hits this coating'],
      onEnter: view(CAM.cathode, { mode: 'cathode', podReveal: 1, tubeView: true }, 'cathode'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'mcp',
      heading: 'One electron becomes a thousand',
      body: "Next the electron reaches a glass plate drilled with millions of tiny tilted channels, each about a tenth the width of a hair. It can't fly straight through, so it hits the channel wall, and the hit knocks out a couple more electrons. Each of those hits the wall further down and knocks out more again. One electron goes in; about a thousand come out.",
      hint: 'One channel, enlarged enormously. A real one is 40 to 60 times longer than it is wide, so it gets many more hits than the six drawn here.',
      camera: CAM.cascade,
      dofAperture: 0.0001,
      focus: ['Every hit knocks out more'],
      onEnter: view(CAM.cascade, { mode: 'cascade', podReveal: 1, tubeView: true, insert: true }, 'cascade'),
      // offset so the short's stat line ("…about a thousand") lands on the
      // exit cloud and the "…1,000" count (video.js shot 12)
      timeline: phaseLoop(5000, 0.22),
    },
    {
      id: 'phosphor',
      heading: 'Electrons back into light',
      body: 'The swarm of electrons slams into a screen coated with phosphor, which glows green wherever they land. That glow is the picture. The lens at the front flipped it upside down, so the screen sits on a bundle of glass fibres twisted half a turn: follow the bright fibre from top to bottom, and the picture comes out the right way up.',
      hint: 'Green because the eye is most sensitive to green light, so a dim green picture is the easiest to read. Some newer tubes use a white phosphor instead.',
      camera: CAM.screen,
      dofAperture: 0.00008,
      focus: ['Screen glows green'],
      onEnter: view(CAM.screen, { mode: 'screen', podReveal: 1, tubeView: true }, 'screen'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'thermal',
      heading: 'Seeing heat instead of light',
      body: "Anything warm gives off invisible infrared light, and here the car's hot engine, tyres and exhaust glow brightest. Ordinary glass blocks this kind of infrared, so the heat camera's lens is made of germanium, a grey crystal it passes straight through. Behind the lens, each pixel of the sensor is a tiny bridge that warms up, and as it warms, electricity flows through it more easily. That makes a picture of heat.",
      hint: 'Heat is drawn orange (false colour). The flap that swings across the sensor is a shutter: every few minutes it closes for a moment so the camera can recalibrate. That is the click thermal cameras make. The best sensors notice a difference of 0.05 °C.',
      camera: CAM.heat,
      dofAperture: 0.00005,
      focus: ['Germanium lens'],
      onEnter: view(CAM.heat, { mode: 'heat', thermReveal: 1, heat: 1, disc: [0.1, 2.95, 2.4], img: 'heat', link: 'heat' }, 'heat'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'fusion',
      heading: 'Both at once',
      body: 'In fusion mode the goggle lays the heat picture over the green one. You see the night scene bright and green, and anything warm glows out of it, even in the deepest shadow. One photon in, a thousand electrons out, plus a camera that sees warmth itself.',
      hint: "Fusion designs differ, and military goggles' exact optics aren't published. A common layout uses a tiny display and a part-mirror to lay the heat image into one eyepiece. Drag to orbit.",
      camera: CAM.fusion,
      freeOrbit: true,
      dofAperture: 0.00003,
      focus: ['Orange: heat'],
      onEnter: view(CAM.fusion, { mode: 'fusion', heat: 0.6, disc: [0.0, 3.05, 2.4], img: 'fused', link: 'both' }, 'fusion'),
      timeline: phaseLoop(8000),
    },
  ],
});
