// A real SHA-256 (FIPS 180-4) that keeps its working: every block's padded
// bytes, its 64-word message schedule, the eight registers before each of the
// 64 rounds (and after the last), and the chaining value in and out. The scene
// draws these numbers directly, so every tile on screen is the true value.
//
// The constants are derived, not pasted: the starting values are the first 32
// bits of the fractional parts of the square roots of the first 8 primes, the
// round constants the same for the cube roots of the first 64 primes
// ("nothing up my sleeve" numbers). scripts check the output against node's
// crypto, so a precision slip here would fail loudly.

const rotr = (x, n) => (x >>> n) | (x << (32 - n));

const PRIMES = [];
for (let n = 2; PRIMES.length < 64; n++) {
  if (PRIMES.every((p) => n % p)) PRIMES.push(n);
}
const frac32 = (v) => Math.floor((v - Math.floor(v)) * 4294967296) >>> 0;
export const IV = PRIMES.slice(0, 8).map((p) => frac32(Math.sqrt(p)));
export const K = PRIMES.map((p) => frac32(Math.cbrt(p)));

export const wordBytes = (w) => [w >>> 24, (w >>> 16) & 255, (w >>> 8) & 255, w & 255];

export function sha256Trace(input) {
  const len = input.length;
  const total = Math.ceil((len + 9) / 64) * 64;
  const p = new Array(total).fill(0);
  input.forEach((b, i) => (p[i] = b));
  p[len] = 0x80;
  const bits = len * 8; // < 2^32 for everything we draw
  [bits >>> 24, (bits >>> 16) & 255, (bits >>> 8) & 255, bits & 255].forEach((b, i) => (p[total - 4 + i] = b));

  const blocks = [];
  let H = IV.slice();
  for (let o = 0; o < total; o += 64) {
    const W = new Array(64);
    for (let t = 0; t < 16; t++) {
      W[t] = ((p[o + 4 * t] << 24) | (p[o + 4 * t + 1] << 16) | (p[o + 4 * t + 2] << 8) | p[o + 4 * t + 3]) >>> 0;
    }
    for (let t = 16; t < 64; t++) {
      const a = W[t - 15];
      const b = W[t - 2];
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    const regs = [[a, b, c, d, e, f, g, h]];
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const T1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const T2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + T1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (T1 + T2) >>> 0;
      regs.push([a, b, c, d, e, f, g, h]);
    }
    const Hout = H.map((x, i) => (x + regs[64][i]) >>> 0);
    const msgBytes = Math.max(0, Math.min(64, len - o));
    blocks.push({
      bytes: p.slice(o, o + 64),
      msgBytes, // message bytes in this block; the rest is padding
      mark: len >= o && len < o + 64 ? len - o : -1, // index of the 0x80 byte
      last: o + 64 === total, // carries the 8-byte length in bytes 56..63
      W,
      regs,
      Hin: H,
      Hout,
    });
    H = Hout;
  }
  return { len, bits, blocks, digest: H.flatMap(wordBytes) };
}

export const ascii = (s) => Array.from(s, (c) => c.charCodeAt(0));
export const hexBytes = (h) => Array.from({ length: h.length / 2 }, (_, i) => parseInt(h.slice(2 * i, 2 * i + 2), 16));
export const toHex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
