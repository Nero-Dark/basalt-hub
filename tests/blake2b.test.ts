import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { blake2b512 } from '../electron/lib/blake2b';

/** node:crypto can compute BLAKE2b-512 only where OpenSSL has it (plain Node, not Electron). */
const hasBlake2b = (() => {
  try {
    crypto.createHash('blake2b512');
    return true;
  } catch {
    return false;
  }
})();

/** Deterministic pseudo-random bytes, so the differential sweep is reproducible. */
function bytes(length: number): Buffer {
  return Buffer.from(Array.from({ length }, (_, i) => (i * 37 + 11) & 0xff));
}

describe('blake2b512', () => {
  it('matches the published vectors (empty string and "abc")', () => {
    expect(blake2b512(Buffer.from('')).toString('hex')).toBe(
      '786a02f742015903c6c6fd852552d272912f4740e15847618a86e217f71f5419' +
        'd25e1031afee585313896444934eb04b903a685b1448b755d56f701afe9be2ce',
    );
    expect(blake2b512(Buffer.from('abc')).toString('hex')).toBe(
      'ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d1' +
        '7d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923',
    );
  });

  it('matches node:crypto across block boundaries (0–300 bytes, plus multi-KB)', () => {
    if (!hasBlake2b) return; // no BLAKE2b in this runtime; the vectors above pin correctness
    for (let len = 0; len <= 300; len++) {
      const data = bytes(len);
      expect(blake2b512(data).toString('hex'), `length ${len}`).toBe(
        crypto.createHash('blake2b512').update(data).digest('hex'),
      );
    }
    for (const len of [1024, 4096, 8192]) {
      const data = bytes(len);
      expect(blake2b512(data).toString('hex'), `length ${len}`).toBe(
        crypto.createHash('blake2b512').update(data).digest('hex'),
      );
    }
  });
});
