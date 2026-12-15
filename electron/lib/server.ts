import { ipcMain, type BrowserWindow } from 'electron';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings } from './store';
import { engineBinPath } from './engine';
import { tMain } from './i18n';

export type ServerState = 'stopped' | 'starting' | 'loading' | 'ready' | 'error';

let child: ChildProcessWithoutNullStreams | null = null;
let state: ServerState = 'stopped';
let stateDetail = '';
let healthTimer: NodeJS.Timeout | null = null;
const logRing: string[] = [];
const MAX_LOG = 1500;

function emit(getWin: () => BrowserWindow | null, channel: string, payload: unknown) {
  const win = getWin();
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function setState(getWin: () => BrowserWindow | null, next: ServerState, detail = '') {
  state = next;
  stateDetail = detail;
  emit(getWin, 'server:status', { state, detail });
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
}

function startHealthPolling(getWin: () => BrowserWindow | null) {
  stopHealthPolling();
  const s = loadSettings();
  healthTimer = setInterval(async () => {
    if (!child) return;
    try {
      const res = await fetch(`http://127.0.0.1:${s.port}/health`, { signal: AbortSignal.timeout(4000) });
      if (res.status === 503) {
        if (state !== 'loading') setState(getWin, 'loading', tMain('server.loadingModel'));
        return;
      }
      if (res.ok && state !== 'ready') {
        setState(getWin, 'ready', tMain('server.readyDetail'));
      }
    } catch {
      // not up yet
    }
  }, 2500);
}

async function doStart(getWin: () => BrowserWindow | null) {
  if (child) return { ok: true, already: true };
  const s = loadSettings();
  const bin = engineBinPath(s.engineDir);
  if (!bin) return { ok: false, error: tMain('engine.notInstalled') };
  if (s.activatedModels.length === 0)
    return { ok: false, error: tMain('server.noModels') };

  if (!(await isPortFree(s.port))) {
    setState(getWin, 'error', tMain('server.portBusy', s.port));
    return { ok: false, error: tMain('server.portBusy', s.port) };
  }

  writeConfigFile();

  setState(getWin, 'starting', tMain('server.starting'));
  try {
    child = spawn(bin, ['serve', '--config', 'basalt_config.json'], {
      cwd: s.engineDir,
      windowsHide: true,
      detached: process.platform !== 'win32',
    }) as ChildProcessWithoutNullStreams;
  } catch (err) {
    setState(getWin, 'error', String(err));
    return { ok: false, error: String(err) };
  }

  const onData = (d: Buffer) => pushLog(getWin, d.toString());
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('close', (code) => {
    child = null;
    stopHealthPolling();
    if (state !== 'error') setState(getWin, 'stopped', code === 0 ? '' : tMain('server.exited', code ?? '?'));
  });
  child.on('error', (err) => {
    child = null;
    stopHealthPolling();
    setState(getWin, 'error', String(err));
  });

  startHealthPolling(getWin);
  return { ok: true };
}

export function registerServerIpc(getWin: () => BrowserWindow | null) {
  ipcMain.handle('server:status', () => ({ state, detail: stateDetail, port: loadSettings().port }));
  ipcMain.handle('server:logs', () => getServerLogs());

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

  ipcMain.handle('server:models', async () => {
    const s = loadSettings();
    try {
      const res = await fetch(`http://127.0.0.1:${s.port}/v1/models`, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) return { ok: false, models: [] };
      const data = (await res.json()) as any;
      const models = (data.data || []).map((m: any) => ({
        id: m.id as string,
        contextLength: typeof m.context_length === 'number' ? m.context_length : undefined,
        efforts: m.reasoning?.supported_efforts as string[] | undefined,
      }));
      return { ok: true, models };
    } catch {
      return { ok: false, models: [] };
    }
  });
}
