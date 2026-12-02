// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'engine-cooling',
  title: 'How Engine Cooling Works',
  summary:
    'Fuel burns inside your engine at about 2,000 °C. A loop of coolant, a pump, a radiator and a lump of wax hold the metal around it near 90 °C — hot on purpose, never cold.',
  accent: '#4fc3f7',
  // one-line teardown for the library card
  spec: 'water jackets · wax thermostat · radiator · held at 90 °C',
  // part names, so search finds this machine by what is inside it
  keywords:
    'car engine cooling system coolant antifreeze radiator water pump impeller thermostat wax pellet bypass upper hose lower hose expansion tank pressure cap heater core blower cooling fan water jacket overheating temperature gauge',
  categories: ['vehicles'],
};
