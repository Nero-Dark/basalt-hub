import { ipcMain, type BrowserWindow } from 'electron';
import { loadSettings, engineAuthHeaders } from './store';
import { tMain } from './i18n';

export interface BenchResult {
  ok: boolean;
  /** average generation speed across the runs, in tokens per second */
  tokPerSec?: number;
  /** average milliseconds from request start to the first generated token */
  firstTokenMs?: number;
  /** tokens generated per run, reported by the engine or counted from the stream */
  tokens?: number;
  /** how many measurement runs completed (RUNS normally, less if some failed) */
  runs?: number;
  error?: string;
}

// Fixed workload: repeating one sentence at temperature 0 is deterministic and
// never finishes before max_tokens, so every run measures a full 512-token
// window instead of ending after a few dozen tokens.
const PROMPT =
  'Repeat the following sentence exactly 300 times, one per line: The quick brown fox jumps over the lazy dog.';
const MAX_TOKENS = 512;
/** measurement runs; the results are averaged so one noisy run cannot skew them */
const RUNS = 3;
/** safety net so a wedged engine cannot leave the button spinning forever */
const FETCH_TIMEOUT_MS = 60000;

let benchRunning = false;

export function registerBenchIpc(_getWin: () => BrowserWindow | null) {
  ipcMain.handle('bench:run', async (): Promise<BenchResult> => {
    if (benchRunning) return { ok: false, error: tMain('bench.busy') };
    benchRunning = true;
    try {
      return await runBenchmark();
    } finally {
      benchRunning = false;
    }
  });
}

/** Visible text of a stream chunk: answer content plus reasoning, if the model thinks. */
function chunkText(delta: Record<string, unknown> | undefined): string {
  if (!delta) return '';
  let s = typeof delta.content === 'string' ? delta.content : '';
  const r = delta.reasoning_content ?? delta.reasoning;
  if (typeof r === 'string') s += r;
  else if (r && typeof (r as Record<string, unknown>).content === 'string')
    s += (r as Record<string, unknown>).content as string;
  return s;
}

interface RunMetrics {
  firstTokenMs: number;
  tokPerSec: number;
  tokens: number;
}

/**
 * One streamed completion against the engine. Resolves with timing metrics;
 * if the stream breaks after the first token the partial measurement is kept
 * (a broken run still tells us something). Throws a localized Error when
 * nothing could be measured.
 */
async function measureOnce(base: string, alias: string): Promise<RunMetrics> {
  const t0 = performance.now();
  let res: Response;
  try {
    res = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...engineAuthHeaders() },
      body: JSON.stringify({
        model: alias,
        messages: [{ role: 'user', content: PROMPT }],
        stream: true,
        max_tokens: MAX_TOKENS,
        temperature: 0,
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    throw new Error(tMain('bench.engineDown'));
  }
  if (!res.ok || !res.body) {
    let detail = `HTTP ${res.status}`;
    try {
      const t = await res.text();
      detail += ': ' + t.slice(0, 200);
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }

  // parse the SSE stream and time the chunks
  let firstTokenAt = -1;
  let lastTokenAt = -1;
  let chunkCount = 0;
  let usageTokens: number | undefined;
  try {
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
          const json = JSON.parse(data);
          if (chunkText(json.choices?.[0]?.delta)) {
            const now = performance.now();
            if (firstTokenAt < 0) firstTokenAt = now;
            lastTokenAt = now;
            chunkCount++;
          }
          // the final chunk may carry the engine's own token count — prefer it
          const ct = json.usage?.completion_tokens;
          if (typeof ct === 'number' && ct > 0) usageTokens = ct;
        } catch {
          /* partial json */
        }
      }
    }
  } catch (err) {
    // stream broke mid-way (timeout, engine died) — keep whatever we measured
    if (firstTokenAt < 0) {
      const name = (err as Error).name;
      if (name === 'TimeoutError' || name === 'AbortError') throw new Error(tMain('bench.engineDown'));
      throw new Error(String(err instanceof Error ? err.message : err));
    }
  }

  if (firstTokenAt < 0) throw new Error(tMain('bench.noTokens'));

  const tokens = usageTokens ?? chunkCount;
  const genSec = Math.max((lastTokenAt - firstTokenAt) / 1000, 0.001);
  return { firstTokenMs: firstTokenAt - t0, tokPerSec: tokens / genSec, tokens };
}

/**
 * Measure the local engine: time to first token and generation speed.
 * Runs the same fixed workload RUNS times against the first activated model
 * and averages the results, so one noisy run cannot skew the picture.
 * Self-contained — no server-process internals.
 */
export async function runBenchmark(): Promise<BenchResult> {
  const s = loadSettings();
  const base = `http://127.0.0.1:${s.port}`;

  // is the engine up at all? (/health needs no auth and answers instantly)
  try {
    const h = await fetch(`${base}/health`, { signal: AbortSignal.timeout(3000) });
    if (!h.ok) return { ok: false, error: `HTTP ${h.status}` };
  } catch {
    return { ok: false, error: tMain('bench.engineDown') };
  }

  const model = s.activatedModels[0];
  if (!model) return { ok: false, error: tMain('server.noModels') };

  const runs: RunMetrics[] = [];
  try {
    for (let i = 0; i < RUNS; i++) runs.push(await measureOnce(base, model.alias));
  } catch (err) {
    // nothing completed — fail with the engine's message; a partial failure
    // after at least one good run is reported through the average instead
    if (runs.length === 0) return { ok: false, error: (err as Error).message };
  }

  const avg = (pick: (r: RunMetrics) => number) => runs.reduce((a, r) => a + pick(r), 0) / runs.length;
  return {
    ok: true,
    tokPerSec: Math.round(avg((r) => r.tokPerSec) * 10) / 10,
    firstTokenMs: Math.round(avg((r) => r.firstTokenMs)),
    tokens: Math.round(avg((r) => r.tokens)),
    runs: runs.length,
  };
}