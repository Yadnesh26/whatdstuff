// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'apple-pencil',
  title: 'How the Apple Pencil Works',
  summary:
    'A white stick with no ink that the iPad can locate to a fraction of a millimetre — how its tip transmits into the touch grid, how a second electrode gives away its tilt, why your resting palm is ignored, and how one magnetic click both charges and pairs it.',
  accent: '#9fd8ff',
  // one-line teardown for the library card
  spec: 'Transmitting tip · 240 reads a second · two-electrode tilt · 12 mm hover',
  // part names, so search finds this machine by what is inside it
  keywords:
    'apple pencil pro stylus palm rejection pressure sensitivity tilt azimuth altitude hover double tap squeeze barrel roll gyroscope haptic engine wireless charging magnetic pairing bluetooth digitizer ipad',
  categories: ['electronics'],
};
