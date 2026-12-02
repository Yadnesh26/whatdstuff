import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildCamera360 } from './model.js';
import { smooth, TAU } from '../../framework/motion.js';

// Seamlessness: every lap is a 0..1 phase `t`. Turntable sways are whole sine
// cycles, flows and sweeps are whole laps, and the unwrap goes out and comes
// back to the fisheye circles inside one lap — t=0 and t=1 are the same pose.
//
// Every onEnter pins the WHOLE pose (BASE + overrides) so nothing leaks in
// from whichever step was showing before.
const BASE = {
  spin: 0,
  reveal: 0,
  rays: false,
  flow: 0,
  domes: 0,
  wave: 0,
  slab: 0,
  ball: false,
  ballT: 0,
  keep: false,
  stickGhost: 0,
  world: false,
  u: 0,
  layout: 'pair',
  seam: 0,
  frustum: false,
  yaw: 0,
  pitch: 0,
  labels: false,
};
const pose = (o) => ({ ...BASE, ...o });

// fisheye circles → sphere → flat frame → back, with a hold at each state
function unwrapAt(t) {
  if (t < 0.1) return 0;
  if (t < 0.28) return smooth((t - 0.1) / 0.18);
  if (t < 0.42) return 1;
  if (t < 0.58) return 1 + 2 * ((t - 0.42) / 0.16);
  if (t < 0.86) return 3;
  return 3 * (1 - smooth((t - 0.86) / 0.14));
}

// the stick: solid, then faded to how the stitched picture records it
function ghostAt(t) {
  if (t < 0.4) return 0;
  if (t < 0.5) return smooth((t - 0.4) / 0.1);
  if (t < 0.88) return 1;
  return 1 - smooth((t - 0.88) / 0.12);
}

const loop = (duration, fn) => ({ tl, handles }) => {
  const s = { t: 0 };
  tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.set(fn(s.t)) });
};

export default defineExplainer({
  ...meta,

  buildScene({ scene }) {
    return buildCamera360({ scene });
  },

  stageOptions: { dof: true },

  steps: [
    {
      id: 'no-front',
      heading: '1 · No Front',
      body: 'Try to find the front. There is a bulging fisheye lens on this face and an identical one on the back, and neither is the main one. The camera films in every direction at once, and which way it was "pointing" gets decided later, on your phone.',
      hint: 'Drag to orbit: two lenses, back to back.',
      camera: { position: [3.2, 2.38, -2.87], target: [0.83, 1.35, 0.57] },
      focus: ['Fisheye lens'],
      onEnter: ({ handles }) => handles.set(pose({ labels: 'exterior' })),
      timeline: loop(9000, (t) => ({ spin: 0.45 * Math.sin(TAU * t) })),
    },
    {
      id: 'optics',
      heading: '2 · A Lens That Sees Behind Itself',
      body: 'Cut one lens open. Light from straight ahead, from the side, even from slightly behind the glass bends through the domed front element and lands on a chip about 6 mm across. The further off-axis a ray arrives, the further from the centre it lands, so half the world comes out as one warped circle.',
      hint: 'Each colour is one angle. The pink ray arrives 97.5° off the lens axis, from slightly behind it.',
      camera: { position: [-2.26, 2.59, 0.16], target: [-0.05, 2.32, -0.07] },
      dofAperture: 0.00012,
      focus: ['Front element', 'The circle the chip records'],
      onEnter: ({ handles }) =>
        handles.set(pose({ reveal: 1, rays: true, world: true, layout: 'single', labels: 'optics' })),
      timeline: loop(4000, (t) => ({ flow: t })),
    },
    {
      id: 'coverage',
      heading: '3 · Two Half-Worlds, With Room to Spare',
      body: 'Each lens covers about 195°, a little more than half of everything around it. Back to back, the two views overlap in a thin ring that runs over the top, down the sides and under the camera. That ring is where software sews the two pictures together.',
      hint: 'The overlap is about 15° wide: each lens reaches 7.5° past the halfway line.',
      camera: { position: [6.32, 4.44, 3.02], target: [-0.34, 2.29, 1.59] },
      focus: ['Overlap ring: the stitch'],
      onEnter: ({ handles }) => handles.set(pose({ domes: 1, labels: 'coverage' })),
      timeline: loop(6000, (t) => ({ spin: 0.22 * Math.sin(TAU * t), wave: t })),
    },
    {
      id: 'slab',
      heading: '4 · The Slab Nobody Photographs',
      body: "The two lenses can't share one spot, so they sit a few centimetres apart. The stitch keeps each lens's own half of the world, so the thin slab of space between the two lenses belongs to neither half and never gets photographed. Far away that slab is a hairline. Up close it cuts a strip out of anything that crosses the seam, which is why things nearer than about 0.8 m can look broken in a 360 shot.",
      hint: '0.8 m is the safe stitching distance Insta360 gives for its X4.',
      camera: { position: [4.42, 4.5, 1.44], target: [-0.18, 2.6, 1.22] },
      focus: ['Missing from the picture', 'Lens A', 'Lens B'],
      onEnter: ({ handles }) => handles.set(pose({ slab: 1, ball: true, labels: 'slab' })),
      timeline: loop(7000, (t) => ({ ballT: t, flow: t })),
    },
    {
      id: 'stick',
      heading: '5 · Where the Selfie Stick Goes',
      body: "Screw a stick in straight below the camera and it sits inside that slab, in the shadow of the camera itself. Every ray the stitch keeps passes beside it, and the few rays that tip into the slab only find the camera's own body, which the stitch throws away too. So the stick never reaches the finished picture, and the camera seems to float. It only works while the stick is thinner than the gap between the lenses and lined up with it.",
      hint: 'Tilt the stick and it pokes out of the slab, and shows up.',
      camera: { position: [3.81, 1.69, 2.53], target: [-0.35, 1.34, 0.92] },
      focus: ['Stick, inside the slab'],
      onEnter: ({ handles }) => handles.set(pose({ slab: 1, keep: true, labels: 'stick' })),
      timeline: loop(7000, (t) => ({ flow: t, stickGhost: ghostAt(t) })),
    },
    {
      id: 'unwrap',
      heading: '6 · Two Circles, One Sphere, One Flat Frame',
      body: 'Here is the stitch. Software knows which direction every pixel in each fisheye circle came from, so it wraps each circle onto half a sphere and blends the overlap down to a single seam. Then it unrolls the sphere into a flat frame exactly twice as wide as it is tall. Vertical lines come out straight and the horizon runs level, and the one point straight overhead gets stretched along the whole top edge.',
      hint: 'An 8K 360 frame is 7,680 × 3,840 pixels: always 2 to 1.',
      camera: { position: [6.71, 3.4, 3.13], target: [-0.77, 2.16, 1.75] },
      onEnter: ({ handles }) => handles.set(pose({ world: true, layout: 'pair', seam: 1, labels: 'unwrap' })),
      timeline: loop(14000, (t) => ({ u: unwrapAt(t) })),
    },
    {
      id: 'reframe',
      heading: '7 · Point It Later',
      body: 'To play it back, the app wraps the frame onto a sphere again and puts a virtual camera in the middle. Whatever that camera frames comes out as an ordinary, undistorted view, and you can swing it anywhere after the fact: follow the action, look behind you, look up. Nothing about the shot had to be aimed.',
      camera: { position: [5.06, 3.96, 2.8], target: [-0.32, 2.65, 0.53] },
      focus: ['Your view, picked afterwards'],
      onEnter: ({ handles }) => handles.set(pose({ world: true, u: 1, frustum: true, labels: 'reframe' })),
      timeline: loop(12000, (t) => ({ yaw: TAU * t, pitch: 0.16 * Math.sin(TAU * 2 * t) })),
    },
    {
      id: 'run',
      heading: '8 · Run It',
      body: 'Two fisheye eyes, back to back, a few centimetres apart. Each sees a little more than half the world; software sews the halves along one seam, and anything thin enough to hide in the gap between the lenses never makes it into the picture. Shoot everything now, point it later.',
      camera: { position: [-3.41, 2.54, 2.48], target: [-0.76, 1.34, -0.64] },
      freeOrbit: true,
      onEnter: ({ handles }) => handles.set(pose()),
      timeline: loop(4000, (t) => ({ spin: TAU * 2 * t })),
    },
  ],
});
