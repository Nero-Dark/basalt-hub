/**
 * BLAKE2b-512 (RFC 7693), unkeyed, fixed 64-byte digest — pure JS.
 *
 * minisign's "ED" file signature covers the BLAKE2b-512 of the signed file.
 * node:crypto delegates hashes to the bundled OpenSSL, and Electron's build
 * ships OpenSSL without BLAKE2b — `createHash('blake2b512')` throws there —
 * so the digest is computed here instead. The only inputs are release
 * manifests (~2 KB), so a straightforward BigInt implementation is plenty.
 *
 * Correctness is pinned by tests/blake2b.test.ts: published vectors for the
 * empty string and "abc", plus a differential sweep against node:crypto in
 * environments that do have BLAKE2b (plain Node under vitest).
 */

const MASK64 = (1n << 64n) - 1n;

/** SHA-512's IV — BLAKE2b uses the same one (RFC 7693 §2.6). */
const IV: bigint[] = [
  0x6a09e667f3bcc908n,
  0xbb67ae8584caa73bn,
  0x3c6ef372fe94f82bn,
  0xa54ff53a5f1d36f1n,
  0x510e527fade682d1n,
  0x9b05688c2b3e6c1fn,
  0x1f83d9abfb41bd6bn,
  0x5be0cd19137e2179n,
];

/** Message word permutations, RFC 7693 §2.7 (rounds 10–11 reuse rows 0–1). */
const SIGMA: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
];

function rotr64(x: bigint, n: bigint): bigint {
  return ((x >> n) | (x << (64n - n))) & MASK64;
}

/** Mixing function G, RFC 7693 §3.1 — rotations 32, 24, 16, 63. Mutates v. */
function g(v: bigint[], a: number, b: number, c: number, d: number, x: bigint, y: bigint): void {
  v[a] = (v[a] + v[b] + x) & MASK64;
  v[d] = rotr64(v[d] ^ v[a], 32n);
  v[c] = (v[c] + v[d]) & MASK64;
  v[b] = rotr64(v[b] ^ v[c], 24n);
  v[a] = (v[a] + v[b] + y) & MASK64;
  v[d] = rotr64(v[d] ^ v[a], 16n);
  v[c] = (v[c] + v[d]) & MASK64;
  v[b] = rotr64(v[b] ^ v[c], 63n);
}

/** Compression function F, RFC 7693 §3.2. Updates h in place. */
function compress(h: bigint[], m: bigint[], t: bigint, last: boolean): void {
  const v = h.slice(0, 8).concat(IV);
  v[12] = (v[12] ^ t) & MASK64; // low word of the byte offset
  v[13] = (v[13] ^ (t >> 64n)) & MASK64; // high word (zero for any realistic message)
  if (last) v[14] ^= MASK64;
  for (let round = 0; round < 12; round++) {
    const s = SIGMA[round % 10];
    g(v, 0, 4, 8, 12, m[s[0]], m[s[1]]);
    g(v, 1, 5, 9, 13, m[s[2]], m[s[3]]);
    g(v, 2, 6, 10, 14, m[s[4]], m[s[5]]);
    g(v, 3, 7, 11, 15, m[s[6]], m[s[7]]);
    g(v, 0, 5, 10, 15, m[s[8]], m[s[9]]);
    g(v, 1, 6, 11, 12, m[s[10]], m[s[11]]);
    g(v, 2, 7, 8, 13, m[s[12]], m[s[13]]);
    g(v, 3, 4, 9, 14, m[s[14]], m[s[15]]);
  }
  for (let i = 0; i < 8; i++) h[i] = (h[i] ^ v[i] ^ v[i + 8]) & MASK64;
}

/** The sixteen little-endian 64-bit words of one 128-byte block. */
function blockWords(block: Uint8Array): bigint[] {
  const m: bigint[] = [];
  for (let i = 0; i < 16; i++) {
    let w = 0n;
    for (let b = 7; b >= 0; b--) w = (w << 8n) | BigInt(block[i * 8 + b]);
    m.push(w);
  }
  return m;
}

/**
 * BLAKE2b-512 of `data` (unkeyed) as a 64-byte Buffer.
 *
 * Padding per RFC 7693 §3.3: every full block but the last is compressed as
 * non-final with t = bytes at its end; the final block holds the remaining
 * bytes zero-padded to 128 with t = the total message length. An empty
 * message is a single all-zero final block (t = 0).
 */
export function blake2b512(data: Uint8Array): Buffer {
  const h = IV.slice();
  h[0] = (h[0] ^ 0x01010000n ^ 64n) & MASK64; // parameter block: kk = 0, nn = 64

  const len = data.length;
  const nFull = Math.floor(len / 128);
  const tail = len % 128;

  const nonFinal = tail === 0 ? Math.max(nFull - 1, 0) : nFull;
  for (let i = 0; i < nonFinal; i++) {
    compress(h, blockWords(data.subarray(i * 128, (i + 1) * 128)), BigInt(i + 1) * 128n, false);
  }

  const finalBlock = new Uint8Array(128);
  if (tail === 0) {
    if (len > 0) finalBlock.set(data.subarray((nFull - 1) * 128));
  } else {
    finalBlock.set(data.subarray(nFull * 128));
  }
  compress(h, blockWords(finalBlock), BigInt(len), true);

  // digest: the first 64 bytes of h, little-endian words
  const out = Buffer.alloc(64);
  for (let i = 0; i < 8; i++) {
    let w = h[i];
    for (let b = 0; b < 8; b++) {
      out[i * 8 + b] = Number(w & 0xffn);
      w >>= 8n;
    }
  }
  return out;
}
