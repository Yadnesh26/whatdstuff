import { defineExplainer } from '../../framework/index.js';
import { win } from '../../framework/motion.js';
import meta from './meta.js';
import { buildSunsetSun } from './model.js';

// Every step loops while active. Seamlessness: `flow` counts WHOLE packet laps
// (3 per loop, so verify's 20%/70% seeks never alias), `wave` advances 14 blue
// and 9 red wave cycles per loop (14/9 = 700/450 nm), and every sun sweep is an
// out-and-back profile that ends at the altitude it began.

// Camera by bearing, from rainbow/: aim LEFT of the subject so it sits right of
// centre — the text panel owns the left ~38% of the viewport.
function shot([tx, ty, tz], azDeg, elDeg, dist, push = 0.15) {
  const a = (azDeg * Math.PI) / 180;
  const e = (elDeg * Math.PI) / 180;
  const d = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
  const rx = d[2];
  const rz = -d[0];
  const rl = Math.hypot(rx, rz) || 1;
  const k = (push * dist) / rl;
  return {
    position: [tx + dist * d[0], ty + dist * d[1], tz + dist * d[2]],
    target: [tx - k * rx, ty, tz - k * rz],
  };
}

// Every onEnter pins the COMPLETE state.
const POSE = {
  view: 0,
  alt: -0.25,
  flow: 0,
  wave: 0,
  lap: 0,
  lcdOn: 0,
  ghostOn: 0,
  wedgeOn: 0,
  domeOn: 0,
  scatterOnly: 0,
};
const pin = (handles, set, overrides) => {
  handles.setLabels(set);
  handles.set({ ...POSE, ...overrides });
};

function run({ duration, flows = 3, waves = 0, live = {}, extra }) {
  return ({ tl, handles }) => {
    const s = { t: 0 };
    tl.add(s, {
      t: 1,
      duration,
      ease: 'linear',
      onUpdate: () =>
        handles.set({
          ...live,
          flow: (s.t * flows) % 1,
          wave: (s.t * waves) % 1,
          lap: s.t,
          ...(extra ? extra(s.t) : null),
        }),
    });
  };
}

// out-and-back
const swing = (t) => 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
// low for the first ~third, up by half way, held, back down: the 30% review
// capture lands on the low sun and the 60% capture on the high one
const dwell = (t) => win(t, 0.38, 0.5) - win(t, 0.78, 0.9);

export default defineExplainer({
  ...meta,

  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildSunsetSun({ scene });
  },

  steps: [
    {
      id: 'sunset',
      heading: 'Two tricks, and neither is the sun',
      body: 'Low on the horizon the sun turns orange and looks half again as big as it does at noon. Two separate things are happening, and neither of them happens to the sun. The air takes the blue out of its light. Your brain adds the size. Take those two apart and there is nothing left to explain.',
      hint: 'The disc is drawn ~11× wider than life. Its colour and shape are computed from the real numbers.',
      camera: shot([0, 1.8, -6], 96, 1.5, 12, 0.22),
      focus: ['The sun'],
      onEnter: ({ handles }) => pin(handles, 'exterior', {}),
      timeline: run({ duration: 9000, extra: (t) => ({ alt: -0.45 + 0.35 * swing(t) }) }),
    },
    {
      id: 'path',
      heading: 'The long way through the air',
      body: 'Sunlight arrives as one parallel beam. Where the sun is overhead, it drops straight down through the air by the shortest route. Where the sun is setting, the same light skims sideways through the air, and it crosses about 38 times as much of it. That is the same as 300 km of air at ground level, against about 8 km at noon. Look at the dot where each beam lands: one is still white, the other has turned orange.',
      hint: 'The air is drawn far too thick here. To scale it would be thinner than the line around the Earth.',
      camera: shot([1.4, 3.2, 0], 90, 6, 10.5, 0.16),
      focus: ['Sunset · ~38× the air'],
      onEnter: ({ handles }) => pin(handles, 'path', { view: 1 }),
      timeline: run({ duration: 7000, live: { view: 1 } }),
    },
    {
      id: 'scatter',
      heading: 'Blue gets knocked out first',
      body: 'Follow the light along the sunset path. Every so often a photon hits an air molecule and bounces off in a new direction. Blue is hit far more often than red, so the blue is gone within the first stretch, then most of the green. About 1 in 4 deep-red photons makes it to the end. For blue it is about 1 in 4,000. The blue is not destroyed, either. It becomes the blue sky for someone further along.',
      camera: shot([0.75, 5.15, 0], 90, 4, 4.4, 0.2),
      focus: ['Blue knocked out first'],
      onEnter: ({ handles }) => pin(handles, 'scatter', { view: 1, scatterOnly: 1 }),
      timeline: run({ duration: 6000, live: { view: 1, scatterOnly: 1 } }),
    },
    {
      id: 'molecule',
      heading: 'Why blue loses',
      body: 'An air molecule is more than a thousand times smaller than a wave of light. As a wave passes, it shakes the molecule’s electrons, and they throw part of the light back out in every direction. Blue light shakes them about 1.56 times as fast as deep red, and the light thrown back grows with the fourth power of that, which comes to about 6. Same molecule, same air, about six times the scatter for blue.',
      hint: 'Lord Rayleigh worked this out in 1871. The molecules are drawn enormous.',
      camera: shot([-0.4, 2.55, 0], 90, 4, 8.2, 0.13),
      dofAperture: 0.0001,
      focus: ['Blue · shaken hard, ~6× the scatter'],
      onEnter: ({ handles }) => pin(handles, 'mol', { view: 2 }),
      timeline: run({ duration: 6000, waves: 1, live: { view: 2 } }),
    },
    {
      id: 'refraction',
      heading: 'Squashed, not swollen',
      body: 'Air also bends light, more where it is denser, so light from near the horizon curves down over it and everything there looks lifted. At the horizon the lift is about 0.57°, a little more than the sun’s whole width. When the bottom of the sun seems to touch the hills, the real sun is already completely below them. The bottom edge sits in denser air than the top and is lifted more, so the disc is squashed to about 85% of its width. If anything, the air makes the sun smaller.',
      hint: 'The lift and the disc are both drawn at the same ×11, so their ratio is real.',
      camera: shot([0, 1.8, -11], 40, 3, 11, 0.0),
      focus: ['Real sun · already set'],
      onEnter: ({ handles }) => pin(handles, 'refr', { alt: -0.3, ghostOn: 1 }),
      timeline: run({ duration: 6000, live: { alt: -0.3, ghostOn: 1 } }),
    },
    {
      id: 'size',
      heading: 'Measure it',
      body: 'A pencil eraser held at arm’s length covers the sun at noon and at sunset alike. The sun is about 0.53° wide all day, and a camera agrees. On the enlarged camera screen the disc keeps the same width as it climbs away from the hills. Only its colour changes, and its height a little, right at the horizon. Every bit of the extra size is added after the light reaches your eye.',
      hint: 'Never look straight at the sun. The sun really does change size by 3% a year: it is widest in January, when Earth is closest.',
      camera: shot([0, 2.0, -6], 78, 3, 11, 0.08),
      focus: ['Same width on screen'],
      onEnter: ({ handles }) => pin(handles, 'size', { lcdOn: 1, wedgeOn: 1 }),
      timeline: run({
        duration: 8000,
        live: { lcdOn: 1, wedgeOn: 1 },
        extra: (t) => ({ alt: -0.25 + 14.25 * dwell(t) }),
      }),
    },
    {
      id: 'dome',
      heading: 'Your brain adds the size',
      body: 'Nobody sees the sky as a true half-sphere. It feels like a flattened dome: close overhead, far away at the horizon. Your brain puts the sun on that dome. The sun covers the same angle everywhere, so when it seems to sit at the far edge, the brain reads it as a bigger object, typically about half again as big. Trees and rooftops next to it add to the effect. Scientists still argue about the details, but this is the leading explanation.',
      hint: 'Try it on a rising full moon: bend over and look at it upside down between your legs. For most people it shrinks.',
      camera: shot([0, 2.3, -2], 40, 7, 21, 0.1),
      focus: ['Horizon feels far → reads big'],
      onEnter: ({ handles }) => pin(handles, 'dome', { domeOn: 1 }),
      timeline: run({
        duration: 8000,
        live: { domeOn: 1 },
        extra: (t) => ({ alt: -0.25 + 50 * dwell(t) }),
      }),
    },
    {
      id: 'run',
      heading: 'Run the day',
      body: 'Sunrise, noon, sunset. As the sun climbs, its light takes the short way down and arrives nearly white. As it sinks, the path stretches to 38 times as long and the blue is scattered off before the light reaches you. The air turns it orange. You make it big.',
      hint: 'Drag to orbit while it runs.',
      camera: shot([0, 4.6, -8], 76, 3, 25, 0.12),
      freeOrbit: true,
      focus: ['The sun'],
      onEnter: ({ handles }) => pin(handles, 'exterior', {}),
      timeline: run({ duration: 9000, extra: (t) => ({ alt: -0.25 + 22.25 * dwell(t) }) }),
    },
  ],
});
