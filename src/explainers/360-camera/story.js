export default {
  angle:
    'A 360 camera has no front. It is two fisheye eyes back to back, each seeing a little more than half the world, and the "video" is software sewing two warped circles into one sphere, then peeling that sphere flat.',
  stat: 'Each lens sees roughly 190–200° — more than a full half-sphere — so the two views overlap in a thin ring around the camera\'s waist, where the stitch lives.',
  button: 'Two circles. One sphere. No front.',
  who: 'Anyone who has watched a 360 clip where the selfie stick vanished and the drone seemed to float, and wondered where the camera was pointing.',
  beats: [
    {
      idea: 'The camera is a slim bar with two bulging lenses facing opposite ways, and neither one is "the front".',
      visuals: [
        'a sealed dual-lens 360 camera on a slim selfie stick, standing on a plinth, slowly turning',
        'the two domed lenses, one on each face',
      ],
    },
    {
      idea: 'Each fisheye bends light from more than 90° off its axis onto a flat sensor, so the world lands as one warped circle.',
      visuals: [
        'a cutaway of one lens: rays entering from far behind the lens face, bending through the glass stack onto the sensor',
        'the round fisheye image circle glowing on the sensor',
      ],
    },
    {
      idea: 'Each lens covers a bit more than half the sphere around it, so the two views overlap in a ring.',
      visuals: [
        'two glowing translucent domes of view growing out of the lenses, each past a hemisphere',
        'the overlap band around the camera highlighted as a glowing ring: the stitch line',
      ],
    },
    {
      // Changed from the first draft ("near things ghost"): with each lens
      // contributing only its own half, the true failure up close is the slab
      // of space BETWEEN the lenses (as thick as their spacing) that neither
      // kept half covers — a missing strip, not a double image.
      idea: 'The lenses sit a few centimetres apart, and the stitch keeps only each lens\'s own half, so the slab of space between them never reaches the picture: a hairline far away, a missing strip up close.',
      visuals: [
        'the slab between the two lens planes, glowing, extending out around the camera',
        'a nearby ball crossing the seam with the strip inside the slab missing',
      ],
    },
    {
      idea: 'The selfie stick sits on the axis between the lenses, inside that slab, so no ray the stitch keeps ever touches it.',
      visuals: [
        'the stick lying inside the slab',
        'kept rays from each lens passing beside the stick',
        // corrected after build: the pupils sit only ~4 mm outside the body
        // faces, so rays tipping into the slab hit the camera's own body —
        // the stick hides in the body's shadow from both lenses
        "dropped rays landing on the camera's own body, never on the stick",
        'the stick fading out, as it is in the stitched result',
      ],
    },
    {
      idea: 'Software maps both fisheye circles onto one sphere, blends the seam, and unrolls the sphere into a flat 2:1 frame.',
      visuals: [
        'two flat fisheye circles of a surrounding scene floating beside the camera',
        'the circles bulging into two hemispheres that close into one sphere',
        'the sphere unrolling into a flat 2:1 equirectangular rectangle with a straight horizon',
      ],
    },
    {
      idea: 'Because everything was recorded, you pick where to point the camera afterwards.',
      visuals: ['a small viewing window sweeping around inside the sphere, choosing a direction after the fact'],
    },
    {
      idea: 'Close it up: two eyes, one sphere, no front.',
      visuals: ['the sealed camera spinning fast on its stick'],
    },
  ],
};
