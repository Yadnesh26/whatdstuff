// The contract this explainer exists to fulfil (add-explainer Phase 0).
// Pure data — never bundled into the app; tooling and video-scripting read it.
export default {
  angle:
    'Front loader vs top loader is one decision: which way the drum points. Lay it on its side and gravity does the scrubbing in a shallow puddle; stand it upright and gravity cannot help, so a post has to churn the clothes through a drum full of water.',
  stat:
    'About 13 gallons (~50 L) a load for a front loader against 30–40 gallons (~130 L) for a classic agitator top loader — roughly a third.',
  button: 'Same drum. Turned ninety degrees.',
  who: 'Anyone standing in an appliance store aisle, or who has wondered why their machine sounds like it does.',
  beats: [
    {
      idea: 'Two white boxes do the same job, one opens on top and one on the front.',
      visuals: [
        'both machines sealed, side by side on one plinth',
        'the top loader lid and console',
        'the front loader round glass door',
      ],
    },
    {
      idea:
        'Inside, both are the same thing: a perforated drum spinning inside a tub that holds the water. Only the axis differs — vertical vs horizontal — and so does its angle to gravity.',
      visuals: [
        'both cabinets ghosted: drum-in-tub in each',
        'a glowing axis line through each drum (vertical / horizontal)',
        'a gravity arrow beside each — parallel to one axis, square to the other',
      ],
    },
    {
      idea:
        'Front loader: with the axis sideways, every turn carries the clothes up the wall on lifters and gravity drops them back — so the water only needs to fill the bottom of the drum.',
      visuals: ['lifter paddles carrying clothes up', 'clothes falling across the drum', 'shallow water in the bottom'],
    },
    {
      idea:
        'Top loader: with the axis upright, spinning the basket would just carry the clothes round in a circle. So a central agitator twists back and forth and its fins drag the load down and through the water — which only works if the clothes are floating, so the tub fills to cover them.',
      visuals: [
        'the agitator post twisting back and forth',
        'clothes rolling over: down at the post, out at the bottom, up the wall',
        'water filled to cover the load',
      ],
    },
    {
      idea: 'Put the two water levels side by side: roughly a third.',
      visuals: ['both machines filled at once, front-on, water clearly comparable', 'litre/gallon figures on each'],
    },
    {
      idea:
        'Then both throw the water out the same way — drain and spin — but the front loader spins about twice as fast, about three times the g-force, so clothes come out drier.',
      visuals: [
        'both drums spinning with droplets flung through the perforations',
        'rpm and g figures on each',
        "the top loader's drive under the tub and the four rods it hangs from",
      ],
    },
    {
      idea:
        'What each trades: the top loader is quicker and lets you lift the lid mid-wash; the front loader uses less water and less hot water, but keeps a rubber door seal that has to dry out.',
      visuals: ['both sealed again, running', 'the lid and the door seal'],
    },
  ],
};
