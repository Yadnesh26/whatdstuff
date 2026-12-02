// Editorial layer for video export. Short only (user request, 2026-10-29):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Hook is the user's line ("the videos you are watching are coming straight
// from the ocean"), confirmed on screen by the seabed under its column of sea.
// Loop planted there (your video, from the ocean), closed in the button ("Your
// video just crossed an ocean as light."). Two isolated numbers: 200 Tbps on a
// hard cut back to the glowing fibre pairs, and 33 ms Virginia to Spain over
// the route cross-section (6,600 km x 5 us/km).
//
// steps: 0 seabed · 1 layers · 2 fibre · 3 speed · 4 colours · 5 repeater
//        6 laying · 7 shore · 8 route
// 3D callouts hidden on the short (they crop in 9:16). Authored oblique
// cameras throughout: every subject here is long and low, and the solver's
// side-on framing filled only 13-37% of the portrait height.
const CAM = {
  // solved for 1080x1920 / 42deg, box centred at y 0.72 (the export lifts
  // the picture up the frame on render, clear of the caption rail): each subject recedes along its long axis so
  // it uses the frame's height; far ends may run off the sides by design (the
  // route keeps both coasts in frame)
  SEABED: { position: [6.72, 5.47, 4.37], target: [-0.21, 1.7, -0.49] },
  CUT: { position: [3.93, 2.29, 1.82], target: [-0.08, 0.99, -0.31] },
  TIR: { position: [3.85, 2.26, 1.71], target: [0.05, 1.19, -0.31] },
  SPEED: { position: [3.85, 2.07, 1.23], target: [0.12, 1.06, -0.43] },
  WDM: { position: [7.14, 4.42, 3.27], target: [0.01, 1.69, -1.18] },
  AMP: { position: [1.48, 2.49, 1.41], target: [-0.14, 0.7, -0.21] },
  LAY: { position: [6.4, 3.49, 3.6], target: [0, 1.61, -0.4] },
  SHORE: { position: [-5.85, 5.1, 3.03], target: [0.26, 1.03, -0.49] },
  ROUTE: { position: [6.3, 3.42, 4.83], target: [0.05, 1.68, -0.41] },
};

export default {
  hook: 'The videos you’re watching are coming straight from the ocean.',
  // the derived 'FIBER OPTICS AND UNDERSEA CABLES' overran the 9:16 width
  titleCard: 'UNDERSEA CABLES',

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
      title: 'Your videos come from the bottom of the ocean',
      hashtags: ['#internet', '#fiberoptics', '#submarinecable', '#howitworks', '#3danimation'],
    },
  },

  short: {
    shots: [
      {
        step: 0,
        labels: [],
        camera: CAM.SEABED,
        narration:
          'The videos you’re watching are coming straight from the ocean, through a cable as thick as a garden hose, four kilometres down.',
      },
      { step: 0, labels: [], camera: CAM.SEABED, push: 0.88, seconds: 2.5 },
      { step: 0, labels: [], camera: CAM.SEABED, orbit: 15, seconds: 2.5 },
      {
        step: 8,
        labels: [],
        camera: CAM.ROUTE,
        narration: 'Almost all data between continents takes this road, not satellites. So what’s inside that cable?',
      },
      { step: 8, labels: [], camera: CAM.ROUTE, orbit: -12, seconds: 2.5 },
      {
        step: 1,
        labels: [],
        camera: CAM.CUT,
        narration:
          'Mostly armour. Steel wire for strength, copper for power. The data rides in sixteen glass fibres thinner than a hair.',
      },
      { step: 1, labels: [], camera: CAM.CUT, push: 0.88, orbit: 10, seconds: 2.5 },
      {
        step: 2,
        labels: [],
        camera: CAM.TIR,
        narration:
          'But how does glass carry a video? As light. A laser flashes it down the core, and the glass around it reflects every bit back in.',
      },
      { step: 2, labels: [], camera: CAM.TIR, orbit: 12, push: 0.9, seconds: 3 },
      {
        step: 3,
        labels: [],
        camera: CAM.SPEED,
        narration: 'Each flash of light is a one, each gap a zero, billions every second.',
      },
      { step: 3, labels: [], camera: CAM.SPEED, push: 0.9, seconds: 2 },
      {
        step: 4,
        labels: [],
        camera: CAM.WDM,
        narration: 'Here’s the wild part. A hundred colours of light share one fibre at once.',
      },
      { step: 4, labels: [], camera: CAM.WDM, orbit: -12, seconds: 2.5 },
      {
        step: 1,
        labels: [],
        camera: CAM.CUT,
        move: 'cut',
        push: 0.88,
        narration: 'Together, those colours carry two hundred terabits a second.',
      },
      {
        step: 5,
        labels: [],
        camera: CAM.AMP,
        narration:
          'But light fades as it travels. So every eighty kilometres a repeater boosts the light, without reading a single bit.',
      },
      { step: 5, labels: [], camera: CAM.AMP, push: 0.9, orbit: 10, seconds: 3 },
      {
        step: 6,
        labels: [],
        camera: CAM.LAY,
        narration: 'Every one of those repeaters was laid by a ship, paying cable over its stern.',
      },
      { step: 6, labels: [], camera: CAM.LAY, orbit: 10, seconds: 2.5 },
      { step: 7, labels: [], camera: CAM.SHORE, move: 'cut', orbit: -10, seconds: 2.5 },
      {
        step: 8,
        labels: [],
        camera: CAM.ROUTE,
        move: 'cut',
        narration: 'So the light from Virginia reaches Spain in thirty-three milliseconds.',
      },
      { step: 8, labels: [], camera: CAM.ROUTE, orbit: 15, seconds: 2.5 },
      {
        step: 0,
        labels: [],
        camera: CAM.SEABED,
        move: 'cut',
        push: 0.9,
        narration: 'Your video just crossed an ocean as light.',
      },
    ],
  },
};
