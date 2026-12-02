import { defineExplainer } from '../../framework/index.js';
import meta from './meta.js';
import { buildFlightRecorder } from './model.js';

// Story (see story.js): the orange box, where it lives, what feeds it, the
// 25-hour loop, the expendable chassis, the armoured onion inside, the crash
// and fire it must survive, the beacon in the sea, and the whole thing running.
//
// Seamless loops: every step drives ONE scalar, setPhase(u); every motion in
// model.js is a whole cycle of it (see the loop notes in model.js's header).

// Pin ALL scene state on entering a step (pre-flight #4).
const view =
  (v, labels = false) =>
  ({ handles }) => {
    handles.set({ view: v });
    handles.setLabels(labels);
  };

function phaseLoop(duration) {
  return ({ tl, handles }) => {
    const s = { t: 0 }; // LOCAL state — never share tween targets across steps
    tl.add(s, { t: 1, duration, ease: 'linear', onUpdate: () => handles.setPhase(s.t) });
  };
}

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildFlightRecorder({ scene });
  },

  steps: [
    {
      id: 'orange',
      heading: 'The black box is orange',
      body: 'This is a flight data recorder, the "black box" from the news. It is painted bright orange with reflective stripes so searchers can spot it in wreckage or on a seabed. Most of it is an ordinary box of electronics, about the size of a shoebox. The part that matters is the armoured cylinder on top. The short tube on its front is a beacon that starts pinging if the recorder ends up underwater.',
      hint: 'Drag to orbit · scroll to look inside.',
      camera: { position: [3.2, 2.5, 5.6], target: [-1.0, 0.72, 0.56] },
      dofAperture: 0.00002,
      focus: ['Crash-survivable memory unit'],
      onEnter: view('hero', 'exterior'),
      timeline: phaseLoop(8000),
    },
    {
      id: 'tail',
      heading: 'It rides in the tail',
      body: 'Airliners carry their recorders far back in the tail, behind the rear pressure bulkhead, because the tail is usually the part of the plane least damaged in a crash. There are two of them side by side. The flight data recorder keeps numbers. Its twin, the cockpit voice recorder, keeps the sound in the cockpit. They are almost identical orange boxes.',
      hint: 'A generic narrow-body airliner, drawn as a ghost.',
      camera: { position: [3.7, 2.2, 2.7], target: [1.1, 1.3, -0.15] },
      dofAperture: 0.00004,
      focus: ['Flight data recorder'],
      onEnter: view('tail', 'tail'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'feed',
      heading: 'It measures nothing itself',
      body: 'A data acquisition unit near the cockpit collects readings from sensors all over the aircraft: airspeed, altitude, control positions, engine settings, hundreds of them on a modern airliner. It packs them into a steady stream of 12-bit numbers, up to 256 every second, and sends that stream down a cable to the tail. Cockpit microphones feed the voice recorder four channels: each pilot, a third crew seat, and one open microphone that hears switches, alarms and the engines.',
      hint: 'Sensor lines and the data stream are drawn as glowing paths. The real wiring runs through the airframe.',
      camera: { position: [0.8, 4.2, 6.2], target: [-1.4, 0.9, 0.3] },
      dofAperture: 0.00002,
      focus: ['Flight data acquisition unit'],
      onEnter: view('data', 'data'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'loop',
      heading: 'A 25-hour loop',
      body: 'The memory is never full and never stops. It holds the last 25 hours of flight, and each new second of data is written over the oldest one. Whatever happened last is always in there. Voice recorders used to keep only two hours. New airliners now have to keep 25 hours of cockpit audio as well.',
      camera: { position: [1.6, 1.8, 3.9], target: [-0.75, 1.3, -0.05] },
      dofAperture: 0.00003,
      focus: ['Write head'],
      onEnter: view('loop', 'loop'),
      timeline: phaseLoop(6000),
    },
    {
      id: 'inside',
      heading: 'Most of it is expendable',
      body: 'Take the cover off and you find ordinary circuit boards: an interface board that reads the incoming data and a power supply. None of it is built to survive a crash. The interface board passes every second of data up one cable into the armoured cylinder, the crash-survivable memory unit. If everything else is destroyed, that cylinder is still the black box.',
      camera: { position: [1.9, 2.7, 3.1], target: [-0.7, 0.45, 0.3] },
      dofAperture: 0.00004,
      focus: ['One cable into the armour'],
      onEnter: view('inside', 'internal'),
      timeline: phaseLoop(5000),
    },
    {
      id: 'layers',
      heading: 'Built like an onion',
      body: 'Inside the orange paint are three layers. A shell of stainless steel takes the blows. Under it is a thick wall of dry-silica insulation, a light, porous material that heat crosses very slowly. Then a thermal block, and in a cavity at the very centre, a small board of memory chips. That board is the only part anyone needs.',
      hint: 'Cut away and slid apart. Layer thicknesses are typical of published designs, not one specific product.',
      camera: { position: [-0.3, 2.4, 3.6], target: [-0.85, 0.72, 0.15] },
      dofAperture: 0.00006,
      focus: ['Memory board'],
      onEnter: view('layers', 'layers'),
      timeline: phaseLoop(8000),
    },
    {
      id: 'survive',
      heading: 'The crash, then the fire',
      body: 'To be certified, the memory unit must survive a 3,400 g impact, a jolt that briefly makes it weigh 3,400 times its own weight, and then an hour in a 1,100 °C fire. The steel takes the hit. In the fire, the silica slows the heat to a crawl. Whatever gets through reaches the thermal block, which melts, and melting uses up heat that would otherwise warm the chips. The memory at the centre stays cool enough to read.',
      hint: 'The heat is drawn, not simulated. There are also crush, pierce, deep-sea and a 10-hour 260 °C oven test.',
      camera: { position: [0.7, 2.15, 3.3], target: [-0.05, 0.8, 0.12] },
      dofAperture: 0.00006,
      focus: ['Memory stays cool'],
      onEnter: view('survive', 'survive'),
      timeline: phaseLoop(9000),
    },
    {
      id: 'sea',
      heading: 'If it lands in the sea',
      body: 'Water switches the beacon on. It sends a 37.5 kHz ping once a second, far above human hearing but easy for a hydrophone to pick up. It keeps going for at least 90 days, from as deep as 6,000 metres. Search ships listen for it, then divers or a remote submersible bring the recorder up.',
      hint: 'The rings are drawn far slower and smaller than real sound in water.',
      camera: { position: [1.7, 2.0, 5.6], target: [-1.75, 0.5, 0.2] },
      dofAperture: 0.00003,
      focus: ['Beacon · 37.5 kHz, one ping a second'],
      onEnter: view('sea', 'sea'),
      timeline: phaseLoop(4000),
    },
    {
      id: 'run',
      heading: 'Everything burns except the memory',
      body: 'Put back together, it simply listens. The data stream arrives from the front of the plane, the boards pass it into the armour, and the loop keeps the last 25 hours, flight after flight, in case it is ever needed. After an accident, investigators open the memory unit, lift the board out and read it in a lab.',
      hint: 'Drag to orbit.',
      camera: { position: [-3.0, 2.6, 4.7], target: [-0.85, 0.7, -0.54] },
      freeOrbit: true,
      dofAperture: 0.00002,
      onEnter: view('run', false),
      timeline: phaseLoop(5000),
    },
  ],
});
