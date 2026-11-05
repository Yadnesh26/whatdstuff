// Editorial layer for video export. Short only (user request, 2026-10-17):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Hook from the user's seed ("do you know how starlink provides internet via
// satellite"), sharpened with the scroll-stopping fact: the satellites move at
// 27,000 km/h and the dish that catches them never moves. Loop planted there
// ("a dish that never moves"), closed in the button ("The dish never moved. It
// aims with timing, not motors."). Stat isolated on a hard cut to the delay
// bars: ~20 ps between neighbours (1.25 cm x sin 30° / c = 21 ps).
//
// steps: 0 dish · 1 orbits · 2 shell · 3 inside · 4 steer · 5 satellite
//        6 lasers · 7 gateway · 8 run
// 3D callouts hidden on the short (they crop in 9:16). Authored cameras
// where the solver can't help: your sky (a pin with context), the GEO ring (a high view so it reads round and
// uses the portrait height) and the stat (oblique down the row of delay bars).
const CAM = {
  // the laser route from the ship to Portugal
  ROUTE: { position: [1.38, 3.29, 0.6], target: [0.44, 2.45, 0.19] },
  // your dish's patch of sky, with the shell curving away around it
  SKY: { position: [1.18, 3.22, 0.92], target: [0.385, 2.432, 0.3] },
  ORBITS: { position: [0.7, 14.6, 4.9], target: [0, 2.05, 0] },
  BARS: { position: [2.45, 1.2, 2.05], target: [-0.1, 0.52, 0.15] },
};

export default {
  hook: 'Do you know how Starlink pulls internet from satellites?',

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
      title: 'How Starlink tracks satellites without moving',
      hashtags: ['#starlink', '#spacex', '#howitworks', '#3danimation', '#engineering'],
    },
  },

  short: {
    shots: [
      {
        step: 0,
        labels: [],
        frame: ['Phased-array face'],
        fill: 0.78,
        narration:
          'Do you know how Starlink pulls internet from satellites flying at twenty-seven thousand kilometres an hour? With a dish that never moves.',
      },
      { step: 0, labels: [], frame: ['Phased-array face'], fill: 0.78, push: 0.9, seconds: 2.5 },
      { step: 0, labels: [], frame: ['Phased-array face'], fill: 0.9, orbit: 15, seconds: 2.5 },
      {
        step: 1,
        labels: [],
        camera: CAM.ORBITS,
        narration:
          'First, they fly low. Just five hundred and fifty kilometres up, sixty-five times closer than a TV satellite. So your signal gets there and back in a blink.',
      },
      { step: 1, labels: [], camera: CAM.ORBITS, orbit: -12, seconds: 3 },
      {
        step: 2,
        labels: [],
        camera: CAM.SKY,
        narration:
          'But flying that low means flying fast. Each satellite crosses your sky in minutes, so it takes thousands of them to always keep one overhead.',
      },
      { step: 2, labels: [], camera: CAM.SKY, orbit: 14, push: 0.92, seconds: 3 },
      {
        step: 3,
        labels: [],
        frame: ['Circuit board'],
        fill: 0.9,
        narration:
          'So how does a flat dish keep up with that? Under the cover it’s a flat grid of over a thousand tiny antennas.',
      },
      { step: 3, labels: [], frame: ['Circuit board'], fill: 0.78, push: 0.9, orbit: -10, seconds: 3 },
      {
        step: 4,
        labels: [],
        frame: null,
        narration:
          'Here’s the part that gets me. Each antenna sends out a ripple. Fire them together and the wave goes straight up. Delay each one a little more than its neighbour, and the wave tilts.',
      },
      { step: 4, labels: [], frame: null, orbit: 10, seconds: 3 },
      { step: 4, labels: [], frame: null, push: 0.9, seconds: 3 },
      {
        step: 4,
        labels: [],
        camera: CAM.BARS,
        move: 'cut',
        narration: 'The delay? About twenty trillionths of a second.',
      },
      {
        step: 4,
        labels: [],
        frame: null,
        move: 'cut',
        narration:
          'Keep changing those delays and the beam follows a satellite across the sky, then jumps to the next one instantly.',
      },
      { step: 0, labels: [], frame: ['Phased-array face'], fill: 0.78, move: 'cut', orbit: -10, seconds: 3 },
      {
        step: 5,
        labels: [],
        frame: ['Laser terminal', 'Gateway antennas', 'Argon Hall thruster'],
        fill: 0.75,
        narration:
          'But that satellite still has to reach the internet. Over the ocean, satellites pass your data along by laser until one is above a ground station.',
      },
      { step: 6, labels: [], camera: CAM.ROUTE, move: 'cut', seconds: 3 },
      { step: 6, labels: [], camera: CAM.ROUTE, orbit: 12, seconds: 3 },
      {
        step: 7,
        labels: [],
        frame: ['Tracking dish', 'Equipment shelter'],
        fill: 0.9,
        narration: 'There it drops into ordinary fibre and joins the internet.',
      },
      { step: 7, labels: [], frame: ['Tracking dish'], fill: 0.5, push: 0.92, seconds: 2.5 },
      {
        step: 0,
        labels: [],
        frame: ['Phased-array face'],
        fill: 0.78,
        move: 'cut',
        push: 0.92,
        narration: 'The dish never moved. It aims with timing, not motors.',
      },
    ],
  },
};
