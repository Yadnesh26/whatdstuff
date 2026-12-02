import meta from './meta.js';
import { buildHashing } from './model.js';
import { defineExplainer } from '../../framework/index.js';
import { clamp01, win } from '../../framework/motion.js';

// Story shape: the sealed SHA-256 unit first (any size in, 32 bytes out; one
// letter changes everything), then the lid comes off and the real algorithm
// runs on the real numbers (padding, 64 rounds, the add-back, chained blocks),
// then the famous family on a rack and the SHA-1 collision. Every step drives
// the model through handles.pose(), which resets ALL state to defaults first,
// so nothing leaks between steps. Each lap is one linear tween whose pose at
// u=0 equals the pose at u=1. Payoffs are held across u=0.30 and u=0.60 — the
// two instants review-shots and the label gate sample.

const loop = (duration, fn) => ({ tl, handles }) => {
  const s = { t: 0 };
  tl.add(s, {
    t: 1,
    duration,
    ease: 'linear',
    onUpdate: () => handles.pose(fn(Math.min(s.t, 0.99999))),
  });
};

const lerp = (a, b, t) => a + (b - a) * t;
const lin = (u, a, b) => clamp01((u - a) / (b - a));
const out = (u, a, b) => 1 - win(u, a, b);

// "hi" feeds in and its digest rises; then the whole fox sentence does.
const feedBoth = (u) => {
  // one tape on the belt at a time: "hi" waits at the intake from 0.56 (the
  // next lap's input), feeds at 0.03; the fox sentence rolls up at 0.2,
  // waits, and feeds at 0.4.
  const fox = u >= 0.18 && u < 0.555;
  let feed;
  let tapeGrow = 1;
  if (fox) {
    feed = u < 0.4 ? lerp(-14, -0.6, win(u, 0.2, 0.34)) : lerp(-0.6, 43.6, win(u, 0.4, 0.53));
    tapeGrow = win(u, 0.18, 0.21);
  } else if (u < 0.18) {
    feed = lerp(-6, 2.6, win(u, 0.03, 0.13));
  } else {
    feed = -6;
    tapeGrow = win(u, 0.56, 0.6);
  }
  // the plate never leaves: it re-rolls to each new input's 32 bytes
  const digMix = win(u, 0.13, 0.2) * out(u, 0.53, 0.6);
  const digGlow = 0.6 * Math.max(win(u, 0.12, 0.15) * out(u, 0.2, 0.26), win(u, 0.52, 0.55) * out(u, 0.6, 0.66));
  const busy = Math.max(u > 0.03 && u < 0.14 ? 1 : 0, u > 0.4 && u < 0.54 ? 1 : 0);
  return { phase: u, tape: fox ? 'fox' : 'hi', feed, tapeGrow, dig: 'fox', digB: 'hi', digMix, digOut: 1, digGlow, readout: digMix > 0.5 ? 'hi' : 'fox', busy };
};

// dog -> cog, every tile of the digest re-rolls, and back.
const avalanche = (u) => {
  const digMix = win(u, 0.16, 0.28) * out(u, 0.9, 0.98);
  const cog = win(u, 0.08, 0.14) * out(u, 0.86, 0.9);
  return {
    phase: u,
    tape: 'fox',
    feed: 22.6,
    cog,
    dig: 'fox',
    digB: 'cog',
    digMix,
    digOut: 1,
    digGlow: 0.5 * (win(u, 0.15, 0.18) * out(u, 0.28, 0.34)),
    readout: digMix > 0.99 ? 'bits' : cog > 0.5 ? 'cog' : 'fox',
  };
};

// the sentence lands in the block, then the padding fills it.
const fill = (u) => {
  const feed = u < 0.93 ? lerp(-10, 43.6, win(u, 0.03, 0.33)) : -10;
  const blockFill = u < 0.33 ? feed : lerp(43.6, 66.5, lin(u, 0.33, 0.48));
  return {
    phase: u,
    reveal: 1,
    tape: 'fox',
    feed,
    tapeGrow: u < 0.93 ? 1 : win(u, 0.93, 0.99),
    blockMsg: 'fox',
    blockFill: u < 0.93 ? blockFill : -10,
    blockFade: win(u, 0.88, 0.93),
    regs: 1,
    round: 0,
    hrow: 1,
  };
};

// 64 rounds, slow at first so one round can be followed, then up to speed.
const rounds = (u) => {
  const x = lin(u, 0.04, 0.9);
  const reset = u >= 0.92 ? win(u, 0.92, 0.99) : 0;
  return {
    phase: u,
    reveal: 1,
    blockMsg: 'fox',
    regs: 1,
    round: 64 * (0.3 * x + 0.7 * x * x),
    regReset: reset,
    hrow: 1,
  };
};

// registers add onto the starting values; the sum flies up as the digest.
const addBack = (u) => {
  const done = u >= 0.88;
  const ff = done ? 0 : lin(u, 0.03, 0.17);
  return {
    phase: u,
    reveal: 1,
    blockMsg: 'fox',
    regs: 1,
    round: 64,
    ff,
    regGrow: done ? win(u, 0.9, 0.97) : 1,
    hrow: 1,
    hMix: done ? 0 : clamp01((ff - 0.5) / 0.35),
    hGrow: done ? win(u, 0.88, 0.94) : 1,
    dig: 'fox',
    digSrc: 'h',
    digOut: done ? 0 : lin(u, 0.19, 0.31),
    digGlow: 0.3,
  };
};

// a two-block sentence: block 1's result becomes block 2's starting values.
const chain = (u) => {
  const s = {
    phase: u,
    reveal: 1,
    blockMsg: 'long',
    blockA: 0,
    blockB: 1,
    blockMix: win(u, 0.44, 0.52) * out(u, 0.95, 0.995),
    regs: 1,
    regMsg: 'long',
    hrow: 1,
    hMsg: 'long',
    dig: 'long',
    digSrc: 'h',
  };
  if (u < 0.34) Object.assign(s, { regBlock: 0, round: 64 * lin(u, 0.04, 0.34), hBlock: 0 });
  else if (u < 0.5) {
    const ff = lin(u, 0.34, 0.42);
    Object.assign(s, { regBlock: 0, round: 64, ff, hBlock: 0, hMix: clamp01((ff - 0.5) / 0.35) });
  } else if (u < 0.82) {
    Object.assign(s, { regBlock: 1, round: 64 * lin(u, 0.54, 0.82), regGrow: win(u, 0.5, 0.54), hBlock: 1 });
  } else if (u < 0.95) {
    const ff = lin(u, 0.82, 0.88);
    Object.assign(s, { regBlock: 1, round: 64, ff, hBlock: 1, hMix: clamp01((ff - 0.5) / 0.35), digOut: lin(u, 0.88, 0.94), digGlow: 0.3 });
  } else {
    Object.assign(s, {
      regBlock: 0,
      round: 0,
      regGrow: win(u, 0.95, 0.99),
      hBlock: 0,
      hGrow: win(u, 0.95, 0.99),
      digOut: 1,
      digFade: win(u, 0.95, 0.975),
    });
  }
  return s;
};

// the family prints its four digests of the same sentence.
const family = (u) => ({
  phase: u,
  rack: 1,
  rackSet: 'fox',
  rackB: 'fox',
  rackPrint: u < 0.9 ? 4 * lin(u, 0.04, 0.4) : 4 * out(u, 0.9, 0.98),
  tape: 'fox',
  feed: 22.6,
  dig: 'fox',
  digOut: 1,
  readout: 'fox',
});

// two different PDFs, one SHA-1.
const collision = (u) => ({
  phase: u,
  rack: 1,
  cards: 1,
  rackSet: 'A',
  rackB: 'B',
  rackMix: win(u, 0.4, 0.5) * out(u, 0.9, 0.99),
});

const run = (u) => ({ ...feedBoth(u), rack: 1 });

const step = (id, labels, fn, duration) => ({
  onEnter: ({ handles }) => {
    handles.pose(fn(0));
    handles.setLabels(labels);
  },
  timeline: loop(duration, fn),
});

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildHashing({ scene });
  },

  steps: [
    {
      id: 'any',
      heading: '1 · Any size in, 32 bytes out',
      body: 'This box runs SHA-256, the hash function behind download checksums, TLS certificates and Bitcoin. Feed it two letters, "hi", and the plate on the lid re-rolls to their hash: 32 tiles, one byte each, 64 hex characters in all. Now feed it a whole sentence, 43 bytes. The plate re-rolls again, and it is still 32 bytes. A password, a photo or a 4 GB film: the answer, called the hash or digest, is always exactly 32 bytes.',
      hint: 'Drag to orbit. Every tile is one byte.',
      camera: { position: [2.05, 3.14, 8.96], target: [-0.5, 1.02, 0.67] },
      dofAperture: 0.00002,
      focus: ['Digest — always 32 bytes'],
      ...step('any', 'any', feedBoth, 8000),
    },
    {
      id: 'avalanche',
      heading: '2 · One letter changes everything',
      body: 'Hash the same sentence a million times and you get the same 32 bytes a million times. That is what lets a hash work as a fingerprint. Now change one letter: dog becomes cog. It is not one tile on the plate that changes. All 32 do. 123 of the 256 bits flipped, close to the half you would get by tossing a coin for each one. Nothing in the new digest hints at how similar the two sentences were.',
      camera: { position: [1.94, 2.64, 6.98], target: [0.03, 1.17, 0.6] },
      dofAperture: 0.00006,
      focus: ['Every byte re-rolled'],
      ...step('avalanche', 'avalanche', avalanche, 7000),
    },
    {
      id: 'block',
      heading: '3 · First, fill a 64-byte block',
      body: 'Take the lid off. SHA-256 works on blocks of exactly 64 bytes, so the sentence is laid into a grid, two 4-byte words to a row. The 43 letters fill most of it. Then comes padding: a single 0x80 byte marks where the message ends, zeros fill the gap, and the last 8 bytes hold the message length in bits, 344. Because the length is written in, two different messages never pad out to the same bytes.',
      hint: 'Letters are stored as their character codes: T is 0x54.',
      camera: { position: [0.76, 2.26, 3.42], target: [-0.15, 0.7, 0.26] },
      dofAperture: 0.0001,
      focus: ['0x80 end marker'],
      ...step('block', 'block', fill, 8000),
    },
    {
      id: 'rounds',
      heading: '4 · 64 rounds of mixing',
      body: 'Eight registers, A to H, hold 4 bytes each. They start from fixed values anyone can check: the fractional parts of the square roots of the first eight primes. Each round, the mixer takes one word from the message schedule and stirs it together with the registers and a round constant, using rotations, bit logic and addition. It writes a new A and a new E. Everything else shifts one place along, and H drops off the end. The first 16 words of the schedule are the block itself; the other 48 are mixed from those. Then it goes again, 64 times.',
      hint: 'Watch D slide into E and get rewritten: new E = D + the mix.',
      camera: { position: [-0.71, 2.05, 2.68], target: [-1.07, 0.86, -0.05] },
      dofAperture: 0.00012,
      focus: ['Mixer rewrites A and E'],
      ...step('rounds', 'rounds', rounds, 10000),
    },
    {
      id: 'feed',
      heading: '5 · Add it back, and the way back is gone',
      body: 'After round 64 the registers drop onto the values they started from and are added in, 4 bytes at a time. That sum is the digest, and it rises out of the box. Every addition wraps round at 2³² and throws its carry away. A 64-byte block went in and only 32 bytes came out, so running the machine backwards would need numbers it never kept. The only way back is to guess inputs and compare, and nobody has found a shortcut.',
      camera: { position: [0.35, 2.79, 4.66], target: [-0.8, 1.13, 0.13] },
      dofAperture: 0.00008,
      focus: ['Digest — 32 bytes'],
      ...step('feed', 'feed', addBack, 8000),
    },
    {
      id: 'chain',
      heading: '6 · Longer inputs, block after block',
      body: 'A 66-byte sentence does not fit in one block, so it is cut into two. Block 1 runs its 64 rounds and adds into the starting values, but that result does not leave the box. It becomes the starting values for block 2, which mixes on top of it. A 4 GB film is about 67 million blocks, each stirred into everything before it, and the digest comes out only after the last one. Change one byte anywhere and every block after it carries the difference.',
      camera: { position: [-0.16, 2.87, 4.64], target: [-1.03, 0.78, 0.21] },
      dofAperture: 0.00005,
      focus: ['Running result'],
      ...step('chain', 'chain', chain, 11000),
    },
    {
      id: 'family',
      heading: '7 · The famous family',
      body: 'Here is the same sentence through four famous hash functions. MD5 (1992) gives 16 bytes and SHA-1 (1995) gives 20. SHA-256 (2001) and SHA3-256 (2015) give 32. More bytes means more possible answers, but length alone does not make a hash safe. MD5 and SHA-1 are broken. SHA-256 is not. SHA-3 is built on a completely different design, a "sponge", picked in 2012 so the world has a spare if SHA-2 ever falls.',
      camera: { position: [-2.74, 2.04, 4.96], target: [-3.83, 1.14, -0.09] },
      dofAperture: 0.00005,
      focus: ['Broken'],
      ...step('family', 'family', family, 7000),
    },
    {
      id: 'collision',
      heading: '8 · What "broken" means',
      body: 'Broken means someone found a collision: two different inputs with the same digest. In 2017 researchers at CWI Amsterdam and Google made these two PDF files. They are different files, yet SHA-1 gives both exactly 38762cf7…. Finding them took 9,223,372,036,854,775,808 SHA-1 computations, about 6,500 CPU-years plus 110 GPU-years. Watch the rack as the input switches: MD5, SHA-256 and SHA3-256 all tell the two files apart. MD5 has its own collisions, though, and today one takes about a second on an ordinary PC.',
      hint: 'The two PDFs are real (shattered.io). The cards stand in for their pages.',
      camera: { position: [-2.8, 2.14, 6.42], target: [-4.0, 0.98, 0.35] },
      dofAperture: 0.00005,
      focus: ['Same SHA-1'],
      ...step('collision', 'collision', collision, 8000),
    },
    {
      id: 'run',
      heading: '9 · Same in, same out. Never back.',
      body: 'That is how your laptop checks a 4 GB download against a 64-character code, how a website can store a hash of your password instead of the password itself, and how Git names every version of your code (classically with SHA-1, now moving to SHA-256). All of it rests on three facts. The same input always gives the same digest. A tiny change gives a completely different one. And there is no way back.',
      hint: 'Drag to orbit. Passwords get deliberately slow hashes such as bcrypt and Argon2, built on the same one-way idea.',
      camera: { position: [0.0, 4.3, 12.68], target: [-2.82, 0.97, 0.53] },
      dofAperture: 0.00002,
      freeOrbit: true,
      focus: ['Same in, same out'],
      ...step('run', 'run', run, 5000),
    },
  ],
});
