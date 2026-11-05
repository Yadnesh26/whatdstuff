import { defineExplainer } from '../../framework/index.js';
import { profileTable, win, smooth, clamp01, TAU } from '../../framework/motion.js';
import meta from './meta.js';
import { buildAirThrusters } from './model.js';

// Every step runs as a seamless loop. The timelines own the cumulative angles
// and phases (wheel turns, compressor fan, flow, roll), so each lap closes on
// whole turns; a flip is a whole 360° roll.

const BASE = {
  view: 'car',
  pad: 1,
  x: 0,
  h: 0,
  yaw: 0,
  roll: 0,
  wheel: 0,
  ghost: 1,
  tankGlow: 0,
  thrust: {},
  highlight: '',
  groundFog: 0,
  runway: 0,
  arrow: 0,
  air: 1,
  secs: -1,
  pipe: 0,
  pipeMode: 'all',
  yawArrow: 0,
  rollArrow: 0,
  bump: 0,
  fill: 1,
  valve: 0,
  compress: 0,
  fan: 0,
  flow: 0,
  palette: 'speed',
  jet: 0,
  frost: 0,
  fillLabel: '',
};
const BENCH = { ...BASE, view: 'bench' };

const loop = (duration, pose) => ({ tl, handles }) => {
  const s = { t: 0 };
  tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.set(pose(s.t)) });
};
const bell = (u, a, b) => {
  const x = clamp01((u - a) / (b - a));
  return Math.sin(Math.PI * x) ** 2;
};

// ---- step 2: a fixed three-quarter so the two tanks never overlap on screen
const INSIDE_YAW = 2.2;

// ---- step 1: hovering over the pad --------------------------------------------
const heroPose = (u) => ({
  ...BASE,
  h: 1.25 + 0.06 * Math.sin(TAU * u),
  yaw: 0.07 * Math.sin(TAU * u),
  roll: 0.025 * Math.sin(TAU * 2 * u),
  thrust: { down: 0.8 },
  groundFog: 1,
  flow: u * 4,
});

// ---- step 4: hours to fill, seconds to empty -------------------------------------
const FILL_END = 0.78;
const FIRE0 = 0.82;
const FIRE1 = 0.95;
const compRate = (u) => 0.05 + 0.95 * (win(u, 0, 0.04) - win(u, FILL_END - 0.04, FILL_END));
const compFan = profileTable(compRate, 40);
function fillPose(u) {
  let fill = 0;
  let label;
  if (u < FILL_END) {
    fill = smooth(u / FILL_END) * 0.9 + 0.1 * (u / FILL_END);
    label = `Filling · ${(fill * 6).toFixed(1)} h (time-lapse)`;
  } else if (u < FIRE0) {
    fill = 1;
    label = 'Full · 5,500 psi';
  } else if (u < FIRE1) {
    const t = (u - FIRE0) / (FIRE1 - FIRE0);
    fill = 1 - smooth(t);
    label = `Firing · ${(t * 5).toFixed(1)} s`;
  } else {
    fill = 0;
    label = 'Empty after ~5 s';
  }
  // anticipation: the lever twitches back a hair before it throws open
  const valve = win(u, FIRE0 - 0.015, FIRE0) - win(u, FIRE1, FIRE1 + 0.02) - 0.08 * Math.exp(-(((u - (FIRE0 - 0.03)) / 0.007) ** 2));
  return {
    ...BENCH,
    fill,
    valve,
    compress: win(u, 0, 0.04) - win(u, FILL_END - 0.04, FILL_END),
    fan: compFan.at(u),
    flow: u * 5,
    jet: bell(u, FIRE0 - 0.01, FIRE1 + 0.02),
    fillLabel: label,
  };
}

// ---- step 6: the rear four push ---------------------------------------------------
const thrustPose = (u) => {
  const turns = u * 8;
  return { ...BASE, pad: 0, thrust: { rear: 1 }, arrow: 1, wheel: turns * TAU, runway: turns, flow: u * 6 };
};

// ---- step 8: follow the air: tank → valve block → pipe → nozzle → the car turns
// Hover on the corners; a nose jet blowing to one side swings the nose the
// other way (and the opposite jet stops it); then the corners on one side fire
// harder and the car rolls a full turn. Corner jets are cut while it is
// inverted (they would push it down).
const YAW_MAX = 0.6;
function jetsPose(u) {
  let yaw = 0;
  if (u >= 0.08 && u < 0.3) yaw = YAW_MAX * smooth((u - 0.08) / 0.22);
  else if (u >= 0.3 && u < 0.5) yaw = YAW_MAX * (1 - smooth((u - 0.3) / 0.2));
  // + fires the +z nose jet (nose swings toward -z, i.e. +yaw); - fires the other
  const yawJet = bell(u, 0.07, 0.15) - bell(u, 0.22, 0.29) - bell(u, 0.3, 0.37) + bell(u, 0.42, 0.49);
  const roll = TAU * smooth((u - 0.55) / 0.33);
  const rollPush = bell(u, 0.53, 0.61) - bell(u, 0.82, 0.9);
  return {
    ...BASE,
    ghost: 0.14,
    pipe: 1,
    pipeMode: 'jets',
    h: 1.5 + 0.05 * Math.sin(TAU * u),
    yaw,
    roll,
    thrust: {
      down: (0.7 + 0.3 * Math.abs(rollPush)) * clamp01(0.15 + Math.cos(roll)),
      roll: -0.9 * rollPush,
      side: Math.abs(yawJet),
      yaw: Math.sign(yawJet),
    },
    yawArrow: bell(u, 0.07, 0.31) - bell(u, 0.29, 0.51),
    rollArrow: bell(u, 0.53, 0.9),
    groundFog: 0.6,
    flow: u * 5,
  };
}

// ---- step 9: the budget: lift, flip, land, refill ----------------------------------
const LIFT0 = 0.08;
const LIFT1 = 0.28;
const FLIP0 = 0.32;
const FLIP1 = 0.56;
const DESC0 = 0.6;
const LAND = 0.76;
const REFILL0 = 0.82;
const REFILL1 = 0.97;
const thrustAt = (u) => {
  if (u < LIFT0 || u > LAND) return 0;
  if (u < LIFT1) return 1;
  if (u < DESC0) return 0.75;
  return 0.9;
};
const used = (() => {
  const N = 400;
  const cum = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) cum[i + 1] = cum[i] + thrustAt((i + 0.5) / N) / N;
  return (u) => cum[Math.min(N, Math.max(0, Math.round(u * N)))] / cum[N];
})();
function budgetPose(u) {
  let h = 0;
  if (u >= LIFT0 && u < LIFT1) h = 2.2 * smooth((u - LIFT0) / (LIFT1 - LIFT0));
  else if (u >= LIFT1 && u < DESC0) h = 2.2;
  else if (u >= DESC0 && u < LAND) h = 2.2 * (1 - smooth((u - DESC0) / (LAND - DESC0)));
  const roll = TAU * smooth((u - FLIP0) / (FLIP1 - FLIP0));
  const rollPush = bell(u, FLIP0 - 0.01, FLIP0 + 0.07) - bell(u, FLIP1 - 0.07, FLIP1 + 0.01);
  const t = thrustAt(u);
  const air = u <= LAND ? 1 - 0.95 * used(u) : u < REFILL0 ? 0.05 : 0.05 + 0.95 * smooth((u - REFILL0) / (REFILL1 - REFILL0));
  return {
    ...BASE,
    h,
    roll,
    thrust: { down: t * clamp01(0.15 + Math.cos(roll)), roll: -0.9 * rollPush },
    groundFog: t > 0 ? clamp01(1.4 - h / 2) : 0,
    air,
    // touchdown: the body sinks on its springs, rebounds once, settles
    bump: 0.045 * Math.exp(-(((u - (LAND + 0.008)) / 0.01) ** 2)) - 0.012 * Math.exp(-(((u - (LAND + 0.035)) / 0.012) ** 2)),
    secs: u <= LAND ? 5 * used(u) : u < REFILL0 ? 5 : -1,
    flow: u * 6,
  };
}

export default defineExplainer({
  ...meta,

  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildAirThrusters({ scene });
  },

  steps: [
    {
      id: 'hero',
      heading: 'A car flying on a bottle of air',
      body: 'This is the single-seat "Rocket" version of the new Tesla Roadster, hovering over a landing pad on jets of gas. Look at the plumes: there is no flame anywhere. Nothing on this car is burning. Ten nozzles around the body are blowing out air that was squeezed into tanks inside the car, and that air is what holds it up.',
      hint: 'Drag to orbit.',
      camera: { position: [2, 0.81, 3.12], target: [-0.65, 0.37, 0.37] },
      focus: ['Cold-gas jet: no flame'],
      onEnter: ({ handles }) => {
        handles.setLabels('hero');
        handles.set(heroPose(0));
      },
      timeline: loop(8000, heroPose),
    },
    {
      id: 'inside',
      heading: '1 · Where the fuel tank would be',
      body: 'Ghost the body away and the passenger seat is gone. In its place is a big carbon-wrapped sphere, and behind the cabin is a second bottle. Together they hold about 600 litres. Pipes run from both to the four big nozzles at the back, and to the smaller ones around the car.',
      hint: 'Tank sizes as described by Tesla engineering VP Lars Moravy; shapes from reveal photos.',
      camera: { position: [2.22, 1.46, 3.22], target: [-0.7, 0, 0.51] },
      focus: ['Sphere tank (~400 L)', 'Bottle (~200 L)'],
      onEnter: ({ handles }) => {
        handles.setLabels('inside');
        handles.set({ ...BASE, ghost: 0.1, tankGlow: 1, yaw: INSIDE_YAW, pipe: 1 });
      },
      timeline: loop(8000, (u) => ({ ...BASE, ghost: 0.1, tankGlow: 1, yaw: INSIDE_YAW, pipe: 1, flow: u * 5 })),
    },
    {
      id: 'tank',
      heading: '2 · Air squeezed about 380 times',
      body: 'Here is one tank, cut open and enlarged. A thin metal liner keeps the gas in, and layers of carbon fibre wound over it take the strain. Inside, the air is packed so tightly that every litre holds what would normally fill 380 litres. A Tesla photo of the car\'s screen reads 5,500 psi, about 380 times normal air pressure. That squeeze is where all of the energy is stored.',
      hint: 'Enlarged for clarity. The 5,500 psi is a readout in a Tesla photo, not a published spec.',
      camera: { position: [-0.18, 0.94, 1.82], target: [-0.61, 0.59, 0.01] },
      dofAperture: 0.00008,
      focus: ['Air packed tight', '5,500 psi'],
      onEnter: ({ handles }) => {
        handles.setLabels('tank');
        handles.set({ ...BENCH, fill: 1 });
      },
      timeline: loop(8000, (u) => ({ ...BENCH, fill: 1, flow: u * 3 })), // odd: a half-lap seek must differ
    },
    {
      id: 'fill',
      heading: '3 · Hours to fill, seconds to empty',
      body: 'Getting the air in takes work. A compressor draws in ordinary air and forces it into the tank, and the needle climbs. Today Tesla fills the tanks from a high-pressure supply, and Moravy says a full charge takes hours. Musk has said an electric pump on the car could one day refill it from the air around it. Then the valve opens, and the whole lot is spent in about five seconds.',
      hint: 'Filling shown as a time-lapse. Today: 2–7 hours, Tesla\'s goal is about 30 minutes.',
      camera: { position: [-1, 1.26, 2.75], target: [-1.19, 0.57, 0.02] },
      focus: ['Compressor', 'Filling'],
      onEnter: ({ handles }) => {
        handles.setLabels('fill');
        handles.set(fillPose(0));
      },
      timeline: loop(12000, fillPose),
    },
    {
      id: 'nozzle',
      heading: '4 · Faster than sound, on purpose',
      body: 'Open the valve and the gas rushes into the nozzle. As the nozzle narrows, the gas speeds up, until at the narrowest point, the throat, it is moving at the speed of sound. A plain hole would stop there. This nozzle flares out again, and gas already going that fast speeds up as it expands, leaving at roughly twice the speed of sound in ordinary air.',
      hint: 'Colour is speed: blue slow, white at the speed of sound, orange fastest. Exit speed is our estimate, about 690 m/s.',
      camera: { position: [0.5, 0.79, 1.78], target: [0.4, 0.52, 0.01] },
      dofAperture: 0.00012,
      focus: ['Throat: speed of sound', 'Exit: ~2× the speed of sound'],
      onEnter: ({ handles }) => {
        handles.setLabels('nozzle');
        handles.set({ ...BENCH, fill: 0.85, valve: 1, jet: 1 });
      },
      timeline: loop(7000, (u) => ({ ...BENCH, fill: 0.85, valve: 1, jet: 1, flow: u * 3 })),
    },
    {
      id: 'thrust',
      heading: '5 · Throw air back, go forward',
      body: 'Throwing that much gas backwards that fast pushes the car the other way. Tesla says the four rear nozzles together make more than 80 kilonewtons, the weight of about eight tonnes, on top of what the electric motors deliver through the tyres. It is the same rule a rocket uses: push mass one way and you move the other.',
      hint: 'The 80 kN figure is Tesla\'s, as reported at the reveal.',
      camera: { position: [1.65, 0.94, -3.46], target: [0.42, 0.2, 0.25] },
      focus: ['Thrust > 80 kN'],
      onEnter: ({ handles }) => {
        handles.setLabels('thrust');
        handles.set(thrustPose(0));
      },
      timeline: loop(6000, thrustPose),
    },
    {
      id: 'cold',
      heading: '6 · Why it is called a cold-gas thruster',
      body: 'Gas that expands this fast gets extremely cold. The energy that came from the squeeze is spent on speed, and the temperature falls far below freezing. The jet chills the moisture in the surrounding air into fog, and frost forms on the nozzle itself. That white cloud in the demo is not smoke. It is frozen water.',
      hint: 'Colour is temperature: warm white at the valve, deep blue in the jet.',
      camera: { position: [1.11, 0.89, 2.36], target: [0.6, 0.51, 0.07] },
      dofAperture: 0.00012,
      focus: ['Frost on the nozzle', 'Fog: frozen moisture'],
      onEnter: ({ handles }) => {
        handles.setLabels('cold');
        handles.set({ ...BENCH, fill: 0.85, valve: 1, jet: 1, palette: 'temp', frost: 1 });
      },
      timeline: loop(8000, (u) => ({ ...BENCH, fill: 0.85, valve: 1, jet: 1, palette: 'temp', frost: 1, flow: u * 3 })),
    },
    {
      id: 'jets',
      heading: '7 · Follow the air to the nose',
      body: 'Here is the plumbing in x-ray. Air leaves the tanks, passes a valve block behind the seat, and runs through a pipe to every nozzle: under the floor to the four corners, and forward to the two in the nose. Open the valve to one nose jet and it blows sideways, so the nose swings the other way, until the opposite jet stops it. Fire the corners harder on one side and the car rolls; keep going and it flips right over. All four corners together simply hold it up.',
      hint: 'X-ray view. Pipe routing is illustrative; Tesla has not published the plumbing. Nozzle directions as seen on the demo car.',
      camera: { position: [2.37, 2.02, 3.61], target: [-0.7, 0.52, 0.66] },
      focus: ['Pipe to the nose jet', 'Corner jets: lift and roll'],
      onEnter: ({ handles }) => {
        handles.setLabels('jets');
        handles.set(jetsPose(0));
      },
      timeline: loop(16000, jetsPose),
    },
    {
      id: 'budget',
      heading: 'No fuel. Just air, squeezed very hard.',
      body: 'Holding a car this heavy in the air takes roughly 30 kilograms of air every second, and the tanks hold about 250. So it gets seconds, not minutes: enough to lift, flip and set down, then back to the battery and a refill. It never burns anything. All the energy went in when the air was squeezed into the tank.',
      hint: 'Drag to orbit. Air use is our estimate from Tesla\'s figures.',
      camera: { position: [2.13, 1.16, 3.46], target: [-0.68, 0.59, 0.49] },
      freeOrbit: true,
      focus: ['Air left 100%'],
      onEnter: ({ handles }) => {
        handles.setLabels('budget');
        handles.set(budgetPose(0));
      },
      timeline: loop(14000, budgetPose),
    },
  ],
});
