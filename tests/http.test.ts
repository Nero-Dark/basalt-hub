import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';

vi.mock('node:fs', () => {
  const fsMock = {
    mkdirSync: vi.fn(),
    statSync: vi.fn(),
    rmSync: vi.fn(),
    renameSync: vi.fn(),
    writeFileSync: vi.fn(),
    promises: { open: vi.fn() },
  };
  return { __esModule: true, default: fsMock, ...fsMock };
});

import { downloadFile, downloadFresh, AbortError, ssePayloads, reasoningText, type SseChunk } from '../electron/lib/http';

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
  fm.writeFileSync.mockReset();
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

  it('200 in answer to a ranged request: the range was ignored — restart from scratch instead of appending', async () => {
    fm.statSync.mockReturnValue({ size: 5 } as never);
    fetchMock
      .mockResolvedValueOnce(streamResponse(['0123456789'], { headers: { 'content-length': '10' } }))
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

  it('normalizes a foreign stream abort (undici DOMException) into our AbortError', async () => {
    const ctrl = new AbortController();
    const enc = new TextEncoder();
    let first = true;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (first) {
          first = false;
          c.enqueue(enc.encode('abc'));
          return;
        }
        // the user cancels while the next read is pending: undici errors the
        // stream with a DOMException, not with our class
        ctrl.abort();
        c.error(new DOMException('This operation was aborted', 'AbortError'));
      },
    });
    fetchMock.mockResolvedValue(new Response(body));

    await expect(downloadFile(url, dest, onProgress, ctrl.signal)).rejects.toBeInstanceOf(AbortError);
    expect(fm.renameSync).not.toHaveBeenCalled();
  });

  it('passes errors through unchanged when the signal was not aborted', async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        c.error(new Error('disk on fire'));
      },
    });
    fetchMock.mockResolvedValue(new Response(body));

    await expect(downloadFile(url, dest, onProgress)).rejects.toThrow('disk on fire');
  });
});

describe('downloadFresh', () => {
  const dest = path.join('tmp', 'release.json.minisig');
  const url = 'https://example.com/release.json.minisig';

  it('writes the whole body in one pass — no .part, no resume, no rename', async () => {
    fetchMock.mockResolvedValue(new Response('sig-bytes'));

    await downloadFresh(url, dest);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].headers).toBeUndefined();
    expect(fm.mkdirSync).toHaveBeenCalledWith(path.dirname(dest), { recursive: true });
    expect(fm.writeFileSync).toHaveBeenCalledTimes(1);
    expect(fm.writeFileSync.mock.calls[0][0]).toBe(dest);
    expect((fm.writeFileSync.mock.calls[0][1] as Buffer).toString()).toBe('sig-bytes');
    expect(fm.renameSync).not.toHaveBeenCalled();
  });

  it('throws on a non-2xx response and never writes the file', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));

    await expect(downloadFresh(url, dest)).rejects.toThrow('HTTP 404 for ' + url);
    expect(fm.writeFileSync).not.toHaveBeenCalled();
  });
});

describe('ssePayloads', () => {
  async function collect(res: Response, maxExcerpt?: number): Promise<SseChunk[]> {
    const out: SseChunk[] = [];
    for await (const chunk of ssePayloads(res, maxExcerpt)) out.push(chunk);
    return out;
  }

  it('yields parsed data: payloads, skips comments, non-data lines, [DONE] and broken JSON', async () => {
    const res = streamResponse([
      ': keep-alive\n\n',
      'event: ping\ndata-ish: {"x":1}\n\n',
      'data: {broken json\n\n',
      'data: {"choices":[{"delta":{"content":"ok"}}]}\n\n',
      'data: [DONE]\n\n',
    ]);
    expect(await collect(res)).toEqual([{ choices: [{ delta: { content: 'ok' } }] }]);
  });

  it('reassembles lines and JSON split across chunk boundaries', async () => {
    const res = streamResponse(['data: {"choices":[{"delta":{"content":"Hel', 'lo"}}]}\n\ndata: [DO', 'NE]\n\n']);
    expect(await collect(res)).toEqual([{ choices: [{ delta: { content: 'Hello' } }] }]);
  });

  it('throws with the status and a body excerpt on a non-2xx reply', async () => {
    await expect(collect(new Response('model not loaded', { status: 500 }))).rejects.toThrow(
      'HTTP 500: model not loaded',
    );
  });

  it('caps the error excerpt at maxExcerpt chars (default 200, chat streaming passes 300)', async () => {
    const long = 'x'.repeat(300);
    await expect(collect(new Response(long, { status: 500 }))).rejects.toThrow(`HTTP 500: ${'x'.repeat(200)}`);
    await expect(collect(new Response(long, { status: 500 }), 300)).rejects.toThrow(`HTTP 500: ${long}`);
  });

  it('throws on an ok response without a body', async () => {
    await expect(collect(new Response(null, { status: 200 }))).rejects.toThrow('HTTP 200');
  });
});

describe('reasoningText', () => {
  it('reads a plain-string reasoning field', () => {
    expect(reasoningText({ reasoning_content: 'think' })).toBe('think');
    expect(reasoningText({ reasoning: 'think' })).toBe('think');
  });

  it('prefers reasoning_content over reasoning', () => {
    expect(reasoningText({ reasoning_content: 'a', reasoning: 'b' })).toBe('a');
    // null/undefined fall through to the other field
    expect(reasoningText({ reasoning_content: null, reasoning: 'b' })).toBe('b');
  });

  it('reads .content off an object reasoning', () => {
    expect(reasoningText({ reasoning: { content: 'deep' } })).toBe('deep');
    expect(reasoningText({ reasoning_content: { content: 'x' }, reasoning: 'y' })).toBe('x');
  });

  it('returns null when the delta carries no usable reasoning', () => {
    expect(reasoningText(undefined)).toBeNull();
    expect(reasoningText({ content: 'answer' })).toBeNull();
    expect(reasoningText({ reasoning: 42 })).toBeNull();
    expect(reasoningText({ reasoning: {} })).toBeNull();
  });

  it('returns an empty string as-is — callers decide whether it counts', () => {
    expect(reasoningText({ reasoning: '' })).toBe('');
  });
});