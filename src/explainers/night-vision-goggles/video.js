// Editorial layer for video export. Short only (user request, 2026-11-12):
// captions on (verbatim rail), Follow overlay on, no end card, no sfx.
//
// Angle from story.js: night vision does not see in the dark, it multiplies
// the little light there is. Loop planted in shot 1 ("multiply it, one
// photon at a time"), closed in the button ("One photon in. A thousand
// electrons out."), which also hands back into the hook on replay. Stat
// isolated on a hard cut to the channel's exit: one electron in, about a
// thousand out (MCP gain ~10^3, reviewer-checked).
//
// steps: 0 two-eyes · 1 amplify · 2 photocathode · 3 mcp · 4 phosphor
//        5 thermal · 6 fusion
// 3D callouts hidden on the short (they crop in 9:16). Portrait cameras are
// authored with a 1080x1920 / 42° projection probe. The "what you see" disc
// turns to face whichever camera renders, so every angle reads it face-on.
const CAM = {
  HERO: { position: [-1.4, 4.6, -6.6], target: [0.0, 1.5, 1.5] },
  GOG_FRONT: { position: [-2.9, 2.3, 4.4], target: [0.0, 1.0, 0.4] },
  DISC_EYE: { position: [-1.0, 3.6, -2.0], target: [0.0, 3.0, 2.4] },
  AMP: { position: [-2.0, 4.2, -6.4], target: [-0.2, 1.4, 1.4] },
  POD: { position: [-4.4, 1.9, 0.3], target: [-0.64, 0.9, -0.05] },
  DISC_GREEN: { position: [-1.4, 3.1, -2.2], target: [0.0, 2.55, 2.0] },
  LADDER: { position: [-9.4, 3.6, 0.6], target: [-0.6, 2.3, 0.05] },
  TUBE: { position: [-4.2, 4.0, 3.8], target: [-0.7, 3.45, 1.0] },
  CHAN: { position: [-0.4, 5.6, 11.6], target: [-0.35, 5.1, 0.8] },
  CHAN_IN: { position: [-4.6, 6.4, 2.4], target: [-1.9, 5.5, 0.85] },
  CHAN_AX: { position: [-6.4, 7.0, 3.6], target: [0.0, 5.6, 0.85] },
  CHAN_OUT: { position: [-0.4, 6.6, 3.7], target: [0.8, 6.05, 0.85] },
  SCREEN: { position: [-5.2, 4.4, 1.6], target: [-0.8, 3.4, 0.0] },
  HEAT: { position: [-2.0, 4.4, -6.6], target: [0.0, 1.4, 1.6] },
  GE: { position: [-1.8, 2.0, 2.6], target: [0.0, 1.3, 0.6] },
  CAR_HOT: { position: [-2.6, 2.0, 1.6], target: [0.2, 0.7, 3.4] },
  DISC_HEAT: { position: [-1.0, 3.5, -2.0], target: [0.1, 2.95, 2.4] },
};

export default {
  hook: "Night vision goggles can't see in the dark.",
  // the derived "NIGHT VISION AND THERMAL GOGGLES" overflows the 9:16 frame
  titleCard: 'NIGHT VISION',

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
      title: "Night vision can't see in the dark. Here's what it really does",
      hashtags: ['#nightvision', '#thermal', '#howitworks', '#3danimation', '#physics'],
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
          "Night vision goggles can't see in the dark. They take the little light that's left and multiply it, one photon at a time.",
      },
      { step: 0, labels: [], camera: CAM.DISC_EYE, move: 'cut', push: 0.93, seconds: 2 },
      { step: 0, labels: [], camera: CAM.GOG_FRONT, move: 'cut', orbit: 10, seconds: 2.5 },

      // 2 · the question + the light multiplier
      {
        step: 1,
        labels: [],
        camera: CAM.AMP,
        move: 'cut',
        narration:
          'So how do you multiply light? A lens catches the few photons, tiny bits of light, bouncing off this car and focuses them onto a sealed tube.',
      },
      { step: 1, labels: [], camera: CAM.POD, move: 'cut', push: 0.92, seconds: 3 },
      { step: 1, labels: [], camera: CAM.DISC_GREEN, move: 'cut', seconds: 2.5 },

      // 3 · photocathode
      {
        step: 2,
        labels: [],
        camera: CAM.LADDER,
        move: 'cut',
        narration:
          'The front of that tube is coated with gallium arsenide, and when a photon hits it, it knocks out a single electron.',
      },
      { step: 2, labels: [], camera: CAM.TUBE, move: 'cut', push: 0.93, seconds: 3.5 },

      // 4 · re-hook: the microchannel
      {
        step: 3,
        labels: [],
        camera: CAM.CHAN,
        move: 'cut',
        narration:
          'But one electron is far too faint to see. So it flies into a tilted channel a tenth the width of a hair, and every time it hits the wall, it knocks out more.',
      },
      { step: 3, labels: [], camera: CAM.CHAN_IN, move: 'cut', push: 0.94, seconds: 3 },
      { step: 3, labels: [], camera: CAM.CHAN_AX, move: 'cut', orbit: 8, seconds: 2.5 },

      // 5 · the stat, isolated on a hard cut to the exit
      {
        step: 3,
        labels: [],
        camera: CAM.CHAN_OUT,
        move: 'cut',
        narration: 'By the far end, one electron has become about a thousand.',
      },
      { step: 3, labels: [], camera: CAM.CHAN_OUT, push: 0.92, seconds: 1.5 },

      // 6 · phosphor
      {
        step: 4,
        labels: [],
        camera: CAM.SCREEN,
        move: 'cut',
        narration: 'Those thousand electrons slam into a screen that glows green, and that glow is the picture you see.',
      },
      { step: 4, labels: [], camera: CAM.SCREEN, orbit: -10, seconds: 2 },

      // 7 · so-what: the heat camera
      {
        step: 5,
        labels: [],
        camera: CAM.HEAT,
        move: 'cut',
        narration:
          "But the small grey lens between the barrels needs no light at all. It's germanium, and it sees heat, like this car's hot engine.",
      },
      { step: 5, labels: [], camera: CAM.GE, move: 'cut', push: 0.93, seconds: 2.5 },
      { step: 5, labels: [], camera: CAM.CAR_HOT, move: 'cut', seconds: 2.5 },
      { step: 5, labels: [], camera: CAM.DISC_HEAT, move: 'cut', seconds: 2 },

      // 8 · fusion
      {
        step: 6,
        labels: [],
        camera: CAM.HERO,
        move: 'cut',
        narration: 'Lay the heat picture over the green one, and nothing warm can hide in the dark.',
      },
      { step: 6, labels: [], camera: CAM.DISC_EYE, move: 'cut', push: 0.93, seconds: 2.5 },

      // 9 · button closes the loop and hands back to the hook
      {
        step: 6,
        labels: [],
        camera: CAM.HERO,
        move: 'cut',
        orbit: 8,
        narration: 'One photon in. A thousand electrons out.',
      },
    ],
  },
};
