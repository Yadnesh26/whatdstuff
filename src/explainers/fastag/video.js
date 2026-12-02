// Editorial layer for video export. Short only (user request, 2026-11-29):
// captions on (verbatim rail + title card), Follow overlay on (user asked for
// it), no end card (not asked), no sfx (not asked; can be added later without
// re-voicing).
//
// VOICE: Fish Audio "Ethan" (official Fish voice 536d3a5e000945adb7038665781a4aca),
// the channel's pick while ElevenLabs is out of quota. render.mjs cannot pick
// the Fish engine, so the take is made by hand and the cache hash stamped:
//   node scripts/make-narration.mjs fastag --format short --engine fish \
//     --voice 536d3a5e000945adb7038665781a4aca --speed 1.0
//   (stamp renders/fastag/audio/short-narration.hash = sha1 of
//    JSON.stringify({ text: shots' narration joined by ' ', voice: null, speed: 1 }))
//   node scripts/render.mjs fastag --skip-narration --port 5174
//   node scripts/add-follow-overlay.mjs renders/fastag/short-final.mp4 --force
//
// Angle (story.js): the sticker has no battery and no money; it is a mirror,
// and the barrier never asks your bank. Loop: planted in line 2 ("before your
// bank even knew you were there"), closed by the button "Your bank hears about
// it after you've gone." over cars leaving the gantry, which hands the replay
// back to the hook. Stat (60 reads in a third of a second) isolated on its own
// hard cut over the read comb.
//
// steps: 0 lane · 1 inside (tag) · 2 power · 3 reply · 4 list · 5 bank · 6 free-flow
// Each step's loop starts at phase 0 on first activation (shot 0 also gets the
// exporter's 2 s warm-up); per-shot `speed` puts events on their words:
//   step 1 at 0.5 so the layers are open through "Peel it apart" and don't
//   re-seal before the line ends; step 2 at 0.9 so the chip stays lit through
//   "whole power supply"; step 4 at 0.75 so the scan lands on "a list it keeps
//   on site" and the arm rises as the next line opens; step 5 at 1.15 so the
//   debit flash lands on the issuer cut; the stat at 0.4 (slow-mo) so a car
//   crosses the comb on "sixty times" (solved against short-words.json).
// In-scene callouts hidden on every shot (`labels: []`): the 9:16 crop cuts
// right-anchored pills (the default for shorts). Cameras authored for
// 1080x1920 / 42° with a projection solve (dolly: 1 = used literally).
const CAM = {
  HOOK: { position: [3.97, 2.78, -19.93], target: [-0.9, 2.2, -2.39] },
  LANE_SIDE: { position: [0.9, 3.4, 1.5], target: [0.0, 1.2, -20.0] }, // behind the car: it rolls out through the raised arm and away
  TAG: { position: [0.9, 2.2, -7.0], target: [-1.24, 1.85, 4.77] },
  INSERT: { position: [0.9, 3.05, -1.53], target: [-2.19, 2.46, 3.58] },
  CHIP: { position: [0.09, 2.94, -0.19], target: [-2.19, 2.5, 3.58] },
  POWER_WIDE: { position: [0.7, 3.3, -8.6], target: [-0.9, 3.0, 4.6] },
  POWER_INSERT: { position: [0.14, 3.3, -4.93], target: [-1.68, 1.38, 4.54] },
  GRID: { position: [0.11, 2.72, -0.21], target: [-2.18, 2.28, 3.56] },
  DISPLAY: { position: [4.52, 2.41, 0.93], target: [2.63, 2.09, -2.98] },
  ARM: { position: [5.2, 3.0, 2.0], target: [0.9, 2.5, -9.6] },
  BANK: { position: [4.0, 3.5, -1.0], target: [8.5, 1.0, -14.0] }, // along the chain: booth, then the four racks receding
  ISSUER: { position: [14.6, 2.6, -16.4], target: [10.4, 1.3, -20.0] },
  FREE: { position: [6.0, 7.0, 24.0], target: [-1.75, 2.0, 3.0] },
  COMB: { position: [5.22, 4.44, 23.81], target: [-2.12, -0.74, 6.53] },
  ANPR: { position: [1.8, 2.94, -4.87], target: [-1.43, -1.15, 11.27] },
  LEAVING: { position: [4.28, 7.01, 17.65], target: [-3.46, 0.13, -13.32] },
};

const S = (step, camera, extra = {}) => ({ step, labels: [], camera, dolly: 1, ...extra });

export default {
  titleCard: 'FASTAG',

  hook: 'This sticker just paid your toll, and it has no battery.',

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
      title: 'Your FASTag has no battery and no money in it. So how does it pay?',
      hashtags: ['#fastag', '#toll', '#rfid', '#howitworks', '#3danimation'],
    },
  },

  short: {
    shots: [
      // 1 · hook: the arm lifts as the car rolls in
      S(0, CAM.HOOK, { narration: 'This sticker just paid your toll, and it has no battery.' }),

      // 2 · stakes + the planted loop
      S(0, CAM.LANE_SIDE, {
        move: 'cut',
        speed: 0.5, // the car crawls out through the raised arm for the whole line
        narration: 'There’s no money in it either. The barrier lifted before your bank even knew you were there.',
      }),

      // 3 · the question, over the car's windshield and the sealed tag
      S(1, CAM.TAG, { move: 'cut', speed: 0.5, narration: 'So how does a sticker with no power pay for anything?' }),

      // 4 · the reveal: layers open
      S(1, CAM.INSERT, {
        move: 'cut',
        speed: 0.5,
        narration: 'Peel it apart and there’s a flat aluminium antenna, folded back and forth, with a chip the size of a grain of sand.',
      }),
      S(1, CAM.CHIP, { move: 'cut', speed: 0.5, push: 0.92, seconds: 2.2 }),

      // 5 · power from the beam
      S(2, CAM.POWER_WIDE, { move: 'cut', speed: 0.9, narration: 'But the reader on the gantry pours out a steady radio wave.' }),
      S(2, CAM.POWER_INSERT, {
        move: 'cut',
        speed: 0.9,
        narration: 'The antenna catches a tiny sliver of it, and that sliver is the chip’s whole power supply.',
      }),
      S(2, CAM.CHIP, { move: 'cut', speed: 0.9, push: 0.94, seconds: 1.8 }),

      // 6 · re-hook: the mirror
      S(3, CAM.CHIP, { move: 'cut', narration: 'Here’s the clever part. The chip still can’t transmit, so it flickers instead.' }),
      S(3, CAM.POWER_WIDE, {
        move: 'cut',
        narration: 'It switches its antenna between soaking up the wave and bouncing it back,',
      }),
      S(3, CAM.GRID, {
        move: 'cut',
        narration: 'and the reader watches its own reflection blink out a ninety-six bit ID.',
      }),

      // 7 · the list check, then the arm
      S(4, CAM.DISPLAY, {
        move: 'cut',
        speed: 0.75,
        narration: 'Therefore the barrier only checks that ID against a list it keeps on site.',
      }),
      S(4, CAM.ARM, {
        move: 'cut',
        speed: 0.75,
        narration: 'If the tag isn’t blacklisted or out of money, the arm lifts.',
      }),

      // 8 · the money moves later
      S(5, CAM.BANK, {
        move: 'cut',
        speed: 1.15,
        narration: 'But no money has moved yet. That happens minutes later, when the plaza’s bank asks yours for it through NPCI.',
      }),
      S(5, CAM.ISSUER, { move: 'cut', speed: 1.15, push: 0.93, seconds: 1.4 }),

      // 9 · free flow
      S(6, CAM.FREE, {
        move: 'cut',
        narration: 'So the barrier is basically a formality. On India’s new barrier-free gantries, a car at sixty kilometres an hour spends a third of a second in the beam.',
      }),

      // 10 · the stat, hard cut onto the read comb
      S(6, CAM.COMB, { move: 'cut', speed: 0.4, narration: 'That’s long enough to read the tag sixty times.' }),

      // 11 · so-what
      S(6, CAM.ANPR, {
        move: 'cut',
        narration: 'A camera grabs your number plate as backup, and you never touch the brakes.',
      }),

      // 12 · button: closes the loop, hands the replay back to the hook
      S(6, CAM.LEAVING, { move: 'cut', narration: 'Your bank hears about it after you’ve gone.' }),
      S(6, CAM.LEAVING, { push: 0.94, seconds: 1.2 }),
    ],
  },
};
