// The story contract — written BEFORE the model (add-explainer Phase 0).
// Pure data, never bundled into the app; video-scripting reads it.
//
// Structure follows the user's reference video (Hindi short on Flight 15):
// hook (no legs, caught from orbit) -> two machines + the money -> the booster
// is the easy part -> the ship comes in at orbital speed -> tiles -> belly-flop
// and flip -> the catch, and why no legs matters -> the twist (the booster was
// the one lost).
//
// Sources: Flight 15, 13-14 Nov 2026. TechTimes (14 orbits, ~22.5 h, Ship 42
// caught at Pad 2; Booster 22 boostback cut short by a low-fuel alarm, out of
// position, catch aborted, destroyed by its flight termination system just
// above the Gulf); CNBC analyst notes (first tower catch of an orbital-class
// upper stage; booster lost on low fuel); Interesting Engineering (~17,000 mph
// return); Tesla Oracle / CNN (~18,000 hexagonal tiles); Wikipedia booster list
// (3 booster catches before: Flights 5, 7, 8); TMF Associates (~$100M per
// expendable launch) and Musk's <$10M fully reusable target.
// NOT confirmed: the reference video's "flip at 600 m". Public sources give a
// flip window of roughly 300 m to 2.4 km, so the copy says "a few hundred
// metres up".
export default {
  angle:
    'Starship has no landing legs. On Flight 15 the upper stage came back from 14 orbits, through a shell of plasma, and a launch tower caught it in mid-air. Nothing had ever come home from orbit like that. The plan was two catches, and the "easy" one is the one that failed.',
  stat: 'It comes in at about 27,000 km/h; the booster had already been caught three times, the ship never.',
  button: 'Both halves caught. Just not on the same flight.',
  who: 'Someone who saw the chopstick clip on Saturday and wants to know why catching the top half is the big deal.',
  beats: [
    {
      idea: 'Hook: the spaceship has no legs, and the tower caught it after 14 orbits. Nothing has ever come back from orbit like this.',
      visuals: [
        'Starship hanging in the two chopstick arms of the Pad 2 tower, late-afternoon light',
        'the Starbase environment: flat Texas coast, Gulf water, distant high bays and tank farm',
        'no legs anywhere on the ship',
      ],
    },
    {
      idea: 'A rocket is two machines: the booster lifts it off the ground, the ship goes to orbit. Normally both are thrown away; analysts put a launch near $100M, Musk wants under $10M with full reuse.',
      visuals: [
        'the full stack on the launch mount, pulled apart a little into its two halves',
        'callouts naming each half and its job',
      ],
    },
    {
      idea: 'Catching the booster is the easy part: it never reaches orbit and is back in about seven minutes. It had been caught three times already.',
      visuals: ['a booster dropping into the open arms and being caught'],
    },
    {
      idea: 'The ship comes back at about 27,000 km/h. The air in front of it cannot get out of the way fast enough and turns to plasma.',
      visuals: [
        'the ship high in the atmosphere, belly first, wrapped in a glowing plasma sheath',
        'the dark upper sky and the thin bright atmosphere at the horizon',
      ],
    },
    {
      idea: 'Thousands of hexagonal silica-ceramic tiles protect the steel. The face can be blowtorch-hot while the back stays cool enough to hold.',
      visuals: [
        'an enlarged patch of hex tiles on the steel skin, the outer face glowing',
        'one tile lifted out, hot face to cool back',
      ],
    },
    {
      idea: 'Lower down it falls belly-first like a skydiver, steering with four flaps.',
      visuals: ['the ship falling flat, the two forward and two aft flaps moving to hold it steady'],
    },
    {
      idea: 'Three engines relight, it flips upright a few hundred metres up, and drops into the arms. No legs means less weight, and the arms set it straight down on the pad.',
      visuals: [
        'three engines lighting and the ship swinging upright',
        'the ship settling between the arms, pins onto the rails',
        'the arms carrying it down onto a stand on the pad',
      ],
    },
    {
      idea: 'Twist: the booster ran low on fuel, cancelled its own catch and was destroyed over the Gulf. The easy part was lost; the hard part came home. Both halves have now been caught, just not on one flight.',
      visuals: [
        'the booster diverted out over the water',
        'it breaking up in a fireball just above the waves, smoke drifting',
      ],
    },
  ],
};
