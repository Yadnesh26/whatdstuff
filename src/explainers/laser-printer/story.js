// Phase 0 artifact: written BEFORE the model. Pure data, never bundled.
//
// SOURCES (research pass): Wikipedia "Laser printing" (charge roller/corona
// gives the organic-photoconductor drum a uniform NEGATIVE charge; an infrared
// AlGaAs laser is swept by a rotating polygon mirror through lenses onto the
// drum; lit areas lose their charge — discharged-area development; negatively
// charged plastic toner metered by a doctor blade onto the developer roll
// sticks to the discharged areas; a positively charged transfer roller behind
// the paper pulls it off; a hot roller + rubber pressure roller fuse it; a
// soft blade scrapes leftover toner into a waste bin; then the drum is
// recharged). Open Textbook BC "6.4 Electrophotographic Process" (drum charged
// to several hundred volts, typically -600 to -900 V depending on model;
// fuser rollers about 200 C). Laser Focus / polygon-scanner patents (printer
// polygon mirrors spin in excess of 20,000 rpm). castleink / ceedo explainers
// (fuser 180-220 C, toner = finely ground plastic resin + pigment).
//
// Layout follows a compact desktop mono printer (Brother HL-L23xx class,
// 356 x 360 x 183 mm; ours is 220 mm tall to fit the laser unit under a
// recessed output tray): front-loading tray, paper U-turns up at the front,
// runs back under a front-loading drum/toner cartridge, through the fuser at
// the back, U-turns up again and exits face-down onto the top tray.
export default {
  angle:
    'A laser printer has no ink. It draws your page in static electricity on a spinning drum, ' +
    'dusts that invisible picture with plastic powder, then irons the powder into the paper.',
  stat: 'The fuser runs at about 200 °C, which is why every page comes out warm.',
  button: 'No ink. Just static, light, and a hot iron.',
  who:
    'Anyone who has pulled a warm page off the office printer and wondered why it is warm and ' +
    'why the black is slightly shiny.',
  beats: [
    {
      idea: 'A desktop laser printer, sealed, pushing a page out onto its top tray.',
      visuals: [
        'the complete closed printer on the plinth: tray, front cover, control panel',
        'a sheet sliding out of the exit slot onto the output tray, face down',
      ],
    },
    {
      idea:
        'Inside, the paper makes an S: up from the tray, back under a drum, through a hot fuser, ' +
        'up again and out the top. Everything happens on the way past the drum and the fuser.',
      visuals: [
        'the side and top of the case removed, the full paper path visible end-on',
        'laser scanner on top, toner cartridge with the drum, fuser at the back, tray at the bottom',
        'sheets moving through the whole path at once',
      ],
    },
    {
      idea:
        'A rubber charge roller rolls a uniform negative charge onto the drum, a tube coated in a ' +
        'material that holds charge in the dark and leaks it where light hits.',
      visuals: [
        'a section slice of the cartridge, enlarged: drum, charge roller',
        'charge drawn as a blue glow starting exactly where the charge roller touches the drum',
      ],
    },
    {
      idea:
        'A laser diode fires at a six-sided mirror spinning over 20,000 rpm. Each face sweeps the ' +
        'beam across the drum once, drawing one thin line of the page.',
      visuals: [
        'the laser scanner from above, lid off: diode, spinning polygon mirror, long lens, fold mirror',
        'the beam fanning out from the mirror and sweeping across the full width of the drum',
      ],
    },
    {
      idea:
        'Where the laser lands, the drum leaks its charge away. The page now exists as a picture ' +
        'made of missing charge. You cannot see it.',
      visuals: [
        'the beam line on the drum in the enlarged slice',
        'the blue charge glow with the letters and dots of the page cut out of it after the beam line',
        'the same drum in normal colours shows nothing',
      ],
    },
    {
      idea:
        'Toner is plastic powder, charged negative. A developer roller brings it to the drum, and it ' +
        'jumps only onto the spots the laser drained. The invisible picture turns black.',
      visuals: [
        'toner hopper cut open with an agitator paddle stirring the powder',
        'developer roller carrying a thin toner layer metered by a blade',
        'black letters appearing on the drum right after the developer roller',
      ],
    },
    {
      idea:
        'The paper slides under the drum over a positively charged transfer roller, which pulls the ' +
        'toner down onto the paper. A blade scrapes the drum clean for the next turn.',
      visuals: [
        'paper running through the drum/transfer-roller nip, blank before, printed after',
        'the transfer roller marked positive',
        'the cleaning blade wiping faint leftover toner into the waste bin',
      ],
    },
    {
      idea:
        'The toner is only sitting on the paper. The fuser squeezes it between a roller heated to ' +
        'about 200 °C and a rubber pressure roller, melting the plastic into the fibres.',
      visuals: [
        'heat roller with a glowing halogen lamp inside, pressure roller below',
        'loose grainy toner going in, glossy solid black coming out',
      ],
    },
    {
      idea: 'Back together and printing. No ink. Just static, light, and a hot iron.',
      visuals: ['the complete printer printing, free to orbit'],
    },
  ],
};
