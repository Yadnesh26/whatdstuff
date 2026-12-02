// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'sniper-rifle',
  title: 'How a Sniper Rifle Works',
  summary:
    'A sniper scope is a ruler, not a magnifying glass. Over a kilometre the bullet is in the air for two seconds and falls 12.5 metres, so the shooter dials the crosshair high and upwind, one click at a time.',
  accent: '#62d0c4',
  // one-line teardown for the library card
  spec: 'bolt action · free-floated barrel · first-focal-plane scope · 12.5 m of drop at 1 km',
  // part names, so search finds this machine by what is inside it
  keywords:
    'sniper rifle precision rifle bolt action locking lugs striker free floated barrel rifling twist muzzle brake recoil bipod telescopic sight rifle scope objective lens erector eyepiece reticle first focal plane zoom magnification exit pupil eye relief turret mil MOA ballistics bullet drop wind drift time of flight',
  categories: ['precision'],
};
