// Phase 0 artifact — written BEFORE the model (add-explainer skill, Phase 0).
// Pure data, no imports, never bundled: the registry globs only meta.js and
// index.js. Source brief: "Bulb — Light Bulb from Sand" (user-supplied doc,
// 2026-10-31), whose fact sheet cites Wikipedia's Incandescent light bulb and
// Tungsten articles.
//
// DELTAS FROM THE BRIEF (decided with the user, 2026-11-01):
//  - The tiny hard-hat worker IS built (user override of the house no-figure
//    rule) — a procedural mascot for scale, about half the bulb's height.
//  - The brief's big on-screen words (1,500 °C, TUNGSTEN, ARGON, 3,422 °C,
//    <5% LIGHT) live in the scene as callout pills/readouts, not as a second
//    burned-in text layer, so they never fight the caption rail.
//  - The stage's studio rig stays (lighting is stage-owned); the "workbench"
//    is a butcher-block slab standing in for the plinth.
export default {
  angle:
    'A light bulb is built from a pile of sand — and when it is finished, it is ' +
    'mostly a heater that happens to glow.',

  stat: 'Less than 5% of the power an incandescent bulb draws leaves as visible light. The rest is heat.',

  button: '…all from a pile of sand.',

  who: 'Anyone who has unscrewed a hot bulb and never wondered what was inside the glass.',

  beats: [
    {
      idea: 'Hook: the finished, glowing bulb started as the pile of sand beside it.',
      visuals: ['the finished bulb glowing in a socket on the workbench', 'a pile of sand beside it', 'the tiny worker shovelling sand onto the pile'],
    },
    {
      idea: 'Sand (silica) plus soda ash and limestone, heated to about 1,500 °C, melts into glass.',
      visuals: ['three hoppers pouring sand, soda ash and limestone into a crucible', 'the crucible glowing orange', 'the grains slumping into a glowing liquid', 'a temperature readout climbing to 1,500 °C'],
    },
    {
      idea: 'A gob of molten glass is blown into a two-part mould; it opens on a clear bulb shell.',
      visuals: ['a glowing gob on a blowpipe lowered into an open two-part mould', 'the mould closing and a puff travelling down the pipe', 'the mould opening on the bulb shell, cooling from orange to clear'],
    },
    {
      idea: 'The filament is tungsten wire as thin as a hair, over half a metre of it, coiled and then coiled again.',
      visuals: ['the worker pulling a long thin wire off a spool', 'the wire springing into a coil, then the coil coiling again', 'a human hair lying beside the wire for scale'],
    },
    {
      idea: 'Two lead-in wires on a glass stem carry the current; small hooks hold the coil in the air.',
      visuals: ['a glass stem rising with two lead-in wires and support hooks', 'the coil clipped between the lead-wire tips, held up by the hooks'],
    },
    {
      idea: 'The stem is sealed into the bulb — but air is still inside, and oxygen would burn the filament out.',
      visuals: ['the stem sliding into the bulb neck', 'a ring of flame fusing the neck shut', 'blue air particles filling the bulb'],
    },
    {
      idea: 'The air is pumped out, argon flows in, and the exhaust tube is pinched off and sealed.',
      visuals: ['a pump pulling the blue air dots out through a thin exhaust tube', 'grey argon dots flowing in', 'the tube heated and pinched off'],
    },
    {
      idea: 'The metal base goes on: one lead to the bottom contact, the other to the screw shell.',
      visuals: ['the screw base rising onto the neck', 'one lead meeting the bottom contact, the other the screw shell'],
    },
    {
      idea: 'Switched on, the thin tungsten resists the current and heats past 2,000 °C, glowing red, orange, then white.',
      visuals: ['the worker flipping a big knife switch', 'the filament going dull red, then orange, then white', 'the worker shielding their eyes'],
    },
    {
      idea: 'Tungsten survives because it melts at 3,422 °C, the highest of any metal.',
      visuals: ['a close-up of the white-hot coil', 'a temperature bar rising toward a 3,422 °C mark and stopping short'],
    },
    {
      idea: 'The twist: under 5% of the power becomes light; the rest is heat.',
      visuals: ['a few yellow light rays and many red heat waves leaving the bulb', 'the worker warming their hands at the bulb'],
    },
  ],
};
