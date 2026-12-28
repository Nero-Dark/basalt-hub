import { ipcMain, clipboard } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadSettings } from './store';
import { tMain } from './i18n';

/** opencode global config path (same on Windows/Linux/macOS). */
export function opencodeConfigPath(): string {
  return path.join(os.homedir(), '.config', 'opencode', 'opencode.json');
}

/** Runtime package for OpenAI-compatible endpoints (opencode V2 schema). */
const OPENAI_COMPATIBLE_PACKAGE = '@ai-sdk/openai-compatible';

/** Keys of an old basalt entry that the merge replaces or migrates. */
const MANAGED_KEYS = new Set(['npm', 'options', 'models', 'name', 'package', 'settings']);

function isObj(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export function registerIntegrationsIpc() {
  ipcMain.handle('app:copy', (_e, text: string) => {
    clipboard.writeText(text);
    return true;
  });

  ipcMain.handle('integrations:opencode-path', () => opencodeConfigPath());

  /**
   * Merge the "basalt" provider into the opencode config in the current V2
   * schema (providers.basalt with package/settings/headers/models), keeping
   * every other key and the models the user added by hand. Legacy V1 shapes
   * are migrated on the fly: the singular `provider` map is folded into
   * `providers`, `options` into `settings`, `npm` into `package`, and a V1
   * `options.apiKey` becomes an Authorization header. A config that exists
   * but does not parse is never touched — we report instead.
   */
  ipcMain.handle('integrations:apply-opencode', () => {
    const s = loadSettings();
    if (s.activatedModels.length === 0) return { ok: false, error: tMain('server.noModels') };

    const p = opencodeConfigPath();
    let raw: string | null = null;
    try {
      raw = fs.readFileSync(p, 'utf8');
    } catch {
      /* no config yet — start from empty */
    }
    let cfg: Record<string, unknown> = {};
    if (raw !== null) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!isObj(parsed)) return { ok: false, error: tMain('integrations.opencodeParseError') };
        cfg = parsed;
      } catch {
        return { ok: false, error: tMain('integrations.opencodeParseError') };
      }
    }

    // V1 migration: fold a legacy `provider` map into `providers`
    const providers: Record<string, unknown> = isObj(cfg.providers) ? { ...cfg.providers } : {};
    if (isObj(cfg.provider)) {
      for (const [k, v] of Object.entries(cfg.provider)) {
        if (!(k in providers)) providers[k] = v;
      }
      delete cfg.provider;
    }

    const apiKey = s.lanExpose && s.lanApiKey ? s.lanApiKey : 'basalt';
    const existing: Record<string, unknown> = isObj(providers.basalt) ? providers.basalt : {};

    // additive models: hand-added entries stay, activated aliases refresh
    const existingModels = isObj(existing.models) ? existing.models : {};
    const models: Record<string, unknown> = { ...existingModels };
    for (const m of s.activatedModels) {
      const prev = existingModels[m.alias];
      models[m.alias] = {
        ...(isObj(prev) ? prev : {}),
        name: `${m.alias} (Basalt local)`,
      };
    }

    // settings: keep user extras, refresh baseURL; V1 `options` migrates in
    const existingSettings = isObj(existing.settings) ? existing.settings : {};
    const legacyOptions = isObj(existing.options) ? existing.options : {};
    const settings: Record<string, unknown> = { ...legacyOptions, ...existingSettings };
    settings.baseURL = `http://127.0.0.1:${s.port}/v1`;
    // V2 expresses the engine key as an Authorization header, not in settings;
    // drop a stale settings.apiKey left by an older Basalt Hub apply
    delete settings.apiKey;

    // headers: keep user extras; the engine key goes into Authorization.
    // With LAN sharing on we always write the current key. With it off the
    // engine does not check auth, so we keep an existing Authorization and
    // otherwise leave it out (a V1 `options.apiKey` migrates in first).
    const existingHeaders = isObj(existing.headers) ? existing.headers : {};
    const headers: Record<string, unknown> = { ...existingHeaders };
    if (typeof legacyOptions.apiKey === 'string' && !('Authorization' in headers)) {
      headers.Authorization = `Bearer ${legacyOptions.apiKey}`;
    }
    if (s.lanExpose && s.lanApiKey) {
      headers.Authorization = `Bearer ${s.lanApiKey}`;
    } else if (!('Authorization' in headers)) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    // user extras (canonical, compatibility, body, ...) survive; managed
    // fields (npm, options, name, package, settings) are rebuilt above
    const basalt: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(existing)) {
      if (!MANAGED_KEYS.has(k) && k !== 'headers') basalt[k] = v;
    }
    basalt.name = typeof existing.name === 'string' ? existing.name : 'Basalt (local)';
    basalt.package = OPENAI_COMPATIBLE_PACKAGE;
    basalt.settings = settings;
    basalt.headers = headers;
    basalt.models = models;

    providers.basalt = basalt;
    cfg.providers = providers;
    if (typeof cfg.$schema !== 'string') cfg.$schema = 'https://opencode.ai/config.json';
    // first-run convenience: pick a local default model only when none set
    if (typeof cfg.model !== 'string') cfg.model = `basalt/${s.activatedModels[0].alias}`;

    try {
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, JSON.stringify(cfg, null, 2), 'utf8');
    } catch (err) {
      return { ok: false, error: String(err) };
    }
    return { ok: true, path: p };
  });
}
