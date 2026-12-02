// Editorial layer for video export. Short only (user request, 2026-11-08):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Loop planted in the hook ("almost all of it is allowed to burn") and closed
// in the button ("Everything is allowed to burn except the memory."). Spoken question at the
// layers ("Why wrap memory in all that?"), answered by the stat on a hard cut to the
// fire-test cutaway: 3,400 g, then an hour at 1,100 °C (EUROCAE ED-112A).
//
// steps: 0 orange · 1 tail · 2 feed · 3 loop · 4 inside · 5 layers
//        6 survive · 7 sea · 8 run
// 3D callouts hidden on the short (they crop in 9:16). Framing targets name
// callouts (their parent parts are the subject), never `frame: null` on the
// bench or seabed: the whole-model box there includes the long floor cable or
// the rocks and shrinks the recorder.
const CSMU = ['Crash-survivable memory unit'];
// 'Electronics chassis' hangs off the unit group, so it frames the WHOLE recorder
const UNIT = ['Electronics chassis'];
const CAM = {
  // the loop dial square-on, using the portrait height
  DIAL: { position: [0.25, 1.1, 6.1], target: [0.25, 1.05, -0.1] },
  // the cutaway from high front-right, so the open quadrant shows every layer
  CUT: { position: [-0.45, 3.8, 5.7], target: [-0.1, 0.6, 0.1] },
  // closer on the front of the cutaway, wide enough to hold the board after it
  // slides out (the solver frames the closed pose and loses it)
  CUT_CLOSE: { position: [-0.75, 2.7, 3.6], target: [-0.45, 0.7, 0.1] },
  FIRE: { position: [0.72, 2.6, 3.1], target: [0.5, 0.6, 0.1] },
};

export default {
  hook: "The black box isn't black.",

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
      title: 'What is inside a black box flight recorder?',
      hashtags: ['#blackbox', '#aviation', '#howitworks', '#3danimation', '#engineering'],
    },
  },

  short: {
    shots: [
      {
        step: 0,
        labels: [],
        frame: UNIT,
        fill: 0.82,
        narration: "The black box isn't black. It's bright orange, and almost all of it is allowed to burn.",
      },
      { step: 0, labels: [], frame: CSMU, fill: 0.8, push: 0.9, seconds: 2 },
      {
        step: 1,
        labels: [],
        frame: ['Flight data recorder', 'Rear pressure bulkhead'],
        fill: 0.55,
        narration: 'That box rides in the tail, which usually survives a crash best.',
      },
      { step: 1, labels: [], frame: ['Flight data recorder', 'Rear pressure bulkhead'], fill: 0.55, orbit: 12, seconds: 2 },
      {
        step: 2,
        labels: [],
        frame: ['Flight data acquisition unit', 'Recorders, in the tail'],
        fill: 0.8,
        narration:
          'But it measures nothing. Sensors all over the plane feed it hundreds of readings a second.',
      },
      { step: 2, labels: [], frame: ['Recorders, in the tail'], fill: 0.5, move: 'cut', push: 0.92, seconds: 2 },
      {
        step: 3,
        labels: [],
        camera: CAM.DIAL,
        narration: 'It keeps the last twenty-five hours, writing each new second over the oldest.',
      },
      { step: 3, labels: [], camera: CAM.DIAL, push: 0.9, seconds: 2.5 },
      {
        step: 4,
        labels: [],
        frame: ['Crash-survivable memory unit', 'Interface board', 'Power supply'],
        fill: 0.95,
        narration: 'Every second of it goes up one cable into an armoured can. The boards around it are disposable.',
      },
      { step: 4, labels: [], frame: ['Crash-survivable memory unit', 'Interface board'], fill: 0.82, push: 0.92, seconds: 2 },
      {
        step: 5,
        labels: [],
        camera: CAM.CUT,
        narration:
          "That can is an onion. Steel, then silica, then a thermal block. And at the centre, one small board of memory.",
      },
      { step: 5, labels: [], camera: CAM.CUT_CLOSE, move: 'cut', push: 0.92, seconds: 2 },
      {
        step: 6,
        labels: [],
        camera: CAM.FIRE,
        move: 'cut',
        narration: 'Why wrap memory in all that? It has to survive three thousand four hundred G. Then an hour in an eleven hundred degree fire.',
      },
      {
        step: 6,
        labels: [],
        camera: CAM.FIRE,
        orbit: 10,
        narration:
          'Steel takes the crash. Silica slows the fire, and the thermal block melts to soak up the rest. The chips stay cool.',
      },
      { step: 6, labels: [], frame: ['Memory stays cool', 'Thermal block melts'], fill: 0.8, push: 0.92, seconds: 2 },
      {
        step: 7,
        labels: [],
        frame: ['Memory unit'],
        fill: 0.8,
        narration: 'And if it lands in the sea, a beacon pings once a second for ninety days.',
      },
      { step: 7, labels: [], frame: ['Memory unit'], fill: 0.75, orbit: -10, seconds: 2.5 },
      {
        step: 8,
        labels: [],
        frame: UNIT,
        fill: 0.8,
        move: 'cut',
        push: 0.92,
        narration: 'Everything is allowed to burn except the memory.',
      },
    ],
  },
};
