import { defineExplainer } from '../../framework/index.js';
import { profileTable, win, TAU } from '../../framework/motion.js';
import meta from './meta.js';
import { buildInstantGeyser } from './model.js';

// Zoom-in / reveal: the sealed egg on its wall, the 3-litre tank inside, the
// element and its plumes, the low-in / high-out plumbing, the reason it is not
// really instant, the snap-disc thermostat, and the valve that drips while it
// heats. Re-solidify for a fast free-orbit finale.
//
// Seamless loops: every phase scalar (flow, rise, back) advances a WHOLE number
// of cycles per lap; every duty/boundary curve is built from smoothstep windows
// or sin() terms that read the same at u = 0 and u = 1.

const breathe = (u) => 0.5 - 0.5 * Math.cos(u * TAU);
// on between a..b, off between c..d — 0 at both ends of the lap
const duty = (u, a, b, c, d) => win(u, a, b) - win(u, c, d);

// Pin ALL scene state on entering a step — reveal, labels AND every pose
// scalar including the yaw — so either scroll direction lands the same frame.
const pin =
  ({ labels = false, ...over }) =>
  ({ handles }) => {
    handles.set({
      reveal: 1,
      spin: 0,
      flow: 0,
      draw: 0,
      heat: 0,
      rise: 0,
      plume: 0,
      warm: 1,
      cline: 0,
      cool: 0.35,
      snap: 0,
      lamp: 0,
      valve: 0,
      back: 0,
      backOn: 0,
      drip: 0,
      kick: 0,
      ...over,
    });
    handles.setLabels(labels);
  };

// One LOCAL tween state per step timeline driving one linear lap.
const lap =
  (duration, drive) =>
  ({ tl, handles }) => {
    const s = { t: 0 };
    tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.set(drive(s.t)) });
  };

// Step 5: a hard draw for half the lap, then a trickle. The flow phase follows
// that speed profile but still advances exactly 3 whole circuits per lap.
const drawRate = (u) => 0.12 + 0.88 * duty(u, 0.03, 0.09, 0.46, 0.53);
const drawTable = profileTable(drawRate, 3);
// the cold layer climbs while the draw outruns the element, then sinks back
const clineAt = (u) => 0.04 + 0.8 * (win(u, 0.06, 0.5) - win(u, 0.55, 0.97));

// Step 6: contacts open (snap 1) from ~0.42 to ~0.86, each change a quick snap.
const snapAt = (u) => duty(u, 0.42, 0.445, 0.86, 0.885);
// Follow-through on the contact arm only (never on `snap`, which also drives the
// element and lamp): a small overshoot just after it is flung open, and one
// bounce off the fixed contact just after it snaps shut. Narrow Gaussians, each
// centre > 10 widths from the lap ends, so the wrap pose is untouched.
const bump = (u, at, w) => Math.exp(-(((u - at) / w) ** 2));
const kickAt = (u) => 0.02 * bump(u, 0.452, 0.006) + 0.04 * bump(u, 0.893, 0.005);

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildInstantGeyser({ scene });
  },

  steps: [
    {
      id: 'sealed',
      heading: 'The egg on the bathroom wall',
      body: 'Two pipes out of the bottom, two small lamps on the front, and the word "instant" on the box. You switch it on, wait under a minute, and the tap runs hot. There is no flame and nothing that moves — just 3,000 watts going into something sealed behind a plastic cover.',
      hint: 'Drag to orbit · scroll to look inside.',
      camera: { position: [1.25, 2.44, 5.38], target: [-0.97, 1.61, 1.02] },
      dofAperture: 0.00003,
      onEnter: pin({ reveal: 0, lamp: 1, labels: 'exterior' }),
      // a slow rock, not a turntable: the pipes and valve stay in view
      timeline: lap(9000, (t) => ({ reveal: 0, lamp: 1, spin: 0.2 * Math.sin(t * TAU) })),
    },
    {
      id: 'inside',
      heading: 'Inside: a three-litre bottle',
      body: 'Take the cover away and most of the space goes to one tank, about the size of a big water bottle: three litres. It is steel, lined with fused glass or made of stainless, so hot water can sit in it for years without rusting through. Everything that matters enters through one plate bolted under its floor — the heating element, both pipes, and a magnesium rod that corrodes so the tank does not have to.',
      camera: { position: [0.48, 2.52, 3.77], target: [-0.7, 1.85, 0.72] },
      dofAperture: 0.00006,
      focus: ['Inner tank — 3 litres'],
      onEnter: pin({ labels: 'inside', heat: 0.6, plume: 0.45, lamp: 1 }),
      timeline: lap(7000, (t) => ({ rise: t * 3, heat: 0.6, plume: 0.45, lamp: 1 })),
    },
    {
      id: 'element',
      heading: 'A kettle element, folded twice',
      body: 'The element is a resistance wire packed inside a copper tube, bent into two tall hairpins that reach most of the way up the tank. It turns 3,000 watts into heat — enough to warm all three litres by 35 °C in about two and a half minutes. Water touching the copper warms, gets a little lighter, and rises. So the hottest water always collects first, right under the lid.',
      camera: { position: [0.12, 1.89, 1.94], target: [-0.28, 1.76, 0.54] },
      dofAperture: 0.00012,
      focus: ['Heating element — 3,000 W'],
      onEnter: pin({ labels: 'heat', heat: 1, plume: 1, lamp: 1, cool: 0.55 }),
      timeline: lap(4800, (t) => ({ rise: t * 3, heat: 1, plume: 1, lamp: 1, cool: 0.55 })),
    },
    {
      id: 'plumbing',
      heading: 'Cold goes in low, hot comes out high',
      body: 'Open a hot tap and mains pressure pushes cold water in through a short pipe at the bottom, where a capped diffuser spreads it sideways instead of letting it jet up and stir the tank. The outlet pipe does the opposite: it runs all the way up, so its open end sits just under the lid. Every litre you draw is taken off the top, from the hottest layer, while cold slides in underneath.',
      camera: { position: [-0.09, 2.1, 2.7], target: [-0.44, 1.76, 0.54] },
      dofAperture: 0.00008,
      focus: ['Inlet diffuser', 'Drinks from the top'],
      onEnter: pin({ labels: 'flow', draw: 1, heat: 1, plume: 0.5, lamp: 1 }),
      timeline: lap(7200, (t) => ({ flow: t * 3, draw: 1, rise: t * 3, heat: 1, plume: 0.5, lamp: 1 })),
    },
    {
      id: 'not-instant',
      heading: 'Not instant — just ahead of you',
      body: 'Here is the catch in the name. To warm a shower’s 8 litres a minute by 25 °C as it flows past would take about 14 kW. This draws 3 kW, roughly all a 16-amp socket can give, and that only keeps up with under 2 litres a minute. So it heats three litres before you ask. Open the tap hard and the cold boundary climbs toward the outlet; ease back to a trickle and the element catches up.',
      hint: 'It is why the manual says to start with the hot tap at minimum flow.',
      camera: { position: [0.38, 1.92, 2.73], target: [-0.48, 1.79, 0.66] },
      dofAperture: 0.0001,
      focus: ['Hot / cold boundary'],
      onEnter: pin({ labels: 'draw', draw: 1, heat: 1, plume: 0.5, lamp: 1, cline: clineAt(0), cool: 0.15 }),
      timeline: lap(9000, (t) => ({
        flow: drawTable.at(t) / TAU,
        draw: 1,
        cline: clineAt(t),
        cool: 0.15,
        rise: t * 3,
        heat: 1,
        plume: 0.5,
        lamp: 1,
      })),
    },
    {
      id: 'thermostat',
      heading: 'A disc that snaps at the set point',
      body: 'Clipped to the side of the tank is a thermostat with a bimetal disc inside: two metals bonded together that expand at different rates. When the steel under it reaches the set temperature, the disc snaps from one curve to the other, drives a ceramic pin, and the pin pushes a contact open. The element goes cold. Once the water drops about 5 °C, the disc snaps back. Below it sits a second switch set hotter, the thermal cut-out: if the thermostat ever fails and the water overheats, it trips open and stays open until someone presses its red reset button.',
      camera: { position: [0.19, 1.88, 1.38], target: [0.26, 1.75, 0.45] },
      dofAperture: 0.0002,
      focus: ['Bimetal disc', 'Contacts'],
      onEnter: pin({ labels: 'thermostat', heat: 1, plume: 0.6, lamp: 1, warm: 0.88 }),
      timeline: lap(5600, (t) => {
        const snap = snapAt(t);
        const on = 1 - snap;
        return {
          snap,
          kick: kickAt(t),
          heat: on,
          lamp: on,
          plume: 0.6 * on,
          rise: t * 2,
          // warms while the element runs, eases off while it rests
          warm: t < 0.43 ? 0.88 + 0.12 * (t / 0.43) : 1 - 0.12 * ((t - 0.43) / 0.57),
        };
      }),
    },
    {
      id: 'drip',
      heading: 'Why it drips while it heats',
      body: 'Water grows as it warms: three litres heated from 20 to 55 °C need about 40 millilitres more room. The valve on the cold pipe will not let that push back into the supply — a non-return disc holds it shut. With nowhere else to go, pressure builds until it lifts a spring-loaded seat in the side of the valve, and the extra water leaves as a drip. A geyser that drips only while it heats is doing exactly what it should.',
      hint: 'Never plug or remove this valve — it is the tank’s only way out.',
      camera: { position: [0.46, 0.88, 1.07], target: [0.16, 0.76, 0.53] },
      dofAperture: 0.00025,
      focus: ['Relief spring', 'Drip outlet'],
      onEnter: pin({ labels: 'valve', heat: 1, lamp: 1, backOn: 1 }),
      timeline: lap(5200, (t) => ({
        heat: 1,
        lamp: 1,
        backOn: 1,
        back: t * 2,
        valve: duty(t, 0.28, 0.38, 0.78, 0.88) + 0.04 * breathe(t * 2) * duty(t, 0.38, 0.4, 0.76, 0.78),
        drip: t,
      })),
    },
    {
      id: 'run',
      heading: 'Three litres ahead of you',
      body: 'A tank the size of a water bottle, a 3,000-watt hairpin, a disc that snaps at the set point and a valve that weeps when the water grows. It is not instant. It just keeps three litres hot before you ask for them, and hands you the top layer first.',
      hint: 'Drag to orbit while it runs.',
      camera: { position: [-3.38, 2.29, 4.29], target: [-0.9, 1.62, -0.01] },
      dofAperture: 0.00003,
      freeOrbit: true,
      onEnter: pin({ reveal: 0, lamp: 1 }),
      // a wide rock, not a full turn: a whole revolution parks the heater behind
      // its own wall panel for half the lap
      timeline: lap(4200, (t) => ({ reveal: 0, lamp: 1, spin: 0.55 * Math.sin(t * TAU) })),
    },
  ],
});
