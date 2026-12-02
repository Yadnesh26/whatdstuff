// Editorial layer for video export. Short only (user request, 2026-11-21):
// captions on (verbatim rail + title card), Follow overlay on, no end card (not
// asked), no sfx (not asked — can be added later without re-voicing).
//
// HOOK TRUTH: the user's hook format was "Voyager 1 still sends data to us from
// X". Since 14 Nov 2026 NASA receives only Voyager 1's carrier (no science or
// engineering data; still unresolved on 21 Nov), so the hook says "signal", and
// line 11 says the data has gone quiet. If NASA restores the data, "data" becomes
// true again — re-voice, don't patch captions.
//
// VOICE: Fish Audio "Ethan" (official Fish voice 536d3a5e000945adb7038665781a4aca),
// the user's pick for the last two shorts while ElevenLabs was out of quota.
// render.mjs cannot pick the Fish engine, so the take is made by hand and the
// cache hash stamped (see memory: fish-voice-export):
//   node scripts/make-narration.mjs voyager-1 --format short --engine fish \
//     --voice 536d3a5e000945adb7038665781a4aca --speed 1.0
//   (stamp renders/voyager-1/audio/short-narration.hash = sha1 of
//    JSON.stringify({ text: shots' narration joined by ' ', voice: null, speed: 1 }))
//   node scripts/render.mjs voyager-1 --skip-narration --port 5174
//   node scripts/add-follow-overlay.mjs renders/voyager-1/short-final.mp4 --force
//
// Angle (story.js): the farthest machine we ever built talks home on 22 W, and
// everything it says reaches us a day late. Loop: planted in line 2 ("reaches
// us a full day late"), closed by the button "Still calling home. Just a day
// late." over the opening wide, so the replay lands on the hook. Stat (less than
// a billionth of a billionth of a watt arrives) isolated on its own hard cut.
//
// steps: 0 probe · 1 power (RTG cut) · 2 aim · 3 beam · 4 strip (one way)
//        5 DSN dish · 6 strip (round trip)
// In-scene callouts hidden on every shot (`labels: []`): right-anchored pills
// get cut by the 9:16 crop (the default for shorts since the dishwasher short).
// Cameras are authored for 1080x1920 / 42° (solved numerically with a projection
// probe; this explainer's callouts hang off empty anchors, so the auto-framer
// would be blind with labels hidden).
const CAM = {
  HERO: { position: [0.86, 3.4, 8.31], target: [1.38, 1.49, -0.75] },
  DISH_CLOSE: { position: [0.06, 2.81, 5.09], target: [0.39, 1.56, -0.83] },
  FROM_EARTH: { position: [6.33, 2.5, -3.11], target: [0.34, 1.68, -0.05] }, // reverse angle: behind Earth, dish facing us
  LOW: { position: [1.88, 0.3, 4.48], target: [0.19, 1.68, -0.27] },
  RTG: { position: [2.27, 2.57, 0.44], target: [0.38, 1.92, 0.97] },
  RTG_CUT: { position: [1.24, 2.28, 1], target: [0.42, 2, 1.23] },
  AIM: { position: [0.06, 2.81, 5.09], target: [0.39, 1.56, -0.83] },
  AIM_EARTH: { position: [2.1, 2.59, 0.64], target: [3.12, 2.3, -1.55] },
  BEAM: { position: [0.89, 3.37, 8.11], target: [1.38, 1.49, -0.76] },
  BEAM_END: { position: [2.3, 2.57, 0.34], target: [3.25, 2.28, -1.82] },
  STRIP: { position: [-5.79, 1.19, 0.69], target: [0.56, -0.27, -0.63] }, // from the Sun end, receding up the frame
  DSN: { position: [4.05, 4.59, 9.57], target: [-0.27, 1.53, 0.28] },
  DSN_DISH: { position: [2.89, 4.04, 8.08], target: [-0.66, 1.53, 0.46] },
  TRIP: { position: [7.51, 1.9, 2.41], target: [-0.43, -0.27, -0.66] }, // front-right, Voyager end nearest
};

export default {
  // the derived title (HOW VOYAGER 1 STILL TALKS TO EARTH) overflows the 9:16 frame
  titleCard: 'VOYAGER 1',

  hook: 'Did you know Voyager 1 is still sending us a signal from twenty five point nine billion kilometres away?',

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
      title: 'Voyager 1 is one light-day away and still calling home (how it talks to Earth)',
      hashtags: ['#voyager1', '#nasa', '#space', '#howitworks', '#3danimation'],
    },
  },

  short: {
    // cameras are authored for 9:16 already; without this the exporter adds
    // its default portrait dolly-out on top of them
    dolly: 1,
    shots: [
      // 1 · hook (the loop's landing point on replay)
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        narration:
          'Did you know Voyager 1 is still sending us a signal from twenty five point nine billion kilometres away? It just became the first thing humans ever built to reach one full light-day from home.',
      },
      { step: 0, labels: [], camera: CAM.DISH_CLOSE, move: 'cut', push: 0.93, seconds: 2.4 },

      // 2 · stakes + the planted loop
      {
        step: 0,
        labels: [],
        camera: CAM.FROM_EARTH,
        move: 'cut',
        orbit: 8,
        narration: 'Its radio runs on about twenty two watts. Less than a fridge bulb. And everything it says reaches us a full day late.',
      },

      // 3 · the question
      {
        step: 0,
        labels: [],
        camera: CAM.LOW,
        move: 'cut',
        push: 0.93,
        narration: 'So how does a machine from 1977 with no sunlight still find us?',
      },

      // 4 · power
      {
        step: 1,
        labels: [],
        camera: CAM.RTG,
        move: 'cut',
        narration: 'Out here the Sun is just a bright star, too dim for solar panels. Voyager carries plutonium instead.',
      },
      {
        step: 1,
        labels: [],
        camera: CAM.RTG_CUT,
        move: 'cut',
        push: 0.93,
        narration: 'As it decays it stays hot, and thermocouples turn that heat straight into electricity.',
      },

      // 5 · aiming
      {
        step: 2,
        labels: [],
        camera: CAM.AIM,
        move: 'cut',
        narration: "But the dish is bolted on and can't swivel. So the whole spacecraft turns itself.",
      },
      {
        step: 2,
        labels: [],
        camera: CAM.AIM_EARTH,
        move: 'cut',
        narration: 'A sensor locks onto the Sun, and from this far out, Earth sits right beside it.',
      },
      {
        step: 2,
        labels: [],
        camera: CAM.AIM,
        move: 'cut',
        orbit: -8,
        narration: 'When it drifts, a tiny puff of gas nudges it back.',
      },

      // 6 · the beam
      {
        step: 3,
        labels: [],
        camera: CAM.BEAM,
        move: 'cut',
        narration: 'That dish squeezes its twenty two watts into a beam just half a degree wide.',
      },

      // 7 · re-hook: the beam is wider than the Earth–Sun gap (hard cut to the bars)
      {
        step: 3,
        labels: [],
        camera: CAM.BEAM_END,
        move: 'cut',
        push: 0.94,
        narration: "But here's the part that gets me. By the time it reaches us, that beam is wider than the gap between Earth and the Sun.",
      },

      // 8 · one light-day, to scale (sped up so the pulse crosses while it is said)
      {
        step: 4,
        labels: [],
        camera: CAM.STRIP,
        move: 'cut',
        speed: 1.3,
        narration: 'Even at the speed of light, it takes twenty hours to pass Neptune, and four more to reach Earth.',
      },

      // 9 · the 70 m dish
      {
        step: 5,
        labels: [],
        camera: CAM.DSN,
        move: 'cut',
        narration: 'We listen with seventy metre dishes whose receivers are chilled to a few degrees above absolute zero.',
      },

      // 10 · THE STAT — isolated, hard cut in on the dish
      {
        step: 5,
        labels: [],
        camera: CAM.DSN_DISH,
        move: 'cut',
        push: 0.9,
        narration: 'What arrives is less than a billionth of a billionth of a watt.',
      },

      // 11 · so-what: the live outage and the two-day loop
      {
        step: 6,
        labels: [],
        camera: CAM.TRIP,
        move: 'cut',
        narration: 'Right now its data has gone quiet, and only that bare signal gets through. Every fix engineers send takes two days to check.',
      },

      // 12 · button: back to the opening wide for the loop
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        move: 'cut',
        narration: 'Still calling home. Just a day late.',
      },
    ],
  },
};
