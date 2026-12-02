// The story contract for voyager-1, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources: NASA RELEASE26-098 (Nov 19 2026: one light-day reached Nov 18 2026
// 10:16 UTC, ~25.9 billion km / 16.1 billion mi; ~61,155 km/h; signals 24 h
// each way; "we listen every day and send commands weekly"; ~4 W/yr power
// loss; carrier received but no science/engineering data since Nov 14 2026),
// Space.com Nov 19 2026 (Dodd: "We do have a very strong carrier signal",
// "it takes two days to diagnose anything"), NASA Voyager instruments page
// (X-band downlink 160 bit/s normal), Voyager DESCANSO monograph (3.7 m HGA,
// X-band TWT ~22 W, ~48 dBi, ~0.5° beam; S-band uplink, 16 bit/s commands),
// NASA RTG resource (3 MHW-RTGs, ~158 W each at launch ≈ 470 W; Pu-238 oxide
// heat → silicon-germanium thermocouples), Wikipedia Voyager 1 (decagonal bus
// 1.78 m x 0.47 m; 13 m magnetometer boom; sun sensor + Canopus star tracker;
// hydrazine thrusters).
// Own arithmetic (disclose, don't cite): received power at a 70 m dish
// ≈ 22 W x 63,000 gain / (4π d²) x ~2,300 m² effective ≈ 4e-19 W; 0.5° beam at
// one light-day ≈ 200+ million km wide.
// Disclosed simplifications: Earth/Sun/probe drawn at hero scale, never at true
// size; in the probe set all angles are exaggerated ~25x uniformly; the distance
// strip is LINEAR and to scale (objects enlarged, Earth nudged clear of the Sun);
// current RTG output given as "about 220 W" (sources range 220–250).
// Status note (21 Nov 2026): since 14 Nov 2026 NASA receives only Voyager 1's
// carrier, no science/engineering data (glitch under investigation). A hook
// saying it "still sends data" is only true once NASA reports data restored.
export default {
  angle:
    'The most distant thing humans ever built talks home on about 22 watts, less than a ' +
    'fridge bulb, and the reply it gets left Earth a full day ago. It works because the ' +
    'whole spacecraft is an aiming machine, and Earth listens with dishes the size of a stadium.',
  stat:
    'One light-day: 25.9 billion km. Its 22-watt whisper arrives at Earth as less than ' +
    'a billionth of a billionth of a watt (our estimate ~4e-19 W), and takes 24 hours to get here.',
  button: 'Every bit still arrives a day late.',
  who:
    'Someone who saw the "one light-day" headline and wondered how a 1977 machine can still ' +
    'be heard from the far side of the solar system, on less power than a hair dryer\'s fan.',
  beats: [
    {
      idea:
        'The finished probe, 49 years out: a 3.7 m white dish on a ten-sided box, booms reaching ' +
        'out, the dish pointed at a speck of blue that is home.',
      visuals: [
        'the complete Voyager: decagonal bus, white 3.7 m high-gain dish, RTG boom, science ' +
        'boom with scan platform, long magnetometer boom, golden record on the bus',
        'a tiny pale-blue Earth far off-axis that the dish faces',
      ],
    },
    {
      idea:
        'Power with no sunlight: out here the Sun is just a bright star, so the probe burns ' +
        'nothing and charges nothing. Three plutonium cylinders stay hot, and thermocouples ' +
        'turn that heat into electricity. 470 W at launch, about 220 W now, 4 W less every year.',
      visuals: [
        'the three RTG cylinders on their boom, fins radiating',
        'one RTG cut open: glowing plutonium fuel stack in the core, thermocouple ring around it',
        'heat flowing outward through the thermocouples, current flowing off to the bus',
      ],
    },
    {
      idea:
        'The dish is bolted to the body and cannot swivel, so the entire spacecraft aims it. ' +
        'A sun sensor holds two axes and a star tracker locked on Canopus holds the roll; tiny ' +
        'hydrazine puffs nudge it back whenever it drifts.',
      visuals: [
        'the sun sensor on the dish rim and the star tracker on the bus',
        'the whole probe drifting slightly off-line, then a thruster puff nudging it back',
        'a pointing line from the dish to Earth snapping back on target',
      ],
    },
    {
      idea:
        'Then it talks: 22 watts of X-band radio, 160 bits per second, focused by the dish into ' +
        'a half-degree beam. By the time that beam reaches us it has spread wider than the gap ' +
        'between Earth and the Sun.',
      visuals: [
        'the transmitter feeding the dish, a radio beam leaving the dish face',
        'the beam cone widening with distance; Earth a speck deep inside its cross-section',
        'a slow bitstream readout ticking out bits at walking pace',
      ],
    },
    {
      idea:
        'One light-day: the signal crawls past the planets\' orbits and takes 24 hours to arrive. ' +
        'Light reaches Neptune in about four hours; the other twenty are just the empty part.',
      visuals: [
        'a compressed distance strip: Sun, planet orbits, Neptune, heliopause, Voyager 1',
        'a single pulse crossing the strip with a day-clock ticking 0 → 24 h',
      ],
    },
    {
      idea:
        'Catching a whisper: a 70 m dish in California, Spain or Australia gathers it, and ' +
        'receivers chilled to a few degrees above absolute zero amplify about 4 × 10⁻¹⁹ W, ' +
        'so faint that error-correcting code rebuilds the bits from the noise.',
      visuals: [
        'a 70 m Deep Space Network dish on its pedestal, tilted toward the sky',
        'the faint incoming beam focused onto the subreflector and down into the cooled receiver',
        'a noisy waveform resolving into clean bits',
      ],
    },
    {
      idea:
        'Talking back: Earth answers with kilowatts instead of watts, but commands still crawl ' +
        'up at 16 bits per second, and every question takes two days to answer: 24 hours up, ' +
        '24 hours down.',
      visuals: [
        'the 70 m dish transmitting a bright uplink pulse',
        'the round trip on the distance strip: pulse out, pulse back, clock reading 48 h',
        'the probe\'s dish receiving the command',
      ],
    },
  ],
};
