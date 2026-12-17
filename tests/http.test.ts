import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';

vi.mock('node:fs', () => {
  const fsMock = {
    mkdirSync: vi.fn(),
    statSync: vi.fn(),
    rmSync: vi.fn(),
    renameSync: vi.fn(),
    promises: { open: vi.fn() },
  };
  return { __esModule: true, default: fsMock, ...fsMock };
});

import { downloadFile, formatBytes, formatSpeed, AbortError } from '../electron/lib/http';

const fm = vi.mocked(fs);
// the factory above makes this a vi.fn, but the real fs types hide that
const openMock = fs.promises.open as unknown as ReturnType<typeof vi.fn>;

/** A Response whose body streams the given chunks (as separate reads). */
function streamResponse(chunks: string[], init: ResponseInit = {}): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
  return new Response(body, init);
}

let fetchMock: ReturnType<typeof vi.fn>;
const fd = { write: vi.fn(), close: vi.fn() };

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  fm.mkdirSync.mockReset();
  fm.statSync.mockReset();
  fm.rmSync.mockReset();
  fm.renameSync.mockReset();
  openMock.mockReset();
  // default: no .part file on disk
  fm.statSync.mockImplementation(() => {
    throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  });
  fd.write.mockClear();
  fd.close.mockClear();
  fd.write.mockResolvedValue(undefined);
  fd.close.mockResolvedValue(undefined);
  openMock.mockResolvedValue(fd);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('formatBytes / formatSpeed', () => {
  it('renders unknown sizes as an em dash', () => {
    expect(formatBytes(-1)).toBe('—');
  });

  it('scales through binary units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(999)).toBe('999 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(Math.round(1.5 * 1024 ** 2))).toBe('1.5 MB');
    expect(formatBytes(2 * 1024 ** 4)).toBe('2.0 TB');
  });

  it('drops the decimal for values >= 100', () => {
    expect(formatBytes(Math.round(150 * 1024 ** 2))).toBe('150 MB');
  });

  it('formatSpeed appends the per-second suffix', () => {
    expect(formatSpeed(1024)).toBe('1.0 KB/с');
    expect(formatSpeed(-1)).toBe('—/с');
  });
});

describe('downloadFile', () => {
  const dest = path.join('models', 'Model.basalt');
  const partPath = dest + '.part';
  const url = 'https://example.com/file';
  const onProgress = vi.fn();

  it('fresh download: no Range header, writes chunks, reports final progress, renames .part', async () => {
    fetchMock.mockResolvedValue(streamResponse(['hello ', 'world'], { headers: { 'content-length': '11' } }));

    await downloadFile(url, dest, onProgress);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(url);
    expect(fetchMock.mock.calls[0][1].headers).toBeUndefined();
    expect(fm.mkdirSync).toHaveBeenCalledWith(path.dirname(dest), { recursive: true });
    expect(openMock).toHaveBeenCalledWith(partPath, 'w');
    expect(fd.write).toHaveBeenCalledTimes(2);
    expect(fd.close).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenLastCalledWith({ received: 11, total: 11, speed: 0 });
    expect(fm.renameSync).toHaveBeenCalledWith(partPath, dest);
  });

  it('resume: sends Range from .part size, appends to the .part file, total from content-range', async () => {
    fm.statSync.mockReturnValue({ size: 5 } as never);
    fetchMock.mockResolvedValue(streamResponse(['0123456789'], { status: 206, headers: { 'content-range': 'bytes 5-14/15' } }));

    await downloadFile(url, dest, onProgress);

    expect(fetchMock.mock.calls[0][1].headers).toEqual({ Range: 'bytes=5-' });
    expect(openMock).toHaveBeenCalledWith(partPath, 'a');
    expect(onProgress).toHaveBeenLastCalledWith({ received: 15, total: 15, speed: 0 });
    expect(fm.renameSync).toHaveBeenCalledWith(partPath, dest);
  });

  it('416 from the server: discards the .part file and restarts from scratch', async () => {
    fm.statSync.mockReturnValue({ size: 5 } as never);
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 416 }))
      .mockResolvedValueOnce(streamResponse(['abc'], { headers: { 'content-length': '3' } }));

    await downloadFile(url, dest, onProgress);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ Range: 'bytes=5-' });
    expect(fetchMock.mock.calls[1][1].headers).toBeUndefined();
    expect(fm.rmSync).toHaveBeenCalledWith(partPath, { force: true });
    expect(openMock).toHaveBeenCalledWith(partPath, 'w');
    expect(onProgress).toHaveBeenLastCalledWith({ received: 3, total: 3, speed: 0 });
  });

  it('403 is treated like 416 (invalid partial file)', async () => {
    fm.statSync.mockReturnValue({ size: 5 } as never);
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(streamResponse(['xyz'], { headers: { 'content-length': '3' } }));

    await downloadFile(url, dest, onProgress);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fm.rmSync).toHaveBeenCalledWith(partPath, { force: true });
  });

  it('206 without content-range: total = content-length + resumed prefix', async () => {
    fm.statSync.mockReturnValue({ size: 5 } as never);
    fetchMock.mockResolvedValue(streamResponse(['xxxxx'], { status: 206, headers: { 'content-length': '10' } }));

    await downloadFile(url, dest, onProgress);

    expect(onProgress).toHaveBeenLastCalledWith({ received: 10, total: 15, speed: 0 });
  });

  it('unknown total stays -1 when neither header is present', async () => {
    fetchMock.mockResolvedValue(streamResponse(['abc']));

    await downloadFile(url, dest, onProgress);

    expect(onProgress).toHaveBeenLastCalledWith({ received: 3, total: -1, speed: 0 });
  });

  it('aborted signal throws AbortError before reading and never renames', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    fetchMock.mockResolvedValue(streamResponse(['abc']));

    await expect(downloadFile(url, dest, onProgress, ctrl.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fd.close).toHaveBeenCalled();
    expect(fm.renameSync).not.toHaveBeenCalled();
  });

  it('AbortError carries the right name', () => {
    const e = new AbortError();
    expect(e.name).toBe('AbortError');
    expect(e.message).toBe('aborted');
  });

  it('non-2xx response throws with the status', async () => {
    fetchMock.mockResolvedValue(new Response('boom', { status: 500 }));
    await expect(downloadFile(url, dest, onProgress)).rejects.toThrow('HTTP 500 for ' + url);
  });

  it('ok response without a body throws', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    await expect(downloadFile(url, dest, onProgress)).rejects.toThrow('HTTP 200 for ' + url);
  });
});