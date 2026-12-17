import { ipcMain } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { loadSettings } from './store';
import { engineBinPath, checkGpu, findUv } from './engine';
import { ffmpegStatus } from './ffmpeg';
import { tMain } from './i18n';

/** In-app repair actions the UI can offer next to a failing check line.
 *  'engine'/'env'/'ffmpeg' run an existing install/repair flow; 'driver'/'cuda'
 *  are guidance links (the app cannot install GPU drivers or the CUDA toolkit). */
export type CheckFix = 'engine' | 'env' | 'ffmpeg' | 'driver' | 'cuda';

export interface CheckLine {
  icon: 'ok' | 'warn' | 'fail';
  text: string;
  fix?: CheckFix;
}

/** Basalt needs driver R580+ (CUDA 13, Blackwell sm_120). */
function driverOk(version: string): boolean {
  const major = parseInt(version.split('.')[0] ?? '', 10);
  return !Number.isNaN(major) && major >= 580;
}

function ldconfigHas(pattern: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('ldconfig', ['-p'], (err, stdout) => resolve(!err && stdout.includes(pattern)));
  });
}

/** Our own readiness check — the release archives (e.g. v0.7.x) have no `basalt doctor`,
 *  so the app checks the pieces itself: engine, Python env, uv, GPU + driver, cuBLAS 13,
 *  and FFmpeg (only when a model has vision enabled). Failing lines carry a `fix`
 *  action id the setup UI turns into a one-click repair button. */
export async function runReadinessChecks(): Promise<{ ok: boolean; lines: CheckLine[] }> {
  const s = loadSettings();
  const lines: CheckLine[] = [];
  let ok = true;
  const push = (good: boolean, text: string, warnOnly = false, fix?: CheckFix) => {
    lines.push({ icon: good ? 'ok' : warnOnly ? 'warn' : 'fail', text, ...(good || !fix ? {} : { fix }) });
    if (!good && !warnOnly) ok = false;
  };

  // engine binary
  const bin = engineBinPath(s.engineDir);
  push(!!bin, tMain('checks.engine', s.engineDir), false, 'engine');

  // Python environment
  const hasVenv = fs.existsSync(path.join(s.engineDir, '.venv'));
  push(hasVenv, tMain(hasVenv ? 'checks.venvOk' : 'checks.venvFail'), false, 'env');

  // uv
  const uv = await findUv(s.engineDir);
  push(!!uv, tMain(uv ? 'checks.uvOk' : 'checks.uvFail'), false, 'env');

  // GPU + driver
  const gpu = await checkGpu();
  if (!gpu.ok) {
    push(false, tMain('checks.noGpu'));
  } else {
    for (const g of gpu.gpus) {
      const parts = g.split(',').map((p) => p.trim());
      const drv = parts[1] ?? '';
      const drvOk = driverOk(drv);
      push(drvOk, tMain('checks.gpu', parts[0] ?? g, drv, drvOk ? tMain('checks.driverOk') : tMain('checks.driverOld')), !drvOk, 'driver');
    }
  }

  // cuBLAS 13 — beside the engine binary or on PATH (Windows), system loader (Linux)
  if (process.platform === 'win32') {
    const dirs = [bin ? path.dirname(bin) : s.engineDir, ...(process.env.PATH || '').split(path.delimiter).filter(Boolean)];
    const has = (name: string) =>
      dirs.some((d) => {
        try {
          return fs.readdirSync(d).some((f) => f.toLowerCase() === name);
        } catch {
          return false;
        }
      });
    const cublasOk = has('cublas64_13.dll') && has('cublaslt64_13.dll');
    push(cublasOk, tMain(cublasOk ? 'checks.cublasOk' : 'checks.cublasFailWin'), false, 'cuda');
  } else {
    const cublasOk = (await ldconfigHas('libcublas.so.13')) && (await ldconfigHas('libcublasLt.so.13'));
    push(cublasOk, tMain(cublasOk ? 'checks.cublasOk' : 'checks.cublasFailLinux'), false, 'cuda');
  }

  // FFmpeg — only matters when a model has vision enabled
  const visionOn = s.activatedModels.some((m) => (m.vision ?? 'off') !== 'off');
  if (visionOn) {
    const ff = await ffmpegStatus();
    push(ff.ok, tMain(ff.ok ? 'checks.ffmpegOk' : 'checks.ffmpegFail', ff.where ?? ''), false, 'ffmpeg');
  } else {
    lines.push({ icon: 'ok', text: tMain('checks.ffmpegSkip') });
  }

  return { ok, lines };
}

export function registerChecksIpc() {
  ipcMain.handle('engine:checks', () => runReadinessChecks());
  // total VRAM across GPUs + system RAM — the Models page turns these into
  // "will this pack fit" hints, together with the activated-slot budget
  ipcMain.handle('gpu:fit', async () => {
    const gpu = await checkGpu();
    return {
      ok: gpu.ok,
      vramMiBs: gpu.vramMiBs,
      ramMiBs: Math.round(os.totalmem() / 1048576),
    };
  });
}