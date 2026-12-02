// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'v6-engine',
  title: 'How a V6 Engine Works',
  summary:
    'Two three-cylinder engines folded into a 60° V on one crankshaft — firing every 120°, so one piston is always pushing.',
  accent: '#ff6a3d',
  // one-line teardown for the library card
  spec: '6 cylinders · 2 banks at 60° · a power stroke every 120°',
  // part names, so search finds this machine by what is inside it
  keywords:
    'v6 crankshaft split crankpin flying arm firing order bank camshaft timing chain piston connecting rod intake plenum counterweight',
  categories: ['vehicles'],
};
