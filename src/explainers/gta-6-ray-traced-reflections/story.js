// The story contract for gta-6-ray-traced-reflections, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Fact base (research, Nov 2026):
//  - Digital Foundry's trailer breakdowns: GTA 6's lighting is built on ray-traced
//    global illumination; reflections are HYBRID — ray-traced on rivers / small
//    water and cars, screen-space (SSR) on large water and some glass.
//    Trailer build ~1152p internal, 30 fps, upscaled. Third-party analysis, not
//    a Rockstar spec — copy must attribute or stay general.
//  - Real-time RT budget: ~1 ray per pixel (film renderers: hundreds+), cleaned
//    up by a denoiser that borrows from neighbouring pixels and past frames.
//  - Rays are traced FROM the camera (backwards vs. real light) — Whitted 1979.
//  - BVH: nested boxes; a ray that misses a box skips everything inside it.
//    PS5 GPU = 36 RDNA2 compute units, one Ray Accelerator each = 36 hardware
//    box/triangle intersection units.
//  - SSR can only reflect what is already on screen; off-screen / occluded
//    objects drop out. RT traces the whole 3D scene.
//  - Roughness widens the reflected-ray cone: smooth puddle = sharp, wet
//    asphalt = smeared streaks.
export default {
  angle:
    'A reflection in GTA 6 is light run backwards. Real light leaves the neon sign, ' +
    'hits the puddle and reaches your eye. The console does it in reverse: it fires a ' +
    'ray out of your screen, bounces it off the puddle, and asks what it hits.',
  stat:
    'About one ray per pixel, 30 times a second. A film frame spends hundreds — so ' +
    'the game guesses the rest from neighbours and the frame before.',
  button: 'Every puddle is a ray running backwards.',
  who:
    'Someone who just saw a GTA 6 puddle reflect a neon sign perfectly and wondered ' +
    'why that is a big deal, and what "ray tracing" in a settings menu actually buys.',
  beats: [
    {
      idea: 'The shot: a rain-wet street at night, neon mirrored in a puddle.',
      visuals: [
        'a miniature wet night street on a studio plinth: asphalt slab, kerb, a shop facade',
        'a generic neon sign (palm + sun shape, no brand) glowing on the facade',
        'a generic two-door car parked at the kerb, a streetlamp, a palm tree',
        'a puddle on the road with the neon sign and car visibly reflected in it',
      ],
    },
    {
      idea:
        'Reverse it. The renderer starts at your eye: one ray per pixel, fired out of ' +
        'the screen into the street — not from the sign.',
      visuals: [
        'a virtual camera gizmo with a floating pixel-grid screen in front of it',
        'one pixel lighting up and a glowing ray leaving the camera through it',
        'the ray travelling into the scene and striking the puddle',
      ],
    },
    {
      idea:
        'The bounce. At the puddle the ray mirrors (angle in = angle out) and flies on ' +
        'until it hits the sign. That pixel takes the sign\'s colour — that IS the reflection.',
      visuals: [
        'a surface normal shown at the hit point on the puddle',
        'the reflected ray leaving at the mirror angle and hitting the neon sign',
        'the pixel on the screen grid flooding with the neon colour',
      ],
    },
    {
      idea:
        'Finding what a ray hits is the expensive part. The scene is wrapped in nested ' +
        'boxes; a ray that misses a box skips everything inside it. PS5 has 36 hardware ' +
        'ray accelerators that do nothing but these box tests.',
      visuals: [
        'translucent bounding boxes nested around the car, facade, lamp and palm',
        'the reflected ray testing a big box, then smaller boxes, missed boxes dimming',
        'only the sign\'s small box lit at the end — the few triangles actually tested',
      ],
    },
    {
      idea:
        'Smooth water mirrors; wet asphalt smears. Rough surfaces scatter the bounce into ' +
        'a cone, so one ray per pixel comes back as noise — a denoiser blends it smooth.',
      visuals: [
        'the reflected ray splitting into a narrow bundle on the puddle and a wide cone on rough asphalt',
        'the screen grid showing a speckled noisy reflection patch',
        'the same patch resolving smooth as the denoiser blends it',
      ],
    },
    {
      idea:
        'Why not fake it? The cheap trick (screen-space reflections) can only reflect what ' +
        'is already on screen. Pan away from the sign and its reflection vanishes; a traced ' +
        'ray still finds it. GTA 6 mixes both.',
      visuals: [
        'the camera view frustum drawn as a translucent wedge, the sign outside it',
        'a screen-space ray stopping dead at the frame edge, its reflection blank',
        'the traced ray continuing past the frame edge to the sign, its reflection intact',
      ],
    },
    {
      idea: 'Run it: a fan of rays, every pixel at once, the street mirrored in the puddle again.',
      visuals: [
        'many rays fanning from the camera, bouncing off the puddle into the street',
        'the complete street with the clean reflection, rays fading out',
      ],
    },
  ],
};
