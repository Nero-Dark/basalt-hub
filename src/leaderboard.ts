/**
 * Anonymous benchmark leaderboard for the Server tab's bench card.
 *
 * Sharing is opt-in and anonymous: the app opens a prefilled GitHub issue in
 * the public Nero-Dark/basalt-bench repository. The issue BODY is the data
 * contract — a plain `Key: value` block that carries no personal data (never
 * usernames, file paths, IPs or hostnames):
 *
 *   Model: Qwen4-35B-A3B
 *   GPU: NVIDIA GeForce RTX 5090
 *   Engine: 0.9.0           <- Basalt engine version, always sent by the app
 *   Tokens per second: 42.7
 *   Time to first token (ms): 310
 *   Hub version: 1.0.3
 *   Date: 2026-12-19
 *   Driver: 581.42          <- optional, only present when known
 *
 * Parsing rules: one field per line, `Key: value`, keys are matched
 * case-insensitively, unknown lines are ignored. `Model` and
 * `Tokens per second` are required for an issue to count as a score; every
 * other field is optional (the table shows '—' for what is missing).
 *
 * The view is a single fetch of the PUBLIC issues API (CORS-friendly, no
 * token) — cached in module memory for the page session, never polled.
 */

const LEADERBOARD_REPO = 'Nero-Dark/basalt-bench';

const NEW_ISSUE_URL = `https://github.com/${LEADERBOARD_REPO}/issues/new`;
const ISSUES_API = `https://api.github.com/repos/${LEADERBOARD_REPO}/issues?state=all&per_page=100`;

/** One parsed leaderboard score (a GitHub issue body that follows the contract). */
export interface LeaderboardRow {
  model: string;
  /** GPU name as reported by the engine; '' when the issue has no GPU line */
  gpu: string;
  tokPerSec: number;
  firstTokenMs: number | null;
  /** Basalt engine version as submitted; '' when the issue has no Engine line */
  engineVersion: string;
  hubVersion: string;
  /** ISO date (YYYY-MM-DD) as submitted; '' when the issue has no Date line */
  date: string;
}

/** Everything the share flow knows about one benchmark result. */
interface ShareInput {
  /** model alias the benchmark ran against */
  model: string;
  gpu?: string;
  /** Basalt engine version the numbers were measured on */
  engineVersion?: string;
  tokPerSec?: number;
  firstTokenMs?: number;
  /** Basalt Hub app version (window.basalt.appVersion) */
  hubVersion?: string;
  /** GPU driver version — optional, only included when the caller has it */
  driver?: string;
  /** ISO date override; defaults to today (YYYY-MM-DD) */
  date?: string;
}

/** Outcome of one leaderboard fetch: rows, or a friendly failure kind. */
type LeaderboardFetch =
  | { ok: true; rows: LeaderboardRow[] }
  | { ok: false; kind: 'notfound' | 'network'; status?: number };

function fmtTok(v: number): string {
  return String(Math.round(v * 10) / 10);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Issue title: human-readable summary — the body is what gets parsed. */
export function buildShareTitle(input: ShareInput): string {
  const model = input.model.trim();
  const tok =
    typeof input.tokPerSec === 'number' && Number.isFinite(input.tokPerSec)
      ? ` — ${fmtTok(input.tokPerSec)} tok/s`
      : '';
  return `Benchmark: ${model || '—'}${tok}`;
}

/** Structured issue body — the data contract documented at the top of this file. */
export function buildShareBody(input: ShareInput): string {
  const lines: string[] = [`Model: ${input.model.trim()}`];
  if (input.gpu?.trim()) lines.push(`GPU: ${input.gpu.trim()}`);
  if (input.engineVersion?.trim()) lines.push(`Engine: ${input.engineVersion.trim()}`);
  if (typeof input.tokPerSec === 'number' && Number.isFinite(input.tokPerSec))
    lines.push(`Tokens per second: ${fmtTok(input.tokPerSec)}`);
  if (typeof input.firstTokenMs === 'number' && Number.isFinite(input.firstTokenMs))
    lines.push(`Time to first token (ms): ${Math.round(input.firstTokenMs)}`);
  if (input.hubVersion?.trim()) lines.push(`Hub version: ${input.hubVersion.trim()}`);
  lines.push(`Date: ${input.date?.trim() || today()}`);
  if (input.driver?.trim()) lines.push(`Driver: ${input.driver.trim()}`);
  return lines.join('\n');
}

/** Prefilled "new issue" URL for the share button (opens in the system browser). */
export function buildShareUrl(input: ShareInput): string {
  const q = `title=${encodeURIComponent(buildShareTitle(input))}&body=${encodeURIComponent(buildShareBody(input))}`;
  return `${NEW_ISSUE_URL}?${q}`;
}

/**
 * Parse one issue body per the contract. Returns null when the body is not a
 * benchmark score (no Model / Tokens per second line, or a broken number).
 */
export function parseShareBody(body: string): LeaderboardRow | null {
  const fields = new Map<string, string>();
  for (const line of body.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    if (key && !fields.has(key)) fields.set(key, line.slice(idx + 1).trim());
  }
  const model = fields.get('model');
  const tokRaw = fields.get('tokens per second');
  if (!model || !tokRaw) return null;
  const tokPerSec = Number(tokRaw);
  if (!Number.isFinite(tokPerSec)) return null;
  const ttftRaw = fields.get('time to first token (ms)');
  const ttft = ttftRaw !== undefined && Number.isFinite(Number(ttftRaw)) ? Math.round(Number(ttftRaw)) : null;
  return {
    model,
    gpu: fields.get('gpu') ?? '',
    tokPerSec,
    firstTokenMs: ttft,
    engineVersion: fields.get('engine') ?? '',
    hubVersion: fields.get('hub version') ?? '',
    date: fields.get('date') ?? '',
  };
}

/**
 * Turn the GitHub issues API payload into leaderboard rows: pull requests are
 * skipped, bodies that do not follow the contract are skipped, exact
 * duplicates are collapsed, and the result is sorted best-first.
 */
export function parseIssues(items: unknown): LeaderboardRow[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const rows: LeaderboardRow[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const issue = item as Record<string, unknown>;
    if ('pull_request' in issue) continue; // the issues API also lists PRs
    if (typeof issue.body !== 'string') continue;
    const row = parseShareBody(issue.body);
    if (!row) continue;
    const key = `${row.model}|${row.gpu}|${row.engineVersion}|${row.tokPerSec}|${row.date}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(row);
  }
  return sortRows(rows);
}

/** Leaderboard order: tokens/sec desc, then newest date, then model name. */
function sortRows(rows: LeaderboardRow[]): LeaderboardRow[] {
  return [...rows].sort(
    (a, b) =>
      b.tokPerSec - a.tokPerSec || b.date.localeCompare(a.date) || a.model.localeCompare(b.model),
  );
}

/** The top-N slice of leaderboard rows (sorted a copy, so any input order works). */
export function topRows(rows: LeaderboardRow[], n = 10): LeaderboardRow[] {
  return sortRows(rows).slice(0, n);
}

// --- fetching (once per page session, cached in memory, never polled) ------

let cachedRows: LeaderboardRow[] | null = null;
let inflight: Promise<LeaderboardFetch> | null = null;

/** Drop the in-memory cache (tests; the app keeps it for the whole session). */
export function resetLeaderboardCache(): void {
  cachedRows = null;
  inflight = null;
}

/**
 * Fetch the leaderboard issues once and cache the rows for the rest of the
 * session. Failures are NOT cached — the error state may retry. A 404 means
 * the repository does not exist (yet): 'notfound' lets the UI say so
 * gently instead of showing a network error.
 */
export async function fetchLeaderboard(): Promise<LeaderboardFetch> {
  if (cachedRows) return { ok: true, rows: cachedRows };
  if (inflight) return inflight;
  const pending: Promise<LeaderboardFetch> = (async (): Promise<LeaderboardFetch> => {
    try {
      const res = await fetch(ISSUES_API, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 404) return { ok: false, kind: 'notfound' };
      if (!res.ok) return { ok: false, kind: 'network', status: res.status };
      const data: unknown = await res.json();
      if (!Array.isArray(data)) return { ok: false, kind: 'network' };
      const rows = parseIssues(data);
      cachedRows = rows;
      return { ok: true, rows };
    } catch {
      return { ok: false, kind: 'network' };
    } finally {
      inflight = null;
    }
  })();
  inflight = pending;
  return pending;
}