// Editorial layer for video export. Short only (user request, 2026-11-18):
// captions on (verbatim rail + title card), Follow overlay on, no end card (not
// asked), no sfx (not asked — can be added later without re-voicing).
//
// VOICE: Fish Audio "Ethan" (official Fish voice 536d3a5e000945adb7038665781a4aca,
// user's choice 2026-11-19 — ElevenLabs was out of quota). render.mjs cannot
// pick the Fish engine, so the take is made by hand and the cache hash stamped:
//   node scripts/make-narration.mjs engine-cooling --format short --engine fish \
//     --voice 536d3a5e000945adb7038665781a4aca --speed 1.0
//   (stamp renders/engine-cooling/audio/short-narration.hash = sha1 of
//    JSON.stringify({ text: shots' narration joined by ' ', voice: null, speed: 1 }))
//   node scripts/render.mjs engine-cooling --skip-narration --port 5174
//   node scripts/add-follow-overlay.mjs renders/engine-cooling/short-final.mp4 --force
// A plain render.mjs with a changed script would re-voice on ElevenLabs instead.
//
// Angle (story.js): the cooling system does not make the engine cold; it holds
// it HOT, near 90 °C, and a lump of wax decides how much coolant the radiator
// gets. Loop: planted in line 2 ("that something is trying to keep the engine
// hot"), closed by the button "Not cold. Held at ninety, by wax." which cuts
// back to the opening wide so the replay lands on the hook. Stat (no boiling
// until ~125 °C under the cap) isolated on its own hard cut to the cap.
//
// steps: 0 sealed · 1 jackets · 2 pump · 3 cold-start · 4 thermostat
//        5 radiator · 6 pressure-cap · 7 heater · 8 run (sealed)
// In-scene callouts hidden on every shot (`labels: []`): right-anchored pills
// get cut by the 9:16 crop (the default for shorts since the dishwasher short).
// Cameras are authored for 1080x1920 / 42° (solved numerically, subject centred
// ~45% down: clear of the title card above and the caption rail below).
// LOOP PHASE: step 4's lap (6 s) opens the valve 0.5-1.6 s after its FIRST
// activation. Line 7 is spoken over step 3 (the shut thermostat) and step 4 is
// first activated by a silent cut timed to land on "Near ninety degrees…", so
// the valve swings open while "melts and swells and pushes it open" is heard.
const CAM = {
  SEALED_WIDE: { position: [4.72, 3.19, 7.56], target: [0.19, 0.76, 0.12] },
  HEADER: { position: [1.39, 1.84, 3.89], target: [0.01, 1, 0.53] },
  SEALED_LOW: { position: [6.4, 0.47, 5.57], target: [0.41, 1.17, -0.02] },
  SEALED_FRONT: { position: [6.94, 1.83, 2.68], target: [1.04, 0.98, -0.02] },
  JACKET: { position: [1.93, 1.8, 3.11], target: [0.02, 1.27, 0.12] },
  JACKET_CLOSE: { position: [-0.06, 1.5, 2.03], target: [-0.32, 1.24, 0.12] },
  PUMP: { position: [1.66, 1.62, 2.74], target: [0.84, 0.94, 0.13] },
  PUMP_CLOSE: { position: [1.14, 1.14, 1.27], target: [0.79, 1.1, 0.19] },
  COLD: { position: [2.19, 1.77, 2.85], target: [0.89, 1.3, 0.14] },
  THERMO: { position: [1.08, 2.4, 1.01], target: [0.86, 1.8, 0.19] },
  RAD: { position: [4.19, 1.77, 3.73], target: [1.37, 0.8, 0.14] },
  RAD_TUBES: { position: [3.17, 1.45, 1.62], target: [1.45, 1.09, 0.08] },
  TANK: { position: [2, 2.55, 0.87], target: [0.96, 1.99, -0.92] },
  CAP_CLOSE: { position: [1.37, 2.37, -0.05], target: [0.94, 2.33, -0.95] },
  HEATER: { position: [-0.8, 2.58, 2.32], target: [-1.01, 1.21, 0.28] },
  BLOWER: { position: [-0.74, 1.74, 1.09], target: [-0.9, 1.33, 0.21] },
};

export default {
  hook: 'Your engine burns fuel at two thousand degrees Celsius.',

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
      title: 'Your engine is kept HOT on purpose (how car cooling really works)',
      hashtags: ['#cars', '#engine', '#howitworks', '#3danimation', '#mechanic'],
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
        narration: 'Your engine burns fuel at two thousand degrees Celsius. The aluminium around it melts at six hundred and sixty.',
      },
      { step: 0, labels: [], camera: CAM.HEADER, move: 'cut', push: 0.92, seconds: 2.4 },

      // 2 · stakes + the planted loop
      {
        step: 0,
        labels: [],
        camera: CAM.SEALED_LOW,
        move: 'cut',
        orbit: 10,
        narration: "Something keeps that metal alive. And strangely, it's trying to keep the engine hot.",
      },

      // 3 · the question
      {
        step: 0,
        labels: [],
        camera: CAM.SEALED_FRONT,
        move: 'cut',
        push: 0.93,
        narration: 'So how do you stop the metal melting without making it cold?',
      },

      // 4 · the jackets
      {
        step: 1,
        labels: [],
        camera: CAM.JACKET,
        move: 'cut',
        narration: 'The metal is hollow. Every cylinder stands in a jacket of coolant that soaks up its heat.',
      },
      { step: 1, labels: [], camera: CAM.JACKET_CLOSE, move: 'cut', push: 0.93, seconds: 2.6 },

      // 5 · the pump
      {
        step: 2,
        labels: [],
        camera: CAM.PUMP,
        move: 'cut',
        narration: 'A belt off the crankshaft spins a pump to keep that coolant moving.',
      },
      { step: 2, labels: [], camera: CAM.PUMP_CLOSE, move: 'cut', push: 0.93, seconds: 1.8 },

      // 6 · cold start: the bypass
      {
        step: 3,
        labels: [],
        camera: CAM.COLD,
        move: 'cut',
        narration: 'But on a cold start, the valve to the radiator stays shut. Coolant loops straight back to the pump and the engine warms up fast.',
      },
      { step: 3, labels: [], camera: CAM.COLD, move: 'cut', orbit: -12, seconds: 2.6 },

      // 7 · re-hook: the wax (spoken over the SHUT thermostat; step 4's lap is
      //     first activated by the silent cut — see LOOP PHASE in the header)
      {
        step: 3,
        labels: [],
        camera: CAM.THERMO,
        move: 'cut',
        narration: "Here's the part that gets me. That valve is a lump of wax. Near ninety degrees the wax melts and swells and pushes it open.",
      },
      { step: 4, labels: [], camera: CAM.THERMO, move: 'cut', push: 0.94, seconds: 3.6 },

      // 8 · the radiator
      {
        step: 5,
        labels: [],
        camera: CAM.RAD,
        move: 'cut',
        narration: "Once it's open, hot coolant floods the radiator, and air through its thin tubes and fins carries the heat away.",
      },
      { step: 5, labels: [], camera: CAM.RAD_TUBES, move: 'cut', push: 0.94, seconds: 2.6 },
      { step: 5, labels: [], camera: CAM.RAD, move: 'cut', orbit: 10, seconds: 1.8 },

      // 9 · pressure (sets up the stat)
      {
        step: 6,
        labels: [],
        camera: CAM.TANK,
        move: 'cut',
        narration: 'But coolant at ninety is close to boiling, so a cap seals the loop under pressure.',
      },

      // 10 · THE STAT — isolated, hard cut onto the cap
      {
        step: 6,
        labels: [],
        camera: CAM.CAP_CLOSE,
        move: 'cut',
        push: 0.9,
        narration: "Under that pressure, it won't boil until about a hundred and twenty five degrees.",
      },

      // 11 · so-what: the heater
      {
        step: 7,
        labels: [],
        camera: CAM.HEATER,
        move: 'cut',
        narration: "That same hot coolant runs your heater. It's why the heater blows cold for the first few minutes.",
      },
      { step: 7, labels: [], camera: CAM.BLOWER, move: 'cut', push: 0.94, seconds: 2.4 },

      // 12 · button: back to the opening wide for the loop
      {
        step: 8,
        labels: [],
        camera: CAM.SEALED_WIDE,
        move: 'cut',
        narration: 'Not cold. Held at ninety, by wax.',
      },
    ],
  },
};
