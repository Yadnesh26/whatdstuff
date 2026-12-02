// The story contract for bullet-train, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
// Never bundled into the app — only tooling (video-scripting) and builders read it.
export default {
  angle:
    'A bullet train has no engine at the front. The long nose holds no machinery at all; ' +
    'the power is spread under the floor of nearly every car, so the train pushes itself ' +
    'along from dozens of axles at once, and the nose is there to keep tunnels from booming.',
  stat:
    'A 16-car N700-family train carries 56 traction motors of about 305 kW each, roughly ' +
    '17 MW, spread over 14 of its 16 cars. The two end cars, noses and all, have none.',
  button: 'No engine. Fifty-six motors. One long nose.',
  who:
    'Anyone who has watched a Shinkansen blur past a platform and assumed the front car ' +
    'was the locomotive doing the pulling.',
  beats: [
    {
      idea:
        'The bullet train looks like a locomotive pulling coaches. It is not: the lead car is ' +
        'an unpowered trailer, and the power is spread through the train.',
      visuals: [
        'the complete, solid two-car slice (lead car with nose + one intermediate car) running on slab track',
        'catenary masts and the overhead wire sliding past, wheels turning',
      ],
    },
    {
      idea:
        'Power comes from a 25,000-volt AC wire overhead, picked up by a single-arm pantograph ' +
        'that presses a carbon strip against it. The wire zig-zags so the strip wears evenly.',
      visuals: [
        'the single-arm pantograph on the roof pressed up against the contact wire',
        'the contact wire zig-zagging between masts, the contact point sliding across the strip',
        'a small glow at the contact point',
      ],
    },
    {
      idea:
        'Under the floor, a transformer steps 25 kV down, a converter turns it to DC, and an ' +
        'inverter rebuilds it as three-phase AC at whatever frequency the motors need.',
      visuals: [
        'skirts and underfloor covers removed, body ghosted',
        'the transformer, converter-inverter box and motors as distinct parts',
        'current flowing as dots: pantograph -> transformer -> converter-inverter -> four motors',
        'the circuit closing through the wheels into the rails',
      ],
    },
    {
      idea:
        'Every axle of a powered car has its own motor: motor -> flexible coupling -> gearbox ' +
        '-> axle. Fourteen cars x four motors = 56 motors. The lead car has none.',
      visuals: [
        'a motored bogie in close-up: frame, two wheelsets, motor, coupling, gearbox, air springs, brake discs',
        'the coupling spinning faster than the wheel',
        'the lead car bogie visibly without motors (contrast)',
      ],
    },
    {
      idea:
        'There is no steering. Each wheel is a slight cone, both fixed to one axle. Drift sideways ' +
        'and one wheel rolls on a fatter circle, runs ahead, and steers the axle back. The flange is ' +
        'a backup; yaw dampers stop the correction overshooting into a wobble at speed.',
      visuals: [
        'a wheelset on the rails with body hidden, swaying side to side (exaggerated)',
        'the contact rings on each wheel, the one on the fatter part glowing warmer',
        'a trail on the track showing the axle\'s wavy path',
        'yaw damper on the bogie frame',
      ],
    },
    {
      idea:
        'A train entering a tunnel at speed shoves a pressure wave down it; at the far end it bursts ' +
        'out as a boom. The long, slowly widening nose stretches that push out over time so the ' +
        'wave arrives soft. Tunnel hoods with side openings bleed it further.',
      visuals: [
        'a tunnel portal with a hood sliding toward the train, cut away so the inside is visible',
        'the nose entering, a pressure-wave band racing ahead down the tunnel',
      ],
    },
    {
      idea:
        'To slow down, the motors are flipped into generators. The same chain runs backwards and ' +
        'pushes electricity up the pantograph into the wire for other trains to use.',
      visuals: [
        'the flow dots running in reverse: motors -> inverter -> transformer -> pantograph -> wire',
        'reveal state matching the power step so the reversal reads directly',
      ],
    },
    {
      idea: 'All together: no engine, fifty-six motors, one long nose.',
      visuals: ['the solid train running, free orbit'],
    },
  ],
};
