import { ipcMain, type BrowserWindow } from 'electron';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import crypto from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, saveSettings, getDataDir, engineAuthHeaders } from './store';
import { engineBinPath } from './engine';
import { emit } from './emit';
import { tMain } from './i18n';
import { getWebchatInfo, syncWebchat } from './webchat';

export type ServerState = 'stopped' | 'starting' | 'loading' | 'ready' | 'error';

let child: ChildProcessWithoutNullStreams | null = null;
let state: ServerState = 'stopped';
let stateDetail = '';
let healthTimer: NodeJS.Timeout | null = null;
const logRing: string[] = [];
const MAX_LOG = 1500;
// watchdog: unexpected engine exits are retried a few times, resets when the server reaches 'ready'
let stopRequested = false;
let restartAttempts = 0;
const MAX_AUTO_RESTARTS = 3;
// the budget ran out — the UI shows a dedicated crash card instead of a generic error
let gaveUp = false;
// actual bind state of the running engine: true only while it runs on 0.0.0.0
// with an API key; false when stopped or when LAN exposure was downgraded to
// loopback-only (key file write failed — fail closed, never expose keyless)
let lanBound = false;

function statusPayload() {
  const s = loadSettings();
  return {
    state,
    detail: stateDetail,
    gaveUp,
    crashCount: restartAttempts,
    port: s.port,
    lanExpose: s.lanExpose,
    /** the engine really listens on 0.0.0.0 right now (LAN on AND key file written) */
    lanBound,
    lanUrls: s.lanExpose ? lanUrls(s.port) : [],
    /** LAN web chat sidecar: bound port while it runs (webchat feature) */
    webchat: getWebchatInfo(),
  };
}

/**
 * Bring the web chat sidecar in line with the lanExpose setting and push a
 * fresh server:status — the chat port can appear/disappear independently of
 * the engine states. Best effort: a sidecar failure must never break the
 * engine flow. (webchat feature)
 */
function syncWebchatQuiet(getWin: () => BrowserWindow | null): void {
  void syncWebchat()
    .then(() => {
      emit(getWin, 'server:status', statusPayload());
    })
    .catch(() => {
      /* the sidecar is best effort */
    });
}

/** Non-internal IPv4 addresses of this machine — what other devices would use to reach us. */
function lanIPv4s(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const info of list ?? []) {
      if (info.family === 'IPv4' && !info.internal) out.push(info.address);
    }
  }
  return out;
}

function lanUrls(port: number): string[] {
  return lanIPv4s().map((ip) => `http://${ip}:${port}`);
}

/**
 * LAN binding args. Security invariant: bind 0.0.0.0 only when the API key
 * file exists — never expose the server without a key (fail closed to
 * loopback-only). Exported for unit tests.
 */
export function lanBindArgs(lanExpose: boolean, lanKeyFile: string | null): string[] {
  if (!lanExpose || !lanKeyFile) return [];
  return ['--host', '0.0.0.0', '--api-key-file', lanKeyFile];
}

// listener for state changes outside the renderer (the tray menu rebuilds itself);
// main.ts registers it — server.ts stays free of any UI dependency
let stateListener: ((state: ServerState) => void) | null = null;

/** Register a callback fired on every server state change. Pass null to remove. */
export function setServerStateListener(cb: ((state: ServerState) => void) | null) {
  stateListener = cb;
}

/** Current server state — used by the tray menu to pick labels and enabled flags. */
export function getServerState(): ServerState {
  return state;
}

/** Current state detail (error text etc.) — used by the diagnostic report. */
export function getServerStateDetail(): string {
  return stateDetail;
}

function setState(getWin: () => BrowserWindow | null, next: ServerState, detail = '') {
  state = next;
  stateDetail = detail;
  emit(getWin, 'server:status', statusPayload());
  stateListener?.(state);
}

function pushLog(getWin: () => BrowserWindow | null, line: string) {
  logRing.push(line);
  if (logRing.length > MAX_LOG) logRing.splice(0, logRing.length - MAX_LOG);
  emit(getWin, 'server:log', line);
}

export function getServerLogs(): string[] {
  return logRing.slice();
}

/** Write basalt_config.json from settings. Returns the config path. */
export function writeConfigFile(): string {
  const s = loadSettings();
  const models = s.activatedModels.map((m) => {
    const abs = path.resolve(s.modelsDir, m.file);
    const modelPath = abs.startsWith(path.resolve(s.engineDir))
      ? path.relative(s.engineDir, abs).split(path.sep).join('/')
      : abs.split(path.sep).join('/');
    const entry: Record<string, unknown> = {
      model: modelPath,
      alias: m.alias,
      gpu: 0,
      kv: m.kv,
      'max-context': m.maxContext,
    };
    const vision = m.vision ?? 'off';
    if (vision === 'gpu0') entry.vision = 0;
    else if (vision === 'dynamic' || vision === 'cpu') entry.vision = vision;
    return entry;
  });
  const config = { version: 2, models, server: { port: s.port } };
  const cfgPath = path.join(s.engineDir, 'basalt_config.json');
  fs.mkdirSync(s.engineDir, { recursive: true });
  fs.writeFileSync(cfgPath, JSON.stringify(config, null, 2), 'utf8');
  return cfgPath;
}

function killTree(pid: number) {
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true });
    } else {
      try {
        process.kill(-pid, 'SIGTERM');
      } catch {
        process.kill(pid, 'SIGTERM');
      }
    }
  } catch {
    /* already gone */
  }
}

function stopHealthPolling() {
  if (healthTimer) {
    clearInterval(healthTimer);
    healthTimer = null;
  }
}

/** True when nothing is listening on the port yet (friendly pre-check before spawn). */
function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, '127.0.0.1');
  });
}

/** Stop the engine process without raising an error state — used by the updater before self-install. */
export function stopServerQuiet(getWin: () => BrowserWindow | null) {
  stopRequested = true;
  gaveUp = false;
  lanBound = false;
  stopHealthPolling();
  if (child) {
    const pid = child.pid;
    if (pid !== undefined) {
      child.removeAllListeners('close');
      killTree(pid);
    }
    child = null;
  }
  setState(getWin, 'stopped', '');
  // LAN exposure may have just been turned off — the web chat sidecar follows
  // the setting, not the engine state (webchat feature)
  syncWebchatQuiet(getWin);
}

function startHealthPolling(getWin: () => BrowserWindow | null) {
  stopHealthPolling();
  const s = loadSettings();
  healthTimer = setInterval(async () => {
    if (!child) return;
    try {
      const res = await fetch(`http://127.0.0.1:${s.port}/health`, { signal: AbortSignal.timeout(4000) });
      if (res.status === 503) {
        // older engines answer 503 while the model loads
        if (state !== 'loading') setState(getWin, 'loading', tMain('server.loadingModel'));
        return;
      }
      if (!res.ok) return;
      // current engines answer 200 already while the model is still loading:
      // the body carries loading/loaded/percent, so the status alone lies.
      let body: { loading?: boolean; loaded?: boolean; percent?: number | null } | null = null;
      try {
        body = await res.json();
      } catch {
        /* not JSON (old engine) — fall through to the ready check */
      }
      if (body && (body.loading === true || body.loaded === false)) {
        const pct =
          typeof body.percent === 'number' && body.percent >= 0 ? Math.min(100, Math.round(body.percent)) : null;
        const detail = pct === null ? tMain('server.loadingModel') : tMain('server.loadingModelPct', pct);
        if (state !== 'loading' || stateDetail !== detail) setState(getWin, 'loading', detail);
        return;
      }
      if (state !== 'ready') {
        restartAttempts = 0; // healthy again — the watchdog budget refreshes
        gaveUp = false;
        setState(getWin, 'ready', tMain('server.readyDetail'));
      }
    } catch {
      // not up yet
    }
  }, 2500);
}

/**
 * LAN exposure requires an API key: the engine warns "no api key, open to the
 * network", and an open port on the LAN with no auth is exactly what that
 * warning is about. The key is generated once (24 random bytes, base64url),
 * kept in settings (the UI shows it) and handed to the engine through a file:
 * the engine reads the first line, and a file keeps the secret out of the
 * process list where `--api-key KEY` would expose it.
 */
function ensureLanKey(): string {
  if (!loadSettings().lanApiKey) saveSettings({ lanApiKey: crypto.randomBytes(24).toString('base64url') });
  return loadSettings().lanApiKey;
}

function lanKeyFilePath(): string {
  return path.join(getDataDir(), 'lan-api-key.txt');
}

/**
 * Write a file that holds a secret with owner-only permissions. Best effort:
 * Windows ignores the mode bit (the file lives in the user's app data), POSIX
 * systems get a real chmod — the key must not become world-readable.
 */
function writeSecretFile(file: string, text: string): void {
  fs.writeFileSync(file, text, { encoding: 'utf8', mode: 0o600 });
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(file, 0o600);
    } catch {
      /* best effort */
    }
  }
}

/** Spawn the engine and wire its lifecycle. Returns false when the binary is missing. */
function spawnEngine(getWin: () => BrowserWindow | null): boolean {
  const s = loadSettings();
  const bin = engineBinPath(s.engineDir);
  if (!bin) {
    setState(getWin, 'error', tMain('engine.notInstalled'));
    return false;
  }
  let lanKeyFile: string | null = null;
  let lanDowngraded = false;
  if (s.lanExpose) {
    lanKeyFile = lanKeyFilePath();
    try {
      writeSecretFile(lanKeyFile, ensureLanKey() + '\n');
    } catch {
      // fail closed: a 0.0.0.0 bind without a key is exactly the "no api key,
      // open to the network" state this feature exists to avoid — start
      // loopback-only instead and tell the user in the log
      lanKeyFile = null;
      lanDowngraded = true;
    }
  } else {
    // LAN off: drop the key file from an earlier run so the secret does not linger
    try {
      fs.unlinkSync(lanKeyFilePath());
    } catch {
      /* not there */
    }
  }

  setState(getWin, 'starting', tMain('server.starting'));
  lanBound = false;
  try {
    const args = ['serve', '--config', 'basalt_config.json'];
    // parallelism: how many requests the engine runs at once (engine accepts 1..64)
    const maxRunning = Math.min(64, Math.max(1, Math.round(s.maxRunning) || 1));
    args.push('--max-running', String(maxRunning));
    // opt-in LAN exposure: bind on all interfaces — only with a key file present
    const lanArgs = lanBindArgs(s.lanExpose, lanKeyFile);
    args.push(...lanArgs);
    child = spawn(bin, args, {
      cwd: s.engineDir,
      windowsHide: true,
      detached: process.platform !== 'win32',
    }) as ChildProcessWithoutNullStreams;
    lanBound = lanArgs.length > 0;
  } catch (err) {
    setState(getWin, 'error', String(err));
    return false;
  }

  const onData = (d: Buffer) => pushLog(getWin, d.toString());
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('close', (code) => {
    child = null;
    lanBound = false;
    stopHealthPolling();
    // user/updater asked to stop — that is not a crash
    if (stopRequested) {
      setState(getWin, 'stopped', '');
      return;
    }
    // watchdog: an unexpected exit while we believed the server was running
    if (state === 'starting' || state === 'loading' || state === 'ready') {
      restartAttempts += 1;
      if (restartAttempts <= MAX_AUTO_RESTARTS) {
        pushLog(getWin, tMain('server.crashRestart', restartAttempts));
        setState(getWin, 'starting', tMain('server.restarting'));
        setTimeout(() => {
          if (!child && !stopRequested) spawnEngine(getWin);
        }, 2000);
        return;
      }
      gaveUp = true; // budget exhausted — tell the UI to stop offering auto-recovery
      setState(getWin, 'error', tMain('server.exited', code ?? '?'));
      return;
    }
    setState(getWin, 'stopped', code === 0 ? '' : tMain('server.exited', code ?? '?'));
  });
  child.on('error', (err) => {
    child = null;
    lanBound = false;
    stopHealthPolling();
    setState(getWin, 'error', String(err));
  });

  if (lanKeyFile) pushLog(getWin, tMain('server.lanKeyOn'));
  else if (lanDowngraded) pushLog(getWin, tMain('server.lanKeyFail'));
  startHealthPolling(getWin);
  return true;
}

async function doStart(getWin: () => BrowserWindow | null) {
  if (child) return { ok: true, already: true };
  const s = loadSettings();
  const bin = engineBinPath(s.engineDir);
  if (!bin) return { ok: false, error: tMain('engine.notInstalled') };
  if (s.activatedModels.length === 0)
    return { ok: false, error: tMain('server.noModels') };

  // the port may still be held by a process that is winding down (e.g. the
  // automatic restart after toggling LAN exposure) — give it a short grace
  // window before declaring the port busy
  let portFree = await isPortFree(s.port);
  for (let i = 0; i < 6 && !portFree; i++) {
    await new Promise((r) => setTimeout(r, 500));
    portFree = await isPortFree(s.port);
  }
  if (!portFree) {
    setState(getWin, 'error', tMain('server.portBusy', s.port));
    return { ok: false, error: tMain('server.portBusy', s.port) };
  }

  writeConfigFile();

  stopRequested = false;
  restartAttempts = 0;
  gaveUp = false;
  if (!spawnEngine(getWin)) return { ok: false, error: stateDetail };
  // the engine is up with the current lanExpose setting — make sure the web
  // chat sidecar matches it (covers start button, tray start and autostart)
  syncWebchatQuiet(getWin);
  return { ok: true };
}

/**
 * Start the server from the tray menu. Every failure mode doStart knows about
 * is already reflected in the state machine (error state + detail, visible in
 * the UI), so this only swallows the rare unexpected throw (e.g. the config
 * write failing) — the tray must never crash the app.
 */
export function startServerFromTray(getWin: () => BrowserWindow | null): void {
  doStart(getWin).catch(() => {
    /* best effort: the state machine has usually already recorded the failure */
  });
}

/** Untrusted JSON arrives as unknown: read nested fields without blind casts. */
function asObject(v: unknown): Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/**
 * Snapshot of live engine metrics from Basalt's /metrics endpoint
 * (decode speed, GPU utilization, VRAM, temperature, memory layout:
 * MoE experts in RAM, free VRAM, KV quantization, spill info).
 * Returns null when the server does not answer in time — the UI keeps
 * the previous sample.
 */
async function sampleMetrics(): Promise<Record<string, unknown> | null> {
  const s = loadSettings();
  try {
    // engine 0.8.0 protects /metrics with the API key like the rest of the API —
    // without the headers the poll silently returns 401 and the UI shows nothing
    const res = await fetch(`http://127.0.0.1:${s.port}/metrics`, {
      headers: engineAuthHeaders(),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const root = asObject(await res.json());
    const gpu = asObject(asArray(asObject(root.hardware).gpus)[0]);
    const live = asObject(root.live);
    const engine = asObject(root.engine);
    return {
      tok_s: typeof live.tok_s === 'number' ? live.tok_s : undefined,
      gpu_util: gpu.util,
      vram_used: gpu.mem_used,
      vram_total: gpu.mem_total,
      gpu_temp: gpu.temp,
      // memory layout facts for the "Memory layout" card (Server tab)
      ram_experts_mib: typeof engine.ram_experts_mib === 'number' ? engine.ram_experts_mib : undefined,
      vram_free_mib: typeof engine.vram_free_mib === 'number' ? engine.vram_free_mib : undefined,
      kv: typeof engine.kv === 'string' ? engine.kv : undefined,
      spill: engine.spill ?? null,
    };
  } catch {
    return null;
  }
}

export function registerServerIpc(getWin: () => BrowserWindow | null) {
  // upgrade path: an older build could leave LAN exposure on without any key
  // (the key feature did not exist yet). Generate it now — before the window
  // loads — so the LAN card can show it and the console can use it right away.
  const s = loadSettings();
  if (s.lanExpose && !s.lanApiKey) ensureLanKey();

  // LAN exposure was already on at launch — bring the web chat sidecar up
  // right away, without waiting for an engine start (webchat feature)
  syncWebchatQuiet(getWin);

  ipcMain.handle('server:status', () => statusPayload());
  ipcMain.handle('server:logs', () => getServerLogs());
  ipcMain.handle('server:metrics', () => sampleMetrics());

  ipcMain.handle('server:start', () => doStart(getWin));

  ipcMain.handle('server:maybe-autostart', async () => {
    const s = loadSettings();
    if (!s.defaultServerAutostart) return { ok: false, skipped: 'autostart off' };
    if (child) return { ok: true, already: true };
    return doStart(getWin);
  });

  ipcMain.handle('server:stop', async () => {
    stopServerQuiet(getWin);
    return { ok: true };
  });

  // make sure the LAN API key exists (the UI shows it as soon as LAN is on,
  // without waiting for the next engine start); spawnEngine reuses the same key
  ipcMain.handle('server:lan-key', () => {
    const s = loadSettings();
    if (!s.lanExpose) return { ok: false, key: '' };
    const key = ensureLanKey();
    // the renderer calls this right after the LAN toggle turns on — the one
    // main-process signal for that path even while the engine is stopped, so
    // the web chat sidecar comes up here too (webchat feature)
    syncWebchatQuiet(getWin);
    return { ok: true, key };
  });

  ipcMain.handle('server:models', async () => {
    const s = loadSettings();
    try {
      const res = await fetch(`http://127.0.0.1:${s.port}/v1/models`, {
        headers: engineAuthHeaders(),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return { ok: false, models: [] };
      const root = asObject(await res.json());
      const models = asArray(root.data)
        .filter((m): m is Record<string, unknown> => m !== null && typeof m === 'object')
        .map((m) => {
          const reasoning = asObject(m.reasoning);
          return {
            id: typeof m.id === 'string' ? m.id : '',
            contextLength: typeof m.context_length === 'number' ? m.context_length : undefined,
            efforts: Array.isArray(reasoning.supported_efforts) ? (reasoning.supported_efforts as string[]) : undefined,
          };
        });
      return { ok: true, models };
    } catch {
      return { ok: false, models: [] };
    }
  });
}
