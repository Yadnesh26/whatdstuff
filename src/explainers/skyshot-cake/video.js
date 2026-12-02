// Editorial layer for video export. Short only (user request, 2026-11-11):
// captions on (verbatim rail), Follow overlay on, no end card, in-scene 3D
// callouts hidden (they crop in 9:16; user chose to hide them).
//
// Loop planted in the question ("So what decides when each one goes?") and
// closed in the button ("No timer at all. The fuse is the clock."), which
// lands on the same mid-show finale as the hook, so the replay rolls straight
// back into "This box fires thirty shells, one at a time".
// Stat isolated on a hard cut: about one second of fuse per tube. The chain
// shots run at speed 0.4 so the gaps on screen are close to that real second
// (the step's own loop is sped up for the page).
//
// steps: 0 sealed · 1 tubes · 2 inside · 3 chain · 4 lift · 5 climb
//        6 burst · 7 show
// Every shot uses an authored portrait camera: the callouts hang off big
// groups (the whole box assembly, the cut tube, the held shell), so the
// solver would frame the full model for every close-up. Cameras were solved
// at 1080x1920 / 42° with a plain three.js projection, subject centred near
// (0.5, 0.44).
const CAM = {
  // the box firing, plinth to bursts; lifted 0.1 frame so the box clears the caption rail
  SHOW: { position: [3.095, 3.31, 12.866], target: [-0.097, 1.778, 0.099] },
  // the sealed box, front-right three-quarter
  WHOLE: { position: [4.076, 3.389, 5.635], target: [0.095, 0.469, 0.326] },
  // wrapper off: the tube block from above
  TOP: { position: [2.054, 5.494, 4.699], target: [0.069, 0.642, 0.287] },
  CAPS: { position: [1.332, 3.924, 3.425], target: [0.3, 1.271, 0.477] },
  // the featured tube cut in half: chamber, then the shell
  CUT: { position: [1.158, 0.718, 1.707], target: [0.731, 0.412, 0.486] },
  SHELL: { position: [0.855, 0.598, 1.117], target: [0.726, 0.501, 0.474] },
  // the launch: chamber first, then the whole tube for the exit
  LIFTLOW: { position: [1.34, 0.769, 2.002], target: [0.732, 0.495, 0.482] },
  LIFT: { position: [2.115, 1.646, 3.934], target: [0.738, 1.027, 0.492] },
  // the held shell, cut, time fuse burning
  CLIMB: { position: [0.21, 6.922, 0.804], target: [-0.002, 6.897, -0.043] },
  BURST: { position: [1.044, 6.654, 8.18], target: [-0.179, 6.654, 0.027] },
  // plan section of the block, then lane 0's back tubes where the burn is
  // when the stat lands
  CHAIN: { position: [2.992, 5.65, 3.351], target: [0.231, 0.128, 0.406] },
  BRANCH: { position: [0.099, 2.109, 1.131], target: [-0.549, 0.309, -0.308] },
};
const shot = (step, camera, extra = {}) => ({ step, labels: [], camera, dolly: 1, ...extra });

export default {
  hook: 'This box fires thirty shells, one at a time,',

  render: {
    formats: ['short'],
    captions: true,
    titleCard: true,
    followOverlay: { short: true },
    endCard: { short: false },
    speed: 1.0,
    fps: 30,
  },

  platforms: {
    shorts: {
      title: 'How does a sky shot box fire one shell at a time?',
      hashtags: ['#diwali', '#skyshot', '#fireworks', '#howitworks', '#3danimation'],
    },
  },

  short: {
    shots: [
      shot(7, CAM.SHOW, {
        speed: 1.5,
        narration: "This box fires thirty shells, one at a time, and there's no timer anywhere inside it.",
      }),
      shot(7, CAM.SHOW, { speed: 1.5, orbit: 10, seconds: 1.5 }),
      shot(0, CAM.WHOLE, {
        move: 'cut',
        push: 0.9,
        narration: 'So what decides when each one goes?',
      }),
      shot(1, CAM.TOP, {
        move: 'cut',
        narration: "To find out, strip the wrapper. It's thirty paper tubes, and every one is a tiny mortar.",
      }),
      shot(1, CAM.CAPS, { push: 0.92, seconds: 1.5 }),
      shot(2, CAM.CUT, {
        move: 'cut',
        narration: 'At the bottom sits lift powder. On top of it, a paper ball packed with coloured pellets called stars.',
      }),
      shot(2, CAM.SHELL, { push: 0.92, seconds: 2 }),
      shot(4, CAM.LIFTLOW, {
        move: 'cut',
        speed: 0.6,
        narration: 'When fire reaches that powder, its gas has nowhere to go but up, so it throws the ball out like a cannonball.',
      }),
      shot(4, CAM.LIFT, { move: 'cut', speed: 0.6, seconds: 3.5 }),
      shot(5, CAM.CLIMB, {
        move: 'cut',
        narration: "That same flash lights a short fuse on the ball. It burns while the ball climbs, and it's cut to reach the middle right at the top.",
      }),
      shot(5, CAM.CLIMB, { push: 0.9, seconds: 2 }),
      shot(6, CAM.BURST, {
        move: 'cut',
        narration: 'So the ball splits, and the stars fly out already burning.',
      }),
      shot(6, CAM.BURST, { orbit: 10, seconds: 1.5 }),
      shot(3, CAM.CHAIN, {
        move: 'cut',
        speed: 0.4,
        narration: "But here's the clever part. One fuse snakes past every tube along the base, with a branch into each.",
      }),
      shot(3, CAM.CHAIN, { speed: 0.4, orbit: -12, seconds: 2 }),
      shot(3, CAM.CHAIN, {
        speed: 0.4,
        push: 0.88,
        narration: 'It burns at a steady speed, so the gap between shots is just the length of fuse in between.',
      }),
      shot(3, CAM.BRANCH, {
        move: 'cut',
        speed: 0.4,
        narration: 'About one second of fuse per tube.',
      }),
      shot(7, CAM.SHOW, {
        move: 'cut',
        speed: 1.5,
        narration: 'No timer at all. The fuse is the clock.',
      }),
      shot(7, CAM.SHOW, { speed: 1.5, orbit: 8, seconds: 1.5 }),
    ],
  },
};
