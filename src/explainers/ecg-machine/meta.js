// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'ecg-machine',
  title: 'How an ECG Machine Works',
  summary:
    'It never touches your heart and never hears it. It reads a voltage about a thousandth of a volt strong that leaks through the salt water you are mostly made of, and its twelve leads come from ten stickers, because a lead is not a wire. It is an angle.',
  accent: '#5cf2a0',
  // one-line teardown for the library card
  spec: '10 electrodes · 12 leads · 1 mV · 25 mm/s',
  // part names, so search finds this machine by what is inside it
  keywords:
    'ECG EKG electrocardiogram electrocardiograph 12-lead electrode Ag/AgCl silver chloride gel leadwire patient cable Einthoven triangle Wilson central terminal augmented leads aVR aVL aVF precordial V1 V6 cardiac vector dipole P wave QRS complex T wave instrumentation amplifier common-mode rejection right-leg drive mains hum isolation barrier ADC thermal printer ECG paper 25 mm/s',
  categories: ['medical', 'electronics'],
};
