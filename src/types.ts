import type { Lang } from './i18n';

export type PageId = 'setup' | 'models' | 'chat' | 'server' | 'console' | 'integrations' | 'settings' | 'help';

export interface PromptPreset {
  id: string;
  name: string;
  text: string;
}

export interface Settings {
  engineDir: string;
  modelsDir: string;
  port: number;
  /** engine --max-running: how many requests run at once (1..64) */
  maxRunning: number;
  language: Lang;
  /** saved system-prompt presets managed on the chat page */
  prompts: PromptPreset[];
  defaultServerAutostart: boolean;
  activatedModels: {
    alias: string;
    file: string;
    repo: string;
    kv: 'fp16' | 'fp8' | 'int8' | 'nvfp4' | 'k8v4' | 'k8v5' | 'f32';
    maxContext: number;
    vision?: 'off' | 'dynamic' | 'gpu0' | 'cpu';
  }[];
  /** closing the window hides the app into the system tray instead of quitting */
  minimizeToTray: boolean;
  /** listen on 0.0.0.0 so other devices on the local network can reach the server */
  lanExpose: boolean;
  /** API key required by /v1/* while LAN exposure is on ('' = not generated yet) */
  lanApiKey: string;
  /** app version whose "what's new" release notes were already shown ('' = never) */
  lastSeenVersion: string;
  /** opt in to sharing anonymous benchmark scores on the public leaderboard (default off).
   *  Persisted via saveSettings — needs `leaderboardOptIn` in electron/lib/store.ts
   *  (AppSettings + defaults) and in store-ipc.ts WRITABLE_FIELDS to survive restarts. */
  leaderboardOptIn?: boolean;
}

export interface ServerStatus {
  state: 'stopped' | 'starting' | 'loading' | 'ready' | 'error';
  detail: string;
  port: number;
  /** the watchdog ran out of restart attempts — show the crash UI, not a generic error */
  gaveUp?: boolean;
  crashCount?: number;
  /** http://<lan-ip>:<port> addresses while LAN exposure is on */
  lanUrls?: string[];
  /** the engine really listens on 0.0.0.0 right now (LAN on AND key file written;
   *  false when LAN exposure was downgraded to loopback-only) */
  lanBound?: boolean;
  /** LAN web chat sidecar (phone-friendly chat page served by the hub);
   *  `port` is the bound web port while it runs, null when stopped */
  webchat?: { running: boolean; port: number | null };
}

/** Live engine metrics sampled from the Basalt /metrics endpoint. */
export interface ServerMetrics {
  tok_s?: number;
  gpu_util?: number;
  /** VRAM currently used by the engine, in bytes (/metrics hardware.gpus[].mem_used) */
  vram_used?: number;
  /** total VRAM of the GPU, in bytes (/metrics hardware.gpus[].mem_total) */
  vram_total?: number;
  gpu_temp?: number;
  /** MoE experts currently cached in system RAM, MiB (0 = everything fits VRAM) */
  ram_experts_mib?: number;
  /** free VRAM in MiB — engine usage ≈ total VRAM minus this */
  vram_free_mib?: number;
  /** KV cache quantization reported by the engine ('int8' / 'fp8' / 'fp16') */
  kv?: string;
  /** engine spill info as reported, null when nothing spilled */
  spill?: unknown;
}