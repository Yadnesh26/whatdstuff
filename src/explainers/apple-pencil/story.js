// The story contract for apple-pencil, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources: Apple marketing/tutorial copy (iPad Pro scans the Pencil 240×/s vs
// 120×/s for a finger); Apple HIG (hover detected up to 12 mm, M2+ iPad Pro);
// WWDC19 "Introducing PencilKit" (the Pencil makes a SECOND touchpoint and
// the iPad uses trigonometry on the pair for altitude + azimuth); iFixit
// Pencil teardown (spring-loaded tip over a small sensor board, 0.329 Wh
// cell, ~1 g folded logic board); iFixit iPad Pro 11" guide (Pencil 2:
// wireless charging coil, alignment magnets, capacitive grid flex for taps);
// Apple Pencil Pro launch copy (squeeze sensor, haptic engine, gyroscope
// barrel roll, Find My). Disclosed inferences: the exact tip force-sensor
// type (Apple patents describe sensing the tip's travel into the body) and
// the exact axial spacing of the second electrode.
export default {
  angle:
    'The screen is not what makes the Pencil precise. The Pencil is a tiny radio ' +
    'transmitter, and the iPad listens for it through the same invisible grid that ' +
    'feels your finger. Your palm goes ignored because it is silent: it can only ' +
    'block the field, while the Pencil is transmitting one.',
  stat:
    '240 times a second: once the iPad hears the Pencil, it reads it at twice the rate it ' +
    'reads your finger.',
  button: 'Your palm is silent. The Pencil transmits.',
  who:
    'Anyone who has rested a whole hand on an iPad to write and wondered why only the ' +
    'pencil tip counts.',
  beats: [
    {
      idea:
        'The finished thing: a white Pencil drawing a line on the corner of an iPad. There is ' +
        'no ink and no pressure on the screen. The glass does not need to be pushed at all.',
      visuals: [
        'the complete, solid Pencil Pro (white, round barrel with one flat side, matte cap, conical tip) resting at a writing angle on a slab of iPad glass',
        'a stroke drawing itself out behind the tip on the display',
      ],
    },
    {
      idea:
        'Inside the 8.9 mm barrel, front to back: a nib with a conductive core, a force ' +
        'sensor, two transmitting electrodes, a folded logic board with a Bluetooth radio, ' +
        'a long thin battery, and along the flat side a charging coil, magnets and a ' +
        'touch-sensing flex.',
      visuals: [
        'the shell ghosted to show the internal parts in order from tip to cap',
      ],
    },
    {
      idea:
        'The tip transmits an electric signal. Under the glass, the touch grid that ' +
        'normally feels for fingers listens for it instead. The crossings nearest the tip ' +
        'pick it up strongest, and the iPad reads that 240 times a second.',
      visuals: [
        'the iPad glass ghosted to show the drive/sense grid under it',
        'field pulses radiating from the tip electrode into the grid',
        'the grid crossings under the tip lighting up, brightest at the centre',
      ],
    },
    {
      idea:
        'A second electrode sits a little way up the cone and transmits too. The iPad finds ' +
        'both spots. How far apart they land gives the tilt, and which way the second spot ' +
        'points gives the direction. Tilt the Pencil and the stroke turns to shading.',
      visuals: [
        'two separate glowing spots on the grid, one under the tip and one offset toward the barrel',
        'the Pencil tilting lower, the two spots spreading apart',
        'the stroke widening into a broad shading mark as it tilts',
      ],
    },
    {
      idea:
        'Pressure never touches the screen. The nib slides a fraction of a millimetre into ' +
        'the body against a spring, a sensor measures that travel, and the number goes to ' +
        'the iPad over Bluetooth.',
      visuals: [
        'macro cutaway of the tip: the nib sliding back against its spring into the sensor',
        'a pressure gauge or bar rising with the press',
        'data packets leaving the board toward the iPad',
        'the stroke thickening as pressure rises',
      ],
    },
    {
      idea:
        'A resting palm shows up on the grid as a big soft blob that only blocks the field, ' +
        'while the Pencil shows up as a sharp point that is broadcasting. The iPad hears the ' +
        'Pencil from up to 12 mm above the glass, so it already knows where the pen is and ' +
        'ignores the blob before the tip lands.',
      visuals: [
        'an abstract palm contact patch on the glass (a heat-map blob, never a modelled hand)',
        'the palm blob marked rejected while the Pencil point stays accepted',
        'the Pencil hovering above the glass with a hover ring under it and a 12 mm gap marker',
      ],
    },
    {
      idea:
        'The barrel feels you as well. A capacitive flex on the flat side detects a double ' +
        'tap, a squeeze sensor opens the tool palette, a haptic engine taps back to confirm, ' +
        'and a gyroscope tracks the barrel as it rolls.',
      visuals: [
        'the touch flex along the flat side flashing on a double tap',
        'the haptic engine pulsing',
        'the Pencil rolling about its own axis, with the gyro chip highlighted',
      ],
    },
    {
      idea:
        'Snap it to the side of the iPad. Magnets pull the flat side into place, a coil in ' +
        'the iPad drives a coil in the Pencil to charge it, and that same click is what ' +
        'pairs the two.',
      visuals: [
        'the Pencil snapping onto the iPad edge, flat side first',
        'magnetic field lines between the paired magnets',
        'the charging coils on either side, with power flow from the iPad coil to the Pencil coil',
      ],
    },
  ],
};
