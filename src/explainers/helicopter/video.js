// Editorial layer for video export. Short only (user request, 2026-11-02):
// captions on (verbatim rail), Follow overlay on, no end card. Narration
// voice only, no sfx (user request, 2026-11-03).
//
// Spine (story.js): hook "flies any direction, mast never tilts" → loop planted
// "that plate works a quarter-turn early" → spoken question → grip → collective
// → BUT cyclic → re-hook "here's the weird part" (the 90° lag) → two plates →
// isolated stat on a hard cut (seven twists a second at 400 rpm) → so-what →
// button closes the loop, and cuts back to the opening frame for the replay.
//
// Steps: 0 hero · 1 grip · 2 collective · 3 cyclic · 4 phase · 5 plates · 6 run
// In-scene callouts are hidden for the short (labels: []): right-anchored pills
// do not survive the 9:16 crop. Every shot has an authored portrait camera
// (1080x1920 / 42° solve): several focus callouts hang off empty anchors the
// auto-framer cannot see once the labels are hidden. Close-ups look from the
// TAIL side, under the rotor disc: no blade sweeps between lens and head, and
// the frame below the head is cowl and boom, not the door windows.
const CAM = {
  HERO: { position: [5.3, 1.89, 2.35], target: [0.68, 0.12, -0.21] },
  HERO_RUN: { position: [5.49, 2.34, -1.79], target: [0.71, 0.11, 0.21] },
  HEAD_HI: { position: [0.16, 1.12, 1.03], target: [0.76, 1.1, 0] },
  PLATE_TRAY: { position: [0.03, 1.08, -0.4], target: [0.75, 1.06, 0.01] },
  GRIP: { position: [-0.09, 1.1, 0.7], target: [0.75, 1.11, 0] },
  COLL: { position: [-0.78, 0.97, 0.53], target: [0.74, 1.17, -0.03] },
  COLL_PLATE: { position: [0.33, 1.08, -0.73], target: [0.75, 1.05, 0] },
  CYC: { position: [-0.08, 1.06, 0.71], target: [0.75, 1.12, 0] },
  CYC_LINKS: { position: [0.31, 1.07, 0.77], target: [0.75, 1.12, 0] },
  PHASE: { position: [5.43, 1.65, -8.35], target: [0.72, 0.08, -0.18] },
  PHASE_HI: { position: [-2.72, 6.86, -7.39], target: [0.59, 0.24, -0.57] },
  PLATES: { position: [0.01, 1.07, -0.61], target: [0.75, 1.05, 0] },
  PLATES_LOW: { position: [0.04, 1.04, -0.11], target: [0.75, 1.05, 0.02] },
  STAT_HEAD: { position: [0.49, 1.1, 0.97], target: [0.75, 1.12, 0] },
};

export default {
  hook: 'This helicopter can fly in any direction, yet its mast never tilts.',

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
      title: 'How a helicopter steers with one tilted plate',
      hashtags: ['#helicopter', '#swashplate', '#howitworks', '#3danimation', '#engineering'],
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
        narration: 'This helicopter can fly in any direction, yet its mast never tilts.',
      },
      { step: 0, labels: [], camera: CAM.HEAD_HI, move: 'cut', push: 0.92, seconds: 1.6 },

      // 2 · stakes + the planted loop
      {
        step: 2,
        labels: [],
        camera: CAM.PLATE_TRAY,
        move: 'cut',
        narration: 'It steers with a plate the size of a tray, and that plate works a quarter-turn early.',
      },
      { step: 2, labels: [], camera: CAM.COLL_PLATE, move: 'cut', orbit: 12, seconds: 1.8 },

      // 3 · the question
      {
        step: 6,
        labels: [],
        camera: CAM.HERO_RUN,
        move: 'cut',
        narration: 'So how does one spinning rotor push a whole helicopter forward?',
      },

      // 4 · the grip
      {
        step: 1,
        labels: [],
        camera: CAM.GRIP,
        move: 'cut',
        narration: 'Each blade can twist in its grip. More twist, more lift.',
      },
      { step: 1, labels: [], camera: CAM.HEAD_HI, move: 'cut', push: 0.9, seconds: 1.4 },

      // 5 · collective
      {
        step: 2,
        labels: [],
        camera: CAM.COLL,
        move: 'cut',
        narration: 'Rods connect every blade to the plate. Slide it up, and all four bite harder, so it climbs.',
      },
      { step: 2, labels: [], camera: CAM.COLL_PLATE, move: 'cut', push: 0.92, seconds: 1.8 },

      // 6 · BUT cyclic
      {
        step: 3,
        labels: [],
        camera: CAM.CYC,
        move: 'cut',
        narration: 'But tilt the plate, and each blade twists steep on one side and flat on the other, once every lap.',
      },
      { step: 3, labels: [], camera: CAM.CYC_LINKS, move: 'cut', orbit: -10, seconds: 2 },

      // 7 · re-hook: the quarter-turn
      {
        step: 4,
        labels: [],
        camera: CAM.PHASE_HI,
        move: 'cut',
        narration: "Here's the weird part. The rotor doesn't rise where the lift is biggest.",
      },
      {
        step: 4,
        labels: [],
        camera: CAM.PHASE,
        move: 'cut',
        narration:
          'A spinning blade climbs highest a quarter-turn later. So the plate adds pitch on the left, and the whole disc tips nose down.',
      },
      { step: 4, labels: [], camera: CAM.PHASE_HI, move: 'cut', orbit: 12, seconds: 2 },

      // 8 · the two plates
      {
        step: 5,
        labels: [],
        camera: CAM.PLATES,
        move: 'cut',
        narration: 'Under it, two plates sit on a bearing. Three rods push the bottom one. The top one spins with the blades.',
      },
      { step: 5, labels: [], camera: CAM.PLATES_LOW, move: 'cut', push: 0.93, seconds: 2 },

      // 9 · the stat, isolated on a hard cut
      {
        step: 6,
        labels: [],
        camera: CAM.STAT_HEAD,
        move: 'cut',
        narration: 'At full speed, every blade twists up and back nearly 7 times a second.',
      },

      // 10 · so-what
      {
        step: 6,
        labels: [],
        camera: CAM.HERO_RUN,
        move: 'cut',
        orbit: 10,
        narration: 'That rhythm holds it up and steers it, the whole flight.',
      },

      // 11 · button: closes the loop, cuts back to the opening frame
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        move: 'cut',
        narration: 'A quarter-turn early, seven times a second.',
      },
    ],
  },
};
