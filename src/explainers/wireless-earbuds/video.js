// Editorial layer for video export. Short only (user request, 2026-11-04):
// captions on (verbatim rail), Follow overlay on, no end card, no sfx.
//
// Angle from story.js: the earbud's speaker barely moves because the sealed
// ear canal finishes the speaker. Loop planted in shot 1 ("half the speaker
// is your own ear"), closed in the button ("Your ear does the rest"), and the
// button hands back into the hook on replay. Stat isolated on a hard cut:
// about one micrometre of dome travel (our sealed-cavity calculation, checked
// by the reviewer: 100 dB in ~2 cm3 with ~5e-5 m2 of dome -> ~0.8 um).
//
// steps: 0 overview · 1 inside · 2 radio · 3 driver · 4 seal · 5 anc
//        6 case · 7 finale
// 3D callouts hidden on the short (they crop in 9:16, and several hang off
// empty anchors the auto-framer cannot see). Portrait cameras are authored
// with a 1080x1920 / 42° projection probe.
const CAM = {
  HERO: { position: [5.57, 4.93, 9.27], target: [0.54, 0.81, 0.13] },
  BUD_CLOSE: { position: [5.48, 2.09, 2.51], target: [1.38, 0.86, 0.25] },
  INSIDE: { position: [4.16, 1.98, 4.03], target: [1.37, 0.87, 0.31] },
  INSIDE_HEAD: { position: [3.75, 2.19, 3.44], target: [1.43, 1.26, 0.35] },
  INSIDE_STEM: { position: [2.3, 1.71, 3.79], target: [1.26, 1.02, 0.31] },
  RADIO: { position: [1.97, 4.13, 5.94], target: [1.15, 0.82, 0.43] },
  RADIO_MACRO: { position: [1.61, 1.65, 2.77], target: [1.24, 0.8, 0.34] },
  DRIVER: { position: [3.09, 2.83, 6.09], target: [1.7, 1.15, 0.5] },
  DRIVER_MACRO: { position: [2.9, 2.56, 3.39], target: [2.2, 1.87, 0.61] },
  SEAL: { position: [6.68, 2.76, 2.99], target: [2.2, 0.88, 0.4] },
  SEAL_MACRO: { position: [2.82, 2.35, 3.3], target: [1.96, 1.49, 0.44] },
  ANC: { position: [6.67, 3.43, 6.35], target: [1.69, 0.77, 0.38] },
  ANC_CANAL: { position: [3.49, 2.38, 3.37], target: [2.46, 1.5, 0.44] },
  FINALE: { position: [1.93, 6.12, 10.66], target: [0.37, 0.91, 0.24] },
};

export default {
  hook: 'Your earbud’s speaker moves about a hundredth of a hair’s width.',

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
      title: 'Your earbud’s speaker barely moves. Here’s why it still sounds huge',
      hashtags: ['#earbuds', '#airpods', '#howitworks', '#3danimation', '#tech'],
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
          'Your earbud’s speaker moves about a hundredth of a hair’s width. Even a loud bass note needs no more, because half the speaker is your own ear.',
      },
      { step: 0, labels: [], camera: CAM.BUD_CLOSE, move: 'cut', push: 0.92, seconds: 2.5 },
      { step: 0, labels: [], camera: CAM.HERO, move: 'cut', orbit: 10, seconds: 2 },

      // 2 · the question: what is in five grams
      {
        step: 1,
        labels: [],
        camera: CAM.INSIDE,
        move: 'cut',
        narration:
          'So what’s packed into five grams? The round head holds a coin cell battery and the speaker. The stem holds the chip and the antenna.',
      },
      { step: 1, labels: [], camera: CAM.INSIDE_HEAD, move: 'cut', push: 0.93, seconds: 2.5 },
      { step: 1, labels: [], camera: CAM.INSIDE_STEM, move: 'cut', seconds: 2.5 },

      // 3 · radio in
      {
        step: 2,
        labels: [],
        camera: CAM.RADIO,
        move: 'cut',
        narration:
          'But first the music has to get in. It arrives over Bluetooth, hopping between 79 radio channels 1,600 times a second. The antenna catches it, and the chip rebuilds the sound.',
      },
      { step: 2, labels: [], camera: CAM.RADIO_MACRO, move: 'cut', push: 0.92, seconds: 3 },
      { step: 2, labels: [], camera: CAM.RADIO, move: 'cut', orbit: -10, seconds: 2.5 },

      // 4 · coil in a magnet
      {
        step: 3,
        labels: [],
        camera: CAM.DRIVER,
        move: 'cut',
        narration:
          'So the chip pushes current through a copper coil inside a magnet. One way, the coil shoves out. The other way, it pulls back. A thin dome rides on the coil and pushes the air.',
      },
      { step: 3, labels: [], camera: CAM.DRIVER_MACRO, move: 'cut', push: 0.92, seconds: 3 },
      { step: 3, labels: [], camera: CAM.DRIVER_MACRO, orbit: 12, seconds: 3 },

      // 5 · re-hook: the seal
      {
        step: 4,
        labels: [],
        camera: CAM.SEAL,
        move: 'cut',
        narration:
          'Here’s the part that gets me. A normal speaker has to shove a whole room of air. The silicone tip seals your ear canal, so this dome only squeezes a tiny trapped pocket.',
      },
      { step: 4, labels: [], camera: CAM.SEAL, orbit: 10, seconds: 3 },
      { step: 4, labels: [], camera: CAM.SEAL, move: 'cut', push: 0.94, seconds: 2.5 },

      // 6 · the stat, isolated on a hard cut
      {
        step: 4,
        labels: [],
        camera: CAM.SEAL_MACRO,
        move: 'cut',
        narration: 'That takes about one micrometre of travel. A thousandth of a millimetre.',
      },
      { step: 4, labels: [], camera: CAM.SEAL_MACRO, push: 0.9, seconds: 1.5 },

      // 7 · so-what: noise cancelling rides on the seal
      {
        step: 5,
        labels: [],
        camera: CAM.ANC,
        move: 'cut',
        narration:
          'That seal is also why noise cancelling works. A mic outside hears the bus. The speaker plays that sound flipped upside down, and the two mostly cancel out.',
      },
      { step: 5, labels: [], camera: CAM.ANC_CANAL, move: 'cut', push: 0.93, seconds: 3 },
      { step: 5, labels: [], camera: CAM.ANC, move: 'cut', orbit: -10, seconds: 2.5 },

      // 8 · button closes the loop and hands back to the hook
      {
        step: 7,
        labels: [],
        camera: CAM.FINALE,
        move: 'cut',
        narration: 'The speaker barely moves. Your ear does the rest.',
      },
      { step: 7, labels: [], camera: CAM.HERO, move: 'cut', orbit: 8, seconds: 2 },
    ],
  },
};
