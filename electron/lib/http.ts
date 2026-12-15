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

  let res = await doFetch(startBytes > 0 ? startBytes : undefined);

  // If the server rejects the range (416) or the partial file is invalid, restart from scratch.
  if (startBytes > 0 && (res.status === 416 || res.status === 403)) {
    fs.rmSync(partPath, { force: true });
    startBytes = 0;
    res = await doFetch(undefined);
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
  } finally {
    await fd.close();
  }

  onProgress({ received, total, speed: 0 });
  fs.renameSync(partPath, dest);
}

export function formatBytes(n: number): string {
  if (n < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  return `${formatBytes(bytesPerSec)}/с`;
}
