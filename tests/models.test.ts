import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import { ipcMain } from 'electron';
import { loadSettings, type AppSettings } from '../electron/lib/store';
import { downloadFile } from '../electron/lib/http';
import { CATALOG } from '../electron/lib/catalog';
import { registerModelsIpc } from '../electron/lib/models';

vi.mock('electron', () => {
  return {
    __esModule: true,
    ipcMain: { handle: vi.fn() },
    Notification: class {
      show() {}
    },
  };
});

const { storeMock } = vi.hoisted(() => ({
  storeMock: {
    loadSettings: vi.fn(),
    saveSettings: vi.fn(),
    getDataDir: vi.fn(),
    engineAuthHeaders: vi.fn(),
  },
}));
vi.mock('../electron/lib/store', () => storeMock);

vi.mock('../electron/lib/http', () => ({
  downloadFile: vi.fn(),
  AbortError: class extends Error {
    constructor() {
      super('aborted');
      this.name = 'AbortError';
    }
  },
}));

vi.mock('node:fs', () => {
  const fsMock = {
    readdirSync: vi.fn(),
    statSync: vi.fn(),
    existsSync: vi.fn(),
    mkdirSync: vi.fn(),
    statfsSync: vi.fn(),
    rmSync: vi.fn(),
  };
  return { __esModule: true, default: fsMock, ...fsMock };
});

const fm = vi.mocked(fs);
const sm = vi.mocked(loadSettings);
const dm = vi.mocked(downloadFile);
const im = vi.mocked(ipcMain.handle);

function handler(channel: string): (...args: any[]) => any {
  const call = im.mock.calls.find((c) => c[0] === channel);
  if (!call) throw new Error(`no handler registered for ${channel}`);
  return call[1] as (...args: any[]) => any;
}

let fetchMock: ReturnType<typeof vi.fn>;

function jsonResponse(data: unknown): Response {
  return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
}

/** Let fire-and-forget background promises settle. */
const flush = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  im.mockReset();
  fm.readdirSync.mockReset();
  fm.statSync.mockReset();
  fm.existsSync.mockReset();
  fm.mkdirSync.mockReset();
  fm.statfsSync.mockReset();
  fm.rmSync.mockReset();
  dm.mockReset();
  sm.mockReset();
  sm.mockReturnValue({ modelsDir: path.resolve(path.sep, 'models'), port: 8080, language: 'en' } as AppSettings);
  registerModelsIpc(() => null);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('models:catalog', () => {
  it('merges live HF packs into the curated catalog: sorted by size, curated labels kept, new packs get human sizes', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('Qwen4-35B-A3B-Basalt')) {
        return jsonResponse({
          siblings: [
            { rfilename: 'Qwen4-35B-A3B-MXFP8.basalt', size: 61871688510 },
            { rfilename: 'Qwen4-35B-A3B-NVFP4.basalt', size: 34384266513 },
            { rfilename: 'Qwen4-35B-A3B-FP16.basalt' }, // no size -> -1
            { rfilename: 'README.md', size: 123 }, // not a model -> filtered
          ],
        });
      }
      return new Response('nope', { status: 404 }); // all other repos -> curated fallback
    });

    const out = await handler('models:catalog')();

    const qwen = out.find((m: any) => m.id === 'qwen4-35b-a3b');
    expect(qwen.packsLive).toHaveLength(3);
    // sorted by size ascending; unknown size (-1) sorts first
    expect(qwen.packsLive.map((p: any) => p.file)).toEqual([
      'Qwen4-35B-A3B-FP16.basalt',
      'Qwen4-35B-A3B-NVFP4.basalt',
      'Qwen4-35B-A3B-MXFP8.basalt',
    ]);
    const nvfp4 = qwen.packsLive.find((p: any) => p.file.endsWith('NVFP4.basalt'));
    expect(nvfp4.label).toBe('NVFP4 · 32 GB');
    expect(nvfp4.recommended).toBe(true);
    const mxfp8 = qwen.packsLive.find((p: any) => p.file.endsWith('MXFP8.basalt'));
    expect(mxfp8.label).toBe('MXFP8 · 58 GB');
    expect(mxfp8.recommended).toBe(false);
    const fp16 = qwen.packsLive.find((p: any) => p.file.endsWith('FP16.basalt'));
    expect(fp16.size).toBe(-1);
    expect(fp16.label).toBe('—'); // humanSize(-1)
    expect(fp16.recommended).toBe(false);
  });

  it('falls back to the curated catalog when the HF API fails', async () => {
    fetchMock.mockImplementation(async () => new Response('nope', { status: 404 }));
    const out = await handler('models:catalog')();
    for (const m of out) {
      expect(m.packsLive, m.id).toBeUndefined();
      expect(m.packs).toEqual(CATALOG.find((c) => c.id === m.id)!.packs);
    }
  });

  it('passes manual-only models through without any fetch', async () => {
    fetchMock.mockImplementation(async (url: string) => (url.includes('Qwen4-35B-A3B') ? jsonResponse({ siblings: [] }) : new Response('', { status: 404 })));
    const out = await handler('models:catalog')();
    const glm = out.find((m: any) => m.id === 'glm-53-flash');
    expect(glm.packs).toEqual([]);
    expect(glm.packsLive).toBeUndefined();
    // 9 repos were queried, the empty-repo model was not; +1 for the
    // upstream docs feed (fails here, so the curated list passes through)
    expect(fetchMock).toHaveBeenCalledTimes(CATALOG.filter((m) => m.repo).length + 1);
  });

  it('appends models from the upstream docs feed that the curated list does not know', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('raw.githubusercontent.com')) {
        return jsonResponse([
          {
            id: 'Mistral-5-Nano',
            name: 'Mistral-5-Nano',
            type: 'moe',
            maxContext: 1048576,
            input: ['text', 'image'],
            pack: 'https://huggingface.co/jesdga/Mistral-5-Nano-Basalt',
            packs: ['Mistral-5-Nano-Preview-MXFP4.basalt'],
            guide: 'mistral5.md',
          },
        ]);
      }
      if (url.includes('Mistral-5-Nano-Basalt')) {
        return jsonResponse({ siblings: [{ rfilename: 'Mistral-5-Nano-Preview-MXFP4.basalt', size: 59214119810 }] });
      }
      return new Response('', { status: 404 });
    });
    const out = await handler('models:catalog')();
    const mistral = out.find((m: any) => m.id === 'mistral-5-nano');
    expect(mistral).toBeDefined();
    expect(mistral.vision).toBe(true);
    expect(mistral.moe).toBe(true);
    expect(mistral.context).toBe('1M');
    expect(mistral.packsLive).toHaveLength(1);
    expect(mistral.packsLive[0].label).toBe('59.2 GB');
    expect(mistral.packsLive[0].recommended).toBe(true);
  });
});

describe('models:downloaded', () => {
  it('lists finished and partial files, strips .part, ignores everything else', () => {
    fm.readdirSync.mockReturnValue(['A.basalt', 'B.basalt.part', 'notes.txt', 'C.basalt.part'] as never);
    fm.statSync.mockReturnValue({ size: 42 } as never);
    const files = handler('models:downloaded')();
    expect(files).toEqual([
      { name: 'A.basalt', size: 42, partial: false, percent: 100 },
      { name: 'B.basalt', size: 42, partial: true, percent: 0 },
      { name: 'C.basalt', size: 42, partial: true, percent: 0 },
    ]);
  });

  it('returns an empty list when the directory is unreadable', () => {
    fm.readdirSync.mockImplementation(() => {
      throw new Error('ENOENT');
    });
    expect(handler('models:downloaded')()).toEqual([]);
  });
});

describe('models:download', () => {
  it('builds the HF resolve URL with an encoded file name', async () => {
    dm.mockResolvedValue(undefined);
    fm.existsSync.mockReturnValue(false);
    const file = 'My Model (final).basalt';
    const destDir = path.resolve(path.sep, 'm');

    const res = await handler('models:download')({}, { repo: 'some/repo', file, destDir });
    expect(res).toEqual({ id: file });
    await flush();

    expect(dm).toHaveBeenCalledTimes(1);
    const [url, dest] = dm.mock.calls[0];
    expect(url).toBe(`https://huggingface.co/some/repo/resolve/main/${encodeURIComponent(file)}`);
    expect(dest).toBe(path.join(destDir, file));
  });

  it('defaults destDir to the configured models dir', async () => {
    dm.mockResolvedValue(undefined);
    fm.existsSync.mockReturnValue(false);
    await handler('models:download')({}, { repo: 'r', file: 'X.basalt' });
    await flush();
    expect(dm.mock.calls[0][1]).toBe(path.join(path.resolve(path.sep, 'models'), 'X.basalt'));
  });

  it('refuses to start the same file twice', async () => {
    dm.mockReturnValue(new Promise(() => {}) as never); // never settles -> stays "active"
    fm.existsSync.mockReturnValue(false);
    await handler('models:download')({}, { repo: 'r', file: 'Dup.basalt' });
    await expect(handler('models:download')({}, { repo: 'r', file: 'Dup.basalt' })).rejects.toThrow(
      'This file is already downloading',
    );
  });

  it('refuses when the file is already on disk', async () => {
    fm.existsSync.mockReturnValue(true);
    await expect(handler('models:download')({}, { repo: 'r', file: 'Here.basalt' })).rejects.toThrow(
      'This file has already been downloaded',
    );
    expect(dm).not.toHaveBeenCalled();
  });

  it('refuses a file name that escapes the destination dir', async () => {
    fm.existsSync.mockReturnValue(false);
    await expect(
      handler('models:download')({}, { repo: 'r', file: path.join('..', 'evil.basalt') }),
    ).rejects.toThrow(/escapes the destination folder/);
    expect(dm).not.toHaveBeenCalled();
  });

  it('refuses an absolute file path outside the destination dir', async () => {
    fm.existsSync.mockReturnValue(false);
    await expect(
      handler('models:download')({}, { repo: 'r', file: path.join(path.sep, 'elsewhere', 'evil.basalt') }),
    ).rejects.toThrow(/escapes the destination folder/);
    expect(dm).not.toHaveBeenCalled();
  });

  it('allows a nested file name inside the destination dir', async () => {
    dm.mockResolvedValue(undefined);
    fm.existsSync.mockReturnValue(false);
    const nested = path.join('sub', 'X.basalt');
    const res = await handler('models:download')({}, { repo: 'r', file: nested });
    expect(res).toEqual({ id: nested });
    await flush();
    expect(dm).toHaveBeenCalledTimes(1);
    expect(dm.mock.calls[0][1]).toBe(path.join(path.resolve(path.sep, 'models'), 'sub', 'X.basalt'));
  });

  it('fails early when there is not enough disk space (size + 200 MB margin)', async () => {
    fm.existsSync.mockReturnValue(false);
    fm.statfsSync.mockReturnValue({ bavail: 100, bsize: 1e6 } as never); // 100 MB free
    await expect(
      handler('models:download')({}, { repo: 'r', file: 'Big.basalt', size: 20e9 }),
    ).rejects.toThrow(/Not enough free disk space.*20\.0 GB.*0\.1 GB/s);
    expect(dm).not.toHaveBeenCalled();
  });

  it('cancelling an active download aborts its signal', async () => {
    dm.mockReturnValue(new Promise(() => {}) as never);
    fm.existsSync.mockReturnValue(false);
    await handler('models:download')({}, { repo: 'r', file: 'Cancel-me.basalt' });
    const signal = dm.mock.calls[0][3] as AbortSignal;
    expect(signal.aborted).toBe(false);
    expect(handler('models:cancel-download')({}, 'Cancel-me.basalt')).toBe(true);
    expect(signal.aborted).toBe(true);
  });
});

describe('models:delete', () => {
  it('removes the file and its .part sibling inside the models dir', () => {
    const modelsDir = path.join(path.sep, 'models');
    sm.mockReturnValue({ modelsDir, port: 8080, language: 'en' } as AppSettings);
    const target = path.join(modelsDir, 'Gone.basalt');
    fm.existsSync.mockReturnValue(true);
    expect(handler('models:delete')({}, { path: target })).toBe(true);
    expect(fm.rmSync).toHaveBeenCalledWith(path.resolve(target), { force: true });
    expect(fm.rmSync).toHaveBeenCalledWith(path.resolve(target) + '.part', { force: true });
  });

  it('refuses to delete outside the models dir', () => {
    const modelsDir = path.join(path.sep, 'models');
    sm.mockReturnValue({ modelsDir, port: 8080, language: 'en' } as AppSettings);
    const outside = path.join(path.sep, 'elsewhere', 'x.basalt');
    expect(() => handler('models:delete')({}, { path: outside })).toThrow(
      'Deleting outside the models folder is not allowed',
    );
    expect(fm.rmSync).not.toHaveBeenCalled();
  });
});