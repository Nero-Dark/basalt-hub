import { describe, it, expect, afterEach } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  verifyMinisign,
  sha256File,
  hashMatches,
  parseSha256Sidecar,
  parseGitHubDigest,
  parseManifestEntry,
  BASALT_MINISIGN_PUBLIC_KEY,
} from '../electron/lib/verify';

// --- real v0.9.0 release fixtures (jesdga95/basalt), base64-embedded so the
// --- tests need no network: release.json + its minisign signature exactly as
// --- published, plus the key pinned in docs/release-manifest.md.
const REAL_MANIFEST_B64 =
  'ewogICJzY2hlbWEiOiAxLAogICJ2ZXJzaW9uIjogIjAuOS4wIiwKICAidGFnIjogInYwLjkuMCIs' +
  'CiAgImNvbW1pdCI6ICJlMDEzYTc5YjNhNTk4NjMwNzg0YzcxNmYwNThhMGRiMTE4NWU5ZjJlIiwK' +
  'ICAibWluX2RyaXZlciI6IDU4MCwKICAiYXNzZXRzIjogWwogICAgewogICAgICAibmFtZSI6ICJi' +
  'YXNhbHQtdjAuOS4wLWxpbnV4LWFybTY0LnRhci5neiIsCiAgICAgICJwbGF0Zm9ybSI6ICJsaW51' +
  'eC1hcm02NCIsCiAgICAgICJzaXplIjogOTkyODg4MDMsCiAgICAgICJzaGEyNTYiOiAiYTAzNDk3' +
  'Y2EyNWVjODljOTE2MDIwMWIwZDNkMGRkMzQyZDBhZTMxM2JlMDZlZGZmMjk5YmYzNjk3NzBiNjg0' +
  'YSIsCiAgICAgICJjdWRhX3ZlcnNpb24iOiAiMTMuMC4yIgogICAgfSwKICAgIHsKICAgICAgIm5h' +
  'bWUiOiAiYmFzYWx0LXYwLjkuMC1saW51eC14NjQudGFyLmd6IiwKICAgICAgInBsYXRmb3JtIjog' +
  'ImxpbnV4LXg2NCIsCiAgICAgICJzaXplIjogMTAxNjM4ODAxLAogICAgICAic2hhMjU2IjogIjdm' +
  'Yzc5ZmQzZmQ4OGYzN2NjOGQzMzI3Y2I4MDY3MTgwMjBhYzUzZDMxNmViN2I1MjkwMTMwMmM3Mjlj' +
  'NGUzN2MiLAogICAgICAiY3VkYV92ZXJzaW9uIjogIjEzLjAuMiIKICAgIH0sCiAgICB7CiAgICAg' +
  'ICJuYW1lIjogImJhc2FsdC12MC45LjAtd2luZG93cy1hcm02NC56aXAiLAogICAgICAicGxhdGZv' +
  'cm0iOiAid2luZG93cy1hcm02NCIsCiAgICAgICJzaXplIjogOTU3NTMwOTEsCiAgICAgICJzaGEy' +
  'NTYiOiAiMjllN2ZhNTVmMjIzMmExNTA5NjNkZWRjZTA1YjIxNjM0Njc5Mzg5YzZjZjRkN2U0YTFh' +
  'MTUzNWY0MDk3OTQwNiIsCiAgICAgICJjdWRhX3ZlcnNpb24iOiAiMTMuNS4wIgogICAgfSwKICAg' +
  'IHsKICAgICAgIm5hbWUiOiAiYmFzYWx0LXYwLjkuMC13aW5kb3dzLXg2NC56aXAiLAogICAgICAi' +
  'cGxhdGZvcm0iOiAid2luZG93cy14NjQiLAogICAgICAic2l6ZSI6IDk2ODM5ODAyLAogICAgICAi' +
  'c2hhMjU2IjogIjdmZWYyNDVmZWM4ZDhhNWU3NWRmMmI1NzIzZmM1NTAwNzMwNWVlZDI0ODQ4NWUx' +
  'MDAxYWVjNjY3YjIzYjU2ODUiLAogICAgICAiY3VkYV92ZXJzaW9uIjogIjEzLjAuMiIKICAgIH0K' +
  'ICBdCn0K';

const REAL_MINISIG_B64 =
  'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIG1pbmlzaWduIHNlY3JldCBrZXkKUlVS' +
  'aEEySWFJWmRqcWtac1NkTjVnaVBSTDhqL1JOT2hKT2dCLytuMGEvSUlXTTd0SXpJM1g4WHZBcFE5' +
  'c0p2dlJkVFl6bm1hWTdiRWsyWlJMUElmelUxcTZlcXBad2hpSHc0PQp0cnVzdGVkIGNvbW1lbnQ6' +
  'IGJhc2FsdCB2MC45LjAKNmFqMXlhV3pEL1lxTHF1V0UwT1Nzb05jMGxQazh5MVhCY214dE4wcDBu' +
  'RWtIUDRjYW9xZWkwcEFrK0hESW9OS21YRmdPd21zQlJQNktIQnU1OENzRHc9PQo=';

const REAL_MANIFEST = Buffer.from(REAL_MANIFEST_B64, 'base64');
const REAL_MINISIG = Buffer.from(REAL_MINISIG_B64, 'base64').toString('utf8');

// --- synthetic minisign 2.x ("ED" prehashed) signing, mirroring the C code ---

function makeKey() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pk = Buffer.from((publicKey.export({ format: 'jwk' }) as { x: string }).x, 'base64url');
  const keynum = crypto.randomBytes(8);
  // PubkeyStruct: alg[2] ("Ed") + keynum[8] + pk[32]
  const pubB64 = Buffer.concat([Buffer.from('Ed', 'ascii'), keynum, pk]).toString('base64');
  return { privateKey, keynum, pubB64 };
}

/** Build a minisign 2.x signature file text for `message` the way minisign -S does. */
function signMinisig(message: Buffer, privateKey: crypto.KeyObject, keynum: Buffer, trusted: string, alg = 'ED'): string {
  // "ED": the file signature covers BLAKE2b-512 of the message
  const digest = crypto.createHash('blake2b512').update(message).digest();
  const sig = crypto.sign(null, digest, privateKey);
  // SigStruct: alg[2] + keynum[8] + sig[64]
  const sigStruct = Buffer.concat([Buffer.from(alg, 'ascii'), keynum, sig]);
  // the global signature binds the file signature to the trusted comment
  const globalSig = crypto.sign(null, Buffer.concat([sig, Buffer.from(trusted, 'utf8')]), privateKey);
  return [
    'untrusted comment: signature from minisign secret key',
    sigStruct.toString('base64'),
    `trusted comment: ${trusted}`,
    globalSig.toString('base64'),
    '',
  ].join('\n');
}

describe('verifyMinisign — synthetic signatures', () => {
  it('verifies a well-formed prehashed Ed25519 signature', () => {
    const key = makeKey();
    const message = Buffer.from('basalt archive contents', 'utf8');
    const sigText = signMinisig(message, key.privateKey, key.keynum, 'basalt v0.9.0');
    expect(verifyMinisign(message, sigText, key.pubB64)).toEqual({ ok: true });
  });

  it('accepts CRLF line endings', () => {
    const key = makeKey();
    const message = Buffer.from('x', 'utf8');
    const sigText = signMinisig(message, key.privateKey, key.keynum, 'trailing comment').replace(/\n/g, '\r\n');
    expect(verifyMinisign(message, sigText, key.pubB64)).toEqual({ ok: true });
  });

  it('rejects a tampered message', () => {
    const key = makeKey();
    const message = Buffer.from('original', 'utf8');
    const sigText = signMinisig(message, key.privateKey, key.keynum, 'c');
    const tampered = Buffer.concat([message, Buffer.from('!', 'utf8')]);
    expect(verifyMinisign(tampered, sigText, key.pubB64)).toEqual({ ok: false, reason: 'signature' });
  });

  it('rejects a swapped trusted comment (global signature binding)', () => {
    const key = makeKey();
    const message = Buffer.from('m', 'utf8');
    const sigText = signMinisig(message, key.privateKey, key.keynum, 'basalt v0.9.0');
    const swapped = sigText.replace('trusted comment: basalt v0.9.0', 'trusted comment: evil v0.9.0');
    expect(verifyMinisign(message, swapped, key.pubB64)).toEqual({ ok: false, reason: 'comment-signature' });
  });

  it('rejects a signature made by another key (keynum mismatch)', () => {
    const signer = makeKey();
    const other = makeKey();
    const message = Buffer.from('m', 'utf8');
    const sigText = signMinisig(message, signer.privateKey, signer.keynum, 'c');
    expect(verifyMinisign(message, sigText, other.pubB64)).toEqual({ ok: false, reason: 'key-mismatch' });
  });

  it('rejects the legacy non-prehashed "Ed" format, like minisign does by default', () => {
    const key = makeKey();
    const message = Buffer.from('m', 'utf8');
    const sigText = signMinisig(message, key.privateKey, key.keynum, 'c', 'Ed');
    expect(verifyMinisign(message, sigText, key.pubB64)).toEqual({ ok: false, reason: 'unsupported-alg' });
  });

  it('rejects a malformed signature file', () => {
    const key = makeKey();
    const message = Buffer.from('m', 'utf8');
    const sigText = signMinisig(message, key.privateKey, key.keynum, 'c');
    expect(verifyMinisign(message, sigText.split('\n').slice(0, 2).join('\n'), key.pubB64)).toEqual({
      ok: false,
      reason: 'malformed',
    });
    expect(verifyMinisign(message, 'not a signature file\n', key.pubB64)).toEqual({ ok: false, reason: 'malformed' });
  });
});

describe('verifyMinisign — real v0.9.0 release fixture', () => {
  it('verifies the published release.json signature with the pinned key', () => {
    expect(verifyMinisign(REAL_MANIFEST, REAL_MINISIG)).toEqual({ ok: true });
  });

  it('rejects a one-byte change to the manifest', () => {
    const tampered = Buffer.from(REAL_MANIFEST);
    tampered[tampered.length - 2] = tampered[tampered.length - 2] === 0x30 ? 0x31 : 0x30; // flip a digit in "}"
    expect(verifyMinisign(tampered, REAL_MINISIG)).toEqual({ ok: false, reason: 'signature' });
  });

  it('extracts the archive entry from the real manifest', () => {
    const entry = parseManifestEntry(REAL_MANIFEST.toString('utf8'), 'basalt-v0.9.0-windows-x64.zip');
    expect(entry).toEqual({ sha256: '7fef245fec8d8a5e75df2b5723fc55007305eed248485e1001aec667b23b5685', size: 96839802 });
    expect(parseManifestEntry(REAL_MANIFEST.toString('utf8'), 'no-such-archive.zip')).toBeNull();
  });
});

describe('parseSha256Sidecar (astral-sh/uv format)', () => {
  it('parses "<hash>  <filename>"', () => {
    expect(parseSha256Sidecar('4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f  uv-x86_64-pc-windows-msvc.zip\n')).toBe(
      '4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f',
    );
  });

  it('accepts a bare hash and upper-case hex', () => {
    expect(parseSha256Sidecar('ABCDEF0123456789abcdef0123456789abcdef0123456789abcdef0123456789')).toBe(
      'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
    );
  });

  it('refuses a sidecar that names a different file', () => {
    expect(
      parseSha256Sidecar('4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f  uv-other.zip', 'uv-x86_64-pc-windows-msvc.zip'),
    ).toBeNull();
    // without an expected name the reference is still usable
    expect(
      parseSha256Sidecar('4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f  uv-other.zip'),
    ).toBe('4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f');
  });

  it('returns null for text with no hash', () => {
    expect(parseSha256Sidecar('404 not found')).toBeNull();
    expect(parseSha256Sidecar('')).toBeNull();
    expect(parseSha256Sidecar('sha256:4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f')).toBeNull();
  });
});

describe('parseGitHubDigest', () => {
  it('extracts the hex from "sha256:<hex>"', () => {
    expect(parseGitHubDigest('sha256:7fef245fec8d8a5e75df2b5723fc55007305eed248485e1001aec667b23b5685')).toBe(
      '7fef245fec8d8a5e75df2b5723fc55007305eed248485e1001aec667b23b5685',
    );
  });

  it('returns null for anything else', () => {
    expect(parseGitHubDigest(undefined)).toBeNull();
    expect(parseGitHubDigest('')).toBeNull();
    expect(parseGitHubDigest('sha512:abc')).toBeNull();
    expect(parseGitHubDigest('sha256:xyz')).toBeNull();
  });
});

describe('parseManifestEntry', () => {
  const manifest = JSON.stringify({
    schema: 1,
    version: '0.9.0',
    tag: 'v0.9.0',
    assets: [{ name: 'basalt-v0.9.0-windows-x64.zip', platform: 'windows-x64', size: 100, sha256: 'aa'.repeat(32), cuda_version: '13.0.2' }],
  });

  it('parses a schema-1 manifest entry', () => {
    expect(parseManifestEntry(manifest, 'basalt-v0.9.0-windows-x64.zip')).toEqual({ sha256: 'aa'.repeat(32), size: 100 });
  });

  it('refuses an unknown schema', () => {
    expect(parseManifestEntry(manifest.replace('"schema":1', '"schema":2'), 'basalt-v0.9.0-windows-x64.zip')).toBeNull();
  });

  it('refuses malformed JSON, a missing entry and a bad digest', () => {
    expect(parseManifestEntry('{not json', 'x')).toBeNull();
    expect(parseManifestEntry(manifest, 'other.zip')).toBeNull();
    const bad = JSON.parse(manifest);
    bad.assets[0].sha256 = 'nothex';
    expect(parseManifestEntry(JSON.stringify(bad), 'basalt-v0.9.0-windows-x64.zip')).toBeNull();
  });
});

describe('hashMatches', () => {
  it('compares case-insensitively', () => {
    expect(hashMatches('AB' + 'c'.repeat(62), 'ab' + 'C'.repeat(62))).toBe(true);
    expect(hashMatches('aa'.repeat(32), 'bb'.repeat(32))).toBe(false);
  });
});

describe('sha256File', () => {
  const made: string[] = [];
  afterEach(() => {
    for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  });

  it('hashes a file the same way as an in-memory digest', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-test-'));
    made.push(dir);
    const data = Buffer.from('basalt archive bytes\n'.repeat(1000));
    const file = path.join(dir, 'archive.zip');
    fs.writeFileSync(file, data);
    const expected = crypto.createHash('sha256').update(data).digest('hex');
    expect(await sha256File(file)).toBe(expected);
  });
});