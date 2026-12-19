import { app, ipcMain, shell, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { downloadFile, AbortError } from './http';
import { emit } from './emit';
import { fetchLatestRelease, isNewer, type GhReleaseAsset } from './ghrelease';
import { tMain } from './i18n';
import { stopServerQuiet } from './server';

export { isNewer } from './ghrelease';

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
let installing = false;

const CACHE_MS = 60 * 60 * 1000; // 1 hour
const UPDATE_TMP_DIR = path.join(os.tmpdir(), 'basalt-hub-update');
/** abort the installer download when no progress arrives for this long (stall watchdog) */
const DOWNLOAD_STALL_TIMEOUT_MS = 30_000;

/** Remove installer files left over from a previous update attempt (they are re-downloadable). */
function cleanupStaleInstaller() {
  try {
    fs.rmSync(UPDATE_TMP_DIR, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

function platformAsset(assets: GhReleaseAsset[]): { name: string; url: string } | null {
  if (process.platform === 'win32' && process.arch === 'x64') {
    const a = assets.find((x) => /win-x64-setup\.exe$/i.test(x.name));
    return a ? { name: a.name, url: a.url } : null;
  }
  if (process.platform === 'linux' && process.arch === 'x64') {
    const a = assets.find((x) => /linux-x86_64\.AppImage$/i.test(x.name));
    return a ? { name: a.name, url: a.url } : null;
  }
  // macOS dmg: self-replacement is unsafe (quarantine, no signed updates) — offer the page only
  return null;
}

export async function checkForUpdate(force = false): Promise<UpdateInfo> {
  if (!force && latestCache && Date.now() - cacheAt < CACHE_MS) return latestCache;
  const current = app.getVersion();
  const rel = await fetchLatestRelease(LATEST_API);
  const latest = rel.tag;
  const asset = platformAsset(rel.assets);
  latestCache = {
    current,
    latest,
    available: !!latest && isNewer(latest, current),
    url: rel.htmlUrl ?? `https://github.com/${REPO}/releases`,
    downloadable: !!asset,
    assetName: asset?.name,
    assetUrl: asset?.url,
  };
  cacheAt = Date.now();
  return latestCache;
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
  // drop installer leftovers from earlier update attempts on startup
  cleanupStaleInstaller();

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
      fs.rmSync(UPDATE_TMP_DIR, { recursive: true, force: true });
      const dest = path.join(UPDATE_TMP_DIR, info.assetName ?? 'update');
      // stall watchdog: a hung connection must not spin the button forever.
      // The timer resets on every progress tick, so a slow-but-alive download
      // (multi-hundred-MB installers on weak links) is never cut off.
      const ctrl = new AbortController();
      let watchdog = setTimeout(() => ctrl.abort(), DOWNLOAD_STALL_TIMEOUT_MS);
      try {
        await downloadFile(
          info.assetUrl,
          dest,
          (p) => {
            clearTimeout(watchdog);
            watchdog = setTimeout(() => ctrl.abort(), DOWNLOAD_STALL_TIMEOUT_MS);
            progress(p.total > 0 ? Math.round((p.received / p.total) * 100) : undefined, `${p.received}`);
          },
          ctrl.signal,
        );
      } finally {
        clearTimeout(watchdog);
      }
      // downloaded files lose the exec bit — the AppImage needs it to run
      if (process.platform === 'linux') fs.chmodSync(dest, 0o755);
      downloadedPath = dest;
      progress(100);
      return { ok: true, path: dest };
    } catch (err) {
      if (err instanceof AbortError) return { ok: false, error: tMain('update.downloadStalled') };
      return { ok: false, error: String(err instanceof Error ? err.message : err) };
    } finally {
      downloading = false;
    }
  });

  ipcMain.handle('updater:install', async () => {
    if (installing) return { ok: false, error: tMain('update.installInProgress') };
    if (!downloadedPath || !fs.existsSync(downloadedPath)) return { ok: false, error: tMain('update.noDownload') };
    installing = true;

    if (process.platform === 'win32') {
      // release engine files first, otherwise the uninstaller cannot remove them
      stopServerQuiet(getWin);
      // small delay so the IPC response reaches the renderer before the app quits
      await new Promise((r) => setTimeout(r, 300));

      // Launch the installer through the Windows shell so it OUTLIVES our exit.
      // A plain child_process.spawn — even with detached:true — is torn down
      // together with the app (same process job on Windows), which is exactly why
      // the old PowerShell helper died before it could start the installer.
      // shell.openPath hands the file to Explorer, so the installer runs
      // independently of us. The NSIS installer then closes the still-running app
      // on its own (its CHECK_APP_RUNNING macro) before copying files. The order
      // is: installer opens first, the app closes a moment later. User data
      // (settings/conversations) is never touched.
      const openErr = await shell.openPath(downloadedPath);
      if (openErr) {
        installing = false;
        return { ok: false, error: openErr };
      }
      app.quit();
      return { ok: true };
    }

    // linux AppImage: run it — the wizard replaces the old copy
    const openErr = await shell.openPath(downloadedPath);
    if (openErr) {
      installing = false;
      return { ok: false, error: openErr };
    }
    return { ok: true };
  });
}
