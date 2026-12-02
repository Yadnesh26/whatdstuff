export default {
  angle:
    'A hash is a fingerprint you cannot run backwards. Two letters or a whole film go into SHA-256 and exactly 32 bytes come out. The same input always gives the same 32 bytes, and one changed letter changes about half of the 256 bits. The machine that does this is just 64 rounds of shifting, rotating and adding, and when it finishes, the information you would need to go back is gone.',
  stat: 'Breaking SHA-1 took 9,223,372,036,854,775,808 SHA-1 computations (2^63) in 2017. MD5 now breaks in about a second on an ordinary PC.',
  button: 'Same in, same out. Never back.',
  who: 'Anyone who has seen a "SHA-256 checksum" next to a download, or heard that sites store a hash of your password instead of the password itself, and wondered what a hash actually is.',
  beats: [
    {
      idea: 'Any input, any size, always comes out as exactly 32 bytes.',
      visuals: [
        'a sealed SHA-256 unit on a plinth with an intake slot on the left and an output slot on the right',
        'a 2-tile tape ("hi") feeding in, then a 43-tile tape (the quick brown fox sentence)',
        'the same-size 32-tile digest plate coming out each time, with its real hex value on a readout',
      ],
    },
    {
      idea: 'Same input, same output; change one letter and about half the output bits flip.',
      visuals: [
        'the fox sentence tape with "dog" changing to "cog" (one tile)',
        'all 32 digest tiles re-rolling to the real new digest',
        'a readout counting the flipped bits: 123 of 256',
      ],
    },
    {
      idea: 'Inside, the input is padded into a 64-byte block: the message, a 0x80 byte, zeros, and the message length.',
      visuals: [
        'the lid lifting off the unit to show the internals',
        'the 43 message tiles landing in a 16-word x 4-byte block grid',
        'the 0x80 marker, the zero tiles, and the length tiles (0x158 = 344 bits) filling the rest',
      ],
    },
    {
      idea: 'Eight 32-bit registers, A to H, get mixed for 64 rounds; each round shifts them along and rewrites A and E from one word of the message.',
      visuals: [
        'eight register columns of 4 tiles, labelled A to H, holding the real working values',
        'each round the columns sliding one slot right, H dropping out, new A and E glowing in under the mixer',
        'a 64-slot message-schedule strip with the current word lit, and a round counter ticking 0 to 63',
      ],
    },
    {
      idea: 'At the end the mixed registers are added onto the starting values; the sum is the digest, and every add wraps round and throws away its carry, so there is no way back.',
      visuals: [
        'the eight registers dropping onto the eight starting values (the H row) and summing',
        'the summed row lighting up as the 32-byte digest and sliding out of the output slot',
        'the 64-byte block beside the 32-byte digest, to scale',
      ],
    },
    {
      idea: 'Longer inputs are cut into more blocks; each block\'s result becomes the next block\'s starting values.',
      visuals: [
        'a two-block message: block 1 in the tray, 64 fast rounds, the H row updating',
        'block 2 sliding in and mixing on top of block 1\'s result',
        'the final digest coming out only after the last block',
      ],
    },
    {
      idea: 'The famous family: MD5 (16 bytes), SHA-1 (20), SHA-256 (32), SHA-3-256 (32, a different sponge design); the first two are broken.',
      visuals: [
        'a rack of four digest plates drawn to scale, each with its name, year and real digest of the fox sentence',
        'red lamps on MD5 and SHA-1, green on SHA-256 and SHA-3',
      ],
    },
    {
      idea: 'Broken means a collision: in 2017 two different PDFs were made with the same SHA-1, after 9.2 quintillion SHA-1 computations; SHA-256 still tells them apart.',
      visuals: [
        'two different PDF cards feeding the rack in turn',
        'the SHA-1 plate staying exactly the same for both (38762cf7...)',
        'the SHA-256 plate re-rolling between the two',
      ],
    },
    {
      idea: 'Every checksum, password check and Git commit is this machine running: same in, same out, never back.',
      visuals: ['the sealed unit running fast, tapes in, digests out'],
    },
  ],
};
