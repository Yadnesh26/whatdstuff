// Editorial layer for video export. Short only (user request, 2026-12-01:
// "export short captioned follow overlay"): captions on (verbatim rail + title
// card), Follow overlay on (user asked for it), no end card (not asked), no
// sfx (not asked; can be added later without re-voicing).
//
// VOICE: Fish Audio "Ethan" (official Fish voice 536d3a5e000945adb7038665781a4aca),
// the channel's pick while ElevenLabs is out of quota. render.mjs cannot pick
// the Fish engine, so the take is made by hand and the cache hash stamped:
//   node scripts/make-narration.mjs digital-thermometer --format short --engine fish \
//     --voice 536d3a5e000945adb7038665781a4aca --speed 1.0
//   (stamp renders/digital-thermometer/audio/short-narration.hash = sha1 of
//    JSON.stringify({ text: shots' narration joined by ' ', voice: null, speed: 1 }))
//   node scripts/render.mjs digital-thermometer --skip-narration --port 5174
//   node scripts/add-follow-overlay.mjs renders/digital-thermometer/short-final.mp4 --force
//
// Angle (story.js): it never measures you directly; it races a bead in the tip
// against a resistor that matches it at exactly 37.00 °C, and the beep means
// "stopped climbing for 8 s". Loop: planted in line 2 (the race, "the winning
// margin becomes the number"), closed by the button "A tie at thirty-seven. A
// fever wins the race." over the solid thermometer, which hands the replay
// back to the hook. Stat (about four percent per degree) isolated on its own
// hard cut onto the bead.
//
// steps: 0 overview · 1 inside · 2 tip · 3 race · 4 curve · 5 beep · 6 finale
// In-scene callouts hidden on every shot (`labels: []`): the 9:16 crop cuts
// the pills (the default for shorts). Cameras authored for 1080x1920 / 42°
// with a projection solve (dolly: 1 = used literally).
const CAM = {
  HERO: { position: [-3.788, 2.892, 1.775], target: [-0.213, 0.13, 0.109] }, // diagonal down the stick, LCD reading 37.0
  LCD: { position: [-0.298, 1.446, 1.284], target: [-0.515, 0.397, 0.052] },
  TIP: { position: [0.461, 0.717, 0.957], target: [1.08, 0.268, 0.219] },
  INSIDE: { position: [-4.22, 4.119, 2.927], target: [-0.274, 0.077, 0.164] },
  BOARD: { position: [-0.031, 3.294, 2.671], target: [-0.482, 0.197, 0.112] },
  WIRES: { position: [2.35, 1.161, 0.696], target: [0.636, 0.218, 0.237] }, // end-on: board at the top, wires down to the cap
  TIP_INS: { position: [2.303, 2.058, 4.984], target: [1.088, 0.711, 0.109] },
  BEAD: { position: [2.097, 1.201, 0.986], target: [1.885, 0.966, 0.134] },
  BEAD_STAT: { position: [1.578, 1.378, 0.771], target: [1.871, 0.977, 0.142] },
  TIP_LEAVE: { position: [0.685, 2.452, 3.655], target: [1.299, 0.803, 0.173] }, // the cut tip above the real stick
  RACE: { position: [0.214, 1.907, 3.313], target: [0.214, 1.187, -0.076] },
  RACE_LANES: { position: [-0.545, 1.694, 1.389], target: [-0.336, 1.32, -0.097] }, // bead + reference lanes
  RACE_CAP: { position: [0.881, 1.718, 1.574], target: [0.587, 1.296, -0.094] }, // switch, capacitor, trip gauge
  BARS: { position: [0.165, 1.775, 2.845], target: [0.165, 1.047, -0.075] },
  CURVE: { position: [1.19, 1.92, 3.463], target: [0.682, 1.276, -0.151] },
  CURVE_GAP: { position: [0.808, 1.549, 1.837], target: [0.525, 1.191, -0.174] },
  BEEP: { position: [0.259, 2.617, 8.28], target: [0.259, 0.621, 0.275] }, // dish, rings, magnified screen, graph
  GRAPH: { position: [1.213, 1.977, 4.713], target: [0.764, 1.068, -0.426] },
  RINGS: { position: [0.28, 1.62, 5.1], target: [0.28, 0.45, 0.3] }, // rings + the magnified 38.9 + the dish
  FINALE: { position: [-4.086, 3.24, 3.442], target: [-0.185, 0.3, 0.169] },
};

const S = (step, camera, extra = {}) => ({ step, labels: [], camera, dolly: 1, ...extra });

export default {
  hook: 'Your thermometer never measures your temperature directly.',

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
      title: 'Your thermometer never measures you directly. It runs a race.',
      hashtags: ['#thermometer', '#howitworks', '#3danimation', '#electronics', '#fever'],
    },
  },

  short: {
    shots: [
      // 1 · hook: the whole thermometer, screen reading 37.0
      S(0, CAM.HERO, { narration: 'Your thermometer never measures your temperature directly.' }),

      // 2 · stakes + the planted loop: tease the race, the 37.00 twin, the screen
      S(3, CAM.RACE, {
        move: 'cut',
        narration:
          'It runs a race inside, against a tiny part frozen at exactly thirty-seven degrees, and the winning margin becomes the number on your screen.',
      }),
      S(3, CAM.RACE_LANES, { seconds: 3.2 }),
      S(0, CAM.LCD, { push: 0.94, seconds: 2.4 }),

      // 3 · the question, over the glinting steel tip
      S(0, CAM.TIP, { move: 'cut', push: 0.92, narration: 'So what is it racing, and why does it beep when it does?' }),

      // 4 · the reveal: almost nothing inside
      S(1, CAM.INSIDE, {
        move: 'cut',
        narration:
          'Crack it open and there’s almost nothing: one button cell, a chip under black epoxy, a beeper, and two hair-thin wires running down to the steel tip.',
      }),
      S(1, CAM.BOARD, { push: 0.94, seconds: 2.6 }),
      S(1, CAM.WIRES, { push: 0.94, seconds: 2.6 }),

      // 5 · the bead
      S(2, CAM.TIP_INS, {
        move: 'cut',
        narration:
          'Glued in that tip is a ceramic bead about a millimetre across. Warm it up and it frees more charge carriers, so current slips through more easily.',
      }),
      S(2, CAM.BEAD, { push: 0.93, seconds: 4.0 }),

      // 6 · the stat, hard cut to a new angle on the bead
      S(2, CAM.BEAD_STAT, { move: 'cut', narration: 'Every degree drops its resistance by about four percent.' }),

      // 7 · the race
      S(1, CAM.BOARD, {
        move: 'cut',
        narration:
          'But the chip can’t read resistance directly. So it fills one tiny capacitor over and over, first through the bead, then through a resistor that matches the bead at exactly thirty-seven.',
      }),
      S(3, CAM.RACE_CAP, { push: 0.94, seconds: 3.0 }),
      S(3, CAM.RACE_LANES, { orbit: 8, seconds: 4.4 }),
      S(3, CAM.BARS, {
        move: 'cut',
        narration: 'At thirty-seven, it’s a dead heat. At thirty-nine, the warm bead fills it about eight percent sooner.',
      }),
      S(3, CAM.RACE, { push: 0.94, seconds: 2.0 }),

      // 8 · re-hook: the curve
      S(4, CAM.CURVE, {
        move: 'cut',
        narration:
          'Here’s the sneaky part. The bead’s curve isn’t straight, and a straight-line guess would be seven tenths of a degree off. So the chip follows the real curve.',
      }),
      S(4, CAM.CURVE_GAP, { push: 0.94, seconds: 3.0 }),
      S(4, CAM.CURVE, { orbit: -8, seconds: 1.9 }),

      // 9 · the beep (speed 0.92 puts the beep on "beeps")
      S(5, CAM.BEEP, {
        move: 'cut',
        speed: 0.92,
        narration:
          'And the beep? The screen only ever shows the highest number so far. Once that number stands still for eight seconds, it beeps.',
      }),
      S(5, CAM.GRAPH, { speed: 0.92, push: 0.95, seconds: 2.4 }),
      S(5, CAM.RINGS, { speed: 0.92, seconds: 1.0 }),
      // the dip lifts out of the water at u≈0.63, right after the beep, so the
      // beep step would show the curve FALLING under "still creeping up": cut
      // to the tip cutaway instead, heat still soaking into the bead
      S(2, CAM.TIP_LEAVE, {
        move: 'cut',
        narration: 'But the bead can still be creeping up, which is why the manual says the reading may rise if you leave it in.',
      }),
      S(2, CAM.BEAD, { push: 0.93, seconds: 2.4 }),

      // 10 · button: closes the loop on the hook's own shot (screen at 37.0)
      S(6, CAM.FINALE, {
        move: 'cut',
        narration: 'So it never reads you directly. It times a race. A tie at thirty-seven. A fever wins the race.',
      }),
      S(0, CAM.HERO, { push: 0.95, seconds: 3.0 }),
    ],
  },
};
