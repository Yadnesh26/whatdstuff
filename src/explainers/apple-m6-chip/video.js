// Editorial layer for video export. Short only (user request, 2026-11-26):
// captions on (verbatim rail + title card), Follow overlay on (the request said
// "follow overlay"), no end card (not asked), no sfx.
//
// VOICE: Fish Audio "Ethan" (536d3a5e000945adb7038665781a4aca), the channel's
// pick while ElevenLabs is out of quota. render.mjs cannot pick the Fish
// engine, so the take is made by hand and the cache hash stamped (see memory:
// fish-voice-export):
//   node scripts/make-narration.mjs apple-m6-chip --format short --engine fish \
//     --voice 536d3a5e000945adb7038665781a4aca --speed 1.0
//   (stamp renders/apple-m6-chip/audio/short-narration.hash)
//   node scripts/render.mjs apple-m6-chip --skip-narration --port 5174
//   node scripts/add-follow-overlay.mjs renders/apple-m6-chip/short-final.mp4 --force
//
// Angle (story.js): one memory pool, read by every engine, nothing copied.
// Loop planted in line 2 ("nobody waits for a copy"), closed word for word by
// the button over the opening hero shot, so the replay lands on the hook.
// Stat (170 GB/s) gets its own hard cut onto the lanes.
//
// steps: 0 package · 1 gap · 2 floorplan · 3 handoff · 4 bandwidth ·
//        5 neural-core (insert) · 6 dual · 7 run
// In-scene callouts hidden on every shot (`labels: []`): right-anchored pills
// get cut by the 9:16 crop (the default for shorts since the dishwasher short).
// Cameras authored for 1080x1920 / 42° from world boxes (plain-Node three.js
// solve), with the package unrotated (the model no longer spins).
const CAM = {
  HERO: { position: [-2.54, 5.68, 3.63], target: [-0.2, -0.13, 0.29] },
  HERO_LOW: { position: [-4.38, 3.88, 2.89], target: [-0.34, -0.26, 0.06] },
  DIE: { position: [-1.96, 2.84, 2.95], target: [-0.63, 0.02, 0.11] },
  MEM: { position: [4.35, 3.53, 2.51], target: [0.92, 0.02, 0.1] },
  GAP: { position: [0.55, 1.23, 2.87], target: [0.12, 0.04, 0.47] },
  FLOOR: { position: [-1.26, 3.49, 1.84], target: [-0.63, 0.06, 0.12] },
  FLOOR_NE: { position: [-0.67, 1.76, 1.3], target: [-0.42, 0.09, 0.37] },
  FLOOR_GPU: { position: [-2.39, 2.26, 0.71], target: [-1.06, 0.07, -0.05] },
  HANDOFF: { position: [-1.5, 5.51, 4.44], target: [-0.04, 0.03, 0.42] },
  BLOCK: { position: [1.94, 2.24, 2.53], target: [0.86, 0.07, 0.65] },
  LANES: { position: [1.66, 4.07, 3.65], target: [0.4, 0, 0.21] },
  LANES_TIGHT: { position: [1.86, 2.05, 2.85], target: [0.22, 0.04, 0.49] },
  INS: { position: [-1.11, 4.17, 2.97], target: [-0.39, 1.08, 0.29] },
  INS_TIGHT: { position: [-1.42, 2.91, 1.92], target: [-0.42, 1.11, 0.19] },
  INS_FULL: { position: [-1.34, 2.74, 3.91], target: [-0.36, 0.56, 0.27] },
  DUAL: { position: [-0.96, 5.35, 4], target: [0, 0.05, 0.41] },
  DUAL_NE: { position: [-0.16, 1.72, 1.35], target: [-0.42, 0.09, 0.37] },
};

// every shot: callouts hidden, authored camera used literally
const S = (step, camera, extra = {}) => ({ step, labels: [], camera, dolly: 1, move: 'cut', ...extra });

export default {
  hook: 'A new Mac has no graphics memory.',

  titleCard: 'APPLE M6 CHIP',

  render: {
    formats: ['short'],
    captions: true,
    titleCard: true,
    followOverlay: { short: true },
    speed: 1.0,
    fps: 30,
  },

  platforms: {
    shorts: {
      title: 'Apple’s M6 has no graphics memory. Here’s why that’s the point',
      hashtags: ['#apple', '#m6', '#mac', '#unifiedmemory', '#howitworks', '#3danimation'],
    },
  },

  short: {
    shots: [
      // 1 · hook over the whole sealed package (the replay's landing point)
      S(0, CAM.HERO, {
        narration: 'A new Mac has no graphics memory. Its GPU, its CPU and its AI engine all share one pool.',
      }),
      S(0, CAM.DIE, { push: 0.94, seconds: 1.6 }),
      S(0, CAM.MEM, { push: 0.94 }),

      // 2 · stakes + the planted loop
      S(1, CAM.GAP, {
        narration: 'On a gaming PC, data gets copied over to the graphics card first. On Apple’s M6, nobody waits for a copy.',
      }),
      S(1, CAM.LANES_TIGHT, { push: 0.94 }),

      // 3 · the question, over the lanes running
      S(4, CAM.LANES, { narration: 'So how does one pool keep three engines fed?' }),

      // 4 · the package
      S(0, CAM.HERO_LOW, {
        narration:
          'Here’s the chip. The mirror-dark slab is the processor. Those two black tiles are all of the Mac’s memory, sitting just millimetres away.',
      }),
      S(0, CAM.DIE, { push: 0.92, seconds: 1.6 }),
      S(1, CAM.MEM, { push: 0.94 }),

      // 5 · the floorplan
      S(2, CAM.FLOOR, {
        narration:
          'Look through the silicon, and that one die holds a twelve-core CPU, a twelve-core GPU, and two sixteen-core Neural Engines, all sharing one set of memory controllers.',
      }),
      S(2, CAM.FLOOR_GPU, { push: 0.94, seconds: 2 }),
      S(2, CAM.FLOOR_NE, { push: 0.94 }),

      // 6 · one copy, three readers
      S(3, CAM.HANDOFF, {
        narration:
          'So when an AI model loads, it lands in memory once. The CPU reads it, then the GPU, then the Neural Engine, all from that same spot.',
      }),
      S(3, CAM.BLOCK, { push: 0.94, seconds: 1.8 }),
      S(3, CAM.HANDOFF, { push: 0.94 }),
      S(3, CAM.DIE, { narration: 'Handing the work over just means passing along an address.', push: 0.94 }),

      // 7 · BUT: the re-hook, change of scale onto the road
      S(4, CAM.HERO, { narration: 'But if every engine drinks from one pool, that pool needs a seriously wide pipe.', push: 0.92 }),

      // 8 · the stat, hard cut tight onto the lanes
      S(4, CAM.LANES_TIGHT, { narration: 'Up to a hundred and seventy gigabytes a second.' }),
      S(4, CAM.LANES, {
        narration: 'That’s enough to read every byte of a twenty-four gig Mac about seven times a second.',
        push: 0.94,
      }),

      // 9 · THEREFORE: why AI leans on it, inside one Neural Engine core
      S(5, CAM.INS_FULL, {
        narration:
          'That pipe is what AI leans on. Inside each Neural Engine core, numbers stream past stored weights, and every cell multiplies and adds.',
      }),
      S(5, CAM.INS, { push: 0.94, seconds: 1.8 }),
      S(5, CAM.INS_TIGHT, { push: 0.94 }),
      S(5, CAM.INS, { narration: 'Every word a chatbot writes means reading those weights all over again.', push: 0.94 }),

      // 10 · two engines on one memory
      S(6, CAM.DUAL, {
        narration: 'So M6 runs two of these engines, thirty-two cores, and macOS can split one model across both, reading the same memory.',
      }),
      S(6, CAM.DUAL_NE, { push: 0.94 }),

      // 11 · so-what
      S(7, CAM.HERO_LOW, {
        narration: 'That’s why a Mac’s memory number matters so much for AI. Every engine on the chip is drinking from it.',
        push: 0.94,
      }),
      S(2, CAM.FLOOR, { push: 0.94, seconds: 1.6 }),

      // 12 · button: closes the loop over the opening hero shot
      S(7, CAM.HERO, { narration: 'One pool of memory. Nobody waits for a copy.' }),
    ],
  },
};
