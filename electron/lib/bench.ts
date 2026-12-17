import { ipcMain, type BrowserWindow } from 'electron';
import { loadSettings, engineAuthHeaders } from './store';
import { tMain } from './i18n';

export interface BenchResult {
  ok: boolean;
  /** generation speed in tokens per second (first token → last token) */
  tokPerSec?: number;
  /** milliseconds from request start to the first generated token */
  firstTokenMs?: number;
  /** generated tokens reported by the engine, or counted from the stream */
  tokens?: number;
  error?: string;
}

// fixed prompt: temperature 0 + counting gives the same workload on every run
const PROMPT = 'Count from 1 to 50, writing each number on its own line. Nothing else.';
const MAX_TOKENS = 96;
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

/**
 * Measure the local engine: time to first token and generation speed.
 * Sends one short streamed completion to the first activated model and
 * times the SSE chunks. Self-contained — no server-process internals.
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

  const t0 = performance.now();
  let res: Response;
  try {
    res = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...engineAuthHeaders() },
      body: JSON.stringify({
        model: model.alias,
        messages: [{ role: 'user', content: PROMPT }],
        stream: true,
        max_tokens: MAX_TOKENS,
        temperature: 0,
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, error: tMain('bench.engineDown') };
  }
  if (!res.ok || !res.body) {
    let detail = `HTTP ${res.status}`;
    try {
      const t = await res.text();
      detail += ': ' + t.slice(0, 200);
    } catch {
      /* ignore */
    }
    return { ok: false, error: detail };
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
      if (name === 'TimeoutError' || name === 'AbortError') return { ok: false, error: tMain('bench.engineDown') };
      return { ok: false, error: String(err instanceof Error ? err.message : err) };
    }
  }

  if (firstTokenAt < 0) return { ok: false, error: tMain('bench.noTokens') };

  const tokens = usageTokens ?? chunkCount;
  const genSec = Math.max((lastTokenAt - firstTokenAt) / 1000, 0.001);
  return {
    ok: true,
    tokPerSec: Math.round((tokens / genSec) * 10) / 10,
    firstTokenMs: Math.round(firstTokenAt - t0),
    tokens,
  };
}
