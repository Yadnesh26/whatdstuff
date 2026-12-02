import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildGrenade } from './model.js';

// Zoom-in / reveal story: the sealed grenade -> clip and pin pulled while a
// grip holds the lever (nothing moves) -> cut open, the lever released and the
// striker swinging onto the primer -> the powder delay burning down to the
// detonator, with a seconds readout -> the burst, the far half of the shell
// flying apart beside an old grooved "pineapple" -> the solid grenade again.
//
// Each step drives ONE lap scalar through a LOCAL tween state; onEnter pins
// every flag and zeroes every other scalar (handles.pin), so scrolling either
// way lands on a clean frame.
//
// Mechanism only (story.js scope note): the filler is "the charge".

const D2R = Math.PI / 180;
const HALF_V = Math.tan(21 * D2R); // FOV_REF 42 deg
const ASPECT = 1.6; // REF_ASPECT

// Camera that orbits `c` at (azimuth, elevation, distance) and then slides
// sideways so `c` lands at screen (0.5 + sx/2, 0.5 + sy/2): sx 0.36 puts the
// subject at x 0.68, clear of the text panel.
function shot(c, az, el, dist, sx = 0.36, sy = 0) {
  const f = [Math.cos(el * D2R) * Math.sin(az * D2R), Math.sin(el * D2R), Math.cos(el * D2R) * Math.cos(az * D2R)];
  const right = [f[2], 0, -f[0]];
  const rl = Math.hypot(...right);
  right[0] /= rl;
  right[2] /= rl;
  // up = f x right (the camera looks along -f)
  const up = [
    f[1] * right[2] - f[2] * right[1],
    f[2] * right[0] - f[0] * right[2],
    f[0] * right[1] - f[1] * right[0],
  ];
  const dx = sx * dist * HALF_V * ASPECT;
  const dy = sy * dist * HALF_V;
  const target = c.map((v, i) => v - right[i] * dx - up[i] * dy);
  const position = target.map((v, i) => v + f[i] * dist);
  return { position: position.map((v) => +v.toFixed(3)), target: target.map((v) => +v.toFixed(3)) };
}

const view =
  (flags, labels) =>
  ({ handles }) => {
    handles.pin(flags);
    handles.setLabels(labels);
  };

const lap = (key, duration) => ({ tl, handles }) => {
  const s = { t: 0 }; // LOCAL tween state, never shared across steps
  tl.add(s, {
    t: 1,
    duration,
    ease: 'linear',
    onUpdate: () => handles.lap(key, s.t),
  });
};

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildGrenade({ scene });
  },

  steps: [
    {
      id: 'grenade',
      heading: 'A steel ball with a lock on top',
      body: 'This is a fragmentation grenade of the M67 pattern: a smooth steel ball 64 mm across, about the size of a baseball. Screwed into its top is the fuze, and around the fuze sit three safety parts: a curved lever down one side, a ring and pin through the lever, and a small spring clip over both.',
      hint: 'Drag to orbit · scroll to look inside.',
      camera: shot([0.05, 1.5, 0], 24, 12, 6.2),
      dofAperture: 0.00001,
      focus: ['Safety lever'],
      onEnter: view({}, 'exterior'),
      timeline: lap('sway', 9000),
    },
    {
      id: 'locks',
      heading: 'The pin is only a lock',
      body: 'Films treat the pin as the trigger. It is not. The clip and the pin only stop the lever from moving. With the lever held down, the clip and pin can come out and nothing inside moves at all. The lever alone keeps the striker cocked.',
      hint: 'Looped: the clip and pin go back in at the end.',
      camera: shot([0.3, 1.95, 0.15], 40, 16, 3.9, 0.32),
      dofAperture: 0.00006,
      focus: ['Safety pin', 'Your grip holds the lever'],
      onEnter: view({ grip: 1 }, 'locks'),
      timeline: lap('locks', 7000),
    },
    {
      id: 'striker',
      heading: 'Let go, and a hammer swings',
      body: 'Cut the fuze open and you see why the lever matters. Under it sits the striker, a small hinged hammer wound up by a spring and held back by nothing but the lever. Let go and the spring whips the striker over the top of the fuze. It throws the lever clear as it goes, which is the "ping" of the spoon flying off, and lands on the primer, a tiny cap that flashes when it is hit.',
      hint: 'Looped: the fuze re-cocks itself between swings.',
      camera: shot([0.1, 2.6, 0], 6, 5, 1.6, 0.3),
      dofAperture: 0.00022,
      focus: ['Striker'],
      onEnter: view({ cut: 1, noPin: 1 }, 'striker'),
      timeline: lap('strike', 5000),
    },
    {
      id: 'timer',
      heading: 'The clock is a burning fuse',
      body: 'The primer does not set off the charge. Its flash lights the top of a short column of slow-burning powder that runs down the middle of the fuze. That column is the whole timer, with no clockwork and no electronics: just powder burning at a known speed. It takes about 4 to 5 seconds to burn down to the detonator waiting at the bottom.',
      hint: 'Readout approximate: the delay is 4 to 5 seconds.',
      camera: shot([0, 1.68, 0], 4, 3, 3.7),
      dofAperture: 0.00008,
      focus: ['Delay column'],
      onEnter: view({ cut: 1, fired: 1 }, 'timer'),
      timeline: lap('burn', 8000),
    },
    {
      id: 'burst',
      heading: 'The ball is the shrapnel',
      body: 'When the burning reaches the detonator, it fires the charge packed around it, and the steel body itself tears into hundreds of fragments flying outward. There is no separate shrapnel inside. The old "pineapple" design had deep grooves that people assumed told it where to break. They did not do that well, and they reportedly served mainly as grip. Later grenades are smooth balls.',
      hint: 'Slowed and looped. Only the far half of the shell is shown, matching the cutaway.',
      camera: shot([1.2, 1.7, -0.8], 8, 11, 10.6, 0.42),
      dofAperture: 0.00002,
      focus: ['Shell becomes the fragments'],
      onEnter: view({ cut: 1, fired: 1, burnBase: 0.9, compare: 1 }, 'burst'),
      timeline: lap('burst', 7000),
    },
    {
      id: 'run',
      heading: 'The pin is the lock. The lever is the clock.',
      body: 'Put back together: a clip and a pin that only lock a lever, a lever that holds back a spring-loaded hammer, and a column of powder that counts down about four and a half seconds once that hammer falls.',
      hint: 'Drag to orbit.',
      camera: shot([0, 1.55, 0], -30, 14, 6.0),
      freeOrbit: true,
      dofAperture: 0.00002,
      onEnter: view({}, false),
      timeline: lap('run', 5000),
    },
  ],
});
