import { defineExplainer } from '../../framework/index.js';
import { win, TAU } from '../../framework/motion.js';
import meta from './meta.js';
import { buildStarshipCatch, approach } from './model.js';

// Story (follows the reference short on Flight 15): the ship hanging in the
// arms -> two machines and the money -> the booster catch, the easy part ->
// re-entry plasma -> the tiles -> the belly-flop on four flaps -> three
// engines, the flip, the catch, set down on the pad -> the twist: the booster
// was the one lost, over the Gulf.
//
// Sets: 0 the pad at Starbase (sky, Gulf, sand flats), 1 the open sky with the
// ship alone (sky shader switched to ~20 km or ~70 km), 2 the tile close-up.
// The camera flight covers every set swap.
//
// LOOPS: one linear tween of a local t per step. The catch loops end the way
// the pad does (vehicle set down, arms climb back up open); cameras are framed
// above the set-down vehicle, so the lap seam happens out of shot.

const view =
  ({ labels = false, ...pose }) =>
  ({ handles }) => {
    handles.pin(pose);
    handles.setLabels(labels);
  };

// Every frame PINS the step's whole pose (defaults + the step's base + this
// instant), so a loop is self-contained: seeking it without onEnter (verify,
// export) can never inherit another step's modes.
const lap = (duration, fn, base = {}) => ({ tl, handles }) => {
  const s = { t: 0 }; // LOCAL tween state — never shared across steps
  tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.pin({ ...base, ...fn(s.t, handles.constants) }) });
};
const B = {
  hook: { bMode: 0, sMode: 2, open: 0, squeeze: 1, qd: 0 },
  machines: { bMode: 1, sMode: 1, qd: 0 },
  easy: { sMode: 0, qd: 0 },
  plasma: { set: 1, alt: 2, sMode: 4, sx: 0, sy: 3.0, sz: 0, sRot: 0.35, sYaw: -Math.PI / 2, plasma: 1, flapF: 0.2, flapA: 0.2 },
  tiles: { set: 2, alt: 2, sMode: 0, heat: 1, tileLift: 1 },
  flaps: { set: 1, alt: 1, sMode: 4, sx: 0, sy: 3.0, sz: 0, sRot: Math.PI / 2, sYaw: -Math.PI / 2 },
  catch: { bMode: 0, tp: 0 },
  twist: { sMode: 3, tp: 0, qd: 0 },
};

const lerp = (a, b, k) => a + (b - a) * k;

// booster catch: descend at the offset, slide in, arms close, pins land, hold,
// lower onto the mount, release, carriage climbs back up open
function boosterCatch(t, C) {
  const p = { sMode: 0, qd: 0, flow: t * 3, plumeLen: 1.05, lOut: 0, lMid: 0, lCtr: 0, gx: 0, gz: 0, fin: 0, tiltX: 0, tiltZ: 0 };
  p.open = 1 - win(t, 0.33, 0.41) + win(t, 0.88, 0.92);
  if (t < 0.42) {
    const a = approach(t / 0.42);
    Object.assign(p, {
      bMode: 1,
      bx: a.x,
      by: a.y,
      bz: a.z,
      tiltX: a.tiltX,
      tiltZ: a.tiltZ,
      gx: -2.2 * a.tiltX + 0.025 * Math.sin(TAU * 3 * t),
      gz: -2.2 * a.tiltZ + 0.025 * Math.sin(TAU * 4 * t + 1),
      fin: 0.1 * Math.sin(TAU * 2 * t),
      carY: C.CATCH_RAIL,
      squeeze: 0,
      lCtr: 1,
    });
  } else if (t < 0.86) {
    const settle = win(t, 0.42, 0.47);
    const k = t - 0.47;
    const over = k > 0 ? 0.06 * Math.sin((TAU * k) / 0.05) * Math.exp(-k / 0.02) : 0;
    Object.assign(p, {
      bMode: 2,
      carY: lerp(C.CATCH_RAIL, C.SET_RAIL + C.SQ, win(t, 0.72, 0.86)),
      squeeze: settle + over,
      lCtr: 1 - win(t, 0.415, 0.435),
    });
  } else {
    const rel = win(t, 0.86, 0.89);
    Object.assign(p, {
      bMode: 1,
      bx: 0,
      by: C.MOUNT_TOP,
      bz: 0,
      squeeze: 1 - rel,
      carY: lerp(C.SET_RAIL + C.SQ - 0.05 * rel, C.CATCH_RAIL, win(t, 0.91, 0.995)),
    });
  }
  return p;
}

// ship catch: belly-flop in, three engines, flip, slide into the arms, hang on
// the pins, then the arms swing it over and set it on the transport stand
const SHIP_FROM = { x: 0.12, z: 1.35 };
function shipCatch(t, C) {
  const CATCH_COM = C.CATCH_RAIL - C.SHIP_PIN_Y + C.SHIP_COM;
  const p = { bMode: 0, tp: 0, qd: 0, flow: t * 5, shipLit: 0, sgx: 0, flapF: 0, flapA: 0, flapRoll: 0, slew: 0, carY: C.CATCH_RAIL, squeeze: 0 };
  p.open = 1 - win(t, 0.46, 0.52) + win(t, 0.9, 0.93);
  if (t < 0.53) {
    let y;
    let rot;
    let x = SHIP_FROM.x;
    let z = SHIP_FROM.z;
    if (t < 0.3) {
      // falling flat, flaps working
      y = 7.0 - (2.8 * t) / 0.3;
      rot = Math.PI / 2 + 0.04 * Math.sin(TAU * 2 * t);
      p.flapF = 0.3 + 0.18 * Math.sin(TAU * 3 * t);
      p.flapA = 0.25 + 0.15 * Math.sin(TAU * 3 * t + 2);
    } else if (t < 0.4) {
      // relight and flip: engines swivel to swing the tail down
      const f = (t - 0.3) / 0.1;
      y = 4.2 - 0.9 * (1 - (1 - f) * (1 - f));
      const s = win(t, 0.3, 0.38);
      const k = t - 0.38;
      rot = (Math.PI / 2) * (1 - s) + (k > 0 ? -0.07 * Math.sin((TAU * k) / 0.04) * Math.exp(-k / 0.012) : 0);
      p.sgx = -0.16 * Math.sin(Math.PI * s);
      p.flapF = 0.3 + 0.9 * s; // flaps fold back once it is upright
      p.flapA = 0.25 + 0.9 * s;
    } else {
      // slide into the arms, decelerating to a stop at the catch
      const u = win(t, 0.4, 0.53);
      y = lerp(3.3, CATCH_COM, 1 - Math.pow(1 - (t - 0.4) / 0.13, 1.6));
      x = lerp(SHIP_FROM.x, 0, u);
      z = lerp(SHIP_FROM.z, 0, u);
      rot = 0;
      p.flapF = 1.2;
      p.flapA = 1.15;
      p.sgx = 0.05 * Math.sin(Math.PI * u);
    }
    Object.assign(p, { sMode: 4, sx: x, sy: y, sz: z, sRot: rot, sYaw: 0 });
    p.shipLit = win(t, 0.29, 0.31);
  } else {
    p.flapF = 1.2;
    p.flapA = 1.15;
    p.shipLit = 1 - win(t, 0.53, 0.545);
    // carriage + slew schedule
    const ON_STAND = C.SHIP_ON_TR + C.SHIP_PIN_Y + C.SQ;
    let carY = C.CATCH_RAIL;
    if (t >= 0.76 && t < 0.88) carY = lerp(C.CATCH_RAIL, ON_STAND, win(t, 0.76, 0.88));
    else if (t >= 0.88 && t < 0.92) carY = ON_STAND - 0.04 * win(t, 0.88, 0.9);
    else if (t >= 0.92) carY = lerp(ON_STAND - 0.04, C.CATCH_RAIL, win(t, 0.92, 0.995));
    p.carY = carY;
    p.slew = C.SLEW_STAND * (win(t, 0.66, 0.76) - win(t, 0.92, 0.995));
    if (t < 0.88) {
      p.sMode = 2;
      p.squeeze = win(t, 0.53, 0.57);
    } else {
      p.sMode = 3;
      p.squeeze = 1 - win(t, 0.88, 0.9);
    }
  }
  return p;
}

// the booster over the Gulf: comes down on three engines, then is gone
function boosterLoss(t, C) {
  const p = { sMode: 3, tp: 0, qd: 0, open: 1, carY: C.CATCH_RAIL, flow: t * 4, lMid: 0, lOut: 0, gx: 0, gz: 0, fin: 0, tiltX: 0, tiltZ: 0, plumeLen: 1.1 };
  if (t < 0.4) {
    const f = t / 0.4;
    Object.assign(p, {
      bMode: 1,
      bx: C.BOOM.x,
      bz: C.BOOM.z,
      by: C.BOOM.y + 5.6 * Math.pow(1 - f, 1.4),
      lCtr: 1 - win(t, 0.36, 0.385),
      gx: 0.03 * Math.sin(TAU * 3 * t),
      tiltZ: 0.02 * Math.sin(TAU * 2 * t),
      fin: 0.12 * Math.sin(TAU * 2 * t),
      boom: -1,
    });
  } else {
    Object.assign(p, { bMode: 0, lCtr: 0, boom: (t - 0.4) / 0.6 });
  }
  return p;
}

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildStarshipCatch({ scene });
  },

  steps: [
    {
      id: 'caught',
      heading: 'Caught from orbit',
      body: 'This spaceship has no landing legs. On Saturday 14 November, after 14 laps of the planet, it came home to Starbase and the tower caught it in mid-air with two steel arms. Nothing had ever come back from orbit like that. And the plan that day had been to catch two things, not one.',
      hint: 'Drag to orbit · scroll for how it got here.',
      camera: { position: [1.34, 2.05, 3.11], target: [-0.65, 2.82, 0.2] },
      dofAperture: 0.00002,
      onEnter: view({ labels: 'hook', ...B.hook }),
      timeline: lap(9000, (t) => ({ vent: t * 3, flow: t * 2 }), B.hook),
    },
    {
      id: 'two-machines',
      heading: 'Two machines',
      body: 'A Starship launch is two machines stacked. Super Heavy lifts the whole thing off the ground. The ship on top is the part that goes to orbit. Rockets normally throw both away, which is why analysts put a launch at around $100 million. Musk’s target, with both halves flying again, is under $10 million.',
      camera: { position: [2.32, 1.49, 5.7], target: [-1.14, 1.95, 0.5] },
      dofAperture: 0.00002,
      focus: ['Starship · goes to orbit', 'Super Heavy · lifts it off the ground'],
      onEnter: view({ labels: 'machines', ...B.machines }),
      timeline: lap(8000, (t) => ({ stackGap: 0.24 * (0.5 - 0.5 * Math.cos(TAU * t)), flow: t * 2 }), B.machines),
    },
    {
      id: 'easy-part',
      heading: 'The easy part',
      body: 'Catching the booster is the easier half. It never reaches orbit: it turns around and is back at the tower about seven minutes after launch, slow enough to steer into the arms on three engines. SpaceX had already caught boosters three times. A ship had never been caught.',
      camera: { position: [1.2, 3.21, 1.74], target: [-0.25, 3.15, 0.3] },
      dofAperture: 0.00002,
      focus: ['Booster catch point'],
      onEnter: view({ labels: 'easy', ...B.easy }),
      timeline: lap(9000, (t, C) => boosterCatch((t + 0.06) % 1, C), B.easy),
    },
    {
      id: 'plasma',
      heading: '27,000 km/h',
      body: 'The ship comes back from orbit at about 27,000 km/h. At that speed the air in front of it cannot get out of the way. It piles up, heats to thousands of degrees and turns to glowing plasma. Starship meets it belly-first, so all of that heat lands on one side.',
      camera: { position: [-0.01, 3.1, 2.25], target: [-0.5, 3.02, 0.1] },
      dofAperture: 0.00003,
      focus: ['Plasma'],
      onEnter: view({ labels: 'plasma', ...B.plasma }),
      timeline: lap(7000, (t) => ({
        flow: t * 4,
        sRot: 0.35 + 0.02 * Math.sin(TAU * t),
        flapF: 0.2 + 0.06 * Math.sin(TAU * 2 * t),
        flapA: 0.2 + 0.05 * Math.sin(TAU * 2 * t + 1.5),
      }), B.plasma),
    },
    {
      id: 'tiles',
      heading: 'Thousands of tiles',
      body: 'That belly is covered in about 18,000 hexagonal tiles of silica ceramic, each clipped onto pins welded to the steel. Silica is terrible at passing heat along, so a tile’s face can glow like a blowtorch flame while its back stays cool enough to hold in your hand. The steel behind it never feels the fire.',
      camera: { position: [0.74, 3.0, 1.67], target: [0.0, 2.2, 0.0] },
      dofAperture: 0.00008,
      focus: ['Hot face', 'Cool back'],
      onEnter: view({ labels: 'tiles', ...B.tiles }),
      timeline: lap(7000, (t) => ({ flow: t * 3, tileLift: 0.92 + 0.08 * Math.sin(TAU * t) }), B.tiles),
    },
    {
      id: 'skydiver',
      heading: 'Falling like a skydiver',
      body: 'Lower down, with the plasma gone, it falls flat with its belly to the ground, the way a skydiver does. Four flaps, two at the nose and two at the tail, swing in and out to keep it level and steer it toward the pad. The engines are still off.',
      camera: { position: [-0.01, 3.27, 2.29], target: [-0.44, 2.98, 0.09] },
      dofAperture: 0.00003,
      focus: ['Forward flaps', 'Aft flaps'],
      onEnter: view({ labels: 'flaps', ...B.flaps }),
      timeline: lap(6000, (t) => ({
        flow: t * 3,
        sRot: Math.PI / 2 + 0.05 * Math.sin(TAU * t),
        flapF: 0.3 + 0.22 * Math.sin(TAU * 2 * t),
        flapA: 0.25 + 0.2 * Math.sin(TAU * 2 * t + 2.2),
        flapRoll: 0.1 * Math.sin(TAU * 3 * t),
      }), B.flaps),
    },
    {
      id: 'flip-catch',
      heading: 'Flip, then catch',
      body: 'A few hundred metres up, three engines relight and swing it upright. It drops into the open arms and hangs there on two pins. No legs means less weight to haul to orbit and back, and the same arms can set the ship straight down on the pad, ready to be lifted again.',
      camera: { position: [2.39, 3.58, 5.01], target: [-0.62, 3.58, 1.0] },
      dofAperture: 0.00002,
      focus: ['3 engines relit', 'Catch pins'],
      onEnter: view({ labels: 'catch', ...B.catch }),
      timeline: lap(12000, (t, C) => shipCatch(t, C), B.catch),
    },
    {
      id: 'twist',
      heading: 'The twist',
      body: 'So what happened to the other catch? Minutes after launch the booster flagged low fuel and its return burn was cut short. It called off its own catch and was destroyed just above the Gulf. The easy part was lost and the hard part came home. SpaceX has now caught both halves, just not on the same flight.',
      hint: 'Drag to orbit.',
      camera: { position: [2.56, 1.63, -1.07], target: [1.59, 1.79, -7.04] },
      dofAperture: 0.00002,
      freeOrbit: true,
      focus: ['Super Heavy · low on fuel'],
      onEnter: view({ labels: 'twist', ...B.twist }),
      timeline: lap(9000, (t, C) => boosterLoss(t, C), B.twist),
    },
  ],
});
