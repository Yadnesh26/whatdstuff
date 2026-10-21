import { defineExplainer } from '../../framework/index.js';
import { profileTable, win, smooth, clamp01, TAU } from '../../framework/motion.js';
import meta from './meta.js';
import { buildRoadster, S0, S_WALL, S_HANG, X_LAND } from './model.js';

// Every step runs as a seamless loop. The timelines own the cumulative
// angles: fans advance whole turns per lap (profileTable when they spool),
// flow phases advance whole cycles, and the car's wheels advance whole turns
// (the demo lap adds the missing fraction while the car is in the air).
const WHEEL_R = 0.345;

const BASE = {
  s: S0,
  flight: -1,
  wheel: 0,
  fan: 0,
  flow: 0,
  sealed: 0,
  open: 0,
  skirtSide: 1,
  skirtEnds: 1,
  ghost: 1,
  pressure: 0,
  atmos: 0,
  arrows: false,
  suction: 2,
  thrust: {},
  puffCeil: 0,
  puffGround: 0,
  bump: 0,
  cutaway: 0,
  xray: 0,
};

// constant-speed fans + steady flow; everything else pinned by `pose`
function steady(pose, { duration = 8000, fanTurns = 24, flowLaps = 3 } = {}) {
  return ({ tl, handles }) => {
    const s = { t: 0 };
    tl.add(s, {
      t: 1,
      duration,
      ease: 'linear',
      onUpdate: () => handles.set({ ...BASE, ...pose, fan: s.t * fanTurns * TAU, flow: s.t * flowLaps }),
    });
  };
}

// ---- step 3: skirts drop, fans spool, leak air drawn through -------------------
const floorSkirt = (u) => win(u, 0.04, 0.16) - win(u, 0.88, 0.98);
const floorFanRate = (u) => 0.12 + 0.88 * (win(u, 0.1, 0.3) - win(u, 0.8, 0.95));
const floorFan = profileTable(floorFanRate, 22);

// ---- step 5: up the ramp, hang, back down ---------------------------------------
const climbS = (u) => {
  if (u < 0.4) return S0 + (S_HANG - S0) * smooth(u / 0.4);
  if (u < 0.56) return S_HANG;
  if (u < 0.96) return S_HANG + (S0 - S_HANG) * smooth((u - 0.56) / 0.4);
  return S0;
};

// ---- step 6: sealed half the lap, open half the lap ----------------------------
const modeEnds = (u) => 1 - win(u, 0.42, 0.52) + win(u, 0.9, 0.99);
const modeSealed = (u) => 1 - win(u, 0.4, 0.48) + win(u, 0.92, 1);
const modeOpen = (u) => win(u, 0.46, 0.56) - win(u, 0.86, 0.94);

// ---- step 7: the demo -------------------------------------------------------------
// One lap starts AND ends parked where the car touches down, facing up the
// ramp: rest → drive up and over → hang → let go, flip, land → rest. No
// reversing back to the start line, so the landed car can hold still for as
// long as the lap allows (the short's last beat holds ~4s after the last word).
const UP0 = 0.08;
const UP1 = 0.36;
const DROP0 = 0.48;
const DROP1 = 0.76;
// Where the lap opens: about a second before the car lets go, so the drop and
// landing are the first thing you see (seamless: only shifts the lap's start).
const DEMO_T0 = 0.41;
const upDist = S_HANG - X_LAND;
const baseTurns = upDist / WHEEL_R;
const airSpin = Math.ceil(baseTurns / TAU) * TAU - baseTurns; // closes the lap on whole turns
const demoFanRate = (u) => 0.08 + 0.92 * (1 - win(u, 0.47, 0.54) + win(u, 0.84, 0.95));
const demoFan = profileTable(demoFanRate, 34);
const bell = (u, a, b) => {
  const x = clamp01((u - a) / (b - a));
  return Math.sin(Math.PI * x) ** 2;
};
function demoPose(u) {
  let s = X_LAND;
  let flight = -1;
  let wheel = 0;
  if (u < UP0) {
    s = X_LAND;
  } else if (u < UP1) {
    s = X_LAND + upDist * smooth((u - UP0) / (UP1 - UP0));
    wheel = (s - X_LAND) / WHEEL_R;
  } else if (u < DROP0) {
    s = S_HANG;
    wheel = upDist / WHEEL_R;
  } else if (u < DROP1) {
    flight = (u - DROP0) / (DROP1 - DROP0);
    wheel = upDist / WHEEL_R + airSpin * smooth(flight);
  } else {
    s = X_LAND;
    wheel = upDist / WHEEL_R + airSpin;
  }
  const skirts = 1 - win(u, 0.47, 0.52) + win(u, 0.86, 0.96);
  const land = clamp01((u - DROP1 + 0.005) / 0.065);
  const landBump = u > DROP1 - 0.005 && u < DROP1 + 0.06 ? Math.sin(Math.PI * land) * (1 - 0.6 * land) : 0;
  return {
    ...BASE,
    s,
    flight,
    wheel,
    fan: demoFan.at(u),
    flow: u * 4,
    skirtSide: skirts,
    skirtEnds: skirts,
    thrust: {
      down: bell(u, 0.46, 0.57) + bell(u, 0.57, 0.79),
      side: 0.8 * bell(u, 0.55, 0.65),
      rear: 0.6 * bell(u, 0.52, 0.62),
    },
    puffCeil: clamp01((u - 0.47) / 0.2),
    puffGround: clamp01((u - 0.68) / 0.26),
    bump: landBump,
  };
}

export default defineExplainer({
  ...meta,

  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildRoadster({ scene });
  },

  steps: [
    {
      id: 'car',
      heading: 'A car that can drive on the ceiling',
      body: 'This is the new Tesla Roadster, as shown at SpaceX\'s McGregor test site in Texas in October 2026: a low white wedge with a gold-tinted canopy, a tall rear wing and four round fan outlets across its tail. Behind it is a copy of the ramp from the demo. It rises from flat ground, goes straight up, then curls over until it is a ceiling. The car drove up it and hung there upside down.',
      hint: 'Drag to orbit · the fans are idling.',
      camera: { position: [-3.66, 0.89, 1.23], target: [-1.03, -0.04, -0.85] },
      focus: ['Fan outlets'],
      onEnter: ({ handles }) => {
        handles.setLabels('exterior');
        handles.set({ ...BASE, skirtSide: 0, skirtEnds: 0 });
      },
      timeline: steady({ skirtSide: 0, skirtEnds: 0 }, { duration: 8000, fanTurns: 6, flowLaps: 2 }),
    },
    {
      id: 'problem',
      heading: '1 · Upside down, gravity is working against the tyres',
      body: 'A tyre grips only as hard as it is pressed into the surface. On flat ground the car\'s own weight does the pressing. Up here the weight arrow points away from the deck, so the tyres would get no grip at all. Something has to press this car up into the deck, harder than gravity pulls it down. Wings cannot do that at a crawl. Even a Formula 1 car needs about 200 km/h before its wings match its weight.',
      hint: 'And this car is barely moving.',
      camera: { position: [0.05, 3.11, 3.34], target: [-0.81, 3.2, -0.01] },
      focus: ['Weight · 1 g'],
      onEnter: ({ handles }) => {
        handles.setLabels('problem');
        handles.set({ ...BASE, s: S_HANG, arrows: 'weight' });
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 9000,
          ease: 'linear',
          onUpdate: () => {
            const creep = 0.45 * Math.sin(TAU * s.t);
            handles.set({ ...BASE, s: S_HANG + creep, wheel: creep / WHEEL_R, arrows: 'weight', fan: s.t * 27 * TAU, flow: s.t * 2 });
          },
        });
      },
    },
    {
      id: 'floor',
      heading: '2 · Four fans pump out the air under the floor',
      body: 'Skirts drop from the edges of the floor until they brush the ground, boxing in the space between the floor and the road. A slot in the floor leads to four fans in the tail. When they spin up, they pull air out of that box and blow it out of the back of the car. The skirts stop outside air from rushing back in to replace it. A little always leaks in under their edges, and the fans keep pulling it straight back out.',
      hint: 'Ghosted body. Fan count from reveal photos of the tail; Tesla has not published fan specs.',
      camera: { position: [-3.57, 1.07, 0.91], target: [-1.61, -0.07, -0.68] },
      dofAperture: 0.00008,
      focus: ['Suction fans ×4', 'Skirt'],
      onEnter: ({ handles }) => {
        handles.setLabels('floor');
        handles.set({ ...BASE, ghost: 0.12, skirtSide: 0, skirtEnds: 0 });
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 9000,
          ease: 'linear',
          onUpdate: () => {
            const u = s.t;
            const sk = floorSkirt(u);
            handles.set({
              ...BASE,
              ghost: 0.12,
              skirtSide: sk,
              skirtEnds: sk,
              fan: floorFan.at(u),
              flow: u * 4,
              sealed: win(u, 0.22, 0.36) - win(u, 0.78, 0.9),
            });
          },
        });
      },
    },
    {
      id: 'below',
      heading: '3 · Seen from below: a box of thin air',
      body: 'Here the car is parked on the vertical wall and you are looking at its floor through the deck. The skirts mark out a box about two metres long and almost two wide. The fans have pumped most of the air out of it, so the pressure inside is low (blue). Smoke shows the only air that gets in. It squeezes through the hairline gap under the skirts, drifts slowly across the floor and dives into the slot that feeds the four fans, which throw it out of the tail. The tighter the seal, the less air the fans have to move to hold the box empty.',
      hint: 'Cutaway: the tower is hidden and this stretch of deck made see-through.',
      camera: { position: [4.64, 1.9, 1.45], target: [2.15, 1.75, 0.58] },
      dofAperture: 0.00006,
      focus: ['Air squeezes in under it', 'Low pressure inside'],
      onEnter: ({ handles }) => {
        handles.setLabels('below');
        handles.set({ ...BASE, s: S_WALL, xray: 1, sealed: 1, pressure: 0.45 });
      },
      timeline: steady({ s: S_WALL, xray: 1, sealed: 1, pressure: 0.45 }, { duration: 9000, fanTurns: 27, flowLaps: 3 }),
    },
    {
      id: 'pressure',
      heading: '4 · The air outside does the pushing',
      body: 'Here the car is parked on the vertical wall. With the air pumped out, the pressure in the gap under the floor falls by roughly a tenth of an atmosphere (blue). The full atmosphere still presses on the car from outside (warm), and the smoke shows it trying to get in: air is shoved round the car and through the hairline gap under the skirt, and the fans throw it straight back out. A tenth of an atmosphere is about 10 kPa, and across roughly 3.8 square metres of sealed floor that is close to four tonnes of push into the deck. That is about twice the weight of the car, which is the 2 g Musk described on stage.',
      hint: 'Near skirt cut away. Estimate: Tesla has not published the pressure, the floor area or the weight. Only the "up to 2 g" figure is Tesla\'s; one report puts the demo at over 4,700 kg.',
      camera: { position: [1.08, 1.76, 3.21], target: [1.02, 1.76, 0] },
      focus: ['Forced in under the skirt', 'Suction · up to 2 g'],
      onEnter: ({ handles }) => {
        handles.setLabels('pressure');
        handles.set({ ...BASE, s: S_WALL, pressure: 1, atmos: 1, arrows: 'both', cutaway: 1 });
      },
      timeline: steady({ s: S_WALL, pressure: 1, atmos: 1, arrows: 'both', cutaway: 1 }, { duration: 7000, fanTurns: 21, flowLaps: 3 }),
    },
    {
      id: 'climb',
      heading: '5 · Why it can take the curl slowly',
      body: 'A loop-the-loop normally needs speed: going fast enough flings the car outward into the track. This car does not need that. As it climbs, the weight arrow keeps pointing at the ground, from pressing the car in, to dragging it along the wall, to pulling it off the ceiling. The suction arrow turns with the car and always points into the deck. At twice the car\'s weight, it always wins, even when the car stops.',
      hint: 'Then it simply drives back down.',
      camera: { position: [-0.23, 2.09, 7.64], target: [-1.02, 1.95, -0.03] },
      focus: ['Suction', 'Weight'],
      onEnter: ({ handles }) => {
        handles.setLabels('climb');
        handles.set({ ...BASE, arrows: 'both' });
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 16000,
          ease: 'linear',
          onUpdate: () => {
            const pos = climbS(s.t);
            handles.set({
              ...BASE,
              s: pos,
              wheel: (pos - S0) / WHEEL_R,
              fan: s.t * 48 * TAU,
              flow: s.t * 6,
              arrows: 'both',
            });
          },
        });
      },
    },
    {
      id: 'modes',
      heading: '6 · A full seal only works on smooth ground',
      body: 'A box sealed on all four sides gives the strongest suction, but only on a smooth surface like this deck. Tesla\'s patent describes a second mode. The front and rear skirts lift, the side skirts stay down, and air is let through under the floor. The fans keep working on that moving air, so the floor still pulls the car down, with less suction but none of the scraping on a bumpy road.',
      hint: 'Sealed: maximum grip, low speed. Open ends: rough roads and higher speed.',
      camera: { position: [-0.76, 2.03, 2.38], target: [-1.93, -0.04, 0.17] },
      dofAperture: 0.00008,
      focus: ['Front skirt lifts', 'Rear skirt lifts'],
      onEnter: ({ handles }) => {
        handles.setLabels('modes');
        handles.set({ ...BASE, ghost: 0.12, sealed: 1 });
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 10000,
          ease: 'linear',
          onUpdate: () => {
            const u = s.t;
            handles.set({
              ...BASE,
              ghost: 0.12,
              skirtEnds: modeEnds(u),
              sealed: modeSealed(u),
              open: modeOpen(u),
              fan: u * 30 * TAU,
              flow: u * 5,
            });
          },
        });
      },
    },
    {
      id: 'demo',
      heading: 'Wings need speed. Fans only need power.',
      body: 'The full demo: up the ramp, hang from the ceiling, then let go. Ten cold-gas thrusters, fed by about 600 litres of compressed air in carbon-wrapped bottles, push it clear of the deck, flip it upright in mid-air and cushion the landing. None of that trick works without the floor. A winged car has to be fast before it can grip. This one can grip standing still, upside down.',
      hint: 'Drag to orbit. Thruster layout is from the demo car; the production trims differ.',
      camera: { position: [3.33, 2.42, 8.06], target: [-1.31, 1.74, 0.47] },
      freeOrbit: true,
      focus: ['Cold-gas thrusters'],
      onEnter: ({ handles }) => {
        handles.setLabels('demo');
        handles.set(demoPose(DEMO_T0));
      },
      timeline: ({ tl, handles }) => {
        const s = { t: 0 };
        tl.add(s, {
          t: 1,
          duration: 16000,
          ease: 'linear',
          onUpdate: () => handles.set(demoPose((s.t + DEMO_T0) % 1)),
        });
      },
    },
  ],
});
