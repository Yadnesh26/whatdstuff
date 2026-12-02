// The story contract for boat-buoyancy, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources: Archimedes' principle (OpenStax College Physics §11.7 — buoyant
// force = weight of displaced fluid; average density decides floating),
// hydrostatic pressure p = ρgh (seawater ~1,025 kg/m³ → ~10 kPa, i.e. about
// one tonne-force per m², per metre of depth), Wikipedia "Load line
// (watercraft)" (TF/F/T/S/W/WNA marks; fresh ~1,000 vs sea ~1,025 kg/m³),
// Wikipedia "Metacentric height" + intact-stability notes (B slides to the
// low side on heel, G stays, GZ ≈ GM·sin φ for small angles).
// Reference ship: a generic ~80 m container coaster (beam 13.5 m, depth 7 m,
// design draft 5.2 m, block coeff ~0.75 → ~4,200 t loaded displacement;
// ~1,500 t lightship of which ~1,100 t is hull steel). Figures are typical
// for the class, not one named vessel.
// Disclosed simplifications: container count is representative; the sea is a
// cut slab with a gentle regular swell; the stability beat runs the ship
// light (no deck cargo), where the righting arm is big enough to see at scale.
export default {
  angle:
    'A steel ship does not float because steel is light. It floats because it is a ' +
    'hollow hole pressed into the sea, and the sea pushes back trying to fill that hole.',
  stat:
    'Every metre deeper, the sea presses about one tonne harder on each square metre of ' +
    'hull. Five metres down, that is ~5 tonnes per square metre, enough to hold up 4,200 tonnes.',
  button: 'The sea is trying to fill the hole.',
  who:
    'Anyone who has watched a cargo ship sit on the horizon, or dropped a coin in a bath ' +
    'and wondered why the coin sinks but the ship does not.',
  beats: [
    {
      idea:
        'The finished ship: a loaded steel coaster, thousands of tonnes, resting on a slab of ' +
        'sea and riding a gentle swell as if it weighed nothing.',
      visuals: [
        'the complete, solid coaster: dark hull, red bottom paint, white bridge, deck containers',
        'a cut slab of sea on the plinth; the hull visible below the waterline through the water',
        'the ship bobbing and pitching on the swell',
      ],
    },
    {
      idea:
        'The same steel sinks. Squash the hull\'s ~1,100 tonnes of steel into a block and it ' +
        'is a cube about 5 m on a side, and it drops straight to the bottom.',
      visuals: [
        'a steel cube, to scale, resting on the floor of the sea slab beside the floating ship',
      ],
    },
    {
      idea:
        'Water pushes on everything it touches, harder the deeper you go. The pushes on the two ' +
        'sides cancel; the push on the bottom, which sits deepest, has nothing to cancel it.',
      visuals: [
        'pressure arrows normal to the hull, short near the waterline, long at the keel',
        'side arrows paired off left vs right; one big net arrow pushing up',
      ],
    },
    {
      idea:
        'Archimedes: that upward push equals the weight of the water the hull shoved out of ' +
        'the way. The ship sinks exactly until the hole it makes weighs as much as it does.',
      visuals: [
        'a ghost of the displaced water, the exact underwater shape of the hull, rising out',
        'two equal weights: ship ~4,200 t, displaced water ~4,200 t',
      ],
    },
    {
      idea:
        'Inside, the hull is mostly air. Steel plus cargo plus all that air averages out to far ' +
        'less than water, which is the only thing that matters.',
      visuals: [
        'the near half of the hull hidden: frames, double bottom, empty hold, engine room',
      ],
    },
    {
      idea:
        'Load it and it sinks deeper, one tonne of cargo for one tonne of extra water pushed ' +
        'aside, until the waterline reaches the painted load line.',
      visuals: [
        'containers landing on the hatches bay by bay while the waterline climbs the hull',
        'the load-line (Plimsoll) mark and draft numbers on the hull side',
      ],
    },
    {
      idea:
        'Why it doesn\'t roll over: tip it and the underwater shape changes, so the centre of ' +
        'buoyancy slides toward the low side while the centre of gravity stays put. The ' +
        'upward and downward pushes no longer line up, and they twist the ship back upright.',
      visuals: [
        'bow-on view, ship rolling side to side',
        'G marker with a weight arrow down; B marker sliding to the low side with an arrow up',
      ],
    },
    {
      idea: 'Run it: the whole ship, loaded, propeller turning, riding the swell.',
      visuals: [
        'the complete ship under way on the swell, propeller spinning, free orbit',
      ],
    },
  ],
};
