import { app, ipcMain, shell, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { downloadFile } from './http';
import { tMain } from './i18n';
import { stopServerQuiet } from './server';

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

/** Remove installer files left over from a previous update attempt (they are re-downloadable). */
function cleanupStaleInstaller() {
  try {
    fs.rmSync(UPDATE_TMP_DIR, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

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
    if (installing) return { ok: false, error: tMain('update.installInProgress') };
    if (!downloadedPath || !fs.existsSync(downloadedPath)) return { ok: false, error: tMain('update.noDownload') };
    installing = true;

    if (process.platform === 'win32') {
      // release engine files first, otherwise the uninstaller cannot remove them
      stopServerQuiet(getWin);
      // small delay so the IPC response reaches the renderer before the app quits
      await new Promise((r) => setTimeout(r, 300));

      const uninstaller = findOldUninstaller();
      const installer = downloadedPath;
      // The upgrade runs from a .bat file that survives our exit:
      // wait until this process is really gone -> silently uninstall the old copy -> run the installer.
      // NOTE: spawn WITHOUT detached:true — on Windows DETACHED_PROCESS makes cmd.exe get a
      // fresh console and the "hide window" flag is ignored, which flashed terminal windows.
      // The uninstall keeps user data (no deleteAppDataOnUninstall), so settings/conversations survive.
      const uninstallCmd = uninstaller ? `call "${uninstaller.path}" /S ${uninstaller.flags}`.trimEnd() : '';
      const batPath = path.join(UPDATE_TMP_DIR, 'apply-update.bat');
      const bat = [
        '@echo off',
        'setlocal',
        `set "LOG=%~dp0update.log"`,
        `echo [%DATE% %TIME%] upgrade started, waiting for pid %1 >> "%LOG%"`,
        'set /a N=0',
        ':waitloop',
        'set /a N+=1',
        `if %N% gtr 90 ( echo [%DATE% %TIME%] wait timeout, proceeding >> "%LOG%" & goto proceed )`,
        `tasklist /FI "PID eq %1" 2>nul | findstr /C:"%1" >nul`,
        'if %errorlevel%==0 (',
        '  ping -n 2 127.0.0.1 >nul',
        '  goto waitloop',
        ')',
        ':proceed',
        `echo [%DATE% %TIME%] app exited >> "%LOG%"`,
        uninstaller
          ? [
              `if exist "${uninstaller.path}" (`,
              `  echo [%DATE% %TIME%] uninstalling >> "%LOG%"`,
              `  ${uninstallCmd} >> "%LOG%" 2>&1`,
              `  echo [%DATE% %TIME%] uninstall exit code %errorlevel% >> "%LOG%"`,
              ')',
            ].join('\r\n')
          : `echo [%DATE% %TIME%] no old uninstaller found >> "%LOG%"`,
        'ping -n 4 127.0.0.1 >nul',
        `echo [%DATE% %TIME%] starting installer >> "%LOG%"`,
        `start "" "${installer}"`,
        `echo [%DATE% %TIME%] done >> "%LOG%"`,
        'del "%~f0"',
      ].join('\r\n');
      fs.writeFileSync(batPath, bat, 'utf8');
      const helper = spawn(process.env.COMSPEC || 'cmd.exe', ['/c', batPath, String(process.pid)], {
        windowsHide: true,
        stdio: 'ignore',
        cwd: UPDATE_TMP_DIR,
      });
      helper.unref();
      app.quit();
      return { ok: true };
    }

    // linux AppImage: run it — the wizard replaces the old copy
    await shell.openPath(downloadedPath);
    return { ok: true };
  });
}

/**
 * Locate the uninstaller of a previously installed copy (by DisplayName), so the
 * upgrade can remove it silently first — no second version left next to the new one.
 * Also returns the extra flags from the registry UninstallString (e.g. /currentuser —
 * dropping it makes the per-user uninstaller take the machine-wide path and fail).
 */
function findOldUninstaller(): { path: string; flags: string } | null {
  if (process.platform !== 'win32') return null;
  const roots = [
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  ];
  const regQuery = (args: string[]): string => {
    try {
      return execFileSync('reg', args, { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
      return ''; // exit code 1 = nothing found / key missing
    }
  };
  for (const root of roots) {
    // substring search: electron-builder writes DisplayName as "Basalt Hub <version>"
    const out = regQuery(['query', root, '/s', '/f', 'Basalt Hub', '/d']);
    const keys = new Set<string>();
    for (const line of out.split(/\r?\n/)) {
      const m = line.match(/^(HKEY_[^\r\n]+?)\s*$/);
      if (m) keys.add(m[1].trim());
    }
    for (const key of keys) {
      // make sure it really is our app, not something whose data merely mentions the name
      const dn = regQuery(['query', key, '/v', 'DisplayName']);
      if (!/DisplayName\s+REG_SZ\s+Basalt Hub\b/i.test(dn)) continue;
      const val = regQuery(['query', key, '/v', 'UninstallString']);
      const m = val.match(/UninstallString\s+REG_[A-Z_]+\s+(.+)\r?\n?/);
      if (!m) continue;
      const rawAll = m[1].trim();
      let exe = '';
      let flags = '';
      if (rawAll.startsWith('"')) {
        const end = rawAll.indexOf('"', 1);
        if (end > 1) {
          exe = rawAll.slice(1, end);
          flags = rawAll.slice(end + 1).trim();
        }
      } else {
        const parts = rawAll.split(/\s+/);
        exe = parts[0];
        flags = parts.slice(1).join(' ');
      }
      if (exe && fs.existsSync(exe)) return { path: exe, flags };
    }
  }
  return null;
}