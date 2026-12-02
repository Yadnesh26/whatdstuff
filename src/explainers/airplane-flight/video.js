// Editorial layer for video export. Short only (user request, 2026-10-27):
// captions on (verbatim rail), follow overlay on (user asked), no end card.
//
// PACKAGING
//   Idea:  how does something that weighs 78 tonnes stay up?
//   Hook:  the user's own line, punctuated: "Do you know how a plane floats in
//          the air, even with this much weight?"
//   Lens:  the school answer (air on top races to meet the air underneath) is
//          wrong; the smoke puffs prove it, and bending air is the real answer.
//   Loop:  "floats" in the hook is closed by the button, "It doesn't float. It
//          throws air down.", which hands straight back to the hook on replay.
//   Stat:  ~640 kg on every square metre of wing (story.js). Isolated on a cut.
//
// steps: 0 cruise · 1 slice · 2 myth · 3 pressure · 4 stall · 5 flaps ·
//        6 thrust · 7 controls · 8 run
// 3D callouts hidden (they crop in 9:16). No em dashes: ElevenLabs renders them
// as dead air. Portrait cameras solved with a three.js projection
// (PerspectiveCamera(42, 1080/1920), subject centred at x 0.50, y 0.40 to clear
// the caption rail); the plane is wider than 9:16, so the hero lets the
// wingtips crop and looks along the fuselage from a 3/4 nose angle.
const CAM = {
  HERO: { position: [5.02, 1.73, 3.17], target: [0.21, 0.79, -0.17] },
  SLICE: { position: [0.3, 1.36, 1.62], target: [-0.2, 1.12, 0.95] },
  MYTH: { position: [-0.15, 3.55, 4.27], target: [-0.15, 3.7, 0.32] }, // tilted up 2°: keeps the fin below frame
  STAT: { position: [1.41, 3.95, 3.07], target: [-0.08, 3.8, 0.23] },
  STALL: { position: [-0.15, 3.55, 4.27], target: [-0.15, 3.7, 0.32] },
  RUN: { position: [-5.07, 2.1, -4.23], target: [-0.49, 0.38, -0.51] },
};

export default {
  hook: 'Do you know how a plane floats in the air, even with this much weight?',
  // the derived card read "PLANE FLIES"
  titleCard: 'HOW A PLANE FLIES',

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
      title: 'How does a 78 tonne plane stay in the air? Lift explained in 3D',
      hashtags: ['#aviation', '#airplane', '#physics', '#howitworks', '#3danimation'],
    },
  },

  short: {
    dolly: 1,
    shots: [
      // 1 · hook (the user's line) + the weight
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        narration:
          'Do you know how a plane floats in the air, even with this much weight? Seventy-eight tonnes, held up by nothing you can see.',
      },
      { step: 0, labels: [], camera: CAM.HERO, move: 'cut', orbit: 14, seconds: 2.5 },
      { step: 0, labels: [], camera: CAM.HERO, move: 'cut', push: 0.9, seconds: 2 },

      // 2 · the school answer (set up the myth)
      {
        step: 1,
        labels: [],
        camera: CAM.SLICE,
        move: 'cut',
        narration: 'Most of us were taught that the air over the top has to race to meet the air underneath.',
      },
      { step: 1, labels: [], camera: CAM.SLICE, move: 'cut', orbit: -10, seconds: 2.5 },

      // 3 · BUT the smoke says otherwise
      {
        step: 2,
        labels: [],
        camera: CAM.MYTH,
        move: 'cut',
        narration: 'Watch these smoke puffs. The top ones win by a mile, and they never meet up again. So that story is wrong.',
      },
      { step: 2, labels: [], camera: CAM.MYTH, move: 'cut', push: 0.88, seconds: 2.5 },
      { step: 2, labels: [], camera: CAM.MYTH, move: 'cut', orbit: 10, seconds: 2.5 },

      // 4 · THEREFORE the real mechanism: bending air
      {
        step: 3,
        labels: [],
        camera: CAM.MYTH,
        move: 'cut',
        narration:
          'Here’s what really happens. The wing meets the wind tilted up, and it bends the air downward. Bending air takes a push. So the pressure drops on top and climbs underneath, and the wing gets sucked up and pushed up at once.',
      },
      { step: 3, labels: [], camera: CAM.MYTH, move: 'cut', push: 0.88, seconds: 3 },
      { step: 3, labels: [], camera: CAM.MYTH, move: 'cut', orbit: -12, seconds: 3 },

      // 5 · the stat, isolated on a hard cut to a new angle
      {
        step: 3,
        labels: [],
        camera: CAM.STAT,
        move: 'cut',
        narration: 'Every square metre of this wing holds up about six hundred and forty kilos.',
      },
      { step: 3, labels: [], camera: CAM.STAT, move: 'cut', push: 0.9, seconds: 1.5 },

      // 6 · re-hook: BUT push it too far
      {
        step: 4,
        labels: [],
        camera: CAM.STALL,
        move: 'cut',
        narration: 'But tilt it too far, and the air can’t follow the curve. It tears away, and the lift collapses. Pilots call that a stall.',
      },
      { step: 4, labels: [], camera: CAM.STALL, move: 'cut', push: 0.92, seconds: 2.5 },

      // 7 · so-what: the whole plane, throwing a river of air down
      {
        step: 8,
        labels: [],
        camera: CAM.RUN,
        move: 'cut',
        narration: 'So every second in the sky, those wings are shoving tonnes of air downward, and the air shoves the plane up.',
      },
      { step: 8, labels: [], camera: CAM.RUN, move: 'cut', orbit: 12, seconds: 2.5 },

      // 8 · button: closes "floats", and hands back to the hook frame on replay
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        move: 'cut',
        narration: 'It doesn’t float. It throws air down.',
      },
      { step: 0, labels: [], camera: CAM.HERO, move: 'cut', orbit: 8, seconds: 2 },
    ],
  },
};
