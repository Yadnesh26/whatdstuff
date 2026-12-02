// Editorial layer for video export. Short only (user request, 2026-11-28):
// captions on (verbatim rail + title card), Follow overlay on (the request
// asked for it), no end card (not asked), no sfx.
//
// VOICE: Fish Audio "Ethan" (536d3a5e000945adb7038665781a4aca), the channel's
// pick while ElevenLabs is out of quota. render.mjs cannot pick the Fish
// engine, so the take is made by hand and the cache hash stamped (see memory:
// fish-voice-export):
//   node scripts/make-narration.mjs microwave-vs-air-fryer --format short --engine fish \
//     --voice 536d3a5e000945adb7038665781a4aca --speed 1.0
//   (stamp renders/microwave-vs-air-fryer/audio/short-narration.hash)
//   node scripts/render.mjs microwave-vs-air-fryer --skip-narration --port 5174
//   node scripts/add-follow-overlay.mjs renders/microwave-vs-air-fryer/short-final.mp4 --force
//
// Angle (story.js): they heat opposite things. Loop planted in line 1 ("heats
// the water ... heats the air"), closed by the button "Heat the water, or heat
// the air." over the pair, so the replay lands on the hook. Stat (browning
// ~140 C vs a wet surface stuck near 100 C) gets its own hard cut to the two
// fry cross-sections.
//
// steps: 0 sealed · 1 inside · 2 microwave (waves, hot spots) · 3 air fryer
//        (coil, airflow) · 4 fry cross-sections · 5 buy (sealed + soup / fries)
// Every camera is frontal, no yaw (comparison layout), solved numerically for
// 1080x1920 / 42 deg with the subject centred ~44% down, clear of the title
// card and the caption rail. In-scene callouts hidden on every shot
// (`labels: []`): pills get cut by the 9:16 crop (the shorts default).
const CAM = {
  PAIR_SEALED: { position: [0.13, 2.05, 13.19], target: [0.13, 0.19, 0.1] },
  PAIR_HI: { position: [0.13, 6.35, 12.24], target: [0.13, 0.27, 0.32] },
  PAIR_EYE: { position: [0.13, 0.71, 13.16], target: [0.13, 0.27, 0.02] },
  MW_FRONT: { position: [-1.01, 1.47, 7.31], target: [-1.01, 0.29, 0.07] },
  MW_CAV: { position: [-1.32, 0.98, 4.64], target: [-1.32, 0.43, 0.03] },
  MW_PLATE: { position: [-1.3, 1.38, 3.18], target: [-1.3, 0.26, 0.17] },
  MW_BAY: { position: [-0.2, 1.2, 4.05], target: [-0.2, 0.5, 0.05] },
  AF_FRONT: { position: [1.72, 1.2, 5.41], target: [1.72, 0.55, 0.04] },
  AF_IN: { position: [1.73, 2.71, 4.24], target: [1.73, 0.61, 0.12] },
  AF_BASKET: { position: [1.73, 1.78, 2.9], target: [1.73, 0.39, 0.21] },
  FRY_STACK: { position: [0.13, 2.07, 13.35], target: [0.13, 0.96, 0.05] },
  FRY_MW: { position: [-1.05, 2.78, 4.91], target: [-1.05, 2.41, 0.52] },
  FRY_AF: { position: [1.7, 2.78, 4.91], target: [1.7, 2.41, 0.52] },
  BUY_PAIR: { position: [0.13, 2.39, 14.17], target: [0.13, 0.05, 0.12] },
  MW_SOUP: { position: [-1, 1.54, 8.3], target: [-1, 0.2, 0.47] },
  AF_PLATE: { position: [1.72, 1.47, 6.35], target: [1.72, 0.39, 0.46] },
};

export default {
  hook: 'A microwave heats the water inside your food.',

  // the derived title runs long for the 9:16 title width
  titleCard: 'MICROWAVE VS AIR FRYER',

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
      title: 'Microwave or air fryer? They heat opposite things',
      hashtags: ['#microwave', '#airfryer', '#kitchen', '#howitworks', '#3danimation'],
    },
  },

  short: {
    // cameras are authored for 9:16 already; no default portrait dolly-out
    dolly: 1,
    shots: [
      // 1 · hook + planted loop, both sealed
      {
        step: 0,
        labels: [],
        camera: CAM.PAIR_SEALED,
        narration: 'A microwave heats the water inside your food. An air fryer heats the air around it.',
      },
      { step: 0, labels: [], camera: CAM.MW_FRONT, move: 'cut', push: 0.94, seconds: 1.6 },
      { step: 0, labels: [], camera: CAM.AF_FRONT, move: 'cut', push: 0.94 },

      // 2 · stakes
      {
        step: 0,
        labels: [],
        camera: CAM.MW_FRONT,
        move: 'cut',
        push: 0.92,
        narration:
          'That one difference is why the same leftover fries come out soggy from one and crunchy from the other.',
      },
      { step: 0, labels: [], camera: CAM.AF_FRONT, move: 'cut', push: 0.92 },

      // 3 · the question, over the reveal
      {
        step: 1,
        labels: [],
        camera: CAM.PAIR_HI,
        move: 'cut',
        push: 0.94,
        narration: 'So which one should you actually buy? Open them up.',
      },

      // 4 · microwave: waves bounce
      {
        step: 2,
        labels: [],
        camera: CAM.MW_BAY,
        move: 'cut',
        narration: 'Inside the microwave, a magnetron fires radio waves that bounce around the metal box.',
      },
      { step: 2, labels: [], camera: CAM.MW_CAV, move: 'cut', push: 0.93 },

      // 5 · water flips -> heat
      {
        step: 2,
        labels: [],
        camera: CAM.MW_PLATE,
        move: 'cut',
        narration:
          'Every water molecule in your food twists back and forth with those waves, billions of times a second. That jostling is heat.',
      },
      { step: 4, labels: [], camera: CAM.FRY_MW, move: 'cut', push: 0.92 },

      // 6 · reaches in -> heated through
      {
        step: 2,
        labels: [],
        camera: CAM.MW_CAV,
        move: 'cut',
        narration: 'The waves reach a couple of centimetres in, so a thin fry heats all the way through at once.',
      },
      { step: 2, labels: [], camera: CAM.MW_PLATE, move: 'cut', push: 0.92 },

      // 7 · BUT the steam wets the crust
      {
        step: 4,
        labels: [],
        camera: CAM.FRY_MW,
        move: 'cut',
        narration: 'But all that water boils into steam, and the steam pushes out into the crust. So the surface stays wet.',
      },
      { step: 2, labels: [], camera: CAM.MW_PLATE, move: 'cut', push: 0.9 },

      // 8 · air fryer: the opposite
      {
        step: 3,
        labels: [],
        camera: CAM.AF_IN,
        move: 'cut',
        narration:
          'The air fryer works the other way round. A coil heats the air to two hundred degrees Celsius, and a fan blasts it down the sides and back up through the basket.',
      },
      { step: 3, labels: [], camera: CAM.AF_BASKET, move: 'cut', push: 0.92, seconds: 2.2 },
      { step: 3, labels: [], camera: CAM.AF_IN, move: 'cut', push: 0.93 },

      // 9 · outside only -> skin dries first
      {
        step: 4,
        labels: [],
        camera: CAM.FRY_AF,
        move: 'cut',
        narration: 'That hot air only touches the outside, so the skin dries out first.',
      },
      { step: 3, labels: [], camera: CAM.AF_BASKET, move: 'cut', push: 0.9 },

      // 10 · re-hook, change of scale
      {
        step: 4,
        labels: [],
        camera: CAM.FRY_STACK,
        move: 'cut',
        push: 0.94,
        narration: "And here's the number that decides everything.",
      },

      // 11 · the stat, hard cuts tight on each cross-section in the order the
      //      line names them: the browned crust (140), then the wet skin (100)
      {
        step: 4,
        labels: [],
        camera: CAM.FRY_AF,
        move: 'cut',
        push: 0.94,
        narration: 'Browning starts around a hundred and forty degrees. A wet surface can barely get past a hundred.',
      },
      { step: 4, labels: [], camera: CAM.FRY_MW, move: 'cut', push: 0.94 },

      // 12 · so-what
      {
        step: 2,
        labels: [],
        camera: CAM.MW_PLATE,
        move: 'cut',
        narration: "That's why the microwave hands your fries back limp, and the air fryer hands them back golden.",
      },
      { step: 3, labels: [], camera: CAM.AF_BASKET, move: 'cut', push: 0.92 },

      // 13 · the verdict
      {
        step: 5,
        labels: [],
        camera: CAM.MW_SOUP,
        move: 'cut',
        push: 0.93,
        narration: 'So buy a microwave if you mostly reheat leftovers and soup, or defrost. Nothing is faster.',
      },
      {
        step: 5,
        labels: [],
        camera: CAM.AF_PLATE,
        move: 'cut',
        push: 0.93,
        narration: 'Buy an air fryer if you want your food to crunch.',
      },
      {
        step: 5,
        labels: [],
        camera: CAM.BUY_PAIR,
        move: 'cut',
        push: 0.94,
        narration: 'Cook a lot? Plenty of kitchens end up with both.',
      },

      // 14 · button: closes the loop over the pair
      {
        step: 5,
        labels: [],
        camera: CAM.PAIR_EYE,
        move: 'cut',
        narration: 'Heat the water, or heat the air.',
      },
    ],
  },
};
