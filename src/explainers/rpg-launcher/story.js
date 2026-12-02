// Phase 0 artifact: written BEFORE the model. Pure data, never bundled.
//
// SCOPE NOTE: conceptual physics only, at the level of an encyclopedia or a
// museum cutaway. No build, modification, handling or tactical detail
// anywhere (model, copy, narration, post copy). No explosive names, fills,
// masses or liner geometry; the warhead beat teaches the textbook
// shaped-charge principle (Munroe effect) and nothing more. The launcher is a
// GENERIC RPG-7-pattern tube with a PG-7V-pattern HEAT round.
//
// SOURCES (research pass):
//  - Wikipedia "RPG-7": steel tube 40 mm bore, 950 mm long, ~6.3 kg (7 kg
//    with the 2.7x PGO-7 optical sight, iron sights as backup); wooden heat
//    guard round the middle; flared rear. Round = booster section + warhead
//    and sustainer section, assembled before loading. The booster is a small
//    powder charge that pushes the grenade out of the tube at ~115 m/s; the
//    sustainer rocket ignites ~10-11 m out (so its blast never reaches the
//    gunner) and accelerates it to ~295 m/s. Large fins on the stabiliser
//    unfold after launch; a small rear tail set induces a slow spin.
//    Crosswind pushes the fins, so the round turns INTO the wind while the
//    motor burns. Fuze limits the flight to ~920 m (~4.5 s) before
//    self-destruct. Warhead diameter 85 mm on the PG-7V (vs the 40 mm tube:
//    an over-calibre round). Penetration of the family 300-600 mm of steel.
//  - Sustainer exhaust leaves through a ring of angled nozzles at the FRONT
//    of the motor, just behind the warhead (hollow-core motor), not at the
//    tail.
//  - Recoilless principle: the tube is open at both ends; booster gas
//    leaving the rear balances the grenade's forward momentum, so there is
//    no recoil and a dangerous backblast zone behind the gunner instead.
//  - Fuze: point-initiating, base-detonating. A crystal in the nose makes a
//    voltage when crushed; it runs back to the BASE of the charge, so the
//    cone is squeezed from behind.
//  - Wikipedia "Shaped charge": the conical metal liner collapses on its axis
//    into a thin jet whose tip moves ~7-10 km/s; it penetrates by sheer
//    pressure (the steel flows like a fluid), NOT by melting. Being a
//    chemical-energy effect, it works the same at any impact speed.
export default {
  angle:
    'An RPG is two launches in one. A small charge throws the grenade out of the tube like a cannon shell, and the rocket only lights about 11 metres later, ' +
    'once it can no longer burn the person holding it. And the warhead does not melt through armour: it squeezes a copper cone into a jet faster than any bullet.',

  stat: 'The grenade leaves the tube at 115 m/s; its copper jet moves at about 8 km/s, roughly seventy times faster.',

  button: 'Thrown first, rocket second, copper last.',

  who: 'Anyone who has seen an RPG in a film and assumed it is a rocket in a pipe that burns its way through a tank.',

  beats: [
    {
      idea: 'An RPG launcher is a plain steel pipe, open at both ends, with grips, a sight and a wooden guard round its middle. The bulbous grenade is too fat to fit inside it.',
      visuals: [
        'the complete launcher, loaded, solid',
        'tube, wooden heat guard, pistol grip + trigger, front grip, optical sight, flared rear end, warhead sticking out of the muzzle all readable',
      ],
    },
    {
      idea: 'The tube is only 40 mm across but the warhead is 85 mm, so only the tail goes in. The round is two pieces screwed together: a warhead-and-rocket half and a booster charge.',
      visuals: [
        'the round sliding out of the muzzle and back in (load loop), tube ghosted',
        'the booster section separating from the rest and screwing back on',
        'warhead, rocket motor, folded fins, booster all labelled',
        'the 40 mm vs 85 mm diameter contrast',
      ],
    },
    {
      idea: 'Pull the trigger and a spring hammer fires the booster. Its gas pushes the grenade forward and blasts out of the open back just as hard, so the launcher does not kick: there is no recoil, just a cone of fire behind the gunner.',
      visuals: [
        'hammer snapping forward inside the grip housing',
        'booster gas filling the tube',
        'equal forward/backward momentum arrows',
        'backblast cone out of the flared rear',
        'grenade leaving the muzzle, 115 m/s readout',
      ],
    },
    {
      idea: 'Out of the tube, the fins spring open and the small tail vanes start it turning slowly. About 11 metres out the rocket motor lights, through a ring of angled nozzles just behind the warhead, and pushes it to about 295 m/s.',
      visuals: [
        'grenade in flight along a compressed distance track with a 0 m and 11 m marker',
        'large fins snapping open, tail spinning',
        'ring of angled nozzle jets lighting just behind the warhead',
        'speed readout climbing 115 to 295 m/s',
      ],
    },
    {
      idea: 'When the nose hits, a crystal crushed in the tip makes a pulse of electricity that runs back to the base. The charge goes off from behind and squeezes the copper cone inside into a thin jet moving about 8 km/s. It does not melt the steel; the pressure is so great that the steel flows out of its way like a liquid.',
      visuals: [
        'cut-away warhead meeting a steel plate',
        'pulse travelling from the nose tip back along the warhead to the base',
        'copper cone collapsing into a stretching jet',
        'jet pushing a narrow hole through the plate',
        '8 km/s readout',
      ],
    },
    {
      idea: 'Put together: a recoilless pipe that throws, a rocket that waits, and a cone of copper that does the real work.',
      visuals: ['the solid launcher firing again, free orbit'],
    },
  ],
};
