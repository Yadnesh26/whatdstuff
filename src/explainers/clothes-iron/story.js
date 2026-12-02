// Phase 0 artifact — written BEFORE the model (add-explainer skill, Phase 0).
// Pure data, no imports, never bundled: the registry globs only meta.js and
// index.js. This is the record of what the explainer is FOR, and the contract
// the model must satisfy.
export default {
  angle:
    'An iron does not squash wrinkles flat. A crease is hydrogen bonds holding the ' +
    'cellulose chains of cotton in a bent shape. Steam and heat unlock those bonds, ' +
    'the weight of the iron lays the chains straight, and the bonds re-form in the ' +
    'new flat position as the cloth cools and dries. The cooling sets the shirt.',

  stat: 'Every drop that hits the soleplate flashes into about 1,600 times its own volume of steam.',

  button: 'Heat unlocks. Cooling locks.',

  who: 'Anyone who has ironed a shirt and wondered why the creases come back when it is folded warm.',

  beats: [
    {
      idea: 'An iron is a hot, heavy plate with a cup of water on top — and the creases vanish in its wake.',
      visuals: [
        'the sealed iron sitting on a crumpled shirt',
        'the cloth sliding under it: wrinkled ahead, flat behind, in a wake the shape of the soleplate',
        'puffs of steam escaping round the soleplate',
      ],
    },
    {
      idea: 'Under the shell it is three things stacked: a heated plate, a thermostat on that plate, and a tank with a drip valve.',
      visuals: [
        'the shell ghosting away',
        'the heating element, thermostat, steam chamber, drip valve and tank all visible at once',
      ],
    },
    {
      idea: 'A sheathed resistance element, bent into a U and cast into the aluminium soleplate, pours in about two thousand watts and the plate spreads it.',
      visuals: ['the U-shaped element glowing', 'heat waves spreading from it across the whole plate'],
    },
    {
      idea: 'A bimetal strip curls as it warms and lifts its contact at the set temperature — the click you hear while ironing. The dial sets how far it must bend.',
      visuals: [
        'the two-layer strip curling up off its contact',
        // Amended after review: the indicator lamp sits on the housing, out of the
        // close-up's frame, so the element itself carries the on/off.
        'the element going dark as it opens, coming back as it closes',
        'the dial shaft reaching down to the contact',
      ],
    },
    {
      idea: 'The tank is never heated: a needle valve drips water onto a pocket in the plate, where each drop flashes to steam and is forced out through the vents.',
      visuals: [
        'a drop falling from the valve into the steam chamber',
        'the drop flashing into a burst of steam',
        'steam leaving the soleplate into the cloth',
      ],
    },
    {
      idea: 'A wrinkle is cellulose chains held bent by hydrogen bonds; water and heat release them, pressure lays them flat, cooling re-forms the bonds flat.',
      visuals: [
        'a magnified cotton fibre: chains bent in a crease, bonds lit between them',
        'the bonds letting go in the hot, wet zone with water between the chains',
        'the chains coming out straight and the bonds re-forming',
      ],
    },
    {
      idea: 'So the flat shape is set by the cooling — which is why ironed clothes should cool before they are folded.',
      visuals: ['the complete iron running again, sealed, cloth flattening behind it'],
    },
  ],
};
