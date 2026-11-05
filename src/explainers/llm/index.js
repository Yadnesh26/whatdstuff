import meta from './meta.js';
import { buildLlm } from './model.js';
import { defineExplainer } from '../../framework/index.js';
import { clamp01, win } from '../../framework/motion.js';

// Zoom-in / reveal: the sealed GPU node (question in, reply out), lid off to
// the GPUs and the weights rising out of their memory, then one token's trip
// through those weights (tokens → 80 layers → odds → append), then where the
// numbers came from (pretraining nudges, the hall, preference tuning), and the
// sealed node again running fast. Every step drives the model through
// handles.pose(), which resets ALL state to defaults before applying the
// step's own values, so nothing leaks between steps. Each lap is one linear
// tween whose pose at u=0 equals the pose at u=1: chat cycles and fans advance
// whole laps, every reveal fades back out before the wrap. Key moments land
// near u=0.30 / 0.60 — the instants review-shots and the label gate sample.

const loop = (duration, fn) => ({ tl, handles }) => {
  const s = { t: 0 };
  tl.add(s, {
    t: 1,
    duration,
    ease: 'linear',
    onUpdate: () => handles.pose(fn(Math.min(s.t, 0.99999))),
  });
};

const out = (u, a, b) => 1 - win(u, a, b);

const sealed = (u, laps) => ({ reveal: 0, chat: u * laps, bubbles: 1, fans: u * laps * 6 });

const inside = (u) => {
  const up = clamp01((u - 0.02) / 0.26);
  const down = win(u, 0.84, 0.98);
  return {
    reveal: 1,
    fans: u * 6,
    lattice: u < 0.84 ? up : 1 - down,
    hbm: win(u, 0.01, 0.05) * out(u, 0.3, 0.4) + win(u, 0.84, 0.88) * out(u, 0.94, 0.99),
  };
};

const tokens = (u) => ({
  reveal: 1,
  fans: u * 6,
  lattice: 1,
  latDim: 0.22,
  tokens: u < 0.86 ? 1.2 * clamp01((u - 0.03) / 0.5) : 1.2 * out(u, 0.86, 0.98),
  cols: 1,
});

const layers = (u) => {
  let rise;
  if (u < 0.25) rise = 0.5 * win(u, 0.03, 0.25);
  else if (u < 0.7) rise = 0.5;
  else if (u < 0.92) rise = 0.5 + 0.5 * win(u, 0.7, 0.86);
  else rise = 0;
  return {
    reveal: 1,
    fans: u * 6,
    lattice: 1,
    latDim: 0.3,
    tokens: 1.2,
    cols: 1 - win(u, 0.86, 0.91) + win(u, 0.94, 0.99),
    rise,
    ctx: u < 0.92 ? clamp01(rise * 1.6 - 0.3) : 0,
    attn: win(u, 0.27, 0.45) * out(u, 0.66, 0.72),
  };
};

const predict = (u) => {
  const fade = out(u, 0.88, 0.98);
  return {
    reveal: 1,
    fans: u * 6,
    lattice: 1,
    latDim: 0.3,
    tokens: 1.2,
    cols: 1,
    rise: 1,
    ctx: 1,
    predict: win(u, 0.04, 0.22) * fade,
    pick: win(u, 0.24, 0.32) * fade,
    drop: clamp01((u - 0.34) / 0.2),
    dropOut: win(u, 0.86, 0.96),
    feed: u > 0.56 && u < 0.84 ? (u - 0.56) / 0.28 : -1,
  };
};

const train = (u) => ({
  reveal: 1,
  fans: u * 6,
  lattice: 1,
  train: win(u, 0, 0.08) * out(u, 0.9, 0.99),
  guess: win(u, 0.14, 0.2),
  truth: win(u, 0.4, 0.45),
  flash: win(u, 0.2, 0.24) * out(u, 0.34, 0.38) + 0.6 * win(u, 0.42, 0.45) * out(u, 0.52, 0.58),
  ripple: u > 0.42 && u < 0.78 ? (u - 0.42) / 0.36 : -1,
  loss: u < 0.88 ? clamp01((u - 0.04) / 0.8) : 0,
});

const hall = (u) => ({ reveal: 0, hall: 1, hallPhase: u * 2, fans: u * 6, chat: u * 2, bubbles: 0 });

const tune = (u) => ({
  reveal: 1,
  fans: u * 6,
  lattice: 1,
  tune: win(u, 0, 0.08) * out(u, 0.9, 0.99),
  prefer: win(u, 0.18, 0.26) * out(u, 0.86, 0.94),
  ripple: u > 0.32 && u < 0.66 ? (u - 0.32) / 0.34 : -1,
  ripAmp: 0.45,
});

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildLlm({ scene });
  },

  steps: [
    {
      id: 'node',
      heading: '1 · Your question goes to a box',
      body: 'Ask a chatbot something and your words travel down a cable to a server like this one: eight GPUs in a metal box. The answer comes back one small piece at a time, which is why replies seem to type themselves. Watch the pulses: the question goes in, and each pulse coming out is one more piece of the reply.',
      hint: 'Drag to orbit · scroll to open it up.',
      camera: { position: [-4.55, 3.16, 5.97], target: [-0.43, 0.45, -0.35] },
      focus: ['Fibre in: your message'],
      dofAperture: 0.00002,
      onEnter: ({ handles }) => {
        handles.pose(sealed(0, 1));
        handles.setLabels('exterior');
      },
      timeline: loop(9000, (u) => sealed(u, 1)),
    },
    {
      id: 'weights',
      heading: '2 · No database, no rules',
      body: 'Take the lid off and there is nothing to look anything up in. Each GPU is ringed by stacks of fast memory, and together they hold one file: 70 billion numbers, about 140 GB. No single GPU can hold that much, so every layer is sliced eight ways, one slice over each chip. Those numbers are the whole model.',
      hint: 'Llama 3 70B. Each sheet is one layer; the cell colours are illustrative.',
      camera: { position: [-3.22, 4.55, 4.9], target: [-0.74, 1.18, -0.37] },
      focus: ['Weights: 70 billion numbers'],
      dofAperture: 0.00004,
      onEnter: ({ handles }) => {
        handles.pose(inside(0));
        handles.setLabels('inside');
      },
      timeline: loop(8000, inside),
    },
    {
      id: 'tokens',
      heading: '3 · Words become columns of numbers',
      body: 'The model never sees letters. Your text is chopped into tokens, whole words or pieces of words, from a fixed menu of about 128,000. Each token then pulls its own row of 8,192 numbers out of the file. From here on, that column is the token.',
      hint: 'Every column really has 8,192 cells. Amber cells are positive numbers, blue are negative.',
      camera: { position: [-2.87, 2.6, 4.75], target: [-1.01, 1.25, 0.2] },
      focus: ['8,192 numbers per token'],
      dofAperture: 0.00006,
      onEnter: ({ handles }) => {
        handles.pose(tokens(0));
        handles.setLabels('tokens');
      },
      timeline: loop(7000, tokens),
    },
    {
      id: 'layers',
      heading: '4 · Eighty layers of looking back',
      body: 'The columns climb through 80 identical layers. In each one, every token scores the tokens before it and blends in the ones that matter: here “Light” leans hardest on “blue” and “sky”. A small network then reworks each column, and it moves up a layer. By the top, every column carries the meaning of the whole sentence.',
      hint: 'Attention percentages are illustrative. Each layer runs 64 of these side by side.',
      camera: { position: [-1.99, 2.72, 5.4], target: [-0.62, 1.93, 0.28] },
      focus: ['Attention from "Light"'],
      dofAperture: 0.00004,
      onEnter: ({ handles }) => {
        handles.pose(layers(0));
        handles.setLabels('layers');
      },
      timeline: loop(9000, layers),
    },
    {
      id: 'predict',
      heading: '5 · Score, pick, append',
      body: 'At the top, only the last column matters. It is scored against all 128,000 tokens on the menu, and the scores become odds. “from” wins this time, though “scatters” had a real chance. The winner joins the end of the line, and the next trip through the stack looks back over everything, including it.',
      hint: 'Odds are illustrative. A 300-token reply is 300 trips through all 80 layers.',
      camera: { position: [-1.71, 3.36, 6.1], target: [-0.55, 1.91, 0.3] },
      focus: ['Next-token odds'],
      dofAperture: 0.00006,
      onEnter: ({ handles }) => {
        handles.pose(predict(0));
        handles.setLabels('predict');
      },
      timeline: loop(7500, predict),
    },
    {
      id: 'train',
      heading: '6 · Nobody wrote the numbers',
      body: 'They start out random. Training shows the model real text with the next token hidden, and it guesses. Here it says “sea”; the answer was “air”. The size of that miss flows back down through all 80 layers, nudging every number a hair toward a better guess. Repeat across 15 trillion tokens and the error falls.',
      hint: 'Real training nudges after batches of millions of tokens, not after one guess.',
      camera: { position: [-2.8, 2.86, 5.72], target: [-0.69, 1.54, 0.04] },
      focus: ['Error flows back down'],
      dofAperture: 0.00004,
      onEnter: ({ handles }) => {
        handles.pose(train(0));
        handles.setLabels('train');
      },
      timeline: loop(9000, train),
    },
    {
      id: 'hall',
      heading: '7 · A building full of boxes',
      body: 'One box can run the finished model. Making it takes far more. Meta trained the biggest Llama 3 on 16,384 GPUs at once: 2,048 boxes like this one, all working on the same file, in step, for weeks on end.',
      hint: 'The racks shown are a representative slice of the hall.',
      camera: { position: [-3.6, 3.4, 8.2], target: [2.6, 2.3, -6] },
      focus: ['2,048 nodes · 16,384 GPUs'],
      dofAperture: 0.00002,
      onEnter: ({ handles }) => {
        handles.pose(hall(0));
        handles.setLabels('hall');
      },
      timeline: loop(6000, hall),
    },
    {
      id: 'tune',
      heading: '8 · Teaching it to answer',
      body: 'After all that, the model only continues text. Ask it a question and it may just write more questions, like answer A. So it gets a second, much smaller round of training: example conversations first, then people picking the better of two answers. The same numbers get nudged again, toward answers like B.',
      hint: 'Answers shown are illustrative.',
      camera: { position: [-2.81, 3.03, 5.75], target: [-0.67, 1.7, 0.01] },
      focus: ['Picked by a person'],
      dofAperture: 0.00004,
      onEnter: ({ handles }) => {
        handles.pose(tune(0));
        handles.setLabels('tune');
      },
      timeline: loop(8000, tune),
    },
    {
      id: 'run',
      heading: '9 · One file. One word at a time.',
      body: 'That is the whole machine: a file of numbers nobody wrote, run once for every token it says. What feels like a mind that knows things is 70 billion numbers, shaped by guessing the next word trillions of times.',
      hint: 'Drag to orbit while it runs.',
      camera: { position: [-4.93, 2.71, 5.62], target: [-0.44, 0.46, -0.38] },
      freeOrbit: true,
      focus: [],
      dofAperture: 0.00002,
      onEnter: ({ handles }) => {
        handles.pose(sealed(0, 2));
        handles.setLabels(false);
      },
      timeline: loop(6000, (u) => sealed(u, 2)),
    },
  ],
});
