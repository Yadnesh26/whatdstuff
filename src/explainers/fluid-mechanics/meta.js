// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'fluid-mechanics',
  title: 'How Fluids Flow',
  summary:
    'Squeeze a pipe and the water inside speeds up, and the faster it goes, the less it pushes on the walls. One clear pipe and one glass tube show the five rules that every tap, hose and artery obeys.',
  accent: '#4fc3f7',
  // one-line teardown for the library card
  spec: 'still pressure · continuity · Bernoulli · no-slip · Reynolds number',
  // part names, so search finds this by what is inside it
  keywords:
    'fluid mechanics fluid dynamics hydrostatics pascal pressure depth continuity equation bernoulli principle venturi meter piezometer manometer viscosity no-slip boundary layer poiseuille parabolic velocity profile laminar turbulent reynolds number reynolds experiment dye streak head loss friction',
  categories: ['matter'],
};
