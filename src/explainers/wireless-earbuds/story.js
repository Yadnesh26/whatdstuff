// The angle / stat / beats contract for this explainer. Pure data, never
// bundled into the app — tooling (video-scripting) and builders read it.
// `visuals` is a CONTRACT: the union of every beat's visuals is the model's
// requirement list.
export default {
  angle:
    'An earbud is not a tiny speaker throwing sound into a room. It is a radio, a computer and a battery driving a diaphragm that squeezes one sealed pocket of air in your ear canal, and because that pocket is sealed, the diaphragm barely has to move.',
  stat: 'For a loud bass note in a sealed ear, the diaphragm moves about one micrometre: roughly a hundredth of the width of a hair.',
  button: 'A radio, a computer, and one micrometre.',
  who: 'Anyone who wears earbuds every day and assumes they are just very small speakers.',
  beats: [
    {
      idea: 'A five-gram earbud holds a radio receiver, a computer, a battery and a loudspeaker.',
      visuals: [
        'one sealed white stem-style earbud with a silicone tip, standing on a plinth beside its open charging case',
      ],
    },
    {
      idea: 'Under the shell everything is packed by size: the battery and speaker in the head, the antenna and chip running down the stem.',
      visuals: [
        'the shell ghosting away to show a coin-cell battery, the speaker driver behind the tip, the logic board and antenna in the stem, and the microphones',
      ],
    },
    {
      idea: 'The music arrives as 2.4 GHz radio, hopping between 79 channels 1,600 times a second; the chip buffers the packets and turns them back into sound.',
      visuals: [
        'radio pulses converging on the antenna strip in the stem',
        'packets travelling down the board to the chip, which glows as it decodes',
      ],
    },
    {
      idea: 'The speaker is a coil of wire in a magnet gap glued to a thin dome; an alternating current shoves the coil back and forth and the dome goes with it.',
      visuals: [
        'the driver lifted out of the head and cut in half: ring magnet, pole piece, voice coil, dome diaphragm',
        'the coil and dome pumping in and out (motion exaggerated, and labelled so)',
      ],
    },
    {
      idea: 'The silicone tip seals the ear canal, so the dome pressurises a closed pocket of air instead of pushing on a room; that is why a micrometre of travel is enough.',
      visuals: [
        'an abstract translucent tube standing in for the ear canal, closed by the tip',
        'the trapped air pulsing brighter and darker in step with the dome',
      ],
    },
    {
      idea: 'A microphone outside hears the room; the chip plays the same sound flipped upside down, and a microphone inside checks what is left.',
      visuals: [
        'a noise wave arriving at the outer mic grille',
        'an inverted wave leaving the driver, the two overlapping into a nearly flat line in the canal',
        'the inner mic marked on the head near the tip',
      ],
    },
    {
      idea: 'Dropped in the case, magnets pull the bud onto two contacts at the stem tip and the case battery tops it up.',
      visuals: [
        'the earbud sliding into its well in the case, snapping down the last millimetres',
        'charge flowing from the case battery up through the stem-tip contacts into the coin cell',
      ],
    },
    {
      idea: 'All of it, sealed back up: a radio, a computer and a micrometre of motion.',
      visuals: ['the sealed earbud and case, slowly turning'],
    },
  ],
};
