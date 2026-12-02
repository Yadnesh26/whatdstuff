import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildEcg } from './model.js';

// Every step loops while active and drives the model through ONE pose call,
// tick(u), a pure function of the lap fraction. A lap is 4 s: five real-time
// heartbeats at 75 BPM (paper advances exactly 100 mm), or one beat in 5x
// slow motion on the battery step. Every onEnter calls handles.pin(...),
// which resets EVERY state flag to its default before merging the step's.

export default defineExplainer({
  ...meta,

  buildScene({ scene }) {
    return buildEcg({ scene });
  },

  stageOptions: { dof: true },

  steps: [
    {
      id: 'overview',
      heading: '1 · A heartbeat on pink paper',
      body: 'Ten coloured wires, ten sticky pads, and a cart printing a heartbeat onto pink grid paper. Nothing here listens to the heart, and nothing reaches it: the pads only touch skin. The body here is a tank of salt water, which, electrically, is very close to what you are. Every line on that paper is drawn from a voltage that leaks through it.',
      hint: 'The tank stands in for a torso, the way physicists model the body as a salty conductor. Drag to orbit · scroll to look inside.',
      camera: { position: [1.0, 2.85, 6.3], target: [-1.35, 1.95, 0.1] },
      dofAperture: 0.00003,
      onEnter: ({ handles }) => {
        handles.pin({});
        handles.setLabels('exterior');
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 4000, ease: 'linear', onUpdate: () => handles.tick(s.t) });
      },
    },
    {
      id: 'battery',
      heading: '2 · The heart is a battery that flips',
      body: 'Each beat, a wave of electrical activity sweeps through the heart muscle. While it travels, one side of the heart is positive and the other negative, so for a moment the heart is a battery. The arrow is that battery. It nudges one way for the small P wave, swings hard for the big QRS spike, then drifts back for the T wave. Salt water carries its field all the way out to the wall, where it has faded to about a thousandth of a volt.',
      hint: 'Slowed five times. Warm is positive, blue negative; each pad glows with the voltage the field puts on it.',
      camera: { position: [0.55, 2.2, 2.75], target: [0.55, 1.88, 0.0] },
      dofAperture: 0.00008,
      onEnter: ({ handles }) => {
        handles.pin({ field: 1, beats: 1 });
        handles.setLabels('heart');
      },
      focus: ['Heart: a flipping battery'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 4000, ease: 'linear', onUpdate: () => handles.tick(s.t) });
      },
    },
    {
      id: 'electrode',
      heading: '3 · A sticker that trades ions for electrons',
      body: 'Inside you, current is carried by dissolved salt: ions. In the wire it is carried by electrons. Something has to swap one for the other, and that is the sticker. Under the foam sits a silver snap coated in silver chloride, resting on salty gel. Chloride ions from the gel react with the silver and each one leaves an electron behind in the metal, which carries the signal up the wire. The reaction runs both ways, so the snap passes the signal along without charge piling up.',
      hint: 'One pad cut in half and magnified about ten times.',
      camera: { position: [0.62, 3.62, 2.25], target: [0.62, 3.26, 0.2] },
      dofAperture: 0.00012,
      onEnter: ({ handles }) => {
        handles.pin({ insert: 1 });
        handles.setLabels('electrode');
      },
      focus: ['Cl⁻ ions in', 'Electrons out'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 4000, ease: 'linear', onUpdate: () => handles.tick(s.t) });
      },
    },
    {
      id: 'leads',
      heading: '4 · A lead is an angle, not a wire',
      body: 'The machine never reads one pad on its own. It subtracts one from another. Lead I is left arm minus right arm, lead II is left leg minus right arm, lead III is left leg minus left arm, and the three make Einthoven’s triangle. Each lead traces the shadow the heart’s arrow casts on one side, so the same beat looks different in each, and II always equals I plus III. The six chest pads are each measured against the average of the three limbs, a point that sits electrically in the middle. Add three more limb combinations and ten pads give twelve views.',
      hint: 'Einthoven’s triangle drawn around the heart, each corner tied to its limb pad. The bars are the arrow’s shadow on each side; green is positive.',
      camera: { position: [0.85, 2.15, 3.6], target: [0.72, 1.85, 0.0] },
      dofAperture: 0.00005,
      onEnter: ({ handles }) => {
        handles.pin({ ein: 1 });
        handles.setLabels('leads');
      },
      focus: ['Lead I', 'Lead II', 'Lead III'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 4000, ease: 'linear', onUpdate: () => handles.tick(s.t) });
      },
    },
    {
      id: 'noise',
      heading: '5 · Throwing away the hum',
      body: 'The heartbeat is not the biggest signal on the pads. The wiring in the walls couples onto your whole body and shows up as a 50 or 60 hertz hum many times stronger than the beat. But it lands on every pad at once. So each pair of inputs goes to an instrumentation amplifier, which keeps only the difference between them: the hum cancels and the heartbeat survives. The tenth pad, on the right leg, belongs to no lead. The machine uses it to push the hum back into the body, inverted, cancelling it at the source.',
      hint: 'Hum drawn far smaller than it really is. The pulsing in the tank is slowed down so you can see it.',
      camera: { position: [0.45, 2.6, 3.7], target: [-0.2, 2.05, 0.1] },
      dofAperture: 0.00004,
      onEnter: ({ handles }) => {
        handles.pin({ noise: 1, reveal: 1 });
        handles.setLabels('noise');
      },
      focus: ['Instrumentation amp', 'Difference: heart only'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 4000, ease: 'linear', onUpdate: () => handles.tick(s.t) });
      },
    },
    {
      id: 'inside',
      heading: '6 · Filter, count, isolate',
      body: 'Under the shell, every lead crosses one small board. Filters keep only 0.05 to 150 hertz, and the slow end strips away the steady voltage each pad’s chemistry adds, which can reach 300 millivolts: three hundred times the heartbeat. A converter then measures each lead 500 times a second, the white dots. A gap cut right through the board splits the patient side from the side wired to the wall. Data crosses it through tiny transformers and isolators, never through copper, so mains current has no path to the patient.',
      hint: 'Dots at the true 500 per second.',
      camera: { position: [0.3, 2.75, 1.05], target: [-0.72, 2.0, -0.1] },
      dofAperture: 0.0001,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, inside: 1 });
        handles.setLabels('inside');
      },
      focus: ['24-bit converter', 'Isolation gap'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 4000, ease: 'linear', onUpdate: () => handles.tick(s.t) });
      },
    },
    {
      id: 'paper',
      heading: '7 · The paper is a ruler',
      body: 'The printer has no ink. Its head is a row of tiny heaters, and wherever one switches on, the heat-sensitive paper turns black. The paper feeds at exactly 25 millimetres a second and the trace moves 10 millimetres for every millivolt, so each small square is 0.04 seconds and each large one 0.2. From one beat to the next here is four large squares: 0.8 seconds, or 75 beats a minute. That is how a doctor reads your rhythm, by counting boxes.',
      hint: 'The orange points on the head are the heaters firing right now, one per trace.',
      camera: { position: [-0.32, 2.4, 1.32], target: [-0.82, 2.0, 0.5] },
      dofAperture: 0.00016,
      onEnter: ({ handles }) => {
        handles.pin({ reveal: 1, ruler: 1 });
        handles.setLabels('paper');
      },
      focus: ['Thermal print head'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 4000, ease: 'linear', onUpdate: () => handles.tick(s.t) });
      },
    },
    {
      id: 'finale',
      heading: '8 · Ten stickers, twelve angles, one battery',
      body: 'Shell back on, paper running. A battery flipping inside a bag of salt water puts about a millivolt on your skin. Silver chloride turns it into current in a wire, subtraction throws away the hum, and twelve different subtractions become twelve views of the same beat, drawn at 25 millimetres a second. Ten stickers. Twelve angles. One battery.',
      camera: { position: [2.6, 2.35, 5.2], target: [-0.35, 1.7, 0.1] },
      freeOrbit: true,
      dofAperture: 0.00003,
      onEnter: ({ handles }) => {
        handles.pin({});
        handles.setLabels(false);
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 4000, ease: 'linear', onUpdate: () => handles.tick(s.t) });
      },
    },
  ],
});
