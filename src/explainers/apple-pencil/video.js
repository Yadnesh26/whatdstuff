// Editorial layer for video export. Short only (user request, 2026-10-19):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Angle from story.js: the Pencil transmits, the iPad listens, and the palm
// is ignored because it is silent. Loop planted in shot 1 ("only one of them
// is talking"), closed in the button ("The Pencil does all the talking"), and
// the button hands back into the hook on replay. Stat isolated on a hard cut:
// 240 reads a second, attributed to Apple (it is Apple's own figure). Pressure
// is said to be "radioed" rather than "sent over Bluetooth": Apple names
// Bluetooth as the link but never says which channel carries pressure.
//
// steps: 0 overview · 1 inside · 2 signal · 3 tilt · 4 press · 5 palm
//        6 barrel · 7 charge · 8 finale
// 3D callouts hidden on the short (they crop in 9:16, and several hang off
// empty anchors the auto-framer cannot see). Portrait cameras are authored
// with a 1080x1920 / 42° projection probe.
const CAM = {
  HERO: { position: [2.8,1.6,4.85], target: [0.13,0.82,-0.06] },
  HERO_HIGH: { position: [-1.54,3.71,4.84], target: [0.29,0.73,0.03] },
  WRITE: { position: [0.79, 2, 3.95], target: [-0.03, 0.36, 0.02] },
  TALL: { position: [-2.41,1.28,4.57], target: [0.62,0.92,0.29] },
  INSIDE: { position: [-2.17, 1.28, 3.56], target: [0.6, 0.97, 0.28] },
  INSIDE_TIP: { position: [-0.63, 0.77, 1.31], target: [0.23, 0.45, 0.13] },
  SIGNAL: { position: [0.63, 1.88, 2.12], target: [0.07, 0.38, -0.01] },
  SIGNAL_MACRO: { position: [0.44, 1.26, 1.5], target: [0.11, 0.3, 0.01] },
  TILT_SIDE: { position: [-1.11,0.79,2.03], target: [0.29,0.49,0.09] },
  TILT_SPOTS: { position: [-0.35, 1.65, 1.23], target: [0.15, 0.25, 0.08] },
  PRESS_MACRO: { position: [-0.31, 0.77, 1.73], target: [0.19, 0.41, 0.07] },
  PRESS_WIDE: { position: [0.22, 1.86, 4.06], target: [0.7, 0.42, -0.25] },
  PALM: { position: [0.44, 4.54, 4.5], target: [0.26, 0.32, 0.28] },
  HOVER: { position: [-0.21, 0.85, 1.81], target: [-0.53, 0.4, -0.11] },
};

export default {
  hook: 'Your iPad ignores the whole hand resting on it.',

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
      title: 'Why your iPad ignores your palm but not the Apple Pencil',
      hashtags: ['#applepencil', '#ipad', '#howitworks', '#3danimation', '#tech'],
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
          'Your iPad ignores the whole hand resting on it. Yet it finds this pencil tip to a fraction of a millimetre, because only one of them is talking.',
      },
      { step: 0, labels: [], camera: CAM.WRITE, move: 'cut', push: 0.92, seconds: 2.5 },
      { step: 0, labels: [], camera: CAM.TALL, move: 'cut', orbit: 10, seconds: 3 },

      // 2 · the question
      {
        step: 1,
        labels: [],
        camera: CAM.INSIDE,
        narration: 'So how does a stick with no ink tell the glass where it is?',
      },
      { step: 1, labels: [], camera: CAM.INSIDE_TIP, move: 'cut', push: 0.92, seconds: 2 },

      // 3 · the tip transmits
      {
        step: 2,
        labels: [],
        camera: CAM.SIGNAL,
        move: 'cut',
        narration:
          'It talks to it. The tip is a tiny transmitter, and under the glass the same wire grid that feels your finger just listens. The crossings closest to the nib hear it loudest.',
      },
      { step: 2, labels: [], camera: CAM.SIGNAL_MACRO, move: 'cut', push: 0.92, seconds: 3 },
      { step: 2, labels: [], camera: CAM.SIGNAL, move: 'cut', orbit: -12, seconds: 3 },

      // 4 · two spots give away the angle
      {
        step: 3,
        labels: [],
        camera: CAM.TILT_SIDE,
        move: 'cut',
        narration:
          'But it also knows your angle. A second electrode up the cone makes a second spot. Hold the pencil flatter and the spots drift apart. That gap is your tilt.',
      },
      { step: 3, labels: [], camera: CAM.TILT_SPOTS, move: 'cut', push: 0.93, seconds: 3.5 },
      { step: 3, labels: [], camera: CAM.TILT_SIDE, move: 'cut', orbit: 10, seconds: 3 },

      // 5 · re-hook: pressure never touches the screen
      {
        step: 4,
        labels: [],
        camera: CAM.PRESS_MACRO,
        move: 'cut',
        narration:
          'Here’s the part that gets me. The glass never feels how hard you press. The nib slides into the body against a spring, and the pencil radios how far it went.',
      },
      { step: 4, labels: [], camera: CAM.PRESS_MACRO, push: 0.9, seconds: 3 },
      { step: 4, labels: [], camera: CAM.PRESS_WIDE, move: 'cut', orbit: 8, seconds: 3 },

      // 6 · the stat, isolated on a hard cut
      {
        step: 2,
        labels: [],
        camera: CAM.SIGNAL_MACRO,
        move: 'cut',
        narration: 'Apple says the iPad reads the pencil 240 times a second.',
      },
      { step: 2, labels: [], camera: CAM.SIGNAL_MACRO, push: 0.9, seconds: 1.5 },

      // 7 · so-what: palm rejection
      {
        step: 5,
        labels: [],
        camera: CAM.HOVER,
        move: 'cut',
        narration:
          'So when your palm lands, the grid sees a big soft patch that sends nothing. The iPad already heard the pencil from 12 millimetres up, so it throws the patch away.',
      },
      { step: 5, labels: [], camera: CAM.PALM, move: 'cut', push: 0.93, seconds: 4 },
      { step: 5, labels: [], camera: CAM.PALM, orbit: -10, seconds: 3 },

      // 8 · button closes the loop and hands back to the hook
      {
        step: 8,
        labels: [],
        camera: CAM.HERO_HIGH,
        move: 'cut',
        narration: 'Your palm stays silent. The Pencil does all the talking.',
      },
      { step: 8, labels: [], camera: CAM.HERO, move: 'cut', orbit: 8, seconds: 2 },
    ],
  },
};
