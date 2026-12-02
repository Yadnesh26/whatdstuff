// The story contract for v6-engine, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources: Wikipedia "V6 engine" (60° is the natural V6 angle; even 120°
// firing needs one crankpin per cylinder — modern cranks get it with three
// throws split by "flying arms"; each bank is effectively a straight-three
// with its own imbalance, cancelled mostly by crank counterweights, the rest
// taken by mounts; 1-2-3-4-5-6 is a common firing order; V6s exist because
// they are compact enough to fit where an inline-four would, transversely in
// front-drive cars). Toyota 2GR (60° V6): 94 mm bore × 83 mm stroke,
// 105.5 mm bore pitch, 36.6 mm bank offset, DOHC 24-valve, timing chain.
// Derived: 6 cylinders × one bang per 2 turns = 3 bangs per turn = one every
// 120°; at 3,000 rpm that is 150 per second. Bore run in the V: 2×105.5 +
// 36.6 + 94 ≈ 342 mm; same bores in a row: 5×105.5 + 94 ≈ 622 mm.
export default {
  angle:
    'A V6 never coasts. Each power stroke lasts half a turn, but a new one starts ' +
    'every third of a turn, so they overlap: before one piston finishes its push, ' +
    'the next has already fired. Folding six cylinders into two banks of three is ' +
    'what makes that smoothness fit in a car built for four.',
  stat: 'A power stroke every 120° of crank — three per turn, 150 a second at 3,000 rpm.',
  button: 'Six cylinders. Always one pushing.',
  who: 'Anyone who has felt a V6 idle smoother than a four and wondered what is different inside.',
  beats: [
    {
      idea:
        'The finished engine: two cylinder heads leaning out in a V, an intake plenum ' +
        'sitting in the valley between them, exhaust manifolds hanging off the outside.',
      visuals: [
        'the complete solid V6: block, two heads, dark cam covers, coil packs, intake plenum with runners, exhaust manifolds, timing cover, oil pan, crank pulley',
        'the crank pulley turning at the front',
      ],
    },
    {
      idea:
        'Inside it is two three-cylinder engines, leaning 60° apart, sharing one ' +
        'crankshaft. Cylinders 1-3-5 on one bank, 2-4-6 on the other.',
      visuals: [
        'shell removed: six pistons in two banks of three, every rod on one crankshaft',
        'four camshafts driven by a timing chain from the crank',
      ],
    },
    {
      idea:
        'Every cylinder runs the same four strokes over two crank turns. The cams turn ' +
        'at half crank speed, so each valve opens once per cycle.',
      visuals: [
        'close on cylinder 1: intake valves opening (blue charge), compression, spark + orange burn, exhaust valves opening (grey)',
        'cam lobes turning at half crank speed and pressing the valves',
        'a live readout of the stroke and crank angle',
      ],
    },
    {
      idea:
        'The crankshaft gives every cylinder its own pin. Pins come in pairs, one per ' +
        'bank, split 60° apart — that split is what spaces the bangs evenly. ' +
        'Counterweights opposite the pins cancel most of the shake.',
      visuals: [
        'the crankshaft turning with six separate pins in three split pairs',
        'counterweights opposite the pins',
        'main journals between the pairs',
      ],
    },
    {
      idea:
        'Firing order 1-2-3-4-5-6: the spark hops from bank to bank, one cylinder every 120°.',
      visuals: [
        'cylinder number tags 1-6 on the heads',
        'sparks flashing in order, alternating banks',
        'a readout naming the cylinder that just fired',
      ],
    },
    {
      idea:
        'A power stroke lasts 180° but one starts every 120°, so they overlap: for ' +
        'half of every interval two pistons push at once, and there is never a gap.',
      visuals: [
        'power-stroke cylinders glowing orange while the others dim',
        'a readout listing which cylinders are pushing right now — never empty, sometimes two',
      ],
    },
    {
      idea:
        'Why fold it: in a V the six bores take ~34 cm of length; in a row with the same ' +
        'spacing they would take ~62 cm. That is why a V6 fits sideways where a four goes.',
      visuals: [
        'the solid V6 beside a ghost row of six inline bores at the same spacing',
        'two dimension bars: V6 34 cm vs inline 62 cm',
      ],
    },
    {
      idea: 'Run it: six cylinders, an overlapping chain of pushes, one compact block.',
      visuals: ['the complete solid engine running fast, free orbit'],
    },
  ],
};
