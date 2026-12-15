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

export function registerIntegrationsIpc() {
  ipcMain.handle('app:copy', (_e, text: string) => {
    clipboard.writeText(text);
    return true;
  });

  ipcMain.handle('integrations:opencode-path', () => opencodeConfigPath());

  /** Merge a "basalt" provider entry into the opencode config, keeping other keys. */
  ipcMain.handle('integrations:apply-opencode', () => {
    const s = loadSettings();
    if (s.activatedModels.length === 0) return { ok: false, error: tMain('server.noModels') };

    const models: Record<string, { name: string }> = {};
    for (const m of s.activatedModels) {
      models[m.alias] = { name: `${m.alias} (Basalt local)` };
    }
    const provider = {
      npm: '@ai-sdk/openai-compatible',
      name: 'Basalt (local)',
      // when LAN sharing is on the engine requires a real API key on /v1/* —
      // localhost clients need it too, so embed the real key instead of the dummy
      options: { baseURL: `http://127.0.0.1:${s.port}/v1`, apiKey: s.lanExpose && s.lanApiKey ? s.lanApiKey : 'basalt' },
      models,
    };

    const p = opencodeConfigPath();
    let cfg: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) cfg = parsed;
    } catch {
      /* no config yet — start from empty */
    }
    const providerMap =
      cfg.provider && typeof cfg.provider === 'object' && !Array.isArray(cfg.provider)
        ? (cfg.provider as Record<string, unknown>)
        : {};
    providerMap.basalt = provider;
    cfg.provider = providerMap;

    try {
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, JSON.stringify(cfg, null, 2), 'utf8');
    } catch (err) {
      return { ok: false, error: String(err) };
    }
    return { ok: true, path: p };
  });
}
