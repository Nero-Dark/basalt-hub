import { describe, it, expect, vi, beforeEach } from 'vitest';
import { app } from 'electron';
import { checkGpu, getEngineStatus } from '../electron/lib/engine';
import { getServerLogs, getServerState, getServerStateDetail } from '../electron/lib/server';
import { loadSettings } from '../electron/lib/store';
import { buildDiagReport } from '../electron/lib/diag';

vi.mock('electron', () => ({
  __esModule: true,
  app: { getVersion: vi.fn(() => '9.9.9') },
  ipcMain: { handle: vi.fn() },
}));

const { engineMock, serverMock, storeMock } = vi.hoisted(() => ({
  engineMock: { checkGpu: vi.fn(), getEngineStatus: vi.fn() },
  serverMock: { getServerLogs: vi.fn(), getServerState: vi.fn(), getServerStateDetail: vi.fn() },
  storeMock: { loadSettings: vi.fn() },
}));

vi.mock('../electron/lib/engine', () => engineMock);
vi.mock('../electron/lib/server', () => serverMock);
vi.mock('../electron/lib/store', () => storeMock);

const baseSettings = {
  port: 8080,
  lanExpose: true,
  lanApiKey: 'super-secret-key',
  maxRunning: 4,
  language: 'en',
  engineDir: 'C:\\eng',
  modelsDir: 'C:\\eng\\models',
  prompts: [{ id: 'p1', name: 'n', text: 't' }],
  activatedModels: [
    { alias: 'qwen', file: 'f.basalt', repo: 'r', kv: 'int8', maxContext: 32768, vision: 'gpu0' },
  ],
};

beforeEach(() => {
  vi.mocked(app.getVersion).mockReturnValue('9.9.9');
  engineMock.checkGpu.mockReset();
  engineMock.getEngineStatus.mockReset();
  serverMock.getServerLogs.mockReset();
  serverMock.getServerState.mockReset();
  serverMock.getServerStateDetail.mockReset();
  storeMock.loadSettings.mockReset();

  storeMock.loadSettings.mockReturnValue(baseSettings);
  engineMock.checkGpu.mockResolvedValue({
    ok: true,
    gpus: ['NVIDIA GeForce RTX 5090, 576.02, 32567 MiB'],
    vramMiBs: [32567.6],
  });
  engineMock.getEngineStatus.mockResolvedValue({
    installed: true,
    version: '0.8.1',
    dir: 'C:\\eng',
    binPath: 'C:\\eng\\bin\\basalt.exe',
    hasVenv: true,
    uvPath: 'C:\\eng\\.tools\\uv\\uv.exe',
    installing: false,
  });
  serverMock.getServerState.mockReturnValue('ready');
  serverMock.getServerStateDetail.mockReturnValue('Server ready');
  serverMock.getServerLogs.mockReturnValue(Array.from({ length: 150 }, (_, i) => `line-${i}`));
});

describe('buildDiagReport', () => {
  it('contains all sections with app, engine and server facts', async () => {
    const report = await buildDiagReport();

    expect(report).toContain('Basalt Hub diagnostic report');
    expect(report).toContain('=== App ===');
    expect(report).toContain('version: 9.9.9');
    expect(report).toContain('=== OS ===');
    expect(report).toContain('=== GPU ===');
    expect(report).toContain('=== Engine ===');
    expect(report).toContain('=== Server ===');
    expect(report).toContain('=== Settings ===');

    expect(report).toContain('installed: yes');
    expect(report).toContain('version: 0.8.1');
    expect(report).toContain('hasVenv: yes');
    expect(report).toContain('uvPath: yes');
    expect(report).toContain('state: ready');
    expect(report).toContain('detail: Server ready');
  });

  it('formats the GPU summary line from nvidia-smi data', async () => {
    const report = await buildDiagReport();
    expect(report).toContain('gpu[0]: NVIDIA GeForce RTX 5090 | driver 576.02 | vram 32568 MiB');
  });

  it('falls back to the CSV vram field when vramMiBs is missing an entry', async () => {
    engineMock.checkGpu.mockResolvedValue({
      ok: true,
      gpus: ['Card A, 580.1, 11 MiB', 'Card B, 580.2, 22 MiB'],
      vramMiBs: [100], // only the first card has a parsed value
    });
    const report = await buildDiagReport();
    expect(report).toContain('gpu[0]: Card A | driver 580.1 | vram 100 MiB');
    expect(report).toContain('gpu[1]: Card B | driver 580.2 | vram 22 MiB');
  });

  it('marks GPU and engine sections unavailable when their probes fail', async () => {
    engineMock.checkGpu.mockRejectedValue(new Error('no nvidia-smi'));
    engineMock.getEngineStatus.mockRejectedValue(new Error('boom'));
    const report = await buildDiagReport();
    const gpuSection = report.split('=== GPU ===')[1].split('===')[0];
    const engineSection = report.split('=== Engine ===')[1].split('===')[0];
    expect(gpuSection).toContain('unavailable');
    expect(engineSection).toContain('unavailable');
  });

  it('never leaks the LAN API key value', async () => {
    const report = await buildDiagReport();
    expect(report).toContain('lanApiKey: (set)');
    expect(report).not.toContain('super-secret-key');

    storeMock.loadSettings.mockReturnValue({ ...baseSettings, lanApiKey: '' });
    const report2 = await buildDiagReport();
    expect(report2).toContain('lanApiKey: (not set)');
  });

  it('includes only the last 100 log lines', async () => {
    const report = await buildDiagReport();
    expect(report).toContain('lastLogs: 100 line(s)');
    expect(report).toContain('line-149');
    expect(report).toContain('line-50');
    expect(report).not.toContain('line-49');
  });

  it('prints a placeholder when there are no logs', async () => {
    serverMock.getServerLogs.mockReturnValue([]);
    const report = await buildDiagReport();
    expect(report).toContain('lastLogs: 0 line(s)');
    expect(report).toContain('(empty)');
  });

  it('summarizes settings and lists activated models without prompt texts', async () => {
    const report = await buildDiagReport();
    expect(report).toContain('port: 8080');
    expect(report).toContain('lanExpose: yes');
    expect(report).toContain('maxRunning: 4');
    expect(report).toContain('prompts: 1');
    expect(report).toContain('activatedModels: 1');
    expect(report).toContain('- alias: qwen | file: f.basalt | kv: int8 | maxContext: 32768 | vision: gpu0');
    expect(report).not.toContain('prompt text');
  });

  it('defaults the vision field to "off" in model lines', async () => {
    storeMock.loadSettings.mockReturnValue({
      ...baseSettings,
      activatedModels: [{ alias: 'm', file: 'f.basalt', repo: 'r', kv: 'fp16', maxContext: 1024 }],
    });
    const report = await buildDiagReport();
    expect(report).toContain('- alias: m | file: f.basalt | kv: fp16 | maxContext: 1024 | vision: off');
  });

  it('ends with exactly one trailing newline', async () => {
    const report = await buildDiagReport();
    expect(report.endsWith('\n')).toBe(true);
    expect(report.endsWith('\n\n')).toBe(false);
  });
});