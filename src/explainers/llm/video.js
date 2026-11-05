// Editorial layer for video export. Short only (user request, 2026-10-20):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Angle from story.js: a chatbot is a file of numbers nobody wrote, and all it
// does is guess the next word. That loop is planted in the hook and closed
// word for word in the button ("A file of numbers. Guessing the next word."),
// which also sets up the hook on replay. Stat isolated on a hard cut to the
// falling error curve: fifteen trillion guesses (Llama 3 trained on 15T+
// tokens, one next-token guess each).
//
// steps: 0 node · 1 weights · 2 tokens · 3 layers · 4 predict · 5 train
//        6 hall · 7 tune · 8 run
// 3D callouts hidden on the short (they crop in 9:16). Every shot carries an
// authored camera solved for 1080x1920 / 42° (the label anchors are mostly
// empty Object3Ds, which blinds the auto-framer once labels are hidden).
//
// Loop-phase sync: the training step's lap shows the wrong guess at ~1.3s and
// the error ripple from ~3.8s after its first activation, so step 5 is entered
// on "They started random." — the guess then lands under "guessed what came
// next" and the ripple under "nudged all seventy billion numbers".
const CAM = {
  NODE: { position: [4.29, 2.37, 5.37], target: [0.31, 0.16, 0.35] },
  NODE2: { position: [-4.47, 2.63, 4.98], target: [-0.06, 0.05, 0.11] },
  CABLE: { position: [-0.45, 1.25, 3.79], target: [1.31, 0.29, 1.08] },
  STACK: { position: [-4.78, 3.78, 7.35], target: [-0.08, 0.8, 0.15] },
  STACK2: { position: [4.98, 3.24, 7.29], target: [0.08, 0.79, 0.12] },
  TOPCELLS: { position: [-2.8, 5.1, 4.68], target: [-0.09, 2.17, 0.16] },
  TOKENS: { position: [-2.17, 1.58, 5.7], target: [-0.12, 0.97, 0.78] },
  COLS: { position: [-1.15, 1.42, 3.27], target: [0.53, 1.15, 0.77] },
  LAYERS: { position: [-3.36, 2.29, 6.27], target: [0.03, 1.67, 0.56] },
  PREDICT: { position: [-0.87, 2.99, 5.84], target: [1.24, 2.23, 0.56] },
  ROW: { position: [-0.4, 1.82, 3.82], target: [0.93, 0.82, 0.83] },
  TRAIN: { position: [-3.94, 2.76, 7.41], target: [0.03, 1.49, 0.1] },
  DOC: { position: [-1.6, 3.42, 6.09], target: [-0.13, 2.56, 0.21] },
  DISP: { position: [0.42, 0.72, 2.25], target: [0.86, 0.56, 0.86] },
  HALL: { position: [-2.5, 2.6, 7.5], target: [0.3, 2.2, -3] },
};

export default {
  hook: 'Every chatbot you use is a file of numbers nobody wrote.',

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
      title: 'How ChatGPT-style AI actually works',
      hashtags: ['#ai', '#llm', '#chatgpt', '#howitworks', '#3danimation'],
    },
  },

  short: {
    shots: [
      {
        step: 0,
        labels: [],
        camera: CAM.NODE,
        push: 0.93,
        narration:
          'Every chatbot you use is a file of numbers nobody wrote. And all it does is guess the next word.',
      },
      { step: 0, labels: [], camera: CAM.NODE2, move: 'cut', orbit: 12, seconds: 2.5 },
      {
        step: 0,
        labels: [],
        camera: CAM.CABLE,
        move: 'cut',
        push: 0.9,
        narration: 'Your question races down a cable to a box like this.',
      },
      {
        step: 1,
        labels: [],
        camera: CAM.STACK,
        narration:
          'Inside there’s no database and no rules, just seventy billion numbers spread across eight chips.',
      },
      { step: 1, labels: [], camera: CAM.TOPCELLS, move: 'cut', push: 0.9, seconds: 2.5 },
      { step: 1, labels: [], camera: CAM.STACK2, move: 'cut', orbit: -10, seconds: 2.5 },
      {
        step: 2,
        labels: [],
        camera: CAM.TOKENS,
        narration: 'So how does a pile of numbers answer you?',
      },
      {
        step: 2,
        labels: [],
        camera: CAM.COLS,
        move: 'cut',
        push: 0.92,
        narration: 'First, your words get chopped into tokens. Each token becomes a column of eight thousand numbers.',
      },
      {
        step: 3,
        labels: [],
        camera: CAM.LAYERS,
        narration:
          'Then those columns climb through eighty layers. In each one, every word looks back at the words before it and borrows what it needs.',
      },
      { step: 3, labels: [], camera: CAM.LAYERS, orbit: 14, push: 0.92, seconds: 3 },
      {
        step: 4,
        labels: [],
        camera: CAM.PREDICT,
        orbit: 10,
        narration:
          'At the top, it scores every token it knows and picks one. For the next word, it climbs all over again.',
      },
      { step: 4, labels: [], camera: CAM.ROW, move: 'cut', push: 0.92, seconds: 3.5 },
      {
        step: 3,
        labels: [],
        camera: CAM.LAYERS,
        move: 'cut',
        orbit: -12,
        narration: 'But here’s the wild part. Nobody chose those numbers.',
      },
      {
        step: 5,
        labels: [],
        camera: CAM.TRAIN,
        move: 'cut',
        narration: 'They started random.',
      },
      {
        step: 5,
        labels: [],
        camera: CAM.DOC,
        move: 'cut',
        narration: 'The model read real text and guessed what came next.',
      },
      {
        step: 5,
        labels: [],
        camera: CAM.TRAIN,
        move: 'cut',
        push: 0.92,
        narration: 'Every wrong guess nudged all seventy billion numbers a tiny bit.',
      },
      {
        step: 5,
        labels: [],
        camera: CAM.DISP,
        move: 'cut',
        narration: 'It made that guess fifteen trillion times.',
      },
      {
        step: 6,
        labels: [],
        camera: CAM.HALL,
        move: 'cut',
        orbit: 10,
        narration: 'The biggest version kept sixteen thousand GPUs busy for weeks.',
      },
      {
        step: 5,
        labels: [],
        camera: CAM.TRAIN,
        move: 'cut',
        orbit: 12,
        narration: 'So when it sounds like it knows things, that’s a guess shaped by everything it read.',
      },
      {
        step: 8,
        labels: [],
        camera: CAM.NODE,
        move: 'cut',
        push: 0.9,
        narration: 'A file of numbers. Guessing the next word.',
      },
    ],
  },
};
