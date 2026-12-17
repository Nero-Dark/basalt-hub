import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
  __esModule: true,
  app: { getVersion: vi.fn(() => '0.9.0'), quit: vi.fn() },
  ipcMain: { handle: vi.fn() },
  shell: { openPath: vi.fn() },
}));

vi.mock('node:fs', () => {
  const fsMock = { rmSync: vi.fn(), existsSync: vi.fn() };
  return { __esModule: true, default: fsMock, ...fsMock };
});

vi.mock('../electron/lib/store', () => ({
  loadSettings: vi.fn(() => ({ language: 'en' })),
}));

vi.mock('../electron/lib/http', () => ({
  downloadFile: vi.fn(),
  AbortError: class extends Error {
    constructor() {
      super('aborted');
      this.name = 'AbortError';
    }
  },
}));

vi.mock('../electron/lib/server', () => ({
  stopServerQuiet: vi.fn(),
}));

async function freshUpdater() {
  vi.resetModules();
  return await import('../electron/lib/updater');
}

function githubRelease(over: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({
      tag_name: 'v1.0.0',
      html_url: 'https://github.com/Nero-Dark/basalt-hub/releases/tag/v1.0.0',
      assets: [],
      ...over,
    }),
    { headers: { 'content-type': 'application/json' } },
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('isNewer', () => {
  it('compares semantic versions numerically, not lexicographically', async () => {
    const { isNewer } = await freshUpdater();
    expect(isNewer('0.10.0', '0.9.0')).toBe(true);
    expect(isNewer('1.2.10', '1.2.9')).toBe(true);
    expect(isNewer('2.0.0', '1.99.99')).toBe(true);
  });

  it('strips a leading v', async () => {
    const { isNewer } = await freshUpdater();
    expect(isNewer('v1.0.0', '0.9.0')).toBe(true);
    expect(isNewer('v1.0.0', '1.0.0')).toBe(false);
  });

  it('equal versions are not newer', async () => {
    const { isNewer } = await freshUpdater();
    expect(isNewer('1.2.3', '1.2.3')).toBe(false);
    expect(isNewer('0.9.0', '0.9.0')).toBe(false);
  });

  it('older versions are not newer', async () => {
    const { isNewer } = await freshUpdater();
    expect(isNewer('0.8.0', '0.9.0')).toBe(false);
    expect(isNewer('1.2.2', '1.2.3')).toBe(false);
  });

  it('ignores prerelease and build metadata suffixes', async () => {
    const { isNewer } = await freshUpdater();
    expect(isNewer('1.0.0-beta.1', '1.0.0')).toBe(false);
    expect(isNewer('1.0.0+build5', '1.0.0')).toBe(false);
    expect(isNewer('1.0.1-beta', '1.0.0')).toBe(true);
  });

  it('treats missing components as zero', async () => {
    const { isNewer } = await freshUpdater();
    expect(isNewer('2', '1.9.9')).toBe(true);
    expect(isNewer('1.1', '1.1.0')).toBe(false);
  });
});

describe('checkForUpdate', () => {
  it('reports availability against the app version and exposes the release page', async () => {
    fetchMock.mockResolvedValue(githubRelease());
    const { checkForUpdate } = await freshUpdater();
    const info = await checkForUpdate();
    expect(info.current).toBe('0.9.0');
    expect(info.latest).toBe('v1.0.0');
    expect(info.available).toBe(true);
    expect(info.url).toBe('https://github.com/Nero-Dark/basalt-hub/releases/tag/v1.0.0');
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.github.com/repos/Nero-Dark/basalt-hub/releases/latest');
  });

  it('a release older than the app is not an update', async () => {
    fetchMock.mockResolvedValue(githubRelease({ tag_name: 'v0.8.0', html_url: undefined }));
    const { checkForUpdate } = await freshUpdater();
    const info = await checkForUpdate();
    expect(info.available).toBe(false);
    // missing html_url -> fall back to the releases index
    expect(info.url).toBe('https://github.com/Nero-Dark/basalt-hub/releases');
  });

  it('caches the result for the second call, refetches on force', async () => {
    fetchMock.mockImplementation(async () => githubRelease());
    const { checkForUpdate } = await freshUpdater();
    await checkForUpdate();
    await checkForUpdate();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await checkForUpdate(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('no platform asset -> not downloadable', async () => {
    fetchMock.mockResolvedValue(githubRelease({ assets: [{ name: 'notes.txt', browser_download_url: 'u' }] }));
    const { checkForUpdate } = await freshUpdater();
    const info = await checkForUpdate();
    expect(info.downloadable).toBe(false);
    expect(info.assetName).toBeUndefined();
  });

  it('throws on a GitHub API error', async () => {
    fetchMock.mockResolvedValue(new Response('ratelimited', { status: 503 }));
    const { checkForUpdate } = await freshUpdater();
    await expect(checkForUpdate()).rejects.toThrow('GitHub API: HTTP 503');
  });

  it('picks the Windows installer asset on win32/x64', async () => {
    if (process.arch !== 'x64') return; // platform-specific expectation
    fetchMock.mockResolvedValue(
      githubRelease({
        assets: [
          { name: 'Basalt.Hub-1.0.0-linux-x86_64.AppImage', browser_download_url: 'u-appimage' },
          { name: 'Basalt.Hub-1.0.0-win-x64-setup.exe', browser_download_url: 'u-win' },
        ],
      }),
    );
    const { checkForUpdate } = await freshUpdater();
    const desc = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
    try {
      const info = await checkForUpdate();
      expect(info.downloadable).toBe(true);
      expect(info.assetName).toBe('Basalt.Hub-1.0.0-win-x64-setup.exe');
      expect(info.assetUrl).toBe('u-win');
    } finally {
      Object.defineProperty(process, 'platform', desc);
    }
  });

  it('never offers self-replacement on macOS', async () => {
    fetchMock.mockResolvedValue(
      githubRelease({
        assets: [{ name: 'Basalt.Hub-1.0.0-win-x64-setup.exe', browser_download_url: 'u-win' }],
      }),
    );
    const { checkForUpdate } = await freshUpdater();
    const desc = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
    try {
      const info = await checkForUpdate();
      expect(info.downloadable).toBe(false);
      expect(info.assetName).toBeUndefined();
    } finally {
      Object.defineProperty(process, 'platform', desc);
    }
  });
});

describe('registerUpdaterIpc', () => {
  it('cleans up stale installer leftovers on registration', async () => {
    const fs = (await import('node:fs')).default;
    const { registerUpdaterIpc } = await freshUpdater();
    registerUpdaterIpc(() => null);
    expect(fs.rmSync).toHaveBeenCalled();
    const call = vi.mocked(fs.rmSync).mock.calls[0];
    expect(String(call[0])).toContain('basalt-hub-update');
  });
});