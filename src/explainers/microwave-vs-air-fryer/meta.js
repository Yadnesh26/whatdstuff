// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'microwave-vs-air-fryer',
  title: 'Microwave vs Air Fryer',
  summary:
    'The same plate of leftover fries, reheated two ways. One box heats the water inside the food, the other heats the air around it, and that is why one is fast and soggy and the other slow and crisp. Plus which one to buy.',
  accent: '#ffa45c',
  // one-line teardown for the library card
  spec: '2.45 GHz waves vs 200 °C air · stuck at 100 °C vs browning at 140 °C',
  // part names, so search finds this machine by what is inside it
  keywords:
    'microwave oven air fryer comparison which to buy magnetron waveguide turntable standing wave hot spots dielectric heating convection fan heating element basket crisp soggy reheat fries maillard browning',
  categories: ['home'],
};
