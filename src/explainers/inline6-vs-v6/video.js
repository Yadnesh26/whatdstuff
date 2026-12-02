// Editorial layer for video export. Short only (user request, 2026-11-26):
// captions on (verbatim rail + title card), Follow overlay on (the request said
// "follow overlay"), no end card (not asked), no sfx.
//
// VOICE: Fish Audio "Ethan" (536d3a5e000945adb7038665781a4aca), the channel's
// pick while ElevenLabs is out of quota. render.mjs cannot pick the Fish
// engine, so the take is made by hand and the cache hash stamped (see memory:
// fish-voice-export):
//   node scripts/make-narration.mjs inline6-vs-v6 --format short --engine fish \
//     --voice 536d3a5e000945adb7038665781a4aca --speed 1.0
//   (stamp renders/inline6-vs-v6/audio/short-narration.hash)
//   node scripts/render.mjs inline6-vs-v6 --skip-narration --port 5174
//   node scripts/add-follow-overlay.mjs renders/inline6-vs-v6/short-final.mp4 --force
//
// Angle (story.js): the V6 is an inline-six folded in half; the fold breaks
// the mirror symmetry that balances the inline, and buys a third less length.
// Loop planted in line 2-3 ("folded in half… so why would anyone fold it?"),
// closed by the button "Six in a row, or six folded." over the opening pair
// shot, so the replay lands on the hook. Stat (54 vs 34 cm) gets its own hard
// cut to the dimension bars, both engines at one scale.
//
// steps: 0 sealed · 1 inside (cut open, firing) · 2 fold (end-on) ·
//        3 balance (mirror pairs + V6 rock) · 4 length (dimension bars) · 5 run
// Every camera is straight-on from the front, no yaw (comparison layout),
// solved numerically for 1080x1920 / 42° with the subject centred ~44% down.
// Pair shots are width-limited (both engines side by side), so they cut with
// solo shots of each engine. In-scene callouts hidden (`labels: []`) on every
// shot (right-anchored pills get cut by the 9:16 crop); the narration carries
// the two lengths, and DIMS_I6/DIMS_V6 share one camera offset so the bars
// compare at the same scale across the cut.
const CAM = {
  PAIR_HI: { position: [-0.21, 7.71, 11.89], target: [-0.21, 0.49, 0.34] },
  PAIR_EYE: { position: [-0.21, 2.7, 13.29], target: [-0.21, 0.37, 0.12] },
  PAIR_IN: { position: [-0.21, 5.79, 12.34], target: [-0.21, 0.42, 0.26] },
  I6_SOLO: { position: [-1.42, 4.62, 6.85], target: [-1.41, 0.73, 0.11] },
  V6_SOLO: { position: [1.38, 3.92, 5.79], target: [1.39, 0.68, 0.18] },
  I6_IN: { position: [-1.42, 2.73, 6.41], target: [-1.41, 0.69, 0.1] },
  V6_IN: { position: [1.38, 2.44, 5.71], target: [1.39, 0.62, 0.11] },
  END_PAIR: { position: [0.15, 2.76, 11.13], target: [0.15, 0.43, 0.16] },
  END_V6: { position: [1.35, 1.45, 5.53], target: [1.35, 0.68, 0.08] },
  END_I6: { position: [-1.45, 1.38, 4.72], target: [-1.45, 0.73, 0.08] },
  DIMS_PAIR: { position: [-0.21, 2.46, 13.16], target: [-0.21, 0.65, 0.27] },
  DIMS_I6: { position: [-1.42, 2.81, 7.74], target: [-1.42, 0.9, 0.09] },
  DIMS_V6: { position: [1.39, 2.81, 7.74], target: [1.39, 0.9, 0.09] }, // same offset as DIMS_I6: bars compare at one scale
};

export default {
  hook: 'Same six cylinders, but only one balances itself for free.',

  // the derived 'INLINE-6 VS V6 ENGINE' is at the 9:16 title width limit
  titleCard: 'INLINE-6 VS V6',

  render: {
    formats: ['short'],
    captions: true,
    titleCard: true,
    followOverlay: { short: true },
    speed: 1.0,
    fps: 30,
  },

  platforms: {
    shorts: {
      title: 'Inline-six vs V6: why one shakes and one doesn’t',
      hashtags: ['#inline6', '#v6', '#engine', '#howitworks', '#3danimation'],
    },
  },

  short: {
    // cameras are authored for 9:16 already; no default portrait dolly-out
    dolly: 1,
    shots: [
      // 1 · hook, both sealed (the loop's landing point on replay)
      {
        step: 0,
        labels: [],
        camera: CAM.PAIR_HI,
        narration: 'An inline-six and a V6 have the same six cylinders, but only one of them balances itself for free.',
      },
      { step: 0, labels: [], camera: CAM.I6_SOLO, move: 'cut', push: 0.94, seconds: 1.4 },
      { step: 0, labels: [], camera: CAM.V6_SOLO, move: 'cut', push: 0.94 },

      // 2 · stakes + the planted loop, end-on
      {
        step: 2,
        labels: [],
        camera: CAM.END_PAIR,
        move: 'cut',
        narration: 'A V6 is basically an inline-six folded in half. And that fold is exactly what breaks the balance.',
      },
      { step: 2, labels: [], camera: CAM.END_I6, move: 'cut', push: 0.94, seconds: 1.4 },
      { step: 2, labels: [], camera: CAM.END_V6, move: 'cut', push: 0.92 },

      // 3 · the question
      {
        step: 2,
        labels: [],
        camera: CAM.END_PAIR,
        move: 'cut',
        push: 0.92,
        narration: 'So why would anyone fold it?',
      },

      // 4 · what they share
      {
        step: 1,
        labels: [],
        camera: CAM.PAIR_IN,
        move: 'cut',
        narration: 'Start with what they share. Take the castings off, and both hang six pistons on one crankshaft.',
      },
      { step: 1, labels: [], camera: CAM.I6_IN, move: 'cut', push: 0.94 },
      {
        step: 1,
        labels: [],
        camera: CAM.V6_IN,
        move: 'cut',
        narration:
          'Each piston fires once every two turns, so a fresh power stroke lands every hundred and twenty degrees. One is always pushing.',
      },
      { step: 1, labels: [], camera: CAM.PAIR_IN, move: 'cut', push: 0.94 },

      // 5 · BUT: the inline's mirror pairs
      {
        step: 3,
        labels: [],
        camera: CAM.I6_IN,
        move: 'cut',
        narration: 'But only the inline-six cancels its own shake. Cylinders one and six move together, so do two and five, and three and four.',
      },
      { step: 3, labels: [], camera: CAM.I6_SOLO, move: 'cut', push: 0.94 },
      {
        step: 3,
        labels: [],
        camera: CAM.I6_IN,
        move: 'cut',
        push: 0.92,
        narration: 'The front half mirrors the back half, so whenever one end tries to lift, the other end pulls it back down.',
      },

      // 6 · THEREFORE: fold it and the V6 rocks
      {
        step: 3,
        labels: [],
        camera: CAM.V6_SOLO,
        move: 'cut',
        narration: 'Fold it into a V, and the mirror is gone. Each bank is now a three-cylinder engine, and a three-cylinder rocks end to end.',
      },
      { step: 3, labels: [], camera: CAM.PAIR_IN, move: 'cut', seconds: 1.6 },
      {
        step: 3,
        labels: [],
        camera: CAM.V6_IN,
        move: 'cut',
        narration: 'So a V6 needs heavy counterweights, and sometimes a whole extra balance shaft, just to sit still.',
      },

      // 7 · re-hook back to the loop
      {
        step: 2,
        labels: [],
        camera: CAM.END_V6,
        move: 'cut',
        narration: 'Which brings us back to the fold. What does it actually buy you? Length.',
      },

      // 8 · the stat, hard cut to both dimension bars at one scale
      {
        step: 4,
        labels: [],
        camera: CAM.DIMS_PAIR,
        move: 'cut',
        narration: 'The inline-six’s cylinders run about fifty-four centimetres end to end. The V6’s run about thirty-four.',
      },
      { step: 4, labels: [], camera: CAM.DIMS_I6, move: 'cut', seconds: 1.4 },
      { step: 4, labels: [], camera: CAM.DIMS_V6, move: 'cut' },

      // 9 · so-what
      {
        step: 4,
        labels: [],
        camera: CAM.DIMS_PAIR,
        move: 'cut',
        push: 0.94,
        narration:
          'That’s a third shorter, short enough to sit sideways between the front wheels of a front-wheel-drive car, where an inline-six rarely fits.',
      },
      { step: 5, labels: [], camera: CAM.V6_SOLO, move: 'cut', push: 0.94 },
      {
        step: 5,
        labels: [],
        camera: CAM.PAIR_EYE,
        move: 'cut',
        narration: 'That’s why so many carmakers swapped their inline-sixes for V6s in the eighties and nineties.',
      },
      { step: 5, labels: [], camera: CAM.I6_SOLO, move: 'cut', push: 0.94 },
      {
        step: 5,
        labels: [],
        camera: CAM.PAIR_EYE,
        move: 'cut',
        push: 0.94,
        narration: 'One is smooth by symmetry. The other is short by design.',
      },

      // 10 · button: closes the loop over the opening pair shot
      {
        step: 0,
        labels: [],
        camera: CAM.PAIR_HI,
        move: 'cut',
        narration: 'Six in a row, or six folded.',
      },
    ],
  },
};
