export default {
  id: 'digital-signatures',
  title: 'How Digital Signatures and Certificates Work',
  summary:
    'Copy a digital signature onto a different document and it fails, because it was computed from the first one: a 32-byte fingerprint of the page, sealed by a private key that never leaves its chip. The padlock in your browser is three of those signatures in a row, and the last key in the chain was already on your phone when it left the factory.',
  accent: '#a98bff',
  // one-line teardown for the library card
  spec: 'SHA-256 fingerprint · 64-byte ECDSA signature · site ← intermediate ← root · 118 website roots',
  // part names, so search finds this machine by what is inside it
  keywords:
    'digital signature certificate x.509 tls ssl https padlock public key private key ecdsa rsa sha-256 hash fingerprint certificate authority ca root intermediate chain of trust trust store hsm hardware security module pki code signing',
  categories: ['communications', 'electronics'],
};
