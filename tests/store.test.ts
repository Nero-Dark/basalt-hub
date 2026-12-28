import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';

vi.mock('electron', () => ({
  __esModule: true,
  app: {
    getPath: vi.fn((key: string) => (key === 'userData' ? path.join(path.sep, 'userdata') : '')),
  },
}));

vi.mock('node:fs', () => {
  const fsMock = { readFileSync: vi.fn(), writeFileSync: vi.fn(), mkdirSync: vi.fn(), chmodSync: vi.fn() };
  return { __esModule: true, default: fsMock, ...fsMock };
});

const fm = vi.mocked(fs);
const USER_DATA = path.join(path.sep, 'userdata');
const SETTINGS_FILE = path.join(USER_DATA, 'settings.json');
const DEFAULT_ENGINE_DIR = path.join(USER_DATA, 'engine');

/**
 * store.ts caches settings at module level — reload the module fresh
 * for every test so no state leaks between cases.
 */
async function freshStore() {
  vi.resetModules();
  return await import('../electron/lib/store');
}

beforeEach(() => {
  fm.readFileSync.mockReset();
  fm.writeFileSync.mockReset();
  fm.mkdirSync.mockReset();
  fm.readFileSync.mockImplementation(() => {
    throw new Error('ENOENT');
  });
});

describe('loadSettings', () => {
  it('falls back to defaults and derived dirs when no file exists', async () => {
    const { loadSettings } = await freshStore();
    const s = loadSettings();
    expect(s.port).toBe(8080);
    expect(s.language).toBe('en');
    expect(s.maxRunning).toBe(1);
    expect(s.prompts).toEqual([]);
    expect(s.activatedModels).toEqual([]);
    expect(s.lanExpose).toBe(false);
    expect(s.lanApiKey).toBe('');
    expect(s.minimizeToTray).toBe(true);
    expect(s.defaultServerAutostart).toBe(false);
    expect(s.engineDir).toBe(DEFAULT_ENGINE_DIR);
    expect(s.modelsDir).toBe(path.join(DEFAULT_ENGINE_DIR, 'models'));
  });

  it('merges saved values over the defaults', async () => {
    fm.readFileSync.mockReturnValue(JSON.stringify({ port: 9999, language: 'ru', lanExpose: true }));
    const { loadSettings } = await freshStore();
    const s = loadSettings();
    expect(s.port).toBe(9999);
    expect(s.language).toBe('ru');
    expect(s.lanExpose).toBe(true);
    expect(s.maxRunning).toBe(1); // default kept
  });

  it('derives modelsDir under an explicitly configured engineDir', async () => {
    const engineDir = path.join(path.sep, 'custom', 'eng');
    fm.readFileSync.mockReturnValue(JSON.stringify({ engineDir }));
    const { loadSettings } = await freshStore();
    const s = loadSettings();
    expect(s.engineDir).toBe(engineDir);
    expect(s.modelsDir).toBe(path.join(engineDir, 'models'));
  });

  it('treats corrupt JSON as no settings at all', async () => {
    fm.readFileSync.mockReturnValue('{broken json');
    const { loadSettings } = await freshStore();
    expect(loadSettings().port).toBe(8080);
  });

  it('drops values of the wrong type and keeps the defaults', async () => {
    fm.readFileSync.mockReturnValue(
      JSON.stringify({
        port: 'not-a-number',
        maxRunning: 2.5,
        language: 'klingon',
        minimizeToTray: 'yes',
        prompts: 'nope',
        activatedModels: { a: 1 },
        engineDir: 42,
        lanExpose: true, // valid — kept
      }),
    );
    const { loadSettings } = await freshStore();
    const s = loadSettings();
    expect(s.port).toBe(8080);
    expect(s.maxRunning).toBe(1);
    expect(s.language).toBe('en');
    expect(s.minimizeToTray).toBe(true);
    expect(s.prompts).toEqual([]);
    expect(s.activatedModels).toEqual([]);
    expect(s.engineDir).toBe(DEFAULT_ENGINE_DIR); // 42 rejected -> default -> derived
    expect(s.lanExpose).toBe(true);
  });

  it('keeps valid values of every known field', async () => {
    fm.readFileSync.mockReturnValue(
      JSON.stringify({
        engineDir: path.join(path.sep, 'custom', 'eng'),
        modelsDir: path.join(path.sep, 'custom', 'models'),
        port: 9999,
        maxRunning: 4,
        language: 'zh',
        prompts: [{ id: 'p', name: 'n', text: 't' }],
        activatedModels: [{ alias: 'a', file: 'f.basalt', repo: 'r', kv: 'int8', maxContext: 4096 }],
        defaultServerAutostart: true,
        minimizeToTray: false,
        lanExpose: true,
        lanApiKey: 'K',
        lastSeenVersion: '1.0.3',
        leaderboardOptIn: true,
      }),
    );
    const { loadSettings } = await freshStore();
    const s = loadSettings();
    expect(s).toMatchObject({
      port: 9999,
      maxRunning: 4,
      language: 'zh',
      defaultServerAutostart: true,
      minimizeToTray: false,
      lanExpose: true,
      lanApiKey: 'K',
      lastSeenVersion: '1.0.3',
      leaderboardOptIn: true,
    });
    expect(s.prompts).toHaveLength(1);
    expect(s.activatedModels).toHaveLength(1);
  });

  it('keeps every known KV format and falls back to int8 for unknown ones', async () => {
    fm.readFileSync.mockReturnValue(
      JSON.stringify({
        activatedModels: [
          { alias: 'a', file: 'f.basalt', repo: 'r', kv: 'fp8', maxContext: 4096 },
          { alias: 'b', file: 'f.basalt', repo: 'r', kv: 'nvfp4', maxContext: 4096 },
          { alias: 'c', file: 'f.basalt', repo: 'r', kv: 'f32', maxContext: 4096 },
          { alias: 'd', file: 'f.basalt', repo: 'r', kv: 'k8v5', maxContext: 4096 },
          { alias: 'e', file: 'f.basalt', repo: 'r', kv: 'q4_0', maxContext: 4096 },
          { alias: 'f', file: 'f.basalt', repo: 'r', maxContext: 4096 },
        ],
      }),
    );
    const { loadSettings } = await freshStore();
    const s = loadSettings();
    expect(s.activatedModels.map((m) => m.kv)).toEqual(['fp8', 'nvfp4', 'f32', 'k8v5', 'int8', 'int8']);
  });

  it('treats a JSON top-level non-object as no settings at all', async () => {
    fm.readFileSync.mockReturnValue('[1,2,3]');
    const { loadSettings } = await freshStore();
    expect(loadSettings().port).toBe(8080);
    expect(loadSettings().prompts).toEqual([]);
  });

  it('reads from the userData settings.json', async () => {
    await freshStore();
    const { loadSettings } = await freshStore();
    loadSettings();
    expect(fm.readFileSync).toHaveBeenCalledWith(SETTINGS_FILE, 'utf8');
  });
});

describe('engineAuthHeaders', () => {
  it('sends no header when LAN exposure is off', async () => {
    const { engineAuthHeaders, saveSettings } = await freshStore();
    saveSettings({ lanApiKey: 'K' }); // key exists but LAN is off
    expect(engineAuthHeaders()).toEqual({});
  });

  it('sends a Bearer token when LAN is on and a key exists', async () => {
    const { engineAuthHeaders, saveSettings } = await freshStore();
    saveSettings({ lanExpose: true, lanApiKey: 'K' });
    expect(engineAuthHeaders()).toEqual({ Authorization: 'Bearer K' });
  });

  it('sends no header when LAN is on but the key was never generated', async () => {
    const { engineAuthHeaders } = await freshStore();
    const { saveSettings } = await freshStore();
    saveSettings({ lanExpose: true, lanApiKey: '' });
    expect(engineAuthHeaders()).toEqual({});
  });
});

describe('saveSettings', () => {
  it('merges with current settings, persists to disk and updates the cache', async () => {
    const store = await freshStore();
    const next = store.saveSettings({ port: 1234, lanApiKey: 'K' });
    expect(next.port).toBe(1234);
    expect(next.lanApiKey).toBe('K');
    expect(next.engineDir).toBe(DEFAULT_ENGINE_DIR);
    expect(fm.mkdirSync).toHaveBeenCalledWith(USER_DATA, { recursive: true });
    expect(fm.writeFileSync).toHaveBeenCalledTimes(1);
    const [file, text] = fm.writeFileSync.mock.calls[0];
    expect(file).toBe(SETTINGS_FILE);
    expect(JSON.parse(String(text))).toMatchObject({ port: 1234, lanApiKey: 'K' });
    // the in-memory cache is updated, not just the file
    expect(store.loadSettings().port).toBe(1234);
  });

  it('getDataDir returns the userData dir', async () => {
    const { getDataDir } = await freshStore();
    expect(getDataDir()).toBe(USER_DATA);
  });

  it('writes settings.json with owner-only mode (secret file)', async () => {
    const store = await freshStore();
    store.saveSettings({ lanApiKey: 'K' });
    const options = fm.writeFileSync.mock.calls[0][2] as { mode?: number } | undefined;
    expect(options).toMatchObject({ mode: 0o600 });
  });
});