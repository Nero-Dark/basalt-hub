/**
 * Update checking for downloaded model packs — pure logic, no electron
 * imports (unit-tested in tests/model-updates.test.ts).
 *
 * The Hugging Face API (`api/models/<repo>?blobs=true`) reports each file
 * ("sibling") with identity signals of decreasing strength:
 *
 *   1. `lfs.sha256` — sha256 of the file content (older API shapes used
 *      `lfs.oid` for the same value);
 *   2. `blobId` — the git blob hash; changes whenever the file content
 *      changes (for LFS files the pointer embeds the content sha256, so the
 *      blob hash tracks content too);
 *   3. `size` — bytes; the weakest signal (same size, different content is
 *      possible, though rare for multi-GB model packs).
 *
 * `signalFromSibling` picks the strongest signal the API exposes;
 * `comparePackUpdate` compares the signal recorded when the file was
 * downloaded/activated against the current one. Per-file `lastModified` is
 * NOT exposed by the API (only repo-level), so size is the only fallback.
 */

/** What the HF API tells us about one file, strongest signal first. */
export interface PackSignal {
  /** Content identity: lfs.sha256 / lfs.oid, falling back to blobId. */
  hash?: string;
  /** File size in bytes; -1 when the API does not report it. */
  size: number;
}

/** What we recorded in settings when the file was fetched. */
export interface RecordedSignal {
  sourceOid?: string;
  sourceSize?: number;
}

/** 'updated' = the file changed and a re-download is worthwhile;
 *  'same' = unchanged; 'unknown' = not enough signal to tell — callers must
 *  treat it as "no update" so legacy entries never produce false reports. */
export type UpdateVerdict = 'updated' | 'same' | 'unknown';

/**
 * Pull the file-identity signals out of one `siblings` entry of the
 * Hugging Face `?blobs=true` response. Unvalidated network JSON: every field
 * is type-checked before use. Observed shape:
 *   { rfilename: string, size: number, blobId?: string,
 *     lfs?: { sha256?: string, oid?: string, size?: number, pointerSize?: number } }
 */
export function signalFromSibling(entry: unknown): PackSignal {
  if (entry === null || typeof entry !== 'object') return { size: -1 };
  const s = entry as { size?: unknown; blobId?: unknown; lfs?: unknown };
  const size = typeof s.size === 'number' && Number.isFinite(s.size) ? s.size : -1;
  let hash: string | undefined;
  if (s.lfs !== null && typeof s.lfs === 'object' && !Array.isArray(s.lfs)) {
    const lfs = s.lfs as { sha256?: unknown; oid?: unknown };
    // lfs.sha256 is the current field name; lfs.oid is the older API name
    if (typeof lfs.sha256 === 'string' && lfs.sha256 !== '') hash = lfs.sha256;
    else if (typeof lfs.oid === 'string' && lfs.oid !== '') hash = lfs.oid;
  }
  if (!hash && typeof s.blobId === 'string' && s.blobId !== '') hash = s.blobId;
  return hash !== undefined ? { hash, size } : { size };
}

/**
 * Compare the recorded signal against the current one. The content hash wins
 * when both sides have it; otherwise size is the fallback, and only when both
 * sizes are known. Anything else is 'unknown' (never 'updated').
 */
export function comparePackUpdate(recorded: RecordedSignal, current: PackSignal): UpdateVerdict {
  const recOid = typeof recorded.sourceOid === 'string' && recorded.sourceOid !== '' ? recorded.sourceOid : '';
  const curHash = typeof current.hash === 'string' && current.hash !== '' ? current.hash : '';
  const recSize = typeof recorded.sourceSize === 'number' && recorded.sourceSize > 0 ? recorded.sourceSize : -1;
  const curSize = typeof current.size === 'number' && current.size > 0 ? current.size : -1;

  // nothing recorded at all (legacy entry) — never claim an update
  if (!recOid && recSize <= 0) return 'unknown';

  // both sides expose a content hash — the definitive comparison
  if (recOid && curHash) return recOid === curHash ? 'same' : 'updated';

  // weaker fallback: size comparison, only when both sizes are known
  if (recSize > 0 && curSize > 0) return recSize === curSize ? 'same' : 'updated';

  return 'unknown';
}
