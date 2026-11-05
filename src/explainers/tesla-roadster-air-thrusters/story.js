// The story contract for tesla-roadster-air-thrusters, written BEFORE the model.
// Every `visuals` entry is a promise the procedural model must keep.
//
// Sources (Oct 15 2026 reveal + interviews): Lars Moravy on the livestream (10
// thrusters, 600 L, "compressed air", rechargeable) and to Hagerty/Top Gear
// (nitrogen, filled from a high-pressure supply, 2–7 h today, goal ~30 min,
// "about five seconds" of thrust, "we didn't want to put an actual afterburner
// on the car and burn fuel"); Tesla via press: >80 kN from the four rear
// nozzles, exhaust faster than sound; Drive Tesla/The Verge: two COPVs,
// ~250 kg of gas; a Tesla interior photo reads "Thruster · 5,500 PSI"
// (~380 bar). Musk 2018: an electric pump refilling the COPV from outside air.
// Trims: Thrust = 4 rear nozzles + 200 L; Rocket = 10 nozzles + 600 L.
//
// Our own physics (disclosed as estimates): ideal exhaust ≈ 690 m/s from
// 380 bar at room temperature (≈ 2× the speed of sound); 80 kN therefore burns
// ~115 kg/s; holding a ~2 t car up needs ~20 kN ≈ 30 kg/s; squeezing 250 kg of
// air to 380 bar takes at least ~35 kWh (isothermal minimum).
export default {
  angle:
    'The flying Roadster burns nothing. Its rocket is a bottle of squeezed air: all the energy ' +
    'went in when the air was pumped into the tank, and the nozzles give it back as a ' +
    'supersonic, freezing-cold jet.',
  stat:
    'About 250 kg of air squeezed to roughly 380 atmospheres, and it is gone in around five ' +
    'seconds of thrust.',
  button: 'No fuel. Just air, squeezed very hard.',
  who:
    'Anyone who watched the Roadster flip in mid-air and wondered how a car with no fuel tank ' +
    'flies at all.',
  beats: [
    {
      idea:
        'The finished car in mid-air above the landing pad, thrusters firing, white plumes ' +
        'pouring out. Nothing is burning: no flame anywhere.',
      visuals: [
        'the complete, solid Roadster hovering just above a pad, white cold-gas plumes from its nozzles',
        'no flame or glow in any plume',
      ],
    },
    {
      idea:
        'Inside: where a passenger would sit are carbon-wrapped pressure tanks (COPVs), 600 ' +
        'litres in all, holding about 250 kg of air at around 380 atmospheres.',
      visuals: [
        'the body ghosted to show the two COPV tanks behind and beside the seat',
        'a cutaway of one tank: carbon wrap over a thin liner, gauge reading 5,500 psi',
        'air molecules packed densely inside the tank vs sparse outside',
      ],
    },
    {
      idea:
        'The energy is put in by a compressor squeezing outside air into the tank. Today that ' +
        'happens at a high-pressure filling station over hours; Musk has said an onboard ' +
        'electric pump could refill it from the air around the car.',
      visuals: [
        'a compressor drawing in outside air and pushing it into the tank, molecules crowding in',
        'the tank pressure gauge climbing',
      ],
    },
    {
      idea:
        'Open the valve and the gas rushes into a nozzle that narrows to a throat, where it hits ' +
        'the speed of sound, then flares out so it can go faster still: about twice the speed ' +
        'of sound by the exit.',
      visuals: [
        'a sectioned converging-diverging nozzle with streamlines',
        'speed colour along the nozzle: slow in the chamber, sonic at the throat, supersonic at the exit',
      ],
    },
    {
      idea:
        'Throwing that much gas backwards that fast pushes the car forwards: the four rear ' +
        'nozzles together make over 80 kN, Tesla says, which is the weight of about eight tonnes.',
      visuals: [
        'the four rear nozzles firing, a thrust arrow on the car opposite the jets',
      ],
    },
    {
      idea:
        'As the gas expands it gets extremely cold, cold enough to freeze the moisture in the ' +
        'surrounding air. That white cloud is fog and frost, not smoke. That is why it is ' +
        'called a cold-gas thruster.',
      visuals: [
        'a plume going from clear at the nozzle to white fog downstream',
        'temperature colour falling along the jet',
      ],
    },
    {
      idea:
        'Ten nozzles steer it: four big ones at the rear push, four at the corners lift and ' +
        'roll it, and two at the front swing the nose. Firing different groups flips the car ' +
        'in mid-air.',
      visuals: [
        'the ten nozzle positions on the car, each group highlighted as it fires',
        'the car rolling through a flip as corner nozzles fire on one side',
      ],
    },
    {
      idea:
        'The catch is the budget. Holding the car up takes roughly 30 kg of air every second, ' +
        'so a full tank is gone in seconds. It is a stunt and a launch boost, then back to the ' +
        'battery and a refill.',
      visuals: [
        'the tank gauge dropping as the car lifts, flips and lands',
        'a timer counting the seconds of thrust',
      ],
    },
  ],
};
