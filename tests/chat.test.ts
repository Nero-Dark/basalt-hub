import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ipcMain } from 'electron';
import { loadSettings, engineAuthHeaders, type AppSettings } from '../electron/lib/store';
import { completionOnce, registerChatIpc } from '../electron/lib/chat';

/** Captures every Notification instance so tests can inspect the title/body
 *  and fire the click handler. */
const { notifSpy } = vi.hoisted(() => ({
  notifSpy: {
    instances: [] as { opts: { title: string; body: string }; handlers: Record<string, () => void> }[],
  },
}));

vi.mock('electron', () => ({
  __esModule: true,
  ipcMain: { handle: vi.fn() },
  Notification: class {
    opts: { title: string; body: string };
    handlers: Record<string, () => void> = {};
    constructor(opts: { title: string; body: string }) {
      this.opts = opts;
      notifSpy.instances.push(this);
    }
    show() {}
    on(ev: string, cb: () => void) {
      this.handlers[ev] = cb;
    }
  },
}));

const { storeMock } = vi.hoisted(() => ({
  storeMock: {
    loadSettings: vi.fn(),
    saveSettings: vi.fn(),
    getDataDir: vi.fn(),
    engineAuthHeaders: vi.fn(),
  },
}));
vi.mock('../electron/lib/store', () => storeMock);

const sm = vi.mocked(loadSettings);
const em = vi.mocked(engineAuthHeaders);
const im = vi.mocked(ipcMain.handle);

/** A Response whose body streams the given strings as separate chunk reads. */
function sseResponse(chunks: string[], init: ResponseInit = {}): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
  return new Response(body, init);
}

function deltaChunk(text: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`;
}

/** Fetch the handler registered for an IPC channel. */
function handler(channel: string): (...args: any[]) => any {
  const call = im.mock.calls.find((c) => c[0] === channel);
  if (!call) throw new Error(`no handler registered for ${channel}`);
  return call[1] as (...args: any[]) => any;
}

let fetchMock: ReturnType<typeof vi.fn>;
// the window getter handed to registerChatIpc — tests set it to a fake window
// when they need webContents.send / focus / restore behaviour
let winMock: any;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  im.mockReset();
  sm.mockReset();
  em.mockReset();
  notifSpy.instances.length = 0;
  winMock = null;
  sm.mockReturnValue({ port: 8080, language: 'en', lanExpose: false, lanApiKey: '' } as AppSettings);
  em.mockReturnValue({});
  registerChatIpc(() => winMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('completionOnce (SSE aggregation)', () => {
  it('reassembles content across chunks split mid-line and mid-JSON, stops at [DONE]', async () => {
    fetchMock.mockResolvedValue(
      sseResponse([
        'data: {"choices":[{"delta":{"content":"Hel',
        'lo"}}]}\n\ndata: {"choices":[{"delta":{"content":" world"}}]}\n\ndata: [DO',
        'NE]\n\n',
      ]),
    );
    const res = await completionOnce({ model: 'm', messages: [{ role: 'user', content: 'hi' }] });
    expect(res).toEqual({ ok: true, text: 'Hello world' });
  });

  it('ignores keep-alive comments, non-data lines and malformed JSON', async () => {
    fetchMock.mockResolvedValue(
      sseResponse([
        ': keep-alive\n\n',
        'event: ping\ndata-ish: {"choices":[{"delta":{"content":"NO"}}]}\n\n',
        'data: {broken json\n\n',
        deltaChunk('ok'),
        'data: [DONE]\n\n',
      ]),
    );
    const res = await completionOnce({ model: 'm', messages: [] });
    expect(res).toEqual({ ok: true, text: 'ok' });
  });

  it('skips chunks without a content delta', async () => {
    fetchMock.mockResolvedValue(
      sseResponse([
        'data: {"choices":[{"delta":{}}]}\n\n',
        'data: {"choices":[]}\n\n',
        deltaChunk('fine'),
      ]),
    );
    const res = await completionOnce({ model: 'm', messages: [] });
    expect(res).toEqual({ ok: true, text: 'fine' });
  });

  it('non-2xx response: error includes status and body excerpt', async () => {
    fetchMock.mockResolvedValue(new Response('model not loaded', { status: 500 }));
    const res = await completionOnce({ model: 'm', messages: [] });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('HTTP 500: model not loaded');
  });

  it('empty completion is reported as an error', async () => {
    fetchMock.mockResolvedValue(sseResponse(['data: [DONE]\n\n']));
    const res = await completionOnce({ model: 'm', messages: [] });
    expect(res).toEqual({ ok: false, error: 'empty completion' });
  });

  it('builds the request: stream:true, port from settings, optional max_tokens/temperature', async () => {
    sm.mockReturnValue({ port: 9091, language: 'en', lanExpose: true, lanApiKey: 'K' } as AppSettings);
    em.mockReturnValue({ Authorization: 'Bearer K' });
    fetchMock.mockResolvedValue(sseResponse([deltaChunk('x')]));

    await completionOnce({ model: 'm', messages: [{ role: 'user', content: 'hi' }], maxTokens: 100, temperature: 0.5 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://127.0.0.1:9091/v1/chat/completions');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json', Authorization: 'Bearer K' });
    expect(JSON.parse(init.body)).toEqual({
      model: 'm',
      messages: [{ role: 'user', content: 'hi' }],
      stream: true,
      max_tokens: 100,
      temperature: 0.5,
    });
  });

  it('omits max_tokens/temperature when not given', async () => {
    fetchMock.mockResolvedValue(sseResponse([deltaChunk('x')]));
    await completionOnce({ model: 'm', messages: [] });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).not.toHaveProperty('max_tokens');
    expect(body).not.toHaveProperty('temperature');
  });

  it('fetch failure surfaces as an error string', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
    const res = await completionOnce({ model: 'm', messages: [] });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('ECONNREFUSED');
  });
});

describe('chat:title (title tidy-up)', () => {
  function titleRes(raw: string): Response {
    return sseResponse([deltaChunk(raw), 'data: [DONE]\n\n']);
  }

  it('strips surrounding quotes/punctuation/whitespace and collapses inner whitespace', async () => {
    fetchMock.mockResolvedValue(titleRes('  "Deep Research Setup".  '));
    const res = await handler('chat:title')({}, { model: 'm', userText: 'u', replyText: 'r' });
    expect(res).toEqual({ ok: true, title: 'Deep Research Setup' });
  });

  it('strips surrounding guillemets', async () => {
    fetchMock.mockResolvedValue(titleRes('«Quoted title»'));
    const res = await handler('chat:title')({}, { model: 'm', userText: 'u', replyText: 'r' });
    expect(res.title).toBe('Quoted title');
  });

  it('strips curly double quotes', async () => {
    fetchMock.mockResolvedValue(titleRes('“Curly title”'));
    const res = await handler('chat:title')({}, { model: 'm', userText: 'u', replyText: 'r' });
    expect(res.title).toBe('Curly title');
  });

  it('collapses inner runs of whitespace', async () => {
    fetchMock.mockResolvedValue(titleRes('"A   B\n\nC"'));
    const res = await handler('chat:title')({}, { model: 'm', userText: 'u', replyText: 'r' });
    expect(res.title).toBe('A B C');
  });

  it('caps the title at 60 characters', async () => {
    fetchMock.mockResolvedValue(titleRes('A'.repeat(70)));
    const res = await handler('chat:title')({}, { model: 'm', userText: 'u', replyText: 'r' });
    expect(res.title).toHaveLength(60);
  });

  it('sends the title prompt with the first 400 chars of both sides', async () => {
    fetchMock.mockResolvedValue(titleRes('T'));
    const long = 'x'.repeat(500);
    await handler('chat:title')({}, { model: 'm', userText: long, replyText: 'y'.repeat(450) });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.max_tokens).toBe(32);
    expect(body.temperature).toBe(0.3);
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[0].content).toContain('short conversation titles');
    expect(body.messages[1].content).toContain('x'.repeat(400));
    expect(body.messages[1].content).not.toContain('x'.repeat(401));
    expect(body.messages[1].content).toContain('y'.repeat(400));
    expect(body.messages[1].content).not.toContain('y'.repeat(401));
  });

  it('a completion that tidies to nothing is an error', async () => {
    fetchMock.mockResolvedValue(titleRes('""'));
    const res = await handler('chat:title')({}, { model: 'm', userText: 'u', replyText: 'r' });
    expect(res).toEqual({ ok: false, error: 'empty title' });
  });

  it('an empty completion passes through as an error', async () => {
    fetchMock.mockResolvedValue(sseResponse(['data: [DONE]\n\n']));
    const res = await handler('chat:title')({}, { model: 'm', userText: 'u', replyText: 'r' });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('empty completion');
  });
});

describe('chat:notifyDone (system notification)', () => {
  it('shows a notification with the title and body composed by the renderer', async () => {
    await handler('chat:notifyDone')({}, { title: 'T', body: 'B preview' });
    expect(notifSpy.instances).toHaveLength(1);
    expect(notifSpy.instances[0].opts).toEqual({ title: 'T', body: 'B preview' });
  });

  it('clicking it restores a minimized window and navigates back to the chat', async () => {
    const win = {
      isDestroyed: () => false,
      isMinimized: () => true,
      restore: vi.fn(),
      focus: vi.fn(),
      webContents: { send: vi.fn() },
    };
    winMock = win;
    await handler('chat:notifyDone')({}, { title: 'T', body: 'B' });
    notifSpy.instances[0].handlers.click();
    expect(win.restore).toHaveBeenCalledTimes(1);
    expect(win.focus).toHaveBeenCalledTimes(1);
    expect(win.webContents.send).toHaveBeenCalledWith('app:navigate', 'chat');
  });

  it('does not restore a window that is already visible', async () => {
    const win = {
      isDestroyed: () => false,
      isMinimized: () => false,
      restore: vi.fn(),
      focus: vi.fn(),
      webContents: { send: vi.fn() },
    };
    winMock = win;
    await handler('chat:notifyDone')({}, { title: 'T', body: 'B' });
    notifSpy.instances[0].handlers.click();
    expect(win.restore).not.toHaveBeenCalled();
    expect(win.focus).toHaveBeenCalledTimes(1);
  });

  it('ignores a click when the window is gone', async () => {
    winMock = { isDestroyed: () => true };
    await handler('chat:notifyDone')({}, { title: 'T', body: 'B' });
    expect(() => notifSpy.instances[0].handlers.click()).not.toThrow();
  });
});

describe('chat:send (stream lifecycle)', () => {
  it('marks an aborted stream as stopped so the UI skips the notification', async () => {
    const win = { isDestroyed: () => false, webContents: { send: vi.fn() } };
    winMock = win;
    fetchMock.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    const res = await handler('chat:send')({}, { model: 'm', messages: [] });
    expect(res).toEqual({ ok: true });
    await vi.waitFor(() => {
      expect(win.webContents.send.mock.calls.some((c) => c[0] === 'chat:done')).toBe(true);
    });
    const done = win.webContents.send.mock.calls.find((c) => c[0] === 'chat:done');
    expect(done?.[1]).toEqual({ stopped: true });
  });
});