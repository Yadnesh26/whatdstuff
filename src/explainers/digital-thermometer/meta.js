// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'digital-thermometer',
  title: 'How a Digital Thermometer Works',
  summary:
    'It never reads your temperature directly. A bead in the steel tip races a resistor frozen at exactly 37.00 °C to fill the same tiny capacitor. At a normal body temperature it is a dead heat, and the beep only means the number stopped climbing.',
  accent: '#ff6a4d',
  spec: '1.5 V · 30 kΩ at 37 °C · −4 %/°C · 8 s rule',
  keywords:
    'digital thermometer clinical thermometer fever oral axillary NTC thermistor bead steel tip probe epoxy reference resistor RC oscillator capacitor ratiometric Steinhart-Hart linearization LCD piezo beeper peak hold beep button cell LR41 body temperature 37 °C',
  categories: ['medical', 'electronics'],
};
