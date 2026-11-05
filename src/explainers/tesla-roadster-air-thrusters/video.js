// Editorial layer for video export. Short only (user request, 2026-10-18):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Angle: it flies with no fuel; the rocket is a bottle of squeezed air. Loop
// planted in shot 1 ("it doesn't burn any fuel at all"), closed in the button
// ("No fuel. Just air, squeezed very hard."), which replays into the hook.
// Stat on a hard cut: ~250 kg of air, gone in ~5 s (Moravy). 80 kN is Tesla's;
// 380× is the 5,500 psi photo readout.
//
// steps: 0 hover · 1 inside · 2 tank · 3 fill · 4 nozzle · 5 thrust · 6 cold
//        7 follow the air (nose jets turn it, corners flip it) · 8 budget
// 3D callouts hidden on the short (they crop in 9:16). Portrait cameras are
// authored with a 1080x1920 / 42° projection probe; dolly 1 keeps them literal.
const CAM = {
  HERO: { position: [-2.81, 0.8, 4.16], target: [-0.05, 0.11, 0.03] },
  INSIDE: { position: [-3.96, 1.74, 2.68], target: [-0.16, -0.16, 0.02] },
  TANK: { position: [1.55, 0.94, 1.71], target: [-0.2, 0.43, -0.05] },
  FILL: { position: [1.71, 1.59, 3.69], target: [-0.54, 0.26, 0.01] },
  NOZZLE: { position: [2.2, 0.8, 2.02], target: [0.58, 0.36, -0.06] },
  THRUST: { position: [-5, 1.08, -4.58], target: [-0.57, -0.22, 0.11] },
  COLD: { position: [2.9, 0.91, 2.59], target: [0.98, 0.32, -0.09] },
  JETS: { position: [4.23, 2.44, 5.2], target: [0.09, 0.26, 0.14] },
  BUDGET: { position: [2.88, 0.98, 4.66], target: [0.04, 0.36, 0.03] },
};

export default {
  hook: 'Do you know how Tesla’s\nflying car flies?',
  titleCard: 'TESLA ROADSTER',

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
      title: 'Tesla’s flying car runs on air',
      hashtags: ['#tesla', '#roadster', '#howitworks', '#3danimation', '#physics'],
    },
  },

  short: {
    dolly: 1,
    shots: [
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        dolly: 0.85,
        narration: 'Do you know how Tesla’s flying car flies? Let’s look inside, because it doesn’t burn any fuel at all.',
      },
      { step: 0, labels: [], camera: CAM.HERO,
        dolly: 0.85, orbit: 12, seconds: 2.5 },
      {
        step: 1,
        labels: [],
        camera: CAM.INSIDE,
        dolly: 0.85,
        move: 'cut',
        narration: 'Where the passenger seat should be, there’s a tank. It’s full of air, squeezed to about three hundred and eighty times normal pressure.',
      },
      { step: 2, labels: [], camera: CAM.TANK, push: 0.92, seconds: 3 },
      {
        step: 3,
        labels: [],
        camera: CAM.FILL,
        move: 'cut',
        narration: 'Pumping it in takes hours. But open a valve, and it all rushes out through a nozzle that narrows, then flares.',
      },
      { step: 4, labels: [], camera: CAM.NOZZLE, seconds: 3 },
      {
        step: 4,
        labels: [],
        camera: CAM.NOZZLE,
        push: 0.9,
        narration: 'At the narrowest point the air hits the speed of sound. The flare lets it go faster still, about twice that.',
      },
      {
        step: 5,
        labels: [],
        camera: CAM.THRUST,
        dolly: 0.72,
        move: 'cut',
        narration: 'Throw air backwards that hard and the car shoots forwards. Tesla says over eighty kilonewtons.',
      },
      {
        step: 7,
        labels: [],
        camera: CAM.JETS,
        dolly: 0.85,
        move: 'cut',
        narration: 'Here’s the part that gets me. The same air is piped to ten nozzles. Fire one in the nose, and the nose swings. Fire the corners on one side, and it flips.',
      },
      { step: 7, labels: [], camera: CAM.JETS,
        dolly: 0.85, orbit: 10, seconds: 4 },
      {
        step: 6,
        labels: [],
        camera: CAM.COLD,
        move: 'cut',
        narration: 'That white cloud isn’t smoke, either. The air gets so cold it freezes the moisture around it.',
      },
      {
        step: 8,
        labels: [],
        camera: CAM.BUDGET,
        dolly: 0.95,
        move: 'cut',
        narration: 'The catch? Two hundred and fifty kilos of air, gone in about five seconds.',
      },
      {
        step: 8,
        labels: [],
        camera: CAM.BUDGET,
        dolly: 0.95,
        orbit: 10,
        narration: 'No fuel. Just air, squeezed very hard.',
      },
    ],
  },
};
