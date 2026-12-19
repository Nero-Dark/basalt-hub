import { ipcMain } from 'electron';
import { loadSettings, saveSettings, type AppSettings } from './store';

/**
 * Fields the renderer may write through store:save-settings. Defense in
 * depth: anything else in the payload (unknown keys, prototype-pollution
 * attempts via JSON) is dropped before it reaches the settings file.
 */
const WRITABLE_FIELDS: (keyof AppSettings)[] = [
  'engineDir',
  'modelsDir',
  'port',
  'maxRunning',
  'language',
  'prompts',
  'activatedModels',
  'defaultServerAutostart',
  'minimizeToTray',
  'lanExpose',
  'lanApiKey',
  'lastSeenVersion',
  'leaderboardOptIn',
];

export function registerStoreIpc() {
  ipcMain.handle('store:get-settings', () => loadSettings());
  ipcMain.handle('store:save-settings', (_e, s: Record<string, unknown>) => {
    const clean: Record<string, unknown> = {};
    if (s && typeof s === 'object') {
      for (const k of WRITABLE_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(s, k)) clean[k] = s[k];
      }
    }
    return saveSettings(clean as Partial<AppSettings>);
  });
}