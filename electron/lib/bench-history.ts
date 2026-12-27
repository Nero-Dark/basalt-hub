import fs from 'node:fs';
import path from 'node:path';
import { getDataDir } from './store';

/**
 * Persistent benchmark history: every finished (non-cancelled) bench run is
 * appended to bench-history.json in the data dir, newest last, capped at
 * HISTORY_MAX. The Server tab shows the recent runs with the delta against
 * the run before them.
 *
 * The file is user data and can be corrupted or hand-edited: reads adopt only
 * entries whose shape matches, everything else is dropped (same defensive
 * rule as store.ts).
 */

export interface BenchHistoryEntry {
  /** ISO timestamp of the finished run */
  at: string;
  /** model alias the test ran against ('' when unknown) */
  model: string;
  gpuName?: string;
  engineVersion?: string;
  /** average decode speed, tokens per second */
  tokPerSec: number;
  firstTokenMs?: number;
  durationSec?: number;
}

/** how many entries to keep on disk (and show at most a handful in the UI) */
export const HISTORY_MAX = 20;

function historyPath(): string {
  return path.join(getDataDir(), 'bench-history.json');
}

/** Keep the newest `max` entries (the list is appended newest-last). */
export function trimHistory(entries: BenchHistoryEntry[], max: number = HISTORY_MAX): BenchHistoryEntry[] {
  return entries.length > max ? entries.slice(entries.length - max) : entries;
}

/** Defensive adoption of one entry: unknown shapes are dropped, not cast. */
function sanitizeEntry(src: unknown): BenchHistoryEntry | null {
  if (src === null || typeof src !== 'object' || Array.isArray(src)) return null;
  const e = src as Record<string, unknown>;
  if (typeof e.at !== 'string' || typeof e.model !== 'string') return null;
  if (typeof e.tokPerSec !== 'number' || !Number.isFinite(e.tokPerSec) || e.tokPerSec <= 0) return null;
  const out: BenchHistoryEntry = { at: e.at, model: e.model, tokPerSec: e.tokPerSec };
  if (typeof e.gpuName === 'string') out.gpuName = e.gpuName;
  if (typeof e.engineVersion === 'string') out.engineVersion = e.engineVersion;
  if (typeof e.firstTokenMs === 'number' && Number.isFinite(e.firstTokenMs)) out.firstTokenMs = e.firstTokenMs;
  if (typeof e.durationSec === 'number' && Number.isFinite(e.durationSec)) out.durationSec = e.durationSec;
  return out;
}

/** Read the history file; a missing or broken file is an empty history. */
export function readHistory(): BenchHistoryEntry[] {
  try {
    const raw = fs.readFileSync(historyPath(), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return trimHistory(parsed.flatMap((e) => {
      const m = sanitizeEntry(e);
      return m ? [m] : [];
    }));
  } catch {
    return [];
  }
}

/** Append one finished run, trim to the cap, persist, and return the list. */
export function appendHistory(entry: BenchHistoryEntry): BenchHistoryEntry[] {
  const entries = [...readHistory(), entry];
  const trimmed = trimHistory(entries);
  try {
    fs.mkdirSync(path.dirname(historyPath()), { recursive: true });
    fs.writeFileSync(historyPath(), JSON.stringify(trimmed, null, 2), 'utf8');
  } catch {
    /* history is best-effort: a failed write must never fail the bench */
  }
  return trimmed;
}

/** Drop the whole history file (the UI offers this next to the list). */
export function clearHistory(): void {
  try {
    fs.rmSync(historyPath(), { force: true });
  } catch {
    /* best effort */
  }
}
