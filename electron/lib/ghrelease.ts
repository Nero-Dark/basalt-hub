/**
 * Shared GitHub releases API helper. Every "is there a newer version?" check
 * (engine update, app self-update, FFmpeg install) goes through here, so the
 * request headers, the asset mapping and the error text stay identical.
 * Deliberately dependency-free (only global fetch) so any module can import it.
 */

/** One release asset, mapped off the API's snake_case shape. */
export interface GhReleaseAsset {
  name: string;
  /** browser_download_url — where the asset is downloaded from */
  url: string;
  /** asset size in bytes, as reported by the API (0 when absent) */
  size: number;
  /** GitHub's post-upload asset digest, "sha256:<hex>" — present on current API responses. */
  digest?: string;
}

export interface GhRelease {
  /** release tag_name ('' when the API omits it) */
  tag: string;
  /** html_url of the release page (undefined when the API omits it) */
  htmlUrl?: string;
  assets: GhReleaseAsset[];
}

const HEADERS = { 'User-Agent': 'basalt-hub', Accept: 'application/vnd.github+json' };

/**
 * Fetch and normalize a GitHub "latest release" response. Throws
 * "GitHub API: HTTP <status>" on a non-2xx reply, and refuses a JSON body
 * that is not an object (rate-limit HTML, proxy error pages, ...).
 */
export async function fetchLatestRelease(apiUrl: string): Promise<GhRelease> {
  const res = await fetch(apiUrl, { headers: HEADERS });
  if (!res.ok) throw new Error(`GitHub API: HTTP ${res.status}`);
  const data: unknown = await res.json();
  if (data === null || typeof data !== 'object' || Array.isArray(data))
    throw new Error('GitHub API: unexpected response shape');
  const root = data as Record<string, unknown>;
  const rawAssets: unknown[] = Array.isArray(root.assets) ? root.assets : [];
  const assets: GhReleaseAsset[] = [];
  for (const a of rawAssets) {
    if (a === null || typeof a !== 'object') continue;
    const asset = a as Record<string, unknown>;
    if (typeof asset.name !== 'string' || typeof asset.browser_download_url !== 'string') continue;
    assets.push({
      name: asset.name,
      url: asset.browser_download_url,
      size: typeof asset.size === 'number' ? asset.size : 0,
      digest: typeof asset.digest === 'string' ? asset.digest : undefined,
    });
  }
  return {
    tag: typeof root.tag_name === 'string' ? root.tag_name : '',
    htmlUrl: typeof root.html_url === 'string' ? root.html_url : undefined,
    assets,
  };
}

/**
 * Compare two version strings numerically, component by component (up to 3).
 * A leading "v" and any "-prerelease"/"+build" suffix are ignored, missing
 * components count as zero — "1.0.0-rc1" compares equal to "1.0.0".
 */
export function compareSemver(a: string, b: string): number {
  const parts = (v: string): number[] =>
    v
      .replace(/^v/i, '')
      .split(/[-+]/)[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** true when `a` is strictly newer than `b` (see compareSemver). */
export function isNewer(a: string, b: string): boolean {
  return compareSemver(a, b) > 0;
}