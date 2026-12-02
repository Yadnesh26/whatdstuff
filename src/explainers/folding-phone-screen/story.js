// The story contract for folding-phone-screen, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources (full notes: research_notes/Apple foldable iPhone display tech/,
// report: reports/Apple foldable iPhone display tech.md):
//  - Apple Newsroom + tech specs, iPhone Duo (announced 2026-09-09): 7.6 in
//    inner / 5.4 in outer, 5.2 mm open, 11.3 mm closed, 254 g, grade 5
//    titanium; inner display of "10 ultrathin layers": nano-textured custom
//    polymer cover, high-strength glass ABOVE and BELOW the panel, custom
//    adhesives "that allow the layers to glide past one another like the
//    pages of a book", titanium plate at the bottom; hinge of "more than 100
//    components" that "supports the center of the display to hold it flat",
//    integrated magnet array for closure.
//  - The Elec (2026-09-02): first "dual UTG" foldable (thin glass above and
//    below the panel). The Elec (2026-04): Samsung Display panel, CoE
//    (polarizer-less). Kuo (2025-07): laser-drilled metal support plate.
//  - General mechanics: strain = distance from neutral plane / bend radius;
//    soft adhesives decouple layers into multiple neutral planes (3M OCA
//    whitepaper; USPTO 9051493); waterdrop vs U hinge (Samsung Flex Hinge;
//    patent background). Gizmodo review: "the hinge gears can be felt".
//  - HTX Studio crease measurement: 48 um new, 167 um after 3,000 folds.
//
// Disclosed inferences (Apple has not published them): the exact layer
// order beyond what Apple named, all thicknesses, the waterdrop pocket
// geometry, the gear-train layout, and the perforation of the titanium plate.
// The 1% vs 10% strain figure is an illustrative calculation (30 um glass,
// 0.3 mm stack, 1.5 mm bend radius), said as such in the copy.
export default {
  angle:
    'A folding screen does not bend as one sheet. It is about ten layers stacked like ' +
    'the pages of a book, and it survives because those layers are allowed to slide ' +
    'past each other. Glue them solid and the glass inside would snap on the first fold.',
  stat:
    'About ten times: glued solid, the glass would have to stretch roughly 10% to fold; ' +
    'free to slide, it stretches about 1%, which it can survive.',
  button: 'It folds like a book, not a board.',
  who:
    'Anyone who has seen a folding phone open and wondered how glass can bend in half ' +
    'two hundred thousand times without cracking.',
  beats: [
    {
      idea:
        'The finished thing: a titanium phone standing like a book, opening from closed to ' +
        'a flat 7.6-inch screen and folding shut again with no gap between the halves.',
      visuals: [
        'the complete, solid book-style foldable standing on its edge on the plinth',
        'the halves swinging from closed to fully flat and back',
        'the lit inner screen with its faint centre fold line',
      ],
    },
    {
      idea:
        'The screen is a stack: a matte polymer cover on top, thin glass, the OLED panel, ' +
        'more thin glass, and a titanium plate, held together by soft clear adhesive.',
      visuals: [
        'a magnified slab of the screen whose layers lift apart and settle back',
        'the OLED panel itself split into its own thin sublayers with lit red, green and blue pixels',
        'the clear adhesive films between the layers',
      ],
    },
    {
      idea:
        'Bend a stack and its outer layers must stretch. Glued solid, the glass would stretch ' +
        'about ten times further than it can survive. With slippery adhesive, each layer bends ' +
        'on its own and the ends fan out like the edge of a bent book.',
      visuals: [
        'the slab bending into a fold twice: once glued, once sliding',
        'glued: layer ends stay flush and the glass glows hot with strain',
        'sliding: layer ends stagger like book pages and the glass stays cool',
        'a readout flipping between roughly 10% and roughly 1% stretch',
      ],
    },
    {
      idea:
        'Strain also grows as the bend tightens, so the screen never folds sharp. Inside the ' +
        'hinge it curls into a teardrop-shaped loop in a pocket, while the two halves still ' +
        'close flat against each other.',
      visuals: [
        'a magnified cross-section through the hinge closing and opening',
        'the screen forming a teardrop loop inside the spine',
        'support plates tilting to make room, then lying flat under the screen when open',
        'the two halves meeting face to face with no gap',
      ],
    },
    {
      // Changed deliberately during the build: the hinge cross-section is a
      // slice a few millimetres either side of the spine, and Apple's closure
      // magnets sit in the free edges, outside that slice. Showing them in the
      // slice would misplace them, so the magnet visual was dropped.
      idea:
        'Gears inside the spine tie the halves together so they always move as mirror images, ' +
        'while arms from the gears slide in rails so each half can travel the curved path the ' +
        'screen needs.',
      visuals: [
        'meshed synchronising gears turning in opposite directions as the hinge moves',
        'arms from the gears riding in rails inside each half',
      ],
    },
    {
      idea:
        'The titanium plate under the panel is drilled with tiny holes across the fold so it ' +
        'can flex there while staying stiff everywhere else. The crease is never quite zero: ' +
        'it starts around 0.05 mm and deepens with use, and the matte cover helps hide it.',
      visuals: [
        'the titanium plate with a field of tiny holes across the fold zone only',
        'the plate flexing in the drilled zone while the solid parts stay flat',
        'a shallow crease dip at the centre of the screen with a depth readout',
      ],
    },
    {
      idea:
        'Back to the phone: every fold, ten layers slide like pages, the screen curls into a ' +
        'teardrop, and gears keep the halves in step.',
      visuals: ['the complete phone folding and unfolding, fast, free to orbit'],
    },
  ],
};
