// Phase 0 artifact: written BEFORE the model. Pure data, never bundled.
//
// SCOPE NOTE: conceptual physics only, at the level of an encyclopedia, a
// hunting-optics catalogue or a manufacturer's cutaway. No build, modification
// or tactical detail anywhere (model, copy, narration, post copy). The rifle
// is a GENERIC precision bolt-action in .308 Winchester, not a named product.
//
// SOURCES (research pass):
//  - Wikipedia "Telescopic sight": objective -> erector relay -> eyepiece; the
//    reticle sits in the first focal plane (between objective and erector) or
//    the second (between erector and eyepiece); an FFP reticle grows and
//    shrinks with the image, an SFP reticle does not; zoom = a mechanism that
//    moves the erector lenses; "5-25x56" notation; exit pupil = objective
//    diameter / magnification; eye relief 25 to 100+ mm and "scope bite";
//    parallax = image and reticle not in the same plane; turret clicks of
//    0.1 mil (1 cm at 100 m) or 1/4 MOA; 1 mil = 1 m at 1000 m.
//  - Wikipedia "Sniper rifle": bolt actions are most common (fewer moving
//    parts, consistent lock-up); heavy free-floated barrel touching the rifle
//    only at the receiver; barrels 610 mm+; 7.62x51 / .308 effective to about
//    800-1000 m, .338 Lapua Magnum 1200-1500 m, .50 BMG 1500-2000 m;
//    magnification >4x up to 40x with 40-50 mm objectives; military rifles
//    about 1 MOA.
//  - Wikipedia "Muzzle brake": diverting gas sideways/rearward cuts measured
//    recoil by roughly 10-50%. Forum momentum budgets put the propellant gas
//    at about a third of recoil impulse.
//  - Own point-mass solver (G7 drag, ICAO sea-level air) for .308 Win 175 gr
//    (G7 BC 0.243) at 790 m/s, scope 60 mm over the bore, 100 m zero (the
//    25 m table lives in model.js):
//      300 m: 0.42 s, 643 m/s, -0.44 m (1.5 mil)
//      500 m: 0.76 s, 550 m/s, -1.85 m (3.7 mil)
//     1000 m: 1.92 s, 334 m/s, -12.5 m (12.5 mil = 125 clicks of 0.1 mil)
//     4 m/s full-value crosswind: 0.5 m drift at 500 m, 2.6 m at 1000 m.
//    The bore points ~4.9 MOA above the line of sight, so the bullet climbs
//    to meet it at the 100 m zero and falls away after.
//  - Spin: a 1-in-10 inch (254 mm) twist at 790 m/s = ~3,100 rev/s.
//  - Recoil budget (own arithmetic): 11.3 g bullet x 790 m/s + ~2.9 g gas x
//    ~1,200 m/s = ~12.4 kg m/s. A 6.5 kg rifle moves back at ~1.9 m/s, ~12 J
//    free recoil; the gas is ~28% of it.
export default {
  angle:
    'A sniper scope is not a magnifying glass, it is a ruler. Over a kilometre the bullet falls about 12.5 metres and drifts metres in the wind, ' +
    'so the shooter never aims at the target: they measure the distance in the reticle and dial the crosshair up and upwind, one centimetre-per-hundred-metres click at a time.',

  stat: 'At 1,000 metres a .308 bullet is in the air for almost two seconds and falls about 12.5 metres: 125 clicks of the elevation turret.',

  button: 'Aim high, aim upwind, then hold still.',

  who: 'Anyone who has seen a film sniper put the crosshair on a target a kilometre away and pull the trigger, and never wondered why real ones spend so long turning knobs.',

  beats: [
    {
      idea: 'A precision rifle is a long heavy barrel, a hand-worked bolt and a telescope, all built to do the same thing exactly the same way every shot.',
      visuals: ['the complete rifle on its bipod, solid', 'scope, bolt handle, heavy barrel, muzzle brake, magazine, bipod all readable'],
    },
    {
      idea: 'The bolt is a hand-cranked lock: lift, pull, push, turn down. Lugs rotate into the receiver and hold the cartridge rigidly the same way every time; nothing moves while the bullet is in the barrel.',
      visuals: ['receiver ghosted', 'bolt lifting and rotating, lugs turning out of their recesses', 'spent case pulled out and flicked clear', 'fresh round stripped from the magazine and chambered', 'striker cocked as the bolt lifts'],
    },
    {
      idea: 'The trigger frees a spring-loaded striker; burning powder drives the bullet down a rifled barrel that spins it about 3,000 times a second and sends it out at 790 m/s, over twice the speed of sound. The barrel floats free of the stock so nothing presses on it.',
      visuals: ['striker snapping forward', 'bullet spinning down a cut-away barrel', 'velocity readout', 'a visible gap between barrel and fore-end'],
    },
    {
      idea: 'The scope is a telescope in a tube: the objective lens makes a small upside-down image, the erector lenses flip it upright, and the eyepiece magnifies it for your eye. The crosshair is a fine pattern sitting exactly where that first image forms.',
      visuals: ['scope cut open along its length', 'light rays crossing into an inverted image at the first focal plane', 'erector group re-inverting them', 'eyepiece', 'the reticle sitting in the first image plane'],
    },
    {
      idea: 'Turning the zoom ring rotates a cam tube that slides the erector lenses apart or together. More zoom means a narrower view and a dimmer, smaller exit pupil; in a first-focal-plane scope the reticle grows with the image, so its marks always measure true.',
      // built as: rays are NOT drawn here (they are only traced at the one
      // solved 17.3x configuration in the optics beat); the exit pupil is
      // shown as the beam leaving the eyepiece, narrowing with zoom.
      visuals: ['zoom ring turning', 'erector lenses sliding inside the cut-away', 'sight-picture inset zooming from 5x to 25x with the reticle scaling with the target', 'exit-pupil beam narrowing'],
    },
    {
      idea: 'The turrets are screws that push the erector tube against a spring. Each click tilts it a hair, and through the eyepiece the crosshair stays centred while the world slides under it: 0.1 mil, one centimetre at 100 metres.',
      visuals: ['elevation turret clicking', 'erector tube tilting against its spring inside the cut-away', 'sight-picture inset: the target sliding relative to the crosshair', 'click counter'],
    },
    {
      idea: 'Gravity starts pulling the instant the bullet leaves the barrel. The barrel is tipped slightly up, so the bullet climbs through the line of sight and falls back across it; by 1,000 m it has slowed to near the speed of sound, been flying for almost two seconds and fallen 12.5 m, and a light breeze has pushed it 2.6 m sideways.',
      // built as: a compressed range (heights/drift stretched ~19x), a mini
      // rifle that tips up when dialled, two real-time shots (straight at the
      // target: 12.5 m low; dialled up and upwind: onto it). Readouts at the
      // 100 m zero, 500 m and 1000 m (300 m dropped: one label too many).
      visuals: ['a compressed-scale range: rifle, line of sight, curving trajectory', 'distance markers with drop readouts at 100, 500 and 1000 m and a live time readout', 'the wind pushing the path sideways', 'speed readout falling from 790 to 334 m/s'],
    },
    {
      idea: 'Recoil is momentum: the bullet and the gas behind it go forward, so the rifle goes back. The muzzle brake throws part of that gas sideways and back to pull the barrel forward; the rifle\'s weight and bipod soak up the rest, and the scope sits a hand-width from the eye so it never hits it.',
      visuals: ['bullet and gas arrows forward, rifle arrow back', 'brake ports venting gas jets sideways', 'the rifle sliding back on its bipod and settling', 'eye-relief gap marked behind the eyepiece'],
    },
    {
      idea: 'Put together: a bolt that locks the same way every time, a barrel nothing touches, and a telescope that is really a measuring instrument.',
      visuals: ['the solid rifle firing and cycling again, free orbit'],
    },
  ],
};
