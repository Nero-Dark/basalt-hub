import { ipcMain, type BrowserWindow } from 'electron';
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadSettings } from './store';
import { downloadFile, AbortError } from './http';
import { tMain } from './i18n';
import { extractArchive, flattenSingleDir, replaceEntries, removeStaleReleaseDirs } from './extract';
import {
  sha256File,
  verifyMinisign,
  hashMatches,
  parseSha256Sidecar,
  parseGitHubDigest,
  parseManifestEntry,
} from './verify';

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

/** Query nvidia-smi for a friendly GPU summary, including total VRAM per card in MiB. */
export async function checkGpu(): Promise<{ ok: boolean; gpus: string[]; vramMiBs: number[]; raw?: string }> {
  const out = await runCapture(
    'nvidia-smi',
    ['--query-gpu=name,driver_version,memory.total', '--format=csv,noheader'],
    os.homedir(),
    15000,
  );
  if (!out.trim()) {
    const out2 = await runCapture('nvidia-smi', [], os.homedir(), 15000);
    return { ok: false, gpus: [], vramMiBs: [], raw: out2.slice(0, 400) };
  }
  const gpus = out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  // third CSV field is memory.total, e.g. "16303 MiB"
  const vramMiBs = gpus
    .map((l) => parseFloat((l.split(',')[2] ?? '').trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  return { ok: gpus.length > 0, gpus, vramMiBs };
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

interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
  /** GitHub's post-upload asset digest, "sha256:<hex>" — present on current API responses. */
  digest?: string;
}

async function ghLatest(url: string): Promise<{ tag: string; assets: ReleaseAsset[] }> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'basalt-hub', Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub API: HTTP ${res.status}`);
  const data = (await res.json()) as any;
  return {
    tag: data.tag_name as string,
    assets: (data.assets as any[]).map((a) => ({
      name: a.name,
      url: a.browser_download_url,
      size: a.size,
      digest: typeof a.digest === 'string' ? a.digest : undefined,
    })),
  };
}

/**
 * Expected SHA-256 for a downloaded engine archive, or null when no reference
 * is published (caller skips verification with a progress note). Preference:
 * the signed release manifest (minisign-verified — a manifest that fails
 * verification aborts the install) first, GitHub's own asset digest second.
 */
async function resolveExpectedSha256(
  rel: { tag: string; assets: ReleaseAsset[] },
  assetName: string,
  tmpDir: string,
  signal: AbortSignal,
): Promise<string | null> {
  const manifestAsset = rel.assets.find((a) => a.name === 'release.json');
  const sigAsset = rel.assets.find((a) => a.name === 'release.json.minisig');
  if (manifestAsset && sigAsset) {
    const manifestPath = path.join(tmpDir, 'release.json');
    const sigPath = path.join(tmpDir, 'release.json.minisig');
    try {
      await downloadFile(manifestAsset.url, manifestPath, () => {}, signal);
      await downloadFile(sigAsset.url, sigPath, () => {}, signal);
      const message = fs.readFileSync(manifestPath);
      const sigText = fs.readFileSync(sigPath, 'utf8');
      const v = verifyMinisign(message, sigText);
      if (!v.ok) {
        console.error(`release manifest verification failed: ${v.reason}`);
        throw new Error(tMain('engine.sigInvalid', rel.tag));
      }
      const entry = parseManifestEntry(message.toString('utf8'), assetName);
      if (!entry) throw new Error(tMain('engine.manifestEntry', assetName));
      return entry.sha256;
    } finally {
      fs.rmSync(manifestPath, { force: true });
      fs.rmSync(sigPath, { force: true });
    }
  }
  // no manifest published for this release — fall back to GitHub's asset digest
  const asset = rel.assets.find((a) => a.name === assetName);
  return parseGitHubDigest(asset?.digest);
}

type ProgressFn = (stage: string, detail?: string, percent?: number) => void;

/**
 * Server lifecycle hooks for engine updates (wired in main.ts; engine.ts must
 * not import server.ts — that would be a cycle). An update replaces the engine
 * binary, which Windows refuses to overwrite while the process is alive, so
 * the server is stopped for the swap and started again afterwards.
 */
export interface EngineUpdateHooks {
  /** true while the engine process is alive */
  isRunning(): boolean;
  stop(): void;
  start(): void;
}
let updateHooks: EngineUpdateHooks | null = null;
export function setEngineUpdateServerHooks(h: EngineUpdateHooks | null) {
  updateHooks = h;
}

/** Ensure uv is available for the engine: use the bundled/PATH one, else download and
 *  install it into <engineDir>/.tools/uv. Returns the uv executable path.
 *  Shared by the install flow and the one-click environment repair. */
async function ensureUv(engineDir: string, signal: AbortSignal, progress: ProgressFn): Promise<string> {
  const existing = await findUv(engineDir);
  if (existing) return existing;

  progress('uv', tMain('engine.uvMissing'));
  const tmpDir = path.join(os.tmpdir(), 'basalt-hub');
  fs.mkdirSync(tmpDir, { recursive: true });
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
  // astral-sh/uv publishes a "<archive>.sha256" sidecar next to every archive;
  // verify before the binary is copied into .tools (mismatch aborts the install)
  const sidecarName = `${uvAsset.name}.sha256`;
  const sidecar = uvRel.assets.find((a) => a.name === sidecarName);
  if (sidecar) {
    progress('uv', tMain('engine.verifying', uvAsset.name));
    const sidecarPath = path.join(tmpDir, sidecarName);
    try {
      await downloadFile(sidecar.url, sidecarPath, () => {}, signal);
      const expected = parseSha256Sidecar(fs.readFileSync(sidecarPath, 'utf8'), uvAsset.name);
      if (expected) {
        const actual = await sha256File(uvArchive);
        if (!hashMatches(actual, expected))
          throw new Error(tMain('engine.verifyFailed', uvAsset.name, expected, actual));
        progress('uv', tMain('engine.verified', uvAsset.name));
      } else {
        progress('uv', tMain('engine.verifySkipped', uvAsset.name));
      }
    } finally {
      fs.rmSync(sidecarPath, { force: true });
    }
  } else {
    progress('uv', tMain('engine.verifySkipped', uvAsset.name));
  }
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
  return path.join(uvToolsDir, uvBinName);
}

/** Run `uv sync` in the engine dir, streaming its output to the engine:log channel. */
async function runUvSync(engineDir: string, win: BrowserWindow | null, signal: AbortSignal, uv: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(uv, ['sync'], { cwd: engineDir, windowsHide: true });
    const onData = (d: Buffer) => emit(win, 'engine:log', d.toString());
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(tMain('engine.venvError', code ?? '?'))),
    );
    child.on('error', reject);
    signal.addEventListener('abort', () => child.kill(), { once: true });
  });
}

export function registerEngineIpc(getWin: () => BrowserWindow | null) {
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

    let stoppedServer = false; // server brought down for the binary swap; restart in catch/finally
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

      // 1b. verify the archive against the references the release publishes
      //     (signed manifest, else GitHub's asset digest) BEFORE anything is
      //     extracted — a mismatch must leave no partial state behind.
      progress('verify', tMain('engine.verifying', wanted.name));
      const expectedSha = await resolveExpectedSha256(rel, wanted.name, tmpDir, signal);
      if (expectedSha) {
        const actualSha = await sha256File(archivePath);
        if (!hashMatches(actualSha, expectedSha))
          throw new Error(tMain('engine.verifyFailed', wanted.name, expectedSha, actualSha));
        progress('verify', tMain('engine.verified', wanted.name));
      } else {
        progress('verify', tMain('engine.verifySkipped', wanted.name));
      }
      if (signal.aborted) throw new AbortError();

      // 2. extract into a fresh staging dir and flatten it there. The engine
      //    dir is rarely empty on an update, and flattening in place would
      //    silently no-op next to the old files — the new tree used to end up
      //    in a nested basalt-<tag>/ folder while the old binary stayed put.
      progress('extract', tMain('engine.extract'));
      const stageDir = path.join(tmpDir, 'extract');
      fs.rmSync(stageDir, { recursive: true, force: true });
      fs.mkdirSync(stageDir, { recursive: true });
      await extractArchive(archivePath, asset.kind, stageDir);
      flattenSingleDir(stageDir);
      fs.rmSync(archivePath, { force: true });

      // 3. swap the tree in; the server goes down for the duration because
      //    Windows refuses to overwrite a running executable
      if (updateHooks && updateHooks.isRunning()) {
        progress('server', tMain('engine.stoppingServer'));
        updateHooks.stop();
        stoppedServer = true;
      }
      try {
        replaceEntries(stageDir, engineDir);
      } finally {
        fs.rmSync(stageDir, { recursive: true, force: true });
      }
      removeStaleReleaseDirs(engineDir);

      const binPath = engineBinPath(engineDir);
      if (!binPath) throw new Error(tMain('engine.unpackError'));

      // 4. ensure uv
      progress('uv', tMain('engine.checkUv'));
      const uv = await ensureUv(engineDir, signal, progress);
      if (signal.aborted) throw new AbortError();

      // 5. uv sync (python env)
      progress('venv', tMain('engine.venv'));
      await runUvSync(engineDir, win, signal, uv);

      versionCache = null;
      if (stoppedServer && updateHooks) {
        progress('server', tMain('engine.restartingServer'));
        updateHooks.start();
        stoppedServer = false;
      }
      progress('done', tMain('engine.done', rel.tag, engineDir), 100);
      return { ok: true, tag: rel.tag, dir: engineDir };
    } catch (err) {
      if (stoppedServer && updateHooks) updateHooks.start(); // never leave the server down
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

  // one-click repair from the readiness checks: make sure uv exists, then rebuild
  // the Python environment (uv sync). Reuses the install cancellation slot so the
  // same Cancel button works while repairing.
  ipcMain.handle('engine:repair-env', async () => {
    if (installCancel) return { ok: false, error: tMain('engine.alreadyRunning') };
    const win = getWin();
    const s = loadSettings();
    if (!engineBinPath(s.engineDir)) return { ok: false, error: tMain('engine.notInstalled') };
    const abort = new AbortController();
    installCancel = abort;
    const progress: ProgressFn = (stage, detail, percent) =>
      emit(win, 'engine:progress', { stage, detail, percent });
    try {
      progress('uv', tMain('engine.checkUv'));
      const uv = await ensureUv(s.engineDir, abort.signal, progress);
      if (abort.signal.aborted) throw new AbortError();
      progress('venv', tMain('engine.venv'));
      await runUvSync(s.engineDir, win, abort.signal, uv);
      versionCache = null;
      progress('done', tMain('engine.repairDone'), 100);
      return { ok: true };
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        progress('cancelled', tMain('engine.repairCancelled'));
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
