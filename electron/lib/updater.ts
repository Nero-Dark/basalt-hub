import { app, ipcMain, shell, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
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

/**
 * The upgrade helper for Windows. Runs from %TEMP% (survives the app's exit):
 *   1. waits until the app process is really gone (bounded — proceeds anyway)
 *   2. launches the downloaded installer WITH its wizard — the user clicks through
 *      SmartScreen / the setup pages themselves
 * No silent uninstall step on purpose: the per-user NSIS installer overwrites the
 * same install dir and the same registry uninstall key, and the silent uninstaller
 * was seen hanging forever (an old batch chain blocked on `Uninstall /S` and the
 * installer never launched, so the update looked "dead"). Simple beats clever.
 * Every step is logged to a persistent file (the app data dir), so a failed
 * update can always be diagnosed. Pure PowerShell instead of a .bat wrapper:
 * no cmd quoting traps, real try/catch, single log writer. ASCII only.
 * Parameters arrive as a JSON blob in the BASALT_UPDATE_PARAMS env var — passing
 * them as -File arguments breaks when a value starts with '-' (PowerShell's -File
 * parser treats it as another parameter name).
 */
const UPDATE_PS1 = [
  '$cfg = $null',
  'try { $cfg = $env:BASALT_UPDATE_PARAMS | ConvertFrom-Json } catch { }',
  'if (-not $cfg) { exit 1 }',
  '$AppPid = [int]$cfg.AppPid',
  '$Installer = [string]$cfg.Installer',
  '$Log = [string]$cfg.Log',
  '',
  'function Write-Log {',
  '  param([string]$Message)',
  '  try {',
  "    ('[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message) | Add-Content -LiteralPath $Log",
  '  } catch {',
  '    # logging must never break the upgrade',
  '  }',
  '}',
  '',
  'Write-Log "upgrade started, waiting for pid $AppPid"',
  '',
  '# 1. wait until the app is really gone (bounded; we proceed even if it is not)',
  'for ($i = 0; $i -lt 30; $i++) {',
  '  if (-not (Get-Process -Id $AppPid -ErrorAction SilentlyContinue)) { break }',
  '  Start-Sleep -Seconds 1',
  '}',
  'if (Get-Process -Id $AppPid -ErrorAction SilentlyContinue) {',
  "  Write-Log 'app still running after 30s, launching the installer anyway'",
  '} else {',
  "  Write-Log 'app exited'",
  '}',
  '',
  '# give Windows a moment to release file locks held by the dying app',
  'Start-Sleep -Seconds 2',
  '',
  '# 2. launch the installer — the user clicks through SmartScreen and the wizard',
  'Write-Log "starting installer: $Installer"',
  'if (-not (Test-Path -LiteralPath $Installer)) {',
  '  Write-Log "installer file is missing: $Installer"',
  '} else {',
  '  try {',
  '    Start-Process -FilePath $Installer -WorkingDirectory (Split-Path -Parent $Installer)',
  "    Write-Log 'installer launched'",
  '  } catch {',
  '    Write-Log "installer failed to start: $($_.Exception.Message)"',
  '  }',
  '}',
  '',
  '# best effort self-cleanup; the app also purges the temp dir on its next startup',
  'try {',
  '  Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue',
  '} catch {',
  '}',
  '',
].join('\r\n');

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

      const installer = downloadedPath;
      // The upgrade runs from a PowerShell script that survives our exit (see UPDATE_PS1):
      // it waits for us to really quit, then opens the installer for the user.
      // Spawn WITHOUT detached:true — DETACHED_PROCESS gives the helper a fresh console
      // and the "hide window" flag is ignored, which flashed terminal windows.
      // User data (settings/conversations) is never touched.
      const logPath = path.join(app.getPath('userData'), 'update.log');
      fs.mkdirSync(path.dirname(logPath), { recursive: true });
      const ps1Path = path.join(UPDATE_TMP_DIR, 'apply-update.ps1');
      fs.writeFileSync(ps1Path, UPDATE_PS1, 'utf8');
      const params = JSON.stringify({
        AppPid: process.pid,
        Installer: installer,
        Log: logPath,
      });
      try {
        const helper = spawn(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps1Path],
          {
            windowsHide: true,
            stdio: 'ignore',
            cwd: UPDATE_TMP_DIR,
            env: { ...process.env, BASALT_UPDATE_PARAMS: params },
          },
        );
        helper.on('error', (err) => {
          try {
            fs.appendFileSync(logPath, `[${new Date().toISOString()}] spawn failed: ${String(err)}\n`);
          } catch {
            /* ignore */
          }
        });
        helper.unref();
      } catch (err) {
        installing = false;
        return { ok: false, error: String(err instanceof Error ? err.message : err) };
      }
      app.quit();
      return { ok: true };
    }

    // linux AppImage: run it — the wizard replaces the old copy
    await shell.openPath(downloadedPath);
    return { ok: true };
  });
}
