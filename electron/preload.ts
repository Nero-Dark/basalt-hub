import { contextBridge, ipcRenderer } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

type Unsub = () => void;

/**
 * The running app version. The preload's `electron` module does not expose
 * `app` (verified with sandbox:false — the renderer-side surface has only
 * contextBridge/ipcRenderer/webFrame/...), and app.getVersion() itself just
 * reads the version from package.json, so read the file directly. Returns ''
 * on any failure — the renderer treats that as "no update notes to show".
 */
function readAppVersion(): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')) as {
      version?: string;
    };
    return pkg.version ?? '';
  } catch {
    return '';
  }
}

function on(channel: string, cb: (...args: any[]) => void): Unsub {
  const listener = (_e: unknown, ...args: any[]) => cb(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {
  // running app version as a plain string (contextBridge supports plain values)
  appVersion: readAppVersion(),

  // file URL of the embedded-console webview preload (seeds the LAN API key
  // into the engine console page); rendered pages use it as <webview preload>
  consolePreloadPath: pathToFileURL(path.join(__dirname, 'console-preload.js')).href,

  // store
  getSettings: () => ipcRenderer.invoke('store:get-settings'),
  saveSettings: (s: Record<string, unknown>) => ipcRenderer.invoke('store:save-settings', s),

  // engine
  getEngineStatus: () => ipcRenderer.invoke('engine:status'),
  checkGpu: () => ipcRenderer.invoke('engine:gpu'),
  gpuFit: () => ipcRenderer.invoke('gpu:fit'),
  checkEngineUpdate: () => ipcRenderer.invoke('engine:check-update'),
  installEngine: (opts?: { dir?: string }) => ipcRenderer.invoke('engine:install', opts),
  cancelEngineInstall: () => ipcRenderer.invoke('engine:cancel-install'),
  runChecks: () => ipcRenderer.invoke('engine:checks'),
  // one-click repair of the Python environment (ensure uv + uv sync), used by
  // the fix buttons next to failing readiness checks
  repairEnv: () => ipcRenderer.invoke('engine:repair-env'),
  onEngineProgress: (cb: (p: { stage: string; detail?: string; percent?: number }) => void) =>
    on('engine:progress', cb),
  onEngineLog: (cb: (line: string) => void) => on('engine:log', cb),

  // ffmpeg (video support)
  ffmpegStatus: () => ipcRenderer.invoke('ffmpeg:status'),
  installFfmpeg: () => ipcRenderer.invoke('ffmpeg:install'),
  onFfmpegProgress: (cb: (p: { stage: string; detail?: string; percent?: number }) => void) =>
    on('ffmpeg:progress', cb),

  // models
  listCatalog: () => ipcRenderer.invoke('models:catalog'),
  listRepoPacks: (repo: string) => ipcRenderer.invoke('models:repo-packs', repo),
  listDownloaded: () => ipcRenderer.invoke('models:downloaded'),
  // activated-model pack update check (Hugging Face re-download offers);
  // force=true bypasses the ~1 h main-process cache (used after a download)
  checkModelUpdates: (force?: boolean) => ipcRenderer.invoke('models:checkUpdates', force),
  downloadModel: (req: { repo: string; file: string; destDir?: string; size?: number }) =>
    ipcRenderer.invoke('models:download', req),
  cancelDownload: (id: string) => ipcRenderer.invoke('models:cancel-download', id),
  deleteModel: (req: { path: string }) => ipcRenderer.invoke('models:delete', req),
  onDownloadProgress: (cb: (p: {
    id: string;
    received: number;
    total: number;
    speed: number;
    done?: boolean;
    error?: string;
  }) => void) => on('download:progress', cb),

  // server
  startServer: () => ipcRenderer.invoke('server:start'),
  maybeAutostart: () => ipcRenderer.invoke('server:maybe-autostart'),
  stopServer: () => ipcRenderer.invoke('server:stop'),
  lanKey: () => ipcRenderer.invoke('server:lan-key'),
  getServerStatus: () => ipcRenderer.invoke('server:status'),
  getServerLogs: () => ipcRenderer.invoke('server:logs'),
  getServerMetrics: () => ipcRenderer.invoke('server:metrics'),
  listServerModels: () => ipcRenderer.invoke('server:models'),
  onServerStatus: (cb: (s: { state: string; detail?: string; gaveUp?: boolean; crashCount?: number }) => void) =>
    on('server:status', cb),
  onServerLog: (cb: (line: string) => void) => on('server:log', cb),

  // benchmark (soaked engine speed + GPU temperature test on the Server tab)
  benchRun: (durationSec?: number) => ipcRenderer.invoke('bench:run', durationSec),
  benchCancel: () => ipcRenderer.invoke('bench:cancel'),
  // the test keeps running in the main process while this tab is unmounted —
  // the UI re-attaches to its state (running / progress / last result) on mount
  benchStatus: () => ipcRenderer.invoke('bench:status'),
  // persistent recent-runs history (bench-history.json in the data dir)
  benchHistory: () => ipcRenderer.invoke('bench:history'),
  clearBenchHistory: () => ipcRenderer.invoke('bench:clearHistory'),
  onBenchProgress: (cb: (p: {
    elapsedMs: number;
    runsDone: number;
    lastTokPerSec?: number;
    gpuTemp?: number;
    gpuUtil?: number;
  }) => void) => on('bench:progress', cb),
  onBenchDone: (cb: (r: Record<string, unknown>) => void) => on('bench:done', cb),

  // chat
  chatSend: (req: {
    model: string;
    messages: { role: string; content: unknown }[];
    maxTokens?: number;
    temperature?: number;
    reasoningEffort?: string;
  }) => ipcRenderer.invoke('chat:send', req),
  chatStop: () => ipcRenderer.invoke('chat:stop'),
  chatComplete: (req: {
    model: string;
    messages: { role: string; content: unknown }[];
    maxTokens?: number;
    temperature?: number;
  }) => ipcRenderer.invoke('chat:complete', req),
  readFile: (req: { name: string; bytes: ArrayBuffer }) => ipcRenderer.invoke('files:read', req),
  generateTitle: (req: { model: string; userText: string; replyText: string }) =>
    ipcRenderer.invoke('chat:title', req),
  onChatChunk: (cb: (c: { kind: 'text' | 'reasoning'; text: string }) => void) =>
    on('chat:chunk', cb),
  onChatDone: (cb: (info: { tokensPerSec?: number; totalTokens?: number; promptTokens?: number; completionTokens?: number; stopped?: boolean }) => void) =>
    on('chat:done', cb),
  onChatError: (cb: (err: string) => void) => on('chat:error', cb),
  // system notification for a reply that finished while the chat was not on
  // screen; the renderer composes the localized title/body
  chatNotifyDone: (req: { title: string; body: string }) => ipcRenderer.invoke('chat:notifyDone', req),

  // conversations
  listConversations: () => ipcRenderer.invoke('conv:list'),
  saveConversation: (c: { id: string; title: string; messages: unknown[]; updatedAt: number }) =>
    ipcRenderer.invoke('conv:save', c),
  deleteConversation: (id: string) => ipcRenderer.invoke('conv:delete', id),

  // documents (RAG phase 1): folder indexing + keyword search; the folder
  // itself is picked with the existing pickFolder dialog
  docsIndexFolder: (folder: string) => ipcRenderer.invoke('docs:indexFolder', { folder }),
  docsStatus: () => ipcRenderer.invoke('docs:status'),
  docsSearch: (query: string, topK?: number) => ipcRenderer.invoke('docs:search', { query, topK }),
  docsClear: () => ipcRenderer.invoke('docs:clear'),

  // app
  openExternal: (url: string) => ipcRenderer.invoke('app:open-external', url),
  openPath: (p: string) => ipcRenderer.invoke('app:open-path', p),
  pickFolder: () => ipcRenderer.invoke('app:pick-folder'),
  copyText: (t: string) => ipcRenderer.invoke('app:copy', t),
  saveFile: (req: { title?: string; defaultName: string; content: string; filters?: { name: string; extensions: string[] }[] }) =>
    ipcRenderer.invoke('app:save-file', req),
  getLoginItem: () => ipcRenderer.invoke('app:get-login-item'),
  setLoginItem: (open: boolean) => ipcRenderer.invoke('app:set-login-item', open),
  setMinimizeTray: (open: boolean) => ipcRenderer.invoke('app:set-minimize-tray', open),
  // navigation request from the main process (e.g. clicking the "reply
  // finished" notification restores the window and asks for the chat tab)
  onNavigate: (cb: (page: string) => void) => on('app:navigate', cb),

  // integrations
  applyOpencode: () => ipcRenderer.invoke('integrations:apply-opencode'),
  opencodePath: () => ipcRenderer.invoke('integrations:opencode-path'),

  // diagnostics (one-click bug report on the Help page)
  diagReport: () => ipcRenderer.invoke('diag:report'),

  // tuning wizard suggestions (pure rules in electron/lib/tuning.ts)
  tuningSuggest: (input: Record<string, unknown>) => ipcRenderer.invoke('tuning:suggest', input),

  // app updates
  checkUpdate: (force?: boolean) => ipcRenderer.invoke('updater:check', force),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),
  installUpdate: () => ipcRenderer.invoke('updater:install'),
  onUpdateAvailable: (cb: (info: { current: string; latest: string; url: string; downloadable: boolean }) => void) =>
    on('updater:available', cb),
  onUpdateProgress: (cb: (p: { percent?: number }) => void) => on('updater:progress', cb),
};

contextBridge.exposeInMainWorld('basalt', api);

export type BasaltApi = typeof api;
