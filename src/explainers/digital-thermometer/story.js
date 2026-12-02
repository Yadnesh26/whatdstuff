// The story contract for digital-thermometer, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources: Integral IZ8005 clinical-thermometer IC datasheet (integral.by) —
// single 1.5 V cell, 32.00–43.00 °C range, ±0.1 °C over 35–39 °C, 32 kHz
// system clock; "RS, RF, SC constitute an alternating RC oscillator, which
// allows one oscillator, namely RS or RF, active at a time"; "REF (reference
// resistor) is a resistor value equal to 503ET sensor in 37.00 °C"; "if the
// measured temperature does not change for more than 8 sec, the measurement
// is over"; display always shows the HIGHEST temperature (peak hold);
// fever alarm above 37.50 °C; Lo below 32 °C, Hi above 43 °C; auto-off after
// 8 min 40 s. Sensor 503ET = 50 kΩ NTC at 25 °C; with B ≈ 3950 K that is
// ≈30 kΩ at 37 °C (matches medical 30 kΩ@37 °C parts, e.g. MF51E303E3950),
// falling ≈4 % per °C (α = B/T²). Analog Devices "design considerations for
// digital thermometers": probe thermometers put a thermistor in the tip.
// GIMA manuals: "displayed temperature can increase slightly if measurement
// continues after the beep"; patents: 3–5 min to true oral equilibrium.
// Disclosed simplifications: the warm "body" is a glass dish of 39 °C water (how
// thermometers are calibrated) — never a modelled human; how the chip turns
// the two oscillator rates into a ratio (fixed count vs fixed gate) is not in
// the datasheet, so the copy says "compares", not a specific counting scheme;
// B = 3950 K is a typical value for this class, not a 503ET datasheet figure.
export default {
  angle:
    'A digital thermometer never measures your temperature directly. Inside is a ' +
    'tiny resistor that is frozen at exactly 37.00 °C, and a chip that races it ' +
    'against a bead in the tip that is wherever you are. At a normal body ' +
    'temperature the race is a dead heat. And the beep does not mean "done" — it ' +
    'means "stopped climbing for 8 seconds".',
  stat:
    'About 4 % per degree: the bead in the tip drops from ~30 kΩ at 37 °C by about ' +
    '1.2 kΩ for every degree of fever — and the screen resolves a hundredth of that.',
  button: 'A tie at 37. A fever wins the race.',
  who:
    'Anyone who has held a beeping stick under their tongue and wondered whether ' +
    'to trust the number — or why it beeps so fast.',
  beats: [
    {
      idea:
        'The finished thing: a slim plastic stick, a grey LCD reading 37.0 °C, one ' +
        'button, and a short steel cap at the tip — the only part that touches you.',
      visuals: [
        'the complete, solid stick thermometer on the plinth, LCD showing a reading',
        'the steel tip cap at the end of the narrow probe',
        'the single power button',
      ],
    },
    {
      idea:
        'Inside there is almost nothing: one 1.5 V button cell, a board with a chip ' +
        'hidden under a black epoxy blob, a piezo beeper, the LCD — and two hair-thin ' +
        'wires running the whole length of the probe to the tip.',
      visuals: [
        'shell ghosted: button cell, circuit board, black chip-on-board blob, piezo disc, LCD',
        'two thin wires running down the probe to the steel cap',
        'the reference resistor on the board',
      ],
    },
    {
      idea:
        'The tip: a bead of ceramic semiconductor glued inside the steel cap. Heat ' +
        'soaks in through the steel, frees charge carriers in the bead, and its ' +
        'resistance falls — about 4 % for every degree.',
      visuals: [
        'macro cutaway of the steel cap with the thermistor bead in thermal epoxy',
        'a heat front soaking inward through the steel to the bead',
        'charge carriers in the bead jittering faster and more numerous as it warms',
      ],
    },
    {
      idea:
        'The race. One tiny capacitor is filled again and again, first through the ' +
        'bead, then through the reference resistor — the bead\'s twin at exactly ' +
        '37.00 °C. The chip compares the two fill rates. At 37 °C it is a tie; at ' +
        '39 °C the warm bead fills it about 8 % faster.',
      visuals: [
        'an enlarged floating insert: one capacitor, two lanes (bead, reference) and a switch',
        'the capacitor filling and emptying in a sawtooth through the active lane',
        'two race bars showing the bead lane finishing ~8 % ahead of the reference',
      ],
    },
    {
      idea:
        'The bead\'s curve is not straight — each degree changes the resistance by a ' +
        'slightly different amount — so the chip bends the ratio back into degrees ' +
        'before it draws digits on the LCD.',
      visuals: [
        'a resistance-vs-temperature curve sculpture with a marker sliding along it',
        'the marker landing on a degree reading and the LCD digits updating to match',
      ],
    },
    {
      idea:
        'The beep. The screen only ever shows the highest number so far. When that ' +
        'number has not changed for 8 seconds, the chip calls it done and beeps — but ' +
        'the bead can still be creeping up, a little short of your true temperature ' +
        '(manuals warn the reading may rise slightly if you leave it in).',
      visuals: [
        'the tip dipped in a glass dish of 39 °C water',
        'a rising temperature curve drawn in real time, flattening out',
        'an 8-second flat window marked, then the piezo beeping',
        'a dashed true-temperature line still slightly above the beeped reading',
      ],
    },
    {
      idea:
        'Back together: one cell, one chip, two resistors — and a tie at 37.',
      visuals: ['the complete solid thermometer turning on the plinth'],
    },
  ],
};
