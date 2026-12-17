import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import { ipcMain, clipboard } from 'electron';
import { loadSettings } from '../electron/lib/store';
import { opencodeConfigPath, registerIntegrationsIpc } from '../electron/lib/integrations';

vi.mock('electron', () => ({
  __esModule: true,
  ipcMain: { handle: vi.fn() },
  clipboard: { writeText: vi.fn() },
}));

vi.mock('node:os', () => {
  const osMock = { homedir: () => path.join(path.sep, 'home', 'tester') };
  return { __esModule: true, default: osMock, ...osMock };
});

const { storeMock } = vi.hoisted(() => ({
  storeMock: { loadSettings: vi.fn() },
}));
vi.mock('../electron/lib/store', () => storeMock);

vi.mock('node:fs', () => {
  const fsMock = { readFileSync: vi.fn(), writeFileSync: vi.fn(), mkdirSync: vi.fn() };
  return { __esModule: true, default: fsMock, ...fsMock };
});

const fm = vi.mocked(fs);
const sm = vi.mocked(loadSettings);
const im = vi.mocked(ipcMain.handle);

function handler(channel: string): (...args: any[]) => any {
  const call = im.mock.calls.find((c) => c[0] === channel);
  if (!call) throw new Error(`no handler registered for ${channel}`);
  return call[1] as (...args: any[]) => any;
}

function settings(over: Record<string, unknown> = {}) {
  sm.mockReturnValue({
    engineDir: '',
    modelsDir: '',
    port: 8080,
    maxRunning: 1,
    language: 'en',
    prompts: [],
    activatedModels: [{ alias: 'qwen', file: 'q.basalt', repo: 'r', kv: 'int8', maxContext: 1024 }],
    defaultServerAutostart: false,
    minimizeToTray: true,
    lanExpose: false,
    lanApiKey: '',
    lastSeenVersion: '',
    ...over,
  });
}

function writtenConfig(): any {
  const call = fm.writeFileSync.mock.calls.at(-1)!;
  expect(call[0]).toBe(opencodeConfigPath());
  return JSON.parse(String(call[1]));
}

beforeEach(() => {
  im.mockReset();
  fm.readFileSync.mockReset();
  fm.writeFileSync.mockReset();
  fm.mkdirSync.mockReset();
  settings();
  registerIntegrationsIpc();
});

describe('opencode config path', () => {
  it('points at ~/.config/opencode/opencode.json', () => {
    expect(opencodeConfigPath()).toBe(
      path.join(path.sep, 'home', 'tester', '.config', 'opencode', 'opencode.json'),
    );
    expect(handler('integrations:opencode-path')()).toBe(opencodeConfigPath());
  });
});

describe('integrations:apply-opencode', () => {
  it('adds the basalt provider with one entry per activated model', () => {
    settings({ activatedModels: [{ alias: 'qwen' }, { alias: 'gpt' }] });
    fm.readFileSync.mockImplementation(() => {
      throw new Error('ENOENT');
    });

    const res = handler('integrations:apply-opencode')();
    expect(res.ok).toBe(true);

    const cfg = writtenConfig();
    expect(cfg.provider.basalt).toEqual({
      npm: '@ai-sdk/openai-compatible',
      name: 'Basalt (local)',
      options: { baseURL: 'http://127.0.0.1:8080/v1', apiKey: 'basalt' },
      models: {
        qwen: { name: 'qwen (Basalt local)' },
        gpt: { name: 'gpt (Basalt local)' },
      },
    });
  });

  it('merges into an existing config, keeping unrelated keys and other providers', () => {
    fm.readFileSync.mockReturnValue(
      JSON.stringify({ theme: 'dark', provider: { other: { npm: 'x' } }, agent: 'build' }),
    );
    handler('integrations:apply-opencode')();
    const cfg = writtenConfig();
    expect(cfg.theme).toBe('dark');
    expect(cfg.agent).toBe('build');
    expect(cfg.provider.other).toEqual({ npm: 'x' });
    expect(cfg.provider.basalt.options.baseURL).toBe('http://127.0.0.1:8080/v1');
  });

  it('starts from scratch when the existing config is invalid JSON or not an object', () => {
    fm.readFileSync.mockReturnValue('[1,2,3]');
    handler('integrations:apply-opencode')();
    let cfg = writtenConfig();
    expect(Object.keys(cfg)).toEqual(['provider']);
    expect(cfg.provider).toEqual({ basalt: expect.anything() });

    fm.writeFileSync.mockReset();
    fm.readFileSync.mockReturnValue('{broken');
    handler('integrations:apply-opencode')();
    cfg = writtenConfig();
    expect(Object.keys(cfg)).toEqual(['provider']);
  });

  it('replaces a provider field that is not an object', () => {
    fm.readFileSync.mockReturnValue(JSON.stringify({ provider: 42 }));
    handler('integrations:apply-opencode')();
    const cfg = writtenConfig();
    expect(typeof cfg.provider).toBe('object');
    expect(cfg.provider.basalt).toBeDefined();
  });

  it('embeds the real LAN API key when LAN sharing is on', () => {
    settings({ lanExpose: true, lanApiKey: 'SECRET', port: 9000 });
    fm.readFileSync.mockImplementation(() => {
      throw new Error('ENOENT');
    });
    handler('integrations:apply-opencode')();
    const cfg = writtenConfig();
    expect(cfg.provider.basalt.options).toEqual({
      baseURL: 'http://127.0.0.1:9000/v1',
      apiKey: 'SECRET',
    });
  });

  it('falls back to the dummy key when LAN is on but no key exists yet', () => {
    settings({ lanExpose: true, lanApiKey: '' });
    fm.readFileSync.mockImplementation(() => {
      throw new Error('ENOENT');
    });
    handler('integrations:apply-opencode')();
    expect(writtenConfig().provider.basalt.options.apiKey).toBe('basalt');
  });

  it('refuses when no model is activated', () => {
    settings({ activatedModels: [] });
    const res = handler('integrations:apply-opencode')();
    expect(res.ok).toBe(false);
    expect(res.error).toContain('No model selected');
    expect(fm.writeFileSync).not.toHaveBeenCalled();
  });
});

describe('app:copy', () => {
  it('writes the text to the clipboard', () => {
    handler('app:copy')({}, 'hello');
    expect(vi.mocked(clipboard.writeText)).toHaveBeenCalledWith('hello');
  });
});