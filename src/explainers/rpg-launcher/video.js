// Editorial layer for video export. WEAPON-ADJACENT: conceptual physics only,
// matching story.js's scope note (no fills, masses, handling or tactics). The
// project rule is long-form only for firearm content; the user explicitly asked
// for this short-form cut (2026-11-10), accepting the age-restriction /
// demonetization risk on short platforms, as with gun-silencer.
//
// Angle: an RPG fires twice (thrown, then rocket at 11 m), and the warhead
// does not melt through steel. Stat: the copper jet at 8 km/s, seventy times
// faster than the grenade leaves the tube.
// Loop planted in shot 2 ("how does something this small get through solid
// steel?"), closed by the impact beats; the button calls back the hook's
// "fires twice" as the three stages.
//
// steps: 0 launcher · 1 round / load · 2 fire (cut) · 3 flight · 4 impact
//        5 run (solid, firing)
// Portrait cameras are AUTHORED (solved numerically at 42° / 1080x1920): the
// launcher is long and thin, so these look down its axis on a diagonal and let
// it recede instead of shrinking to a strip. In-scene callouts are hidden
// (labels: []) because pills do not survive the 9:16 crop.
const CAM = {
  HERO: { position: [3.72, 2.38, 4.33], target: [0.53, 1.09, -0.22] },
  BLAST: { position: [5.02, 3.31, 5.86], target: [-0.13, 1.16, -0.28] },
  WARHEAD: { position: [3.18, 1.47, 2.68], target: [1.61, 1.14, -0.04] },
  LOAD: { position: [5.34, 2.18, 3.77], target: [2, 1.17, -0.21] },
  BOOSTER: { position: [2.85, 2.01, 3.74], target: [1.51, 0.74, 0.07] },
  FIRE: { position: [4.42, 3.32, 6.28], target: [0.04, 1.23, -0.21] },
  BACKBLAST: { position: [-4.72, 2.88, 6.23], target: [-1.36, 1.22, -0.1] },
  FLIGHT: { position: [4.1, 1.68, 2.68], target: [0.54, 0.88, -0.1] },
  NOZZLE: { position: [2.07, 1.52, 3.51], target: [0.94, 1, 0.03] },
  IMPACT: { position: [3.84, 2.08, 7.54], target: [-0.31, 0.52, -0.26] },
  JET: { position: [1.75, 1.38, 5.45], target: [0.56, 0.78, -0.14] },
};

export default {
  hook: 'An RPG fires twice.',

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
      title: 'An RPG fires twice (and doesn’t melt through steel)',
      hashtags: ['#howitworks', '#physics', '#3danimation', '#engineering', '#explained'],
    },
  },

  short: {
    dolly: 1, // authored cameras are solved at true distance; use them literally
    shots: [
      {
        step: 5,
        labels: [],
        camera: CAM.BLAST,
        narration:
          'An RPG fires twice. First it throws the grenade out of the tube. The rocket only lights eleven metres later.',
      },
      { step: 5, labels: [], camera: CAM.HERO, push: 0.92, seconds: 2 },
      {
        step: 0,
        labels: [],
        camera: CAM.HERO,
        narration: 'So why wait? And how does something this small get through solid steel?',
      },
      { step: 0, labels: [], camera: CAM.WARHEAD, orbit: 12, seconds: 2 },
      {
        step: 1,
        labels: [],
        camera: CAM.LOAD,
        narration:
          'The round is too fat for the tube, so only its tail goes in. That tail holds a small booster charge.',
      },
      { step: 1, labels: [], camera: CAM.BOOSTER, push: 0.9, seconds: 2.5 },
      {
        step: 2,
        labels: [],
        camera: CAM.FIRE,
        narration:
          'Pull the trigger and the booster fires. Its gas shoves the grenade forward and blasts out the open back just as hard.',
      },
      { step: 2, labels: [], camera: CAM.BACKBLAST, seconds: 2 },
      {
        step: 2,
        labels: [],
        camera: CAM.FIRE,
        narration: 'The pushes cancel, so there’s no kick. Just fire behind you.',
      },
      {
        step: 3,
        labels: [],
        camera: CAM.FLIGHT,
        speed: 0.61, // motor lights (lap 40%) on the word "lights"
        narration:
          'Clear of the tube, the fins snap open. Eleven metres out, the rocket lights, far enough away not to burn the gunner.',
      },
      { step: 3, labels: [], camera: CAM.NOZZLE, push: 0.92, seconds: 2.5, speed: 0.61 },
      {
        step: 3,
        labels: [],
        camera: CAM.FLIGHT,
        speed: 0.61, // the round surges off frame on "speeds up"
        narration: 'It speeds up to nearly three hundred metres a second.',
      },
      {
        step: 4,
        labels: [],
        camera: CAM.IMPACT,
        speed: 0.6, // detonation + jet forming lands on "a thin jet"
        narration: 'But speed isn’t what gets it through. On impact, a charge squeezes a copper cone into a thin jet.',
      },
      {
        step: 4,
        labels: [],
        camera: CAM.JET,
        move: 'cut',
        speed: 0.4, // slow motion: the jet punches through and holds for the stat
        narration: 'That jet moves at eight kilometres a second. Seventy times faster than it left the tube.',
      },
      {
        step: 4,
        labels: [],
        camera: CAM.IMPACT,
        speed: 0.28, // stays ahead of the loop's reset dip
        narration: 'It doesn’t melt the steel. The pressure makes the steel flow aside like liquid.',
      },
      {
        step: 5,
        labels: [],
        camera: CAM.BLAST,
        narration: 'Thrown first. Rocket second. Copper last.',
      },
    ],
  },
};
