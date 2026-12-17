import { ipcMain, type BrowserWindow } from 'electron';
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import extractZip from 'extract-zip';
import { loadSettings } from './store';
import { downloadFile, AbortError } from './http';
import { tMain } from './i18n';

const GITHUB_LATEST = 'https://api.github.com/repos/jesdga95/basalt/releases/latest';
const UV_LATEST = 'https://api.github.com/repos/astral-sh/uv/releases/latest';

export interface EngineStatus {
  installed: boolean;
  version: string | null;
  dir: string;
  binPath: string | null;
  hasVenv: boolean;
  uvPath: string | null;
  installing: boolean;
}

let installCancel: AbortController | null = null;
let versionCache: string | null = null;
let engineUpdateCache: { latest: string; checkedAt: number } | null = null;

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

function emit(win: BrowserWindow | null, channel: string, payload: unknown) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

export function engineBinPath(engineDir: string): string | null {
  const candidates =
    process.platform === 'win32'
      ? [path.join(engineDir, 'bin', 'basalt.exe'), path.join(engineDir, 'basalt.exe')]
      : [path.join(engineDir, 'bin', 'basalt'), path.join(engineDir, 'basalt')];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return null;
}

function venvPath(engineDir: string): string | null {
  const p = path.join(engineDir, '.venv');
  return fs.existsSync(p) ? p : null;
}

/** Find uv: bundled first, then PATH. */
export async function findUv(engineDir: string): Promise<string | null> {
  const bundled =
    process.platform === 'win32'
      ? path.join(engineDir, '.tools', 'uv', 'uv.exe')
      : path.join(engineDir, '.tools', 'uv', 'uv');
  if (fs.existsSync(bundled)) return bundled;

  const whichCmd = process.platform === 'win32' ? 'where' : 'which';
  return new Promise((resolve) => {
    execFile(whichCmd, ['uv'], (err, stdout) => {
      if (err) return resolve(null);
      const first = stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)[0];
      resolve(first || null);
    });
  });
}

async function runCapture(cmd: string, args: string[], cwd: string, timeoutMs = 30000): Promise<string> {
  return new Promise((resolve) => {
    let out = '';
    let child;
    try {
      child = spawn(cmd, args, { cwd, windowsHide: true });
    } catch {
      return resolve('');
    }
    const timer = setTimeout(() => child?.kill(), timeoutMs);
    child.stdout?.on('data', (d) => (out += d));
    child.stderr?.on('data', (d) => (out += d));
    child.on('close', () => {
      clearTimeout(timer);
      resolve(out);
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve('');
    });
  });
}

export async function getEngineStatus(): Promise<EngineStatus> {
  const s = loadSettings();
  const dir = s.engineDir;
  const binPath = engineBinPath(dir);
  const uvPath = await findUv(dir);
  let version = versionCache;
  if (binPath && !version) {
    const out = await runCapture(binPath, ['--version'], dir, 15000);
    const m = out.match(/(\d+\.\d+\.\d+)/);
    if (m) version = m[1];
    versionCache = version;
  }
  return {
    installed: !!binPath,
    version,
    dir,
    binPath,
    hasVenv: !!venvPath(dir),
    uvPath,
    installing: !!installCancel,
  };
}

/** Query nvidia-smi for a friendly GPU summary. */
export async function checkGpu(): Promise<{ ok: boolean; gpus: string[]; raw?: string }> {
  const out = await runCapture(
    'nvidia-smi',
    ['--query-gpu=name,driver_version,memory.total', '--format=csv,noheader'],
    os.homedir(),
    15000,
  );
  if (!out.trim()) {
    const out2 = await runCapture('nvidia-smi', [], os.homedir(), 15000);
    return { ok: false, gpus: [], raw: out2.slice(0, 400) };
  }
  const gpus = out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return { ok: gpus.length > 0, gpus };
}

function assetName(): { name: string; kind: 'zip' | 'targz' } | null {
  const p = process.platform;
  const a = process.arch;
  if (p === 'win32' && a === 'x64') return { name: 'windows-x64', kind: 'zip' };
  if (p === 'win32' && a === 'arm64') return { name: 'windows-arm64', kind: 'zip' };
  if (p === 'linux' && a === 'x64') return { name: 'linux-x64', kind: 'targz' };
  if (p === 'linux' && a === 'arm64') return { name: 'linux-arm64', kind: 'targz' };
  return null;
}

async function ghLatest(url: string): Promise<{ tag: string; assets: { name: string; url: string; size: number }[] }> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'basalt-hub', Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub API: HTTP ${res.status}`);
  const data = (await res.json()) as any;
  return {
    tag: data.tag_name as string,
    assets: (data.assets as any[]).map((a) => ({ name: a.name, url: a.browser_download_url, size: a.size })),
  };
}

/** Extract an archive; for zip use extract-zip, for tar.gz use system tar. */
async function extractArchive(file: string, kind: 'zip' | 'targz', destDir: string): Promise<void> {
  if (kind === 'zip') {
    await extractZip(file, { dir: destDir });
    return;
  }
  fs.mkdirSync(destDir, { recursive: true });
  await new Promise<void>((resolve, reject) => {
    const child = spawn('tar', ['-xzf', file, '-C', destDir], { windowsHide: true });
    let err = '';
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`tar: ${err}`))));
    child.on('error', reject);
  });
}

/**
 * Merge the contents of src into dest. When src holds exactly one directory —
 * the single top-level folder every Basalt archive ships — that directory is
 * treated as the payload root. Same-name entries in dest are replaced;
 * everything else in dest (models, basalt_config.json, .venv) survives.
 * The caller extracts into src first, so both live on the same volume and
 * plain renames are safe.
 */
export function mergeDir(src: string, dest: string): void {
  const entries = fs.readdirSync(src);
  let root = src;
  if (entries.length === 1) {
    const only = path.join(src, entries[0]);
    if (fs.statSync(only).isDirectory()) root = only;
  }
  for (const e of fs.readdirSync(root)) {
    const target = path.join(dest, e);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(path.join(root, e), target);
  }
}

/** If extraction produced a single top-level directory, flatten it into destDir
 * (used for the uv archive, which lands in a fresh empty temp dir). */
function flattenSingleDir(destDir: string): void {
  const entries = fs.readdirSync(destDir);
  if (entries.length !== 1) return;
  const only = path.join(destDir, entries[0]);
  if (!fs.statSync(only).isDirectory()) return;
  for (const e of fs.readdirSync(only)) {
    fs.renameSync(path.join(only, e), path.join(destDir, e));
  }
  fs.rmSync(only, { recursive: true, force: true });
}

/** Remove .staging-* leftovers from an install that crashed mid-extract. */
function cleanupStagingDirs(engineDir: string): void {
  for (const e of fs.readdirSync(engineDir)) {
    if (e.startsWith('.staging-')) fs.rmSync(path.join(engineDir, e), { recursive: true, force: true });
  }
}

/** Remove leftover nested version folders (basalt-vX.Y.Z-platform-arch) from
 * update attempts made before the staging-merge fix — archives used to be
 * extracted straight into engineDir and stayed nested, because flattening
 * needs an empty directory. */
export function cleanupStaleVersionDirs(engineDir: string): void {
  for (const e of fs.readdirSync(engineDir, { withFileTypes: true })) {
    if (e.isDirectory() && /^basalt-v\d+\.\d+\.\d+-(windows|linux)-(x64|arm64)$/.test(e.name)) {
      fs.rmSync(path.join(engineDir, e.name), { recursive: true, force: true });
    }
  }
}

export interface EngineHooks {
  /** Stop the running server before its files get replaced. Returns true when it was running. */
  stopServerForUpdate?: () => boolean;
  /** Restart the server after a successful update, if it was running before. */
  restartServerAfterUpdate?: () => void;
}

export function registerEngineIpc(getWin: () => BrowserWindow | null, hooks?: EngineHooks) {
  ipcMain.handle('engine:status', () => getEngineStatus());
  ipcMain.handle('engine:gpu', () => checkGpu());

  // engine update check (cached for an hour): installed version vs the latest GitHub release
  ipcMain.handle('engine:check-update', async () => {
    const status = await getEngineStatus();
    if (!status.installed || !status.version) {
      return { installed: false, version: null as string | null, latest: null as string | null, updateAvailable: false };
    }
    try {
      if (!engineUpdateCache || Date.now() - engineUpdateCache.checkedAt > 3600_000) {
        const rel = await ghLatest(GITHUB_LATEST);
        engineUpdateCache = { latest: rel.tag.replace(/^v/i, ''), checkedAt: Date.now() };
      }
      const latest = engineUpdateCache.latest;
      return {
        installed: true,
        version: status.version,
        latest,
        updateAvailable: compareSemver(latest, status.version) > 0,
      };
    } catch {
      // offline or rate-limited — report no update rather than an error
      return { installed: true, version: status.version, latest: null as string | null, updateAvailable: false };
    }
  });

  ipcMain.handle('engine:cancel-install', () => {
    installCancel?.abort();
    return true;
  });

  ipcMain.handle('engine:install', async (_e, opts?: { dir?: string }) => {
    if (installCancel) throw new Error(tMain('engine.alreadyRunning'));
    const win = getWin();
    const settings = loadSettings();
    const engineDir = opts?.dir || settings.engineDir;
    const abort = new AbortController();
    installCancel = abort;
    const signal = abort.signal;

    const progress = (stage: string, detail?: string, percent?: number) =>
      emit(win, 'engine:progress', { stage, detail, percent });

    try {
      progress('check', tMain('engine.checkPlatform'));
      const asset = assetName();
      if (!asset) throw new Error(tMain('engine.platformError', process.platform, process.arch));

      progress('release', tMain('engine.findRelease'));
      const rel = await ghLatest(GITHUB_LATEST);
      const wanted = rel.assets.find((a) => a.name.includes(asset.name) && a.name.endsWith(asset.kind === 'zip' ? '.zip' : '.tar.gz'));
      if (!wanted) throw new Error(tMain('engine.noAsset', rel.tag, asset.name));
      progress('release', tMain('engine.found', rel.tag, wanted.name), 0);

      // 1. download engine archive
      const tmpDir = path.join(os.tmpdir(), 'basalt-hub');
      fs.mkdirSync(tmpDir, { recursive: true });
      const archivePath = path.join(tmpDir, wanted.name);
      await downloadFile(
        wanted.url,
        archivePath,
        (p) =>
          progress(
            'download',
            p.total > 0
              ? tMain('engine.downloadDetail', wanted.name, (p.received / 1e9).toFixed(2), (p.total / 1e9).toFixed(2), (p.speed / 1e6).toFixed(1))
              : tMain('engine.downloadDetailNoTotal', wanted.name, (p.received / 1e9).toFixed(2), (p.speed / 1e6).toFixed(1)),
            p.total > 0 ? Math.round((p.received / p.total) * 100) : undefined,
          ),
        signal,
      );
      if (signal.aborted) throw new AbortError();

      // 2. extract + merge. Archives ship a single top-level folder
      // (basalt-vX.Y.Z-...); on an update engineDir is NOT empty, so the payload
      // cannot be flattened in place — extract into a staging dir inside engineDir
      // (same volume: renames stay cheap) and merge its contents into the root,
      // replacing same-name files and preserving everything else (models,
      // configs, .venv). The running engine holds file locks, so stop it first.
      const wasRunning = hooks?.stopServerForUpdate?.() ?? false;
      if (wasRunning) {
        progress('extract', tMain('engine.stoppingServer'));
        await new Promise((r) => setTimeout(r, 1500)); // let the kill settle and handles release
      }
      progress('extract', tMain('engine.extract'));
      fs.mkdirSync(engineDir, { recursive: true });
      cleanupStagingDirs(engineDir);
      const staging = path.join(engineDir, '.staging-' + Date.now());
      await extractArchive(archivePath, asset.kind, staging);
      mergeDir(staging, engineDir);
      fs.rmSync(staging, { recursive: true, force: true });
      fs.rmSync(archivePath, { force: true });
      cleanupStaleVersionDirs(engineDir);

      const binPath = engineBinPath(engineDir);
      if (!binPath) throw new Error(tMain('engine.unpackError'));

      // 3. ensure uv
      progress('uv', tMain('engine.checkUv'));
      let uv = await findUv(engineDir);
      if (!uv) {
        progress('uv', tMain('engine.uvMissing'));
        const uvRel = await ghLatest(UV_LATEST);
        const uvArch =
          process.platform === 'win32'
            ? process.arch === 'arm64'
              ? 'aarch64-pc-windows-msvc'
              : 'x86_64-pc-windows-msvc'
            : process.arch === 'arm64'
              ? 'aarch64-unknown-linux-musl'
              : 'x86_64-unknown-linux-musl';
        const uvAsset = uvRel.assets.find((a) => a.name.includes(uvArch) && (a.name.endsWith('.zip') || a.name.endsWith('.tar.gz')) && !a.name.includes('pypi'));
        if (!uvAsset) throw new Error(tMain('engine.uvNoAsset'));
        const uvArchive = path.join(tmpDir, uvAsset.name);
        await downloadFile(
          uvAsset.url,
          uvArchive,
          (p) => progress('uv', tMain('engine.uvDownload', uvRel.tag, (p.received / 1e6).toFixed(1)), p.total > 0 ? Math.round((p.received / p.total) * 100) : undefined),
          signal,
        );
        const uvToolsDir = path.join(engineDir, '.tools', 'uv');
        fs.mkdirSync(uvToolsDir, { recursive: true });
        const uvExtractDir = path.join(tmpDir, 'uv-extract');
        await extractArchive(uvArchive, uvAsset.name.endsWith('.zip') ? 'zip' : 'targz', uvExtractDir);
        flattenSingleDir(uvExtractDir);
        const uvBinName = process.platform === 'win32' ? 'uv.exe' : 'uv';
        const found = findFile(uvExtractDir, uvBinName);
        if (!found) throw new Error(tMain('engine.uvNotFound'));
        fs.copyFileSync(found, path.join(uvToolsDir, uvBinName));
        if (process.platform !== 'win32') fs.chmodSync(path.join(uvToolsDir, uvBinName), 0o755);
        fs.rmSync(uvArchive, { force: true });
        fs.rmSync(uvExtractDir, { recursive: true, force: true });
        uv = path.join(uvToolsDir, uvBinName);
      }
      if (signal.aborted) throw new AbortError();

      // 4. uv sync (python env)
      progress('venv', tMain('engine.venv'));
      await new Promise<void>((resolve, reject) => {
        const child = spawn(uv!, ['sync'], { cwd: engineDir, windowsHide: true });
        const onData = (d: Buffer) => emit(win, 'engine:log', d.toString());
        child.stdout?.on('data', onData);
        child.stderr?.on('data', onData);
        child.on('close', (code) =>
          code === 0 ? resolve() : reject(new Error(tMain('engine.venvError', code ?? '?'))),
        );
        child.on('error', reject);
        signal.addEventListener('abort', () => child.kill(), { once: true });
      });

      versionCache = null;
      progress('done', tMain('engine.done', rel.tag, engineDir), 100);
      if (wasRunning) hooks?.restartServerAfterUpdate?.();
      return { ok: true, tag: rel.tag, dir: engineDir };
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        progress('cancelled', tMain('engine.cancelled'));
        return { ok: false, cancelled: true };
      }
      progress('error', (err as Error).message);
      return { ok: false, error: (err as Error).message };
    } finally {
      installCancel = null;
    }
  });

}

function findFile(dir: string, name: string): string | null {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isFile() && e.name === name) return p;
    if (e.isDirectory()) {
      const r = findFile(p, name);
      if (r) return r;
    }
  }
  return null;
}
