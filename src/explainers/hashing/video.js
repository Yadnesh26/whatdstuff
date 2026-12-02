// Editorial layer for video export. Short only (user request, 2026-12-01):
// captions on (verbatim rail + title card), Follow overlay on (the request said
// "follow overlay"), no end card (not asked), no sfx (not asked).
//
// VOICE: Fish Audio "Ethan" (536d3a5e000945adb7038665781a4aca), the channel's
// pick while ElevenLabs is out of quota. render.mjs cannot pick the Fish
// engine, so the take is made by hand and the cache hash stamped:
//   node scripts/make-narration.mjs hashing --format short --engine fish \
//     --voice 536d3a5e000945adb7038665781a4aca --speed 1.0
//   (stamp renders/hashing/audio/short-narration.hash)
//   node scripts/render.mjs hashing --skip-narration --port 5174
//   node scripts/add-follow-overlay.mjs renders/hashing/short-final.mp4 --force
//
// Angle (story.js): a fingerprint you cannot run backwards. Loop planted in
// line 2 ("nobody can run it backwards"), echoed at the add-back ("what you'd
// need to go back is gone") and closed by the button "Never back." over the
// sealed unit, which hands the replay back to the hook. Stat (over nine
// quintillion SHA-1 calculations) isolated on its own hard cut onto the SHA-1 row.
//
// steps: 0 any · 1 avalanche · 2 block · 3 rounds · 4 feed · 5 chain ·
//        6 family · 7 collision · 8 run
// In-scene callouts hidden on every shot (`labels: []`): right-anchored pills
// get cut by the 9:16 crop. Cameras authored for 1080x1920 / 42° from world
// boxes (plain-Node three.js solve), used literally (dolly: 1).
const CAM = {
  HERO: { position: [4.68, 3.35, 8.34], target: [0.31, 0.68, 0.12] },
  PLATE: { position: [-0.07, 2.52, 2.59], target: [-0.25, 1.79, 0.28] },
  SLOT: { position: [4.49, 2.23, 6.31], target: [0.87, 0.94, 0.44] },
  COG: { position: [3.64, 1.59, 2.21], target: [2.95, 0.69, 0.33] },
  READ: { position: [0.61, 2.16, 4.63], target: [0.04, 1.24, 0.53] },
  OPEN: { position: [2.5, 6.2, 5.67], target: [0.09, 0.59, 0.25] },
  TRAY: { position: [0.92, 2.09, 2.25], target: [0.72, 0.76, -0.1] },
  ROUNDS: { position: [-0.49, 2.47, 3.85], target: [-0.53, 0.8, 0.04] },
  REG: { position: [-0.53, 2.17, 2.51], target: [-0.72, 1.05, -0.13] },
  FEED: { position: [-0.23, 2.63, 4.08], target: [-0.53, 1.12, 0.08] },
  CHAIN: { position: [2.16, 3.71, 5.12], target: [0.07, 0.7, 0.06] },
  FAMILY: { position: [-6.35, 2.39, 4.33], target: [-3.29, 0.86, -0.29] },
  BROKEN: { position: [-5.54, 2.15, 2.9], target: [-3.63, 1.45, -0.33] },
  COLL: { position: [-7.1, 3, 8.15], target: [-2.83, 0.68, 0.43] },
  SHA1: { position: [-6.34, 1.98, 1.76], target: [-3.34, 1.24, -0.45] },
  SAFE: { position: [-6.11, 1.65, 3.55], target: [-3.38, 0.69, -0.35] },
  RUN: { position: [2.69, 4.55, 9.53], target: [0.46, 0.73, 0.19] },
};

// every shot: callouts hidden, authored camera used literally, hard cuts
const S = (step, camera, extra = {}) => ({ step, labels: [], camera, dolly: 1, move: 'cut', ...extra });

export default {
  hook: 'Feed this box anything, and exactly thirty-two bytes come out.',

  titleCard: 'HASHING',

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
      title: 'Why nobody can run SHA-256 backwards',
      hashtags: ['#sha256', '#hashing', '#cryptography', '#howitworks', '#3danimation'],
    },
  },

  short: {
    shots: [
      // 1 · hook: the sealed unit, a tape feeding in, the plate re-rolling
      S(0, CAM.HERO, { narration: 'Feed this box anything, and exactly thirty-two bytes come out. Two letters, or a whole movie.' }),
      S(0, CAM.PLATE, { push: 0.94, seconds: 1.6 }),

      // 2 · stakes + the planted loop
      S(0, CAM.SLOT, { narration: 'Same in, same out, every single time. And nobody can run it backwards.' }),
      S(0, CAM.PLATE, { seconds: 1.4 }),

      // 3 · avalanche: the d flips to c, then every plate tile re-rolls
      S(1, CAM.COG, { speed: 0.6, narration: 'Change one letter, dog to cog, and the whole thing re-rolls.' }),
      S(1, CAM.PLATE, { speed: 0.6, seconds: 1.8 }),
      S(1, CAM.READ, { speed: 0.6, push: 0.94, narration: 'A hundred and twenty-three of its two hundred fifty-six bits just flipped.' }),

      // 4 · the question, then the lid is off
      S(2, CAM.OPEN, { speed: 0.5, narration: 'So how does something only work one way?' }),
      S(2, CAM.TRAY, { speed: 0.5, narration: 'Inside, your text fills a sixty-four byte block.' }),
      S(2, CAM.TRAY, {
        speed: 0.5,
        push: 0.92,
        narration: 'A marker, then zeros, then its length fill the rest.',
      }),

      // 5 · the rounds
      S(3, CAM.ROUNDS, { narration: 'Then eight registers, A to H, mix it for sixty-four rounds.' }),
      S(3, CAM.REG, {
        push: 0.93,
        narration: 'Each round stirs in a word of your message and shifts everything along.',
      }),
      S(3, CAM.ROUNDS, { seconds: 1.2 }),

      // 6 · re-hook: the add-back is where the way back dies
      S(4, CAM.FEED, { speed: 0.45, narration: 'Here’s what makes it one way. The registers get added back onto their starting values,' }),
      S(4, CAM.PLATE, {
        speed: 0.45,
        narration: 'and every add wraps around and drops its carry. Sixty-four bytes in, thirty-two out. What you’d need to go back is gone.',
      }),

      // 7 · chaining
      S(5, CAM.CHAIN, { speed: 1.6, narration: 'Longer files get cut into more blocks, each one mixed on top of the last.' }),

      // 8 · the family, and what broken means
      S(6, CAM.FAMILY, { narration: 'So breaking a hash means two inputs with one answer, a collision.' }),
      S(6, CAM.BROKEN, { push: 0.94, narration: 'MD5 and SHA-1 both have them.' }),
      S(7, CAM.COLL, { narration: 'In 2017, Google and CWI Amsterdam made two different PDFs with the exact same SHA-1.' }),

      // 9 · the stat, hard cut onto the SHA-1 row
      S(7, CAM.SHA1, { narration: 'It took over nine quintillion SHA-1 calculations.' }),

      // 10 · SHA-256 holds
      S(7, CAM.SAFE, { narration: 'SHA-256 still tells them apart. No one has ever found a collision for it.' }),

      // 11 · so-what, then the button over the sealed unit (replays into the hook)
      S(8, CAM.RUN, {
        orbit: -14,
        narration: 'That’s how your laptop checks a download, and how websites check your password without storing it.',
      }),
      S(8, CAM.HERO, { narration: 'Same in, same out. Never back.' }),
      S(8, CAM.HERO, { push: 0.94, seconds: 1.2 }),
    ],
  },
};
