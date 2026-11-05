// Generate the library's cover plates — one clean render per explainer, used
// by the home page grid.
//
//   node scripts/make-plates.mjs [--port=5174] [--only=jet-engine,gps] [--step=1]
//
// The home page is a storefront for a real-time 3D library, so the cards show
// the actual machines rather than type. These are captured the same
// deterministic way review-shots.mjs and make-thumbnails.mjs capture anything:
// activate the step, wait for the camera fly-to to settle, then pause the loop
// and seek it to a fixed lap fraction. Same command, same pixels.
//
// Output: public/plates/<id>-3d-animation.jpg (referenced as
// /plates/<id>-3d-animation.jpg, lazy-loaded). The suffix is deliberate —
// see scripts/prerender.mjs's plateFile() — keep the two in sync.
// Re-run after adding an explainer, or after any visual change to an existing
// one — the plate is the only part of the library that goes stale on its own.
import { chromium } from 'playwright';
import { mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (name, dflt) =>
  (args.find((a) => a.startsWith(`--${name}=`)) ?? '').split('=')[1] ?? dflt;

const PORT = flag('port', '5174');
const ONLY = flag('only', '');
const STEP = Number(flag('step', '1')) - 1; // hero step: the finished product shot
const FRAC = Number(flag('frac', '0.45'));
// An explicit --step/--frac is someone iterating on one plate by hand, so it
// beats the table below; without it the table beats the default.
const STEP_GIVEN = args.some((a) => a.startsWith('--step='));
const FRAC_GIVEN = args.some((a) => a.startsWith('--frac='));
const OUT = 'public/plates';

// Per-explainer hero overrides. Step 1 is the right plate for almost every
// explainer, but each step's camera is composed to push its subject into the
// right two-thirds, clear of the text panel. The plate hides that panel, so on
// a few scenes the deliberate offset reads as dead space instead. Where a
// later step frames better WITHOUT changing the in-app camera, pin it here —
// otherwise a plain `make-plates.mjs` run silently reverts the fix.
const OVERRIDES = {
  // step 1 is a small globe in the right third, mostly Pacific from the plate's
  // phase. Step 7 in August fills the card with the subcontinent: green India,
  // the rain belt over it and the monsoon winds streaming in.
  seasons: { step: 7, frac: 0.6 },
  // step 1 is a thin open-frame printer in the right third with a tall spool,
  // mostly dead space on a card. Step 5's nozzle-tip macro (glowing bead,
  // stacked bead cross-sections) spans the card and is the explainer's image.
  '3d-printer': { step: 5, frac: 0.3 },
  // step 1 is two small sealed chips pushed into the right third: on a card it
  // reads as a pair of grey squares in dead space. Step 5 at 30% is the image
  // this explainer is about: eight ARM decoders lit at once beside the x86
  // ribbon finding its boundaries one by one, spanning the card.
  'risc-vs-cisc': { step: 5, frac: 0.3 },
  // step 1 is a low dark server box under two chat bubbles — the bubbles
  // own the card. Step 2 at 60% is the explainer's idea in one frame: the
  // open node with all 80 weight sheets risen over its 8 GPUs.
  llm: { step: 2, frac: 0.6 },
  // step 1 is a sealed grey console in the right third — a featureless box on
  // a panel-less card. Step 4's meaning space (clusters + king/queen arrows)
  // is the explainer's image and stays inside the card.
  nlp: { step: 4, frac: 0.6 },
  // step 1 is a sealed charcoal box in the right third — dead space on a
  // panel-less card. Step 4 (cover off, four scope screens over the board) is
  // the whole AC → DC → AC chain in one frame.
  'ac-dc-conversion': { step: 4, frac: 0.3 },
  // step 1 is a small dark car in the right third with no smoke — dead space
  // on a card. Step 7 has the whole idea in one frame: smoke over and under
  // the car, warm/blue wings, and the three downforce arrows.
  'race-car-downforce': { step: 7, frac: 0.3 },
  // step 1 is a thin white stick on a pale slab in the right third — dead
  // space on a card. Step 3 at 30% is the explainer's idea in one frame: the
  // cutaway tip broadcasting rings into the lit touch grid.
  'apple-pencil': { step: 3, frac: 0.3 },
  // step 1 is a lone red car in the right third with empty road to its left.
  // Step 3 at 30% (second detection sweep, lines fully drawn) is the idea in
  // one frame: the car under its camera's view cone, edge points and fitted
  // lane lines glowing down the road.
  'adas-lane-assist': { step: 3, frac: 0.3 },
  // step 1 is a car seen from behind with empty road to its left. Step 3 is
  // the explainer's own image: the sent and echo sawtooths with the bold
  // pitch-gap arrow, the car ahead behind them.
  'automatic-emergency-braking': { step: 3, frac: 0.3 },
  // step 1 is a small rig in the left half of a panel-less card. Step 6 at 30%
  // (the headform meeting a full bag that is already venting) is the idea in one frame.
  airbag: { step: 6, frac: 0.3 },
  // step 1 is right, but the default mid-lap frac catches the head halfway
  // through its turn — window pointing away, so the card is a featureless
  // black can. frac 0.02 holds it just off zero, window square to camera.
  lidar: { frac: 0.02 },
  // step 1 pushes the crust block into the right third for the text panel;
  // step 4's section cut fills the card and shows the P and S rings mid-flight.
  earthquake: { step: 4, frac: 0.2 },
  // step 1 is a plain globe in the right third — reads as any planet. Step 2's
  // octant  (true-scale layers, glowing core) is the explainer's image.
  'inside-the-earth': { step: 2 },
  // step 1 is the shop counter pushed into the right-hand third for the text
  // panel, so on a panel-less card the left half is dead black and the three
  // little objects shrink to nothing. Step 2 is the image this explainer is
  // actually about: the NPCI switch at the centre with the bank vaults on their
  // radial spokes, filling the frame and legible as one machine at card size.
  'upi-payments': { step: 2, frac: 0.45 },
  // step 1 is the SEALED cylinder shot nearly down its own axis: on a
  // panel-less card that is a gold disc with a key in it, which could be a
  // door handle or a dial. Step 3 is the cut-away — five spring/driver/key-pin
  // stacks over the lit shear line — the one frame that says "inside a lock"
  // at thumbnail size.
  'pin-tumbler-lock': { step: 3, frac: 0.55 },
  // step 1 is the whole 13-unit table pushed right for the panel: on a card it
  // is a thin strip in dead space. Step 4 is the explainer's image: the index
  // wall with the bees + honey lines lit and their matches glowing, the web of
  // pages filling the left of the card.
  'google-search': { step: 4, frac: 0.6 },
  // step 1 is framed for the app: pushed hard right AND dropped down the frame
  // so the hero title clears it, which on a panel-less card leaves the whole
  // upper-left empty. Step 6 is the same complete system from a wider, flatter
  // camera with no drop — Sun, all eight orbits, Saturn's rings legible at card
  // size.
  'solar-system': { step: 6 },
  // step 1 pushes the whole rig into the right two-thirds for the panel, so
  // the card is half empty and the rack is a thin line between two tyres.
  // Step 5 is the idea itself: the magnified valve slice mid-twist (one set of
  // grooves glowing with pressure) above the pinion tower and toothed rack.
  'power-steering': { step: 5, frac: 0.15 },
  // step 1 frames the rig in the right-hand third for the app's text panel, so
  // on a panel-less card the left half is dead black and the column shrinks to a
  // sliver. Step 4 is the same rig with the time-rate lattice lit: the stacked
  // clock planes fill the frame edge to edge and the warm crowding at the bottom
  // reads as "spacetime, bent" at thumbnail size. frac 0.1 holds the capsule at
  // the top of the column instead of catching it mid-fall.
  gravity: { step: 4, frac: 0.1 },
  // step 1 sits the whole machine in the right-hand third - correct in the app,
  // where the text panel owns the left, but it leaves the card half empty.
  // Step 8 is the same sealed, running machine framed wider: aluminium snail,
  // cast-iron snail and the shaft between them, legible as a turbo at card size.
  turbocharger: { step: 8 },
  // step 1 is the sealed case, and at card size a dull aluminium cylinder could
  // be a muffler or an air tank - there is no machine visible in it at all.
  // Step 2 lifts the case off and shows the whole nested train in one shot:
  // converter, the two clutch drums, both planetary sets and the copper output
  // shaft, each member in its own tint, legible as a gearbox at thumbnail size.
  'automatic-transmission': { step: 2 },
  // step 1 is a sealed metal tile, and shrunk to a card it is a featureless
  // silver rectangle that could be a laptop or a box. Step 3 floats the lid
  // off the die: silver lid, green substrate, colour-coded floorplan — read
  // as "a CPU, opened" at thumbnail size.
  cpu: { step: 3 },
  // step 1 is the sealed card, and every card-view camera in this explainer is
  // offset hard right to clear the copy panel — on a panel-less plate that
  // leaves the left half of the frame empty around a dark slab. Step 3 is the
  // board with the cooler off, and it fills the frame edge to edge: green PCB,
  // the bare violet die dead centre, the ring of memory chips, gold PCIe
  // fingers and the perforated bracket — legible as a graphics card, opened,
  // at thumbnail size. frac 0.5 catches the sway at dead centre.
  gpu: { step: 3, frac: 0.5 },
  // step 1 aims well left of the plant so the copy panel clears it, which on a
  // panel-less card strands the whole lower-right corner. Step 9 is the same
  // sealed, running station from the opposite bearing and nearly fills the
  // frame: containment dome, open turbine hall and cooling-tower plume all
  // legible left-to-right at thumbnail size.
  'nuclear-power-plant': { step: 9 },
  // the plaque is flat, so EVERY camera in this explainer is offset right to
  // clear the copy panel and none of them re-centre on a panel-less plate.
  // Step 3 is the tightest of them: the code fills the card edge to edge, all
  // three finders read, and the mint timing lines and alignment square say
  // "a QR code, taken apart" rather than just "a QR code".
  'qr-code': { step: 3, frac: 0.45 },
  // step 1 is the right opening beat but the wrong card: a shut stainless box
  // is a white rectangle that could be an oven, a fridge or a cupboard. Step 2
  // drops the door and rolls the racks out — plates, glasses and the dispenser,
  // instantly legible as a dishwasher at thumbnail size.
  dishwasher: { step: 2 },
  // step 1 is a painted white cylinder, and at card size that is a boiler, an
  // air receiver or a water softener - nothing says heater. Step 2 opens the
  // wedge on the whole unit: foam sandwich, glass-lined tank, and the red-over-
  // blue water column that IS the story, legible at thumbnail size.
  'electric-water-heater': { step: 2 },
  // step 1 sits the engine high-left with the plume running off-frame; the
  // sealed-and-running finale is the same editorial beat, framed tighter.
  'rocket-engine': { step: 9 },
  // the sealed phone renders small and lost; the exploded electrode stack
  // fills the frame and actually shows what a touchscreen is.
  touchscreen: { step: 3 },
  // step 1 is a flat phone lying on a flat plinth, and with the panel hidden
  // the two slabs read as two phones. The enlarged module fills the frame with
  // voice coil, springs and light cone — the thing worth clicking on.
  'smartphone-camera': { step: 3 },
  // step 1 is the sealed lobby wall — correct as an opening beat, but as a
  // card it is a blank white wall with two shut doors and no machine in it.
  // Step 2 ghosts the concrete and shows the whole thing: car, ropes, sheave,
  // counterweight.
  elevator: { step: 2 },
  // step 1 is the right beat, but its turntable makes a full revolution per
  // lap, so the default 0.45 frac catches the projector from behind — a grey
  // box with a vent on it and no lens. frac 0 is the pose the step's camera
  // was actually composed for: lens and beam toward the viewer.
  projector: { frac: 0.02 },
  // step 1 is the whole two-machine corridor, which needs the width the text
  // panel normally eats — with the panel hidden the laptop and rack shrink to
  // two specks with a dead band between them. Step 5 is the open application
  // sled: board, heatsink and memory filling the frame, which is the image
  // worth clicking on.
  website: { step: 5 },
  // every step here is composed hard right for the panel, so step 1's wide
  // hero leaves a third of the card empty once the panel is hidden. Step 2 is
  // the close pass over the district: buildings, park and the expressway X
  // filling the frame, which is what the card needs to say "3D city map".
  'google-maps': { step: 2, frac: 0.55 },
  // step 1 is a plain amber bottle in the right third — on a panel-less card it
  // could be any bottle. Step 2 at 10% is the cut-in-half pump mid-press: spring,
  // both balls, soap running up the stem and the dose swelling on the nozzle.
  'soap-dispenser': { step: 2, frac: 0.1 },
};

mkdirSync(OUT, { recursive: true });

const ids = readdirSync('src/explainers', { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join('src/explainers', d.name, 'meta.js')))
  .map((d) => d.name)
  .filter((id) => !ONLY || ONLY.split(',').includes(id));

if (!ids.length) {
  console.error('no explainers matched');
  process.exit(1);
}

const browser = await chromium.launch({
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-webgl'],
});

// same settle poll as review-shots: activate()'s fly-to races the section
// IntersectionObserver, so wait for the camera to actually stop moving
async function waitForCameraSettle(pg, { timeoutMs = 4000, intervalMs = 140 } = {}) {
  let prev = null;
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const pos = await pg.evaluate(() => window.__hiw.stage.camera.position.toArray());
    if (prev && Math.hypot(pos[0] - prev[0], pos[1] - prev[1], pos[2] - prev[2]) < 0.001) return;
    prev = pos;
    await pg.waitForTimeout(intervalMs);
  }
}

const failed = [];
for (const id of ids) {
  const ov = OVERRIDES[id] ?? {};
  const step = STEP_GIVEN || ov.step === undefined ? STEP : ov.step - 1;
  const frac = FRAC_GIVEN || ov.frac === undefined ? FRAC : ov.frac;

  // A fresh page per explainer: replaying a pause+seek()ed looped timeline
  // wedges the anime engine (see review-shots.mjs), so these pages are
  // single-use by design.
  const page = await browser.newPage({
    viewport: { width: 480, height: 300 },
    deviceScaleFactor: 1.5,
  });
  try {
    await page.goto(`http://localhost:${PORT}/#/${id}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__hiw?.stepRuntimes?.length > 0, null, {
      timeout: 60000,
    });
    await page.waitForTimeout(1600); // studio env map + lazy chunk

    // clean plate: no page chrome, no CSS2D callouts
    await page.addStyleTag({
      content: `.player-hero,.steps,.rail,.back-link,.scroll-hint,.callout{display:none!important}
                body{overflow:hidden}`,
    });

    const ok = await page.evaluate((k) => {
      const step = document.querySelectorAll('.step')[k];
      if (!step) return false;
      step.scrollIntoView({ block: 'center' }); // rule 9: layout before render
      window.__hiw.activate(k);
      return true;
    }, step);
    if (!ok) throw new Error(`step ${step + 1} out of range`);

    await page.waitForTimeout(200);
    await waitForCameraSettle(page);

    await page.evaluate(
      ([k, f]) => {
        const rt = window.__hiw.stepRuntimes[k];
        if (rt?.tl) {
          // loop:true timelines report a ~1e12 duration sentinel;
          // iterationDuration is the real lap
          const lap = rt.tl.iterationDuration ?? rt.tl.duration;
          rt.tl.pause();
          rt.tl.seek(lap * f);
        }
      },
      [step, frac],
    );
    await page.waitForTimeout(160);

    await page.screenshot({ path: join(OUT, `${id}-3d-animation.jpg`), quality: 62, type: 'jpeg' });
    console.log(`ok   ${id}${ov.step || ov.frac ? `  (override: step ${step + 1})` : ''}`);
  } catch (e) {
    failed.push(id);
    console.error(`FAIL ${id}: ${e.message.split('\n')[0]}`);
  }
  await page.close();
}

await browser.close();
console.log(
  `\n${ids.length - failed.length}/${ids.length} plates in ${OUT}` +
    (failed.length ? ` — failed: ${failed.join(', ')}` : ''),
);
if (failed.length) process.exit(1);
