// Editorial layer for video export. Short only (user request, 2026-11-01):
// captions on (verbatim rail), Follow overlay on, no end card.
//
// Script = the user's brief "Bulb — Light Bulb from Sand" (11 beats, ~150
// words), kept close to verbatim. Edits: "two wires carry the power in AND
// OUT" (one wire is the return), the base line names where each lead goes
// (the brief's own accuracy trap), dashes removed for the TTS.
//
// Loop: the button "...all from a pile of sand" cuts back to the opening sand
// shot, so the replay lands on the hook. Stat isolated on its own hard cut.
// The brief's big on-screen words ride as in-scene callouts (user decision),
// shown per shot via `labels`.
//
// steps: 0 sand · 1 melt · 2 blow · 3 tungsten · 4 stem · 5 seal · 6 argon
//        7 base · 8 glow · 9 melting-point · 10 heat
// Every shot has an authored portrait camera (1080x1920 / 42° solve) because
// several focus callouts hang off empty anchors the auto-framer cannot see.
// LABELS: the exporter's per-shot narrowing can only HIDE within a step (a
// label hidden by one shot never returns in a later shot of the same step),
// so each step's first shot lists every label that step uses and the silent
// cuts after it narrow from there.
// `speed` on the blow and argon beats fits their loop's late events (mould
// opening, tip-off) inside a short spoken line.
const CAM = {
  SAND_WIDE: { position: [4.24, 2.12, 3.42], target: [-0.48, 0.58, 0.12] },
  SAND_CLOSE: { position: [2.29, 1.36, 2], target: [-1.17, 0.38, 0.16] },
  MELT: { position: [1.74, 2.03, 3.25], target: [0.04, 0.57, 0.06] },
  MELT_TOP: { position: [0.72, 2.5, 1.58], target: [0.04, 0.59, 0.12] },
  BLOW: { position: [2.11, 1.69, 3.7], target: [0, 0.79, 0.06] },
  BLOW_CLOSE: { position: [0.92, 1.5, 3.6], target: [-0.03, 0.85, 0.05] },
  WIRE: { position: [2.89, 1.43, 1.72], target: [-0.08, 0.31, 0.01] },
  WIRE_HAIR: { position: [1.05, 1.41, 2.23], target: [0.09, 0.59, 0.18] },
  WIRE_COIL: { position: [0.16, 1.02, 1.68], target: [-0.73, 0.54, 0.13] },
  STEM: { position: [1.03, 1.26, 2.12], target: [0.01, 0.85, 0.03] },
  STEM_MACRO: { position: [0.32, 1.79, 0.86], target: [0, 1.36, -0.02] },
  SEAL: { position: [2.02, 2.05, 3.54], target: [0, 1.48, 0.05] },
  SEAL_FLAME: { position: [1.28, 1.7, 2.26], target: [0.01, 1.02, 0.06] },
  ARGON: { position: [3.79, 2.04, 4.14], target: [0.33, 1.09, 0.02] },
  ARGON_TUBE: { position: [1.04, 1.37, 2.24], target: [0, 1.03, 0.02] },
  BASE: { position: [1.6, 0.75, 3.03], target: [-0.02, 0.87, 0] },
  GLOW: { position: [4.5, 1.9, 3.2], target: [0.64, 0.64, -0.04] },
  GLOW_BULB: { position: [1.67, 1.4, 3.66], target: [-0.01, 0.84, 0.05] },
  TMELT: { position: [2.87, 1.58, 3.69], target: [0.32, 0.79, 0.04] },
  TMELT_FIL: { position: [2.18, 1.73, 3.23], target: [0.33, 1.21, 0.03] },
  HEAT: { position: [3.76, 2.32, 7.19], target: [0, 0.91, 0.12] },
  HEAT_CLOSE: { position: [3.3, 1.99, 4.5], target: [0.19, 1.04, 0.06] },
};

export default {
  hook: 'This light bulb started as a pile of sand.',
  titleCard: 'BULB',

  render: {
    formats: ['short'],
    captions: true,
    titleCard: true,
    followOverlay: { short: true },
    speed: 1.0, // channel voice at 1x (make-narration still defaults to 0.9)
    fps: 30,
  },

  sfxLibrary: {
    'grain-pour': { prompt: 'dry sand pouring from a funnel into a clay pot, close mic, dry, no reverb', seconds: 3, influence: 0.6 },
    'furnace-roar': { prompt: 'a gas furnace burner roaring steadily, close mic, dry, no reverb', seconds: 4, influence: 0.55 },
    'glass-clink': { prompt: 'a small thin glass bulb clinking on a workbench, single clean clink, dry', seconds: 1.2, influence: 0.75 },
    'wire-boing': { prompt: 'a thin metal spring coiling with a quick springy boing, dry, no reverb', seconds: 1.2, influence: 0.7 },
    'pump-hiss': { prompt: 'a small vacuum pump hissing as it sucks air through a thin tube, dry', seconds: 3, influence: 0.6 },
    'switch-clunk': { prompt: 'a heavy old knife switch slamming shut, one metallic clunk, dry', seconds: 1, influence: 0.8 },
    'filament-hum': { prompt: 'a soft electrical hum slowly rising in pitch, warm, dry, no reverb', seconds: 4, influence: 0.55 },
  },

  platforms: {
    shorts: {
      title: 'How a light bulb is made from a pile of sand',
      hashtags: ['#lightbulb', '#howitsmade', '#howitworks', '#3danimation', '#science'],
    },
  },

  short: {
    // cameras are authored for 9:16 already; without this the exporter adds
    // its default portrait dolly-out on top of them
    dolly: 1,
    shots: [
      // 1 · hook (the loop's landing point on replay)
      {
        step: 0,
        labels: ['A pile of sand'],
        camera: CAM.SAND_WIDE,
        narration: 'This light bulb started as a pile of sand.',
      },
      { step: 0, labels: ['A pile of sand'], camera: CAM.SAND_CLOSE, move: 'cut', push: 0.92, seconds: 2 },

      // 2 · sand -> glass
      {
        step: 1,
        labels: ['Silica sand', 'Soda ash', 'Limestone', '1,500 °C'],
        camera: CAM.MELT,
        move: 'cut',
        narration:
          'Sand is mostly silica. Add soda ash and limestone, heat it to fifteen hundred degrees, and it melts into glass.',
        sfx: [{ file: 'grain-pour', at: 0.2 }],
      },
      { step: 1, labels: ['1,500 °C'], camera: CAM.MELT_TOP, move: 'cut', push: 0.92, seconds: 3, sfx: [{ file: 'furnace-roar', at: 0 }] },

      // 3 · the shell
      {
        step: 2,
        labels: ['Two-part mould'],
        camera: CAM.BLOW,
        move: 'cut',
        speed: 1.8,
        narration: 'Blow a blob of it into a mould: that’s your bulb.',
      },
      { step: 2, labels: [], camera: CAM.BLOW_CLOSE, move: 'cut', speed: 1.8, orbit: 10, seconds: 1.6, sfx: [{ file: 'glass-clink', at: 0.4 }] },

      // 4 · tungsten
      {
        step: 3,
        labels: ['Tungsten: 0.046 mm', '580 mm of wire', 'A human hair'],
        camera: CAM.WIRE,
        move: 'cut',
        narration: 'Inside goes tungsten wire as thin as a hair, more than half a metre of it, coiled, then coiled again.',
      },
      { step: 3, labels: ['A human hair'], camera: CAM.WIRE_HAIR, move: 'cut', seconds: 1.6 },
      { step: 3, labels: [], camera: CAM.WIRE_COIL, move: 'cut', push: 0.92, seconds: 2.4, sfx: [{ file: 'wire-boing', at: 0.1 }] },

      // 5 · the stem
      {
        step: 4,
        labels: ['Lead-in wires', 'Support hooks'],
        camera: CAM.STEM,
        move: 'cut',
        narration: 'Two wires carry the power in and out. Tiny hooks hold the coil in the air.',
      },
      { step: 4, labels: ['Support hooks'], camera: CAM.STEM_MACRO, move: 'cut', push: 0.92, seconds: 2 },

      // 6 · the air must go
      {
        step: 5,
        labels: ['Air: 21% oxygen', 'Sealing flame'],
        camera: CAM.SEAL,
        move: 'cut',
        narration: 'Now the air has to go. Oxygen would burn the filament out in seconds.',
      },
      { step: 5, labels: ['Sealing flame'], camera: CAM.SEAL_FLAME, move: 'cut', orbit: -10, seconds: 2 },

      // 7 · argon
      {
        step: 6,
        labels: ['Air pumped out', 'Argon in', 'Exhaust tube'],
        camera: CAM.ARGON,
        move: 'cut',
        speed: 1.5,
        narration: 'So it’s pumped out, refilled with argon, which won’t react, and sealed shut.',
        sfx: [{ file: 'pump-hiss', at: 0.2 }],
      },
      { step: 6, labels: ['Exhaust tube'], camera: CAM.ARGON_TUBE, move: 'cut', speed: 1.5, push: 0.93, seconds: 2 },

      // 8 · the base
      {
        step: 7,
        labels: ['Screw shell', 'Bottom contact'],
        camera: CAM.BASE,
        move: 'cut',
        narration: 'Then cement on the metal base: one wire to the tip, one to the thread.',
      },

      // 9 · switch it on (red -> orange -> white)
      {
        step: 8,
        labels: ['2,000 °C+'],
        camera: CAM.GLOW,
        move: 'cut',
        narration:
          'Switch it on. The thin tungsten resists the current and heats past two thousand degrees, until it glows white.',
        sfx: [{ file: 'switch-clunk', at: 0.8 }, { file: 'filament-hum', at: 1.2 }],
      },
      { step: 8, labels: ['2,000 °C+'], camera: CAM.GLOW_BULB, move: 'cut', push: 0.92, seconds: 3 },

      // 10 · why it survives
      {
        step: 9,
        labels: ['Tungsten melts: 3,422 °C', 'Filament: 2,000 °C+'],
        camera: CAM.TMELT,
        move: 'cut',
        narration: 'Tungsten survives because it melts at 3,422 degrees, higher than any other metal.',
      },
      { step: 9, labels: ['Tungsten melts: 3,422 °C', 'Filament: 2,000 °C+'], camera: CAM.TMELT_FIL, move: 'cut', push: 0.94, seconds: 2 },

      // 11 · the stat, isolated on a hard cut
      {
        step: 10,
        labels: ['Light: under 5%', 'Heat: the rest'],
        camera: CAM.HEAT_CLOSE,
        move: 'cut',
        narration: 'And the twist? Less than five percent of that power becomes light.',
      },
      {
        step: 10,
        labels: ['Heat: the rest'],
        camera: CAM.HEAT,
        move: 'cut',
        orbit: 10,
        narration: 'The rest is heat...',
      },

      // 12 · button: cuts back to the opening frame for the loop
      {
        step: 0,
        labels: ['A pile of sand'],
        camera: CAM.SAND_WIDE,
        move: 'cut',
        narration: 'all from a pile of sand.',
      },
    ],
  },
};
