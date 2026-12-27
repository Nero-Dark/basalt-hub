import { app, BrowserWindow, ipcMain, shell, dialog, Tray, Menu } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { registerStoreIpc } from './lib/store-ipc';
import { registerEngineIpc, setEngineUpdateServerHooks } from './lib/engine';
import { registerModelsIpc } from './lib/models';
import { registerServerIpc, setServerStateListener, getServerState, startServerFromTray, stopServerQuiet } from './lib/server';
import { stopWebchat } from './lib/webchat';
import { registerBenchIpc } from './lib/bench';
import { registerChatIpc } from './lib/chat';
import { registerFilesIpc } from './lib/files';
import { registerConversationsIpc } from './lib/conversations';
import { registerDocumentsIpc } from './lib/documents';
import { registerIntegrationsIpc } from './lib/integrations';
import { registerFfmpegIpc } from './lib/ffmpeg';
import { registerChecksIpc } from './lib/checks';
import { registerDiagIpc } from './lib/diag';
import { registerUpdaterIpc, autoCheckAndNotify } from './lib/updater';
import { suggestTuning, type TuningInput } from './lib/tuning';
import { appIcon, trayIcon } from './lib/icon';
import { tMain } from './lib/i18n';
import { loadSettings, saveSettings } from './lib/store';

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

/** Destroy the tray (used when "minimize to tray" is turned off). */
function destroyTray() {
  if (tray) {
    tray.destroy();
    tray = null;
  }
}

/**
 * Tray context menu: server status line + start/stop control, then Show and
 * Quit. Built from the current server state; rebuilt on every state change.
 */
function buildTrayMenu(): Menu {
  const state = getServerState();
  return Menu.buildFromTemplate([
    { label: tMain(`tray.serverStatus.${state}`), enabled: false },
    { type: 'separator' },
    {
      label: tMain('tray.startServer'),
      enabled: state === 'stopped' || state === 'error',
      click: () => startServerFromTray(() => win),
    },
    {
      label: tMain('tray.stopServer'),
      enabled: state === 'starting' || state === 'loading' || state === 'ready',
      click: () => stopServerQuiet(() => win),
    },
    { type: 'separator' },
    {
      label: tMain('tray.show'),
      click: () => {
        win?.show();
        win?.focus();
      },
    },
    { type: 'separator' },
    {
      label: tMain('tray.quit'),
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

/** Rebuild the tray menu after a server state change — no-op without a tray. */
function rebuildTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(buildTrayMenu());
  // exposure at a glance: the tooltip mentions LAN sharing while it is on
  tray.setToolTip(loadSettings().lanExpose ? tMain('tray.tipLan') : 'Basalt Hub');
}

/** Create the tray only when the user enabled "minimize to tray". */
function createTray() {
  if (tray) return;
  if (!loadSettings().minimizeToTray) return;
  try {
    tray = new Tray(trayIcon());
  } catch {
    // no system tray on this desktop (e.g. headless Linux) — the window close
    // handler falls back to quitting normally
    tray = null;
    return;
  }
  tray.setToolTip(loadSettings().lanExpose ? tMain('tray.tipLan') : 'Basalt Hub');
  tray.setContextMenu(buildTrayMenu());
  // left click toggles the window
  tray.on('click', () => {
    if (!win) return;
    if (win.isVisible()) win.hide();
    else {
      win.show();
      win.focus();
    }
  });
}

/**
 * Only hand http(s)/mailto URLs to the OS: the renderer is not trusted, and
 * shell.openExternal would otherwise launch arbitrary protocol handlers
 * (file:, smb:, custom registrations, ...). null when the URL is not safe.
 */
function safeExternalUrl(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'mailto:' ? url : null;
  } catch {
    return null;
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 640,
    title: 'Basalt Hub',
    icon: appIcon(),
    backgroundColor: '#0d1117',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      // the embedded engine console is a <webview>; its preload seeds the LAN
      // API key into the console page before the engine's own scripts run
      webviewTag: true,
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
    const safe = safeExternalUrl(url);
    if (safe) shell.openExternal(safe);
    return { action: 'deny' };
  });

  // closing the window hides it into the tray — the server keeps running
  win.on('close', (e) => {
    if (!isQuitting && tray) {
      e.preventDefault();
      win?.hide();
    }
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
  // engine updates replace the engine binary: stop the server around the swap
  setEngineUpdateServerHooks({
    isRunning: () => {
      const st = getServerState();
      return st === 'starting' || st === 'loading' || st === 'ready';
    },
    stop: () => stopServerQuiet(() => win),
    start: () => startServerFromTray(() => win),
  });
  registerBenchIpc(() => win);
  registerChatIpc(() => win);
  registerFilesIpc();
  registerConversationsIpc();
  registerDocumentsIpc();
  registerIntegrationsIpc();
  registerFfmpegIpc(() => win);
  registerChecksIpc();
  registerDiagIpc();
  registerUpdaterIpc(() => win);

  // tuning wizard: pure rules (electron/lib/tuning.ts), no side effects
  ipcMain.handle('tuning:suggest', (_e, input: TuningInput) => suggestTuning(input));

  ipcMain.handle('app:open-external', (_e, url: string) => {
    const safe = safeExternalUrl(url);
    if (!safe) {
      console.warn('app:open-external blocked a non-http(s)/mailto URL');
      return Promise.resolve();
    }
    return shell.openExternal(safe);
  });
  ipcMain.handle('app:open-path', (_e, p: string) => shell.openPath(p));
  ipcMain.handle('app:pick-folder', async () => {
    if (!win) return null;
    const res = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    return res.canceled ? null : res.filePaths[0];
  });

  // save a text file via the native save dialog (chat export etc.)
  ipcMain.handle(
    'app:save-file',
    async (
      _e,
      req: { title?: string; defaultName: string; content: string; filters?: { name: string; extensions: string[] }[] },
    ) => {
      const opts = {
        title: req.title,
        defaultPath: req.defaultName,
        filters: req.filters,
      };
      const { canceled, filePath } = win
        ? await dialog.showSaveDialog(win, opts)
        : await dialog.showSaveDialog(opts);
      if (canceled || !filePath) return { ok: false, canceled: true };
      try {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, req.content, 'utf8');
        return { ok: true, path: filePath };
      } catch (err) {
        return { ok: false, error: String(err instanceof Error ? err.message : err) };
      }
    },
  );

  // launch the app at system startup (registry Run key on Windows, .desktop on Linux)
  ipcMain.handle('app:get-login-item', () => app.getLoginItemSettings().openAtLogin);
  ipcMain.handle('app:set-login-item', (_e, open: boolean) => {
    try {
      app.setLoginItemSettings({ openAtLogin: open });
    } catch {
      /* best effort */
    }
    return app.getLoginItemSettings().openAtLogin;
  });

  // minimize-to-tray toggle: persist the setting and apply it right away
  ipcMain.handle('app:set-minimize-tray', (_e, open: boolean) => {
    saveSettings({ minimizeToTray: open });
    if (open) createTray();
    else destroyTray();
    return loadSettings().minimizeToTray;
  });

  // the tray menu reflects the server state — rebuild it on every change
  setServerStateListener(rebuildTrayMenu);

  createWindow();
  createTray();

  // check GitHub for a newer release shortly after startup (packaged app only)
  if (app.isPackaged) {
    setTimeout(() => autoCheckAndNotify(() => win), 4000);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  // with the tray available the window is hidden instead of closed; if we get
  // here anyway (no tray), quit like on other platforms
  if (!tray) app.quit();
});

app.on('before-quit', () => {
  isQuitting = true;
  // the LAN web chat sidecar listens on 0.0.0.0 — never leave it behind a quit
  void stopWebchat();
});
