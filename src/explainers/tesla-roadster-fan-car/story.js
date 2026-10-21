// The story contract for tesla-roadster-fan-car, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources (Oct 15 2026 McGregor/Waco reveal): Tesla posts + Musk on stage
// ("fan suction system ... can pull up to two g's"), Lars Moravy (10 cold-gas
// thrusters, 600 L compressed air), Tesla patent US 12,377,920 (sealed
// bounded region, deployable skirts, central fans, two modes). Fan count and
// suction pressure are NOT published: the four fans are read off reveal
// photos of the rear fascia, and the ~1/10 atm figure is a disclosed estimate.
export default {
  angle:
    'The new Roadster can hang upside down from a ceiling while barely moving. Wings cannot ' +
    'do that, because they need speed. Instead, fans pump the air out from under the floor and ' +
    'the atmosphere pins the car to whatever it is driving on.',
  stat:
    'Up to 2 g of suction at a standstill: the floor pulls the car onto the surface twice as ' +
    'hard as gravity pulls it off, so upside down it still has a full 1 g left for grip.',
  button: 'Wings need speed. Fans only need power.',
  who:
    'Anyone who saw a white Tesla drive up a curved ramp, hang upside down and fly off, and ' +
    'thought it had to be a trick.',
  beats: [
    {
      idea:
        'The finished car at the foot of the ramp: an angular, jet-inspired two-seater in white ' +
        'with gold-tinted glass, and a track that curls up and over until it is a ceiling.',
      visuals: [
        'the complete, solid Roadster: wedge body, hidden headlights, full-width tail light, gold glass, active rear wing',
        'the curved steel ramp rising from flat ground through vertical to fully inverted',
      ],
    },
    {
      idea:
        'Tyres only grip as hard as they are pressed into the surface. Upside down, gravity ' +
        'pulls the car away from the road, so grip is zero. A race car fixes this with wings, ' +
        'but wings need about 200 km/h before they match the car\'s weight.',
      visuals: [
        'the car hanging under the inverted section, side-on, with a weight arrow pointing away from the deck',
      ],
    },
    {
      idea:
        'Under the floor: fans that pull air out from beneath the car and blow it out the back, ' +
        'and skirts that drop to the road to seal the gap so outside air cannot rush back in.',
      visuals: [
        'the body ghosted to show the four fans in the rear fascia spinning',
        'air streaming in from under the car, through the fans, out the rear vents',
        'skirts lowering until they brush the surface around the floor edge',
      ],
    },
    {
      idea:
        'Seen from below, the skirts box in about two by two metres of floor. Inside it the air ' +
        'is thin; the only air that gets in squeezes under the skirt edges, drifts across the ' +
        'floor and dives into the inlet slot that feeds the fans.',
      visuals: [
        'the car on the vertical wall, its floor seen face-on through a see-through stretch of deck (tower hidden)',
        'the sealed box tinted blue, framed by the four skirts',
        'smoke streamlines entering under every skirt edge and converging on the inlet slot',
        'exhaust streamlines leaving the four fans at the tail',
      ],
    },
    {
      idea:
        'With the air pumped out, the pressure under the car drops by roughly a tenth of an ' +
        'atmosphere. The full atmosphere still presses on the roof and body, and over the area ' +
        'of a car floor that difference is several tonnes of push.',
      visuals: [
        'the car parked on the vertical wall of the ramp, seen side-on',
        'the sealed gap between floor and deck coloured blue for low pressure',
        'smoke streamlines of outside air (warm, full pressure) wrapping round the nose, side and tail and forced in under the skirts',
        'one net suction arrow twice the length of the weight arrow',
      ],
    },
    {
      idea:
        'That is why it can climb the ramp slowly. As the track turns over, the weight arrow ' +
        'swings from pressing the car in to pulling it off, but the suction arrow always points ' +
        'into the track and always wins.',
      visuals: [
        'the car driving up the curve from flat to fully inverted and back down',
        'suction arrow fixed to the car, weight arrow always pointing down at the ground',
      ],
    },
    {
      idea:
        'A full seal only works on smooth ground. The system has two modes: at low speed every ' +
        'skirt is down for maximum suction; at speed the front and rear open to let air through ' +
        'and the side skirts keep the floor working.',
      visuals: [
        'front and rear skirts lifting while the side skirts stay down',
        'air now flowing through the opened passages under the floor',
      ],
    },
    {
      idea:
        'The demo: up the ramp, hang upside down, then let go. Ten cold-gas thrusters fed by ' +
        '600 litres of compressed air flip it upright in mid-air and soften the landing.',
      visuals: [
        'the full run: drive up, hang inverted, drop, thruster jets firing, flip, land',
        'the thruster ports at the corners, front fenders and rear',
      ],
    },
  ],
};
