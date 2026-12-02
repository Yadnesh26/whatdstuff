// Editorial layer for video export. Short only (user request, 2026-11-30:
// "export short captioned follow overlay"): captions on (verbatim rail + title
// card), Follow overlay on (user asked for it), no end card (not asked), no
// sfx (not asked; can be added later without re-voicing).
//
// WEAPON CONTENT: mechanism only, encyclopedia level (story.js scope note): no
// filler names, masses, construction or handling detail. The user asked for a
// short-form cut, the same call as sniper-rifle / gun-silencer / rpg-launcher,
// accepting the age-restriction / demonetization risk on short platforms.
//
// VOICE: Fish Audio "Ethan" (official Fish voice 536d3a5e000945adb7038665781a4aca),
// the channel's pick while ElevenLabs is out of quota. render.mjs cannot pick
// the Fish engine, so the take is made by hand and the cache hash stamped:
//   node scripts/make-narration.mjs grenade --format short --engine fish \
//     --voice 536d3a5e000945adb7038665781a4aca --speed 1.0
//   (stamp renders/grenade/audio/short-narration.hash = sha1 of
//    JSON.stringify({ text: shots' narration joined by ' ', voice: null, speed: 1 }))
//   node scripts/render.mjs grenade --skip-narration --port 5174
//   node scripts/add-follow-overlay.mjs renders/grenade/short-final.mp4 --force
//
// Angle (story.js): pulling the pin does not start a grenade; the pin locks a
// lever, the lever holds a hammer, and the clock is a column of burning
// powder. Loop: planted in line 2 ("the clock doesn't start until something
// else lets go"), closed by the button "The pin is the lock. The lever is the
// clock." over the solid grenade throwing its lever, which hands the replay
// back to the hook. Stat (about four and a half seconds of burn) isolated on
// its own hard cut onto the detonator.
//
// steps: 0 grenade · 1 locks · 2 striker · 3 timer · 4 burst · 5 run
// Each step's loop starts at phase 0 on first activation (shot 0 also gets the
// exporter's 2 s warm-up), so the hook opens with the pin sliding out of step
// 1's lap while the grip arrow holds the lever.
// Per-shot `speed` solved against short-words.json (Fish take, 73.6 s):
//   step 2 at 0.7: swing 1 lands as "striker" is said, the re-cock plays under
//   "wound up by a spring", swing 2 starts on "whips", swing 3's primer flash
//   lands on "flashes".
//   step 3 at 0.53: the burn front lights under the re-hook and reaches the
//   detonator on "four and a half seconds" (the COL_MID cut follows it down).
//   step 4 at 0.625: the burst fires on "fires"; the rewind plays on the
//   pineapple shots, where the grenade is out of frame.
//   step 5 at 0.33 / 0.1 / 0.1 (the button shot runs ~4.9 s, so 0.25 let
//   the lever fly back on during "clock"): the lever flips on "the hammer falls" and the
//   struck pose holds through the button instead of re-cocking on screen.
// In-scene callouts hidden on every shot (`labels: []`): the 9:16 crop cuts
// the pills (the default for shorts). Cameras authored for 1080x1920 / 42°
// with a projection solve (dolly: 1 = used literally).
const CAM = {
  WHOLE: { position: [3.302, 2.817, 7.558], target: [-0.006, 1.088, 0.127] },
  WHOLE_END: { position: [-4.165, 3.15, 7.367], target: [0.01, 1.068, 0.137] },
  LEVER: { position: [2.629, 2.75, 3.971], target: [0.383, 1.958, 0.08] },
  FUZE: { position: [1.837, 3.427, 2.748], target: [-0.007, 2.382, 0.114] },
  LOCKS: { position: [4.218, 3.535, 4.907], target: [0.418, 1.84, 0.378] },
  PIN: { position: [4.22, 4.023, 2.905], target: [-0.323, 2.716, 0.282] },
  STRIKE_WIDE: { position: [0.359, 3.009, 3.122], target: [0.016, 2.722, -0.144] },
  STRIKE: { position: [0.303, 2.911, 1.915], target: [0.095, 2.737, -0.062] },
  COL_TOP: { position: [0.109, 2.671, 1.526], target: [-0.001, 2.588, -0.046] },
  TIMER: { position: [0.28, 2.31, 3.955], target: [-0.004, 2.097, -0.103] },
  COL_MID: { position: [0.11, 1.674, 1.537], target: [0, 1.591, -0.037] },
  DETONATOR: { position: [0.11, 1.227, 1.542], target: [0, 1.144, -0.037] },
  BURST: { position: [1.648, 3.377, 11.706], target: [-0.13, 0.894, -0.943] },
  BURST_CLOSE: { position: [0.942, 2.431, 6.484], target: [-0.043, 1.055, -0.526] },
  PINE: { position: [2.139, 2.208, 3.979], target: [3.165, 1.167, -1.838] },
  RUN: { position: [-3.535, 3.469, 6.368], target: [0.031, 1.691, 0.192] },
};

const S = (step, camera, extra = {}) => ({ step, labels: [], camera, dolly: 1, ...extra });

export default {
  hook: 'Pulling the pin doesn’t start a grenade.',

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
      title: 'Pulling the pin doesn’t start a grenade. Here’s what does.',
      hashtags: ['#grenade', '#howitworks', '#3danimation', '#engineering', '#physics'],
    },
  },

  short: {
    shots: [
      // 1 · hook: the whole grenade, the pin sliding out while the lever stays put
      S(1, CAM.WHOLE, { narration: 'Pulling the pin doesn’t start a grenade.' }),

      // 2 · stakes + the planted loop
      S(0, CAM.LEVER, {
        move: 'cut',
        narration: 'Films treat the pin as the trigger. But the pin is only a lock, and the clock doesn’t start until something else lets go.',
      }),
      S(0, CAM.WHOLE, { move: 'cut', orbit: 14, seconds: 2.4 }),

      // 3 · the question
      S(0, CAM.FUZE, { move: 'cut', push: 0.92, narration: 'So what’s actually holding everything back?' }),

      // 4 · the lever: clip and pin out, nothing moves
      S(1, CAM.LOCKS, {
        move: 'cut',
        narration: 'This curved lever down the side. While it’s held flat, the clip and the pin can both come out, and nothing inside moves at all.',
      }),
      S(1, CAM.PIN, { move: 'cut', push: 0.94, seconds: 2.2 }),

      // 5 · reveal: the cut fuze
      S(2, CAM.STRIKE_WIDE, {
        move: 'cut',
        speed: 0.7,
        narration: 'Cut the fuze open and you see why. Under the lever sits the striker, a little hammer on a hinge, wound up by a spring.',
      }),
      S(2, CAM.STRIKE, { move: 'cut', speed: 0.7, push: 0.93, seconds: 2.0 }),

      // 6 · the swing and the primer
      S(2, CAM.STRIKE_WIDE, {
        move: 'cut',
        speed: 0.7,
        narration: 'The instant the lever lets go, the spring whips the striker over the top. It flings the lever clear, which is the ping you hear.',
      }),
      S(2, CAM.STRIKE, { move: 'cut', speed: 0.7, narration: 'Then it slams into the primer, a tiny cap that flashes when it’s hit.' }),

      // 7 · re-hook: a change of scale down the column
      S(3, CAM.COL_TOP, { move: 'cut', speed: 0.53, narration: 'Here’s the part that surprises people. That flash doesn’t set off the charge.' }),

      // 8 · the powder timer
      S(3, CAM.TIMER, {
        move: 'cut',
        speed: 0.53,
        narration: 'It lights a thin column of slow-burning powder down the middle of the fuze. There’s no clockwork and no electronics. That column is the whole timer.',
      }),
      S(3, CAM.COL_MID, { move: 'cut', speed: 0.53, push: 0.94, seconds: 1.8 }), // follows the burn front down,

      // 9 · the stat, hard cut onto the detonator
      S(3, CAM.DETONATOR, { move: 'cut', speed: 0.53, narration: 'Burning down to the detonator takes about four and a half seconds.' }),

      // 10 · the burst
      S(4, CAM.BURST_CLOSE, {
        move: 'cut',
        speed: 0.625,
        narration: 'But when it gets there, the detonator fires the charge, and the steel ball itself tears apart.',
      }),
      S(4, CAM.BURST, { move: 'cut', speed: 0.625, narration: 'The shell is the shrapnel.' }),

      // 11 · so-what: the pineapple myth
      S(4, CAM.PINE, {
        move: 'cut',
        speed: 0.625,
        orbit: -10,
        narration: 'Old pineapple grenades had deep grooves, because people thought the grooves told the shell where to break.',
      }),
      S(4, CAM.PINE, { move: 'cut', speed: 0.625, push: 0.92, narration: 'They mostly didn’t, and modern ones are smooth balls.' }),

      // 12 · recap over the solid grenade throwing its lever
      S(5, CAM.RUN, {
        move: 'cut',
        speed: 0.33,
        narration: 'Put it together. The pin only stops the lever moving. The lever holds back the hammer. And once the hammer falls, the powder counts.',
      }),

      // 13 · button: closes the loop, hands the replay back to the hook
      S(5, CAM.WHOLE_END, { move: 'cut', speed: 0.1, push: 0.95, narration: 'The pin is the lock. The lever is the clock.' }),
      S(5, CAM.WHOLE_END, { speed: 0.1, push: 0.95, seconds: 1.2 }),
    ],
  },
};
