// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'flight-recorder',
  title: 'How a Black Box Works',
  summary:
    'The black box is bright orange, and almost all of it is allowed to burn. The only part built to survive is one armoured can of memory, made to take a 3,400 g crash and an hour in a 1,100 °C fire.',
  accent: '#ff7a1a',
  // one-line teardown for the library card
  spec: '25 hours on a loop · steel, silica and a melting block · 3,400 g · 1,100 °C · 37.5 kHz pings',
  // part names, so search finds this machine by what is inside it
  keywords:
    'black box flight recorder flight data recorder FDR cockpit voice recorder CVR crash survivable memory unit CSMU underwater locator beacon ULB pinger 37.5 kHz FDAU ARINC 717 air crash investigation NTSB airliner',
  categories: ['vehicles'],
};
