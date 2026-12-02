// Editorial layer for video export. Short only (user request, 2026-10-25):
// captions on (verbatim rail), title card on, Follow overlay on, no end card.
//
// VOICE: Fish Audio public voice fb7ec16ca51a45a5a4db881244d7990a ("WNBA
// VOICEOVER"), NOT the ElevenLabs channel voice. render.mjs cannot pick an
// engine, so the take is synthesized by hand and render.mjs runs on the cache:
//   node scripts/make-narration.mjs v6-engine --format short --engine fish \
//     --voice fb7ec16ca51a45a5a4db881244d7990a --speed 1.0
//   node scripts/render.mjs v6-engine --skip-narration
//
// Angle from story.js: a V6 never coasts. Power strokes last 180° but start
// every 120°, so they overlap. The loop is planted in the hook ("one of its
// pistons is pushing the crank") and closed in the button ("Always one
// pushing."), which hands back to the hook on replay. Stat isolated on a hard
// cut to the top-down bank view: 150 power strokes a second at 3,000 rpm.
//
// steps: 0 anatomy (solid) · 1 inside · 2 cylinder · 3 crank (isolated)
//        4 firing · 5 overlap · 6 compact (ghost row) · 7 run (solid)
// 3D callouts hidden on the short (they crop in 9:16), except the 1-6 cylinder
// tags on the firing/overlap shots, where the numbers ARE the picture. Every
// shot carries an authored camera solved for 1080x1920 / 42° (the readout
// focus callouts hang off the root group, which blinds the auto-framer).
const CAM = {
  HERO: { position: [6.08, 4.78, 5.77], target: [0.19, 0.94, 0.13] },
  HEADS: { position: [4.39, 5.01, 2], target: [0.75, 1.74, -0.01] },
  TOP_SOLID: { position: [-3.97, 7.13, 3.35], target: [-0.26, 1.83, 0.17] },
  SIDE_SOLID: { position: [-7.2, 3.77, 1.62], target: [-0.22, 0.98, -0.13] },
  INSIDE: { position: [4.67, 3.37, 5.12], target: [0.12, 0.87, 0.12] },
  BANK_A: { position: [-4.79, 3.25, 1.77], target: [-0.58, 1.15, 0.08] },
  RODS: { position: [2.21, 1.82, 4.73], target: [-0.05, 0.69, 0.22] },
  CYL: { position: [-2.74, 5.04, -0.44], target: [-0.52, 1.35, 0.48] },
  LOBES: { position: [-1.71, 3.53, 0.05], target: [-0.67, 1.8, 0.48] },
  CRANK_ISO: { position: [2.82, 3.53, 3.03], target: [0.08, 0.62, 0.29] },
  PIN_PAIR: { position: [1.53, 1.49, 1.32], target: [0.05, 0.75, 0.43] },
  FIRING: { position: [1.47, 5.99, 4.08], target: [0.03, 1.2, 0.24] },
  OVERLAP: { position: [-1.51, 5.98, 3.91], target: [-0.05, 1.1, 0.25] },
  STAT_TOP: { position: [0, 7.36, 1.06], target: [0, 1.57, 0.19] },
  COMPACT: { position: [8.11, 5.14, 3.13], target: [0.61, 1.01, -0.02] },
  RUN: { position: [-5.43, 4.67, 6.39], target: [-0.14, 0.93, 0.17] },
  RUN_LOW: { position: [6.44, 2.11, 5.74], target: [0.06, 0.96, 0] },
};

const NUMBERS = ['1', '2', '3', '4', '5', '6'];
const shot = (step, camera, extra = {}) => ({ step, labels: [], camera, ...extra });

export default {
  hook: 'A V6 never coasts.',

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
      title: 'Why a V6 never coasts',
      hashtags: ['#v6', '#engine', '#cars', '#howitworks', '#3danimation'],
    },
  },

  short: {
    shots: [
      shot(0, CAM.HERO, {
        push: 0.93,
        narration: 'A V6 never coasts. At every moment, one of its pistons is pushing the crank.',
      }),
      shot(0, CAM.HEADS, { move: 'cut', orbit: 8, seconds: 1.4 }),
      shot(0, CAM.TOP_SOLID, {
        move: 'cut',
        orbit: 10,
        narration: 'A four-cylinder’s pushes only just meet end to end. So how does a V6 overlap them?',
      }),
      shot(0, CAM.SIDE_SOLID, { move: 'cut', push: 0.94 }),
      shot(1, CAM.INSIDE, {
        narration: 'Take the castings off, and it’s two three-cylinder engines leaning sixty degrees apart.',
      }),
      shot(1, CAM.BANK_A, { move: 'cut', push: 0.93 }),
      shot(1, CAM.RODS, {
        move: 'cut',
        push: 0.92,
        narration: 'But all six rods share a single crankshaft.',
      }),
      // speed 1.4: cylinder 1 sparks on "fires" (18.1 s in the Fish take)
      shot(2, CAM.CYL, {
        move: 'cut',
        push: 0.94,
        speed: 1.4,
        narration: 'Each cylinder breathes in, squeezes, fires and exhales. That takes two full turns of the crank.',
      }),
      shot(2, CAM.LOBES, { move: 'cut', push: 0.93 }),
      shot(3, CAM.CRANK_ISO, {
        move: 'cut',
        orbit: 12,
        narration: 'So the crank gives every cylinder its own pin, in pairs split sixty degrees apart.',
      }),
      shot(3, CAM.PIN_PAIR, {
        move: 'cut',
        push: 0.92,
        narration: 'That split is what spaces the sparks evenly.',
      }),
      // speed 4.4 + the step's 330° loop start: one spark per spoken number
      // (the count runs a word every ~0.27 s = 120° of crank at 4.4x)
      shot(4, CAM.FIRING, {
        move: 'cut',
        orbit: 8,
        speed: 4.4,
        labels: NUMBERS,
        narration: 'One two three four five six. The spark jumps across the V every hundred and twenty degrees.',
      }),
      shot(5, CAM.OVERLAP, {
        move: 'cut',
        labels: NUMBERS,
        narration: 'Each push lasts half a turn. But a new one starts every third of a turn.',
      }),
      shot(5, CAM.OVERLAP, {
        move: 'cut',
        push: 0.92,
        orbit: -8,
        labels: NUMBERS,
        narration: 'So they overlap. Before one piston finishes, the next one has already fired.',
      }),
      shot(5, CAM.STAT_TOP, {
        move: 'cut',
        push: 0.93,
        narration: 'At three thousand rpm, that’s a hundred and fifty pushes every second.',
      }),
      shot(6, CAM.COMPACT, {
        move: 'cut',
        orbit: 8,
        narration: 'Folding them into a V also keeps the block short. Six in a row would need sixty two centimetres. This needs thirty four.',
      }),
      shot(7, CAM.RUN, {
        move: 'cut',
        orbit: 12,
        narration: 'That’s how six cylinders fit sideways in a car built for four.',
      }),
      shot(7, CAM.RUN_LOW, { move: 'cut', push: 0.94 }),
      shot(7, CAM.HERO, {
        move: 'cut',
        push: 0.93,
        narration: 'Six cylinders. Always one pushing.',
      }),
    ],
  },
};
