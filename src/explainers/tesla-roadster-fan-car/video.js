// Editorial layer for video export. Short only (user request, 2026-10-16):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// One component of the "flying" Roadster: the fan-suction floor. Hook in the
// user's own style. Loop planted in shot 1 ("the thing holding it up isn't even
// on the car"), closed in the button ("The air is holding it"). Stat isolated
// on a hard cut: about a tenth of an atmosphere ≈ four tonnes ≈ 2 g (the 2 g is
// Musk's stage figure; the pressure and tonnage are labelled estimates on the
// site). The button cuts back to the ceiling hang, which match-cuts into the
// demo (step 7 opens on the same hang): the fans switch off, it drops, flips on
// its cold-gas thrusters and lands. 'Lets go' is the last word on 'holding'.
//
// steps: 0 car · 1 ceiling (problem) · 2 fans (ghost) · 3 below · 4 wall
//        5 climb · 6 two modes · 7 demo
// 3D callouts hidden on the short (they crop in 9:16). Portrait cameras are
// authored with a 1080x1920 / 42° projection probe; the ramp is wide and the
// solver would shrink it to a strip.
const CAM = {
  CEIL_HERO: { position: [-2.89, 2.63, 2.88], target: [-0.05, 3.17, -0.03] },
  CEIL_CLOSE: { position: [-1.8, 2.92, 2.09], target: [-0.36, 3.25, 0.02] },
  CEIL_SIDE: { position: [-0.78, 2.81, 3.58], target: [0, 3.03, 0] },
  FANS: { position: [-4.48, 1.49, 2.08], target: [-1.41, -0.08, -0.06] },
  FANS_CLOSE: { position: [-3.26, 1.04, 1.48], target: [-1.86, 0.09, 0.08] },
  BELOW: { position: [5.29, 1.76, 1.16], target: [2.35, 1.61, 0.01] },
  WALL: { position: [1.81, 1.63, 3.94], target: [1.72, 1.63, 0] },
  WALL_TIGHT: { position: [2.06, 1.65, 2.96], target: [2.26, 1.65, 0] },
  DROP: { position: [-3.5, 1.08, 6], target: [0.04, 1.51, 0.05] },
  CLIMB: { position: [-1, 1.77, 7.08], target: [1.66, 1.57, 0.19] },
};

export default {
  hook: 'Do you know how Tesla’s\nflying car works?',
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
      title: 'How Tesla’s flying car hangs upside down',
      hashtags: ['#tesla', '#roadster', '#howitworks', '#3danimation', '#engineering'],
    },
  },

  short: {
    // cameras are authored for 9:16 already; without this the exporter adds its
    // default 1.35x portrait dolly-out on top of them
    dolly: 1,
    shots: [
      {
        step: 1,
        labels: [],
        camera: CAM.CEIL_HERO,
        narration:
          'Do you know how Tesla’s flying car works? Let’s see one component of it. The floor. It lets this car hang upside down from a ceiling, and the thing holding it up isn’t even on the car.',
      },
      { step: 1, labels: [], camera: CAM.CEIL_CLOSE, push: 0.92, seconds: 3 },
      { step: 1, labels: [], camera: CAM.CEIL_HERO, orbit: 10, seconds: 3 },
      {
        step: 1,
        labels: [],
        camera: CAM.CEIL_SIDE,
        move: 'cut',
        narration:
          'Up here, gravity pulls it away from the deck. Wings can’t fix that at a crawl. Even a Formula One car needs about two hundred kilometres an hour.',
      },
      { step: 1, labels: [], camera: CAM.CEIL_SIDE, orbit: -12, seconds: 3 },
      {
        step: 2,
        labels: [],
        camera: CAM.FANS,
        narration: 'So Tesla uses fans. Four of them sit in the tail. Skirts drop around the floor and box in the air underneath.',
      },
      { step: 2, labels: [], camera: CAM.FANS_CLOSE, push: 0.92, seconds: 2.5 },
      { step: 2, labels: [], camera: CAM.FANS, orbit: 12, seconds: 2.5 },
      {
        step: 3,
        labels: [],
        camera: CAM.BELOW,
        move: 'cut', // a fly-to from the fans shot swoops through the deck
        narration: 'The fans pump that box nearly empty. Any air that sneaks in under the skirts gets thrown straight back out.',
      },
      { step: 3, labels: [], camera: CAM.BELOW, push: 0.9, seconds: 3 },
      {
        step: 4,
        labels: [],
        camera: CAM.WALL,
        move: 'cut',
        narration: 'Here’s the part that gets me. The push comes from outside, from the air pressing on the roof.',
      },
      { step: 4, labels: [], camera: CAM.WALL, orbit: -10, seconds: 2.5 },
      {
        step: 4,
        labels: [],
        camera: CAM.WALL_TIGHT,
        move: 'cut',
        narration:
          'Drop the pressure under the floor by about a tenth, and that’s roughly four tonnes of push, about twice the car’s own weight.',
      },
      { step: 4, labels: [], camera: CAM.WALL_TIGHT, push: 0.93, seconds: 2.5 },
      {
        step: 5,
        labels: [],
        camera: CAM.CLIMB,
        narration: 'With twice its weight pressing it in, it can crawl up a wall and stop on the ceiling. Speed doesn’t matter.',
      },
      { step: 5, labels: [], camera: CAM.CLIMB, orbit: 8, seconds: 3 },
      {
        step: 1,
        labels: [],
        camera: CAM.CEIL_HERO,
        move: 'cut',
        narration: 'It isn’t holding on. The air is holding it.',
      },
      {
        step: 7,
        labels: [],
        camera: CAM.DROP,
        move: 'cut',
        push: 0.92,
        narration: 'Switch the fans off and it lets go. Cold-gas thrusters flip it upright for the landing.',
      },
    ],
  },
};
