// Editorial layer for video export. Short only (user request, 2026-11-09):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Loop planted in the question ("how does a paper tube know where the top
// is?") and closed in the button ("It never knows where the top is. It just
// burns in order."). The hook opens on the finale so the first burst lands on
// "the top of its climb"; the button ends on the same finale re-arming and
// lifting off again, so the replay rolls straight back into the hook.
// Stat isolated on a hard cut: about a second of thrust, a couple of seconds
// of coasting while the delay burns.
//
// steps: 0 sealed · 1 inside · 2 ignite · 3 thrust · 4 stability
//        5 delay · 6 burst · 7 flight
// 3D callouts hidden on the short (they crop in 9:16). Every shot uses an
// authored portrait camera: the callouts all hang off the whole `body` group
// (motor + head + 2.7-unit stick), so the solver would frame the full rocket
// for every close-up. Cameras were solved at 1080x1920 / 42° with a plain
// three.js projection, subject centred near (0.5, 0.44).
const CAM = {
  // whole flight, plinth to burst, kept below the title card
  FLIGHT: { position: [5.594, 5.331, 17.156], target: [0.026, 4.071, 0.019] },
  // the sealed rocket in its bottle
  WHOLE: { position: [2.403, 2.188, 6.022], target: [-0.018, 1.508, 0.028] },
  HEAD: { position: [0.43, 3.244, 1.051], target: [-0.055, 3.083, 0.01] },
  // cutaway, nozzle to nose
  CUT: { position: [0.527, 3.039, 1.77], target: [-0.055, 2.841, -0.022] },
  CORE: { position: [0.222, 2.75, 0.951], target: [-0.056, 2.661, -0.021] },
  HEADCUT: { position: [0.198, 3.115, 0.756], target: [-0.056, 3.0, -0.023] },
  // fuse hanging out of the nozzle up into the core
  IGNITE: { position: [0.44, 2.533, 1.518], target: [-0.056, 2.421, -0.01] },
  // held in flight: core + jet, then the throat
  THRUST: { position: [0.477, 6.002, 1.837], target: [-0.056, 5.867, -0.019] },
  THROAT: { position: [0.209, 6.017, 0.903], target: [-0.056, 5.916, -0.02] },
  // the whole rocket with its stick, swaying
  STAB: { position: [1.531, 5.456, 6.366], target: [-0.051, 4.999, 0.021] },
  DELAY: { position: [0.214, 6.484, 0.917], target: [-0.056, 6.382, -0.024] },
  BURST: { position: [1.942, 6.683, 8.839], target: [-0.24, 6.053, 0.087] },
};
const shot = (step, camera, extra = {}) => ({ step, labels: [], camera, dolly: 1, ...extra });

export default {
  hook: 'This rocket bursts right at the top of its climb,',

  render: {
    formats: ['short'],
    captions: true,
    titleCard: true,
    followOverlay: { short: true },
    endCard: { short: false },
    speed: 1.0,
    fps: 30,
  },

  platforms: {
    shorts: {
      title: 'How does a skyshot rocket know when to burst?',
      hashtags: ['#diwali', '#skyshot', '#howitworks', '#3danimation', '#science'],
    },
  },

  short: {
    shots: [
      shot(7, CAM.FLIGHT, {
        narration: "This rocket bursts right at the top of its climb, with no electronics inside it at all.",
      }),
      shot(0, CAM.WHOLE, { seconds: 2 }),
      shot(0, CAM.HEAD, {
        move: 'cut',
        push: 0.9,
        narration: 'So how does a paper tube know where the top is?',
      }),
      shot(1, CAM.CUT, {
        move: 'cut',
        narration: "Cut it open. It's just powder, stacked in the order it has to burn.",
      }),
      shot(1, CAM.HEADCUT, { push: 0.92, seconds: 1.6 }),
      shot(1, CAM.CORE, { push: 0.92, seconds: 1.6 }),
      shot(2, CAM.IGNITE, {
        narration: 'First, the fuse runs up into a hollow core, so flame lines the whole hole at once.',
      }),
      shot(2, CAM.CORE, { push: 0.9, seconds: 2.4 }),
      shot(3, CAM.THRUST, {
        move: 'cut',
        speed: 0.6,
        narration: 'That hole is the engine. More burning wall means more gas, and it all blasts out one narrow throat.',
      }),
      shot(3, CAM.THROAT, { speed: 0.6, push: 0.92, seconds: 2.4 }),
      shot(3, CAM.THRUST, { speed: 0.6, orbit: 12, seconds: 2 }),
      shot(4, CAM.STAB, {
        move: 'cut',
        narration: 'The stick is a tail fin. When the nose tips, air shoves the tail back in line.',
      }),
      shot(4, CAM.STAB, { orbit: -14, seconds: 2 }),
      shot(5, CAM.DELAY, {
        move: 'cut',
        speed: 0.4,
        narration: "But here's the clever part. When the core lit, a plug above it caught too, and it burns slowly.",
      }),
      shot(5, CAM.DELAY, { speed: 0.4, push: 0.9, seconds: 2 }),
      shot(3, CAM.THRUST, {
        move: 'cut',
        speed: 0.6,
        narration: 'About one second of thrust.',
      }),
      shot(5, CAM.DELAY, {
        move: 'cut',
        speed: 0.4,
        narration: 'Then a couple of seconds of coasting, while that plug keeps burning.',
      }),
      shot(5, CAM.DELAY, {
        speed: 0.4,
        push: 0.92,
        narration: "It's cut just long enough to finish at the top, so fire jumps a pin-hole into the head,",
      }),
      shot(6, CAM.BURST, {
        move: 'cut',
        narration: 'the head splits, and the stars fly out already burning.',
      }),
      shot(6, CAM.BURST, { orbit: 10, seconds: 2 }),
      shot(7, CAM.FLIGHT, {
        move: 'cut',
        narration: 'It never knows where the top is. It just burns in order.',
      }),
    ],
  },
};
