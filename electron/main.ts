import { app, BrowserWindow, ipcMain, shell, dialog } from 'electron';
import path from 'node:path';
import { registerStoreIpc } from './lib/store-ipc';
import { registerEngineIpc } from './lib/engine';
import { registerModelsIpc } from './lib/models';
import { registerServerIpc } from './lib/server';
import { registerChatIpc } from './lib/chat';
import { registerConversationsIpc } from './lib/conversations';
import { registerIntegrationsIpc } from './lib/integrations';
import { registerFfmpegIpc } from './lib/ffmpeg';
import { registerChecksIpc } from './lib/checks';
import { registerUpdaterIpc, autoCheckAndNotify } from './lib/updater';

let win: BrowserWindow | null = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 640,
    title: 'Basalt Hub',
    backgroundColor: '#0d1117',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.removeMenu();

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    win.loadURL(devUrl);
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  win.on('closed', () => {
    win = null;
  });
}

app.whenReady().then(() => {
  registerStoreIpc();
  registerEngineIpc(() => win);
  registerModelsIpc(() => win);
  registerServerIpc(() => win);
  registerChatIpc(() => win);
  registerConversationsIpc();
  registerIntegrationsIpc();
  registerFfmpegIpc(() => win);
  registerChecksIpc();
  registerUpdaterIpc(() => win);

  ipcMain.handle('app:open-external', (_e, url: string) => shell.openExternal(url));
  ipcMain.handle('app:open-path', (_e, p: string) => shell.openPath(p));
  ipcMain.handle('app:pick-folder', async () => {
    if (!win) return null;
    const res = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    return res.canceled ? null : res.filePaths[0];
  });

  createWindow();

  // check GitHub for a newer release shortly after startup (packaged app only)
  if (app.isPackaged) {
    setTimeout(() => autoCheckAndNotify(() => win), 4000);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  // server stop is handled by the renderer on unload; nothing extra needed here
});
