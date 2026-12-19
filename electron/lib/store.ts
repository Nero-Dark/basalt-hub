import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export interface PromptPreset {
  id: string;
  name: string;
  text: string;
}

export interface AppSettings {
  engineDir: string;
  modelsDir: string;
  port: number;
  /** engine --max-running: how many requests run at once (1..64, engine default 1) */
  maxRunning: number;
  language: 'ru' | 'en' | 'es' | 'zh';
  /** saved system-prompt presets managed on the chat page */
  prompts: PromptPreset[];
  activatedModels: ActivatedModel[];
  defaultServerAutostart: boolean;
  /** closing the window hides the app into the system tray instead of quitting */
  minimizeToTray: boolean;
  /** listen on 0.0.0.0 so other devices on the local network can reach the server */
  lanExpose: boolean;
  /** API key required by /v1/* while LAN exposure is on ('' = not generated yet) */
  lanApiKey: string;
  /** app version whose "what's new" release notes were already shown ('' = never) */
  lastSeenVersion: string;
  /** opt in to sharing anonymous benchmark scores on the public leaderboard (default off) */
  leaderboardOptIn: boolean;
}

export interface ActivatedModel {
  alias: string;
  file: string; // file name inside modelsDir
  repo: string;
  kv: 'int8' | 'fp16';
  maxContext: number;
  /** Basalt "vision" model setting: 'gpu0' maps to the GPU number 0 in the config. */
  vision?: 'off' | 'dynamic' | 'gpu0' | 'cpu';
}

const defaults: AppSettings = {
  engineDir: '',
  modelsDir: '',
  port: 8080,
  maxRunning: 1,
  language: 'en',
  prompts: [],
  activatedModels: [],
  defaultServerAutostart: false,
  minimizeToTray: true,
  lanExpose: false,
  lanApiKey: '',
  lastSeenVersion: '',
  leaderboardOptIn: false,
};

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

export function getDataDir(): string {
  return app.getPath('userData');
}

let cached: AppSettings | null = null;

/**
 * settings.json lives on disk and can be corrupted by a crash or edited by
 * hand: adopt only values whose type matches the known schema, everything
 * else falls back to the default.
 */
function sanitize(parsed: unknown): AppSettings {
  const src: Record<string, unknown> =
    parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  const engineDir = typeof src.engineDir === 'string' ? src.engineDir : defaults.engineDir;
  const modelsDir = typeof src.modelsDir === 'string' ? src.modelsDir : defaults.modelsDir;
  const port = typeof src.port === 'number' && Number.isInteger(src.port) ? src.port : defaults.port;
  const maxRunning = typeof src.maxRunning === 'number' && Number.isInteger(src.maxRunning) ? src.maxRunning : defaults.maxRunning;
  const language =
    src.language === 'ru' || src.language === 'en' || src.language === 'es' || src.language === 'zh'
      ? src.language
      : defaults.language;
  const prompts = Array.isArray(src.prompts) ? (src.prompts as PromptPreset[]) : defaults.prompts;
  const activatedModels = Array.isArray(src.activatedModels)
    ? (src.activatedModels as ActivatedModel[])
    : defaults.activatedModels;
  const defaultServerAutostart =
    typeof src.defaultServerAutostart === 'boolean' ? src.defaultServerAutostart : defaults.defaultServerAutostart;
  const minimizeToTray = typeof src.minimizeToTray === 'boolean' ? src.minimizeToTray : defaults.minimizeToTray;
  const lanExpose = typeof src.lanExpose === 'boolean' ? src.lanExpose : defaults.lanExpose;
  const lanApiKey = typeof src.lanApiKey === 'string' ? src.lanApiKey : defaults.lanApiKey;
  const lastSeenVersion = typeof src.lastSeenVersion === 'string' ? src.lastSeenVersion : defaults.lastSeenVersion;
  const leaderboardOptIn =
    typeof src.leaderboardOptIn === 'boolean' ? src.leaderboardOptIn : defaults.leaderboardOptIn;
  return {
    engineDir,
    modelsDir,
    port,
    maxRunning,
    language,
    prompts,
    activatedModels,
    defaultServerAutostart,
    minimizeToTray,
    lanExpose,
    lanApiKey,
    lastSeenVersion,
    leaderboardOptIn,
  };
}

export function loadSettings(): AppSettings {
  if (cached) return cached;
  let loaded: AppSettings;
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8');
    loaded = sanitize(JSON.parse(raw));
  } catch {
    loaded = { ...defaults };
  }
  if (!loaded.engineDir) {
    loaded.engineDir = path.join(app.getPath('userData'), 'engine');
  }
  if (!loaded.modelsDir) {
    loaded.modelsDir = path.join(loaded.engineDir, 'models');
  }
  cached = loaded;
  return loaded;
}

/**
 * Authorization headers for requests to the engine's /v1/* endpoints.
 * The engine requires the API key on every /v1 request — localhost included —
 * whenever it was started with --api-key(-file), which the app does while LAN
 * exposure is on. Without LAN sharing there is no key and no header.
 */
export function engineAuthHeaders(): Record<string, string> {
  const s = loadSettings();
  if (s.lanExpose && s.lanApiKey) return { Authorization: `Bearer ${s.lanApiKey}` };
  return {};
}

export function saveSettings(s: Partial<AppSettings>): AppSettings {
  const next = { ...loadSettings(), ...s };
  cached = next;
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  // settings.json holds the LAN API key: owner-only permissions (best effort —
  // Windows ignores the mode bit, POSIX gets a real chmod)
  fs.writeFileSync(settingsPath(), JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 });
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(settingsPath(), 0o600);
    } catch {
      /* best effort */
    }
  }
  return next;
}
