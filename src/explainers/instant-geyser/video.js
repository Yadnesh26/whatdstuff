// Editorial layer for video export. Short only (user request, 2026-11-05):
// captions on (verbatim rail + title card), Follow overlay on, NO sfx (user
// asked for none — so no sfxLibrary and no shot cues), no end card (not asked).
//
// Angle (story.js): the "instant" geyser is not instant — it is a 3-litre tank
// that heats a batch ahead of you and hands out the hottest layer first.
// Loop: the hook "…isn't instant at all" is closed by the button "Not instant.
// Just three litres ahead of you.", which cuts back to the opening frame so the
// replay lands on the hook. Stat isolated on its own hard cut (element macro).
//
// steps: 0 sealed · 1 inside · 2 element · 3 plumbing · 4 not-instant (draw)
//        5 thermostat · 6 drip · 7 run (sealed)
// In-scene callouts are hidden on every shot (`labels: []`): right-anchored
// pills get cut by the 9:16 crop and are unreadable at phone size (decided on
// the dishwasher short; the default for shorts since).
// Cameras are authored for 1080x1920 / 42° (solved numerically, subject centred
// ~45% down: clear of the title card above and the caption rail below). Every
// revealed camera looks IN through the section wedge (|az| < ~30°).
// LOOP PHASE: step 4 (the draw cycle: boundary climbs for half a lap, sinks for
// the other half, 9 s) is first activated on the "So it heats a batch…" line,
// so its lap starts at phase 0 there: "Run the tap hard…" lands while the cold
// layer climbs and "Ease off…" while it sinks. The "Why not…" line before it
// sits on step 3 on purpose, so step 4's phase is not consumed early.
const CAM = {
  SEALED_WIDE: { position: [2.74, 2.63, 7.38], target: [0, 1.35, 0.6] },
  SEALED_LAMPS: { position: [0.57, 1.48, 3.67], target: [-0.01, 1.29, 0.94] },
  SEALED_LOW: { position: [1.6, 0.49, 3.6], target: [0.04, 0.84, 0.66] },
  INSIDE: { position: [0.53, 3.04, 5.99], target: [-0.04, 1.7, 0.63] },
  TANK: { position: [-0.42, 2.23, 3.72], target: [0.03, 1.66, 0.53] },
  ELEM: { position: [0.27, 1.83, 2.45], target: [-0.01, 1.62, 0.47] },
  ELEM_TOP: { position: [0, 2.81, 3.24], target: [0, 2.04, 0.54] },
  FLOW_LOW: { position: [0.66, 1.75, 2.46], target: [0.12, 1.33, 0.55] },
  FLOW_TOP: { position: [-0.53, 2.4, 2.33], target: [-0.14, 2.07, 0.5] },
  PLUMB_WIDE: { position: [0.29, 1.89, 4.75], target: [-0.01, 1.3, 0.52] },
  DRAW: { position: [0.31, 2.13, 3.75], target: [-0.02, 1.67, 0.52] },
  DRAW_CLOSE: { position: [-0.23, 2.26, 3.17], target: [-0.04, 1.89, 0.52] },
  // thermostat sits on the tank's flank (az 90°): view from slightly LEFT of it
  // so the sightline crosses the cover inside the cut (37-40°), not the shell
  THERMO: { position: [0.21, 1.92, 2.05], target: [0.43, 1.69, 0.47] },
  THERMO_CLOSE: { position: [0.33, 1.98, 1.5], target: [0.44, 1.87, 0.47] },
  LID: { position: [0.13, 2.4, 2.64], target: [-0.01, 2.1, 0.54] },
  VALVE: { position: [1, 0.87, 1.72], target: [0.27, 0.71, 0.46] },
  VALVE_DROP: { position: [0.74, 0.73, 1.37], target: [0.3, 0.69, 0.46] },
};

export default {
  hook: "That instant geyser on your bathroom wall isn't instant at all.",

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
      title: 'Your instant geyser is not instant (here is what is inside)',
      hashtags: ['#geyser', '#waterheater', '#howitworks', '#3danimation', '#science'],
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
        camera: CAM.SEALED_WIDE,
        narration: "That instant geyser on your bathroom wall isn't instant at all.",
      },
      { step: 0, labels: [], camera: CAM.SEALED_LAMPS, move: 'cut', push: 0.92, seconds: 1.6 },

      // 2 · the question
      {
        step: 0,
        labels: [],
        camera: CAM.SEALED_LOW,
        move: 'cut',
        orbit: 10,
        narration: 'Then how does the tap run hot in under a minute?',
      },

      // 3 · the tank
      {
        step: 1,
        labels: [],
        camera: CAM.INSIDE,
        move: 'cut',
        narration: "Pop the cover off and there's a steel tank holding just three litres.",
      },
      { step: 1, labels: [], camera: CAM.TANK, move: 'cut', orbit: 10, seconds: 1.8 },

      // 4 · the element
      {
        step: 2,
        labels: [],
        camera: CAM.ELEM,
        move: 'cut',
        push: 0.92,
        narration: 'Rising from its floor is a copper element that pulls three thousand watts.',
      },

      // 5 · hot rises
      {
        step: 2,
        labels: [],
        camera: CAM.ELEM_TOP,
        move: 'cut',
        rise: 0.06,
        narration: 'Water touching it warms up and gets lighter, so it rises. The hottest water ends up right under the lid.',
      },
      { step: 2, labels: [], camera: CAM.LID, move: 'cut', push: 0.94, seconds: 2 },

      // 6 · low in, top out
      {
        step: 3,
        labels: [],
        camera: CAM.FLOW_LOW,
        move: 'cut',
        narration:
          'Cold water comes in low and spreads along the floor. But the outlet pipe climbs to the very top, so you always get the hottest layer first.',
      },
      // cut lands on "But the outlet pipe…" (smoke render: at 2.4 s it came late, on "first")
      { step: 3, labels: [], camera: CAM.FLOW_TOP, move: 'cut', push: 0.93, seconds: 5.2 },

      // 7 · the question that sets up the stat (on step 3: keeps step 4's
      //     phase unconsumed — see header)
      {
        step: 3,
        labels: [],
        camera: CAM.PLUMB_WIDE,
        move: 'cut',
        narration: 'Why not just heat the water as it flows?',
      },

      // 8 · THE STAT — isolated, hard cut to the element
      {
        step: 2,
        labels: [],
        camera: CAM.ELEM,
        move: 'cut',
        push: 0.88,
        narration: 'Because a shower would need about fourteen kilowatts. Your socket gives under four.',
      },

      // 9 · so it works in batches (step 4's lap starts here, phase 0)
      {
        step: 4,
        labels: [],
        camera: CAM.DRAW,
        move: 'cut',
        narration:
          'So it heats a batch ahead of time. Run the tap hard and the cold layer climbs toward the outlet. Ease off and the element catches up.',
      },
      { step: 4, labels: [], camera: CAM.DRAW_CLOSE, move: 'cut', seconds: 2.4 },
      { step: 4, labels: [], camera: CAM.DRAW, move: 'cut', orbit: -10, seconds: 3 },

      // 10 · thermostat
      {
        step: 5,
        labels: [],
        camera: CAM.THERMO,
        move: 'cut',
        narration: 'A bimetal disc clipped to the tank snaps at the set temperature and cuts the power.',
      },
      { step: 5, labels: [], camera: CAM.THERMO_CLOSE, move: 'cut', seconds: 2.2 },

      // 11 · the drip
      {
        step: 6,
        labels: [],
        camera: CAM.VALVE,
        move: 'cut',
        narration:
          'And that drip from the valve while it heats? Hot water takes up more room, about forty extra millilitres, and the valve is its only way out.',
      },
      { step: 6, labels: [], camera: CAM.VALVE_DROP, move: 'cut', push: 0.94, seconds: 2.6 },

      // 12 · button: cuts back to the opening frame for the loop
      {
        step: 7,
        labels: [],
        camera: CAM.SEALED_WIDE,
        move: 'cut',
        narration: 'Not instant. Just three litres ahead of you.',
      },
    ],
  },
};
