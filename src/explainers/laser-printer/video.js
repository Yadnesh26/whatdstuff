// Editorial layer for video export (scripts/export-video.mjs).
//
// LENS (from story.js): a laser printer has no ink. It draws the page in
// static electricity, dusts it with plastic powder and irons that powder in.
// Planted loop: the hook "There's no ink inside a laser printer." is closed by
// the button "No ink. Just static, light and a hot iron.", which also re-primes
// the hook on replay. Second payoff: "every sheet comes out warm" (zone 2) is
// cashed in the so-what line.
//
// SCRIPTING: one flowing single-take voiceover; lines hand off with so / but /
// then / here's / now. No em/en dashes, no colons.
//
// STAT PLACEMENT: "two hundred degrees" gets its own hard cut onto a
// tight shot of the heat roller with the halogen lamp glowing inside it.
//
// LABELS: every shot hides the in-scene callouts (labels: []); a 9:16 crop
// cuts the right-anchored pills in half (same call as dishwasher / 3d-printer).
// The slice (D) callouts hang off the whole slice group, so the solver can't
// frame from them: those shots use authored portrait cameras, solved with a
// 1080x1920 / 42° projection probe.
//
// AUDIO: narration only. Requested without sfx, so there is no sfxLibrary and
// no shot carries `sfx`.
const hidden = { labels: [] };

export default {
  hook: "There's no ink inside a laser printer.",

  // Requested explicitly: short only, captioned + follow overlay, no sfx.
  // No end card (not asked for, and no long-form exists to point at).
  render: {
    formats: ['short'],
    captions: true,
    captionStyle: 'bold-karaoke',
    titleCard: true,
    endCard: false,
    followOverlay: true,
    speed: 1.0, // channel voice at 1x (make-narration still defaults to 0.9)
    fps: 30,
  },

  short: {
    shots: [
      // Zone 1 - hook on the whole closed printer
      {
        step: 0,
        ...hidden,
        frame: null,
        orbit: 10,
        narration: "There's no ink inside a laser printer.",
      },

      // Zone 2 - second surprise, plant "warm"
      {
        step: 0,
        ...hidden,
        camera: { position: [2.66, 4.8, 5.21], target: [0.02, 1.29, 0.38] },
        move: 'cut',
        push: 0.9,
        narration: 'It draws your page with static, and every sheet comes out warm.',
      },

      // Zone 3 - the spoken question, over the cutaway
      {
        step: 1,
        ...hidden,
        camera: { position: [7.52, 3.37, 1.93], target: [0.4, 0.48, -0.07] },
        move: 'cut',
        orbit: -8,
        narration: 'So how does static end up stuck to paper?',
      },
      { step: 1, ...hidden, camera: { position: [5, 2.04, 1.61], target: [0.67, 0.75, 0.17] }, push: 0.92, seconds: 1.4 },

      // Zone 4a - charge the drum
      {
        step: 2,
        ...hidden,
        camera: { position: [3.98, 4.15, -4.84], target: [0.82, 1.49, -0.54] },
        move: 'cut',
        narration: 'It starts with a drum. A rubber roller coats that drum in negative charge.',
      },
      { step: 2, ...hidden, camera: { position: [3.24, 3.71, -3.42], target: [1.03, 1.85, -0.41] }, push: 0.92, seconds: 1.3 },

      // Zone 4b - the laser scanner
      {
        step: 3,
        ...hidden,
        camera: { position: [2.71, 4.63, 2.9], target: [0.17, 1.18, 0.06] },
        move: 'cut',
        orbit: 8,
        narration: 'Then a laser hits a mirror spinning over twenty thousand times a minute, and sweeps the charged drum line by line.',
      },
      { step: 3, ...hidden, camera: { position: [1.39, 3.43, 1.17], target: [0.33, 1.3, -0.26] }, push: 0.9, seconds: 1.4 },

      // Zone 4c - the invisible picture
      {
        step: 4,
        ...hidden,
        camera: { position: [2.58, 6.89, 2.22], target: [0.88, 1.8, 0.16] },
        move: 'cut',
        narration: "Wherever the laser lands, the charge leaks away. Your page is now a picture of missing charge you can't see.",
      },
      { step: 4, ...hidden, camera: { position: [2.14, 5.09, 1.43], target: [1.07, 1.89, 0.14] }, push: 0.92, seconds: 1.3 },

      // Zone 4d - re-hook: toner (change of scale onto the hopper)
      {
        step: 5,
        ...hidden,
        camera: { position: [4.02, 2.61, 9.09], target: [0.42, 1.21, 1.68] },
        move: 'cut',
        narration: "Here's the trick. Toner is plastic powder, and that powder is charged too.",
      },
      {
        step: 5,
        ...hidden,
        camera: { position: [2.66, 1.91, 3.91], target: [0.91, 1.23, 0.33] },
        move: 'cut',
        push: 0.92,
        narration: 'So it jumps only where the laser drained the charge, and the picture turns black.',
      },

      // Zone 4e - transfer
      {
        step: 6,
        ...hidden,
        camera: { position: [6.71, 4.91, -5.51], target: [0.91, 1.14, -0.93] },
        move: 'cut',
        narration: "But the picture is still on the drum. A roller under the paper pulls the powder down onto the page.",
      },
      { step: 6, ...hidden, camera: { position: [6.46, 6.4, -5.48], target: [1.01, 0.94, -1.84] }, orbit: 6, seconds: 1.4 },

      // Zone 4f - loose toner on the way to the fuser
      {
        step: 7,
        ...hidden,
        camera: { position: [5.63, 5.4, -0.15], target: [1.01, 0.92, -2] },
        move: 'cut',
        narration: 'Now that powder is just dust on the paper. One swipe would smear it.',
      },

      // Zone 5 - the stat, isolated on a hard cut onto the heat roller
      {
        step: 7,
        ...hidden,
        camera: { position: [5.1, 2.15, -3.01], target: [1.03, 0.85, -3.5] },
        move: 'cut',
        narration: 'So the fuser squeezes the paper between rollers at two hundred degrees.',
      },
      {
        step: 7,
        ...hidden,
        camera: { position: [6.14, 5.89, -6.48], target: [1.03, 0.92, -5.02] },
        move: 'cut',
        narration: 'The plastic powder melts right into the paper.',
      },

      // Zone 6 - so-what, cashing in "warm"
      {
        step: 8,
        ...hidden,
        frame: null,
        move: 'cut',
        orbit: 14,
        narration: "That's why every sheet comes out warm, and slightly shiny.",
      },

      // Zone 7 - button, closes the "no ink" loop
      {
        step: 8,
        ...hidden,
        frame: null,
        orbit: 12,
        push: 0.95,
        narration: 'No ink. Just static, light and a hot iron.',
      },
    ],
  },
};
