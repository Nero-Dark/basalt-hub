import { ipcMain, type BrowserWindow } from 'electron';
import { loadSettings, engineAuthHeaders } from './store';
import { appendHistory, readHistory, clearHistory, type BenchHistoryEntry } from './bench-history';
import { getEngineStatus } from './engine';
import { ssePayloads, reasoningText, type SseDelta } from './http';
import { emit } from './emit';
import { tMain } from './i18n';

export interface BenchResult {
  ok: boolean;
  /** average decode speed across the runs, in tokens per second */
  tokPerSec?: number;
  /** average milliseconds from request start to the first generated token */
  firstTokenMs?: number;
  /** tokens generated per run (the workload always hits the max_tokens cap) */
  tokens?: number;
  /** how many measurement runs completed */
  runs?: number;
  /** actual test duration in seconds */
  durationSec?: number;
  /** GPU name reported by the engine, when available */
  gpuName?: string;
  /** engine version that produced this result (leaderboard shares it) */
  engineVersion?: string;
  /** GPU temperature samples over the test, in °C */
  gpuTempMin?: number;
  gpuTempAvg?: number;
  gpuTempMax?: number;
  /** peak GPU power draw in watts, when reported */
  gpuPowerMax?: number;
  /** how many metric samples reported active throttling */
  throttleSamples?: number;
  /** true when the user stopped the test early */
  cancelled?: boolean;
  error?: string;
}

export interface BenchProgress {
  elapsedMs: number;
  runsDone: number;
  lastTokPerSec?: number;
  gpuTemp?: number;
  gpuUtil?: number;
}

// Fixed workload: open-ended long-form writing at temperature 0 always runs
// past max_tokens, so every run measures a full 512-token window. Diverse
// prose (rather than repeating one sentence) keeps speculative-decoding
// acceptance realistic — the numbers stay comparable to real chat instead of
// inflating on highly predictable text.
const PROMPT =
  'Write a very long, detailed essay about the complete history of computing, from the abacus to modern AI accelerators. Be exhaustive; do not stop or summarize early.';
const MAX_TOKENS = 512;
/** default test duration when the caller does not pick one */
const DEFAULT_DURATION_SEC = 120;
const MIN_DURATION_SEC = 5;
const MAX_DURATION_SEC = 3600;
/** safety net so a wedged engine cannot leave the button spinning forever */
const FETCH_TIMEOUT_MS = 60000;
/** how often GPU metrics are polled during the test */
const METRICS_POLL_MS = 2000;

let benchRunning = false;
let benchAbort = false;
let benchAbortCtrl: AbortController | null = null;
/**
 * The main process owns the benchmark state: the Server tab is unmounted
 * whenever the user switches pages, so the UI re-attaches to whatever is
 * here instead of losing the running test or its result.
 */
let lastProgress: BenchProgress | null = null;
let lastResult: BenchResult | null = null;

export interface BenchStatus {
  running: boolean;
  progress: BenchProgress | null;
  result: BenchResult | null;
}

/** Snapshot for the UI: is a test running, its latest progress, and the last finished result. */
export function getBenchStatus(): BenchStatus {
  return { running: benchRunning, progress: lastProgress, result: lastResult };
}

/** Stop a running benchmark; the in-flight run is aborted and partial results are kept. */
export function cancelBenchmark(): void {
  benchAbort = true;
  benchAbortCtrl?.abort();
}

/** Visible text of a stream chunk: answer content plus reasoning, if the model thinks. */
function chunkText(delta: SseDelta | undefined): string {
  if (!delta) return '';
  const content = typeof delta.content === 'string' ? delta.content : '';
  const reasoning = reasoningText(delta);
  return reasoning ? content + reasoning : content;
}

/** Untrusted JSON arrives as unknown: read nested fields without blind casts. */
function asObject(v: unknown): Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

export function registerBenchIpc(getWin: () => BrowserWindow | null) {
  ipcMain.handle('bench:run', async (_e, durationSec?: number): Promise<BenchResult> => {
    if (benchRunning) return { ok: false, error: tMain('bench.busy') };
    const result = await runBenchmark(getWin, durationSec);
    // tell any mounted UI the test is over even if it missed the invoke reply
    emit(getWin, 'bench:done', result);
    return result;
  });
  ipcMain.handle('bench:cancel', () => {
    cancelBenchmark();
    return true;
  });
  ipcMain.handle('bench:status', () => getBenchStatus());
  // persistent run history (bench-history.json): recent runs + clear
  ipcMain.handle('bench:history', (): BenchHistoryEntry[] => readHistory());
  ipcMain.handle('bench:clearHistory', () => {
    clearHistory();
    return true;
  });
}

interface GpuSample {
  temp?: number;
  util?: number;
  power?: number;
  throttled?: boolean;
  name?: string;
}

/**
 * One /metrics poll: GPU temperature, utilization, power draw and throttle state.
 * Engine 0.8.0 protects /metrics with the API key — always send the headers.
 */
async function sampleGpu(base: string): Promise<GpuSample | null> {
  try {
    const res = await fetch(`${base}/metrics`, {
      headers: engineAuthHeaders(),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const j: unknown = await res.json();
    const root = asObject(j);
    const g = asObject(asArray(asObject(root.hardware).gpus)[0]);
    const name = asObject(asArray(asObject(root.hardware_static).gpus)[0]).name;
    return {
      temp: typeof g.temp === 'number' ? g.temp : undefined,
      util: typeof g.util === 'number' ? g.util : undefined,
      power: typeof g.power === 'number' ? g.power : undefined,
      throttled: typeof g.throttle === 'string' && g.throttle !== '',
      name: typeof name === 'string' ? name : undefined,
    };
  } catch {
    return null;
  }
}

interface RunMetrics {
  firstTokenMs: number;
  tokPerSec: number;
  tokens: number;
}

/**
 * One streamed completion against the engine. Resolves with timing metrics;
 * if the stream breaks after the first token the partial measurement is kept
 * (a broken run still tells us something). Throws when nothing could be
 * measured; an external abort surfaces as an AbortError.
 */
async function measureOnce(base: string, alias: string, signal: AbortSignal): Promise<RunMetrics> {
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
      signal: AbortSignal.any([AbortSignal.timeout(FETCH_TIMEOUT_MS), signal]),
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError' && signal.aborted) throw err; // user cancel
    throw new Error(tMain('bench.engineDown'));
  }

  // parse the SSE stream and time the chunks (a non-2xx reply throws from the
  // parser with "HTTP <status>: <body excerpt>")
  let firstTokenAt = -1;
  let lastTokenAt = -1;
  let chunkCount = 0;
  let usageTokens: number | undefined;
  try {
    for await (const json of ssePayloads(res)) {
      if (chunkText(json.choices?.[0]?.delta)) {
        const now = performance.now();
        if (firstTokenAt < 0) firstTokenAt = now;
        lastTokenAt = now;
        chunkCount++;
      }
      // the final chunk may carry the engine's own token count — prefer it
      const ct = json.usage?.completion_tokens;
      if (typeof ct === 'number' && ct > 0) usageTokens = ct;
    }
  } catch (err) {
    // stream broke mid-way (timeout, engine died, cancel) — keep what we measured
    if (firstTokenAt < 0) {
      const name = (err as Error).name;
      if (name === 'AbortError' && signal.aborted) throw err; // user cancel
      if (name === 'TimeoutError') throw new Error(tMain('bench.engineDown'));
      throw new Error(String(err instanceof Error ? err.message : err));
    }
  }

  if (firstTokenAt < 0) throw new Error(tMain('bench.noTokens'));

  const tokens = usageTokens ?? chunkCount;
  const genSec = Math.max((lastTokenAt - firstTokenAt) / 1000, 0.001);
  return { firstTokenMs: firstTokenAt - t0, tokPerSec: tokens / genSec, tokens };
}

/**
 * Run a benchmark and remember its outcome for the UI (see getBenchStatus):
 * progress resets when a test starts, the finished result replaces the old one.
 */
export async function runBenchmark(
  getWin: () => BrowserWindow | null,
  durationSec?: number,
): Promise<BenchResult> {
  benchAbort = false;
  benchRunning = true;
  lastProgress = null;
  lastResult = null;
  try {
    const result = await measureSoak(getWin, durationSec);
    lastResult = result;
    // remember finished runs for the "recent runs" list; cancelled or failed
    // runs are not history (a cancel says nothing about machine speed)
    if (result.ok && !result.cancelled && typeof result.tokPerSec === 'number') {
      appendHistory({
        at: new Date().toISOString(),
        model: loadSettings().activatedModels[0]?.alias ?? '',
        gpuName: result.gpuName,
        engineVersion: result.engineVersion,
        tokPerSec: result.tokPerSec,
        firstTokenMs: result.firstTokenMs,
        durationSec: result.durationSec,
      });
    }
    return result;
  } finally {
    benchRunning = false;
    benchAbortCtrl = null;
  }
}

/**
 * Measure the local engine under sustained load: runs the same fixed workload
 * back-to-back until the duration budget is spent, polling GPU metrics the
 * whole time, then averages everything. Self-contained — no server internals.
 */
async function measureSoak(
  getWin: () => BrowserWindow | null,
  durationSec?: number,
): Promise<BenchResult> {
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

  const dur = Math.min(MAX_DURATION_SEC, Math.max(MIN_DURATION_SEC, Math.round(durationSec ?? DEFAULT_DURATION_SEC)));
  const durationMs = dur * 1000;
  const t0 = Date.now();

  const runs: RunMetrics[] = [];
  const gpuSamples: GpuSample[] = [];
  let gpuName: string | undefined;
  let lastTokPerSec: number | undefined;

  const ctrl = new AbortController();
  benchAbortCtrl = ctrl;

  const collectGpu = async () => {
    const g = await sampleGpu(base);
    if (g) {
      gpuSamples.push(g);
      if (!gpuName && g.name) gpuName = g.name;
    }
  };
  const emitProgress = () => {
    const last = gpuSamples[gpuSamples.length - 1];
    const p: BenchProgress = {
      elapsedMs: Date.now() - t0,
      runsDone: runs.length,
      lastTokPerSec,
      gpuTemp: last?.temp,
      gpuUtil: last?.util,
    };
    lastProgress = p;
    emit(getWin, 'bench:progress', p);
  };

  // baseline sample before the load starts, then poll while the test runs
  await collectGpu();
  const pollTimer = setInterval(() => {
    void collectGpu().then(emitProgress);
  }, METRICS_POLL_MS);

  try {
    while (!benchAbort && Date.now() - t0 < durationMs) {
      const m = await measureOnce(base, model.alias, ctrl.signal);
      runs.push(m);
      lastTokPerSec = m.tokPerSec;
      emitProgress();
    }
  } catch (err) {
    // a real failure with nothing completed is surfaced; a cancel or a partial
    // failure after good runs falls through and reports what was measured
    if (!benchAbort && runs.length === 0) {
      clearInterval(pollTimer);
      return { ok: false, error: (err as Error).message };
    }
  } finally {
    clearInterval(pollTimer);
    benchAbortCtrl = null;
  }

  const elapsedSec = Math.max(1, Math.round((Date.now() - t0) / 1000));
  if (runs.length === 0) {
    // cancelled before a single run finished (or the very first one failed)
    if (benchAbort) return { ok: false, cancelled: true, durationSec: elapsedSec };
    return { ok: false, error: tMain('bench.noTokens') };
  }

  // the engine version that produced these numbers (best effort — a status
  // probe failure must not fail the bench)
  const engineVersion = (await getEngineStatus().catch(() => null))?.version ?? undefined;

  const temps = gpuSamples.map((g) => g.temp).filter((v): v is number => typeof v === 'number');
  const powers = gpuSamples.map((g) => g.power).filter((v): v is number => typeof v === 'number');
  const avgNum = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : undefined);
  const runAvg = (pick: (r: RunMetrics) => number) => runs.reduce((a, r) => a + pick(r), 0) / runs.length;

  return {
    ok: true,
    tokPerSec: Math.round(runAvg((r) => r.tokPerSec) * 10) / 10,
    firstTokenMs: Math.round(runAvg((r) => r.firstTokenMs)),
    tokens: Math.round(runAvg((r) => r.tokens)),
    runs: runs.length,
    durationSec: elapsedSec,
    gpuName,
    engineVersion,
    gpuTempMin: temps.length ? Math.round(Math.min(...temps)) : undefined,
    gpuTempAvg: temps.length ? Math.round(avgNum(temps) as number) : undefined,
    gpuTempMax: temps.length ? Math.round(Math.max(...temps)) : undefined,
    gpuPowerMax: powers.length ? Math.round(Math.max(...powers)) : undefined,
    throttleSamples: gpuSamples.filter((g) => g.throttled).length,
    cancelled: benchAbort || undefined,
  };
}