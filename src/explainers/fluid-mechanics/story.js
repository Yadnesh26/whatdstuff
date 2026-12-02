// The story contract for fluid-mechanics, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources: Case Western physics demo "The Venturi Meter" (throat = fastest,
// lowest pressure); university hydraulics-bench Venturi labs (26 mm inlet,
// 16 mm throat, piezometer tappings along the meter, Q ≈ 0.34 L/s → throat
// ≈ 1.7 m/s; outlet head never fully recovers = friction loss); Altair
// training notes + Kyoto RIMS kokyuroku 1434 on Reynolds 1883 (dye streak
// straight at low speed, eddies fill the tube at high speed; ~2,000–2,300 is
// the conventional engineering threshold, not a sharp constant); Wikipedia
// "Hagen–Poiseuille equation" + NPTEL Module 5 (laminar profile parabolic,
// zero at the wall by no-slip, centreline = 2 × mean).
// Numbers used: area ratio (26/16)² = 2.64 → throat 2.64× inlet speed;
// v1 = 0.64, v2 = 1.7 m/s → Δh = (v2²−v1²)/2g ≈ 126 mm of water;
// Reynolds tube 25 mm bore, ν(water, 20 °C) = 1.0e-6 m²/s → Re 2,300 at
// ≈ 9 cm/s.
// Disclosed simplifications: tracer particles and dye are drawn larger than
// life; the Reynolds column is shortened; the pump/sump bench is the plinth.
export default {
  angle:
    'Squeeze a pipe and the water inside speeds up — and the faster it goes, the less it ' +
    'pushes on the walls. Five rules explain almost every pipe, tap and artery, and one clear ' +
    'pipe with six little columns of water, plus one tall glass tube, shows all of them.',
  stat:
    'In a 2.5 cm glass tube, water stops flowing smoothly and breaks into chaos at about ' +
    '9 cm per second, roughly a fifteenth of walking pace.',
  button: 'Speed is paid for in pressure.',
  who:
    'Someone who has put a thumb over a garden hose to make it spray further, and never ' +
    'asked why that works.',
  beats: [
    {
      idea:
        'The rig: water runs through a clear pipe that pinches to a narrow throat and widens ' +
        'again. Six thin glass columns stand on top of it, and the one over the throat is the lowest.',
      visuals: [
        'the complete flow rig on its bench: clear Venturi pipe, valves, a board of six piezometer columns, a tall glass Reynolds column beside it',
        'water running, the columns stepped down to the throat and partly back up',
      ],
    },
    {
      idea:
        'Still water first. Shut the outlet and every column climbs to the same height, wide pipe ' +
        'or narrow. Pressure in still water depends only on depth, and it presses in every direction.',
      visuals: [
        'outlet valve closed, tracer particles at rest',
        'all six columns settling to one level line',
        'pressure arrows on a small parcel of water, equal on every side',
      ],
    },
    {
      idea:
        'What goes in must come out. The throat has 2.64 times less area, so every drop has to ' +
        'cross it 2.64 times faster, or the water would pile up.',
      visuals: [
        'tracer particles racing through the throat and slowing again after it',
        'a dyed slug of water stretching long and thin through the throat, then short and fat again',
      ],
    },
    {
      idea:
        'Speed costs pressure (Bernoulli). Open the valve wider and the water in the throat speeds ' +
        'up while its column falls; at 1.7 m/s it sits about 13 cm below the inlet column.',
      visuals: [
        'flow ramping up and down: particles speeding up while the throat column drops',
        'the inlet column and the throat column, with the gap between them labelled',
        'the last column never climbing back to the first: the shortfall labelled as friction',
      ],
    },
    {
      idea:
        'Water sticks to the wall. A straight line of tiny bubbles released across the tube ' +
        'stretches into a curve: the middle runs twice the average speed, the water touching the ' +
        'glass does not move. That drag is the friction that kept the last column short.',
      // Changed after Phase 1 (deliberately): a dye line across a bore is not how
      // this is really visualised — the hydrogen-bubble wire is. The friction
      // shortfall moved to the Bernoulli beat, whose camera can actually see it.
      visuals: [
        'a thin wire across the Reynolds tube releasing straight lines of bubbles',
        'each line stretching into a parabola as it is carried down',
        'the bubbles at the wall staying put',
      ],
    },
    {
      idea:
        'Too fast and the order breaks. A thin dye thread runs dead straight at low speed; past ' +
        'about 2,300 on Reynolds’ number it wavers, then shatters into eddies across the tube.',
      visuals: [
        'a dye thread from a needle running straight down the glass tube',
        'flow rising: the thread wavering, then breaking into eddies that fill the tube',
        'flow falling again: the thread straightening',
      ],
    },
    {
      idea:
        'Run it: still water levels out, moving water trades pressure for speed, walls drag, and ' +
        'speed decides smooth or chaotic. Speed is paid for in pressure.',
      visuals: ['the whole rig running, columns stepped, dye thread live'],
    },
  ],
};
