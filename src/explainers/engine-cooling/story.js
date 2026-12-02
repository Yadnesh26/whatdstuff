// The story contract — written BEFORE the model (add-explainer Phase 0).
// Pure data, never bundled. The union of every beat's `visuals` is the
// model's requirement list.
//
// Sources: Wikipedia "Wax thermostatic element" (wax opening range 70–90 °C,
// solid→liquid expansion drives a pin against a return spring, small bleed
// hole + bypass keeps flow past the pellet while shut, normally sits about
// half open); Wikipedia "Internal combustion engine cooling" (combustion runs
// hotter than the melting point of the engine's materials; compromise wall
// temperature ~90 °C, oil viscosity tuned for it; pressurised + antifreeze
// mix lets coolant exceed 100 °C; electric fans run independently of the
// engine); Haynes / Speedway Motors / Grassroots Motorsports cooling guides
// (cap holds ~14–16 psi ≈ 1 – 1.1 bar; ~3 °F of boiling point per psi; a
// 50/50 mix under a 15 psi cap boils above ~265 °F ≈ 130 °C; expansion and
// vacuum valves; thermostat fully open ~11 °C above its rating); SAE
// 2021-36-0025 gasoline heat balance (~27 % to the shaft, ~16 % to the
// cooling system, ~29 % to exhaust) with other sources putting coolant at up
// to ~30 % — i.e. the same order as the work that reaches the wheels.
//
// Physics used in the copy:
//   aluminium melts at 660 °C; burning mixture peaks around 2,000 °C+
//   thermostat starts to open near 90 °C (rated 82–92 °C in most cars)
//   cap ≈ 1.1 bar over atmosphere → 50/50 coolant boils near 125–130 °C
//   coolant heat ≈ the same order as shaft work (16–30 % vs ~27 %)
export default {
  angle:
    "The cooling system's job is not to make the engine cold. It holds the engine HOT, near 90 °C, and the part in charge is a lump of wax that won't let any coolant reach the radiator until the engine gets there.",
  stat:
    'The fuel burns at about 2,000 °C, three times the melting point of the aluminium head around it, and the coolant holds that metal near 90 °C.',
  button: 'Not cold. Held at ninety, by wax.',
  who:
    'Anyone who has watched the temperature needle climb to the middle and stop, or felt the heater blow cold for the first few minutes of a winter drive.',
  beats: [
    {
      idea: 'From outside: an engine, a radiator in front of it, rubber hoses between them. Inside the cylinders, fuel burns hotter than the engine can survive.',
      visuals: [
        'complete inline-four engine, opaque, on the plinth, idling (pulleys turning)',
        'radiator standing in front with its cooling fan behind it',
        'upper and lower hoses joining engine and radiator',
        'translucent expansion tank with its cap',
      ],
    },
    {
      idea: 'The block and head are hollow: coolant flows through jackets wrapped round every cylinder and carries the heat out.',
      visuals: [
        'window cut into the side of block and head',
        'four cylinder walls standing in a jacket of coolant',
        'cylinders warming in firing order',
        'coolant packets entering cool at the front, warming as they pass the cylinders, rising into the head',
      ],
    },
    {
      idea: 'A belt from the crankshaft spins the water pump; its impeller flings coolant outward into the block.',
      visuals: [
        'drive belt over crank, pump and alternator pulleys',
        'pump housing cut open, curved impeller vanes spinning',
        'coolant entering the centre of the impeller and leaving at the rim',
      ],
    },
    {
      idea: 'On a cold start the thermostat stays shut: coolant loops back through a bypass and the radiator gets nothing, so the engine warms fast.',
      visuals: [
        'thermostat valve visibly closed',
        'packets circling engine → bypass hose → pump only',
        'radiator and its hoses with no flow',
      ],
    },
    {
      idea: 'Near 90 °C the wax inside the thermostat melts and swells, pushing the valve open against its spring.',
      visuals: [
        'thermostat cut in half: copper pellet with wax inside',
        'wax changes from solid white to molten amber as it heats',
        'valve lifts off its seat, spring compresses, flow passes',
        'the valve closing partly again as cooled coolant arrives (it hunts)',
      ],
    },
    {
      idea: 'Hot coolant spreads through dozens of flat tubes; air through the fins carries the heat away, and the fan pulls air when the car is standing still.',
      visuals: [
        'packets entering the hot side tank, crossing the core in many tubes, leaving the far tank cooler',
        'air streaming through the core and warming as it passes',
        'electric fan spinning behind the core',
      ],
    },
    {
      idea: 'A spring-loaded cap holds the system at about 1.1 bar, so the coolant runs past 100 °C without boiling; the expansion tank takes the swell.',
      visuals: [
        'expansion tank with coolant level rising as it heats',
        'cap cut open: main spring valve lifting to vent at its limit',
        'level falling as it cools, the small vacuum valve opening',
      ],
    },
    {
      idea: "The cabin heater is the same loop: a little radiator behind the dashboard and a blower — your car's heat is the engine's leftover heat.",
      visuals: [
        'heater core with hot packets passing through',
        'blower wheel spinning, warm air leaving toward the cabin',
      ],
    },
    {
      idea: 'All of it together: held at ninety.',
      visuals: ['complete assembly re-solidified, running, free orbit'],
    },
  ],
};
