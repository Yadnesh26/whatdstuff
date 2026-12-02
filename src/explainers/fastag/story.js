// Phase 0 artifact — written BEFORE the model (add-explainer skill, Phase 0).
// Pure data, no imports, never bundled: the registry globs only meta.js and
// index.js. This is the record of what the explainer is FOR, and the contract
// the model must satisfy.
//
// SCOPE NOTE: `upi-payments` already tells the NPCI hub-and-spoke story (how
// banks edit ledgers on a switch's say-so). This explainer touches the bank
// chain in ONE beat only, for the single point that matters at a toll: the
// barrier never waits for it. Everything else is the radio and the road.
//
// Sources (researched 2026-11-28): NETC Procedural Guidelines v1.7/v2.1
// (IHMCL/NPCI) — lane controller checks the tag against an exception list the
// acquirer refreshes every 10 min; plazas send transactions within ~10 min;
// issuer non-response = "deemed accepted". IHMCL RFID tag spec — passive,
// tamper-destructive windshield label, ≤50 cm². Vendor tag sheet — Class-1
// Gen-2 / ISO 18000-6C, 96-bit TID + 96-bit EPC. Indian readers run at
// 865–867 MHz. NHAI ETC-lane procedure — keep under 40 km/h in a barrier
// lane. PIB, Nov 2026 — barrier-less MLFF (RFID + ANPR) live since 1 May 2026
// at Choryasi (Gujarat); the plaza count differs by source (6 in Aug, 7–9 by
// Nov 2026), so the copy says "several".
export default {
  angle:
    'Your FASTag has no battery and no money in it. It is a sticker-thin mirror: ' +
    'the toll reader\'s own radio wave powers the chip, and the chip answers by ' +
    'flickering how much of that wave bounces back. And the barrier lifts before ' +
    'your bank has heard a thing — it only checks a list. The money follows minutes later.',

  stat:
    'At 60 km/h a car spends about a third of a second in the reader\'s beam — ' +
    'long enough for the gantry to read the tag roughly 60 times, one read every 10 cm of road.',

  button: 'No battery. No money. No waiting.',

  who: 'Anyone who has rolled through a toll lane, watched the barrier lift, and wondered how a sticker paid.',

  beats: [
    {
      idea: 'A toll is a gantry, a barrier and a sticker behind your mirror; you roll in, it lifts, you are charged.',
      visuals: [
        'a sedan rolling into a toll lane under an overhead gantry with a reader panel above the lane',
        'the white FASTag sticker on the inside of the windshield, top-centre behind the mirror',
        'the boom barrier lifting before the car reaches it',
      ],
    },
    {
      idea: 'Peel the sticker apart and there is no battery: a printed face, a flat aluminium antenna with a speck of chip at its centre, and an adhesive cut to tear itself apart if you peel it off.',
      visuals: [
        'an enlarged floating copy of the tag, sealed, linked to the real one on the glass',
        'its layers separating: printed face, etched aluminium meander antenna on clear film, the chip, a slit tamper adhesive',
      ],
    },
    {
      idea: 'The reader pours out a steady 865 MHz wave; the antenna catches a sliver of it, and that sliver is the chip\'s only power.',
      visuals: [
        'wavefronts streaming from the gantry reader down onto the windshield',
        'current flowing along the antenna arms into the chip, the chip waking (glowing)',
      ],
    },
    {
      idea: 'The chip cannot transmit; it answers by switching its antenna between soaking up and reflecting the wave — a mirror flashing a 96-bit ID back at the reader.',
      visuals: [
        'the chip toggling, the reflected wave travelling back UP to the reader in on/off bursts',
        'a 96-cell bit grid filling in as the bursts arrive',
      ],
    },
    {
      idea: 'The barrier does not ask your bank anything. A lane computer checks the ID against a local blocklist (refreshed every 10 minutes) and lifts the arm in a fraction of a second.',
      visuals: [
        'the lane-controller cabinet with a list on its screen, a scan bar finding the ID NOT on it',
        'the boom lifting, the slowed car rolling through',
      ],
    },
    {
      idea: 'Only after you have gone does the money move: plaza → the plaza\'s bank → NPCI\'s NETC switch → your bank, which debits you and texts you.',
      visuals: [
        'an empty lane, then a message packet leaving the booth and hopping across four server nodes',
        'the issuer node flashing the debit, a reply returning — car long gone',
      ],
    },
    {
      idea: 'So the barrier was never needed. India\'s new barrier-free gantries read the tag at full speed — 60 reads in a third of a second — while a camera reads your plate as a second witness.',
      visuals: [
        'two lanes of cars at 60 km/h passing under a gantry with no booth or barrier',
        'a comb of read marks laid on the road under each windshield, ~10 cm apart',
        'the ANPR camera flashing each number plate as it passes',
      ],
    },
  ],
};
