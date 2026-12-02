// The story contract — written BEFORE the model (add-explainer Phase 0).
// Pure data, never bundled into the app; video-scripting reads it.
//
// Scope note: this explains how the product WORKS, at the level of an
// encyclopedia entry. It never states formulations, quantities or build
// dimensions — the mechanism is the sequence of burns, not a recipe.
export default {
  angle:
    'A skyshot rocket is a three-stage machine with no moving parts and no electronics: one fuse lights a chain of burns, and the timing of the whole flight is set by how fast powder burns. The hole up its middle is what makes it fly, and the stick is its tail fin.',
  stat: 'About a second of thrust, then a couple of seconds coasting on a slow-burning delay, and the burst lands near the top of the climb.',
  button: 'One fuse. Three timers. No electronics.',
  who: 'Someone who has launched one from a bottle at Diwali and never wondered why it bursts at the top and not on the way up.',
  beats: [
    {
      idea: 'The sealed product: a paper rocket on a bamboo stick, standing in a glass bottle, with a fuse hanging out of its tail.',
      visuals: [
        'skyshot rocket standing in a glass bottle on the plinth',
        'printed paper motor tube with a pointed paper nose',
        'green fuse hanging from the nozzle',
        'bamboo stick running down into the bottle',
      ],
    },
    {
      idea: 'Cut it in half and it is a stack of timed stages: clay nozzle, a powder grain with a hollow core, a solid delay, a clay cap with a pin-hole, then a head of bursting charge and stars.',
      visuals: [
        'half-section cutaway of the motor and head',
        'clay nozzle with its narrow throat',
        'cone-shaped hollow core up the middle of the grain',
        'solid delay above the core tip',
        'clay cap with a passfire hole',
        'bursting charge granules and star pellets in the head',
      ],
    },
    {
      idea: 'The fuse does not light the bottom of the fuel, it lights the INSIDE: flame races up the hollow core and the whole core wall starts burning at once.',
      visuals: ['a spark crawling up the fuse into the nozzle', 'the flame front racing up the core wall'],
    },
    {
      idea: 'Thrust comes from burning area: the core wall burns outward, the gas has only the narrow throat to escape through, and it leaves as a fast jet. The hole is the engine.',
      visuals: [
        'the core widening as its walls burn outward',
        'gas arrows funnelling down through the narrow throat',
        'a jet and a trail of gold sparks out of the nozzle',
      ],
    },
    {
      idea: 'The stick is a tail fin: it puts most of the drag far behind the centre of mass, so when the nose tips, the air pushes the tail back into line like a weathervane.',
      visuals: [
        'the rocket in flight, wobbling and self-correcting',
        'centre-of-mass marker near the motor',
        'air pushing on the long stick behind it',
      ],
    },
    {
      idea: 'When the core burns out, thrust stops, but the solid delay above it keeps burning slowly, end-on, while the rocket coasts upward.',
      visuals: ['thrust jet dying', 'a glowing burn front creeping up the delay column toward the passfire'],
    },
    {
      idea: 'The delay burns through the passfire, lights the bursting charge, the head splits, and the stars are thrown outward already burning; their colour comes from metal salts.',
      visuals: [
        'a flash through the passfire hole',
        'the paper head splitting open',
        'coloured stars flying out radially and falling as they burn out',
      ],
    },
    {
      idea: 'The whole flight: launch from the bottle, climb on a spark trail, coast, burst near the top.',
      visuals: ['full flight from the bottle to the burst, then the rocket re-armed in the bottle'],
    },
  ],
};
