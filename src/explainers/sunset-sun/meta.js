// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'sunset-sun',
  title: 'Why the Setting Sun Looks Huge and Orange',
  summary:
    'Two separate tricks, and neither one happens to the sun. Sunset light crosses about 38 times as much air as noon light, and the air scatters the blue out of it on the way. The size is added by your brain. Measured, the setting sun is no bigger, and the air actually squashes it a little.',
  accent: '#ff9a3c',
  // one-line teardown for the library card
  spec: '38× the air · 1 in 4,000 blue photons gets through · same 0.53° all day',
  // part names, so search finds this by what is inside it
  keywords:
    'sunset sunrise orange red sun why sun looks bigger moon illusion horizon illusion ponzo ebbinghaus flattened sky dome apparent distance rayleigh scattering wavelength blue sky air mass atmosphere refraction flattened oval sun angular size 0.53 degrees',
  categories: ['earth', 'space'],
};
