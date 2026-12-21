import fs from 'node:fs';
import path from 'node:path';

export interface DownloadProgress {
  received: number; // total bytes on disk (including resumed prefix)
  total: number; // total file size, -1 if unknown
  speed: number; // bytes per second
}

export class AbortError extends Error {
  constructor() {
    super('aborted');
    this.name = 'AbortError';
  }
}

/**
 * Run `body` with one rule: whatever fails while the signal is aborted is an
 * AbortError of ours. undici rejects fetch/body reads with a DOMException
 * ("AbortError") instead, and callers distinguish a user cancel from a real
 * failure with `instanceof AbortError` — so the foreign error is normalized
 * here. Errors raised while the signal is untouched pass through unchanged.
 */
async function withAbortNormalization<T>(signal: AbortSignal | undefined, body: () => Promise<T>): Promise<T> {
  try {
    return await body();
  } catch (err) {
    if (signal?.aborted) throw new AbortError();
    throw err;
  }
}

/**
 * Download a file with progress reporting and resume support (.part file + Range header).
 * If the server does not support ranges, the .part file is discarded and the download restarts.
 */
export async function downloadFile(
  url: string,
  dest: string,
  onProgress: (p: DownloadProgress) => void,
  signal?: AbortSignal,
): Promise<void> {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const partPath = dest + '.part';

  let startBytes = 0;
  try {
    startBytes = fs.statSync(partPath).size;
  } catch {
    startBytes = 0;
  }

  const doFetch = (range?: number) =>
    fetch(url, {
      signal,
      redirect: 'follow',
      headers: range && range > 0 ? { Range: `bytes=${range}-` } : undefined,
    });

  let res = await withAbortNormalization(signal, () => doFetch(startBytes > 0 ? startBytes : undefined));

  // Restart from scratch when the partial file is unusable: the server rejects
  // the range (416/403), or answers 200 to a ranged request — a 200 means the
  // range was ignored and the full body is coming, so appending would duplicate
  // the prefix and corrupt the file.
  if (startBytes > 0 && (res.status === 416 || res.status === 403 || res.status === 200)) {
    fs.rmSync(partPath, { force: true });
    startBytes = 0;
    res = await withAbortNormalization(signal, () => doFetch(undefined));
  }

  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} for ${url}`);

  let total = -1;
  const cr = res.headers.get('content-range');
  if (cr) {
    const m = cr.match(/\/(\d+)\s*$/);
    if (m) total = parseInt(m[1], 10);
  }
  if (total < 0) {
    const cl = res.headers.get('content-length');
    if (cl) total = parseInt(cl, 10) + (startBytes > 0 && res.status === 206 ? startBytes : 0);
  }

  let received = startBytes;
  let last = Date.now();
  let lastBytes = startBytes;

  const reader = res.body.getReader();
  const fd = await fs.promises.open(partPath, startBytes > 0 ? 'a' : 'w');
  try {
    await withAbortNormalization(signal, async () => {
      for (;;) {
        if (signal?.aborted) throw new AbortError();
        const { done, value } = await reader.read();
        if (done) break;
        await fd.write(value);
        received += value.byteLength;
        const now = Date.now();
        if (now - last >= 400) {
          const speed = ((received - lastBytes) * 1000) / (now - last);
          onProgress({ received, total, speed });
          last = now;
          lastBytes = received;
        }
      }
    });
  } finally {
    await fd.close();
  }

  onProgress({ received, total, speed: 0 });
  fs.renameSync(partPath, dest);
}

/**
 * Download a small file (release manifests, signature sidecars) in one fresh
 * pass: no .part/resume machinery. The resume logic is for big archives where
 * a restart is expensive; for tiny files it is only a liability — a leftover
 * .part from an interrupted earlier run in the shared temp dir would splice
 * stale bytes into the new download and corrupt a file that is about to be
 * cryptographically verified.
 */
export async function downloadFresh(url: string, dest: string, signal?: AbortSignal): Promise<void> {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const res = await withAbortNormalization(signal, () => fetch(url, { signal, redirect: 'follow' }));
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await withAbortNormalization(signal, () => res.arrayBuffer()));
  fs.writeFileSync(dest, buf);
}

/** One parsed SSE payload: the delta shape the engine's /v1/chat/completions emits. */
export interface SseDelta {
  content?: unknown;
  reasoning_content?: unknown;
  reasoning?: unknown;
}

export interface SseChunk {
  choices?: { delta?: SseDelta }[];
  usage?: Record<string, unknown>;
}

/**
 * Iterate the JSON payloads of an SSE stream: `data:` lines only, `[DONE]`
 * and malformed (partial) JSON skipped — the line splitting is byte-safe
 * across chunk boundaries. Throws when the response is not ok or has no
 * body; the error carries the status plus the first `maxExcerpt` chars of
 * the body, when readable.
 */
export async function* ssePayloads(res: Response, maxExcerpt = 200): AsyncGenerator<SseChunk> {
  if (!res.ok || !res.body) {
    let detail = `HTTP ${res.status}`;
    try {
      const t = await res.text();
      detail += ': ' + t.slice(0, maxExcerpt);
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      try {
        yield JSON.parse(data) as SseChunk;
      } catch {
        /* partial json */
      }
    }
  }
}

/**
 * Reasoning text of a stream delta: a plain string, or an object carrying
 * `.content`. `reasoning_content` wins over `reasoning`. null when the delta
 * carries no reasoning — shared by the chat stream and the benchmark so both
 * read the engine's thinking output the same way.
 */
export function reasoningText(delta: SseDelta | undefined): string | null {
  if (!delta) return null;
  const r = delta.reasoning_content ?? delta.reasoning;
  if (typeof r === 'string') return r;
  if (r !== null && typeof r === 'object' && typeof (r as { content?: unknown }).content === 'string')
    return (r as { content: string }).content;
  return null;
}
