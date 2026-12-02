// Editorial layer for video export. Short only (user request, 2026-10-26):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Hook confirms the click (steel ship, floats) and exceeds it with the angle
// from story.js: a ship is "a hole in the sea". Loop planted there, closed in
// the button ("The sea's just trying to fill the hole."). Stat isolated on a
// hard cut to the keel's pressure arrows: 5.2 m draft × 1.025 t/m³ ≈ 5 t/m².
//
// steps: 0 ship · 1 steel · 2 pressure · 3 archimedes · 4 inside · 5 load
//        6 stability · 7 run
// 3D callouts hidden on the short (they crop in 9:16), which blinds the
// auto-framer, so every shot carries an authored 1080x1920 / 42° camera.
const CAM = {
  HERO: { position: [4.31, 1.34, 1.32], target: [0.15, 0.62, -0.24] },
  WATER: { position: [1.19, 0.96, 1.95], target: [0.04, 0.77, 0.25] },
  RUN: { position: [-4.45, 1.26, 1.51], target: [-0.14, 0.66, -0.24] },
  STEEL: { position: [4.26, 1.19, 2.94], target: [1.45, 0.57, -0.04] },
  CUBE: { position: [2.8, 0.82, 1.65], target: [1.99, 0.29, 0.3] },
  PRESSURE: { position: [2.64, 1.83, 1.37], target: [0.03, 0.7, 0.06] },
  STAT: { position: [1.6, 0.81, 0.45], target: [0.02, 0.5, 0.01] },
  WEIGH: { position: [4.74, 2.28, 1.93], target: [0.22, 0.78, -0.18] },
  GHOST: { position: [4.41, 2.64, 1.78], target: [0.18, 1.44, -0.2] },
  INSIDE: { position: [2.13, 4.11, 4.57], target: [-0.18, 0.88, -0.03] },
  LOAD: { position: [1.54, 1.16, 2.03], target: [0.18, 0.99, 0.32] },
  LOADWIDE: { position: [4.22, 1.4, 1.62], target: [0.17, 0.72, -0.27] },
  STAB: { position: [2.04, 1.48, 0], target: [0.02, 0.93, 0] },
};

export default {
  hook: 'How does over four thousand tonnes of steel just float?',

  render: {
    formats: ['short'],
    captions: true,
    titleCard: true,
    followOverlay: { short: true },
    speed: 1.0, // channel voice at 1x (make-narration still defaults to 0.9)
    fps: 30,
  },

  platforms: {
    shorts: {
      title: 'How a 4,000-tonne steel ship floats',
      hashtags: ['#ships', '#buoyancy', '#physics', '#howitworks', '#3danimation'],
    },
  },

  short: {
    shots: [
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        narration:
          'How does over four thousand tonnes of steel just float? Because a ship is really a hole, pressed into the sea.',
      },
      { step: 0, labels: [], camera: CAM.WATER, move: 'cut', push: 0.92, seconds: 2.5 },
      { step: 0, labels: [], camera: CAM.HERO, move: 'cut', orbit: 12, seconds: 2.5 },
      {
        step: 1,
        labels: [],
        camera: CAM.STEEL,
        narration:
          'But steel sinks. Squash this hull into a block and you get a five metre cube that drops straight to the bottom.',
      },
      { step: 1, labels: [], camera: CAM.CUBE, move: 'cut', push: 0.9, seconds: 3 },
      {
        step: 2,
        labels: [],
        camera: CAM.PRESSURE,
        move: 'cut',
        narration:
          'So what holds the ship up? Water pushes harder the deeper you go. The pushes on the sides cancel out, but the bottom sits deepest, so it gets shoved straight up.',
      },
      { step: 2, labels: [], camera: CAM.PRESSURE, move: 'cut', orbit: -14, seconds: 3 },
      { step: 2, labels: [], camera: CAM.PRESSURE, move: 'cut', push: 0.88, seconds: 3 },
      {
        step: 2,
        labels: [],
        camera: CAM.STAT,
        move: 'cut',
        narration: 'Five metres down, that’s five tonnes on every square metre.',
      },
      {
        step: 3,
        labels: [],
        camera: CAM.WEIGH,
        move: 'cut',
        narration:
          'Here’s the part that gets me. That push always equals the weight of the water the hull shoved aside, so the ship sinks until that water weighs exactly what the ship does.',
      },
      { step: 3, labels: [], camera: CAM.GHOST, move: 'cut', push: 0.92, seconds: 3 },
      { step: 3, labels: [], camera: CAM.WEIGH, move: 'cut', orbit: 10, seconds: 3 },
      {
        step: 4,
        labels: [],
        camera: CAM.INSIDE,
        move: 'cut',
        narration: 'That’s why the hull is mostly air.',
      },
      {
        step: 5,
        labels: [],
        camera: CAM.LOADWIDE,
        move: 'cut',
        narration: 'Now load it, and the hull sinks deeper, until the sea reaches the line painted on its side.',
      },
      { step: 5, labels: [], camera: CAM.LOAD, move: 'cut', push: 0.92, seconds: 3 },
      {
        step: 6,
        labels: [],
        camera: CAM.STAB,
        move: 'cut',
        narration: 'Tip it, and more hull dips on the low side, so the push slides over and rolls it back.',
      },
      { step: 6, labels: [], camera: CAM.STAB, move: 'cut', push: 0.9, seconds: 2.5 },
      {
        step: 7,
        labels: [],
        camera: CAM.RUN,
        move: 'cut',
        narration: 'So the ship isn’t fighting the sea. The sea’s just trying to fill the hole.',
      },
      { step: 7, labels: [], camera: CAM.RUN, move: 'cut', orbit: -12, seconds: 2.5 },
    ],
  },
};
