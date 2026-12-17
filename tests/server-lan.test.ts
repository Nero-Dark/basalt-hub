import { describe, it, expect, vi } from 'vitest';

vi.mock('electron', () => ({ __esModule: true, ipcMain: { handle: vi.fn() } }));
vi.mock('../electron/lib/store', () => ({
  loadSettings: vi.fn(),
  saveSettings: vi.fn(),
  getDataDir: vi.fn(),
  engineAuthHeaders: vi.fn(),
}));
vi.mock('../electron/lib/engine', () => ({ engineBinPath: vi.fn() }));
vi.mock('../electron/lib/i18n', () => ({ tMain: vi.fn((k: string) => k) }));

import { lanBindArgs } from '../electron/lib/server';

describe('lanBindArgs — fail-closed LAN binding', () => {
  it('LAN off: no bind args, even when a key file exists', () => {
    expect(lanBindArgs(false, '/x/lan-api-key.txt')).toEqual([]);
  });

  it('LAN on + key file: binds 0.0.0.0 and passes the key file', () => {
    expect(lanBindArgs(true, '/x/lan-api-key.txt')).toEqual([
      '--host',
      '0.0.0.0',
      '--api-key-file',
      '/x/lan-api-key.txt',
    ]);
  });

  it('LAN on but key file unwritable: fail closed — no bind args at all (loopback only)', () => {
    // the security invariant: never expose 0.0.0.0 without an API key
    expect(lanBindArgs(true, null)).toEqual([]);
  });
});