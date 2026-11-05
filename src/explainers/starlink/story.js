// The story contract for starlink, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources: Wikipedia "Starlink" technology tables (550 km / 53.05° main shell,
// 72 planes x 22; v2 mini 4.1 x 2.7 m bus, ~800 kg, two arrays ~120 m²;
// argon Hall thrusters; GEO round trip ≥477 ms theoretical, 600+ ms real;
// Starlink ~25–35 ms), starlink.com/technology (3 space lasers per satellite,
// up to 200 Gbps), Spaceflight Now (v2 mini array span ~30 m), Powertec UT
// sheets (Ku: rx 10.7–12.7 GHz, tx 14.0–14.5 GHz; Gen-1 dish 1,280-element
// array, 16 front-end modules per beamformer), Ofcom UK gateway narrative
// (8 Ka/E parabolic antennas per site, in radomes), Tanveer et al. 2023 +
// Mohan et al. WWW 2024 (globally synchronised 15 s reallocation, inferred
// from measurement, not confirmed by SpaceX).
// Disclosed simplifications: element count is the Gen-1 published figure
// (current dish count unpublished); orbits drawn at true altitude RATIO but
// satellites grossly oversized; one plane-mesh shown, not the full fleet.
export default {
  angle:
    'The dish on your roof locks onto satellites moving at 27,000 km/h, and it does not ' +
    'move to do it. A thousand tiny antennas fire tens of trillionths of a second apart, and ' +
    'that stagger alone tilts the beam across the sky.',
  stat:
    '550 km up instead of 35,786 km: about 65 times closer than a TV satellite, so a round ' +
    'trip drops from over 600 ms to about 25–35 ms.',
  button: 'It aims with timing, not with motors.',
  who:
    'Someone who has seen the white rectangle on a neighbour\'s roof, or a "train" of lights ' +
    'crossing the night sky, and wondered how a flat plank talks to space.',
  beats: [
    {
      idea:
        'The finished dish: a flat white panel on a kickstand, pointing roughly up and nowhere ' +
        'in particular. Nothing on it moves.',
      visuals: [
        'the complete, solid Gen-3 style dish: white face, rounded rectangle, kickstand, cable',
        'the dish standing perfectly still while a faint beam above it swings',
      ],
    },
    {
      idea:
        'Why low orbit: a TV satellite sits 35,786 km up, so every reply waits over half a ' +
        'second. Starlink sits at 550 km, which is close enough for video calls and games.',
      visuals: [
        'a studio globe with a thin LEO shell hugging it and a far GEO ring, at true altitude ratio',
        'two signal pulses racing out at once: the LEO one makes many round trips while the GEO one makes one',
      ],
    },
    {
      idea:
        'The price of being close: a low satellite crosses your sky in a few minutes, so it ' +
        'takes thousands of them, in tilted rings, to keep one always overhead.',
      visuals: [
        'the 53° shell: rings of satellites streaming around the globe',
        'a pin on the globe with a cone of visible sky; satellites entering and leaving it',
      ],
    },
    {
      idea:
        'Inside the white face: no dish shape at all, just a flat grid of more than a thousand ' +
        'tiny antennas, each with its own chip that can delay its signal.',
      visuals: [
        'the face ghosted to reveal a hexagonal grid of antenna patches',
        'beamformer chips on the board behind them',
      ],
    },
    {
      idea:
        'Steering by delay: if every antenna fires at once, the ripples add up straight ahead. ' +
        'Delay each one a little more than its neighbour and the combined wavefront tilts, ' +
        'so the beam leans toward the satellite, with no moving parts.',
      visuals: [
        'a side-on cut through one row of antennas, each emitting circular ripples',
        'timing bars per antenna showing the staggered delay',
        'the merged flat wavefront tilting and the beam following a satellite across the sky',
        'the beam snapping to the next satellite when the first leaves',
      ],
    },
    {
      idea:
        'The satellite is a flat bus the size of a van with two huge solar wings. Its ' +
        'Earth-facing side is more phased arrays; it also carries lasers and a thruster.',
      visuals: [
        'a hero v2-mini style satellite: flat 4.1 x 2.7 m bus, two long solar wings',
        'phased-array panels on the nadir face, parabolic gateway antennas',
        'three laser terminals, argon Hall thruster glowing',
      ],
    },
    {
      idea:
        'Over the ocean there is no ground station in reach, so satellites pass your data to ' +
        'each other by laser, up to 200 Gbps per link, through vacuum where light runs about ' +
        'half again faster than in glass fiber.',
      visuals: [
        'laser links between neighbouring satellites (fore, aft, cross-plane)',
        'a data packet hopping satellite to satellite across an ocean on the globe',
      ],
    },
    {
      idea:
        'Back down: a ground station of radome-covered dishes catches the beam and hands your ' +
        'data to ordinary fiber, which is where the internet actually is.',
      visuals: [
        'a gateway: a fenced pad of white radomes, dishes inside tracking the satellite',
        'the packet descending into the gateway and running off along a fiber line',
      ],
    },
    {
      idea:
        'Everything is moving, so the whole route is re-planned every 15 seconds: which ' +
        'satellite serves you, which lasers, which gateway. Run it.',
      visuals: [
        'the full path lit: dish, satellite, laser hops, gateway, fiber',
        'the path re-routing to a new satellite on a 15-second beat',
      ],
    },
  ],
};
