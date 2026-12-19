import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
  __esModule: true,
  app: { getVersion: vi.fn(() => '0.9.0'), quit: vi.fn() },
  ipcMain: { handle: vi.fn() },
  shell: { openPath: vi.fn() },
}));

vi.mock('node:fs', () => {
  const fsMock = { rmSync: vi.fn(), existsSync: vi.fn(), chmodSync: vi.fn() };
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

/**
 * Load a fresh updater, register its IPC handlers and hand back the
 * handlers plus the freshly-instantiated module mocks (the mock factories
 * re-run on every resetModules, so everything must be imported after it).
 */
async function setupHandlers(platform?: string) {
  const desc = platform
    ? Object.getOwnPropertyDescriptor(process, 'platform')!
    : undefined;
  if (platform) Object.defineProperty(process, 'platform', { value: platform, configurable: true });
  const { registerUpdaterIpc } = await freshUpdater();
  const { ipcMain } = await import('electron');
  const im = vi.mocked(ipcMain.handle);
  registerUpdaterIpc(() => null);
  const handler = (channel: string) => {
    const call = im.mock.calls.find((c) => c[0] === channel);
    if (!call) throw new Error(`no handler registered for ${channel}`);
    return call[1] as (...args: any[]) => any;
  };
  return { desc, handler };
}

describe('updater:download — stall watchdog', () => {
  const winRelease = () =>
    githubRelease({
      assets: [{ name: 'Basalt.Hub-1.0.0-win-x64-setup.exe', browser_download_url: 'u-win' }],
    });

  it('aborts a stalled download (no progress for 30 s) with a localized error', async () => {
    if (process.arch !== 'x64') return; // platform-specific expectation
    const { desc, handler } = await setupHandlers('win32');
    vi.useFakeTimers();
    try {
      fetchMock.mockResolvedValue(winRelease());
      const http = await import('../electron/lib/http');
      let stalledSignal: AbortSignal | undefined;
      vi.mocked(http.downloadFile).mockImplementation((_url, _dest, _onProgress, signal) => {
        stalledSignal = signal;
        // a server that accepts the connection but never sends anything:
        // only the abort can end this download
        return new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new http.AbortError()), { once: true });
        });
      });

      const pending = handler('updater:download')({}, undefined);
      await vi.advanceTimersByTimeAsync(30_000);
      const res = await pending;
      expect(stalledSignal?.aborted).toBe(true);
      expect(res).toEqual({
        ok: false,
        error: 'The update download stalled — no data for 30 seconds. Check your connection and try again.',
      });
    } finally {
      vi.useRealTimers();
      if (desc) Object.defineProperty(process, 'platform', desc);
    }
  });

  it('resets the watchdog on every progress tick — a slow but alive download survives', async () => {
    if (process.arch !== 'x64') return; // platform-specific expectation
    const { desc, handler } = await setupHandlers('win32');
    vi.useFakeTimers();
    try {
      fetchMock.mockResolvedValue(winRelease());
      const http = await import('../electron/lib/http');
      vi.mocked(http.downloadFile).mockImplementation((_url, _dest, onProgress, signal) => {
        return new Promise((resolve, reject) => {
          // data trickles in every 10 s — the 30 s watchdog must keep resetting
          const tick = setInterval(() => onProgress({ received: 1, total: 100, speed: 1 }), 10_000);
          signal?.addEventListener(
            'abort',
            () => {
              clearInterval(tick);
              reject(new http.AbortError());
            },
            { once: true },
          );
          setTimeout(resolve, 95_000); // the download finishes at 95 s
        });
      });

      const pending = handler('updater:download')({}, undefined);
      await vi.advanceTimersByTimeAsync(95_000);
      const res = await pending;
      expect(res).toMatchObject({ ok: true });
    } finally {
      vi.useRealTimers();
      if (desc) Object.defineProperty(process, 'platform', desc);
    }
  });
});

describe('updater:install — surfacing shell.openPath failures', () => {
  async function downloadFirst(handler: (channel: string) => (...args: any[]) => any, assetName: string) {
    fetchMock.mockResolvedValue(githubRelease({ assets: [{ name: assetName, browser_download_url: 'u' }] }));
    const http = await import('../electron/lib/http');
    vi.mocked(http.downloadFile).mockResolvedValue(undefined);
    const res = await handler('updater:download')({}, undefined);
    expect(res).toMatchObject({ ok: true });
  }

  it('windows: an openPath error is returned and the install can be retried', async () => {
    if (process.arch !== 'x64') return; // platform-specific expectation
    const { desc, handler } = await setupHandlers('win32');
    vi.useFakeTimers();
    try {
      await downloadFirst(handler, 'Basalt.Hub-1.0.0-win-x64-setup.exe');
      const fs = (await import('node:fs')).default;
      vi.mocked(fs.existsSync).mockReturnValue(true); // the downloaded file is there
      const { app } = await import('electron');

      // first attempt: Explorer refuses to open the installer
      vi.mocked(app.quit).mockClear();
      const shell = await import('electron');
      vi.mocked(shell.shell.openPath).mockResolvedValueOnce('No application is associated with this file');
      let pending = handler('updater:install')({}, undefined);
      await vi.advanceTimersByTimeAsync(300); // the pre-quit delay
      expect(await pending).toEqual({ ok: false, error: 'No application is associated with this file' });
      expect(vi.mocked(app.quit)).not.toHaveBeenCalled();

      // retry succeeds: the installer launches and the app quits
      vi.mocked(shell.shell.openPath).mockResolvedValueOnce('');
      pending = handler('updater:install')({}, undefined);
      await vi.advanceTimersByTimeAsync(300);
      expect(await pending).toEqual({ ok: true });
      expect(vi.mocked(app.quit)).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      if (desc) Object.defineProperty(process, 'platform', desc);
    }
  });

  it('linux: an AppImage openPath error is surfaced like on Windows', async () => {
    if (process.arch !== 'x64') return; // platform-specific expectation
    const { desc, handler } = await setupHandlers('linux');
    try {
      await downloadFirst(handler, 'Basalt.Hub-1.0.0-linux-x86_64.AppImage');
      const fs = (await import('node:fs')).default;
      vi.mocked(fs.existsSync).mockReturnValue(true);
      const shell = await import('electron');

      vi.mocked(shell.shell.openPath).mockResolvedValueOnce('chmod: no exec format');
      expect(await handler('updater:install')({}, undefined)).toEqual({ ok: false, error: 'chmod: no exec format' });

      // the installing flag was reset — a retry goes through
      vi.mocked(shell.shell.openPath).mockResolvedValueOnce('');
      expect(await handler('updater:install')({}, undefined)).toEqual({ ok: true });
    } finally {
      if (desc) Object.defineProperty(process, 'platform', desc);
    }
  });
});