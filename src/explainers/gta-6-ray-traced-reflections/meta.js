// Tiny, eagerly-bundled library-card metadata. Keep it light: the heavy
// index.js/model.js only load when someone opens this explainer.
export default {
  id: 'gta-6-ray-traced-reflections',
  title: "How GTA 6's Ray-Traced Reflections Work",
  summary:
    'That neon sign mirrored perfectly in a GTA 6 puddle is light run backwards: the console fires a ray out of your screen, bounces it off the water, and asks what it hits — about once per pixel, thirty times a second.',
  accent: '#ff4fa3',
  spec: '~1 ray per pixel · 30 fps · 36 hardware ray accelerators on PS5',
  keywords:
    'GTA 6 GTA VI Grand Theft Auto 6 ray tracing ray traced reflections RT reflections puddle neon screen space reflections SSR BVH bounding volume hierarchy ray accelerator RT core denoiser denoising primary ray reflection ray roughness PS5 Xbox Series X RAGE engine RTGI global illumination graphics rendering',
  categories: ['electronics'],
};
