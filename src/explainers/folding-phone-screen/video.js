// Editorial layer for video export. Short only (user request, 2026-10-23):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Angle from story.js: the screen survives folding because its ~10 layers
// slide like the pages of a book. Loop planted in shot 1 ("the secret is on
// your bookshelf"), closed in the button ("It folds like a book"), and the
// button hands back into the hook on replay. Stat isolated on a hard cut onto
// the sliding fold: about ten percent down to about one (an illustrative
// calculation, worded as approximate).
//
// steps: 0 overview · 1 stack · 2 pages · 3 waterdrop · 4 gears · 5 plate
//        6 finale
// Loop sync: a step's loop opens at phase 0 when first shown, so per-shot
// `speed` stretches the scene clock to land each line on its picture — the
// glued fold under shot 3's line, the sliding fold (fanned ends) under shot
// 4's, and a near-freeze on that sliding pose for the stat.
// 3D callouts hidden on the short (they crop in 9:16); the stat lives in
// the caption rail. Portrait cameras authored with a 1080x1920 / 42° solver.
const CAM = {
  HERO: { position: [4.13, 6.05, 9], target: [0.09, 0.08, 0.35] },
  HERO_CLOSE: { position: [6.44, 3.7, 4.69], target: [-0.1, 0.15, 0.11] },
  HERO_LOW: { position: [-6.33, 3.11, 9.05], target: [-0.1, 0, 0.16] },
  STACK: { position: [5.44, 3.52, 6.36], target: [0.19, 0.22, 0.11] },
  STACK_MACRO: { position: [2.79, 1.23, 3.49], target: [0.97, 0.46, 0.32] },
  U: { position: [1.03, 1.42, 4.19], target: [-0.07, 0.51, 0.08] },
  U_APEX: { position: [0, 0.54, 3.4], target: [0, 0.12, 0.45] },
  U_TOPS: { position: [1.75, 3.39, 3.88], target: [0.02, 1.01, 0.16] },
  HINGE: { position: [1.53, 2.02, 6.19], target: [0, 0.76, 0.47] },
  HINGE_LOOP: { position: [0, 0.64, 3.29], target: [0, 0.41, 0.66] },
  GEARS: { position: [0.24, 0.53, 2.53], target: [0, 0.23, 0.84] },
  PLATE: { position: [5.46, 3.93, 6.38], target: [0.21, 0.12, 0.13] },
  PLATE_CREASE: { position: [0.88, 2.02, 3.7], target: [0, 0.43, 0.42] },
  FINALE: { position: [-4.85, 6.65, 8.46], target: [-0.17, 0.09, 0.36] },
};

export default {
  hook: 'Do you know how this screen folds in half and doesn’t break?',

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
      title: 'How a folding phone bends glass in half without breaking it',
      hashtags: ['#foldablephone', '#iphone', '#howitworks', '#3danimation', '#tech'],
    },
  },

  short: {
    // cameras are authored for 9:16 already; without this the exporter adds its
    // default portrait dolly-out on top of them
    dolly: 1,
    shots: [
      // 1 · hook + planted loop
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        narration:
          'Do you know how this screen folds in half and doesn’t break? It’s glass, and glass should crack the first time you close it. This one lasts for years, and the secret is on your bookshelf.',
      },
      { step: 0, labels: [], camera: CAM.HERO_CLOSE, move: 'cut', push: 1.06, seconds: 2.5 },
      { step: 0, labels: [], camera: CAM.HERO_LOW, move: 'cut', orbit: 10, seconds: 2.5 },

      // 2 · the layers (the hook already asked the question)
      {
        step: 1,
        labels: [],
        camera: CAM.STACK,
        move: 'cut',
        speed: 0.6,
        narration:
          'Zoom in, and it isn’t one sheet. It’s about ten layers: a plastic cover, thin glass, the screen, more glass, and a titanium plate.',
      },
      { step: 1, labels: [], camera: CAM.STACK_MACRO, move: 'cut', push: 0.92, speed: 0.6, seconds: 3 },
      { step: 1, labels: [], camera: CAM.STACK, move: 'cut', orbit: 12, speed: 0.6, seconds: 2.5 },

      // 3 · glued solid: the glass runs hot
      {
        step: 2,
        labels: [],
        camera: CAM.U,
        move: 'cut',
        speed: 0.57,
        narration:
          'But bending anything thick stretches its outside. Glued into one solid block, the glass would stretch way past its limit.',
      },
      { step: 2, labels: [], camera: CAM.U_APEX, move: 'cut', push: 0.92, speed: 0.57, seconds: 3 },

      // 4 · sliding: the ends fan out like pages
      {
        step: 2,
        labels: [],
        camera: CAM.U_TOPS,
        move: 'cut',
        speed: 0.45,
        narration: 'So the layers aren’t glued solid. Soft, clear glue lets each one slide, like the pages of a book.',
      },
      { step: 2, labels: [], camera: CAM.U, move: 'cut', orbit: -10, speed: 0.45, seconds: 3 },

      // 5 · the stat, isolated on a hard cut, the sliding pose held
      {
        step: 2,
        labels: [],
        camera: CAM.U_APEX,
        move: 'cut',
        speed: 0.05,
        narration: 'That one slide drops the stretch in the glass from roughly 10% to about 1%.',
      },

      // 6 · re-hook: the teardrop
      {
        step: 3,
        labels: [],
        camera: CAM.HINGE,
        move: 'cut',
        speed: 0.5,
        narration:
          'Here’s the part that gets me. It never folds sharp. Inside the hinge, the screen curls into a teardrop, so the halves still close flat.',
      },
      { step: 3, labels: [], camera: CAM.HINGE_LOOP, move: 'cut', push: 0.92, speed: 0.5, seconds: 3 },

      // 7 · gears
      {
        step: 4,
        labels: [],
        camera: CAM.GEARS,
        move: 'cut',
        narration: 'To make that work, gears in the spine keep both halves in perfect step.',
      },
      { step: 4, labels: [], camera: CAM.GEARS, push: 0.9, seconds: 1.5 },

      // 8 · so-what: the crease
      {
        step: 5,
        labels: [],
        camera: CAM.PLATE_CREASE,
        move: 'cut',
        narration: 'It’s not perfect, though. A crease thinner than a hair is there from day one.',
      },
      { step: 5, labels: [], camera: CAM.PLATE, move: 'cut', orbit: 10, seconds: 2 },

      // 9 · button closes the loop and hands back to the hook
      {
        step: 6,
        labels: [],
        camera: CAM.FINALE,
        move: 'cut',
        narration: 'Ten layers, sliding like pages. It folds like a book, not a board.',
      },
      { step: 6, labels: [], camera: CAM.HERO, move: 'cut', orbit: 8, seconds: 2 },
    ],
  },
};
