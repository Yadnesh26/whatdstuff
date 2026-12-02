// The story contract — written BEFORE the model (add-explainer Phase 0).
// Pure data, never bundled into the app; video-scripting reads it.
export default {
  angle:
    'The internet crosses oceans as flashes of light in glass thinner than a hair — and almost everything else in a hose-thick undersea cable exists only to keep that glass alive.',
  stat: '200 terabits per second across the Atlantic, on 8 pairs of hair-thin glass.',
  button: 'Your next video crossed an ocean as light.',
  who: 'Someone who assumes the internet goes through satellites.',
  beats: [
    {
      idea: 'Intercontinental internet runs through cables lying on the seabed, not through space.',
      visuals: ['a deep-sea cable lying across a sandy seabed under a column of sea', 'a torpedo-shaped repeater spliced into it'],
    },
    {
      idea: 'Peel the cable and nearly all of it is protection and power; the data lives in a few glass strands at the centre.',
      visuals: [
        'stepped cutaway: polyethylene jacket, steel strength wires, copper power tube, gel-filled steel tube',
        'eight colour-coded fibre pairs at the very centre',
      ],
    },
    {
      idea: 'Each fibre traps light by total internal reflection: a 9-micron core of slightly denser glass inside 125-micron cladding.',
      visuals: ['enlarged fibre: core, cladding, coating', 'a ray ricocheting off the core-cladding boundary without leaking'],
    },
    {
      idea: 'Glass slows light to about 200,000 km/s — 5 microseconds per kilometre, ~33 ms Virginia to Spain.',
      visuals: ['a train of light pulses racing along the fibre', 'pulses read as ones and zeros at a receiver'],
    },
    {
      idea: 'Capacity comes from colour: ~100 wavelengths share one core at once, each carrying hundreds of gigabits; one fibre sends, its partner receives.',
      visuals: ['many coloured pulse streams sharing one core', 'a multiplexer splitting them back into separate colours', 'pulses flowing opposite ways in the two fibres of a pair'],
    },
    {
      idea: 'Light fades over distance, so every ~60–100 km a repeater re-amplifies it with an erbium-doped fibre pumped by a laser — powered by up to 15,000 volts DC sent down the cable.',
      visuals: ['repeater shell ghosted open', 'coil of erbium-doped fibre with a pump laser', 'dim pulses in, bright pulses out', 'copper conductor feeding the repeater'],
    },
    {
      idea: 'A cable ship lays it: paying cable out over the stern at a few knots, slightly faster than it moves, so the cable settles onto every contour of the sea floor.',
      visuals: ['a cable ship on the sea surface', 'cable running off the stern sheave and curving down through the water', 'cable settling onto the seabed behind the ship'],
    },
    {
      idea: 'Near shore the cable is armoured and ploughed into the seabed against anchors and trawlers; in the deep it is thin and simply lies on the floor.',
      visuals: ['thick double-armoured shore-end cable buried in a plough trench', 'thin deep-sea cable lying bare beside it'],
    },
    {
      idea: 'The whole crossing: landing station to landing station, buried on the shelves, laid on the abyssal plain, over the Mid-Atlantic Ridge, boosted at every repeater.',
      visuals: ['Atlantic cross-section from Virginia Beach to Bilbao', 'landing stations on both coasts', 'repeaters strung along the cable', 'light pulses fading and re-brightening, both directions'],
    },
  ],
};
