import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildClothesIron } from './model.js';

// Reveal story (story.js beats 1-7): the sealed iron on a crumpled shirt, the
// shell ghosting away, the heat, the bimetal thermostat, the drip-to-steam
// path, one cotton fibre magnified, then re-solidify and free orbit.
//
// SEAMLESS LOOPS: every step drives ONE local scalar s.t 0 -> 1 linearly; the
// model derives every motion from it in whole cycles per lap (see model.js
// header), so each lap wraps on an identical pose. No two timelines tween the
// same property.

// Pin ALL scene state on entering a step (pre-flight #4): reveal, steam, heat
// mode, heat waves, macro insert, turntable spin AND labels.
const view =
  ({
    reveal = 0,
    steamOn = true,
    heatMode = 'cycle',
    waves = false,
    macroOn = false,
    hideShell = false,
    labels = false,
  }) =>
  ({ handles }) => {
    handles.set({ reveal, steamOn, heatMode, waves, macroOn, hideShell, spin: 0 });
    handles.setLabels(labels);
  };

function cycle(duration) {
  return ({ tl, handles }) => {
    const s = { t: 0 }; // LOCAL state (trap 6)
    tl.add(s, {
      t: 1,
      duration,
      ease: 'linear',
      onUpdate: () => handles.set({ t: s.t }),
    });
  };
}

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildClothesIron({ scene });
  },

  steps: [
    {
      id: 'complete',
      heading: 'A hot plate with a cup of water on top',
      body: 'Push it across a crumpled shirt and the creases vanish behind it — in a wake exactly the shape of the plate, while the edges it never touched stay rumpled. It looks like the iron simply squashes the wrinkles flat. It does not. Pressure alone would never hold; the real work happens inside the cotton.',
      hint: 'Drag to orbit · scroll to look inside.',
      camera: { position: [2.0, 2.3, 5.1], target: [-0.95, 0.68, 0] },
      dofAperture: 0.00003,
      focus: ['Soleplate'],
      onEnter: view({ labels: 'exterior' }),
      timeline: cycle(7000),
    },
    {
      id: 'inside',
      heading: 'Three things, stacked',
      body: 'Ghost the shell away and an iron is a heavy metal plate with a heating element cast into it, a thermostat sitting on that plate, and a clear tank of water above them with a valve that lets it out one drop at a time. Everything else is handle.',
      hint: 'The element is drawn glowing from here on — the real one never gets hot enough to glow.',
      camera: { position: [1.7, 3.1, 3.7], target: [-0.6, 0.4, 0] },
      dofAperture: 0.00008,
      focus: ['Heating element', 'Thermostat', 'Drip valve'],
      onEnter: view({ reveal: 1, labels: 'internal' }),
      timeline: cycle(6000),
    },
    {
      id: 'heat',
      heading: 'A kettle element, bent into a horseshoe',
      body: 'The heating element is a coil of resistance wire packed in mineral powder inside a steel tube, bent into a U and cast straight into the aluminium soleplate. Around two thousand watts go in, and aluminium spreads heat so well that the whole plate, tip to heel, is up to temperature within a couple of minutes.',
      hint: 'Orange = heat. Drawn glowing — the real element never gets hot enough to glow.',
      camera: { position: [1.3, 3.7, 2.5], target: [-0.7, 0.25, 0] },
      dofAperture: 0.0001,
      focus: ['Heating element'],
      onEnter: view({ reveal: 1, steamOn: false, heatMode: 'on', waves: true, labels: 'heat' }),
      timeline: cycle(4500),
    },
    {
      id: 'thermostat',
      heading: 'A strip of two metals that bends when it’s hot',
      body: 'Two metals are bonded into one strip. The brass underneath expands more than the steel on top, so as the plate warms the strip curls, and at the set temperature it lifts its contact and cuts the power — watch the element go dark. As the plate cools the strip straightens and the power comes back. That faint click while you iron is this; the dial just sets how far the strip has to bend.',
      hint: 'Bend exaggerated — the real gap is a fraction of a millimetre.',
      camera: { position: [0.12, 0.82, 1.45], target: [-0.6, 0.5, 0] },
      dofAperture: 0.00024,
      focus: ['Bimetal strip', 'Contacts'],
      onEnter: view({ reveal: 1, steamOn: false, hideShell: true, labels: 'thermo' }),
      timeline: cycle(5200),
    },
    {
      id: 'steam',
      heading: 'The tank is never heated',
      body: 'Nothing boils the water in the tank. A needle valve under it lets water out one drop at a time onto a pocket in the soleplate that sits far above boiling. Each drop flashes into steam instantly, swelling to about 1,600 times its own volume, and that pressure drives it out through the vents in the plate and straight into the cloth. The steam knob just lifts the needle.',
      camera: { position: [2.7, 1.75, 3.2], target: [-0.3, 0.35, 0] },
      dofAperture: 0.00012,
      focus: ['Drip valve', 'Steam chamber'], // vents: too small to label; the steam shows them
      onEnter: view({ reveal: 1, heatMode: 'on', labels: 'steam' }),
      timeline: cycle(5400),
    },
    {
      id: 'fibre',
      heading: 'What a wrinkle actually is',
      body: 'Cotton is cellulose: long chain molecules lying side by side, stuck to each other by hydrogen bonds. A crease is those bonds holding the chains in a bent shape. Steam slips water between the chains and heat shakes the bonds loose, so for a moment the fibre is free and the weight of the iron lays it straight. Then, as it cools and dries, the bonds snap back — in the new, flat position.',
      hint: 'Diagram, not to scale. Cream = cellulose chains · cyan = hydrogen bonds · blue = water · orange = heat.',
      camera: { position: [0.9, 3.2, 3.65], target: [-0.45, 3.12, 0.25] },
      dofAperture: 0.00006,
      focus: ['Heat + water: bonds let go'],
      onEnter: view({ macroOn: true, labels: 'macro' }),
      timeline: cycle(6000),
    },
    {
      id: 'run',
      heading: 'The cooling sets the shirt',
      body: 'So an iron never really squashes a wrinkle out. Heat and water unlock the bonds that hold it, the weight lays the fibres straight, and the flat shape is locked in by the cooling that follows. That is why ironed clothes should cool on a hanger before you fold them: until they are cool and dry, the bonds are still free to set wherever the cloth happens to lie.',
      // step 1's rig rotated -35° about the iron's centre: a hero arc, same scale
      camera: { position: [-0.86, 2.2, 4.77], target: [-0.39, 0.65, -0.52] },
      dofAperture: 0.00003,
      freeOrbit: true,
      onEnter: view({}),
      timeline: cycle(4200),
    },
  ],
});
