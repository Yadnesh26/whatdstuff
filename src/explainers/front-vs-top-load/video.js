// Editorial layer for video export. Short only (user request, 2026-11-25):
// captions on (verbatim rail + title card), Follow overlay on (user asked for
// the "follow overlay" in the request), no end card (not asked), no sfx.
// Hook is the user's own line ("its always confusing should we buy front load
// or top load washing machine"), cleaned up for speech.
//
// VOICE: Fish Audio "Ethan" (536d3a5e000945adb7038665781a4aca), the channel's
// pick while ElevenLabs is out of quota. render.mjs cannot pick the Fish
// engine, so the take is made by hand and the cache hash stamped (see memory:
// fish-voice-export):
//   node scripts/make-narration.mjs front-vs-top-load --format short --engine fish \
//     --voice 536d3a5e000945adb7038665781a4aca --speed 1.0
//   (stamp renders/front-vs-top-load/audio/short-narration.hash)
//   node scripts/render.mjs front-vs-top-load --skip-narration --port 5174
//   node scripts/add-follow-overlay.mjs renders/front-vs-top-load/short-final.mp4 --force
//
// Angle (story.js): it's one machine with the drum turned ninety degrees, and
// that turn decides the water bill. Loop planted in line 2 ("the drum is just
// turned ninety degrees"), closed by the button "Front or top. Same drum, turned ninety
// degrees." over the axis shot, so the replay lands on the hook. Stat (13 vs
// up to 40 gallons) gets its own hard cut to the front-on fill comparison.
//
// steps: 0 sealed · 1 axis (top basket turning, load riding round) · 2 front
//        tumble · 3 top agitate · 4 water compare · 5 spin · 6 run (sealed)
// Every camera is straight-on from the front, no yaw (user direction: both
// machines "from front, parallel"), solved numerically for 1080x1920 / 42°
// with the subject centred ~44% down, clear of the title card and the rail.
// In-scene callouts hidden on every shot (`labels: []`): right-anchored pills
// get cut by the 9:16 crop (the default for shorts since the dishwasher short).
const CAM = {
  PAIR_HI: { position: [0, 5.67, 9.23], target: [0, 0.78, 0.23] },
  PAIR_AXIS: { position: [0, 3.63, 9.97], target: [0, 0.82, 0.11] },
  PAIR_EYE: { position: [0, 1.13, 9.82], target: [0, 0.71, 0.02] },
  TL_SEALED: { position: [-1.05, 3.89, 5.46], target: [-1.05, 0.92, 0.16] },
  FL_SEALED: { position: [1.05, 1.37, 5.47], target: [1.05, 0.83, 0.03] },
  FL_DOOR: { position: [1.05, 1.13, 3.97], target: [1.05, 0.95, 0.01] },
  TL_DOWN: { position: [-1.05, 4.52, 3.38], target: [-1.05, 1.08, 0.13] },
  TL_EYE: { position: [-1.05, 1.44, 4.54], target: [-1.05, 1.04, 0.02] },
};

export default {
  hook: "It's always confusing. Should you buy a front load or a top load washing machine?",

  // the derived 'FRONT LOAD VS TOP LOAD WASHER' overflows the 9:16 title width
  titleCard: 'FRONT VS TOP LOAD',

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
      title: 'Front load or top load washer? The real difference is one turn',
      hashtags: ['#washingmachine', '#frontload', '#toploader', '#howitworks', '#3danimation'],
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
        narration: "It's always confusing. Should you buy a front load or a top load washing machine?",
      },
      { step: 0, labels: [], camera: CAM.TL_SEALED, move: 'cut', push: 0.94, seconds: 1.4 },
      { step: 0, labels: [], camera: CAM.FL_SEALED, move: 'cut', push: 0.94 },

      // 2 · stakes + the planted loop, over the axis reveal
      {
        step: 1,
        labels: [],
        camera: CAM.PAIR_AXIS,
        narration:
          "Here's what the store won't tell you. Inside, they're the same machine. The drum is just turned ninety degrees, and that one turn decides your water bill.",
      },
      { step: 1, labels: [], camera: CAM.TL_EYE, move: 'cut', push: 0.94 },
      { step: 1, labels: [], camera: CAM.FL_DOOR, move: 'cut', push: 0.94 },

      // 3 · the question
      {
        step: 1,
        labels: [],
        camera: CAM.PAIR_AXIS,
        move: 'cut',
        push: 0.92,
        narration: 'So how can a quarter turn change anything?',
      },

      // 4 · front loader: gravity scrubs
      {
        step: 2,
        labels: [],
        camera: CAM.FL_DOOR,
        move: 'cut',
        narration:
          'Gravity. Lay the drum on its side, and every turn lifts your clothes up the wall and drops them back down. Gravity does the scrubbing, so a puddle at the bottom is enough.',
      },
      { step: 2, labels: [], camera: CAM.PAIR_EYE, move: 'cut', seconds: 1.8 },
      { step: 2, labels: [], camera: CAM.FL_DOOR, move: 'cut', push: 0.9 },

      // 5 · BUT: upright, the load just rides round (axis step: basket turning,
      //     clothes on the floor) -> so the agitator
      {
        step: 1,
        labels: [],
        camera: CAM.TL_EYE,
        move: 'cut',
        narration:
          'But stand the drum upright, and turning it just carries your clothes round like a carousel. So a top loader twists a post in the middle instead.',
      },
      { step: 3, labels: [], camera: CAM.TL_DOWN, move: 'cut', push: 0.93 },
      {
        step: 3,
        labels: [],
        camera: CAM.TL_EYE,
        move: 'cut',
        narration: 'That only works if the clothes can float and roll over. So the whole tub has to fill.',
      },
      { step: 3, labels: [], camera: CAM.PAIR_HI, move: 'cut', push: 0.94 },

      // 6 · the stat, hard cut to the front-on fill comparison
      {
        step: 4,
        labels: [],
        camera: CAM.PAIR_EYE,
        move: 'cut',
        narration: 'A front loader washes a load in about thirteen gallons. A classic top loader uses up to forty.',
      },
      { step: 4, labels: [], camera: CAM.FL_DOOR, move: 'cut', seconds: 1.4 },
      { step: 4, labels: [], camera: CAM.TL_EYE, move: 'cut' },
      {
        step: 4,
        labels: [],
        camera: CAM.PAIR_EYE,
        move: 'cut',
        push: 0.9,
        narration: "That's three times the water, and most of a washer's energy goes into heating it.",
      },

      // 7 · so-what: spin
      {
        step: 5,
        labels: [],
        camera: CAM.PAIR_EYE,
        move: 'cut',
        narration: 'Then both spin the water out, but the front loader spins about twice as fast, so your clothes come out drier.',
      },
      { step: 5, labels: [], camera: CAM.FL_DOOR, move: 'cut', push: 0.92 },
      { step: 5, labels: [], camera: CAM.TL_DOWN, move: 'cut', push: 0.94 },

      // 8 · the trade
      {
        step: 6,
        labels: [],
        camera: CAM.TL_SEALED,
        move: 'cut',
        narration: "The top loader fights back. It's quicker, cheaper, and you never have to bend down.",
      },
      { step: 6, labels: [], camera: CAM.FL_SEALED, move: 'cut', push: 0.94 },
      {
        step: 6,
        labels: [],
        camera: CAM.PAIR_HI,
        move: 'cut',
        push: 0.94,
        narration: 'So pick what matters to you. Water and power, or speed and price.',
      },

      // 9 · button: closes the loop over the axis shot
      {
        step: 1,
        labels: [],
        camera: CAM.PAIR_AXIS,
        move: 'cut',
        narration: 'Front or top. Same drum, turned ninety degrees.',
      },
    ],
  },
};
