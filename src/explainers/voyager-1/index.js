import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildVoyager } from './model.js';

// Story (see story.js): the probe one light-day out, its plutonium power, how
// the whole spacecraft aims the dish, the 22-watt beam, the day-long trip on a
// to-scale strip, the 70 m dish that catches it, and the two-day round trip.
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
    return buildVoyager({ scene });
  },

  steps: [
    {
      id: 'probe',
      heading: 'One light-day from home',
      body: 'This is Voyager 1, launched in 1977. On 18 November 2026 it became the first thing people have built to reach one light-day from Earth: 25.9 billion km, so far that its radio signal takes a full 24 hours to get home. NASA still hears its carrier signal every day, proof the dish is still aimed at us, though since 14 November the data riding on it has paused while engineers work out why. Nearly everything on it serves that one job: keep the white 3.7 m dish pointed at a faint blue dot.',
      hint: 'Drag to orbit. Earth and the Sun are drawn huge and close; the real distance comes later.',
      camera: { position: [0.02, 2.71, 3.73], target: [0.28, 1.74, -0.87] },
      dofAperture: 0.00002,
      focus: ['High-gain antenna · 3.7 m'],
      onEnter: view({ view: 'probe', mode: 'idle' }, 'probe'),
      timeline: phaseLoop(8000),
    },
    {
      id: 'power',
      heading: 'Power from decaying plutonium',
      body: 'Out here the Sun is only a bright star, far too dim for solar panels. Instead, three finned cylinders on a boom each hold 24 pellets of plutonium-238, which stay hot as they decay. Rings of thermocouples sit between that hot core and the cold fins, and heat flowing across them makes electricity. The three gave about 470 watts at launch. Today it is about 220, and 4 watts less every year.',
      hint: 'One generator is cut open; the orange pulses are heat on its way out.',
      camera: { position: [1.65, 2.42, 0.93], target: [0.43, 2.0, 1.26] },
      dofAperture: 0.0002,
      focus: ['Plutonium-238 fuel', 'Thermocouples'],
      onEnter: view({ view: 'probe', mode: 'power', reveal: 1 }, 'power'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'aim',
      heading: 'The whole spacecraft is the aiming mount',
      body: 'The dish is bolted to the body and cannot swivel, so Voyager turns itself. A sun sensor on the dish watches the Sun. From this far out, Earth sits less than a third of a degree from the Sun, so holding the Sun steady holds Earth in the beam. A star tracker locked on the bright star Canopus stops the probe rolling. When it drifts, a short puff of hydrazine from a thruster nudges it back.',
      hint: 'The drift and the angles are exaggerated so you can see them.',
      camera: { position: [-0.06, 2.72, 3.75], target: [0.19, 1.74, -0.88] },
      dofAperture: 0.00002,
      focus: ['Sun sensor', 'Thruster'],
      onEnter: view({ view: 'probe', mode: 'aim' }, 'aim'),
      timeline: phaseLoop(7000),
    },
    {
      id: 'beam',
      heading: 'Twenty-two watts, half a degree',
      body: 'Voyager\'s transmitter puts out about 22 watts, less than a fridge bulb, and the dish squeezes it into a beam about half a degree wide. In normal operation data leaves at 160 bits per second, about one text message every eight seconds. Even so narrow a beam has spread wider than the gap between Earth and the Sun by the time it gets here, so our dishes catch only a sliver of it.',
      hint: 'Compare the two bars. Angles are exaggerated about 25x, all by the same amount, so their ratio is true.',
      camera: { position: [0.07, 3.06, 4.92], target: [0.39, 1.83, -0.89] },
      dofAperture: 0.00002,
      focus: ['Beam width on arrival', 'Earth–Sun gap'],
      onEnter: view({ view: 'probe', mode: 'beam' }, 'beam'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'distance',
      heading: 'A day in transit',
      body: 'Here the distances are to scale; only the objects are enlarged. Every planet is crowded into the first sixth of the strip. A signal from Voyager crosses Neptune\'s orbit after 20 hours and needs 4 more to reach Earth. Each tick on the front edge is one light-hour, and the dial counts them. Whatever Voyager says, we hear a day later.',
      hint: 'Earth\'s orbit would be thinner than a line here, so Earth is nudged clear of the Sun.',
      camera: { position: [-5.31, 2.86, 4.68], target: [-1.61, 0.36, -0.82] },
      focus: ['Neptune · 4 light-hours out', 'Hours in transit'],
      onEnter: view({ view: 'strip', mode: 'down' }, 'strip'),
      timeline: phaseLoop(9000),
    },
    {
      id: 'dsn',
      heading: 'Listening with a 70-metre ear',
      body: 'NASA\'s Deep Space Network has big dishes in California, Spain and Australia, so one of them can always face Voyager as Earth turns. The 70 m reflector gathers the beam onto a smaller subreflector, which bounces it down into a receiver chilled to a few degrees above absolute zero to quiet its own noise. What arrives is less than a billionth of a billionth of a watt. Error-correcting codes then rebuild the bits from the noise.',
      hint: 'The blue packets are the incoming signal; gold is what the decoder recovers.',
      camera: { position: [2.82, 3.71, 7.01], target: [-1.33, 2.01, 0.86] },
      dofAperture: 0.00003,
      focus: ['Receiver · a few kelvin', 'Error-correcting decoder'],
      onEnter: view({ view: 'dsn' }, 'dsn'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'round-trip',
      heading: 'Two days to ask a question',
      body: 'Commands go the other way. A big dish transmits with about 20 kilowatts, and Voyager\'s own dish picks the signal up. The command creeps out at 16 bits per second and takes 24 hours to arrive, and any reply takes 24 more to come back. Every fix engineers try costs two days to check. Every bit still arrives a day late.',
      hint: 'Gold: the command going out. Blue: the reply. Each lamp is one day.',
      camera: { position: [4.74, 2.35, 5.44], target: [-0.34, 0.44, 0.87] },
      focus: ['Command · 16 bits per second', 'Two days, round trip'],
      freeOrbit: true,
      onEnter: view({ view: 'strip', mode: 'trip' }, 'trip'),
      timeline: phaseLoop(8000),
    },
  ],
});
