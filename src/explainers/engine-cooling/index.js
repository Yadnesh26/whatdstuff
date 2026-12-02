import { defineExplainer } from '../../framework/index.js';
import { win, TAU } from '../../framework/motion.js';
import meta from './meta.js';
import { buildEngineCooling } from './model.js';

// Zoom-in / reveal: the sealed engine + radiator rig, a window into the water
// jackets, the belt-driven pump, the cold-start bypass, the wax thermostat,
// the radiator, the pressure cap, the heater core — then re-solidify for a
// free-orbit finale.
//
// Seamless loops: crank turns per lap are multiples of 4 (pump x1.25,
// alternator x2, firing every 2 turns); fan/blower/air/flow advance whole
// cycles; every duty curve is a difference of smoothstep windows that reads
// the same at u = 0 and u = 1. Key events are placed on the 30 % / 60 %
// capture instants.

// Pin ALL scene state on entering a step — reveal, labels AND every pose
// scalar including the yaw — so either scroll direction lands the same frame.
const BASE = {
  reveal: 1,
  spin: 0,
  crank: 0,
  fan: 0,
  blower: 0,
  flow: 0,
  air: 0,
  airOn: 0,
  temp: 1,
  fire: 1,
  open: 0.5,
  melt: 0.7,
  run: 1,
  bypass: 0.35,
  rad: 1,
  heat: 0,
  heatAir: 0,
  ghostTanks: 0,
  level: 0.6,
  press: 0,
  vac: 0,
  pscale: 1,
};
const pin =
  ({ labels = false, ...over }) =>
  ({ handles }) => {
    handles.set({ ...BASE, ...over });
    handles.setLabels(labels);
  };

// One LOCAL tween state per step timeline driving one linear lap.
const lap =
  (duration, drive) =>
  ({ tl, handles }) => {
    const s = { t: 0 };
    tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.set(drive(s.t)) });
  };

// thermostat hunting: opens fully around u = 0.3, eases back to ~40 % by 0.6
const openAt = (u) => 0.4 + 0.6 * (win(u, 0.08, 0.26) - win(u, 0.4, 0.58));
const meltAt = (u) => 0.5 + 0.5 * (win(u, 0.03, 0.22) - win(u, 0.36, 0.55));

// expansion tank: warm-up swell, relief at 0.3, cool-down, vacuum valve at 0.6
const tempAt = (u) => 0.45 + 0.55 * (win(u, 0.0, 0.22) - win(u, 0.46, 0.72));
const levelAt = (u) => 0.2 + 0.65 * (win(u, 0.02, 0.24) - win(u, 0.48, 0.74));
const pressAt = (u) => win(u, 0.2, 0.27) - win(u, 0.36, 0.43);
const vacAt = (u) => win(u, 0.52, 0.57) - win(u, 0.66, 0.71);

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildEngineCooling({ scene });
  },

  steps: [
    {
      id: 'sealed',
      heading: 'Hotter than the metal can survive',
      body: 'Inside each cylinder the fuel burns at about 2,000 °C, three times the temperature that melts the aluminium head around it. The engine survives because a loop of liquid keeps carrying that heat away. From outside you see only the pieces of it: a radiator standing in front, two fat rubber hoses, and a see-through tank on the side.',
      hint: 'Drag to orbit · scroll to look inside.',
      camera: { position: [2.2, 2.56, 5.52], target: [-0.86, 0.94, 0.56] },
      dofAperture: 0.00003,
      onEnter: pin({ reveal: 0, labels: 'exterior' }),
      timeline: lap(8000, (t) => ({ reveal: 0, crank: t * 8, fan: t * 3 })),
    },
    {
      id: 'jackets',
      heading: 'The engine is hollow',
      body: 'Cut a window in the side and the block turns out to be hollow. Every cylinder stands in a jacket of coolant, which is water mixed with antifreeze, and the head above has passages of its own. Each time a cylinder fires, heat soaks through its wall. Coolant sweeping past picks it up, rises into the head and carries it forward to the front.',
      hint: 'Blue is cooler, orange is hotter.',
      camera: { position: [0.2, 1.81, 2.8], target: [-0.43, 1.41, 0.08] },
      dofAperture: 0.00006,
      focus: ['Water jacket'],
      onEnter: pin({ labels: 'jacket' }),
      timeline: lap(7000, (t) => ({ crank: t * 8, fan: t * 3, flow: t })),
    },
    {
      id: 'pump',
      heading: 'A belt turns the pump',
      body: 'The belt that drives the alternator also spins the water pump, straight off the crankshaft. Inside the pump, an impeller with curved vanes takes coolant in at its centre and flings it outward into the block. Because the crankshaft drives it, it pumps hardest exactly when the engine is making the most heat.',
      camera: { position: [1.29, 1.64, 2.28], target: [0.48, 1.04, 0.28] },
      dofAperture: 0.00012,
      focus: ['Impeller'],
      onEnter: pin({ labels: 'pump', pscale: 0.7 }),
      timeline: lap(6000, (t) => ({ crank: t * 8, fan: t * 3, flow: t, pscale: 0.7 })),
    },
    {
      id: 'cold-start',
      heading: 'Cold start: the radiator gets nothing',
      body: 'Start a cold engine and the cooling system does the opposite of cooling. The thermostat at the front of the head stays shut, so coolant leaving the head drops down a short bypass hose and goes straight back to the pump. The radiator and its big hoses get no flow at all. Every bit of heat stays in the engine, because a cold engine wears faster and wastes fuel.',
      hint: 'It is why the heater blows cold for the first few minutes.',
      camera: { position: [2.1, 1.95, 2.4], target: [0.63, 1.28, 0.04] },
      dofAperture: 0.00006,
      focus: ['Thermostat — shut'],
      onEnter: pin({ labels: 'cold', temp: 0.12, open: 0, melt: 0, bypass: 1, rad: 0 }),
      timeline: lap(8000, (t) => ({ crank: t * 8, flow: t, temp: 0.12, open: 0, melt: 0, bypass: 1, rad: 0 })),
    },
    {
      id: 'thermostat',
      heading: 'A lump of wax decides',
      body: 'The thermostat has no electronics. A copper pellet packed with wax sits in the coolant. Near 90 °C the wax melts and swells, and because the pin through its middle is fixed to the frame, the swelling pushes the pellet back, dragging the valve off its seat against the spring. Hot coolant spills through towards the radiator. When cooled coolant comes round again, the wax firms and the valve eases partly shut.',
      hint: 'In normal driving it sits about half open, adjusting all the time.',
      camera: { position: [0.94, 2.2, 0.72], target: [0.8, 1.82, 0.2] },
      dofAperture: 0.0003,
      focus: ['Wax pellet'],
      onEnter: pin({ labels: 'thermo', pscale: 0.5, open: openAt(0), melt: meltAt(0), rad: openAt(0), bypass: 1 - 0.65 * openAt(0) }),
      timeline: lap(6000, (t) => {
        const o = openAt(t);
        return { crank: t * 8, flow: t, open: o, melt: meltAt(t), rad: o, bypass: 1 - 0.65 * o, pscale: 0.5 };
      }),
    },
    {
      id: 'radiator',
      heading: 'Spread thin, then into the wind',
      body: 'Hot coolant enters the tank on one side of the radiator and splits into dozens of flat aluminium tubes, each wrapped in folded fins thinner than paper. Air rushing through the fins takes the heat. By the time the coolant reaches the far tank it is roughly 10 °C cooler, and the lower hose carries it back to the pump.',
      hint: 'In traffic, the electric fan behind the core pulls the air through instead.',
      camera: { position: [3.56, 1.79, 3.1], target: [0.92, 0.96, 0.56] },
      dofAperture: 0.00005,
      focus: ['Flat tubes + fins'],
      onEnter: pin({ labels: 'radiator', ghostTanks: 1, airOn: 1, open: 0.8, rad: 1, bypass: 0.2 }),
      timeline: lap(7000, (t) => ({ crank: t * 8, fan: t * 6, flow: t, air: t * 3, ghostTanks: 1, airOn: 1, open: 0.8, rad: 1, bypass: 0.2 })),
    },
    {
      id: 'pressure-cap',
      heading: 'Pressure lets it run past boiling',
      body: 'Coolant swells as it heats, and the expansion tank gives it room to rise. The cap on top keeps the whole system sealed at about 1.1 bar above the air outside. Under that pressure the coolant does not boil until roughly 125 °C, well clear of the 90 °C it runs at. If pressure climbs past the limit, the big spring valve lifts and vents. As the engine cools after you park, the coolant shrinks and a small valve in the middle lets air back in.',
      hint: 'Never open it hot: drop the pressure and the coolant can boil at once.',
      camera: { position: [1.37, 2.4, -0.06], target: [0.84, 2.26, -0.86] },
      dofAperture: 0.0002,
      focus: ['Pressure cap'],
      onEnter: pin({ labels: 'cap', pscale: 0.55, run: 0, rad: 0, bypass: 0, fire: 0, temp: tempAt(0), level: levelAt(0) }),
      timeline: lap(8000, (t) => ({
        run: 0,
        rad: 0,
        bypass: 0,
        fire: 0,
        temp: tempAt(t),
        level: levelAt(t),
        press: pressAt(t),
        vac: vacAt(t),
        pscale: 0.55,
        flow: t,
      })),
    },
    {
      id: 'heater',
      heading: "Your heater is the engine's leftover heat",
      body: 'The cabin heater is one more small radiator in the same loop. Hot coolant from the back of the head runs through a heater core the size of a paperback, and a blower pushes air through its fins towards the cabin. Nothing extra burns to make that warmth. It is heat the engine had to get rid of anyway.',
      hint: 'Drawn here just behind the engine; in a car it sits behind the dashboard.',
      camera: { position: [-0.82, 2.56, 1.87], target: [-1.22, 1.31, 0.34] },
      dofAperture: 0.00008,
      focus: ['Heater core'],
      onEnter: pin({ labels: 'heater', heat: 1, heatAir: 1, rad: 0.5 }),
      timeline: lap(7000, (t) => ({ crank: t * 8, flow: t, blower: t * 9, air: t * 3, heat: 1, heatAir: 1, rad: 0.5 })),
    },
    {
      id: 'run',
      heading: 'Held at ninety',
      body: 'Burning gas at up to 2,000 °C on one side of a cylinder wall, coolant near 90 °C on the other. A belt-driven pump keeps it moving, a radiator hands the heat to the air, and a pressure cap keeps it from boiling. A lump of wax decides how much of it the radiator gets. The cooling system never tries to make the engine cold. It holds it hot.',
      hint: 'Drag to orbit while it runs.',
      camera: { position: [2.77, 2.41, 5.67], target: [-0.87, 0.94, 0.62] },
      dofAperture: 0.00003,
      freeOrbit: true,
      onEnter: pin({ reveal: 0 }),
      timeline: lap(4000, (t) => ({ reveal: 0, crank: t * 8, fan: t * 4, spin: 0.45 * Math.sin(t * TAU) })),
    },
  ],
});
