// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: '360-camera',
  title: 'How a 360° Camera Works',
  summary:
    'It has no front. Two fisheye lenses face opposite ways, each seeing a little more than half the world, and software sews the two warped circles into one sphere, then peels it flat. Here is how, and where the selfie stick goes.',
  accent: '#ff5ea8',
  // one-line teardown for the library card
  spec: '2 fisheye lenses · ~195° each · stitched into a 2:1 frame (8K = 7680×3840)',
  // part names, so search finds this machine by what is inside it
  keywords:
    '360 degree camera dual fisheye lens stitching seam equirectangular projection panorama spherical video reframe invisible selfie stick parallax insta360 ricoh theta vr',
  categories: ['precision', 'electronics'],
};
