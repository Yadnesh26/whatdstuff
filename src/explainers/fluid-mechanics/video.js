// Editorial layer for video export. Short only (user request, 2026-10-31):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Hook is story.js's angle: squeeze a pipe, the water speeds up, and the
// faster it flows the weaker it pushes. Loop planted in the spoken question
// ("why is the one over the narrowest part the shortest?"), closed by the
// button on that same short column ("Speed is paid for in pressure.").
// Stat isolated on a hard cut to the turbulent Reynolds tube: Re 2,300 in a
// 25 mm bore = 2300 x 1e-6 / 0.025 = 9.2 cm/s, ~15x slower than a 1.4 m/s walk.
//
// steps: 0 rig · 1 still · 2 continuity · 3 bernoulli · 4 wall · 5 reynolds
//        6 run
// 3D callouts hidden on the short (they crop in 9:16). Every callout here
// hangs off an empty Object3D anchor, so with labels hidden the auto-framer
// has no geometry to fit: every shot carries an authored camera, solved for
// 1080x1920 at the export's fixed 42° FOV with the subject lifted clear of
// the caption rail.
//
// Loop phases (a step's loop starts when its first shot does):
//   still      valve shuts 0.8-2.8 s, columns level by ~4 s
//   continuity slug in the throat ~2.7 s, fat again ~5.4 s
//   bernoulli  flow peaks at 5.5 s ("thirteen centimetres" must land near it)
//   reynolds   laminar to 4.9 s, waver from ~4 s, eddies to 13 s, peak 8.9 s
const CAM = {
  HERO: { position: [4.84, 3.05, 5.38], target: [0.11, 0.95, 0.12] },
  BENCH: { position: [0.75, 1.98, 4.78], target: [-0.61, 1.08, 0.26] },
  COLS: { position: [0.54, 1.56, 3.21], target: [-0.79, 1.12, 0.26] },
  THROAT: { position: [0.27, 1.53, 3.52], target: [-0.71, 1.14, 0.27] },
  STILL: { position: [1.12, 1.56, 3.91], target: [-0.52, 1.12, 0.26] },
  SLUG: { position: [0.09, 1.29, 2.55], target: [-0.7, 0.5, 0.29] },
  SLUG_LOW: { position: [-0.48, 0.8, 2.76], target: [-0.73, 0.5, 0.27] },
  BERN: { position: [-1.69, 1.58, 3.35], target: [-0.92, 1.12, 0.27] },
  BERN_ALL: { position: [-0.97, 1.67, 4.18], target: [-0.58, 1.09, 0.27] },
  WALL: { position: [2.17, 1.7, 1.67], target: [1.25, 1.53, 0.01] },
  WALL_CLOSE: { position: [1.96, 1.68, 1.3], target: [1.25, 1.61, 0] },
  REYN: { position: [3.09, 1.64, 3.64], target: [1.28, 1.28, 0.01] },
  REYN_LOW: { position: [2.15, 1.0, 2.01], target: [1.25, 0.9, 0] },
};

export default {
  hook: 'Squeeze a pipe and the water speeds up.',
  titleCard: 'FLUID MECHANICS',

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
      title: 'Why fast water pushes less',
      hashtags: ['#physics', '#fluidmechanics', '#bernoulli', '#howitworks', '#3danimation'],
    },
  },

  short: {
    shots: [
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        move: 'cut', // open ON the rig, not gliding in from the desktop pose
        orbit: 8,
        narration:
          'Squeeze a pipe and the water speeds up. But the faster it flows, the weaker it pushes.',
      },
      { step: 0, labels: [], camera: CAM.BENCH, push: 0.92, seconds: 2.5 },
      {
        step: 0,
        labels: [],
        camera: CAM.COLS,
        narration:
          'Each glass column measures that push. So why is the one over the narrowest part the shortest?',
      },
      { step: 0, labels: [], camera: CAM.THROAT, push: 0.9, seconds: 3 },
      {
        step: 1,
        labels: [],
        camera: CAM.STILL,
        narration: 'With the valve shut, the water sits still, so every column settles level.',
      },
      { step: 1, labels: [], camera: CAM.THROAT, orbit: -8, seconds: 2 },
      {
        step: 2,
        labels: [],
        camera: CAM.SLUG,
        narration:
          'But open it, and the water can’t pile up. The throat has less than half the room, so the water crosses it more than twice as fast.',
      },
      { step: 2, labels: [], camera: CAM.SLUG_LOW, orbit: -10, seconds: 3 },
      { step: 2, labels: [], camera: CAM.SLUG, push: 0.9, seconds: 3 },
      {
        step: 3,
        labels: [],
        camera: CAM.BERN_ALL,
        narration:
          'Here’s the catch. Where water speeds up, its pressure drops, and the throat column sinks thirteen centimetres. Speeding up takes a harder push from behind.',
      },
      { step: 3, labels: [], camera: CAM.BERN, push: 0.9, seconds: 4 },
      { step: 3, labels: [], camera: CAM.BERN_ALL, orbit: 10, seconds: 3 },
      {
        step: 4,
        labels: [],
        camera: CAM.WALL,
        narration:
          'But the walls fight back. Water touching the glass doesn’t move, so the middle runs twice the average speed.',
      },
      { step: 4, labels: [], camera: CAM.WALL_CLOSE, push: 0.92, seconds: 3 },
      {
        step: 5,
        labels: [],
        camera: CAM.REYN,
        narration:
          'Go faster still and the order breaks. A straight thread of dye wobbles, then bursts into swirls.',
      },
      { step: 5, labels: [], camera: CAM.REYN_LOW, seconds: 3 },
      {
        step: 5,
        labels: [],
        camera: CAM.REYN_LOW,
        move: 'cut',
        push: 0.9,
        narration: 'In a tube the width of a coin, that’s just nine centimetres a second.',
      },
      { step: 5, labels: [], camera: CAM.REYN, orbit: 12, seconds: 2.5 },
      {
        step: 5,
        labels: [],
        camera: CAM.WALL_CLOSE,
        move: 'cut',
        narration: 'Fifteen times slower than you walk. It’s why a trickle from your tap looks like glass.',
      },
      {
        step: 0,
        labels: [],
        camera: CAM.THROAT,
        move: 'cut',
        push: 0.92,
        narration: 'Squeeze a pipe, and that short column is the bill. Speed is paid for in pressure.',
      },
    ],
  },
};
