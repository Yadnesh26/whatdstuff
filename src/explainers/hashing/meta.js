export default {
  id: 'hashing',
  title: 'How Hashing Works',
  summary:
    'Two letters or a whole film go into SHA-256 and exactly 32 bytes come out, the same 32 every time, and one changed letter re-rolls nearly all of them. Inside, a 64-byte block is stirred through 64 rounds of shifting, rotating and adding until there is no way back. Then the famous family: MD5 and SHA-1, both broken, and the 9.2 quintillion tries it took to break SHA-1.',
  accent: '#3fe0c5',
  // one-line teardown for the library card
  spec: '64-byte blocks · 8 registers · 64 rounds · 32-byte digest · MD5 / SHA-1 / SHA-256 / SHA-3',
  // part names, so search finds this machine by what is inside it
  keywords:
    'hash hashing hash function sha-256 sha256 sha-2 sha-1 sha1 md5 sha-3 keccak digest checksum fingerprint avalanche effect collision shattered preimage one-way padding merkle damgard compression function rounds password hashing git bitcoin',
  categories: ['electronics', 'communications'],
};
