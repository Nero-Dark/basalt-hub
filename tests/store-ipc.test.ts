import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ipcMain } from 'electron';

vi.mock('electron', () => ({ __esModule: true, ipcMain: { handle: vi.fn() } }));

const { storeMock } = vi.hoisted(() => ({
  storeMock: { loadSettings: vi.fn(), saveSettings: vi.fn() },
}));
vi.mock('../electron/lib/store', () => storeMock);

import { registerStoreIpc } from '../electron/lib/store-ipc';

const im = vi.mocked(ipcMain.handle);

function saveHandler() {
  registerStoreIpc();
  const call = im.mock.calls.find((c) => c[0] === 'store:save-settings');
  if (!call) throw new Error('store:save-settings handler not registered');
  return call[1] as (e: unknown, s: Record<string, unknown>) => unknown;
}

beforeEach(() => {
  vi.clearAllMocks();
  storeMock.saveSettings.mockReturnValue({});
});

describe('store:save-settings field whitelist', () => {
  it('passes known AppSettings fields through unchanged', () => {
    const h = saveHandler();
    h({}, { port: 9090, lanExpose: true, language: 'ru' });
    expect(storeMock.saveSettings).toHaveBeenCalledWith({ port: 9090, lanExpose: true, language: 'ru' });
  });

  it('drops unknown fields', () => {
    const h = saveHandler();
    h({}, { port: 9090, evil: 'x', anotherOne: 42 });
    expect(storeMock.saveSettings).toHaveBeenCalledWith({ port: 9090 });
  });

  it('drops a __proto__ pollution attempt coming from a JSON payload', () => {
    const h = saveHandler();
    const payload = JSON.parse('{"port": 1, "__proto__": {"polluted": true}}') as Record<string, unknown>;
    h({}, payload);
    expect(storeMock.saveSettings).toHaveBeenCalledWith({ port: 1 });
    // and the prototype was not touched
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('handles non-object payloads without throwing', () => {
    const h = saveHandler();
    h({}, null);
    h({}, 'nope');
    expect(storeMock.saveSettings).toHaveBeenNthCalledWith(1, {});
    expect(storeMock.saveSettings).toHaveBeenNthCalledWith(2, {});
  });
});

describe('store:get-settings', () => {
  it('returns the current settings', () => {
    storeMock.loadSettings.mockReturnValue({ port: 8080 });
    registerStoreIpc();
    const call = im.mock.calls.find((c) => c[0] === 'store:get-settings');
    expect((call?.[1] as () => unknown)()).toEqual({ port: 8080 });
  });
});