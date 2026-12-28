import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import { ipcMain } from 'electron';
import { loadSettings } from '../electron/lib/store';
import { registerIntegrationsIpc } from '../electron/lib/integrations';

vi.mock('electron', () => ({
  __esModule: true,
  ipcMain: { handle: vi.fn() },
  clipboard: { writeText: vi.fn() },
}));

const { storeMock } = vi.hoisted(() => ({ storeMock: { loadSettings: vi.fn() } }));
vi.mock('../electron/lib/store', () => storeMock);

vi.mock('node:fs', () => {
  const fsMock = {
    readFileSync: vi.fn(),
    writeFileSync: vi.fn(),
    mkdirSync: vi.fn(),
  };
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

function writtenConfig(): Record<string, unknown> {
  const call = fm.writeFileSync.mock.calls.at(-1);
  if (!call) throw new Error('writeFileSync was not called');
  return JSON.parse(call[1] as string) as Record<string, unknown>;
}

const SETTINGS = {
  activatedModels: [
    { alias: 'qwen4-35b-a3b' },
    { alias: 'mistral-5-nano' },
  ],
  port: 8080,
  lanExpose: false,
  lanApiKey: '',
};

beforeEach(() => {
  fm.readFileSync.mockReset();
  fm.writeFileSync.mockReset();
  fm.mkdirSync.mockReset();
  sm.mockReset();
  sm.mockReturnValue(SETTINGS as never);
  registerIntegrationsIpc();
});

describe('integrations:apply-opencode', () => {
  it('migrates a legacy V1 config to the V2 schema, merging models additively', () => {
    fm.readFileSync.mockReturnValue(
      JSON.stringify({
        $schema: 'https://opencode.ai/config.json',
        theme: 'dark',
        model: 'basalt/qwen4-35b-a3b',
        provider: {
          basalt: { npm: '@ai-sdk/openai-compatible', options: { baseURL: 'http://old/v1', apiKey: 'old' } },
          openai: { apiKey: 'x' },
        },
        providers: {
          openai: { keep: true },
          basalt: {
            package: '@ai-sdk/openai-compatible',
            headers: { Authorization: 'Bearer k' },
            models: { manual: { name: 'manual entry' } },
          },
        },
      }),
    );

    const res = handler('integrations:apply-opencode')();
    expect(res.ok).toBe(true);

    const cfg = writtenConfig();
    expect(cfg.theme).toBe('dark');
    expect(cfg.model).toBe('basalt/qwen4-35b-a3b');
    expect(cfg.$schema).toBe('https://opencode.ai/config.json');
    // legacy singular provider map is gone, other providers untouched
    expect(cfg.provider).toBeUndefined();
    expect((cfg.providers as Record<string, unknown>).openai).toEqual({ keep: true });

    const basalt = (cfg.providers as Record<string, any>).basalt;
    expect(basalt.package).toBe('@ai-sdk/openai-compatible');
    expect(basalt.npm).toBeUndefined();
    expect(basalt.options).toBeUndefined();
    expect(basalt.settings).toEqual({ baseURL: 'http://127.0.0.1:8080/v1' });
    // user extras survive, hand-added models survive, activated aliases land
    expect(basalt.headers).toEqual({ Authorization: 'Bearer k' });
    expect(Object.keys(basalt.models)).toEqual(['manual', 'qwen4-35b-a3b', 'mistral-5-nano']);
    expect(basalt.models.manual).toEqual({ name: 'manual entry' });
    expect(basalt.models['mistral-5-nano'].name).toBe('mistral-5-nano (Basalt local)');
  });

  it('migrates V1 options.apiKey into an Authorization header', () => {
    fm.readFileSync.mockReturnValue(
      JSON.stringify({
        providers: {
          basalt: { npm: '@ai-sdk/openai-compatible', options: { baseURL: 'http://old/v1', apiKey: 'legacy-key' } },
        },
      }),
    );
    expect(handler('integrations:apply-opencode')().ok).toBe(true);
    const basalt = (writtenConfig().providers as Record<string, any>).basalt;
    expect(basalt.settings).toEqual({ baseURL: 'http://127.0.0.1:8080/v1' });
    expect(basalt.headers.Authorization).toBe('Bearer legacy-key');
    expect(basalt.package).toBe('@ai-sdk/openai-compatible');
  });

  it('writes the current engine key when LAN sharing is on', () => {
    sm.mockReturnValue({ ...SETTINGS, lanExpose: true, lanApiKey: 'secret-key' } as never);
    fm.readFileSync.mockReturnValue(
      JSON.stringify({ providers: { basalt: { headers: { Authorization: 'Bearer old' } } } }),
    );
    expect(handler('integrations:apply-opencode')().ok).toBe(true);
    const basalt = (writtenConfig().providers as Record<string, any>).basalt;
    expect(basalt.headers.Authorization).toBe('Bearer secret-key');
  });

  it('keeps an existing Authorization header when LAN sharing is off', () => {
    fm.readFileSync.mockReturnValue(
      JSON.stringify({ providers: { basalt: { headers: { Authorization: 'Bearer real-key' } } } }),
    );
    expect(handler('integrations:apply-opencode')().ok).toBe(true);
    const basalt = (writtenConfig().providers as Record<string, any>).basalt;
    expect(basalt.headers.Authorization).toBe('Bearer real-key');
  });

  it('refuses to clobber a config that does not parse', () => {
    fm.readFileSync.mockReturnValue('{oops');
    const res = handler('integrations:apply-opencode')();
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
    expect(fm.writeFileSync).not.toHaveBeenCalled();
  });

  it('creates the config from scratch when the file is missing', () => {
    fm.readFileSync.mockImplementation(() => {
      throw new Error('ENOENT');
    });
    const res = handler('integrations:apply-opencode')();
    expect(res.ok).toBe(true);
    const cfg = writtenConfig();
    expect(cfg.$schema).toBe('https://opencode.ai/config.json');
    expect(cfg.model).toBe('basalt/qwen4-35b-a3b');
    const basalt = (cfg.providers as Record<string, any>).basalt;
    expect(Object.keys(basalt.models)).toEqual(['qwen4-35b-a3b', 'mistral-5-nano']);
    expect(basalt.settings).toEqual({ baseURL: 'http://127.0.0.1:8080/v1' });
  });

  it('never overwrites an existing default model', () => {
    fm.readFileSync.mockReturnValue(
      JSON.stringify({ model: 'anthropic/claude-sonnet-5-5' }),
    );
    expect(handler('integrations:apply-opencode')().ok).toBe(true);
    expect(writtenConfig().model).toBe('anthropic/claude-sonnet-5-5');
  });
});
