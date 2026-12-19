import { describe, it, expect, vi } from 'vitest';
import { emit } from '../electron/lib/emit';

/** Minimal stand-in for BrowserWindow — emit only touches these two members. */
function fakeWin(destroyed = false) {
  return {
    isDestroyed: vi.fn(() => destroyed),
    webContents: { send: vi.fn() },
  };
}

describe('emit', () => {
  it('sends the payload on the channel to a live window', () => {
    const win = fakeWin();
    emit(win as never, 'engine:progress', { stage: 'download' });
    expect(win.webContents.send).toHaveBeenCalledWith('engine:progress', { stage: 'download' });
    expect(win.isDestroyed).toHaveBeenCalled();
  });

  it('skips a destroyed window', () => {
    const win = fakeWin(true);
    emit(win as never, 'chan', 'x');
    expect(win.webContents.send).not.toHaveBeenCalled();
  });

  it('null is a no-op (window closed before the event fired)', () => {
    expect(() => emit(null, 'chan', 'x')).not.toThrow();
  });

  it('resolves a getter and sends to its window', () => {
    const win = fakeWin();
    const getWin = vi.fn(() => win);
    emit(getWin as never, 'chat:chunk', { kind: 'text', text: 'hi' });
    expect(getWin).toHaveBeenCalledTimes(1);
    expect(win.webContents.send).toHaveBeenCalledWith('chat:chunk', { kind: 'text', text: 'hi' });
  });

  it('a getter returning null is a no-op', () => {
    const getWin = vi.fn(() => null);
    expect(() => emit(getWin, 'chan', 'x')).not.toThrow();
    expect(getWin).toHaveBeenCalledTimes(1);
  });
});