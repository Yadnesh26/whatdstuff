// Phase 0 artifact — written BEFORE the model (add-explainer skill, Phase 0).
// Pure data, no imports, never bundled: the registry globs only meta.js and
// index.js. This is the record of what the explainer is FOR, and the contract
// the model must satisfy.
//
// SCOPE NOTE: a cabinet table saw with an active skin-detection brake (the
// SawStop-style "active injury mitigation" system): capacitively coupled blade
// signal, fuse-wire-held spring, aluminium brake pawl, momentum-driven blade
// drop. Unbranded — no logos or trade dress on the model.
//
// SKIN STAND-IN: a procedural hand (user request), replacing the hot dog the
// makers demo with. Conventions warn that stylised anatomy reads as a toy, so
// the hand must be built to the same product-shot bar as the saw.
//
// SOURCES (research pass): Wikipedia "SawStop" (12 V, 200 kHz pulsed signal
// coupled onto the blade by a plate on one side and picked up by a plate on the
// other; contact drops the signal below a threshold, fires after 25 us; a tooth
// on a 10-inch blade at 4000 rpm touches a fingertip for ~100 us; blade stops
// in under 5 ms; "angular momentum retracts the blade into the table"; wet or
// green timber can trigger it). US 7,100,483 (fusible member = 0.010-inch
// nichrome or steel wire melted by a capacitor surge; pawl held 1/32-1/4 inch
// from the blade; pawl pivots into the teeth; launch < 200 us). US 7,845,258
// (cartridge: fully annealed aluminium pawl, coil spring ~150 lb compressed,
// held through a ~3:1 lever by a ~0.010-inch music-wire fuse; aluminium stops
// the blade in ~2-3 ms). Hot-dog demo: reviewers report a scratch or small nick.
export default {
  angle:
    'The blade itself is the sensor. A table saw that cannot tell wood from a finger by looking ' +
    'can tell by electricity: skin drains a tiny signal the blade is carrying, and a spring ' +
    'slams a block of aluminium into the teeth before the finger has moved a couple of millimetres.',

  stat: 'Under 5 milliseconds from touch to a stopped blade, about forty times faster than you can flinch.',

  button: 'A nick, not a finger.',

  // USER-REQUESTED HOOK (2026-11-22): the video opens on the payoff first — a
  // hand feeding a board, a finger drifting into the blade, and the blade
  // vanishing — then asks the question. video-scripting: keep this shape.
  hook: {
    shot: 'step 1 (hook): a finger touches the spinning blade and the saw stops dead and drops',
    line: 'Do you know how this table saw stopped in 5 milliseconds?',
  },

  who: 'Anyone who has stood near a table saw and felt how close those teeth are to their hands.',

  beats: [
    {
      idea: 'HOOK: a hand feeds a board, a finger drifts into the blade, and the blade stops dead and drops out of sight. It looks like any cabinet table saw: a 10-inch blade at about 4000 rpm, teeth near 190 km/h.',
      visuals: [
        'the complete saw, solid: cast-iron table, cabinet, rip fence, riving knife, throat plate',
        'a hand pushing a board, its finger touching the spinning blade',
        'the blade stopping instantly and dropping below the table',
      ],
    },
    {
      idea: 'Under the table: a motor and belt drive the blade arbor, which hangs on a pivoting arbor block. Two small plates sit beside the blade, and a brake cartridge sits right behind it.',
      visuals: [
        'the cabinet opened up',
        'motor, belt, arbor and the pivoting arbor block',
        'the two coupling plates beside the blade',
        'the brake cartridge parked behind the blade',
      ],
    },
    {
      idea: 'The blade carries a small electrical signal, 200 kHz, put on it by one plate without touching it and read back by the other. Dry wood is an insulator, so cutting it changes nothing.',
      visuals: [
        'the signal pulsing on the blade between the two plates',
        'a steady waveform trace with a threshold line under it',
        'the board passing through while the trace stays steady',
      ],
    },
    {
      idea: 'Skin is a conductor and your body is a big capacitor. When a tooth touches it, the signal drains away; once it stays under the threshold for 25 microseconds, the saw fires.',
      visuals: [
        'the fingertip touching a tooth',
        'the signal draining into it at the touching tooth',
        'the waveform collapsing below the threshold line',
      ],
    },
    {
      idea: 'Inside the cartridge, a hair-thin fuse wire holds back a spring of about 150 lb. A capacitor dumps a surge through the wire, it melts, and the spring swings an aluminium pawl a few millimetres into the teeth.',
      visuals: [
        'the cartridge cut open: capacitor, fuse wire, lever, spring, pawl',
        'the wire glowing and parting',
        'the spring launching the pawl into the blade',
      ],
    },
    {
      idea: 'The teeth bite into the soft aluminium and bind. The blade stops in under 5 ms, and its own momentum yanks the arbor down so the blade drops below the table. The motor is cut.',
      visuals: [
        'teeth sinking into the pawl',
        'the blade stopping and the arbor block swinging down',
        'the blade disappearing below the table',
        'a clock reading under 5 ms',
      ],
    },
    {
      idea: 'In those 5 ms a hand moving at a normal feed rate travels about a millimetre and a half. The finger comes away with a nick; the cost is a cartridge and a blade.',
      visuals: [
        'the fingertip with a shallow nick (no gore)',
        'the hand only flinching at ~200 ms, long after the blade is gone',
        // (the spent cartridge with the pawl in the teeth is shown in beat 6)
      ],
    },
    {
      idea: 'Run whole: touch, sense, fire, stop, drop, over before a reflex could even start.',
      visuals: ['the complete saw cycling through the event'],
    },
  ],
};
