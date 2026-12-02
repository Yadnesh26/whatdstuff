// Editorial layer for video export. Short only (user request, 2026-11-17):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Angle from story.js: the privacy screen is not a film, it is half the
// pixels sunk in tiny black wells. Loop planted in shot 1 ("there's no film on
// the glass"), closed in the button ("No film. Just half the pixels, aimed
// only at you."), which hands straight back into the hook on replay. Stat
// isolated on a hard cut to a camera sitting AT 45 degrees, so the viewer sees
// the near-black screen the number describes.
//
// steps: 0 overview · 1 pixels · 2 wide · 3 narrow · 4 switch · 5 measure
//        6 partial · 7 finale
// Loop sync (a step's loop opens at phase 0 when first shown): shot 2's line
// rides heroLoop (privacy-off turn at ~2-3.5 s, privacy-on blackout at
// ~5-6.5 s); the partial line rides partialLoop (banner drops at ~1 s, phone
// turns away at ~4 s). The measure step runs at 0.6x so the meter reaches 45°
// as the number is said.
// 3D callouts hidden on the short (they crop in 9:16, and these anchors are
// bare points, so the auto-framer has no subject): every shot carries an
// authored camera from a 1080x1920 / 42° solve.
const CAM = {
  PH_FRONT: { position: [1.4, 2.21, 5.55], target: [-0.05, 1.26, -0.24] },
  PH_SIDE: { position: [5.4, 1.93, 3.04], target: [0.04, 1.26, -0.31] },
  PH_LOW: { position: [-2.08, 1.52, 4.98], target: [0.04, 1.33, -0.28] },
  PH_TOP: { position: [0.47, 2.3, 3.02], target: [0.01, 1.95, -0.27] },
  METER_HEAD: { position: [4.02, 2.27, 3.84], target: [0.25, 1.33, 0.07] },
  METER_WIDE: { position: [-2.87, 3.04, 6.28], target: [0.36, 1.07, 0.2] },
  MACRO_TOP: { position: [3.59, 6.18, 6.65], target: [0.17, 0.5, 0.23] },
  MACRO_CUT: { position: [0.64, 1.4, 4.88], target: [0.26, 0.48, 0.57] },
  FAN_WIDE: { position: [4.84, 3.1, 7.56], target: [0.16, 0.57, 0.08] },
  FAN_CLOSE: { position: [1.16, 1.59, 5.1], target: [0.76, 0.95, 0.59] },
  CONE: { position: [1.12, 2.49, 5.37], target: [0.27, 0.9, 0.53] },
  WELL: { position: [0.35, 1, 2.43], target: [0.25, 0.77, 0.6] },
  SWITCH: { position: [-4.69, 4.37, 7.33], target: [-0.19, 0.59, 0.14] },
  FINALE: { position: [-2.58, 2.58, 5.08], target: [0, 1.22, -0.22] },
};

export default {
  hook: 'This phone screen goes black for anyone sitting beside you.',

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
      title: 'How a phone screen hides itself from the person next to you',
      hashtags: ['#privacydisplay', '#galaxys26ultra', '#oled', '#howitworks', '#3danimation'],
    },
  },

  short: {
    // cameras are authored for 9:16 already; without this the exporter adds its
    // default portrait dolly-out on top of them
    dolly: 1,
    shots: [
      // 1 · hook + planted loop. heroLoop at 1.5x: the ~2 s warm-up leaves it
      //     near phase 0.3, so privacy switches on and the phone turns away
      //     dark (~0.56) as "goes black" is said, then swings back head-on
      //     bright (~0.84) under "you still see every word"
      {
        step: 0,
        labels: [],
        camera: CAM.PH_FRONT,
        speed: 1.5,
        narration:
          'This phone screen goes black for anyone sitting beside you. You still see every word, and there’s no film on the glass.',
      },
      // near-freeze: holds heroLoop at ~0.25 (turned away, privacy off) so the
      // next line opens on that pose (measured on the smoke render's frames)
      { step: 0, labels: [], camera: CAM.PH_LOW, move: 'cut', push: 0.94, speed: 0.05, seconds: 2 },

      // 2 · stakes at 0.56x: privacy off, turned, bright under "privacy off";
      //     the switch flips near "flip one switch"; turned away black under
      //     "a black screen"
      {
        step: 0,
        labels: [],
        camera: CAM.PH_TOP,
        move: 'cut',
        speed: 0.56,
        narration:
          'With privacy off, your neighbour can read your messages. Flip one switch, and all they get is a black screen.',
      },
      { step: 0, labels: [], camera: CAM.PH_FRONT, move: 'cut', orbit: -8, speed: 0.56, seconds: 3 },

      // 3 · the question, then the reveal: two kinds of pixel
      {
        step: 1,
        labels: [],
        camera: CAM.MACRO_TOP,
        move: 'cut',
        narration: 'So how does a screen pick who sees it? Zoom into the pixels, and there are two kinds.',
      },
      { step: 1, labels: [], camera: CAM.MACRO_CUT, move: 'cut', push: 0.92, seconds: 2.5 },

      // 4 · wide pixels spray light everywhere
      {
        step: 2,
        labels: [],
        camera: CAM.FAN_WIDE,
        move: 'cut',
        narration:
          'Normal ones spray light in every direction. That’s every phone screen, and it’s why your neighbour can read yours.',
      },
      { step: 2, labels: [], camera: CAM.FAN_CLOSE, move: 'cut', push: 0.92, seconds: 2.5 },

      // 5 · BUT: the narrow pixel in its well
      {
        step: 3,
        labels: [],
        camera: CAM.CONE,
        move: 'cut',
        narration:
          'But the second kind sits at the bottom of a tiny black well. Light leaving at an angle hits the walls and is absorbed. Only straight light gets out.',
      },
      { step: 3, labels: [], camera: CAM.WELL, move: 'cut', push: 0.93, seconds: 3 },
      { step: 3, labels: [], camera: CAM.CONE, move: 'cut', orbit: 10, seconds: 2 },

      // 6 · SO: privacy mode is just which pixels light
      {
        step: 4,
        labels: [],
        camera: CAM.SWITCH,
        move: 'cut',
        narration: 'So privacy mode just dims the normal pixels and lets the well pixels carry the picture.',
      },
      { step: 4, labels: [], camera: CAM.SWITCH, orbit: 10, seconds: 2 },

      // 7 · the stat, isolated: a hard cut to a camera sitting at 45 degrees
      {
        step: 5,
        labels: [],
        camera: CAM.METER_HEAD,
        move: 'cut',
        speed: 0.6,
        narration: 'From the side, that picture almost vanishes. At 45 degrees, testers measured just 3.5% of the light.',
      },

      // 8 · so-what: partial mode hides only the pop-up
      {
        step: 6,
        labels: [],
        camera: CAM.PH_TOP,
        move: 'cut',
        narration: 'It can even pick what to hide. A bank code pops up, and from the side, only that pop-up goes dark.',
      },
      { step: 6, labels: [], camera: CAM.PH_TOP, push: 0.94, seconds: 2.5 },

      // 9 · button closes the loop and hands back to the hook
      {
        step: 7,
        labels: [],
        camera: CAM.FINALE,
        move: 'cut',
        // a slow drift (~50° over the beat): the screen faces this camera,
        // bright, under "aimed only at you"
        speed: 0.15,
        narration: 'No film. Just half the pixels, aimed only at you.',
      },
      // last cut is ~60° off-axis: the screen is black, which is exactly the
      // hook's opening frame when the short loops
      { step: 7, labels: [], camera: CAM.PH_FRONT, move: 'cut', orbit: 8, speed: 0.15, seconds: 1.5 },
    ],
  },
};
