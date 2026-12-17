import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import { loadSettings, type AppSettings } from '../electron/lib/store';
import { writeConfigFile } from '../electron/lib/server';

vi.mock('electron', () => ({
  __esModule: true,
  ipcMain: { handle: vi.fn() },
}));

const { storeMock } = vi.hoisted(() => ({
  storeMock: {
    loadSettings: vi.fn(),
    saveSettings: vi.fn(),
    getDataDir: vi.fn(),
    engineAuthHeaders: vi.fn(),
  },
}));
vi.mock('../electron/lib/store', () => storeMock);

vi.mock('../electron/lib/engine', () => ({
  engineBinPath: vi.fn(),
}));

vi.mock('node:fs', () => {
  const fsMock = { mkdirSync: vi.fn(), writeFileSync: vi.fn() };
  return { __esModule: true, default: fsMock, ...fsMock };
});

const fm = vi.mocked(fs);
const sm = vi.mocked(loadSettings);

const ENGINE_DIR = path.join(path.sep, 'eng');
const MODELS_DIR = path.join(ENGINE_DIR, 'models');

function settingsWith(models: Record<string, unknown>[]) {
  sm.mockReturnValue({
    engineDir: ENGINE_DIR,
    modelsDir: MODELS_DIR,
    port: 9090,
    maxRunning: 1,
    language: 'en',
    prompts: [],
    activatedModels: models,
    defaultServerAutostart: false,
    minimizeToTray: true,
    lanExpose: false,
    lanApiKey: '',
    lastSeenVersion: '',
  } as unknown as AppSettings);
}

beforeEach(() => {
  fm.mkdirSync.mockReset();
  fm.writeFileSync.mockReset();
  sm.mockReset();
});

function writtenConfig(): any {
  expect(fm.writeFileSync).toHaveBeenCalledTimes(1);
  const [cfgPath, text] = fm.writeFileSync.mock.calls[0];
  expect(cfgPath).toBe(path.join(ENGINE_DIR, 'basalt_config.json'));
  return JSON.parse(String(text));
}

describe('writeConfigFile', () => {
  it('writes version 2 config with the port and the engine dir', () => {
    settingsWith([]);
    const cfgPath = writeConfigFile();
    expect(cfgPath).toBe(path.join(ENGINE_DIR, 'basalt_config.json'));
    expect(fm.mkdirSync).toHaveBeenCalledWith(ENGINE_DIR, { recursive: true });
    const cfg = writtenConfig();
    expect(cfg.version).toBe(2);
    expect(cfg.server).toEqual({ port: 9090 });
    expect(cfg.models).toEqual([]);
  });

  it('maps a model file inside engineDir to an engine-relative slash path', () => {
    settingsWith([{ alias: 'qwen', file: 'Qwen.basalt', repo: 'r', kv: 'int8', maxContext: 32768 }]);
    writeConfigFile();
    const cfg = writtenConfig();
    expect(cfg.models).toHaveLength(1);
    expect(cfg.models[0]).toEqual({
      model: 'models/Qwen.basalt',
      alias: 'qwen',
      gpu: 0,
      kv: 'int8',
      'max-context': 32768,
    });
  });

  it('keeps an absolute slash path for a model file outside engineDir', () => {
    const outside = path.join(path.sep, 'other');
    settingsWith([{ alias: 'x', file: path.join('..', '..', 'other', 'X.basalt'), repo: 'r', kv: 'fp16', maxContext: 4096 }]);
    writeConfigFile();
    const cfg = writtenConfig();
    const abs = path.resolve(outside, 'X.basalt');
    expect(cfg.models[0].model).toBe(abs.split(path.sep).join('/'));
    expect(cfg.models[0].model.startsWith(path.resolve(ENGINE_DIR) + path.sep)).toBe(false);
  });

  it('maps the vision setting: off/undefined omitted, gpu0 -> 0, dynamic/cpu as string', () => {
    settingsWith([
      { alias: 'a', file: 'a.basalt', repo: 'r', kv: 'int8', maxContext: 1024 }, // undefined -> omitted
      { alias: 'b', file: 'b.basalt', repo: 'r', kv: 'int8', maxContext: 1024, vision: 'off' },
      { alias: 'c', file: 'c.basalt', repo: 'r', kv: 'int8', maxContext: 1024, vision: 'gpu0' },
      { alias: 'd', file: 'd.basalt', repo: 'r', kv: 'int8', maxContext: 1024, vision: 'dynamic' },
      { alias: 'e', file: 'e.basalt', repo: 'r', kv: 'int8', maxContext: 1024, vision: 'cpu' },
    ]);
    writeConfigFile();
    const cfg = writtenConfig();
    expect(cfg.models[0]).not.toHaveProperty('vision');
    expect(cfg.models[1]).not.toHaveProperty('vision');
    expect(cfg.models[2].vision).toBe(0);
    expect(cfg.models[3].vision).toBe('dynamic');
    expect(cfg.models[4].vision).toBe('cpu');
  });

  it('writes pretty-printed JSON', () => {
    settingsWith([]);
    writeConfigFile();
    const text = String(fm.writeFileSync.mock.calls[0][1]);
    expect(text).toContain('\n  "version": 2');
    expect(fm.writeFileSync.mock.calls[0][2]).toBe('utf8');
  });
});