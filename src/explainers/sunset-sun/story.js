// The story contract for the sunset sun, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
export default {
  angle:
    'The big orange sun on the horizon is two separate tricks, and neither one ' +
    'happens to the sun. The air takes the blue out of it, because at sunset the ' +
    'light is crossing about 38 times as much air as it does at noon. And your ' +
    'brain makes it bigger. Measured, the setting sun is not larger at all. The ' +
    'air actually squashes it a little.',
  stat:
    'At the horizon, sunlight crosses about 38 times as much air as it does straight ' +
    'overhead. About 1 in 4 deep-red photons makes it through that. For blue it is ' +
    'about 1 in 4,000.',
  button: 'The air turns it orange. You make it big.',
  who:
    'Anyone who has photographed a huge sunset and been disappointed that it came out ' +
    'as a small dot on the screen.',
  beats: [
    {
      idea: 'The thing itself: a fat, orange, slightly squashed sun sitting on a tree line, a camera aimed at it.',
      visuals: [
        'a landscape with a tree line and a few buildings on the horizon',
        'a large orange sun disc touching the horizon behind them',
        'a camera on a tripod in the foreground, aimed at the sun',
      ],
    },
    {
      idea:
        'Noon light comes straight down through a thin layer of air. Sunset light slides ' +
        'through it sideways, about 38 times as far.',
      visuals: [
        'a slice through the Earth with its atmosphere drawn as a glowing shell',
        'one parallel beam of sunlight reaching a noon observer straight down, short',
        'the same sunlight grazing a sunset observer at the edge, a long path',
        'the noon beam arriving white, the sunset beam turning orange along its length',
      ],
    },
    {
      idea:
        'On that long path, air molecules knock the blue out sideways one photon at a time; ' +
        'mostly red is left by the end.',
      visuals: [
        'red, green and blue packets riding the sunset beam',
        'blue packets peeling off sideways early, green later, most red surviving',
        'the end of the beam orange-red',
      ],
    },
    {
      idea:
        'Why blue: a molecule is far smaller than a wave of light, and short waves shake it ' +
        'much harder, about 6 times as hard for blue as for deep red.',
      visuals: [
        'one air molecule in a blue wave and one in a red wave, side by side',
        'the blue wave visibly shorter, its molecule re-radiating bright rings',
        'the red molecule radiating only faint rings',
      ],
    },
    {
      idea:
        'The air also bends sunlight over the horizon. It lifts the bottom edge more than the ' +
        'top, so the setting sun is squashed. You are seeing a sun that has already set.',
      visuals: [
        'the true sun drawn as an outline, already below the horizon',
        'the visible sun lifted above it, flattened into an oval',
        'a bent light path running from the real sun to the camera',
      ],
    },
    {
      idea:
        'Measure it and it is the same size all day: half a degree. The camera screen proves it.',
      visuals: [
        'the sun climbing from the horizon to high in the sky',
        'a fixed narrow wedge from the lens to the sun that never widens',
        'the camera back screen showing the sun disc at the same width throughout',
      ],
    },
    {
      idea:
        'The size is added by your brain. The sky feels like a flattened dome, so the horizon ' +
        'feels far away, and the same half-degree read at a greater distance seems bigger.',
      visuals: [
        'a flattened dome drawn over the landscape',
        'two identical wedges from the eye, one to the horizon, one high up',
        'where they meet the dome, the horizon disc visibly larger than the high one',
      ],
    },
    {
      idea: 'Back to the full scene: the sun rising and setting, with colour and squash changing as it goes.',
      visuals: ['the landscape again, the sun climbing white and sinking orange, on a loop'],
    },
  ],
};
