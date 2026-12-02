import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildPrivacyDisplay } from './model.js';

// Every step loops while active and drives the model through ONE pose program
// (heroLoop / liftLoop / wideLoop / narrowLoop / switchLoop / meterLoop /
// partialLoop / spinLoop), each a pure function of the lap fraction with u=0
// and u=1 identical. Every onEnter calls handles.pin(...), which resets EVERY
// state scalar (turntable yaw included) before merging the step's values.

const loop = (fn, duration) => ({ tl, handles }) => {
  const s = { t: 0 };
  tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles[fn](s.t) });
};

export default defineExplainer({
  ...meta,

  buildScene({ scene }) {
    return buildPrivacyDisplay({ scene });
  },

  stageOptions: { dof: true },

  steps: [
    {
      id: 'overview',
      heading: '1 · A screen only you can read',
      body: 'Turn this phone away and the messages stay bright: the person in the next seat can read every word. Flip one switch in the quick settings and turn it again. From the side, the screen goes black, while head-on nothing has changed. There is no film stuck on the glass. The trick is built into the pixels themselves.',
      hint: 'Modelled on the Galaxy S26 Ultra (2026), the first phone with Samsung Display’s Flex Magic Pixel panel. Drag to orbit · scroll to look inside.',
      camera: { position: [0.47, 2.24, 4.71], target: [-1.04, 1.47, 0.05] },
      dofAperture: 0.00003,
      focus: ['Privacy display: off'],
      onEnter: ({ handles }) => {
        handles.pin({ view: 'phone' });
        handles.setLabels('phone');
      },
      timeline: loop('heroLoop', 9000),
    },
    {
      id: 'pixels',
      heading: '2 · Two kinds of pixel',
      body: 'Magnify the panel and its coloured subpixels come in two kinds. The wide ones sit in open windows in the black grid that separates every subpixel. Their narrow twins sit at the bottom of deep wells, where that black grid has been built up in stacked layers around them. Underneath, both are ordinary OLED emitters, each driven by its own transistors.',
      hint: 'Drawn hugely enlarged: real subpixels are a few thousandths of a millimetre across. Samsung has not published the exact layout, well depth or number of layers.',
      camera: { position: [0.37, 4.08, 5.08], target: [-0.98, 0.75, 0.34] },
      dofAperture: 0.00006,
      focus: ['Wide subpixel', 'Narrow subpixel'],
      onEnter: ({ handles }) => {
        handles.pin({ view: 'macro', rays: 0 });
        handles.setLabels('pixels');
      },
      timeline: loop('liftLoop', 7000),
    },
    {
      id: 'wide',
      heading: '3 · Wide pixels light up the room',
      body: 'Light only the wide subpixels and their glow leaves at every angle, then bends further outward as it leaves the cover glass. That is how every OLED screen works, and it is why the person beside you can read your messages. A stick-on privacy film blocks that sideways light with microscopic blinds over the whole screen, which dims the picture for you too, and it never switches off.',
      hint: 'Light paths drawn from each subpixel’s centre. Light steeper than about 42° inside the glass is trapped in any screen, so it is not drawn.',
      camera: { position: [-0.13, 3.01, 7.43], target: [-1.22, 1, 0.52] },
      dofAperture: 0.00004,
      focus: ['Light reaches the side'],
      onEnter: ({ handles }) => {
        handles.pin({ view: 'macro', rays: 1, wide: 1, narrow: 0 });
        handles.setLabels('wide');
      },
      timeline: loop('wideLoop', 6000),
    },
    {
      id: 'narrow',
      heading: '4 · Narrow pixels shine straight up',
      body: 'Now light only the narrow ones. Each shines up its well, and any light heading off at a steep angle runs into the stacked black walls and is absorbed. Only light travelling almost straight up makes it out of the top. Even after it bends at the glass, it leaves in a slim cone.',
      hint: 'In this drawing the well lets out light within about 18° of straight up, which the glass widens to about 27°.',
      camera: { position: [-0.04, 1.09, 2.33], target: [-0.13, 0.88, 0.61] },
      dofAperture: 0.00012,
      focus: ['Steep light absorbed', 'Straight light escapes'],
      onEnter: ({ handles }) => {
        handles.pin({ view: 'macro', rays: 1, wide: 0, narrow: 1 });
        handles.setLabels('narrow');
      },
      timeline: loop('narrowLoop', 6000),
    },
    {
      id: 'switch',
      heading: '5 · The switch is which pixels light',
      body: 'Nothing moves when privacy mode turns on. With it off, the phone lights both kinds of subpixel and light sprays out to the sides. Switch it on and the wide subpixels drop to a minimum while the narrow ones carry the picture. Almost all the light leaving the screen is now aimed at the person holding it.',
      camera: { position: [-2.44, 3.58, 5.24], target: [-1.34, 1, 0.05] },
      dofAperture: 0.00004,
      focus: ['Privacy off: both kinds lit'],
      onEnter: ({ handles }) => {
        handles.pin({ view: 'macro', rays: 1 });
        handles.setLabels('switch');
      },
      timeline: loop('switchLoop', 8000),
    },
    {
      id: 'measure',
      heading: '6 · Measured: 3.5% at 45°',
      body: 'UL Solutions measured the panel with a light meter. Head-on, the screen is at full brightness. Step 45° to the side and only 3.5% of that light reaches you. At 60°, it is under 1%. The test found the same blackout to the left, right, above and below, which fits with the black walls surrounding each narrow subpixel on every side.',
      hint: 'Figures from UL Solutions’ verification (at 60°: “0.9% or less”). The fade between them is our fitted curve, and drives this screen as you orbit.',
      camera: { position: [-1.81, 2.38, 4.84], target: [-0.39, 1.38, -0.12] },
      dofAperture: 0.00003,
      focus: ['0°: 100% brightness'],
      onEnter: ({ handles }) => {
        handles.pin({ view: 'phone', priv: 1, meter: 1 });
        handles.setLabels('measure');
      },
      timeline: loop('meterLoop', 9000),
    },
    {
      id: 'partial',
      heading: '7 · Private only where it matters',
      body: 'Because privacy is chosen pixel by pixel, the phone can make just part of the screen private. In partial mode, a pop-up notification is drawn with narrow subpixels only, while the rest of the screen uses both. The person beside you can still see your chat, but not your one-time code.',
      hint: 'Partial mode as described by Samsung. The phone can also turn privacy on by itself when chosen apps open.',
      camera: { position: [0.48, 2.12, 3.13], target: [-0.58, 1.8, -0.11] },
      dofAperture: 0.00006,
      focus: ['Pop-up: narrow only'],
      onEnter: ({ handles }) => {
        handles.pin({ view: 'phone' });
        handles.setLabels('partial');
      },
      timeline: loop('partialLoop', 9000),
    },
    {
      id: 'finale',
      heading: '8 · Half the pixels, aimed only at you',
      body: 'Back to the whole phone. There is no film and no filter, and nothing moves: just a second set of subpixels sunk in black wells, and a choice about which set to light. Drag to orbit and watch the screen vanish as you move off to the side. Half the pixels, aimed only at you.',
      camera: { position: [-3.18, 2.66, 3.75], target: [-0.82, 1.41, -0.7] },
      freeOrbit: true,
      dofAperture: 0.00003,
      onEnter: ({ handles }) => {
        handles.pin({ view: 'phone', priv: 1 });
        handles.setLabels(false);
      },
      timeline: loop('spinLoop', 6000),
    },
  ],
});
