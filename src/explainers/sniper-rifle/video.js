// Editorial layer for video export. FIREARM: conceptual physics only (the
// encyclopedia-level ballistics and optics already on the page, no build or
// tactical detail). The user explicitly asked for a short-form cut, accepting
// the age-restriction / demonetization risk of firearm content on short
// platforms (same call as gun-silencer, 2026-10-14). No SFX, by request.
//
// One flowing single-take voiceover. Angle: the scope is a ruler, not a
// magnifying glass. Stat: aimed dead on at 1 km, the bullet lands 12.5 m low.
// Loop planted in shot 1 ("why real snipers spend so long turning knobs"),
// closed in the button ("The knobs aim.").
//
// steps: 0 rifle · 1 bolt · 2 fire · 3 optics · 4 zoom · 5 turret
//        6 range · 7 recoil · 8 run
//
// Portrait (9:16) cameras are authored: the rifle and the lifted scope are
// long horizontal objects the solver shrinks to a strip. The rifle is seen
// from behind the butt so its axis runs corner to corner; the scope shots
// stack the eyepiece view above the cutaway; the range looks downrange from
// behind the shooter. Labels are off throughout: at portrait width the
// callouts near the edge wrap into tall stacks, and the captions carry the
// numbers.
//
// Range timing (the range lap is 9 s and restarts whenever step 6 is
// activated from another step): shot A, aimed straight, flies 0.45-2.4 s and
// lands low; shot B, dialled, fires ~4 s and hits ~6 s. The stat cut lands in
// the second lap with shot A's low impact on screen; the last range beat
// restarts the lap so "arcs down onto the target" meets shot B's hit.
const CAM = {
  WIDE: { position: [-3.6, 2.5, 2.2], target: [0.0, 1.0, 0] },
  OPTICS: { position: [1.3, 2.1, 3.8], target: [1.2, 1.95, 0] },
  RAYS: { position: [2.6, 2.4, 2.6], target: [0.3, 1.7, 0] },
  FIRE: { position: [1.8, 2.0, 2.2], target: [-0.2, 1.1, 0] },
  RANGE: { position: [-4.2, 3.4, 2.2], target: [0.8, 1.0, -0.2] },
  DROP: { position: [5.0, 1.9, 2.6], target: [3.0, 0.8, -0.1] },
  TURRET: { position: [1.0, 2.3, 2.4], target: [0.6, 1.8, 0] },
  VIEW: { position: [1.65, 2.25, 4.4], target: [1.5, 2.1, 0] },
};

export default {
  hook: 'Aim dead on at a kilometre\nand you’ll miss by over twelve metres.',

  render: {
    formats: ['short'],
    captions: true,
    titleCard: true,
    followOverlay: { short: true, long: false },
    fps: 30,
  },

  platforms: {
    shorts: {
      title: 'Why snipers spend so long turning knobs',
      hashtags: ['#howitworks', '#physics', '#3danimation', '#ballistics', '#explained'],
    },
  },

  short: {
    shots: [
      {
        step: 0,
        labels: [],
        camera: CAM.WIDE,
        narration:
          'Aim dead on at a kilometre and you’ll miss by over twelve metres. That’s why real snipers spend so long turning knobs.',
      },
      { step: 0, labels: [], camera: CAM.WIDE, push: 0.88, seconds: 2 },
      {
        step: 3,
        labels: [],
        camera: CAM.OPTICS,
        narration:
          'Those knobs sit on the scope, and the scope is less a magnifying glass than a ruler, with marks etched right on the crosshair. So what is it measuring?',
      },
      { step: 3, labels: [], camera: CAM.RAYS, push: 0.9, seconds: 2 },
      {
        step: 2,
        labels: [],
        camera: CAM.FIRE,
        narration:
          'How far the bullet falls. It leaves the barrel at seven hundred and ninety metres a second, over twice the speed of sound, but gravity starts pulling the instant it’s out.',
      },
      { step: 2, labels: [], camera: CAM.FIRE, orbit: 12, seconds: 2.5 },
      {
        step: 6,
        labels: [],
        camera: CAM.RANGE,
        narration:
          'Over a kilometre it slows to the speed of sound and flies for almost two seconds, while a light breeze pushes it sideways.',
      },
      { step: 6, labels: [], camera: CAM.RANGE, push: 0.9, seconds: 2 },
      {
        step: 6,
        labels: [],
        camera: CAM.DROP,
        move: 'cut',
        narration: 'By the target, it has dropped twelve and a half metres.',
      },
      {
        step: 5,
        labels: [],
        camera: CAM.TURRET,
        narration:
          'So the shooter dials it out. Each click of the top knob moves the aim ten centimetres at a kilometre, and that drop is a hundred and twenty five clicks.',
      },
      { step: 5, labels: [], camera: CAM.VIEW, seconds: 2.5 },
      {
        step: 6,
        labels: [],
        camera: CAM.RANGE,
        narration: 'Then they aim high and upwind, and the same bullet arcs down onto the target.',
      },
      {
        step: 8,
        labels: [],
        camera: CAM.WIDE, // the opening frame: the short loops on replay
        narration: 'The knobs aim. You just hold still.',
      },
    ],
  },
};
