// Story contract for night-vision-goggles. Pure data, never bundled into the
// app. The union of every beat's `visuals` is the model's requirement list.
//
// Rework (2026-11): the first build read as a jargon tour with nothing to
// look at. This version anchors every beat to a small night scene the goggle
// looks at and a round "what you see" view, uses one colour language
// (blue = light, gold = electrons, green = picture, orange = heat) and cuts
// nine steps to seven.
export default {
  angle:
    "Night vision doesn't see in the dark. It catches the few photons that are " +
    'there and turns each one into a shower of electrons. Thermal uses no light ' +
    'at all: it sees the heat that everything is glowing with.',
  stat:
    'A channel 6 µm wide, a few million of them in one plate, each turning one ' +
    'electron into about a thousand.',
  button: 'One photon in. A thousand electrons out.',
  who: "Anyone who's seen green night-vision footage and assumed it was a brighter camera.",
  beats: [
    {
      idea: 'A fusion goggle has two kinds of eye, and on a moonless night your own eye gets almost nothing.',
      visuals: ['the sealed goggle on a plinth facing a small night scene (car, tree, moon)', 'the round view showing a near-black scene'],
    },
    {
      idea: 'The intensifier is a light multiplier: a few photons in, a bright picture out.',
      visuals: ['one barrel cut open: lens, tube, eyepiece', 'sparse blue photons from the car into the lens', 'a stream of green out of the eyepiece into the view, which turns bright green'],
    },
    {
      idea: 'The photocathode turns each photon into an electron.',
      visuals: ['the tube enlarged above its barrel, zoom lines tying it back', 'blue photon hits the coating, a gold electron leaves it'],
    },
    {
      idea: 'Each tilted microchannel multiplies: every wall hit knocks out more electrons.',
      visuals: ['one channel enlarged above the tube', 'one electron in, cascade growing at each hit, a running count 1 → 2 → 4 … → ~1,000 out'],
    },
    {
      idea: 'The phosphor turns electrons back into green light; the fibre twister flips the picture upright.',
      visuals: ['the upside-down picture glowing on the phosphor', 'the bright fibre sweeping half a turn from top to bottom'],
    },
    {
      idea: 'Thermal sees heat: a germanium lens passes infrared that glass blocks, onto pixels that warm up.',
      visuals: ['the car engine, tyres and exhaust glowing orange', 'heat passing the germanium lens and stopping at the glass one', 'the shutter flicking across the sensor', 'the view turning into a heat picture'],
    },
    {
      idea: 'Fusion lays the heat picture over the green one.',
      visuals: ['the sealed goggle with both flows running', 'the view showing green night with the hot car in orange'],
    },
  ],
};
