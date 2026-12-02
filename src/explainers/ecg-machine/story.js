// The story contract for ecg-machine, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources: Einthoven limb leads + Wilson central terminal + Goldberger
// augmented leads (ECG lab protocol, fyziologie.lf1.cuni.cz; ecgbook.com
// "electrodes and leads"): 10 electrodes, one of them (RL) a ground/drive
// that is not part of any lead, give 12 leads — I, II, III bipolar, aVR/aVL/aVF
// against a modified central terminal, V1–V6 against WCT (the average of RA,
// LA, LL). Einthoven's law II = I + III. Ag/AgCl electrode transduction
// (Ag + Cl⁻ ⇌ AgCl + e⁻, chloride gel as the ionic bridge; Analog Devices
// biopotential-electrode article, Carleton SYSC3203 notes). IEC 60601-2-25
// §201.12.4.107.2: must record a ±5 mV signal under ±300 mV electrode DC
// offset. Right-leg drive feeds the inverted common-mode back into the body
// (TI SBAA188). Standard display: 25 mm/s, 10 mm/mV, so one small 1 mm
// square = 0.04 s and 0.1 mV. Diagnostic bandwidth 0.05–150 Hz (AHA).
// Disclosed simplifications: the "body" is an electrolytic tank — a clear
// tank of salt water, the classic physics stand-in for a torso, never a
// modelled human; the heart is drawn as its electrical vector (a dipole),
// not as anatomy — the anatomy lives in the `heart` explainer.
export default {
  angle:
    'An ECG never touches your heart and never hears it. Your body is a bag of salt ' +
    'water, the heart is a battery that flips polarity every beat, and the machine reads ' +
    'the faint voltage that leaks to your skin. Its twelve "leads" come from ten stickers ' +
    'because a lead is not a wire at all — it is an angle you look at that battery from.',
  stat:
    'About 1 millivolt: the heartbeat at your skin is roughly 300 times smaller than the ' +
    'voltage the electrode chemistry alone can add — and the machine has to ignore all of it.',
  button: 'Ten stickers. Twelve angles. One battery.',
  who:
    'Anyone who has lain on a clinic bed covered in cold stickers and wondered what the ' +
    'pink paper is actually drawing.',
  beats: [
    {
      idea:
        'The finished thing: an ECG cart printing a heartbeat onto pink grid paper, with ' +
        'ten coloured wires running to stickers on a tank of salt water standing in for a body.',
      visuals: [
        'the complete, solid ECG cart: screen showing traces, keyboard, thermal printer slot',
        'pink grid paper feeding out with a P-QRS-T trace printing on it',
        'the patient cable splitting into ten colour-coded leadwires',
        'the leadwires snapped onto electrodes on a clear salt-water tank',
      ],
    },
    {
      idea:
        'The heart is a battery. A wave of charge sweeps its muscle every beat, so for a ' +
        'moment one end is positive and the other negative. Salt water carries that field ' +
        'all the way to the surface.',
      visuals: [
        'a dipole at the heart position inside the tank, glowing + and − ends',
        'the dipole arrow swinging and growing through P, QRS and T each beat',
        'field lines / potential bands in the water spreading to the tank wall',
      ],
    },
    {
      idea:
        'A sticker is a chemical converter. In your body current is carried by ions, in the ' +
        'wire by electrons; at the silver/silver-chloride snap, chloride from the gel trades ' +
        'one for the other.',
      visuals: [
        'macro cross-section of a tab electrode: foam backing, Ag/AgCl snap, gel, skin layer',
        'chloride ions drifting through the gel to the snap',
        'electrons leaving up the leadwire',
      ],
    },
    {
      idea:
        'A lead is a pair of viewpoints, not a wire. Right arm, left arm and left leg make ' +
        'Einthoven\'s triangle; each lead is the heart vector projected onto one side. Same ' +
        'heartbeat, three different shapes. The chest leads look from a computed point in ' +
        'the middle.',
      visuals: [
        'Einthoven triangle drawn between RA, LA, LL electrodes',
        'the heart vector\'s shadow on each side growing and shrinking',
        'three traces (I, II, III) drawn live from those shadows, II = I + III',
        'six chest electrodes V1–V6 with sight-lines to a central point',
      ],
    },
    {
      idea:
        'The real enemy is noise. The wall wiring paints the whole body with hum, and each ' +
        'electrode adds its own offset up to 300 mV. Both arrive at every input equally, so ' +
        'an instrumentation amplifier subtracts one input from the other and they vanish. ' +
        'The right-leg electrode pushes the hum back out, inverted.',
      visuals: [
        'a large hum waveform riding on both inputs, the tiny heartbeat on top',
        'the amplifier subtracting: hum cancels, heartbeat survives',
        'the right-leg electrode sending an inverted signal back into the tank',
      ],
    },
    {
      idea:
        'Inside the cart: the front-end board filters to 0.05–150 Hz, a converter samples ' +
        'each lead about 500 times a second, and an isolation gap keeps mains current from ' +
        'ever reaching the patient.',
      visuals: [
        'the cart shell ghosted to show the front-end board',
        'the isolation barrier gap on the board',
        'samples (dots) stepping along the trace',
      ],
    },
    {
      idea:
        'The paper is a ruler. It moves at 25 mm a second and the pen moves 10 mm per ' +
        'millivolt, so every small square is 0.04 seconds by 0.1 mV and a doctor can read ' +
        'timing by counting boxes.',
      visuals: [
        'the thermal print head pressing the paper on its roller',
        'the grid: 1 mm small squares, 5 mm large squares',
        'one heartbeat spanning a measured number of large squares',
      ],
    },
  ],
};
