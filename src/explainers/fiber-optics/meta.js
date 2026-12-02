// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'fiber-optics',
  title: 'How Fiber Optics and Undersea Cables Work',
  summary:
    'Almost all the data crossing an ocean rides a cable as thick as a garden hose on the seabed, as flashes of light in glass thinner than a hair. Here is how that light is trapped, how fast it goes, and how it is boosted every 80 km.',
  accent: '#3fb8ff',
  // one-line teardown for the library card
  spec: '200,000 km/s in glass · ~100 colours per fibre · a repeater every ~80 km',
  // part names, so search finds this machine by what is inside it
  keywords:
    'fiber optic fibre optical submarine communications cable undersea internet total internal reflection core cladding repeater erbium amplifier edfa dwdm wavelength multiplexing marea armour',
  categories: ['communications'],
};
