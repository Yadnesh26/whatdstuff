// Editorial layer for video export. Short only (user request, 2026-11-23):
// captions on (verbatim rail + title card), Follow overlay on (user asked for
// it), no end card (not asked), no sfx (not asked; can be added later without
// re-voicing).
//
// HOOK (user's wording, story.js): the short opens on the payoff. A finger
// touches the spinning blade and the saw stops dead and drops, timed so the
// stop lands on the word "stopped", then the question.
//
// VOICE: Fish Audio "Ethan" (official Fish voice 536d3a5e000945adb7038665781a4aca),
// the channel's pick for the last four shorts while ElevenLabs is out of quota.
// render.mjs cannot pick the Fish engine, so the take is made by hand and the
// cache hash stamped (see memory: fish-voice-export):
//   node scripts/make-narration.mjs table-saw-safety-brake --format short --engine fish \
//     --voice 536d3a5e000945adb7038665781a4aca --speed 1.0
//   (stamp renders/table-saw-safety-brake/audio/short-narration.hash = sha1 of
//    JSON.stringify({ text: shots' narration joined by ' ', voice: null, speed: 1 }))
//   node scripts/render.mjs table-saw-safety-brake --skip-narration --port 5174
//   node scripts/add-follow-overlay.mjs renders/table-saw-safety-brake/short-final.mp4 --force
//
// Angle (story.js): the blade itself is the sensor. Loop: planted in line 2
// ("walked away with a nick"), closed by the button "A nick, not a finger." over
// the nicked fingertip, so the replay lands on the hook. Stat (touch to dead
// stop, under five milliseconds) isolated on its own hard cut.
//
// steps: 0 hook (impact) · 1 inside · 2 sense · 3 touch · 4 fire · 5 stop · 6 nick · 7 run
// Every step replays the same event, time-warped, from the start of its lap, so
// per-shot `speed` is how a line is put on its event (each step's phase starts
// at 0 on first activation; shot 0 also gets the exporter's 2 s warm-up).
// In-scene callouts hidden on every shot (`labels: []`): right-anchored pills
// get cut by the 9:16 crop (the default for shorts since the dishwasher short).
// Authored for 1080x1920 / 42° from world anchors read out of the scene (the
// auto-framer is blind here: the hook/nick callouts hang off empty anchors, and
// "Skin drains the signal" is parented to the whole arbor, which put its solved
// camera under the table).
const CAM = {
  HOOK: { position: [-0.6, 3.17, 0.6], target: [0.0, 2.95, 0.18] }, // low, side-on: the blade disc and the finger meeting it fill the frame
  NICK_HOLD: { position: [-0.36, 3.03, 0.38], target: [0.02, 2.95, 0.15] }, // the hook's fingertip after the stop (fed ~0.15 on)
  NICK: { position: [-0.5, 3.06, 0.62], target: [0.0, 2.92, 0.3] },
  INSIDE: { position: [-2.75, 2.45, 0.7], target: [-0.15, 2.2, -0.1] },
  SENSE: { position: [-0.7, 2.05, 0.6], target: [0.0, 2.4, 0.1] }, // looking up at the drive plate on the blade face
  SENSE_FRONT: { position: [-0.12, 2.2, 1.0], target: [0.0, 2.38, 0.16] }, // blade edge-on: a plate either side
  TOUCH: { position: [-0.55, 3.15, 0.85], target: [0.05, 2.93, 0.3] },
  FIRE: { position: [0.95, 2.45, -0.05], target: [0.0, 2.42, -0.38] },
  STOP: { position: [-1.85, 2.75, 0.05], target: [0.0, 2.6, -0.2] },
};

export default {
  // the derived title (SKIN-SENSING TABLE SAW) is too wide for the 9:16 frame
  titleCard: 'SKIN-SENSING SAW',

  hook: 'Do you know how this table saw stopped in five milliseconds?',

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
      title: 'This table saw stops in 5 milliseconds when it touches skin (how it knows)',
      hashtags: ['#tablesaw', '#woodworking', '#safety', '#howitworks', '#3danimation'],
    },
  },

  short: {
    shots: [
      // 1 · hook: the stop lands on "stopped"
      {
        step: 0,
        labels: [],
        camera: CAM.HOOK,
        dolly: 1,
        move: 'cut',
        speed: 1.4, // bite at 1.84 s, dead stop at 1.99 s: on "stopped" (1.88-2.08)
        narration: 'Do you know how this table saw stopped in five milliseconds?',
      },

      // 2 · stakes + the planted loop (slowed so the flinch lands before the rewind)
      {
        step: 0,
        labels: [],
        camera: CAM.HOOK,
        dolly: 1,
        move: 'cut',
        speed: 0.03,
        seconds: 2.75,
        narration: 'That finger just touched a blade spinning at four thousand RPM, and it walked away with a nick.',
      },
      { step: 0, labels: [], camera: CAM.NICK_HOLD, dolly: 1, move: 'cut', speed: 0.03, push: 0.92, seconds: 2.2 },

      // 3 · the question, over the opened cabinet
      {
        step: 1,
        labels: [],
        camera: CAM.INSIDE,
        dolly: 1,
        move: 'cut',
        narration: 'So how does a saw tell your finger from a piece of wood?',
      },
      { step: 1, labels: [], camera: CAM.INSIDE, dolly: 1, push: 0.92, seconds: 1.6 },

      // 4 · the sensor
      {
        step: 2,
        labels: [],
        camera: CAM.SENSE,
        dolly: 1,
        move: 'cut',
        speed: 0.6,
        narration: 'The blade itself is the sensor.',
      },
      {
        step: 2,
        labels: [],
        camera: CAM.SENSE,
        dolly: 1,
        speed: 0.6,
        seconds: 3.9,
        narration: 'A plate beside it puts a tiny electrical signal on the steel without touching it, and a second plate reads it back.',
      },
      { step: 2, labels: [], camera: CAM.SENSE_FRONT, dolly: 1, move: 'cut', speed: 0.6, push: 0.94, seconds: 1.7 },
      {
        step: 2,
        labels: [],
        camera: CAM.SENSE,
        dolly: 1,
        move: 'cut',
        speed: 0.6,
        push: 0.92,
        narration: 'Dry wood barely conducts, so cutting it changes nothing.',
      },

      // 5 · skin drains it
      {
        step: 3,
        labels: [],
        camera: CAM.TOUCH,
        dolly: 1,
        move: 'cut',
        speed: 1.25,
        narration: 'But your body is mostly salty water. The moment skin touches a tooth, the signal drains into you, and the reading drops.',
      },

      // 6 · the cartridge fires
      {
        step: 4,
        labels: [],
        camera: CAM.FIRE,
        dolly: 1,
        move: 'cut',
        speed: 0.45,
        narration: 'So the saw fires.',
      },
      {
        step: 4,
        labels: [],
        camera: CAM.FIRE,
        dolly: 1,
        move: 'cut',
        speed: 0.45,
        push: 0.93,
        narration: 'In this cartridge, a spring squeezed to a hundred and fifty pounds is held back by a wire a quarter of a millimetre thick.',
      },
      {
        step: 4,
        labels: [],
        camera: CAM.FIRE,
        dolly: 1,
        move: 'cut',
        speed: 1.65,
        narration: 'A surge of current melts that wire, and the spring slams a block of aluminium into the teeth.',
      },

      // 7 · the stop and the drop
      {
        step: 5,
        labels: [],
        camera: CAM.STOP,
        dolly: 1,
        move: 'cut',
        speed: 3.5,
        seconds: 1.2,
        narration: 'The teeth bite into the soft metal and jam. All that spin has to go somewhere, so it yanks the whole blade down under the table.',
      },
      { step: 5, labels: [], camera: CAM.STOP, dolly: 1, move: 'cut', speed: 0.6, push: 0.92, seconds: 5.58 },

      // 8 · THE STAT: isolated, hard cut in on the fingertip and the clock
      {
        step: 6,
        labels: [],
        camera: CAM.NICK,
        dolly: 1,
        move: 'cut',
        speed: 2.3,
        narration: 'Touch to dead stop: under five milliseconds.',
      },

      // 9 · so-what: the reflex
      {
        step: 6,
        labels: [],
        camera: CAM.NICK,
        dolly: 1,
        move: 'cut',
        speed: 0.3,
        narration: 'Your reflexes need about two hundred milliseconds just to get started. So by the time you flinch, the blade is already gone.',
      },

      // 10 · button: closes the "nick" loop, replays into the hook
      {
        step: 6,
        labels: [],
        camera: CAM.NICK,
        dolly: 1,
        move: 'cut',
        push: 0.9,
        speed: 0.1,
        narration: 'A nick, not a finger.',
      },
    ],
  },
};
