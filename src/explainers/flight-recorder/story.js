// The story contract for flight-recorder (the airliner "black box"), written
// BEFORE the model. Every `visuals` entry is a promise the procedural model
// must keep.
//
// Sources: L3Harris FA2100 FDR spec (1/2 ATR short: 5.5 x 5.0 x 12.6 in,
// <=4.8 kg), EUROCAE ED-112A crash-survival tests as quoted in vendor material
// (3,400 g for 6.5 ms; 1,100 °C fire for 60 min; 260 °C oven for 10 h; static
// crush 5,000 lb per axis), US patent 4694119 / US8121752 (CSMU = stainless
// shell ~5-6 mm, ~25 mm dry-silica insulation, thermal/phase-change block
// around the memory), Dukane DK120/90 + Novega BLUE90 (37.5 kHz water-activated
// beacon, >=90 days, rated to 6,096 m), ICAO Annex 6 (90-day ULD from 2019,
// 25 h CVR on aircraft built from 2021), FAA final rule 2026-02110 (25 h CVR on
// new US production), SSFDR docs (continuous overwrite keeping the latest 25 h;
// FDAU feeds ARINC 717 at 64/128/256 words per second, 12-bit words).
// Disclosed simplifications: a generic 1/2 ATR solid-state FDR, not one
// vendor's unit; CSMU layer thicknesses are patent-typical, not a specific
// product's; the fire step draws the heat gradient, it does not solve it.
// Deliberate change after build: the finale dropped the loop dial's write
// head (a floating dial over the recorder read as a gimmick); the loop step
// carries that visual on its own.
export default {
  angle:
    'The black box is bright orange, and almost all of it is allowed to be destroyed. ' +
    'The only part built to survive is one armoured can of memory, buried ' +
    'under steel, insulation and a block that melts on purpose to soak up the heat.',
  stat:
    'It must survive 3,400 g, a hit that makes it briefly weigh 3,400 times its own ' +
    'weight, and then a 1,100 °C fire for a full hour.',
  button: 'Everything burns except the memory.',
  who:
    'Anyone who has heard "investigators have recovered the black box" on the news and ' +
    'wondered what is inside it, and how it can possibly still work.',
  beats: [
    {
      idea:
        'The finished recorder: not black but international orange with reflective ' +
        'stripes, so searchers can spot it in wreckage. It lives in the tail, the part of ' +
        'a plane most likely to survive a crash.',
      visuals: [
        'the complete, solid orange recorder on its mounting tray: chassis, armoured memory cylinder, beacon on the front',
        'reflective stripes and the stencilled "FLIGHT RECORDER DO NOT OPEN"',
        'a ghosted airliner tail with the recorder glowing in place behind the rear pressure bulkhead',
      ],
    },
    {
      idea:
        'It does not measure anything itself. A data unit up front gathers hundreds of ' +
        'readings (speed, altitude, controls, engines) and packs them into a steady stream ' +
        'of numbered words; a twin box records four channels of cockpit audio.',
      visuals: [
        'sensor lines from the wings, engines and cockpit converging on a data acquisition unit',
        'a stream of small word tiles running aft down the cable into the recorder',
        'four audio waveform ribbons feeding the cockpit voice recorder twin',
      ],
    },
    {
      idea:
        'The memory is a loop. It keeps the last 25 hours and overwrites the oldest second ' +
        'with the newest, forever, so whatever happened last is always in there.',
      visuals: [
        'a ring of memory blocks with a bright write head circling it',
        'the oldest block fading as the head arrives and rewrites it',
      ],
    },
    {
      idea:
        'Open it up: the chassis full of circuit boards is expendable. Everything that ' +
        'matters is copied into the one armoured cylinder bolted on top.',
      visuals: [
        'the chassis shell ghosted to show interface and power-supply boards inside',
        'the armoured memory cylinder highlighted while the rest dims',
      ],
    },
    {
      idea:
        'The cylinder is an onion: a steel shell, a thick wall of dry-silica insulation, a ' +
        'thermal block, and at the very centre a small stack of memory chips.',
      visuals: [
        'the memory unit sliding apart into concentric layers along its axis',
        'each layer labelled: steel armour, silica insulation, thermal block, memory board',
      ],
    },
    {
      idea:
        'Survival: a 3,400 g impact, then an hour in a 1,100 °C fire. The steel takes the ' +
        'blow, the silica slows the heat, and the thermal block melts, spending the heat ' +
        'that gets through so the chips stay cool.',
      visuals: [
        'an impact pulse slamming the cylinder with a brief shock ring',
        'the outer shell glowing hot while a colour gradient shows the heat stalling inward',
        'the thermal block melt front creeping in while the memory board stays cool blue',
      ],
    },
    {
      idea:
        'If it lands in the sea, water switches on the beacon. It pings at 37.5 kHz once ' +
        'a second for at least 90 days, from as deep as 6,000 metres.',
      visuals: [
        'the recorder underwater, the beacon cylinder on its front',
        'acoustic rings expanding from the beacon on a one-second beat',
      ],
    },
    {
      idea:
        'Run it: the whole recorder back together, data streaming in, the loop turning. ' +
        'Everything burns except the memory.',
      visuals: [
        'the complete solid recorder on its tray, word tiles flowing in down its cable',
      ],
    },
  ],
};
