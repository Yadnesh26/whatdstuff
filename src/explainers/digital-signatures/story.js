export default {
  angle:
    'A digital signature is different on every document you sign, because it is computed from the document itself, so it cannot be lifted onto anything else. The padlock in your browser is three of these signatures in a row, ending at a key your phone already had when it left the factory.',
  stat: 'Firefox ships 169 root certificates; 118 of them are trusted for websites, and every padlock it shows ends at one of those 118.',
  button: 'Three signatures. One key you already had.',
  who: 'Anyone who has seen the padlock or "signed by" a thousand times and assumes a digital signature is a picture of a name, like ink on paper.',
  beats: [
    {
      idea: 'Copy a digital signature onto a different document and it fails, because it was computed from the first one.',
      visuals: [
        'two documents in holders on a bench, one signed (a 64-byte tile plate docked under it, lamp green)',
        'a copy of that plate flying onto the other document, whose lamp goes red',
        'a sealed hardware security module sitting beside them',
      ],
    },
    {
      idea: 'Signing starts with a fingerprint: SHA-256 crushes the whole document to 32 bytes, and changing one character changes every byte.',
      visuals: [
        'the document streaming into a SHA-256 block',
        'a 32-tile fingerprint plate rising out of it',
        'one character of the amount changing and all 32 tiles re-rolling',
      ],
    },
    {
      idea: 'The fingerprint goes into a chip holding a 32-byte private key; a 64-byte signature comes out; the key never leaves.',
      visuals: [
        'the module opening to show the chip and its gold 32-tile private key',
        'the fingerprint plate dropping in, the signature plate rising out and docking under the document',
        'the 64-tile public key hovering above the module, computed from the private key',
      ],
    },
    {
      idea: 'Anyone with the public key can check it: fresh fingerprint + signature + public key either pass or fail, and one changed character fails.',
      visuals: [
        'three beams from the public key, the signature and a fresh fingerprint converging on the lamp, which goes green',
        'the amount changing from 1,200 to 9,200, the fingerprint re-rolling, the lamp going red',
      ],
    },
    {
      idea: 'A certificate answers "whose key is this?": a small document binding a name and dates to a public key, signed by someone else.',
      visuals: [
        'a certificate card for shop.example with name, dates and an empty key slot',
        'the public key plate docking into the slot',
        'the issuer\'s signature printing onto the bottom of the card',
      ],
    },
    {
      idea: 'The issuer\'s key has its own certificate, signed by a root, and the root signed itself, which on its own proves nothing.',
      visuals: [
        'three certificate cards stacked: site, intermediate, root',
        'a pulse from each card\'s signature up to the key of the card above, each lamp going green in turn',
        'the root\'s signature looping back to its own key, lamp amber',
      ],
    },
    {
      idea: 'The root is not checked, it is recognised: your device shipped with a list of roots (Firefox: 169, 118 of them for websites).',
      visuals: [
        'a phone with a 13 x 13 grid of 169 tiny root cards above it, the 51 email-only roots dimmed',
        'a beam from the root card to one tile in the grid, which lights, and the root lamp turning green',
      ],
    },
    {
      idea: 'Every padlock is this whole walk, done in milliseconds.',
      visuals: [
        'the full chain checking fast, bottom to top to the store',
        'the phone screen locking its padlock on shop.example',
      ],
    },
  ],
};
