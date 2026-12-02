// Phase 0 artifact: written BEFORE the model. Pure data, never bundled.
//
// SCOPE NOTE: mechanism only, at the level of an encyclopedia or a museum
// cutaway. No filler names, masses, compositions, construction, modification,
// handling or tactical detail anywhere (model, copy, narration, post copy).
// The filler is "the explosive charge" and nothing more. The grenade is a
// GENERIC M67-pattern smooth-steel-sphere fragmentation grenade with an
// M213-pattern pyrotechnic delay fuze.
//
// SOURCES (research pass):
//  - Wikipedia "M67 grenade" + FAS DOD-101: steel sphere ~64 mm across,
//    ~90 mm tall with the fuze, ~400 g. Conventional striker fuze with a
//    percussion primer; a powder-train delay burns 4-5 s to the detonator.
//    The delay starts when the safety LEVER is released, not when the pin is
//    pulled. Extra safety clip over the lever (the M33 lacked it).
//  - Wikipedia "Mk 2 grenade": the "pineapple" grooves were believed to aid
//    fragmentation but did not do so usefully; Mills' notes say the outside
//    grooves were for grip. Later US grenades (M26, M67) are smooth outside.
//  - Fuze anatomy (standard US fuze diagrams): fuze body screwed into the
//    neck; striker hinged on a pin, wound by a torsion spring and held cocked
//    by the lever; on release the striker swings ~180 deg, throwing the lever
//    clear, and hits the primer; primer -> delay column -> detonator, which
//    hangs down inside the charge.
export default {
  angle:
    'Pulling the pin does not start a grenade. The pin only locks a lever, and the lever holds back a spring-loaded hammer. ' +
    'The clock starts the moment the lever is let go, and the clock is just a short column of powder burning toward the charge.',

  stat: 'About 4 to 5 seconds: the time a thin column of powder takes to burn from the primer down to the detonator.',

  button: 'The pin is the lock. The lever is the clock.',

  who: 'Anyone who has watched a film hero pull a pin with their teeth and count, and assumed the pin is the trigger.',

  beats: [
    {
      idea: 'A fragmentation grenade is a smooth steel ball about 64 mm across with a fuze screwed into its top: a curved lever down one side, a ring and pin through it, and a small safety clip.',
      visuals: [
        'the complete grenade, sealed, solid, on the plinth',
        'steel body, fuze head, safety lever, pull ring + pin, safety clip all readable',
      ],
    },
    {
      idea: 'The pin is only a lock. It runs through the lever and the fuze body; pull it while the lever is held down and nothing moves.',
      visuals: [
        'the pull ring and pin sliding out of the fuze and back in (loop)',
        'an accent "grip" pressure arrow holding the lever closed',
        'the lever staying put the whole time',
      ],
    },
    {
      idea: 'Inside the fuze, a hinged hammer called the striker is wound by a spring and held back only by the lever. Let go and the spring whips the striker round, flinging the lever off, and it hits a primer, the "ping" you hear.',
      visuals: [
        'cut-away fuze (front half of body and fuze removed)',
        'striker cocked under the lever, coil spring on its hinge, primer below',
        'lever lifting away, striker swinging round its hinge into the primer',
        'a small primer flash',
      ],
    },
    {
      idea: 'The primer does not set off the charge. It lights a short column of slow-burning powder, and that column is the timer: about 4 to 5 seconds of burning down to the detonator.',
      visuals: [
        'the delay column inside the fuze, a glowing burn front creeping down it',
        'seconds readout counting 0 to ~4.5 s',
        'the detonator tube hanging into the charge, waiting at the bottom',
      ],
    },
    {
      idea: 'The detonator fires the charge, and the steel body itself becomes the fragments. The old "pineapple" grooves did not shape them, so modern grenades are smooth balls.',
      visuals: [
        'detonator flash at the bottom of the column',
        'the steel shell breaking into many pieces flying outward',
        // changed in build: a SOLID prop on its own plinth (metal cannot ghost here)
        'a ribbed pineapple-style body on its own plinth beside it for the comparison',
      ],
    },
    {
      idea: 'Put together: a pin that locks, a lever that holds a hammer, a powder fuse that counts.',
      // changed in build: solid finale, so the striker is only glimpsed as it flips out the top
    visuals: ['the solid grenade, clip off, pin out, lever flipping off, free orbit'],
    },
  ],
};
