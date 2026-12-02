import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildM6 } from './model.js';

// Every step loops while active. Seamlessness: each lap advances the scalars a
// WHOLE number of cycles — idle lane traffic 5 laps, shimmer 3 periods,
// `handoff` one full CPU→GPU→NE round, `bw` 5 lane laps, `mac` 7 MAC ticks,
// `ne` 3 waves / 5 stream laps. Odd counts where possible so verify.mjs's
// 20%/70% seeks never alias onto the same pose.

const PIN = { spin: 0, reveal: 0, shimmer: 0, handoff: 0, bw: 0, mac: 0, ne: 0 };

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildM6({ scene });
  },

  steps: [
    {
      id: 'package',
      heading: '1 · A whole computer in one tile',
      body: 'This is an Apple M6, the chip that debuted in the new Mac mini. The mirror-dark rectangle is the processor, a single slab of silicon built on a 2-nanometre process. The two black tiles beside it are not more processor. They are the Mac’s memory, all of it, 16 to 32 gigabytes, sitting on the same small package.',
      hint: 'Drag to orbit · scroll to go inside.',
      camera: { position: [3.12, 2.16, 5.29], target: [-1.28, -0.29, 0.61] },
      focus: ['M6 — the processor die'],
      onEnter: ({ handles }) => {
        handles.setLabels('package');
        handles.set({ ...PIN, mode: 'pkg' });
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 12000,
          ease: 'linear',
          onUpdate: () => handles.set({ bw: s.t }),
        });
      },
    },
    {
      id: 'gap',
      heading: '2 · Memory a few millimetres away',
      body: 'In a typical PC the memory sits on sticks across the motherboard, and a graphics card brings its own separate memory. Here the memory sits a few millimetres from the processor (about three and a half in this model), wired to it through the package underneath. That short road helps, but the bigger change is who is allowed to use it.',
      camera: { position: [0.96, 1.45, 5.3], target: [-1.02, -0.07, 0.41] },
      dofAperture: 0.00008,
      focus: ['~3.5 mm gap'],
      onEnter: ({ handles }) => {
        handles.setLabels('anatomy');
        handles.set({ ...PIN, mode: 'gap' });
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 8000,
          ease: 'linear',
          onUpdate: () => handles.set({ bw: s.t }),
        });
      },
    },
    {
      id: 'floorplan',
      heading: '3 · Every engine on one die',
      body: 'Look through the silicon (the circuits face down on a real chip, so this is them seen from behind) and the die becomes a floorplan. A 12-core CPU: two super cores, four performance cores and six efficiency cores. A 12-core GPU with a neural accelerator in every core. Two 16-core Neural Engines side by side. All of them share one system level cache and one set of memory controllers. Apple hasn’t published a die photo, so this layout is drawn from its core counts.',
      camera: { position: [0.34, 2.03, 2.25], target: [-1.17, -0.07, 0.41] },
      dofAperture: 0.00012,
      focus: ['Neural Engine 1 · 16 cores', 'Neural Engine 2 · 16 cores'],
      onEnter: ({ handles }) => {
        handles.setLabels('floor');
        handles.set({ ...PIN, reveal: 1, mode: 'floor' });
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 9000,
          ease: 'linear',
          onUpdate: () => handles.set({ shimmer: s.t * 3 }),
        });
      },
    },
    {
      id: 'handoff',
      heading: '4 · One copy, three readers',
      body: 'The bright tile is one block of data in memory, part of an AI model, say. The CPU reads it, then the GPU, then the Neural Engine, each straight from the same spot. Nothing gets copied: handing the job on just means handing over the block’s address. On a PC with a separate graphics card, that block would first have to be shipped across to the card’s own memory, leaving two copies.',
      camera: { position: [1.86, 2.64, 3.84], target: [-0.93, -0.29, 0.69] },
      dofAperture: 0.0001,
      focus: ['One copy of the data'],
      onEnter: ({ handles }) => {
        handles.setLabels('handoff');
        handles.set({ ...PIN, reveal: 1, mode: 'handoff' });
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 9000,
          ease: 'linear',
          onUpdate: () => handles.set({ handoff: s.t, shimmer: s.t * 3 }),
        });
      },
    },
    {
      id: 'bandwidth',
      heading: '5 · 170 gigabytes a second',
      body: 'Every engine drinks from the same road, so the road has to be wide. Lanes run from both memory packages into the memory controllers, and together they carry up to 170 gigabytes a second on the 24 and 32 GB models, enough to read every byte of a 24 GB Mac about seven times a second. For AI this number often matters more than raw arithmetic, because every word a chatbot writes means reading through the model’s weights again.',
      camera: { position: [2.96, 1.76, 3.21], target: [-0.55, -0.18, 0.55] },
      dofAperture: 0.0001,
      focus: ['170 GB/s · both packages together'],
      onEnter: ({ handles }) => {
        handles.setLabels('bandwidth');
        handles.set({ ...PIN, reveal: 1, mode: 'bandwidth' });
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 5000,
          ease: 'linear',
          onUpdate: () => handles.set({ bw: s.t }),
        });
      },
    },
    {
      id: 'neural-core',
      heading: '6 · Inside one Neural Engine core',
      body: 'Lift one Neural Engine core out and blow it up. It is built for a single operation done in bulk: multiply two numbers, add the result to a running total. The green blocks hold the model’s weights and stay put. Numbers stream in from the left, every cell they pass multiplies, and the totals grow as they flow toward you. A neural network is billions of exactly this step. Apple doesn’t publish the wiring, so the grid shows the operation, not the circuit.',
      camera: { position: [1.14, 2.69, 4.06], target: [-1.37, 0.66, 0.7] },
      dofAperture: 0.00016,
      focus: ['Weights stay put'],
      onEnter: ({ handles }) => {
        handles.setLabels('mac');
        handles.set({ ...PIN, reveal: 1, mode: 'mac' });
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 7000,
          ease: 'linear',
          onUpdate: () => handles.set({ mac: s.t }),
        });
      },
    },
    {
      id: 'dual',
      heading: '7 · Two engines, one job',
      body: 'The M6 has two of those 16-core engines, 32 cores in all, where earlier chips had one. macOS can split a model’s work across both at the same time, and both read from the same memory, with nothing copied between them. Apple rates the pair at up to twice the peak compute of previous generations.',
      camera: { position: [2.09, 2.35, 3.66], target: [-0.7, -0.26, 0.51] },
      dofAperture: 0.00014,
      focus: ['Neural Engine 1', 'Neural Engine 2'],
      onEnter: ({ handles }) => {
        handles.setLabels('dual');
        handles.set({ ...PIN, reveal: 1, mode: 'dual' });
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 6000,
          ease: 'linear',
          onUpdate: () => handles.set({ ne: s.t }),
        });
      },
    },
    {
      id: 'run',
      heading: '8 · One pool, every engine',
      body: 'Close the silicon back up. A CPU, a GPU and two Neural Engines run side by side on one die, all reading one pool of memory a few millimetres away. That’s why a Mac’s memory figure matters so much for AI. It isn’t the CPU’s memory or the GPU’s memory. It’s all of it, for every engine at once.',
      camera: { position: [-2.2, 2.82, 5.49], target: [-1.21, 0.03, -0.07] },
      freeOrbit: true,
      onEnter: ({ handles }) => {
        handles.setLabels(false);
        handles.set({ ...PIN, mode: 'run' });
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 7000,
          ease: 'linear',
          onUpdate: () => handles.set({ bw: s.t }),
        });
      },
    },
  ],
});
