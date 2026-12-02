// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'wireless-earbuds',
  title: 'How Wireless Earbuds Work',
  summary:
    'A five-gram bud holding a radio, a computer, a battery and a speaker. How the music arrives as 2.4 GHz radio, how a coil in a magnet turns it back into sound, why sealing your ear canal means the diaphragm barely has to move, and how the case refills it.',
  accent: '#8fb8ff',
  // one-line teardown for the library card
  spec: '2.4 GHz radio · coin-cell battery · 10 mm driver · 1 µm of travel',
  // part names, so search finds this machine by what is inside it
  keywords:
    'earbuds earpods airpods true wireless tws bluetooth antenna driver voice coil diaphragm magnet ear tip seal anc noise cancelling microphone charging case pogo pins hall sensor battery',
  categories: ['electronics'],
};
