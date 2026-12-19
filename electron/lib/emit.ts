import type { BrowserWindow } from 'electron';

/**
 * The one way main-process code sends an event to the renderer. Background
 * tasks finish at arbitrary times — the window may be closed or destroyed by
 * then — so every send goes through the destroyed-check. Callers may hold the
 * window itself, null, or a getter (the app has a single global window, so
 * most registration sites keep `() => win`).
 */
export type WindowSource = BrowserWindow | null | (() => BrowserWindow | null);

export function emit(source: WindowSource, channel: string, payload: unknown): void {
  const win = typeof source === 'function' ? source() : source;
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}