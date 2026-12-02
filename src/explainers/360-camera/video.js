// Editorial layer for video export. Short only (user request, 2026-10-30):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Hook is the user's line ("This camera sees EVERYTHING around you."). Loop
// planted in shot 1 ("it doesn't even have a front"), closed in the button
// ("No front."), which is story.js's button and hands back into the hook on
// replay. Stat isolated on a hard cut to the coverage domes: about 195° per
// lens (Insta360 does not publish one figure; ~190-200° across dual-lens
// models, hence "about").
//
// steps: 0 no-front · 1 optics · 2 coverage · 3 slab · 4 stick · 5 unwrap
//        6 reframe · 7 run
// 3D callouts hidden on the short (they crop in 9:16, and several hang off
// empty anchors the auto-framer cannot see). Cameras authored for
// 1080x1920 / 42° with a projection probe over each shot's subject box.
const CAM = {
  HERO: { position: [2.84, 2.67, -4.1], target: [-0.01, 1.44, 0.03] },
  LENS_FRONT: { position: [0.83, 2.95, -2.41], target: [-0.05, 2.41, 0.01] },
  LENS_BACK: { position: [-0.78, 2.56, 2.3], target: [0.04, 2.22, 0.02] },
  TOP: { position: [2.76, 3.92, -1.57], target: [-0.05, 1.38, 0.06] },
  OPTICS: { position: [-4.38, 2.67, 0.89], target: [0.02, 2.14, 0.43] },
  CHIP: { position: [-1.33, 2.45, 0.34], target: [0, 2.29, 0.2] },
  DOMES: { position: [16, 6.91, 3.11], target: [0.17, 1.81, -0.29] },
  RING: { position: [4.38, 4.53, 2.48], target: [0.06, 2.2, -0.01] },
  SLAB: { position: [4.61, 4.5, 0.19], target: [0.02, 2.6, -0.03] },
  BALL: { position: [3.82, 4.32, 2.17], target: [0.04, 3.15, -0.02] },
  STICK: { position: [3.93, 1.82, 1.49], target: [0.01, 1.49, -0.03] },
  UNWRAP: { position: [4.04, 3.56, 6.61], target: [-0.45, 1.9, 0.2] },
  // straight-on and wide: the whole 4.9 x 2.45 frame must fit, or "twice as
  // wide as it is tall" is a claim the picture can't show
  FLAT: { position: [11.35, 3.55, 0], target: [-1.13, 1.8, 0] },
  REFRAME: { position: [4.05, 3.58, 6.73], target: [-0.16, 2.4, -0.56] },
  RUN: { position: [-2.75, 2.5, 3.23], target: [-0.01, 1.26, 0] },
  RUN_LOW: { position: [2.26, 1.67, 3.95], target: [-0.02, 1.27, 0] },
};

export default {
  hook: 'This camera sees EVERYTHING around you.',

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
      title: 'How a 360 camera sees everything (and hides the selfie stick)',
      hashtags: ['#360camera', '#insta360', '#howitworks', '#3danimation', '#tech'],
    },
  },

  short: {
    shots: [
      // 1 · hook + planted loop
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        narration:
          'This camera sees EVERYTHING around you. Up, down, behind you, all at once. And it doesn’t even have a front.',
      },
      { step: 0, labels: [], camera: CAM.LENS_FRONT, move: 'cut', push: 0.92, seconds: 2 },
      { step: 0, labels: [], camera: CAM.LENS_BACK, move: 'cut', orbit: 12, seconds: 2 },

      // 2 · the question
      {
        step: 0,
        labels: [],
        camera: CAM.TOP,
        move: 'cut',
        narration: 'So how does one little bar film the whole world?',
      },

      // 3 · fisheye optics
      {
        step: 1,
        labels: [],
        camera: CAM.OPTICS,
        move: 'cut',
        narration:
          'It uses two eyes, back to back. Each is a fisheye lens that bends light from the side, even from a little behind, onto one tiny chip. Half the world lands there as one warped circle.',
      },
      { step: 1, labels: [], camera: CAM.CHIP, move: 'cut', push: 0.92, seconds: 3 },
      { step: 1, labels: [], camera: CAM.OPTICS, move: 'cut', orbit: -10, seconds: 3 },

      // 4 · the stat, isolated on a hard cut
      {
        step: 2,
        labels: [],
        camera: CAM.DOMES,
        move: 'cut',
        narration: 'But each lens sees a bit more than half. About 195 degrees.',
      },
      { step: 2, labels: [], camera: CAM.DOMES, push: 0.9, seconds: 1.5 },

      // 5 · the overlap ring
      {
        step: 2,
        labels: [],
        camera: CAM.RING,
        move: 'cut',
        narration: 'So the views overlap in a thin ring, and that’s where software sews them together.',
      },
      { step: 2, labels: [], camera: CAM.RING, orbit: 12, seconds: 2 },

      // 6 · re-hook: the slab and the vanishing stick
      {
        step: 3,
        labels: [],
        camera: CAM.SLAB,
        move: 'cut',
        narration:
          'Here’s the sneaky part. The lenses sit a few centimetres apart, so the thin slab of space between them never gets filmed.',
      },
      { step: 3, labels: [], camera: CAM.BALL, move: 'cut', push: 0.93, seconds: 3 },
      {
        step: 4,
        labels: [],
        camera: CAM.STICK,
        move: 'cut',
        narration: 'Line a selfie stick up inside that slab, and it vanishes from the shot.',
      },
      { step: 4, labels: [], camera: CAM.STICK, orbit: -15, seconds: 2.5 },

      // 7 · the stitch: circles → sphere → flat frame (one continuous loop)
      {
        step: 5,
        labels: [],
        camera: CAM.UNWRAP,
        move: 'cut',
        // the 14s loop at 1.4x lands the sphere on "a sphere" and the flat
        // frame on "peels it flat" (the step has no spin, so no strobing)
        speed: 1.4,
        narration:
          'To make the video, software wraps both circles onto a sphere, then peels it flat, exactly twice as wide as it is tall.',
      },
      { step: 5, labels: [], camera: CAM.FLAT, move: 'cut', speed: 1.4, seconds: 4 },

      // 8 · so-what: point it later
      {
        step: 6,
        labels: [],
        camera: CAM.REFRAME,
        move: 'cut',
        narration:
          'So you never aim. You film everything, then point a virtual camera anywhere later.',
      },
      { step: 6, labels: [], camera: CAM.REFRAME, push: 0.92, seconds: 3 },

      // 9 · button closes the loop and hands back to the hook
      {
        step: 7,
        labels: [],
        camera: CAM.RUN,
        move: 'cut',
        narration: 'Two circles. One sphere. No front.',
      },
      { step: 7, labels: [], camera: CAM.RUN_LOW, move: 'cut', orbit: 8, seconds: 1.5 },
    ],
  },
};
