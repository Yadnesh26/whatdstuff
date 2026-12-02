// The contract this explainer exists to fulfil (add-explainer Phase 0).
// Pure data — never bundled into the app; tooling and video-scripting read it.
export default {
  angle:
    'Same six cylinders, same power pulse every 120°. The inline-six cancels its own shaking for free, because its front three and back three mirror each other. Folding it into a V breaks that mirror, and the V6 accepts the shake in exchange for being about a third shorter, short enough to sit sideways in a front-wheel-drive car.',
  stat:
    'The cylinder row shrinks from about 54 cm to about 34 cm (B58 inline-six at 91 mm bore pitch vs Toyota 2GR V6 at 105.5 mm pitch plus its 36.6 mm bank offset), roughly a third shorter. Computed from bore spacing, not a published overall engine length.',
  button: 'Six in a row, or six folded.',
  who: 'Car people who have heard "inline-sixes are smoother" and never seen why.',
  beats: [
    {
      idea: 'Two six-cylinder engines side by side: one row of six, or two rows of three.',
      visuals: ['both engines complete and sealed, side by side', 'one long head vs two short heads in a V'],
    },
    {
      idea: 'Inside, the same job: six pistons on one crank, a power stroke every 120°, so one is always pushing.',
      visuals: [
        'both engines cut open, pistons and crank running',
        'combustion flashes stepping through each firing order (1-5-3-6-2-4 / 1-2-3-4-5-6)',
      ],
    },
    {
      idea: 'Look end-on: the inline is one tall column, the V6 is two banks of three folded 60° apart onto one crank.',
      visuals: ['both engines turned end-on', 'the single column vs the 60° V, with the bank angle marked'],
    },
    {
      idea:
        "The inline's secret: cylinders 1&6, 2&5 and 3&4 move as mirror pairs, so every shaking force and rocking couple cancels. Each V6 bank is an inline-three, which rocks end to end; counterweights and often a balance shaft fight it.",
      visuals: [
        'inline pistons colour-paired as mirror twins, the block dead still',
        'V6 rocking couple shown as opposing end arrows (exaggerated), counterweights called out',
      ],
    },
    {
      idea: 'The V6 wins on length: about a third shorter, which is why it fits sideways in front-wheel-drive cars.',
      visuals: ['dimension bars over both engines with the two lengths', 'side by side in side view so the lengths compare directly'],
    },
    {
      idea: 'Run them both: smooth and long, or short and shaken.',
      visuals: ['both sealed again, running'],
    },
  ],
};
