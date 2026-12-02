// The contract this explainer exists to fulfil (add-explainer Phase 0).
// Pure data — never bundled into the app; tooling and video-scripting read it.
export default {
  angle:
    'A microwave and an air fryer do not compete; they heat opposite things. The microwave heats the water inside the food and leaves the air cold. The air fryer heats the air and leaves the food to warm from the skin inwards. That one difference is why one is fast and soggy and the other slow and crisp.',
  stat:
    'A wet surface cannot climb past about 100 °C, and browning only gets going around 140 °C. The microwave keeps the surface wet. The air fryer blows ~200 °C air over it, drying it out and pushing it past that line.',
  button: 'Heat the water, or heat the air.',
  who: 'Someone choosing between the two on a countertop with room for one, or wondering why leftover fries come out of the microwave limp.',
  beats: [
    {
      idea: 'Two countertop boxes, the same plate of leftover fries in each.',
      visuals: [
        'microwave and air fryer side by side, sealed, fronts aligned',
        'fries on the microwave turntable, seen through the lit door',
        "the air fryer's drawer and its temperature readout",
      ],
    },
    {
      idea:
        'Open them up: a microwave is a radio transmitter in a metal box; an air fryer is a heater coil and a fan over a basket.',
      visuals: [
        'magnetron, waveguide and mica cover beside the cavity',
        'transformer and capacitor in the side bay',
        'turntable plate with the fries',
        'heating coil, fan and motor above the basket',
        'perforated basket inside the pan',
      ],
    },
    {
      idea:
        'Microwave: 2.45 GHz waves bounce around the metal box and are absorbed by the water in the food, about a centimetre or two deep — a fry is heated right through at once. The air in the box barely warms. The waves form hot and cold spots, so a turntable carries the food through them.',
      visuals: [
        'wavefronts leaving the waveguide into the cavity',
        'a fixed pattern of pulsing hot spots in the cavity',
        'the plate rotating through the hot spots',
        'fries glowing warm from inside, steam rising',
      ],
    },
    {
      idea:
        'Air fryer: a coil heats the air to ~200 °C and a fan drives it down the sides, back up through the basket and over every fry, again and again. Heat only touches the outside.',
      visuals: [
        'coil glowing',
        'fan spinning',
        'hot air streams: down the walls, up through the perforated floor, past the fries, back to the fan',
        'fries browning',
      ],
    },
    {
      idea:
        'Cut one fry from each: the microwaved fry is hot all through, but its water boils out into the crust and the surface is stuck near 100 °C — soggy. The air-fried fry is hot at the skin and cooler in the middle; the moving air strips moisture away so the surface passes 140 °C and browns.',
      visuals: [
        'two enlarged fry cross-sections floating above the machines',
        'microwave fry: uniform heat through the section, water molecules flipping, steam leaving a wet skin',
        'air-fryer fry: hot brown crust shading to a cooler core, hot air sweeping the skin',
        'surface temperatures on each',
      ],
    },
    {
      idea:
        'Which to buy: a microwave for speed and anything wet (leftovers, soup, defrosting, drinks); an air fryer for anything that should crunch (fries, wings, frozen snacks, crisp reheats). Cook for a household? Have both — or one combination microwave with a convection fan.',
      visuals: [
        'both sealed and running',
        'a bowl of soup on the microwave turntable',
        'crisp golden fries in the air fryer basket',
        'buy-for labels and the time / power on each',
      ],
    },
  ],
};
