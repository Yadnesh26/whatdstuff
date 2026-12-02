// Editorial layer for video export. Short only (user request, 2026-11-17):
// captions on (verbatim rail), Follow overlay on, no end card, no sfx.
//
// Structure and hook follow the user's reference short (Hindi CC on Flight
// 15), translated to English: no legs + caught after 14 orbits -> but the plan
// was two catches (loop planted) -> two machines and the money -> booster is
// the easy part -> 27,000 km/h (the stat, hard cut) -> plasma -> tiles ->
// skydiver -> flip and catch, no legs = less weight, set down on the pad ->
// the twist: the booster was the one lost (loop closed) -> button.
// The reference's "flip at 600 m" is unconfirmed, so the line says "a few
// hundred metres up".
//
// steps: 0 caught · 1 two machines · 2 easy part (booster catch) · 3 plasma
//        4 tiles · 5 skydiver · 6 flip + catch · 7 twist
// 3D callouts hidden (they crop in 9:16). Portrait cameras authored with a
// 1080x1920 / 42° projection probe. `speed` < 1 on the catch loops keeps
// their reset point (vehicle parked low, next one high) past the end of the
// beat, since a tall portrait frame sees the parked vehicle.
const CAM = {
  HERO: { position: [2.11, 1.63, 3.29], target: [-0.05, 2.6, -0.27] },
  HERO_LOW: { position: [0.75, 0.66, 1.26], target: [-0.09, 2.35, -0.14] },
  PINS: { position: [0.66, 2.88, 0.74], target: [0.15, 2.77, 0.01] },
  STACK: { position: [3.87, 0.96, 6.13], target: [-0.02, 1.56, -0.29] },
  SEAM: { position: [1.23, 2.27, 1.62], target: [0, 2.31, 0] },
  EASY: { position: [3.49, 3.29, 3.13], target: [0.03, 3.15, 0.29] },
  EASY_IN: { position: [1.08, 2.83, 1.19], target: [0.04, 2.72, 0] },
  PLASMA: { position: [0.63, 2.97, 2.6], target: [-0.07, 2.87, 0.01] },
  PLASMA_IN: { position: [0.28, 3.01, 1.42], target: [-0.07, 2.97, 0] },
  TILES: { position: [1.62, 3.56, 3.56], target: [0.12, 1.93, 0.17] },
  TILE_IN: { position: [0.88, 2.63, 1.08], target: [0.41, 2.31, 0.17] },
  SKY: { position: [0.66, 3.3, 3.46], target: [0, 2.77, 0.03] },
  SKY_AFT: { position: [1.02, 3.21, 1.73], target: [0.45, 2.87, 0.03] },
  FLIP: { position: [3.7, 3.27, 5.5], target: [-0.02, 3.27, 0.55] },
  CATCH_IN: { position: [1.12, 2.78, 1.35], target: [0.03, 2.62, 0.01] },
  PAD: { position: [3.37, 1.24, 5.02], target: [0.19, 1.24, -0.14] },
  TWIST: { position: [3.81, 1.09, 0.46], target: [2.56, 1.71, -7.23] },
  BOOM: { position: [3.32, 0.8, -2.75], target: [2.54, 0.7, -7.18] },
};

export default {
  hook: 'This spaceship has no landing legs.',
  // the derived "SPACEX CAUGHT A STARSHIP FROM ORBIT" runs off a 9:16 frame
  titleCard: 'STARSHIP CATCH',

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
      title: 'SpaceX caught a Starship from orbit. The booster was the one that got away',
      hashtags: ['#spacex', '#starship', '#mechazilla', '#howitworks', '#3danimation'],
    },
  },

  short: {
    // cameras are authored for 9:16 already; without this the exporter adds its
    // default portrait dolly-out on top of them
    dolly: 1,
    shots: [
      // 1 · hook, verbatim from the reference, in English
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        narration:
          'This spaceship has no landing legs. On Saturday, SpaceX caught it in mid-air with two steel arms, after 14 laps of the Earth.',
      },
      { step: 0, labels: [], camera: CAM.PINS, move: 'cut', push: 0.92, seconds: 2.2 },
      { step: 3, labels: [], camera: CAM.PLASMA, move: 'cut', orbit: 8, seconds: 2 },

      // 2 · plant the loop
      {
        step: 0,
        labels: [],
        camera: CAM.HERO_LOW,
        move: 'cut',
        narration: 'Nothing had ever come back from orbit like that. But the plan was two catches.',
      },
      { step: 0, labels: [], camera: CAM.HERO, move: 'cut', orbit: -8, seconds: 2 },

      // 3 · two machines and the money
      {
        step: 1,
        labels: [],
        camera: CAM.STACK,
        move: 'cut',
        narration:
          'Two catches, because a rocket is two machines. The booster lifts off, the ship reaches orbit, and both usually get thrown away. Musk wants a launch under ten million dollars, not a hundred.',
      },
      { step: 1, labels: [], camera: CAM.SEAM, move: 'cut', push: 0.93, seconds: 3 },
      { step: 1, labels: [], camera: CAM.STACK, move: 'cut', orbit: 10, seconds: 3 },

      // 4 · the easy part
      {
        step: 2,
        labels: [],
        camera: CAM.EASY,
        move: 'cut',
        speed: 0.75,
        narration:
          'Catching the booster is the easy part. It never reaches orbit, and SpaceX had caught one three times.',
      },
      { step: 2, labels: [], camera: CAM.EASY_IN, move: 'cut', speed: 0.75, push: 0.93, seconds: 3 },

      // 5 · the stat, isolated on a hard cut
      {
        step: 3,
        labels: [],
        camera: CAM.PLASMA_IN,
        move: 'cut',
        narration: 'But the ship comes home from orbit at 27,000 kilometres an hour.',
      },
      { step: 3, labels: [], camera: CAM.PLASMA_IN, push: 0.92, seconds: 1.2 },

      // 6 · plasma
      {
        step: 3,
        labels: [],
        camera: CAM.PLASMA,
        move: 'cut',
        narration: 'So fast that the air in front can’t get out of the way, and turns to plasma.',
      },

      // 7 · tiles
      {
        step: 4,
        labels: [],
        camera: CAM.TILES,
        move: 'cut',
        narration:
          'Thousands of hexagon silica tiles shield the steel. Blowtorch on the front, cool enough to hold on the back.',
      },
      { step: 4, labels: [], camera: CAM.TILE_IN, move: 'cut', push: 0.92, seconds: 3 },

      // 8 · skydiver (the last cut starts the catch loop early, so the flip
      //     lands on "three engines relight")
      {
        step: 5,
        labels: [],
        camera: CAM.SKY,
        move: 'cut',
        narration: 'Lower down, it falls belly-first like a skydiver, steering with four flaps.',
      },
      { step: 5, labels: [], camera: CAM.SKY_AFT, move: 'cut', push: 0.94, seconds: 1.6 },
      { step: 6, labels: [], camera: CAM.FLIP, move: 'cut', speed: 0.9, seconds: 1.6 },

      // 9 · flip and catch
      {
        step: 6,
        labels: [],
        camera: CAM.FLIP,
        speed: 0.9,
        narration: 'Then three engines relight a few hundred metres up, it flips upright, and drops into the arms.',
      },
      { step: 6, labels: [], camera: CAM.CATCH_IN, move: 'cut', speed: 0.9, push: 0.94, seconds: 2.2 },

      // 10 · why no legs matters
      {
        step: 6,
        labels: [],
        camera: CAM.CATCH_IN,
        speed: 0.9,
        narration: 'No legs means less weight, and the arms set it straight on the pad.',
      },
      { step: 6, labels: [], camera: CAM.PAD, move: 'cut', speed: 0.9, seconds: 3 },

      // 11 · the twist closes the loop
      {
        step: 7,
        labels: [],
        camera: CAM.TWIST,
        move: 'cut',
        speed: 0.85,
        narration:
          'So what happened to the second catch? The booster ran low on fuel and blew up over the Gulf. The easy part got away, and the hard part came home.',
      },
      { step: 7, labels: [], camera: CAM.BOOM, move: 'cut', speed: 0.85, seconds: 4 },

      // 12 · button hands back to the hook on replay
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        move: 'cut',
        narration: 'Both halves caught. Just not on the same flight.',
      },
      { step: 0, labels: [], camera: CAM.HERO_LOW, move: 'cut', orbit: 6, seconds: 2 },
    ],
  },
};
