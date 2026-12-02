// The contract for this explainer — written before the model (add-explainer
// Phase 0). Pure data, never bundled into the app.
//
// Sources: Apple Newsroom, "Apple introduces M6 and M5 Ultra…" (Aug 25 2026);
// Wikipedia "Apple M6". Apple has published no M6 die shot, no Neural Engine
// TOPS figure and no memory part number — the floorplan here is an honest
// illustration of the published block counts, not a die-shot trace.
export default {
  angle:
    "Inside an M6 the CPU, the GPU and the Neural Engine don't each own memory. They all read the same few chips sitting millimetres away on the same package, so an AI model is loaded once and every engine works on that one copy — nothing is ever shipped across to a graphics card.",
  // corrected in review: 170 GB/s is the 24/32 GB configs; the base 16 GB M6 is 153 GB/s
  stat: 'Up to 170 GB/s of unified memory bandwidth — enough to read every byte of a 24 GB Mac about seven times a second.',
  button: 'One pool of memory. Nobody waits for a copy.',
  who: 'Anyone who has heard that a 16 GB Mac "runs AI like a bigger PC" and wondered what is actually different inside.',
  beats: [
    {
      idea: 'The M6 is one small package: a mirror-dark silicon die with two black memory packages right beside it.',
      visuals: [
        // changed after ship (user): no plinth, no turntable — the chip is the only subject and holds still
        'the sealed M6 package straight on the studio floor, still, data trickling from the memory into the die',
        'the polished silicon die and the two black memory packages sharing one substrate',
      ],
    },
    {
      idea: 'The memory is not on a stick across the board — it sits a few millimetres from the processor, on the same package.',
      visuals: [
        'a closer angle across the package showing how short the gap is from die to memory',
        'callouts on the SoC die, the two unified memory packages, the substrate and the capacitors',
      ],
    },
    {
      idea: 'Look through the silicon and one die holds every engine: a 12-core CPU, a 12-core GPU, and two 16-core Neural Engines, all sharing one system cache and one set of memory controllers.',
      visuals: [
        'the die backside ghosting away to reveal a glowing floorplan',
        '2 super cores, 4 performance cores, 6 efficiency cores',
        '12 GPU cores, each with a small neural accelerator block',
        'two 16-core Neural Engine grids side by side',
        'the system level cache and memory controllers facing the memory packages',
      ],
    },
    {
      idea: 'Unified memory means one copy: a block of data stays put in memory while the CPU, then the GPU, then the Neural Engine each read it in turn — handing over is just passing an address.',
      visuals: [
        'one highlighted data block glowing inside a memory package',
        'streams flowing from that same block to the CPU, then the GPU, then the Neural Engine, in turn',
        'the block never moving or duplicating',
      ],
    },
    {
      idea: 'All of those engines are fed through one wide road: up to 170 GB/s between the memory and the die.',
      visuals: [
        'dense bright traffic in many parallel lanes between both memory packages and the die',
        'the 170 GB/s figure as a readout beside the lanes',
      ],
    },
    {
      idea: 'Each Neural Engine core is a grid of multiply-accumulate units: numbers stream through, get multiplied by stored weights and summed — the one operation every neural network is made of.',
      visuals: [
        'an enlarged single Neural Engine core floating above the die',
        'a grid of multiply-accumulate cells with values streaming in from one side and sums flowing out the other',
      ],
    },
    {
      idea: 'M6 has two of those 16-core engines, and the system splits a model\'s work across both at once — 32 cores reading the same memory.',
      visuals: [
        'both 16-core grids lighting in waves together',
        'work tiles flowing from the memory to both engines simultaneously',
      ],
    },
    {
      idea: 'Close it back up: one small package, one pool of memory, every engine running.',
      visuals: ['the sealed package, still, memory traffic running into the die'], // user: no spin
    },
  ],
};
