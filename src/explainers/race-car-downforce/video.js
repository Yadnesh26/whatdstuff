// Editorial layer for video export. Short only (user request, 2026-10-21):
// captions on (verbatim rail), no end card, no follow overlay.
//
// PACKAGING
//   Idea:  a race car is a plane built to fly into the ground.
//   Lens:  not "wings push it down", but the floor and the road form a tunnel
//          and the atmosphere does the pushing.
//   Loop:  "the faster it goes, the harder it grips" is planted in shot 1 and
//          closed word for word in the button, which hands back to the hook.
//   Stat:  ~200 km/h, downforce equals weight (story.js). Isolated on a cut.
//
// steps: 0 car · 1 speed · 2 front wing · 3 rear wing · 4 floor · 5 diffuser · 6 run
// 3D callouts hidden on the short (they crop in 9:16). No em dashes anywhere:
// ElevenLabs renders them as dead air the speed knob cannot compress.
// Portrait cameras, solved with a three.js projection (PerspectiveCamera(42,
// 1080/1920), subject box centred at x 0.50, y 0.40 to clear the caption rail).
// The car is long and 9:16 is narrow, so every pose looks along the car from an
// oblique end (a straight side-on shot collapses it to a 14%-tall strip).
// Authored cameras use dolly 1 literally; the 3D callouts are hidden anyway.
const CAM = {
  HERO: { position: [17.48, 9.15, 6.87], target: [-0.69, 1.88, -0.4] },
  FRONT: { position: [12.56, 4.22, 5.73], target: [1.93, 1.03, -0.11] },
  FLOOR: { position: [11.79, 12.77, 12.27], target: [-1.11, 1.48, -0.63] },
  SPEED: { position: [17.63, 9.66, 6.93], target: [-0.68, 2.33, -0.39] },
  RUN: { position: [19.49, 11.75, -12.99], target: [-0.75, 2.75, 0.5] },
};

export default {
  hook: 'A race car is an aeroplane built to fly into the ground.',

  render: {
    formats: ['short'],
    captions: true,
    titleCard: true,
    speed: 1.0, // channel voice at 1x (make-narration still defaults to 0.9)
    fps: 30,
  },

  platforms: {
    shorts: {
      title: 'How an F1 car sticks to the track: downforce explained',
      hashtags: ['#f1', '#downforce', '#aerodynamics', '#howitworks', '#3danimation'],
    },
  },

  short: {
    dolly: 1,
    shots: [
      // 1 · hook + planted loop
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        narration:
          'A race car is an aeroplane built to fly into the ground. And the faster it goes, the harder the air pins it to the track.',
      },
      { step: 0, labels: [], camera: CAM.HERO, move: 'cut', orbit: 12, seconds: 3 },

      // 2 · the question
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        move: 'cut',
        push: 0.92,
        narration: 'So it takes corners that would throw any other car into the wall. Where does the push come from?',
      },

      // 3 · front wing: BUT upside down
      {
        step: 2,
        labels: [],
        camera: CAM.FRONT,
        move: 'cut',
        narration:
          'The push starts at the front. This wing is an aircraft wing flipped upside down. It throws the air up, and that pushes the nose down.',
      },
      { step: 2, labels: [], camera: CAM.FRONT, move: 'cut', orbit: -6, seconds: 3 },

      // 4 · the floor: the real source, THEREFORE the atmosphere does the work
      {
        step: 4,
        labels: [],
        camera: CAM.FLOOR,
        move: 'cut',
        narration:
          'But the biggest push is the part you never see. Under the car, the road becomes one wall of a tunnel. Air squeezed through the gap speeds up, and fast air means low pressure. The atmosphere above still presses at full strength, so it pushes the car onto the road.',
      },
      { step: 4, labels: [], camera: CAM.FLOOR, move: 'cut', orbit: -10, seconds: 4 },
      { step: 4, labels: [], camera: CAM.FLOOR, move: 'cut', push: 0.9, seconds: 4 },

      // 5 · the stat, isolated on a hard cut
      {
        step: 1,
        labels: [],
        camera: CAM.SPEED,
        move: 'cut',
        narration:
          'Here’s the part that gets me. At about two hundred kilometres an hour, the air pushes the car down as hard as gravity does. Go faster, and on paper it could drive on a ceiling.',
      },
      { step: 1, labels: [], camera: CAM.SPEED, move: 'cut', push: 0.92, seconds: 3 },

      // 6 · so-what + button (closes the loop word for word)
      {
        step: 6,
        labels: [],
        camera: CAM.RUN,
        move: 'cut',
        narration:
          'Twice the speed means four times the push. Take a corner twice as fast and you’re pressed into the track four times as hard. It grips harder the faster it goes.',
      },
      { step: 6, labels: [], camera: CAM.RUN, move: 'cut', orbit: 12, seconds: 4 },
    ],
  },
};
