// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'grenade',
  title: 'How a Grenade Works',
  summary:
    'Pulling the pin does not start a grenade. The pin only locks a lever, the lever holds back a spring-loaded hammer, and the clock is a short column of powder that burns for about four and a half seconds.',
  accent: '#e0a43a',
  // one-line teardown for the library card
  spec: 'safety clip + pin · lever · spring striker · primer · powder delay · steel body',
  // part names, so search finds this machine by what is inside it
  keywords:
    'grenade hand grenade fragmentation m67 frag pin pull ring safety lever spoon safety clip striker spring hammer primer delay fuze fuse powder train detonator fragments shrapnel pineapple mk2',
  categories: ['precision'],
};
