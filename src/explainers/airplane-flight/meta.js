// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'airplane-flight',
  title: 'How a Plane Flies',
  summary:
    'The air over the top of a wing does not "catch up" with the air underneath. It gets there first. A wing is a machine for bending air downward.',
  accent: '#7cc4ff',
  // one-line teardown for the library card
  spec: 'airfoil · upwash & downwash · pressure lift · stall · slats & flaps · ailerons, elevator, rudder',
  // part names, so search finds this machine by what is inside it
  keywords:
    'airplane aeroplane aircraft flight lift drag thrust weight wing airfoil aerofoil angle of attack stall Bernoulli equal transit time myth downwash upwash slats flaps aileron elevator rudder winglet sharklet wingtip vortex airliner A320',
  categories: ['vehicles'],
};
