// The story contract — written BEFORE the model (add-explainer Phase 0).
// Pure data, never bundled. The union of every beat's `visuals` is the
// model's requirement list.
//
// Sources: A. O. Smith EWS-3 user manual (3 L, 3000 W, 8 bar, ½" BSP, parts
// 1–14: inlet pipe with diffuser, outlet pipe, element, anode, thermostat,
// thermal cut-out + reset button, multi-function safety valve, two lamps;
// "open the hot tap to MINIMUM flow … after ~40 s hot water flows";
// re-heats when the tank drops 5 °C; valve "may drip during heating" because
// heated water expands against the non-return valve). Retail listings for
// Bajaj / Crompton / V-Guard 3 L units agree: 3 kW, copper element,
// capillary/stem thermostat, auto cut-out, PRV, 6.5–8 bar.
//
// Physics used in the copy:
//   heat 3 L by 35 K: 3 × 4186 × 35 / 3000 W ≈ 146 s ≈ 2.5 min
//   3 kW can warm a flow by 20 K at only 3000 / (4186 × 20) ≈ 2.1 L/min
//   a shower at 8 L/min warmed 25 K needs 8/60 × 4186 × 25 ≈ 14 kW
//   a 16 A socket at 230 V tops out at ≈ 3.7 kW
//   3 L heated 20 → 55 °C expands ≈ 1.3 % ≈ 40 mL — the drip
export default {
  angle:
    'The "instant" geyser is not instant. It is a 3-litre kettle on the wall that heats a small batch ahead of you and hands out the hottest water from the top.',
  stat:
    'Truly instant hot water for a shower would take about 14 kW — this draws 3 kW, all a 16-amp socket can give.',
  button: 'Not instant. Just three litres ahead of you.',
  who:
    'Anyone who has switched on the little egg above the bathroom tap, waited a minute, and wondered why the box says "instant".',
  beats: [
    {
      idea: 'From outside it is a sealed plastic egg with two pipes and two lamps — and the box says instant.',
      visuals: [
        'the complete egg-shaped geyser, opaque, standing on the plinth',
        'blue cold pipe and red hot pipe coming out of the bottom',
        'the safety valve with its lever on the cold pipe',
        'power and heating lamps glowing on the front',
      ],
    },
    {
      idea: 'Inside the shell is a 3-litre steel tank — about one big water bottle — in a foam jacket.',
      visuals: [
        'shell ghosts away; the cylindrical inner tank appears',
        'tank half cut open to show the water level and the parts inside',
        'the bottom flange where everything enters the tank',
      ],
    },
    {
      idea: 'A 3,000-watt hairpin element heats the water; hot water rises off it and pools at the top.',
      visuals: [
        'hairpin element glowing as it heats',
        'convection plumes rising off the element',
        // (amended at build: a steady gradient, not a colour change over time —
        // un-heating the tank at the loop wrap would be a lie)
        'water held cooler at the bottom, hottest under the lid, plumes rising through it',
      ],
    },
    {
      idea: 'Cold enters low through a diffuser; the outlet pipe climbs to the very top and drinks the hottest layer.',
      visuals: [
        'short inlet pipe with diffuser spreading cold water at the bottom',
        'tall outlet pipe running up to the top of the tank',
        'flow packets: cold in at the bottom, hot out through the top pipe',
      ],
    },
    {
      idea: 'Why not truly instant: 3 kW can only keep up with a trickle, so the stored hot layer is what you are really drawing on.',
      visuals: [
        'tap flow high: the cold layer climbs toward the outlet mouth as the batch is spent',
        'flow drops back to a trickle and the hot layer rebuilds',
      ],
    },
    {
      idea: 'A thermostat clipped to the tank switches the element off at the set temperature and back on after a 5 °C drop; a separate cut-out trips if it ever fails.',
      visuals: [
        'thermostat on the tank wall with its contacts opening and closing',
        // (amended at build: the lamp is off-frame in this macro; the element is
        // the visible referent for "off")
        'element glow and plumes switching off/on in step with the contacts',
        'thermal cut-out with its red reset button',
      ],
    },
    {
      idea: 'Heated water grows by about 40 mL; with nowhere to go, it leaves through the safety valve — that is the drip.',
      visuals: [
        // (no pressure gauge — real units have none; the valve spring is the gauge)
        'water level pressing out through the inlet toward the valve',
        'safety valve disc lifting against its spring and a drop falling from its outlet',
      ],
    },
    {
      idea: 'Sealed again: not instant, just three litres ahead of you.',
      visuals: ['the complete geyser, lamps on, free orbit'],
    },
  ],
};
