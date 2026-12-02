// The story contract — written BEFORE the model (add-explainer Phase 0).
// Pure data, never bundled into the app; video-scripting reads it.
//
// Subject: the big multi-shot "sky shot" box (a firework cake) — NOT the
// single stick rocket, which is its own explainer (skyshot-rocket).
//
// Scope note: this explains how the product WORKS, at the level of an
// encyclopedia entry. It never states formulations, quantities or build
// dimensions — the mechanism is the sequence of burns, not a recipe.
export default {
  angle:
    'A sky shot box is not one firework. It is thirty tiny mortars glued into a block and wired in series by one fuse. There is no timer anywhere: the gap between shots is a measured length of fuse, and every shell carries its own short fuse that the launch blast lights on its way out.',
  stat: 'About a second of fuse between tubes, so a 30-shot box fires for roughly half a minute from a single match.',
  button: 'Thirty mortars. One match.',
  who: 'Someone who has lit a 30-shot box at Diwali, run back, and wondered how a cardboard box knows to fire one shell at a time.',
  beats: [
    {
      idea: 'The sealed product: a printed cardboard box with a paper top and one fuse poking out of its side.',
      visuals: [
        'printed card box standing on the plinth',
        'paper cover across the top',
        'single green fuse leaving the side near the base',
      ],
    },
    {
      idea: 'Strip the wrapper and it is a block of thirty paper tubes standing on a base, with one fuse zigzagging through the bottom of every tube in turn.',
      visuals: [
        'the box wrap ghosted away',
        '5 x 6 block of rolled paper tubes',
        'the chain fuse snaking row by row along the base',
        'the fuse passing through a hole at the foot of each tube',
      ],
    },
    {
      idea: 'Cut one tube in half: a clay plug at the bottom, a small lift charge on it, a paper shell sitting on the lift, the shell\'s own short time fuse pointing down into the lift, and inside the shell a burst charge packed around coloured stars.',
      visuals: [
        'half-section of one tube',
        'clay plug at the base',
        'lift charge layer',
        'shell with its time fuse facing the lift',
        'burst charge and star pellets inside the shell',
      ],
    },
    {
      idea: 'The fuse IS the timer: a spark runs along the chain fuse, and each length between two tubes takes about a second to burn, so the tubes fire in order, one beat apart.',
      visuals: [
        'a glowing spark crawling along the chain fuse',
        'burnt fuse darkening behind it',
        'tubes lighting up one at a time as the spark reaches each hole',
      ],
    },
    {
      idea: 'Each tube is a mortar: the flash lights the lift charge, the gas has nowhere to go but up, and it fires the shell out like a cannonball. The same flash lights the shell\'s time fuse.',
      visuals: [
        'lift charge flaring in the cut tube',
        'pressure pushing the shell up the bore',
        'the time fuse tip catching as the shell leaves',
        'shell leaving the muzzle with a flash', // smoke cut: soft sprites read as dark squares under GTAO
      ],
    },
    {
      idea: 'Two timers per shot: while the shell climbs and slows, its time fuse burns inward, and it reaches the burst charge near the top of the climb.',
      visuals: [
        'shell climbing and slowing on a faint spark trail',
        'the time fuse burning down into the shell',
      ],
    },
    {
      idea: 'The burst charge splits the shell and throws the stars outward already burning; each star\'s colour comes from metal salts in it.',
      visuals: [
        'shell splitting open',
        'coloured stars flying out in a sphere',
        'stars arcing down and burning out',
      ],
    },
    {
      idea: 'The whole box: one match, the fuse walks the grid, and thirty shells go up one beat apart until every tube is empty.',
      visuals: ['the box firing in sequence with bursts overhead, tubes emptying, then re-armed'],
    },
  ],
};
