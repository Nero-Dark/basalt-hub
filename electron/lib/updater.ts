import { app, ipcMain, shell, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { downloadFile } from './http';
import { tMain } from './i18n';

const REPO = 'Nero-Dark/basalt-hub';
const LATEST_API = `https://api.github.com/repos/${REPO}/releases/latest`;

export interface UpdateInfo {
  current: string;
  latest: string;
  available: boolean;
  url: string;
  /** false where in-app download is not possible (macOS) — the app only opens the page. */
  downloadable: boolean;
  assetName?: string;
  assetUrl?: string;
}

let latestCache: UpdateInfo | null = null;
let cacheAt = 0;
let downloading = false;
let downloadedPath: string | null = null;

const CACHE_MS = 60 * 60 * 1000; // 1 hour

function semverParts(v: string): number[] {
  return v
    .replace(/^v/i, '')
    .split(/[-+]/)[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
}

export function isNewer(a: string, b: string): boolean {
  const pa = semverParts(a);
  const pb = semverParts(b);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
}

function platformAsset(assets: { name: string; browser_download_url: string }[]): { name: string; url: string } | null {
  if (process.platform === 'win32' && process.arch === 'x64') {
    const a = assets.find((x) => /win-x64-setup\.exe$/i.test(x.name));
    return a ? { name: a.name, url: a.browser_download_url } : null;
  }
  if (process.platform === 'linux' && process.arch === 'x64') {
    const a = assets.find((x) => /linux-x86_64\.AppImage$/i.test(x.name));
    return a ? { name: a.name, url: a.browser_download_url } : null;
  }
  // macOS dmg: self-replacement is unsafe (quarantine, no signed updates) — offer the page only
  return null;
}

export async function checkForUpdate(force = false): Promise<UpdateInfo> {
  if (!force && latestCache && Date.now() - cacheAt < CACHE_MS) return latestCache;
  const current = app.getVersion();
  const res = await fetch(LATEST_API, {
    headers: { 'User-Agent': 'basalt-hub', Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub API: HTTP ${res.status}`);
  const rel = (await res.json()) as {
    tag_name?: string;
    html_url?: string;
    assets?: { name: string; browser_download_url: string }[];
  };
  const latest = rel.tag_name ?? '';
  const asset = platformAsset(rel.assets ?? []);
  latestCache = {
    current,
    latest,
    available: !!latest && isNewer(latest, current),
    url: rel.html_url ?? `https://github.com/${REPO}/releases`,
    downloadable: !!asset,
    assetName: asset?.name,
    assetUrl: asset?.url,
  };
  cacheAt = Date.now();
  return latestCache;
}

function emit(win: BrowserWindow | null, channel: string, payload: unknown) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

/** Called a few seconds after startup: notify the UI when a newer release exists. */
export async function autoCheckAndNotify(getWin: () => BrowserWindow | null) {
  try {
    const info = await checkForUpdate();
    if (info.available) emit(getWin(), 'updater:available', info);
  } catch {
    /* offline or rate-limited — silently skip */
  }
}

export function registerUpdaterIpc(getWin: () => BrowserWindow | null) {
  ipcMain.handle('updater:check', async (_e, force?: boolean) => {
    try {
      return { ok: true, info: await checkForUpdate(force === true) };
    } catch (err) {
      return { ok: false, error: String(err instanceof Error ? err.message : err) };
    }
  });

  ipcMain.handle('updater:download', async () => {
    const win = getWin();
    const progress = (percent?: number, detail?: string) =>
      emit(win, 'updater:progress', { percent, detail });
    if (downloading) return { ok: false, error: tMain('update.alreadyDownloading') };
    try {
      const info = await checkForUpdate(true);
      if (!info.available || !info.assetUrl) return { ok: false, error: tMain('update.notDownloadable') };
      downloading = true;
      downloadedPath = null;
      progress(0);
      const tmpDir = path.join(os.tmpdir(), 'basalt-hub-update');
      fs.rmSync(tmpDir, { recursive: true, force: true });
      const dest = path.join(tmpDir, info.assetName ?? 'update');
      await downloadFile(info.assetUrl, dest, (p) => {
        progress(p.total > 0 ? Math.round((p.received / p.total) * 100) : undefined, `${p.received}`);
      });
      // downloaded files lose the exec bit — the AppImage needs it to run
      if (process.platform === 'linux') fs.chmodSync(dest, 0o755);
      downloadedPath = dest;
      progress(100);
      return { ok: true, path: dest };
    } catch (err) {
      return { ok: false, error: String(err instanceof Error ? err.message : err) };
    } finally {
      downloading = false;
    }
  });

  ipcMain.handle('updater:install', async () => {
    if (!downloadedPath || !fs.existsSync(downloadedPath)) return { ok: false, error: tMain('update.noDownload') };
    if (process.platform === 'win32') {
      // launch the installer detached, then quit so it can replace the files
      const child = spawn(downloadedPath, [], { detached: true, stdio: 'ignore', windowsHide: false });
      child.unref();
      setTimeout(() => app.quit(), 800);
      return { ok: true };
    }
    // linux AppImage: run it — the wizard replaces the old copy
    await shell.openPath(downloadedPath);
    return { ok: true };
  });
}