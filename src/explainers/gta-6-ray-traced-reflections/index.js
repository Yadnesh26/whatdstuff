import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildReflections } from './model.js';

// Zoom-in / reveal story, straight off story.js: the finished wet street,
// then the renderer's view laid over it — the backwards ray, the bounce, the
// box tree that finds the hit, rough vs smooth + denoising, the screen-space
// shortcut failing, and the whole picture traced.
//
// SEAMLESS LOOPS: every step drives ONE scalar `u` 0→1 per lap. All rays,
// box tests, grid fills and the SSR tilt are windows on `u` that start and
// end at the same rest pose; the puddle ripples are frac(u + k/3), whole
// cycles per lap.

// Pin EVERY scalar on entry: the mode decides what is visible, u resets.
const view = (mode, labels) => ({ handles }) => {
  handles.set({ mode, u: 0 });
  handles.setLabels(labels);
};

// `t0` shifts where the lap starts (0–1). Every pose is periodic in u, so the
// shift is seamless; it exists so the short's narration lands on the right
// moment of each loop (solved from short-words.json, 2026-11-19).
const lap = (duration, t0 = 0) => ({ tl, handles }) => {
  const s = { u: 0 }; // LOCAL state — never share a tween target across steps
  tl.add(s, { u: 1, duration, ease: 'linear', onUpdate: () => handles.set({ u: (s.u + t0) % 1 }) });
};

export default defineExplainer({
  ...meta,

  buildScene({ scene }) {
    return buildReflections({ scene });
  },

  stageOptions: { dof: true },

  steps: [
    {
      id: 'street',
      heading: 'The puddle in GTA 6',
      body:
        "Wet, neon-lit streets are all over GTA 6's trailers, and the puddles give the game away: the sign on the wall shows up in the water on the road, sharp and in exactly the right place. Older games mostly faked that. Digital Foundry's trailer breakdowns found real ray-traced reflections in GTA 6 — reports point to cars, glass and some of the water — mixed with a cheaper trick you'll meet in step 6. Here is what the console does to paint that one patch of pink.",
      hint: 'Drag to orbit · scroll to see it the way the renderer does.',
      // on the mirror line: S' (the sign mirrored through the road) → puddle
      // → camera, so the reflection is guaranteed to land in the water
      camera: { position: [1.02, 4.62, 5.68], target: [-1.05, 0.5, -0.2] },
      dofAperture: 0.00002,
      focus: ['Neon sign', 'Puddle'],
      onEnter: view('street', 'street'),
      timeline: lap(8000),
    },
    {
      id: 'backwards',
      heading: 'Light, run backwards',
      body:
        'In a real street, light leaves the neon tube, bounces off the water and lands in your eye. Simulating that is hopeless — almost none of the light a sign gives off ever reaches you. So the renderer runs it in reverse. Your screen is a grid of pixels, and for each one it fires a ray out of a virtual camera, through that pixel, into the 3D street. This one lands in the puddle.',
      hint: 'The ray starts at your screen, not at the sign.',
      camera: { position: [1.83, 1.48, 2.81], target: [0.19, 0.76, 1.31] },
      dofAperture: 0.00003,
      focus: ['One pixel', 'Primary ray'],
      onEnter: view('primary', 'primary'),
      timeline: lap(4400, 0.464),
    },
    {
      id: 'bounce',
      heading: 'The bounce',
      body:
        "At the puddle the ray needs to know where to go next. The renderer reads the surface normal — the direction the water faces, straight up — and mirrors the ray around it: angle in equals angle out. The new ray flies on until it strikes the neon sign. The colour it finds there is carried back along the path, and that one pixel turns pink. That is a ray-traced reflection: one pixel, one question, one answer.",
      hint: 'The pink travels back to the pixel that asked.',
      camera: { position: [2.09, 1.33, 2.83], target: [-0.05, 0.86, 0.92] },
      dofAperture: 0.00004,
      focus: ['Surface normal', 'Reflected ray'],
      onEnter: view('bounce', 'bounce'),
      timeline: lap(5400, 0.543),
    },
    {
      id: 'bvh',
      heading: 'Boxes inside boxes',
      body:
        "The bounce is easy. The slow part is finding what the ray hits among millions of triangles. So the scene is wrapped in a tree of boxes: the ray checks the big box, then the boxes inside it, and any box it misses is skipped along with everything in it. Here it rules out the car, the palm, the shop window and the lamp without touching them, and only tests the triangles of the sign. The PS5's graphics chip has 36 ray accelerators — circuits that do nothing but these box and triangle checks.",
      hint: 'Red boxes were missed — nothing inside them is ever tested.',
      camera: { position: [2.68, 3.46, 5.07], target: [-0.88, 1.03, 0.32] },
      dofAperture: 0.00002,
      focus: ['Hit: look inside', 'Only these triangles tested'],
      onEnter: view('bvh', 'bvh'),
      timeline: lap(6600, 0.567),
    },
    {
      id: 'rough',
      heading: 'Mirror or smear',
      body:
        "Still water is almost a perfect mirror, so its bounce rays stay together in a tight bundle and the reflection is sharp. Rough wet asphalt scatters them into a wide cone — which is why neon on a road smears into long streaks. A film frame spends hundreds of rays per pixel averaging that out. A game running at 30 frames a second can afford about one, so the raw picture comes out speckled. A denoiser cleans it, borrowing from neighbouring pixels and from the frames before.",
      hint: 'About one ray per pixel — the rest is clever guessing.',
      camera: { position: [2.78, 2.36, 3.51], target: [0.09, 0.96, 0.71] },
      dofAperture: 0.00003,
      focus: ['Smooth water: tight bounce', 'Rough asphalt: wide cone'],
      onEnter: view('rough', 'rough'),
      timeline: lap(6200, 0.2),
    },
    {
      id: 'ssr',
      heading: 'The cheap trick, and where it breaks',
      body:
        "Ray tracing is expensive, so games also use screen-space reflections: reuse the finished image and march across it looking for what belongs in the water. That only works if the thing is already on screen. Tilt the camera down until the sign leaves the top of the frame and the march runs off the edge — the reflection vanishes. A traced ray isn't limited to the picture; it flies on through the 3D street and still finds the sign. Trailer analysis suggests GTA 6 mixes both, saving traced rays for where they show.",
      hint: 'Watch the puddle: the sign drops out, then comes back.',
      camera: { position: [-0.17, 2.91, 3.58], target: [-0.1, 0.8, -0.1] },
      dofAperture: 0.00002,
      focus: ['Screen-space ray gives up', 'Traced ray finds the sign'],
      onEnter: view('ssr', 'ssr'),
      timeline: lap(7800, 0.479),
    },
    {
      id: 'run',
      heading: 'Every pixel, every frame',
      body:
        "Now do it for every pixel. Each ray leaves the camera and hits the street; if it lands in the puddle it bounces once more and brings back whatever it finds. The grid fills with the colours those rays actually found — a tiny ray-traced picture of this street, computed from these models. GTA 6 does the same for every reflective pixel on your screen, thirty times a second. Every puddle is a ray running backwards.",
      hint: 'Drag to orbit · the grid is a real ray-traced image of this scene.',
      camera: { position: [1.05, 2.75, 3.15], target: [-0.2, 0.95, 0.55] },
      dofAperture: 0.00002,
      freeOrbit: true,
      focus: ['Every pixel, one ray'],
      onEnter: view('run', 'run'),
      timeline: lap(7000, 0.55),
    },
  ],
});
