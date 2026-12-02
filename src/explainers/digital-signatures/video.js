// Editorial layer for video export. Short only (user request, 2026-10-24):
// captions on (verbatim rail), title card on, Follow overlay on, no end card.
//
// Angle from story.js: a digital signature is computed from the page it signs,
// so a copied one breaks; the padlock is three of them ending at a key your
// phone already had. The loop is planted in shot 3 ("three of these, stacked")
// and closed in the button ("Three signatures. One key you already had."),
// which also hands back to the hook on replay. Stat isolated on a hard cut to
// the root grid: 118 website roots (CCADB trust bits, Oct 2026).
//
// steps: 0 copy · 1 fingerprint · 2 sign · 3 verify · 4 certificate
//        5 chain · 6 store · 7 padlock
// 3D callouts hidden on the short (they crop in 9:16). Every shot carries an
// authored camera solved for 1080x1920 / 42° (several focus callouts hang off
// bare anchors, which blinds the auto-framer once labels are hidden).
//
// Loop-phase plan (a step's loop starts at its first activation):
//  - step 0: the 2 s warm-up puts the copy on B as the hook starts; B goes
//    red under "and it breaks".
//  - step 1 starts on "First, the page…" at speed 0.6, so the plate re-rolls
//    on "Change one digit" and holds 1,201.00 through "every byte changes"
//    (solved against the Fish Audio take, 2026-10-24).
//  - step 2 starts on "That fingerprint goes into a chip…": in by ~2.4 s,
//    signature out ~2.8-4.6 s.
//  - step 3 starts on "Anyone can check it…": green ~1.4 s, red from ~4.1 s
//    under "the check fails"; "Whose key is that?" stays on step 3's public key.
//  - step 4 starts on "A certificate answers that": key docks by ~2 s, the
//    issuer's signature prints ~2.4-3.6 s.
//  - step 6 starts on "So why trust it?": the root is found ~1.4 s in.
const CAM = {
  HOOK: { position: [5.62, 3.38, 6.96], target: [1.08, 0.46, 0.48] },
  WIDE: { position: [-5.83, 4.09, 8.67], target: [-1.28, 0.37, 0.41] },
  B_CLOSE: { position: [2.84, 2.31, 4.92], target: [1.74, 0.77, 0.52] },
  A_CLOSE: { position: [-1.09, 2.31, 4.9], target: [0.01, 0.77, 0.52] },
  CHAIN: { position: [2.6, 2.82, 6.34], target: [0.44, 1.59, 0.16] },
  HASH: { position: [5.13, 2.75, 6.05], target: [0.92, 0.51, 0.44] },
  AMOUNT: { position: [4.88, 1.98, 4.98], target: [0.9, 0.58, 0.3] },
  HSM_OPEN: { position: [-1.21, 4.47, 3.96], target: [-2.09, 0.57, 0.41] },
  CHIP: { position: [-1.72, 1.94, 1.62], target: [-1.91, 0.26, 0.32] },
  VERIFY: { position: [0.1, 3.41, 6.47], target: [0.1, 0.72, 0.47] },
  LAMP: { position: [0.94, 2.02, 4.04], target: [0.04, 0.58, 0.46] },
  PUB: { position: [-1.57, 1.68, 2.56], target: [-2.11, 1.01, -0.15] },
  CERT: { position: [-0.68, 1.25, 3.75], target: [0.23, 0.71, 0.13] },
  ROOT: { position: [1.78, 3.2, 4.51], target: [0.46, 2.76, 0.12] },
  STORE: { position: [0.72, 2.7, 7.04], target: [2.76, 1.35, 0.25] },
  GRID: { position: [1.98, 2.67, 4.68], target: [2.73, 2.42, -0.26] },
  RUN: { position: [-4.28, 3.86, 9.73], target: [1.39, 1.03, 0.28] },
  PHONE: { position: [2.16, 1.58, 4.52], target: [2.76, 0.79, 0.55] },
};

const shot = (step, camera, extra = {}) => ({ step, labels: [], camera, ...extra });

export default {
  hook: 'Copy a digital signature onto another document, and it breaks.',
  titleCard: 'DIGITAL SIGNATURES',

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
      title: 'Why you can’t copy a digital signature',
      hashtags: ['#cybersecurity', '#https', '#encryption', '#howitworks', '#3danimation'],
    },
  },

  short: {
    shots: [
      shot(0, CAM.HOOK, {
        push: 0.93,
        narration: 'Copy a digital signature onto another document, and it breaks.',
      }),
      shot(0, CAM.B_CLOSE, { move: 'cut', push: 0.92, seconds: 1.6 }),
      shot(0, CAM.A_CLOSE, {
        move: 'cut',
        push: 0.93,
        narration: 'It’s computed from the page it signs, so it only fits that page.',
      }),
      shot(5, CAM.CHAIN, {
        move: 'cut',
        orbit: 10,
        narration: 'The padlock in your browser is three signatures, stacked.',
      }),
      shot(0, CAM.WIDE, {
        move: 'cut',
        orbit: -10,
        narration: 'So how does a number prove who sent something?',
      }),
      // speed 0.6: the scene clock runs slow under this line so the re-roll
      // lands on "Change one digit" and the new plate holds through "changes."
      shot(1, CAM.HASH, {
        move: 'cut',
        push: 0.93,
        speed: 0.6,
        narration: 'First, the page is crushed into a fingerprint, thirty-two bytes long.',
      }),
      shot(1, CAM.AMOUNT, {
        move: 'cut',
        push: 0.92,
        narration: 'Change one digit, and every byte changes.',
      }),
      shot(2, CAM.HSM_OPEN, {
        move: 'cut',
        orbit: 8,
        narration: 'That fingerprint goes into a chip that holds a secret key, and a signature comes out.',
      }),
      shot(2, CAM.A_CLOSE, { move: 'cut', seconds: 1.6 }),
      shot(2, CAM.CHIP, {
        move: 'cut',
        push: 0.92,
        narration: 'The key never leaves the chip.',
      }),
      shot(3, CAM.VERIFY, {
        move: 'cut',
        narration: 'Anyone can check it with the matching public key.',
      }),
      shot(3, CAM.LAMP, {
        move: 'cut',
        push: 0.93,
        narration: 'Change the amount after signing, and the check fails.',
      }),
      shot(3, CAM.PUB, {
        move: 'cut',
        push: 0.92,
        narration: 'But whose key is that?',
      }),
      shot(4, CAM.CERT, {
        move: 'cut',
        push: 0.94,
        narration: 'A certificate answers that. It says this key belongs to this website, and someone else signs it.',
      }),
      shot(5, CAM.CHAIN, {
        move: 'cut',
        orbit: -10,
        narration: 'Their key has a certificate too, signed by a root.',
      }),
      shot(5, CAM.ROOT, {
        move: 'cut',
        push: 0.93,
        narration: 'The root signs itself, which proves nothing on its own.',
      }),
      shot(6, CAM.STORE, {
        move: 'cut',
        narration: 'So why trust it? Because your phone already had it.',
      }),
      shot(6, CAM.GRID, {
        move: 'cut',
        push: 0.92,
        narration: 'Every padlock Firefox shows ends at one of just one hundred and eighteen root keys.',
      }),
      shot(7, CAM.RUN, {
        move: 'cut',
        orbit: 12,
        narration: 'Your phone walks that whole chain in milliseconds, every time you open a site.',
      }),
      shot(7, CAM.PHONE, {
        move: 'cut',
        push: 0.92,
        narration: 'Three signatures. One key you already had.',
      }),
    ],
  },
};
