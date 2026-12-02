// Told through ONE everyday picture so a non-technical viewer can follow it:
// the server is a kitchen, the PHP worker is the chef, request memory is the
// countertop, global variables are sticky notes pointing at spots on it. The
// real names live in each step's hint line, never in the headline copy.
export default {
  angle:
    'The worst PHP hole in a decade is not in anyone’s website. It is in how PHP closes up after giving up on an order: an emergency exit that skips the tidy-up, and a closing crew that trusts whatever mess it finds. The attacker chose the mess.',
  stat: '14 years: the flawed paths ship in every PHP since 5.4 (2012), the program behind about 7 in 10 websites whose server software is known.',
  button: 'The cleanup trusted the mess.',
  who: 'Anyone who uses websites, saw "governments pull sites offline over PHP bug" in October 2026, and has no tech background.',
  beats: [
    {
      idea: 'Most of the web is cooked by PHP on boxes like this one; visits go in as orders, pages come out, and nobody has to log in to send an order.',
      visuals: [
        'a sealed web server on a plinth, a network cable in its front',
        'order parcels streaming in along the cable and page parcels streaming out',
      ],
    },
    {
      idea: 'Inside, one worker (the chef) handles order after order: each gets a clean counter, the chef leaves sticky notes pointing at things on it, and the tidy-up tears up the notes and wipes the counter.',
      visuals: [
        'the lid off: the worker chip, a board of sticky notes above it, and the countertop of memory cells',
        'a parcel landing and filling the cells, notes drawing lines to cells, a puck walking the four steps "Read order → Cook → Tidy up → Close up", notes torn and counter wiped at Tidy up',
      ],
    },
    {
      idea: 'An upload order can carry many pieces; the attacker stuffs one with thousands of tiny ones and PHP writes every one down, so the memory gauge climbs to its limit.',
      visuals: ['a parcel bursting into a flurry of paper slips that pile over the counter', 'a memory gauge needle climbing into the limit zone'],
    },
    {
      idea: 'At the limit PHP drops everything and jumps straight to closing up, skipping the tidy-up, so the counter stays half-built and the notes still point at it.',
      visuals: [
        'the alarm beacon flashing and the front row of cells left half-built',
        'the puck leaping in an arc from "Read order" straight to "Close up", with "Cook" and "Tidy up" struck out',
      ],
    },
    {
      idea: 'Closing up reads the notes as if everything were finished; one points into the half-built mess, where the attacker’s words landed, and the server follows them.',
      visuals: [
        'a red card on the counter reading "OPEN THE BACK DOOR"',
        'a dot running along the sticky note’s line to the red card, then a red line into the chef chip and the front display turning red',
      ],
    },
    {
      idea: 'Second flaw: after some crashes the counter is wiped but one note survives; the next order lands on that spot, and an early check follows the old note to it.',
      visuals: [
        'the counter wiping while one note’s line stays, blinking',
        'a new parcel landing the red card exactly where the stale line points, and a dot following it',
      ],
    },
    {
      idea: 'These paths only run when something goes wrong, so nobody walked them for 14 years until AI-assisted audits in August 2026; the fix pauses at a safe point and tidies up first.',
      visuals: [
        'the gauge reaching the limit and the puck stopping at a green safe-point gate instead of leaping',
        'the puck going on to Tidy up: every note torn up, the slips gone, the counter wiped',
      ],
    },
    {
      idea: 'Close it up: update PHP.',
      visuals: ['the sealed server again, orders in and pages out fast, the display reading patched'],
    },
  ],
};
