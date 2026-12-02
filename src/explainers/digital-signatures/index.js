import meta from './meta.js';
import { buildDigitalSignatures } from './model.js';
import { defineExplainer } from '../../framework/index.js';
import { clamp01, win } from '../../framework/motion.js';

// Story shape: the signing bench first (a copied signature failing, the
// fingerprint, the chip that signs, the check anyone can run), then the
// certificate chain that says whose key it was, ending at the root store in
// the phone. Every step drives the model through handles.pose(), which resets
// ALL state to defaults before applying the step's own values, so nothing
// leaks between steps. Each lap is one linear tween whose pose at u=0 equals
// the pose at u=1: every flight returns, every lamp fades out, every re-roll
// rolls back. Each step's payoff is held across u=0.30 and u=0.60 — the two
// instants review-shots and the label gate sample.

const loop = (duration, fn) => ({ tl, handles }) => {
  const s = { t: 0 };
  tl.add(s, {
    t: 1,
    duration,
    ease: 'linear',
    onUpdate: () => handles.pose(fn(Math.min(s.t, 0.99999))),
  });
};

const out = (u, a, b) => 1 - win(u, a, b);
const hold = (u, a, b, c, d) => win(u, a, b) * out(u, c, d);
const ramp = (u, a, b) => (u < a || u > b ? -1 : (u - a) / (b - a));

// A copy of A's signature flies onto B, fails there, and flies home.
const hook = (u) => ({
  phase: u,
  docB: 1,
  sigA: 1,
  lampA: 1,
  copy: u < 0.08 ? -1 : u < 0.28 ? (u - 0.08) / 0.2 : u < 0.94 ? 1 : u < 0.995 ? 1 - (u - 0.94) / 0.055 : -1,
  lampBbad: hold(u, 0.28, 0.31, 0.93, 0.95),
});

// One character changes; every byte of the fingerprint re-rolls, and back.
const hash = (u) => ({
  phase: u,
  hash: 1,
  digest: 1,
  flow: 1,
  amount: u >= 0.42 && u < 0.86 ? 1 : 0,
  digFrom: 0,
  digTo: 1,
  digMix: hold(u, 0.44, 0.56, 0.86, 0.96),
  digGlow: 0.8 * (hold(u, 0.43, 0.47, 0.54, 0.6) + hold(u, 0.85, 0.88, 0.94, 0.98)),
});

// Fingerprint in, signature out, key stays.
const sign = (u) => ({
  phase: u,
  hash: 1,
  reveal: 1,
  pub: 1,
  digest: u < 0.86 ? 1 : win(u, 0.86, 0.98),
  digFly: u < 0.04 ? -1 : u < 0.34 ? clamp01((u - 0.04) / 0.3) : u < 0.86 ? 1 : -1,
  keyGlow: hold(u, 0.33, 0.36, 0.42, 0.48),
  sigFly: ramp(u, 0.4, 0.66),
  sigA: u < 0.66 ? 0 : out(u, 0.86, 0.94),
});

// Three inputs, one verdict: green, then tampered, red.
const verify = (u) => ({
  phase: u,
  hash: 1,
  pub: 1,
  sigA: 1,
  digest: 1,
  beams: 1,
  bead: u >= 0.04 && u <= 0.2 ? (u - 0.04) / 0.16 : u >= 0.5 && u <= 0.57 ? (u - 0.5) / 0.07 : -1,
  lampA: hold(u, 0.2, 0.23, 0.4, 0.44),
  amount: u >= 0.44 && u < 0.88 ? 2 : 0,
  flow: hold(u, 0.43, 0.46, 0.52, 0.56),
  digFrom: 0,
  digTo: 2,
  digMix: hold(u, 0.46, 0.52, 0.88, 0.96),
  digGlow: 0.8 * hold(u, 0.45, 0.48, 0.52, 0.56),
  lampAbad: hold(u, 0.57, 0.59, 0.84, 0.88),
});

// The public key docks into a certificate; the issuer's signature prints.
const cert = (u) => ({
  phase: u,
  docs: 0,
  cards: 1,
  pub: 1,
  pubFly: u < 0.04 ? -1 : u < 0.28 ? (u - 0.04) / 0.24 : u < 0.92 ? 1 : u < 0.99 ? 1 - (u - 0.92) / 0.07 : -1,
  leafSig: u < 0.45 ? 0 : u < 0.6 ? (u - 0.45) / 0.15 : u < 0.88 ? 1 : 1 - clamp01((u - 0.88) / 0.04),
});

// Each signature checked against the key on the card above; the root's
// signature loops back to itself.
const chainCards = { docs: 0, cards: 1, chain: 1, pubFly: 1, leafSig: 1 };
const chain = (u) => ({
  phase: u,
  ...chainCards,
  link1: ramp(u, 0.06, 0.24),
  leafOk: hold(u, 0.24, 0.27, 0.9, 0.96),
  link2: ramp(u, 0.3, 0.48),
  intOk: hold(u, 0.48, 0.51, 0.9, 0.96),
  link3: ramp(u, 0.5, 0.56),
  rootAmber: hold(u, 0.56, 0.59, 0.9, 0.96),
});

// The root is found in the phone's store, not checked.
const store = (u) => {
  const ok = hold(u, 0.21, 0.24, 0.88, 0.94);
  return {
    phase: u,
    ...chainCards,
    store: 1,
    leafOk: 1,
    intOk: 1,
    look: ramp(u, 0.04, 0.2),
    match: hold(u, 0.18, 0.22, 0.88, 0.94),
    rootAmber: 1 - ok,
    rootOk: ok,
    screen: u >= 0.25 && u < 0.9 ? 2 : 1,
  };
};

// The whole walk, fast, ending on the padlock.
const run = (u) => ({
  phase: u,
  ...chainCards,
  store: 1,
  link1: ramp(u, 0.04, 0.14),
  leafOk: hold(u, 0.14, 0.16, 0.9, 0.97),
  link2: ramp(u, 0.16, 0.26),
  intOk: hold(u, 0.26, 0.28, 0.9, 0.97),
  look: ramp(u, 0.28, 0.4),
  match: hold(u, 0.38, 0.41, 0.9, 0.97),
  rootOk: hold(u, 0.4, 0.43, 0.9, 0.97),
  screen: u >= 0.44 && u < 0.92 ? 2 : 1,
});

export default defineExplainer({
  ...meta,
  stageOptions: { dof: true },

  buildScene({ scene }) {
    return buildDigitalSignatures({ scene });
  },

  steps: [
    {
      id: 'copy',
      heading: '1 · A signature you cannot move',
      body: 'Both of these payment orders come from the same company. The one on the left is signed: the 64 glowing tiles under it are its signature, one tile per byte, and the lamp says it checks out. Now copy that signature onto the order on the right, tile for tile. The check fails. A digital signature is not a picture of a name that looks the same on every page. It is computed from the page it signs, so it only fits that page.',
      hint: 'Drag to orbit. Every tile is one byte, drawn to scale.',
      camera: { position: [-0.19, 3.15, 9.04], target: [-2.03, 0.89, 0.51] },
      dofAperture: 0.00002,
      focus: ['Check fails'],
      onEnter: ({ handles }) => {
        handles.pose(hook(0));
        handles.setLabels('hook');
      },
      timeline: loop(8000, hook),
    },
    {
      id: 'fingerprint',
      heading: '2 · First, a fingerprint',
      body: 'Signing never starts with the document itself. It starts with SHA-256, a hash function that crushes any input, a one-line note or a 5 GB update, down to exactly 32 bytes. The same document always gives the same 32 bytes. Change one character and every byte changes: watch 1,200.00 become 1,201.00 and the whole plate re-roll. Nobody has ever found two different documents with the same SHA-256 fingerprint, which is what lets 32 bytes stand in for the whole page.',
      camera: { position: [1.17, 2.38, 5.56], target: [-0.37, 0.85, 0.49] },
      dofAperture: 0.00008,
      focus: ['Fingerprint — 32 bytes'],
      onEnter: ({ handles }) => {
        handles.pose(hash(0));
        handles.setLabels('hash');
      },
      timeline: loop(6000, hash),
    },
    {
      id: 'sign',
      heading: '3 · Sealed by a key that never leaves',
      body: 'The private key is just a number: 32 random bytes, here in gold on the chip. Whoever holds it can sign as you, so serious keys live in hardware that will use them but never hand them over. Certificate authorities are required to keep theirs in a hardware security module like this one. The fingerprint goes in, the chip combines it with the key, and a 64-byte signature comes out and docks under the document. Above the box floats the public key, 64 bytes worked out from the private one: easy in that direction, and as far as anyone knows impossible in reverse.',
      hint: 'ECDSA on the P-256 curve: 32-byte key, 64-byte signature.',
      camera: { position: [-1.36, 3.9, 5.71], target: [-2.4, 0.73, 0.47] },
      dofAperture: 0.0001,
      focus: ['Private key — 32 bytes'],
      onEnter: ({ handles }) => {
        handles.pose(sign(0));
        handles.setLabels('sign');
      },
      timeline: loop(7000, sign),
    },
    {
      id: 'verify',
      heading: '4 · Anyone can check it',
      body: 'Checking needs no secrets. Take the public key, the signature, and a fresh fingerprint of the document as it arrived, and run them through the check: the answer is simply true or false. Nothing is unlocked or decrypted. The maths only balances if this signature was made from this exact fingerprint by the matching private key. Now change 1,200 to 9,200 after signing. The fresh fingerprint is a different 32 bytes, and the same signature fails.',
      camera: { position: [-0.5, 3.12, 8.03], target: [-1.85, 0.92, 0.48] },
      dofAperture: 0.00004,
      focus: ['Result'],
      onEnter: ({ handles }) => {
        handles.pose(verify(0));
        handles.setLabels('verify');
      },
      timeline: loop(7000, verify),
    },
    {
      id: 'certificate',
      heading: '5 · Whose key is it?',
      body: 'The check proves a signature was made by whoever holds the matching private key. It cannot tell you who that is. That is what a certificate is for: a small document that says this public key belongs to shop.example, between these two dates, signed by someone else — a certificate authority, once the site has proved it controls the domain. Since March 2026 a web certificate can last at most 200 days, so a stolen key does not stay useful for long.',
      hint: 'Falling to 47 days by 2029.',
      camera: { position: [-0.6, 1.63, 3.84], target: [-0.81, 0.94, 0.13] },
      dofAperture: 0.0001,
      focus: ["Issuer's signature"],
      onEnter: ({ handles }) => {
        handles.pose(cert(0));
        handles.setLabels('cert');
      },
      timeline: loop(7000, cert),
    },
    {
      id: 'chain',
      heading: '6 · A chain of signatures',
      body: 'The site’s certificate was signed by Example Issuing CA 1, an intermediate. To check that signature you need the intermediate’s public key, and that comes on a certificate of its own, signed by a root. Each pulse is one check: a signature tested against the key on the card above it. The root’s certificate is signed by the root itself. On its own that proves nothing, since anyone can sign their own card.',
      camera: { position: [0.26, 2.46, 6.04], target: [-0.92, 1.99, 0.11] },
      dofAperture: 0.00004,
      focus: ['Root — signed itself'],
      onEnter: ({ handles }) => {
        handles.pose(chain(0));
        handles.setLabels('chain');
      },
      timeline: loop(7500, chain),
    },
    {
      id: 'store',
      heading: '7 · The last key was already on your phone',
      body: 'The root is not checked. It is recognised. Your phone and your browser ship with a short list of root certificates called a trust store. Firefox’s holds 169, and 118 of them are trusted to vouch for websites. If the chain ends at one of those, every link is trusted. If it does not, you get a full-page warning instead of the site. That is why root keys are guarded harder than anything else on the web: they are kept offline, in hardware security modules in vaults, and switched on only a few times a year to sign new intermediates.',
      hint: '13 × 13 = 169. The 51 dimmed roots are trusted for email only.',
      camera: { position: [1.95, 2.54, 7.22], target: [0.12, 1.78, 0.09] },
      dofAperture: 0.00003,
      focus: ['Root recognised'],
      onEnter: ({ handles }) => {
        handles.pose(store(0));
        handles.setLabels('store');
      },
      timeline: loop(7500, store),
    },
    {
      id: 'padlock',
      heading: '8 · Every padlock, every time',
      body: 'Open a site and this whole walk happens before the page appears. The server sends its certificate and the intermediate, then signs the handshake with its private key to prove the certificate really is its own. Your phone checks each signature up the chain to a root it already had, and the padlock closes. All of it takes a few milliseconds: three signatures, and one key you already had.',
      hint: 'Drag to orbit.',
      camera: { position: [2.71, 2.67, 6.72], target: [0.69, 1.67, 0.11] },
      dofAperture: 0.00002,
      freeOrbit: true,
      focus: ['Padlock closed'],
      onEnter: ({ handles }) => {
        handles.pose(run(0));
        handles.setLabels('run');
      },
      timeline: loop(4500, run),
    },
  ],
});
