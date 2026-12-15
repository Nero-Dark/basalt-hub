import { ipcMain } from 'electron';
import { loadSettings, saveSettings } from './store';

export function registerStoreIpc() {
  ipcMain.handle('store:get-settings', () => loadSettings());
  ipcMain.handle('store:save-settings', (_e, s: Record<string, unknown>) => saveSettings(s));
}
