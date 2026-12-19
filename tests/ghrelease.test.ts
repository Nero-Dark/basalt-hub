import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchLatestRelease, compareSemver, isNewer } from '../electron/lib/ghrelease';

function releaseResponse(data: unknown): Response {
  return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchLatestRelease', () => {
  it('requests the API with the shared GitHub headers', async () => {
    fetchMock.mockResolvedValue(releaseResponse({ tag_name: 'v1.2.3', assets: [] }));
    await fetchLatestRelease('https://api.github.com/repos/x/y/releases/latest');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.github.com/repos/x/y/releases/latest');
    expect(fetchMock.mock.calls[0][1].headers).toEqual({
      'User-Agent': 'basalt-hub',
      Accept: 'application/vnd.github+json',
    });
  });

  it('maps tag_name, html_url and the assets (name/url/size/digest)', async () => {
    fetchMock.mockResolvedValue(
      releaseResponse({
        tag_name: 'v0.9.0',
        html_url: 'https://github.com/x/y/releases/tag/v0.9.0',
        assets: [
          { name: 'a.zip', browser_download_url: 'https://dl/a.zip', size: 10, digest: 'sha256:ab' },
          { name: 'b.tar.gz', browser_download_url: 'https://dl/b.tar.gz' }, // no size, no digest
        ],
      }),
    );
    const rel = await fetchLatestRelease('u');
    expect(rel.tag).toBe('v0.9.0');
    expect(rel.htmlUrl).toBe('https://github.com/x/y/releases/tag/v0.9.0');
    expect(rel.assets).toEqual([
      { name: 'a.zip', url: 'https://dl/a.zip', size: 10, digest: 'sha256:ab' },
      { name: 'b.tar.gz', url: 'https://dl/b.tar.gz', size: 0, digest: undefined },
    ]);
  });

  it('tolerates missing tag_name / html_url / assets', async () => {
    fetchMock.mockResolvedValue(releaseResponse({}));
    const rel = await fetchLatestRelease('u');
    expect(rel.tag).toBe('');
    expect(rel.htmlUrl).toBeUndefined();
    expect(rel.assets).toEqual([]);
  });

  it('skips malformed assets instead of carrying them through', async () => {
    fetchMock.mockResolvedValue(
      releaseResponse({
        tag_name: 'v1',
        assets: [
          null,
          'nope',
          { name: 42, browser_download_url: 'u' }, // bad name
          { name: 'ok.zip' }, // no download url
          { name: 'ok2.zip', browser_download_url: 'u2', size: 'big' }, // bad size -> 0
        ],
      }),
    );
    const rel = await fetchLatestRelease('u');
    expect(rel.assets).toEqual([{ name: 'ok2.zip', url: 'u2', size: 0, digest: undefined }]);
  });

  it('throws "GitHub API: HTTP <status>" on a non-2xx reply', async () => {
    fetchMock.mockResolvedValue(new Response('ratelimited', { status: 503 }));
    await expect(fetchLatestRelease('u')).rejects.toThrow('GitHub API: HTTP 503');
  });

  it('refuses a JSON body that is not an object', async () => {
    for (const body of ['null', '"text"', '[1,2]', '42']) {
      fetchMock.mockResolvedValue(new Response(body, { headers: { 'content-type': 'application/json' } }));
      await expect(fetchLatestRelease('u')).rejects.toThrow('GitHub API: unexpected response shape');
    }
  });

  it('lets malformed JSON throw — the parse error propagates', async () => {
    fetchMock.mockResolvedValue(new Response('{not json', { headers: { 'content-type': 'application/json' } }));
    await expect(fetchLatestRelease('u')).rejects.toThrow();
  });
});

describe('compareSemver — updater semantics (v-prefix and -/+ suffixes stripped)', () => {
  it('compares numerically, not lexicographically', () => {
    expect(compareSemver('0.10.0', '0.9.0')).toBeGreaterThan(0);
    expect(compareSemver('1.2.10', '1.2.9')).toBeGreaterThan(0);
    expect(compareSemver('1.2.9', '1.2.10')).toBeLessThan(0);
    expect(compareSemver('2.0.0', '1.99.99')).toBeGreaterThan(0);
  });

  it('treats equal versions as equal', () => {
    expect(compareSemver('1.2.3', '1.2.3')).toBe(0);
    expect(compareSemver('0.9.0', '0.9.0')).toBe(0);
  });

  it('strips a leading v on either side', () => {
    expect(compareSemver('v1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.0', 'v1.0.0')).toBe(0);
    expect(compareSemver('V1.0.1', '1.0.0')).toBeGreaterThan(0);
  });

  it('ignores prerelease and build metadata suffixes', () => {
    expect(compareSemver('1.0.0-beta.1', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.0+build5', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.1-beta', '1.0.0')).toBeGreaterThan(0);
  });

  it('treats missing components as zero', () => {
    expect(compareSemver('2', '1.9.9')).toBeGreaterThan(0);
    expect(compareSemver('1.1', '1.1.0')).toBe(0);
    expect(compareSemver('1.9.9', '2')).toBeLessThan(0);
  });

  it('plain tags compare identically to bare versions (engine call site)', () => {
    // the engine pre-strips "v" before caching; compareSemver must not care
    expect(compareSemver('1.0.3', '0.9.0')).toBeGreaterThan(0);
    expect(compareSemver('0.9.0', '1.0.3')).toBeLessThan(0);
  });
});

describe('isNewer', () => {
  it('is strictly greater, suffix- and v-aware', () => {
    expect(isNewer('0.10.0', '0.9.0')).toBe(true);
    expect(isNewer('v1.0.0', '0.9.0')).toBe(true);
    expect(isNewer('v1.0.0', '1.0.0')).toBe(false);
    expect(isNewer('1.0.0', 'v1.0.0')).toBe(false);
    expect(isNewer('1.0.0-beta.1', '1.0.0')).toBe(false);
    expect(isNewer('1.0.1-beta', '1.0.0')).toBe(true);
  });
});