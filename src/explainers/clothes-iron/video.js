// Editorial layer for video export. Short only (user request, 2026-11-13):
// captions on (verbatim rail), Follow overlay on, no end card (not asked for).
// In-scene callouts hidden for the short (`labels: []`): pills do not survive
// the 9:16 crop (dishwasher evidence, standing default for shorts).
//
// Spine (video-scripting): hook = the angle ("doesn't flatten, unlocks") ->
// loop planted in line 2 ("after the iron has passed") -> spoken question ->
// heat / thermostat / steam as a but-therefore chain -> the 1,600x stat on its
// own hard cut -> re-hook into the fibre -> the loop closed ("until the iron
// has passed ... snap back") -> 8-word button that cuts back to the opening
// frame, so the replay lands on the hook.
//
// steps: 0 complete · 1 inside · 2 heat · 3 thermostat · 4 steam · 5 fibre · 6 run
//
// CAMERAS are authored for 1080x1920 / 42deg (solved with a projection probe,
// scripts/iron-cams.tmp.mjs, since deleted). The step-focus solver framed the
// long, low iron at its width and left it at ~25% of the frame height; these
// view it ~55deg off its long axis (or from above the heel) so it recedes and
// fills ~45-60% of the height, centred above the caption rail.
const CAM = {
  HERO: { position: [4.77, 3.24, 4.75], target: [0.54, 0.65, 0.05] },
  HERO_TIP: { position: [6.03, 3.13, 2.86], target: [0.59, 0.62, -0.07] },
  WAKE: { position: [-6.76, 3.06, 3.49], target: [-0.77, 0.26, -0.17] },
  ABOVE: { position: [-3.64, 5.44, 1.26], target: [0.02, 0.5, -0.02] },
  ABOVE_CL: { position: [-2.04, 4.98, 1.61], target: [0.32, 0.27, 0.09] },
  THERMO: { position: [0.51, 1.03, 1.31], target: [-0.45, 0.45, 0.02] },
  THERMO_B: { position: [-0.2, 1.27, 1.49], target: [-0.49, 0.47, 0.04] },
  STEAM: { position: [3.29, 2.75, 3.98], target: [0.97, 0.43, 0.12] },
  // valve + chamber are seen from LOW, under the tank's floor (y 0.65), through
  // the ghosted skirt: from above, the clear tank fogged the whole shot
  VALVE: { position: [1.35, 0.78, 1.7], target: [0.6, 0.5, 0] },
  CHAMBER: { position: [0.98, 0.6, 1.12], target: [0.62, 0.43, 0] },
  FIBRE: { position: [2.09, 3.08, 5.22], target: [0.35, 2.84, 0.25] },
  FIBRE_CREASE: { position: [2.3, 3.11, 2.6], target: [0.89, 2.99, 0.24] },
  FIBRE_HOT: { position: [0.95, 2.95, 3.73], target: [0.25, 2.95, 0.25] },
  FIBRE_COOL: { position: [-0.96, 3.2, 3.17], target: [-0.23, 2.96, 0.26] },
};

export default {
  hook: 'Your iron doesn’t flatten wrinkles. It unlocks them.',
  titleCard: 'IRON',

  render: {
    formats: ['short'],
    captions: true,
    titleCard: true,
    followOverlay: { short: true },
    speed: 1.0, // channel voice at 1x (make-narration still defaults to 0.9)
    fps: 30,
  },

  sfxLibrary: {
    'steam-hiss': {
      prompt: 'a steam iron releasing a soft burst of steam, gentle hiss, close mic, dry, no reverb',
      seconds: 2.5,
      influence: 0.6,
    },
    'thermostat-click': {
      prompt: 'a small bimetal thermostat contact clicking open inside an appliance, one tiny dry click',
      seconds: 1,
      influence: 0.8,
    },
    'water-drip': {
      prompt: 'a single water drop hitting a very hot metal plate and sizzling instantly to steam, close mic, dry',
      seconds: 1.5,
      influence: 0.7,
    },
  },

  platforms: {
    shorts: {
      title: 'Your iron doesn’t flatten wrinkles. Here’s what it really does.',
      hashtags: ['#iron', '#ironing', '#howitworks', '#3danimation', '#science'],
    },
  },

  short: {
    // cameras are authored for 9:16 already; without this the exporter adds
    // its default portrait dolly-out on top of them
    dolly: 1,
    shots: [
      // 1 · hook: the sealed iron, wrinkles vanishing in its wake
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        narration: 'Your iron doesn’t flatten wrinkles. It unlocks them.',
      },
      { step: 0, labels: [], camera: CAM.HERO_TIP, move: 'cut', orbit: 8, seconds: 1.4 },

      // 2 · stakes + the planted loop, over the ironed lane behind the heel
      {
        step: 0,
        labels: [],
        camera: CAM.WAKE,
        move: 'cut',
        orbit: -8,
        narration: 'Pressing alone would never hold. What sets your shirt happens after the iron has passed.',
        sfx: [{ file: 'steam-hiss', at: 0.4 }],
      },
      { step: 0, labels: [], camera: CAM.HERO, move: 'cut', push: 0.94, seconds: 1.6 },

      // 3 · the question (the shell ghosts away)
      {
        step: 1,
        labels: [],
        camera: CAM.ABOVE,
        narration: 'So what’s going on under that plate?',
      },

      // 4 · heat
      {
        step: 2,
        labels: [],
        camera: CAM.ABOVE_CL,
        move: 'cut',
        narration: 'First, heat. A hot wire sealed in a steel tube is cast right into the plate.',
      },
      { step: 2, labels: [], camera: CAM.ABOVE, move: 'cut', orbit: 8, seconds: 1.8 },

      // 5 · but: the thermostat
      {
        step: 3,
        labels: [],
        camera: CAM.THERMO,
        narration:
          'But it can’t stay on. A strip of two metals curls as it warms until it lifts off its contact and cuts the power.',
        sfx: [{ file: 'thermostat-click', at: 2.3 }],
      },
      { step: 3, labels: [], camera: CAM.THERMO_B, move: 'cut', orbit: -6, seconds: 1.6 },
      {
        step: 3,
        labels: [],
        camera: CAM.THERMO,
        move: 'cut',
        push: 0.94,
        narration: 'That’s the click you hear while you iron.',
      },

      // 6 · the water
      {
        step: 4,
        labels: [],
        camera: CAM.STEAM,
        narration: 'The water in the tank is never heated. A valve drips it onto a hot pocket in the plate.',
      },
      { step: 4, labels: [], camera: CAM.VALVE, move: 'cut', push: 0.95, seconds: 2, sfx: [{ file: 'water-drip', at: 0.3 }] },

      // 7 · the stat, isolated on a hard cut
      {
        step: 4,
        labels: [],
        camera: CAM.CHAMBER,
        move: 'cut',
        push: 0.93,
        narration: 'Each drop flashes into steam about 1,600 times its own volume.',
        sfx: [{ file: 'water-drip', at: 0.5 }],
      },

      // 8 · re-hook: down into the cotton
      {
        step: 5,
        labels: [],
        camera: CAM.FIBRE,
        move: 'cut', // re-hooks are cuts: no 1.3s glide eating the line
        narration:
          'So here’s where the wrinkle loses. Cotton is long chain molecules held together by hydrogen bonds. A crease is those bonds holding the chains bent.',
      },
      { step: 5, labels: [], camera: CAM.FIBRE_CREASE, move: 'cut', orbit: 5, seconds: 1.8 },
      {
        step: 5,
        labels: [],
        camera: CAM.FIBRE_HOT,
        move: 'cut',
        narration:
          'Steam wedges water between the chains and heat shakes the bonds loose, so the iron’s weight can lay them flat.',
      },
      { step: 5, labels: [], camera: CAM.FIBRE, move: 'cut', orbit: -5, seconds: 1.6 },

      // 9 · the loop closes, on the re-bonded flat end
      {
        step: 5,
        labels: [],
        camera: CAM.FIBRE_COOL,
        move: 'cut',
        narration: 'But nothing sets until the iron has passed. As the cloth cools and dries, the bonds snap back in their new straight position.',
      },

      // 10 · button: cuts back to the opening frame for the replay loop
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        move: 'cut',
        narration: 'The iron unlocks it. Cooling locks it flat.',
      },
    ],
  },
};
