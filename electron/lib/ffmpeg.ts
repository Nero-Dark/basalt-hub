import { ipcMain, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import extractZip from 'extract-zip';
import { loadSettings } from './store';
import { engineBinPath } from './engine';
import { downloadFile } from './http';
import { tMain } from './i18n';

/** BtbN FFmpeg Builds — the "latest" release always carries these stable asset names. */
const BTBN_LATEST = 'https://api.github.com/repos/BtbN/FFmpeg-Builds/releases/latest';

export interface FfmpegStatus {
  ok: boolean;
  where: string | null;
  files: string[];
  hint?: string;
}

/** Folder beside basalt.exe where the FFmpeg DLLs must live (Windows). */
export function ffmpegTargetDir(engineDir: string): string | null {
  const bin = engineBinPath(engineDir);
  return bin ? path.dirname(bin) : null;
}

function scanDirForAvformat(dir: string): string[] {
  try {
    return fs.readdirSync(dir).filter((f) => /^avformat-\d+\.dll$/i.test(f));
  } catch {
    return [];
  }
}

/** Basalt loads FFmpeg's shared libraries (avformat/avcodec/avutil/swscale, releases 6-9)
 *  beside basalt.exe or from a PATH directory. On Linux the system loader finds them. */
export async function ffmpegStatus(): Promise<FfmpegStatus> {
  const s = loadSettings();
  if (process.platform === 'win32') {
    const target = ffmpegTargetDir(s.engineDir);
    if (target) {
      const found = scanDirForAvformat(target);
      if (found.length > 0) return { ok: true, where: target, files: found };
    }
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
      if (!dir) continue;
      const found = scanDirForAvformat(dir);
      if (found.length > 0) return { ok: true, where: dir, files: found };
    }
    return { ok: false, where: null, files: [] };
  }
  return new Promise((resolve) => {
    execFile('ldconfig', ['-p'], (err, stdout) => {
      if (!err && /libavformat\.so/.test(stdout)) {
        return resolve({ ok: true, where: 'ldconfig', files: ['libavformat'] });
      }
      resolve({ ok: false, where: null, files: [], hint: tMain('ffmpeg.linuxHint') });
    });
  });
}

let installing = false;

export function registerFfmpegIpc(getWin: () => BrowserWindow | null) {
  ipcMain.handle('ffmpeg:status', () => ffmpegStatus());

  ipcMain.handle('ffmpeg:install', async () => {
    const win = getWin();
    const progress = (stage: string, detail?: string, percent?: number) => {
      if (win && !win.isDestroyed()) win.webContents.send('ffmpeg:progress', { stage, detail, percent });
    };
    if (installing) return { ok: false, error: tMain('ffmpeg.alreadyRunning') };
    installing = true;
    try {
      if (process.platform !== 'win32' || process.arch !== 'x64') {
        return { ok: false, error: tMain('ffmpeg.unsupported') };
      }
      const s = loadSettings();
      const target = ffmpegTargetDir(s.engineDir);
      if (!target) return { ok: false, error: tMain('engine.notInstalled') };

      progress('find');
      const res = await fetch(BTBN_LATEST, {
        headers: { 'User-Agent': 'basalt-hub', Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) throw new Error(`GitHub API: HTTP ${res.status}`);
      const rel = (await res.json()) as { assets?: { name: string; browser_download_url: string }[] };
      const assets = rel.assets ?? [];
      const wanted =
        assets.find((a) => a.name === 'ffmpeg-n8.1-latest-win64-gpl-shared-8.1.zip') ??
        assets.find((a) => a.name === 'ffmpeg-master-latest-win64-gpl-shared.zip');
      if (!wanted) throw new Error(tMain('ffmpeg.noAsset'));

      progress('download', tMain('ffmpeg.downloadDetail', wanted.name), 0);
      const tmpDir = path.join(os.tmpdir(), 'basalt-hub');
      fs.mkdirSync(tmpDir, { recursive: true });
      const zipPath = path.join(tmpDir, wanted.name);
      await downloadFile(wanted.browser_download_url, zipPath, (p) =>
        progress(
          'download',
          tMain('ffmpeg.downloadDetail', wanted.name),
          p.total > 0 ? Math.round((p.received / p.total) * 100) : undefined,
        ),
      );

      progress('extract', tMain('ffmpeg.extract'));
      const extractDir = path.join(tmpDir, 'ffmpeg-extract');
      fs.rmSync(extractDir, { recursive: true, force: true });
      await extractZip(zipPath, { dir: extractDir });
      const root = fs.readdirSync(extractDir)[0];
      const srcBin = path.join(extractDir, root ?? '', 'bin');
      const dlls = fs.readdirSync(srcBin).filter((f) => f.toLowerCase().endsWith('.dll'));
      if (dlls.length === 0) throw new Error(tMain('ffmpeg.noDll'));

      progress('copy', tMain('ffmpeg.copying'));
      for (const f of dlls) {
        fs.copyFileSync(path.join(srcBin, f), path.join(target, f));
      }
      fs.rmSync(zipPath, { force: true });
      fs.rmSync(extractDir, { recursive: true, force: true });

      progress('done', tMain('ffmpeg.done', target), 100);
      return { ok: true };
    } catch (err) {
      progress('error', (err as Error).message);
      return { ok: false, error: (err as Error).message };
    } finally {
      installing = false;
    }
  });
}