// The story contract for helicopter, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources: Wikipedia "Swashplate (aeronautics)" (stationary + rotating plate on
// a bearing, both tilt as one; collective slides it, cyclic tilts it; three
// actuators in CCPM mixing; anti-rotation link on the stationary plate), FAA
// Helicopter Flying Handbook FAA-H-8083-21B ch. 2-3 (cyclic feathering; the
// rotor's maximum flapping response occurs ~90° after the maximum pitch input,
// so controls are rigged to apply it ~90° early), Bell 407 data (four-blade
// main rotor, 10.67 m diameter, ~413 rpm), Robinson R44 POH (100% = 400 rpm).
// Disclosed simplifications: a generic light four-blade helicopter, not any one
// make; the rotor runs ~12-20x slower than life so the twisting is readable;
// flapping is NOT exaggerated (in hover the disc tilts by the cyclic angle,
// 8°, which reads on its own); real heads split the quarter-turn lead between
// linkage geometry and control mixing, here it is shown as the plate's tilt.
export default {
  angle:
    'A helicopter does not steer by pointing its rotor. The pilot tilts a plate the size of a ' +
    'dinner tray, and every blade twists a little steeper on one side of the circle and ' +
    'flatter on the other, once per lap. The blades then fly the disc into its own tilt, a ' +
    'quarter-turn after they were told to.',
  stat:
    'At 400 rpm, every blade twists up and back down almost seven times a second, and the ' +
    'whole aircraft hangs on that rhythm.',
  button: 'A quarter-turn early, seven times a second.',
  who:
    'Anyone who has watched a helicopter tip its nose and slide sideways and wondered how one ' +
    'spinning thing on top can push in any direction.',
  beats: [
    {
      idea:
        'The finished helicopter, rotor turning. One spinning disc has to lift it, push it ' +
        'forward, and lean it sideways.',
      visuals: [
        'the complete, solid light helicopter on skids on the plinth, four-blade rotor turning',
        'one blade carrying a coloured tip so the eye can follow a single blade round',
      ],
    },
    {
      idea:
        'Each blade is a long thin wing. Its lift depends on its pitch, the angle it meets the ' +
        'air at, and every blade can twist on its own long axis at the hub.',
      visuals: [
        'a close look at the rotor head: blade grips, pitch horns, pitch links',
        'one blade twisting on its feathering axis while the rotor turns',
      ],
    },
    {
      idea:
        'Collective: slide the whole swashplate up the mast and every pitch link rises together. ' +
        'All four blades steepen by the same amount, so the rotor lifts harder.',
      visuals: [
        'the swashplate sliding up and down the mast without tilting',
        'all four blades changing pitch together, the lift arrows on every blade growing',
      ],
    },
    {
      idea:
        'Cyclic: tilt the swashplate instead. Now each pitch link rides up over the high side ' +
        'and down over the low side, so every blade twists steeper and flatter once per lap.',
      visuals: [
        'the swashplate held tilted while the rotating plate spins on it',
        'pitch links rising and falling once per revolution',
        'lift arrows large on one side of the circle and small on the other',
      ],
    },
    {
      idea:
        'The twist: a blade given extra lift climbs, but it reaches the top of its climb a ' +
        'quarter-turn later. So the plate has to give the push 90° early, and the disc tips ' +
        'exactly where the pilot wanted.',
      visuals: [
        'the followed blade getting its steepest pitch on the left side of the circle',
        'the same blade at the top of its climb over the tail, a quarter-turn later',
        'the disc of blade tips visibly tilted forward',
      ],
    },
    {
      idea:
        'The plate is two plates. The bottom one never spins and is pushed by three rods; the ' +
        'top one spins with the blades on a bearing, dragged round by a scissor link. Three rods ' +
        'moving together lift it; moving unequally tilt it.',
      visuals: [
        'the cowling cleared so the stationary plate, bearing and rotating plate read as layers',
        'three actuator rods under the plate, moving together then unequally',
        'the rotating scissor link driving the top plate and the stationary scissor holding the bottom',
      ],
    },
    {
      idea:
        'Run it: collective and cyclic together, at a pace closer to life. The blades blur, the ' +
        'disc leans, and a tray-sized plate is doing all the steering.',
      visuals: ['the complete helicopter, rotor fast, disc tilted forward, free to orbit'],
    },
  ],
};
