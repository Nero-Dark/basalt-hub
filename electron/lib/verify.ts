import fs from 'node:fs';
import crypto from 'node:crypto';
import { blake2b512 } from './blake2b';

/**
 * Verification of downloaded artifacts before they are used.
 *
 * Everything here is capability-driven: an artifact is verified when upstream
 * actually publishes a reference for it, and never against an invented one.
 * The references used:
 *
 * - jesdga95/basalt releases carry `release.json` — a manifest with the
 *   SHA-256 (and size) of every archive — plus its minisign signature
 *   `release.json.minisig` (format and pinned key: docs/release-manifest.md
 *   in the engine repo). The manifest is the strongest reference: the
 *   signature is checked first, the hashes are only trusted once it passes.
 * - The GitHub releases API attaches a post-upload `digest` ("sha256:…") to
 *   every asset. Used as a fallback when a release publishes no manifest.
 * - astral-sh/uv publishes a `<archive>.sha256` sidecar next to every
 *   archive (sha256sum format: "<hash>  <filename>").
 *
 * minisign (2.x, Ed25519) is verified in pure JS — node:crypto for Ed25519,
 * blake2b.ts for the prehash (Electron's OpenSSL has no BLAKE2b) —
 * zero new dependencies. Signature file layout (jedisct1/minisign, sig_load):
 *   line 1: "untrusted comment: …"   (ignored, untrusted)
 *   line 2: base64(SigStruct) = alg[2] + keynum[8] + sig[64]
 *   line 3: "trusted comment: …"
 *   line 4: base64(globalSig) — Ed25519 over sig[64] || trustedComment
 * With alg "ED" (prehashed, the minisign 2.x default) the file signature is
 * an Ed25519 signature over BLAKE2b-512(file). Legacy "Ed" signatures are
 * refused, exactly like minisign itself refuses them without -l.
 */

/** minisign public key pinned in jesdga95/basalt docs/release-manifest.md.
 *  Rotating it requires a release of the hub, same as the engine repo states. */
export const BASALT_MINISIGN_PUBLIC_KEY =
  'RWRhA2IaIZdjqpYwsI09d0kn79OedZqql6BE0BIpxuM49IRvLdET+a65';

/** DER prefix of an Ed25519 SPKI public key (SubjectPublicKeyInfo, alg id 1.3.101.112). */
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

export type VerifyFailReason =
  | 'malformed' // signature file or key not parsable
  | 'unsupported-alg' // not an "ED" (prehashed Ed25519) signature
  | 'key-mismatch' // signature was not made by the pinned key
  | 'signature' // Ed25519 signature over the file does not verify
  | 'comment-signature'; // trusted comment is not bound by the signature

export type VerifyResult = { ok: true } | { ok: false; reason: VerifyFailReason };

function decodeB64(s: string): Buffer | null {
  const t = s.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(t)) return null;
  try {
    return Buffer.from(t, 'base64');
  } catch {
    return null;
  }
}

/**
 * Verify a minisign 2.x detached signature (prehashed Ed25519 format) over
 * `message` against the pinned public key. Pure: takes bytes/text in, returns
 * a pass/fail decision with a reason out.
 */
export function verifyMinisign(message: Buffer, sigFileText: string, pinnedKeyB64 = BASALT_MINISIGN_PUBLIC_KEY): VerifyResult {
  const lines = sigFileText.split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  if (lines.length < 2 || !lines[0].startsWith('untrusted comment: ')) return { ok: false, reason: 'malformed' };

  const sigStruct = decodeB64(lines[1]);
  if (!sigStruct) return { ok: false, reason: 'malformed' };
  // SigStruct: alg[2] + keynum[8] + sig[64]. Only the prehashed "ED" format is
  // accepted — legacy "Ed" and SLH-DSA are refused, like minisign itself does.
  if (sigStruct.subarray(0, 2).toString('ascii') !== 'ED') return { ok: false, reason: 'unsupported-alg' };
  if (sigStruct.length !== 74 || lines.length < 4 || !lines[2].startsWith('trusted comment: '))
    return { ok: false, reason: 'malformed' };
  const sigKeynum = sigStruct.subarray(2, 10);
  const sig = sigStruct.subarray(10);

  const globalSig = decodeB64(lines[3]);
  if (!globalSig || globalSig.length !== 64) return { ok: false, reason: 'malformed' };

  // trusted comment minus the prefix and at most one trailing \r (minisign's trim())
  let trusted = lines[2].slice('trusted comment: '.length);
  if (trusted.endsWith('\r')) trusted = trusted.slice(0, -1);

  // PubkeyStruct: alg[2] + keynum[8] + pk[32]
  const pinned = decodeB64(pinnedKeyB64);
  if (!pinned || pinned.length !== 42 || pinned.subarray(0, 2).toString('ascii') !== 'Ed')
    return { ok: false, reason: 'malformed' };
  if (!sigKeynum.equals(pinned.subarray(2, 10))) return { ok: false, reason: 'key-mismatch' };
  const pk = pinned.subarray(10);

  let pkObj: crypto.KeyObject;
  try {
    pkObj = crypto.createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, pk]), format: 'der', type: 'spki' });
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  // "ED" format: the file signature covers BLAKE2b-512 of the message (keyless,
  // 64-byte output). Computed in pure JS (blake2b.ts) — Electron's OpenSSL has
  // no BLAKE2b, so node:crypto cannot do it inside the app.
  const digest = blake2b512(message);
  if (!crypto.verify(null, digest, pkObj, sig)) return { ok: false, reason: 'signature' };
  // the global signature binds the file signature to the trusted comment
  if (!crypto.verify(null, Buffer.concat([sig, Buffer.from(trusted, 'utf8')]), pkObj, globalSig))
    return { ok: false, reason: 'comment-signature' };
  return { ok: true };
}

/** SHA-256 of a file, streamed (archives are ~100 MB). */
export async function sha256File(filePath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  await new Promise<void>((resolve, reject) => {
    const rs = fs.createReadStream(filePath);
    rs.on('data', (d) => hash.update(d));
    rs.on('end', () => resolve());
    rs.on('error', reject);
  });
  return hash.digest('hex');
}

/** Case-insensitive comparison of two hex digests. */
export function hashMatches(actual: string, expected: string): boolean {
  return actual.toLowerCase() === expected.toLowerCase();
}

/**
 * Parse a sha256sum-style sidecar ("<hash>  <filename>", as published by
 * astral-sh/uv). Returns the lowercase hash, or null when the text holds no
 * usable reference — including when it names a different file than expected.
 */
export function parseSha256Sidecar(text: string, expectedFileName?: string): string | null {
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^([a-fA-F0-9]{64})(?:\s+(.*\S))?\s*$/);
    if (!m) continue;
    const name = m[2]?.trim();
    if (expectedFileName && name && name !== expectedFileName) return null;
    return m[1].toLowerCase();
  }
  return null;
}

/** Extract the sha256 from a GitHub releases API asset `digest` ("sha256:<hex>"). */
export function parseGitHubDigest(digest?: string): string | null {
  if (typeof digest !== 'string') return null;
  const m = digest.match(/^sha256:([a-fA-F0-9]{64})$/);
  return m ? m[1].toLowerCase() : null;
}

/**
 * Look up one archive in a basalt `release.json` manifest (schema 1, see
 * docs/release-manifest.md). Returns null when the manifest is not usable:
 * unknown schema, malformed JSON, no entry for the asset, or a bad digest.
 */
export function parseManifestEntry(manifestText: string, assetName: string): { sha256: string; size?: number } | null {
  let data: unknown;
  try {
    data = JSON.parse(manifestText);
  } catch {
    return null;
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return null;
  const root = data as Record<string, unknown>;
  if (root.schema !== 1 || !Array.isArray(root.assets)) return null;
  const entry = root.assets.find(
    (a: unknown) => a !== null && typeof a === 'object' && (a as Record<string, unknown>).name === assetName,
  ) as Record<string, unknown> | undefined;
  if (!entry || typeof entry.sha256 !== 'string' || !/^[a-fA-F0-9]{64}$/.test(entry.sha256)) return null;
  return { sha256: entry.sha256.toLowerCase(), size: typeof entry.size === 'number' ? entry.size : undefined };
}