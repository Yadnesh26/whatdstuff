// Editorial layer for video export. Short only (user request, 2026-10-28):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Angle from story.js: the ECG never hears the heart, it reads a battery's
// voltage leaking through salt water, and a lead is an angle, not a wire.
// Loop planted in shot 1 ("twelve views ... from just ten stickers"), closed
// in the button ("Ten stickers. Twelve angles. One battery."), which hands
// back into the hook on replay. Stat isolated on a hard cut back to the
// battery step: about a thousandth of a volt at the skin.
//
// steps: 0 overview · 1 battery (5x slow) · 2 electrode · 3 leads · 4 noise
//        5 inside · 6 paper · 7 finale
// 3D callouts hidden on the short (they crop in 9:16). Framing is solved from
// `frame` targets whose callouts hang off real geometry (pads, traces, chips,
// the field plane) — never the triangle-side anchors, which are empty.
// Portrait cameras (1080x1920, 42°) authored with a projection probe where
// the solver can't do better: the whole scene side-on so the cart tucks in
// behind the tank, the electrode macro (skin slab runs past the frame edges
// on purpose), and a heart macro.
const CAM = {
  HERO: { position: [4.1, 2.5, 2.2], target: [-0.1, 1.55, 0.0] },
  INSERT: { position: [1.1, 3.6, 2.5], target: [1.12, 3.22, 0.1] },
  HEART: { position: [1.22, 2.12, 1.45], target: [1.11, 2.0, 0.0] },
};

export default {
  hook: 'An ECG never listens to your heart.',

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
      title: 'How an ECG reads your heart without ever hearing it',
      hashtags: ['#ecg', '#heart', '#howitworks', '#3danimation', '#medicine'],
    },
  },

  short: {
    shots: [
      // 1 · hook + planted loop
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        frame: ['ECG cart', 'Salt water: the body'],
        narration:
          'An ECG never listens to your heart. It reads a voltage leaking through your skin, and it gets twelve views of your heart from just ten stickers.',
      },
      { step: 0, labels: [], frame: ['ECG cart'], fill: 0.75, move: 'cut', seconds: 2.5 },
      { step: 0, labels: [], frame: ['Salt water: the body'], fill: 0.78, move: 'cut', orbit: 8, seconds: 2.5 },

      // 2 · the question
      {
        step: 0,
        labels: [],
        frame: ['Electrode'],
        fill: 0.45,
        move: 'cut',
        narration: 'So what is it actually reading?',
      },

      // 3 · the heart is a battery
      {
        step: 1,
        labels: [],
        frame: ['Field through salt water'],
        fill: 0.78,
        move: 'cut',
        narration:
          'Your heart is a battery that flips. Each beat, a wave of charge makes one side positive and the other negative. And you are mostly salt water, so that field spreads right out to your skin.',
      },
      { step: 1, labels: [], camera: CAM.HEART, frame: ['Heart: a flipping battery'], move: 'cut', push: 0.93, seconds: 3 },
      { step: 1, labels: [], frame: ['Field through salt water'], move: 'cut', orbit: -12, seconds: 3 },

      // 4 · the sticker swaps ions for electrons
      {
        step: 2,
        labels: [],
        camera: CAM.INSERT, frame: ['Ag/AgCl snap'],
        move: 'cut',
        narration:
          'But a wire cannot read salt water. Your body moves current with ions. A wire uses electrons. The sticker has a silver snap sitting in salty gel, and it trades one for the other.',
      },
      { step: 2, labels: [], camera: CAM.INSERT, frame: ['Ag/AgCl snap'], move: 'cut', orbit: -10, seconds: 3 },
      { step: 2, labels: [], camera: CAM.INSERT, frame: ['Ag/AgCl snap'], move: 'cut', orbit: 12, seconds: 2.5 },

      // 5 · re-hook: a lead is an angle
      {
        step: 3,
        labels: [],
        frame: ['RA', 'LA', 'LL'],
        move: 'cut',
        narration:
          'Here’s the clever part. The machine never reads one sticker on its own. It subtracts one from another, so each pair sees the same battery from a different angle.',
      },
      { step: 3, labels: [], frame: ['I', 'II', 'III'], move: 'cut', seconds: 3 },
      { step: 3, labels: [], frame: ['RA', 'LA', 'LL'], move: 'cut', orbit: -10, seconds: 2.5 },

      // 6 · therefore the hum cancels
      {
        step: 4,
        labels: [],
        frame: ['RA input: hum + heart', 'LA input: same hum', 'Difference: heart only'],
        move: 'cut',
        narration:
          'Therefore the hum disappears. Your house wiring buzzes through your whole body, way louder than your heart. But it hits every sticker the same, so subtracting cancels it out.',
      },
      { step: 4, labels: [], frame: ['Right-leg drive'], fill: 0.4, move: 'cut', seconds: 2.5 },
      { step: 4, labels: [], frame: ['Difference: heart only'], move: 'cut', push: 0.92, seconds: 3 },

      // 7 · the stat, isolated on a hard cut
      {
        step: 1,
        labels: [],
        frame: ['About 1 mV at the skin'],
        fill: 0.45,
        move: 'cut',
        narration: 'Your heartbeat reaches the skin at about one thousandth of a volt.',
      },
      { step: 1, labels: [], frame: ['About 1 mV at the skin'], fill: 0.45, push: 0.9, seconds: 1.5 },

      // 8 · so-what: the paper is a ruler
      {
        step: 6,
        labels: [],
        move: 'cut',
        narration:
          'So the paper becomes a ruler. It moves twenty five millimetres a second, and a doctor reads your rhythm by counting boxes.',
      },
      { step: 6, labels: [], move: 'cut', orbit: -10, seconds: 3 },

      // 9 · button closes the loop and hands back to the hook
      {
        step: 7,
        labels: [],
        camera: CAM.HERO,
        frame: ['ECG cart', 'Salt water: the body'],
        move: 'cut',
        narration: 'Ten stickers. Twelve angles. One battery.',
      },
      { step: 7, labels: [], frame: ['Salt water: the body'], fill: 0.78, move: 'cut', orbit: 6, seconds: 2 },
    ],
  },
};
