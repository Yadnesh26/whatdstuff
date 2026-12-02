// Editorial layer for video export (scripts/render.mjs).
//
// The script comes straight off story.js, which was written BEFORE the model:
//   angle  - the big orange sunset sun is two tricks, and neither happens to
//            the sun: the air takes the blue out, and your brain adds the size.
//   stat   - about 1 in 4 deep-red photons survives the 38-air-mass horizon
//            path; for blue it is about 1 in 4,000.
//   button - "Air paints it orange. You make it huge."
//
// HOOK: a spoken question (user's direction), confirmed and then exceeded in
// the same breath: "...It isn't any bigger." That plants the loop ("two
// tricks, neither happens to the sun"), which the button closes by naming
// both tricks. Shorts replay, and the button's "huge" hands straight back into
// the hook's "so huge".
//
// CUTTING: shots with no `narration` are SILENT CUTS riding inside the
// previous spoken line. 10 spoken beats across ~26 shots.
//
// CAMERAS ARE EXPLICIT on every shot. This scene's 80-unit ground disc and
// 96-unit sky sphere dominate any auto-framed subject box (the same failure
// rainbow/video.js documents), so every pose below was solved for 9:16 at
// fov 42 with a projection probe: subject centred, upper-middle, clear of the
// caption rail.
//
// LABELS: narrowing within one step is one-way, so each step's first shot
// lists the most it will ever show and later shots only remove.
//
// NO SFX (user's direction for this export). NO em/en dashes in narration:
// ElevenLabs renders them as dead air the speed knob cannot compress.

const CAM = {
  HOOK: { position: [0.35, 2.05, 5.6], target: [0, 1.55, -8] },
  SUN: { position: [0.3, 2.05, -2.6], target: [0, 2.05, -17] },
  GLITTER: { position: [0.25, 0.42, -3.3], target: [0, 1.7, -17] },
  SCREEN: { position: [2.45, 2.2, 4.0], target: [2.5, 1.62, 0.62] },
  SLICE: { position: [0.4, 3.4, 14.5], target: [0.4, 3.0, 0] },
  SET_BEAM: { position: [0.9, 5.7, 5.6], target: [0.9, 5.35, 0] },
  ARRIVE: { position: [0.3, 5.65, 2.6], target: [0.25, 5.4, 0] },
  NOON: { position: [2.9, 3.05, 3.2], target: [2.9, 2.92, 0] },
  MOL: { position: [-0.4, 2.55, 11], target: [-0.4, 2.35, 0] },
  REFR: { position: [1.0, 4.4, -7.2], target: [0, 1.3, -17] },
  DOME: { position: [1.6, 3.0, 13], target: [0, 3.6, -4] },
  FINALE: { position: [0.9, 3.0, 9.5], target: [0, 2.4, -8] },
};

// `t` of the way from position toward target: a punch-in on the same axis.
function push(cam, t) {
  const [px, py, pz] = cam.position;
  const [tx, ty, tz] = cam.target;
  return { position: [px + (tx - px) * t, py + (ty - py) * t, pz + (tz - pz) * t], target: cam.target };
}

export default {
  hook: 'Do you know why the sun looks so huge at sunset?',

  render: {
    formats: ['short'],
    captions: true,
    titleCard: true,
    endCard: false,
    // Explicit user request for this export (captions + follow overlay).
    followOverlay: { short: true },
    captionStyle: 'bold-karaoke',
    // channel voice at 1x (make-narration's own default is 0.9)
    speed: 1.0,
    fps: 30,
  },

  titleCard: 'SUNSET',

  platforms: {
    shorts: {
      title: 'The sunset sun is not bigger. You are being tricked twice.',
      hashtags: ['#sunset', '#physics', '#science', '#sky', '#howitworks'],
    },
  },

  // 9:16, ~80s. 10 spoken beats, 26 shots.
  short: {
    shots: [
      // --- beat 1: the question, confirmed and exceeded ----------------------
      {
        step: 0,
        camera: CAM.HOOK,
        push: 0.94,
        labels: ['The sun', 'Your camera'],
        narration: 'Do you know why the sun looks so huge at sunset? Here’s the twist. It isn’t any bigger.',
      },
      { step: 0, camera: CAM.SUN, labels: ['The sun'], push: 0.92, seconds: 1.3 },
      { step: 0, camera: CAM.GLITTER, labels: [], push: 0.94, seconds: 1.2 },

      // --- beat 2: stakes, and the loop is planted ---------------------------
      {
        step: 5,
        camera: CAM.SCREEN,
        move: 'cut',
        labels: [],
        push: 0.95,
        narration:
          'Measure it, and it’s the same size as at noon. Two tricks are fooling you, and neither one happens to the sun.',
      },
      { step: 5, camera: push(CAM.SCREEN, 0.18), seconds: 1.4 },

      // --- beat 3: the spoken question ---------------------------------------
      {
        step: 0,
        camera: CAM.SUN,
        move: 'cut',
        labels: [],
        push: 0.9,
        narration: 'So why does it turn orange?',
      },

      // --- beat 4: the path ---------------------------------------------------
      {
        step: 1,
        camera: CAM.SLICE,
        move: 'cut',
        narration:
          'At noon, sunlight drops straight down through the air. But at sunset it skims in sideways, through thirty eight times more air.',
      },
      { step: 1, camera: CAM.NOON, labels: ['Noon · 1× the air', 'Sunset · ~38× the air'], seconds: 1.2 },
      { step: 1, camera: CAM.SET_BEAM, labels: ['Sunset · ~38× the air'], seconds: 1.4 },

      // --- beat 5: therefore, blue loses --------------------------------------
      {
        step: 2,
        camera: CAM.SET_BEAM,
        move: 'cut',
        narration:
          'All that air is bad news for blue. Molecules knock blue light off course far more than red, so blue goes first.',
      },
      { step: 2, camera: push(CAM.SET_BEAM, 0.12), labels: ['Blue knocked out first', 'Then green'], seconds: 1.2 },
      // the molecule cutaway also re-enters step 2 below, restoring its full
      // label set so the stat shot can show 'Mostly red arrives'
      { step: 3, camera: CAM.MOL, move: 'cut', seconds: 1.6 },

      // --- beat 6: THE STAT, isolated ----------------------------------------
      {
        step: 2,
        camera: CAM.ARRIVE,
        move: 'cut',
        labels: ['Mostly red arrives'],
        narration: 'By the end, about one in four red photons survive. For blue, it’s one in four thousand.',
      },

      // --- beat 7: so-what ------------------------------------------------------
      {
        step: 1,
        camera: CAM.SLICE,
        move: 'cut',
        labels: ['Atmosphere · drawn far too thick'],
        orbit: 10,
        narration: 'That lost blue becomes someone else’s blue sky.',
      },

      // --- beat 8: re-hook, the size, refraction -------------------------------
      {
        step: 4,
        camera: CAM.REFR,
        move: 'cut',
        narration:
          'Now the size. Air also bends sunlight over the horizon, so when the sun touches the hills, it’s already set.',
      },
      { step: 4, camera: push(CAM.REFR, 0.2), labels: ['Real sun · already set', 'What you see · lifted, squashed'], seconds: 1.3 },
      {
        step: 4,
        camera: push(CAM.REFR, 0.06),
        labels: ['What you see · lifted, squashed'],
        narration: 'Its bottom bends more than its top, so it gets squashed. Shorter, not bigger.',
      },

      // --- beat 9: your brain --------------------------------------------------
      {
        step: 6,
        camera: CAM.DOME,
        move: 'cut',
        labels: ['The sky feels like a flattened dome'],
        narration:
          'So the size is all you. Your brain treats the sky like a flattened dome, so the horizon feels far away.',
      },
      {
        step: 6,
        camera: push(CAM.DOME, 0.1),
        labels: [],
        narration: 'Same sun, farther away? It must be bigger.',
      },

      // --- beat 10: button, closing the loop ------------------------------------
      {
        step: 0,
        camera: CAM.FINALE,
        move: 'cut',
        labels: [],
        push: 0.92,
        narration: 'Air paints it orange. You make it huge.',
      },
      { step: 0, camera: CAM.HOOK, labels: [], seconds: 1.5 },
    ],
  },
};
