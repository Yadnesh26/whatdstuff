import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildFoldingPhone } from './model.js';

// Every step loops while active, and each timeline drives the model through
// ONE pose program (phoneLoop / stackExplode / stackBend / hingeLoop /
// plateLoop), each a pure function of the lap fraction with u=0 and u=1
// identical: the phone closes again, the slab flattens, the hinge reopens.
//
// Every onEnter calls handles.pin(...), which resets EVERY state scalar to
// its default before merging the step's values.

export default defineExplainer({
  ...meta,

  buildScene({ scene }) {
    return buildFoldingPhone({ scene });
  },

  stageOptions: { dof: true },

  steps: [
    {
      id: 'overview',
      heading: '1 · Glass that folds in half',
      body: 'Close this phone and its 7.6-inch screen folds completely in half, glass and all, until the two halves meet face to face. Open it and the fold all but disappears. It has to survive that every time you check a message, for years. The secret is not some bendy wonder material. It is the way the screen is put together.',
      hint: 'Modelled on Apple’s iPhone Duo (2026). Drag to orbit · scroll to look inside.',
      camera: { position: [1.11, 3.25, 7.24], target: [-1.97, 0.18, 0.52] },
      dofAperture: 0.00003,
      onEnter: ({ handles }) => {
        handles.pin({ view: 'phone' });
        handles.setLabels('exterior');
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 8000, ease: 'linear', onUpdate: () => handles.phoneLoop(s.t) });
      },
    },
    {
      id: 'stack',
      heading: '2 · Ten layers, not one sheet',
      body: 'Magnify the screen and it comes apart into about ten layers. On top sits a matte polymer cover. Under it is glass a few hundredths of a millimetre thick, then the OLED panel that makes the light, then more glass, then a titanium plate. Between each pair is a film of soft, clear adhesive, and that adhesive turns out to be the most important part.',
      hint: 'Thicknesses drawn hugely enlarged. Apple names these layers but not their exact order or thickness.',
      camera: { position: [3.7, 1.82, 6.92], target: [-0.59, 0.39, -0.21] },
      dofAperture: 0.00006,
      onEnter: ({ handles }) => {
        handles.pin({ view: 'stack' });
        handles.setLabels('stack');
      },
      focus: ['Slip adhesive'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 7000, ease: 'linear', onUpdate: () => handles.stackExplode(s.t) });
      },
    },
    {
      id: 'pages',
      heading: '3 · Pages of a book',
      body: 'Bend anything thick and its outside has to stretch. Glue these layers into one solid slab and the glass, sitting far from the middle, would have to stretch around ten percent to fold. Glass cracks at about one. So the adhesive lets every layer slide and bend on its own, like the pages of a book, and each sheet stretches only across its own thin width: about one percent. The giveaway is at the ends, which fan out just as a bent book’s pages do.',
      hint: 'Illustrative figures: 0.03 mm glass in a 0.3 mm stack, bent to a 1.5 mm radius. The fanning is drawn hugely enlarged.',
      camera: { position: [0.58, 0.91, 3.76], target: [-0.82, 0.73, -0.07] },
      dofAperture: 0.00006,
      onEnter: ({ handles }) => {
        handles.pin({ view: 'stack' });
        handles.setLabels('pages');
      },
      focus: ['Glued: glass stretches ~10%', 'Ends fan out like pages'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 10000, ease: 'linear', onUpdate: () => handles.stackBend(s.t) });
      },
    },
    {
      id: 'waterdrop',
      heading: '4 · The fold is never sharp',
      body: 'Strain also grows as a bend tightens, so the screen is never allowed to crease flat. As the phone closes, plates under the fold tilt out of the way and the screen curls into a teardrop-shaped loop inside the spine, millimetres across instead of a sharp kink. The loop pinches back in at its neck, and that is what lets the two halves still close flat against each other.',
      hint: 'A slice through the hinge. Apple has not published its hinge geometry; this is the teardrop design used across current foldables.',
      camera: { position: [0.81, 1.37, 6.34], target: [-1.84, 0.92, 0.45] },
      dofAperture: 0.00006,
      onEnter: ({ handles }) => {
        handles.pin({ view: 'hinge' });
        handles.setLabels('waterdrop');
      },
      focus: ['Teardrop loop'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 7000, ease: 'linear', onUpdate: () => handles.hingeLoop(s.t) });
      },
    },
    {
      id: 'gears',
      heading: '5 · Gears keep it in step',
      body: 'In the spine, a row of meshed gears ties the halves together. Each turns the opposite way to its neighbour, so the halves always move as mirror images: you cannot swing one side without the other. Arms from the outer gears reach into each half and slide along rails as it turns, because the halves do not pivot on one fixed pin. They follow the curved path the screen’s loop needs.',
      hint: 'Gears drawn on the face of the slice. This is the common foldable layout; Apple has not published its own.',
      camera: { position: [0.9, 0.7, 3.25], target: [-0.57, 0.46, 0.62] },
      dofAperture: 0.0001,
      onEnter: ({ handles }) => {
        handles.pin({ view: 'hinge', gears: 1 });
        handles.setLabels('gears');
      },
      focus: ['Synchronising gears', 'Arm slides in a rail'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 7000, ease: 'linear', onUpdate: () => handles.hingeLoop(s.t) });
      },
    },
    {
      id: 'plate',
      heading: '6 · The plate, and the crease',
      body: 'Peel away the titanium plate and its middle is full of tiny holes, drilled only where the screen folds. They let that strip flex while the rest stays stiff and holds each half dead flat. It is still not perfect. A crease about 0.05 millimetres deep is there from new, and one test measured it at 0.17 millimetres after 3,000 folds. The matte cover scatters light so you rarely see it.',
      hint: 'Drilled plate per supply-chain reports, not confirmed by Apple. Crease drawn hugely exaggerated; depths from HTX Studio’s measurements.',
      camera: { position: [0.8, 4.25, 4.61], target: [-1.22, 0.16, 0.37] },
      dofAperture: 0.00006,
      onEnter: ({ handles }) => {
        handles.pin({ view: 'stack', lift: 1, slide: 1, crease: 1 });
        handles.setLabels('plate');
      },
      focus: ['Laser-drilled fold zone', 'Crease: 0.05 mm when new'],
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 8000, ease: 'linear', onUpdate: () => handles.plateLoop(s.t) });
      },
    },
    {
      id: 'finale',
      heading: '7 · A book, not a board',
      body: 'Back to the whole phone. Every time it closes, ten layers slide over one another like pages, the screen curls into a teardrop where a sharp crease would be, and the gears keep both halves in step. It folds like a book, not a board.',
      camera: { position: [-1.24, 2.88, 6], target: [-0.71, 0.4, -0.01] },
      freeOrbit: true,
      dofAperture: 0.00003,
      onEnter: ({ handles }) => {
        handles.pin({ view: 'phone' });
        handles.setLabels(false);
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, { t: 1, duration: 4500, ease: 'linear', onUpdate: () => handles.phoneLoop(s.t) });
      },
    },
  ],
});
