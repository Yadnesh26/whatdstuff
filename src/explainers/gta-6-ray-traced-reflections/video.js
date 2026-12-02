// Editorial layer for video export. Short only (user request, 2026-11-19):
// captions on (verbatim rail), Follow overlay on, no end card, no sfx.
//
// Angle from story.js: a GTA 6 puddle reflection is light run backwards.
// Loop planted in shot 1 ("light running backwards"), closed in the button
// ("a ray running backwards"), and the button cuts back to the hook's opening
// frame so the replay seams. Stat isolated on a hard cut to the pixel grid:
// about one ray per pixel, against hundreds for a film frame.
//
// steps: 0 street · 1 backwards · 2 bounce · 3 bvh · 4 rough · 5 ssr · 6 run
// 3D callouts hidden on the short (they crop in 9:16, and most hang off empty
// Object3D anchors the auto-framer cannot see). Every camera is authored with
// a 1080x1920 / 42° projection probe. HERO, PUDDLE, SSR and SSR_PUDDLE sit on
// mirror lines (the sign mirrored through the road, through a puddle point),
// so the neon is genuinely IN the puddle in those shots.
//
// VOICE: Fish Audio "Ethan" (536d3a5e000945adb7038665781a4aca), user choice
// 2026-11-19 — ElevenLabs was out of quota. render.mjs cannot pick the Fish
// engine, so re-voicing is manual:
//   node scripts/make-narration.mjs gta-6-ray-traced-reflections --format short --engine fish --voice 536d3a5e000945adb7038665781a4aca --speed 1.0
//   then stamp renders/<id>/audio/short-narration.hash (sha1 of
//   JSON.stringify({ text, voice: null, speed })) and render with --skip-narration.
//
// Loop phase: each step's loop starts when its first shot starts, so index.js
// gives steps 1–6 a `t0` start phase solved against short-words.json — e.g.
// SSR: "Tilt" lands on the tilt, "vanishes" inside the sign-missing window,
// "a traced ray still finds it" on the traced ray's arrival. Re-solve the t0
// values if the narration is ever re-voiced.
const CAM = {
  HERO: { position: [1.03, 4.75, 5.84], target: [0.25, 0.65, 0] },
  PUDDLE: { position: [0.7, 2, 2.6], target: [0.4, 0.2, 0] },
  SIGN: { position: [0.86, 1.63, 1.13], target: [0.36, 1.33, -0.88] },
  PRIMARY: { position: [3.12, 1.73, 3.33], target: [0.57, 0.61, 0.99] },
  GRID: { position: [1.36, 1.43, 2.58], target: [0.65, 0.85, 1.29] },
  BOUNCE: { position: [4.58, 1.59, 4.13], target: [0.43, 0.69, 0.43] },
  NORMAL: { position: [1.63, 0.81, 1.63], target: [0.57, 0.42, 0.64] },
  BVH: { position: [5.88, 4.6, 7.24], target: [0.2, 0.72, -0.33] },
  BVH_SIGN: { position: [1.73, 2.37, 1.42], target: [0.4, 1.26, -0.8] },
  ROUGH: { position: [5.41, 3.13, 5.03], target: [0.77, 0.71, 0.19] },
  SSR: { position: [-0.21, 3.16, 3.87], target: [0.7, 0.6, 0] },
  SSR_PUDDLE: { position: [-0.07, 2.15, 2.7], target: [0.65, 0.2, 0] },
  RUN: { position: [1.96, 3.45, 3.96], target: [0.42, 0.83, 0.42] },
};

export default {
  hook: 'That neon sign in a GTA 6 puddle is light running backwards.',
  // the derived title (GTA 6'S RAY-TRACED REFLECTIONS) overflows 9:16 width
  titleCard: 'GTA 6 RAY TRACING',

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
      title: 'How GTA 6 puts neon in a puddle (ray tracing, explained)',
      hashtags: ['#gta6', '#raytracing', '#gaming', '#howitworks', '#3danimation'],
    },
  },

  short: {
    // cameras are authored for 9:16 already; without this the exporter adds its
    // default portrait dolly-out on top of them
    dolly: 1,
    shots: [
      // 1 · hook + planted loop
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        narration:
          'That neon sign in a GTA 6 puddle is light running backwards. Your console never starts at the sign. It starts at your screen.',
      },
      { step: 0, labels: [], camera: CAM.PUDDLE, move: 'cut', push: 0.92, seconds: 2.5 },
      { step: 0, labels: [], camera: CAM.SIGN, move: 'cut', push: 0.94, seconds: 2 },

      // 2 · the question, and the ray out of a pixel
      {
        step: 1,
        labels: [],
        camera: CAM.PRIMARY,
        move: 'cut',
        narration:
          'So how does it know what belongs in the water? It fires a ray out of each pixel, and this one lands in the puddle.',
      },
      { step: 1, labels: [], camera: CAM.GRID, move: 'cut', push: 0.93, seconds: 2.5 },
      { step: 1, labels: [], camera: CAM.PRIMARY, move: 'cut', orbit: 10, seconds: 2 },

      // 3 · the bounce
      {
        step: 2,
        labels: [],
        camera: CAM.BOUNCE,
        move: 'cut',
        narration:
          'The water faces straight up, so the ray bounces off at the same angle. It hits the sign and carries the pink back to its pixel.',
      },
      { step: 2, labels: [], camera: CAM.NORMAL, move: 'cut', push: 0.92, seconds: 2.5 },
      { step: 2, labels: [], camera: CAM.BOUNCE, move: 'cut', orbit: -10, seconds: 2.5 },

      // 4 · BUT: finding the hit is the expensive part
      {
        step: 3,
        labels: [],
        camera: CAM.BVH,
        move: 'cut',
        narration:
          'But every ray could hit millions of triangles. So the game wraps the street in boxes, and any box the ray misses gets skipped, contents and all.',
      },
      { step: 3, labels: [], camera: CAM.BVH_SIGN, move: 'cut', push: 0.93, seconds: 2.5 },
      { step: 3, labels: [], camera: CAM.BVH, move: 'cut', orbit: 10, seconds: 2.5 },

      // 5 · re-hook + the stat, isolated on a hard cut to the pixel grid
      {
        step: 4,
        labels: [],
        camera: CAM.GRID,
        move: 'cut',
        narration: "Here's the catch. GTA 6 can afford about one ray per pixel. A movie frame spends hundreds.",
      },
      { step: 4, labels: [], camera: CAM.GRID, push: 0.9, seconds: 1.5 },

      // 6 · therefore: speckle, then the denoiser
      {
        step: 4,
        labels: [],
        camera: CAM.ROUGH,
        move: 'cut',
        narration: 'So rough asphalt comes back speckled, and a denoiser smooths it out.',
      },
      { step: 4, labels: [], camera: CAM.GRID, move: 'cut', push: 0.92, seconds: 2.5 },

      // 7 · so-what: the cheap trick, and where it breaks
      {
        step: 5,
        labels: [],
        camera: CAM.SSR,
        move: 'cut',
        narration:
          "Even that costs a lot, so games also use a cheap trick that only reflects what's on screen. Tilt the camera down, and the sign vanishes from the puddle. A traced ray still finds it.",
      },
      { step: 5, labels: [], camera: CAM.SSR_PUDDLE, move: 'cut', push: 0.95, seconds: 4 },
      { step: 5, labels: [], camera: CAM.SSR, move: 'cut', orbit: 6, seconds: 3 },

      // 8 · button closes the loop, then cuts back to the hook's frame
      {
        step: 6,
        labels: [],
        camera: CAM.RUN,
        move: 'cut',
        narration: 'Every puddle is a ray running backwards.',
      },
      { step: 0, labels: [], camera: CAM.HERO, move: 'cut', seconds: 1.5 },
    ],
  },
};
