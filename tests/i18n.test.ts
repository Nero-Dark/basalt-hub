import { describe, it, expect, vi, beforeEach } from 'vitest';

const { storeMock } = vi.hoisted(() => ({
  storeMock: {
    loadSettings: vi.fn(),
    saveSettings: vi.fn(),
    getDataDir: vi.fn(),
    engineAuthHeaders: vi.fn(),
  },
}));

vi.mock('../electron/lib/store', () => storeMock);

import { tMain } from '../electron/lib/i18n';

beforeEach(() => {
  storeMock.loadSettings.mockReset();
  storeMock.loadSettings.mockReturnValue({ language: 'en' });
});

describe('tMain', () => {
  it('picks the message for the configured language', () => {
    expect(tMain('server.readyDetail')).toBe('Server ready');
    storeMock.loadSettings.mockReturnValue({ language: 'ru' });
    expect(tMain('server.readyDetail')).toBe('Сервер готов');
    storeMock.loadSettings.mockReturnValue({ language: 'es' });
    expect(tMain('server.readyDetail')).toBe('Servidor listo');
    storeMock.loadSettings.mockReturnValue({ language: 'zh' });
    expect(tMain('server.readyDetail')).toBe('服务器就绪');
  });

  it('returns the raw key for unknown keys without consulting settings', () => {
    expect(tMain('no.such.key')).toBe('no.such.key');
    expect(tMain('')).toBe('');
    expect(storeMock.loadSettings).not.toHaveBeenCalled();
  });

  it('interpolates {0}, {1}, ... positional args', () => {
    expect(tMain('server.exited', 137)).toBe('Process exited with code 137');
    expect(tMain('engine.noAsset', 'v0.8.0', 'linux-x64')).toBe('Release v0.8.0 has no archive for linux-x64');
    storeMock.loadSettings.mockReturnValue({ language: 'ru' });
    expect(tMain('engine.noAsset', 'v0.8.0', 'linux-x64')).toBe('В релизе v0.8.0 нет архива для linux-x64');
  });

  it('leaves placeholders untouched when no args are passed', () => {
    expect(tMain('server.portBusy')).toBe('Port {0} is already used by another program. Change the port in Settings, then start the server again.');
  });

  it('falls back to English for an unknown language', () => {
    storeMock.loadSettings.mockReturnValue({ language: 'fr' });
    expect(tMain('server.readyDetail')).toBe('Server ready');
    expect(tMain('server.loadingModel')).toBe('Loading model…');
  });
});