// Editorial layer for video export. Short only (user request, 2026-10-22):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// PACKAGING
//   Idea:  your processor cannot read a word of code. Four lines go in, four
//          bytes come out, and the compiler rewrites your program on the way.
//   Lens:  not "it translates", but "it does your maths before the program
//          ever runs and deletes steps you asked for".
//   Loop:  "four lines into four bytes" is planted in shot 1 and closed word
//          for word in the button, which hands back to the hook on replay.
//   Stat:  without the optimizer, the same function is 10 instructions and
//          26 bytes (story.js). Isolated on its own cut.
//
// steps: 0 console · 1 lex · 2 parse · 3 check · 4 ir · 5 optimize · 6 codegen
//        · 7 bytes · 8 run
// 3D callouts hidden on the short (they crop in 9:16). No em dashes anywhere:
// ElevenLabs renders them as dead air.
// Portrait cameras, solved with a three.js projection (PerspectiveCamera(42,
// 1080/1920), station box fitted to 92% of the frame width and centred at
// y 0.45 to clear the caption rail). The bench is ~9 units long and 1.3 tall,
// so a whole-bench shot is a thin strip: every shot is one station, and the
// hero looks down the bench from its output end. Authored = dolly 1 literally.
const CAM = {
  HERO: { position: [13.11, 5.58, 7.46], target: [-0.22, 0.91, -0.54] },
  LEX: { position: [-0.7, 2.15, 6.99], target: [-2.86, 1.28, -0.22] },
  PARSE: { position: [1.36, 2.07, 6.53], target: [-0.66, 1.26, -0.21] },
  CHECK: { position: [1.7, 2.15, 6.99], target: [-0.46, 1.28, -0.22] },
  OPT: { position: [4.52, 2, 6.08], target: [2.63, 1.25, -0.21] },
  BYTES: { position: [5.87, 1.88, 5.62], target: [4.13, 1.18, -0.2] },
};

export default {
  hook: 'Your processor can’t read a single word of code.',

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
      title: 'How a compiler turns your code into 4 bytes',
      hashtags: ['#compiler', '#programming', '#coding', '#howitworks', '#3danimation'],
    },
  },

  short: {
    dolly: 1,
    shots: [
      // 1 · hook + planted loop
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        narration:
          'Your processor can’t read a single word of code. It only runs numbers. So this box turns four lines of C into four bytes.',
      },
      { step: 0, labels: [], camera: CAM.HERO, move: 'cut', orbit: 5, seconds: 3 },

      // 2 · the question + lexer
      {
        step: 1,
        labels: [],
        camera: CAM.LEX,
        move: 'cut',
        narration:
          'How? First it chops your text into tokens: keywords, names, numbers. Spaces mean nothing to it, and your comment gets thrown away.',
      },
      { step: 1, labels: [], camera: CAM.LEX, move: 'cut', push: 0.92, seconds: 2.5 },

      // 3 · parser: THEREFORE a tree
      {
        step: 2,
        labels: [],
        camera: CAM.PARSE,
        move: 'cut',
        narration:
          'Then it fits those tokens into a tree. Multiply binds tighter than add, so it sits lower and gets worked out first.',
      },
      { step: 2, labels: [], camera: CAM.PARSE, move: 'cut', orbit: -8, seconds: 2.5 },

      // 4 · checker: BUT does it make sense
      {
        step: 3,
        labels: [],
        camera: CAM.CHECK,
        move: 'cut',
        narration:
          'But does it make sense? Every name has to trace back to where you declared it. Misspell one, and the build stops right here.',
      },

      // 5 · re-hook + optimizer
      {
        step: 5,
        labels: [],
        camera: CAM.OPT,
        move: 'cut',
        narration:
          'Here’s the part that gets me. It does your maths before the program ever runs. That bonus is always three, so three times two becomes six, right now. Six steps shrink to two.',
      },
      { step: 5, labels: [], camera: CAM.OPT, move: 'cut', push: 0.9, seconds: 3 },

      // 6 · the stat, isolated on a hard cut
      {
        step: 8,
        labels: [],
        camera: CAM.HERO,
        move: 'cut',
        narration: 'Without that, the same function is ten instructions and twenty-six bytes.',
      },

      // 7 · bytes: the real instructions
      {
        step: 7,
        labels: [],
        camera: CAM.BYTES,
        move: 'cut',
        narration:
          'So it picks one real instruction, and encodes it as bytes. 8D, 47, 06, C3. That is the whole function, and all the chip will ever see.',
      },
      { step: 7, labels: [], camera: CAM.BYTES, move: 'cut', push: 0.92, seconds: 2.5 },

      // 8 · so-what + button (closes the loop word for word)
      {
        step: 8,
        labels: [],
        camera: CAM.HERO,
        move: 'cut',
        narration:
          'The compiler did maths you wrote and threw away steps you asked for, and the chip still does exactly what you said. Four lines in. Four bytes out.',
      },
      { step: 8, labels: [], camera: CAM.HERO, move: 'cut', orbit: 5, seconds: 3 },
    ],
  },
};
