import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';
import { ipcMain } from 'electron';
import { runReadinessChecks, registerChecksIpc } from '../electron/lib/checks';

vi.mock('electron', () => ({
  __esModule: true,
  ipcMain: { handle: vi.fn() },
}));

const { storeMock, engineMock, ffmpegMock, i18nMock, fsMock, cpMock } = vi.hoisted(() => ({
  storeMock: { loadSettings: vi.fn() },
  engineMock: { engineBinPath: vi.fn(), checkGpu: vi.fn(), findUv: vi.fn() },
  ffmpegMock: { ffmpegStatus: vi.fn() },
  i18nMock: { tMain: vi.fn((k: string) => k) },
  fsMock: { existsSync: vi.fn(), readdirSync: vi.fn() },
  cpMock: { execFile: vi.fn() },
}));

vi.mock('../electron/lib/store', () => storeMock);
vi.mock('../electron/lib/engine', () => engineMock);
vi.mock('../electron/lib/ffmpeg', () => ffmpegMock);
vi.mock('../electron/lib/i18n', () => i18nMock);
vi.mock('node:fs', () => ({ __esModule: true, default: fsMock, ...fsMock }));
vi.mock('node:child_process', () => ({ __esModule: true, ...cpMock }));

const ENG = path.join(path.sep, 'eng');
const BIN = path.join(ENG, 'basalt.exe');
const VENV = path.join(ENG, '.venv');
const GPU_OK = 'NVIDIA GeForce RTX 5070 Ti, 590.48, 16303 MiB';
const CUBLAS_OUT = 'libcublas.so.13\n\tlibcublasLt.so.13\n';

/** Everything passing: engine binary, .venv, uv, driver 590, cuBLAS (both the
 *  Windows DLL scan and the Linux ldconfig probe report present), no vision. */
function setGoodDefaults(opts?: { vision?: boolean }) {
  storeMock.loadSettings.mockReturnValue({
    engineDir: ENG,
    activatedModels: opts?.vision ? [{ alias: 'm', vision: 'dynamic' }] : [],
  });
  engineMock.engineBinPath.mockReturnValue(BIN);
  fsMock.existsSync.mockReturnValue(true);
  engineMock.findUv.mockResolvedValue(path.join(ENG, '.tools', 'uv', 'uv.exe'));
  engineMock.checkGpu.mockResolvedValue({ ok: true, gpus: [GPU_OK], vramMiBs: [16303] });
  fsMock.readdirSync.mockImplementation((d: string) =>
    d === ENG ? ['cublas64_13.dll', 'cublaslt64_13.dll'] : [],
  );
  cpMock.execFile.mockImplementation((_cmd: string, _args: string[], cb: (e: Error | null, out: string) => void) =>
    cb(null, CUBLAS_OUT),
  );
  ffmpegMock.ffmpegStatus.mockResolvedValue({ ok: true, where: ENG, files: ['avformat-61.dll'] });
}

function line(res: { lines: { icon: string; text: string; fix?: string }[] }, key: string) {
  const l = res.lines.find((x) => x.text === key);
  if (!l) throw new Error(`no line with text ${key}; got: ${res.lines.map((x) => x.text).join(', ')}`);
  return l;
}

beforeEach(() => {
  vi.clearAllMocks();
  setGoodDefaults();
});

describe('runReadinessChecks — fix actions', () => {
  it('everything good: ok, and no line carries a fix', async () => {
    const res = await runReadinessChecks();
    expect(res.ok).toBe(true);
    expect(res.lines.every((l) => l.fix === undefined)).toBe(true);
    expect(line(res, 'checks.engine').icon).toBe('ok');
    expect(line(res, 'checks.venvOk').icon).toBe('ok');
    expect(line(res, 'checks.uvOk').icon).toBe('ok');
    expect(line(res, 'checks.gpu').icon).toBe('ok');
    expect(line(res, 'checks.cublasOk').icon).toBe('ok');
    // vision off → FFmpeg check is skipped with an informational line
    expect(line(res, 'checks.ffmpegSkip').icon).toBe('ok');
    expect(ffmpegMock.ffmpegStatus).not.toHaveBeenCalled();
  });

  it('missing engine binary: fail line with the engine fix', async () => {
    engineMock.engineBinPath.mockReturnValue(null);
    fsMock.existsSync.mockReturnValue(false);
    engineMock.findUv.mockResolvedValue(null);
    const res = await runReadinessChecks();
    expect(res.ok).toBe(false);
    const eng = line(res, 'checks.engine');
    expect(eng.icon).toBe('fail');
    expect(eng.fix).toBe('engine');
  });

  it('missing .venv and uv: both lines offer the environment repair', async () => {
    fsMock.existsSync.mockReturnValue(false);
    engineMock.findUv.mockResolvedValue(null);
    const res = await runReadinessChecks();
    expect(res.ok).toBe(false);
    expect(line(res, 'checks.venvFail').fix).toBe('env');
    expect(line(res, 'checks.uvFail').fix).toBe('env');
  });

  it('old driver: warning line with the driver fix, overall result stays ok', async () => {
    engineMock.checkGpu.mockResolvedValue({
      ok: true,
      gpus: ['NVIDIA GeForce RTX 5070 Ti, 570.86, 16303 MiB'],
      vramMiBs: [16303],
    });
    const res = await runReadinessChecks();
    expect(res.ok).toBe(true); // driver problem is warn-only
    const gpu = line(res, 'checks.gpu');
    expect(gpu.icon).toBe('warn');
    expect(gpu.fix).toBe('driver');
  });

  it('no GPU at all: fail line without a fix (hardware cannot be installed)', async () => {
    engineMock.checkGpu.mockResolvedValue({ ok: false, gpus: [], vramMiBs: [] });
    const res = await runReadinessChecks();
    expect(res.ok).toBe(false);
    const noGpu = line(res, 'checks.noGpu');
    expect(noGpu.icon).toBe('fail');
    expect(noGpu.fix).toBeUndefined();
  });

  it('cuBLAS missing: fail line with the cuda fix', async () => {
    // Windows: no DLL in any scanned dir; Linux: ldconfig finds nothing
    fsMock.readdirSync.mockImplementation(() => []);
    cpMock.execFile.mockImplementation((_cmd: string, _args: string[], cb: (e: Error | null, out: string) => void) =>
      cb(null, ''),
    );
    const res = await runReadinessChecks();
    expect(res.ok).toBe(false);
    const fail = res.lines.find((l) => l.text === 'checks.cublasFailWin' || l.text === 'checks.cublasFailLinux');
    expect(fail).toBeDefined();
    expect(fail!.icon).toBe('fail');
    expect(fail!.fix).toBe('cuda');
  });

  it('vision enabled and FFmpeg missing: fail line with the ffmpeg fix', async () => {
    setGoodDefaults({ vision: true });
    ffmpegMock.ffmpegStatus.mockResolvedValue({ ok: false, where: null, files: [] });
    const res = await runReadinessChecks();
    expect(res.ok).toBe(false);
    const ff = line(res, 'checks.ffmpegFail');
    expect(ff.icon).toBe('fail');
    expect(ff.fix).toBe('ffmpeg');
  });

  it('vision enabled and FFmpeg present: ok line, no fix', async () => {
    setGoodDefaults({ vision: true });
    const res = await runReadinessChecks();
    expect(res.ok).toBe(true);
    const ff = line(res, 'checks.ffmpegOk');
    expect(ff.icon).toBe('ok');
    expect(ff.fix).toBeUndefined();
  });
});

describe('registerChecksIpc', () => {
  it('registers the engine:checks and gpu:fit handlers', () => {
    registerChecksIpc();
    const channels = vi.mocked(ipcMain.handle).mock.calls.map((c) => c[0]);
    expect(channels).toContain('engine:checks');
    expect(channels).toContain('gpu:fit');
  });
});