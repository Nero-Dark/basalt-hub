import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  buildShareBody,
  buildShareTitle,
  buildShareUrl,
  parseShareBody,
  parseIssues,
  topRows,
  fetchLeaderboard,
  resetLeaderboardCache,
  type LeaderboardRow,
} from '../src/leaderboard';

/** A fixture issue body exactly per the documented contract. */
const FIXTURE_BODY = [
  'Model: Qwen4-35B-A3B',
  'GPU: NVIDIA GeForce RTX 5090',
  'Engine: 0.9.0',
  'Tokens per second: 42.7',
  'Time to first token (ms): 310',
  'Hub version: 1.0.3',
  'Date: 2026-12-19',
].join('\n');

function row(partial: Partial<LeaderboardRow>): LeaderboardRow {
  return {
    model: 'M',
    gpu: 'G',
    engineVersion: '0.9.0',
    tokPerSec: 10,
    firstTokenMs: 100,
    hubVersion: '1.0.0',
    date: '2026-01-01',
    ...partial,
  };
}

/** Minimal GitHub issues-API item: the body is all the parser looks at. */
const issue = (body: string | null, extra: Record<string, unknown> = {}) => ({ body, ...extra });

describe('buildShareBody — the data contract', () => {
  it('writes one `Key: value` line per field in contract order', () => {
    const body = buildShareBody({
      model: 'Qwen4-35B-A3B',
      gpu: 'NVIDIA GeForce RTX 5090',
      engineVersion: '0.9.0',
      tokPerSec: 42.7,
      firstTokenMs: 310,
      hubVersion: '1.0.3',
      date: '2026-12-19',
    });
    expect(body).toBe(FIXTURE_BODY);
  });

  it('round-trips through parseShareBody', () => {
    const input = {
      model: 'Gemma 4',
      gpu: 'RTX 5080',
      engineVersion: '0.8.0',
      tokPerSec: 88.24,
      firstTokenMs: 133.6,
      hubVersion: '2.0.0',
    };
    expect(parseShareBody(buildShareBody(input))).toMatchObject({
      model: 'Gemma 4',
      gpu: 'RTX 5080',
      engineVersion: '0.8.0',
      tokPerSec: 88.2, // rounded to one decimal like the bench result
      firstTokenMs: 134,
      hubVersion: '2.0.0',
    });
  });

  it('omits optional lines when the values are unknown', () => {
    const body = buildShareBody({ model: 'M', tokPerSec: 5, firstTokenMs: 10 });
    expect(body).toBe(['Model: M', 'Tokens per second: 5', 'Time to first token (ms): 10', `Date: ${new Date().toISOString().slice(0, 10)}`].join('\n'));
    expect(body).not.toContain('GPU:');
    expect(body).not.toContain('Engine:');
    expect(body).not.toContain('Hub version:');
    expect(body).not.toContain('Driver:');
  });

  it('includes the Driver line only when a driver version is known', () => {
    const body = buildShareBody({ model: 'M', tokPerSec: 5, driver: '581.42', date: '2026-05-05' });
    expect(body).toContain('Driver: 581.42');
    expect(body).toContain('Date: 2026-05-05');
  });

  it('defaults the date to today (YYYY-MM-DD)', () => {
    const body = buildShareBody({ model: 'M', tokPerSec: 1 });
    expect(body).toMatch(/^Model: M\nTokens per second: 1\nDate: \d{4}-\d{2}-\d{2}$/);
  });
});

describe('buildShareTitle / buildShareUrl', () => {
  it('summarizes model and speed in the title', () => {
    expect(buildShareTitle({ model: 'Qwen4-35B-A3B', tokPerSec: 42.7 })).toBe(
      'Benchmark: Qwen4-35B-A3B — 42.7 tok/s',
    );
    expect(buildShareTitle({ model: 'M' })).toBe('Benchmark: M');
  });

  it('builds a prefilled new-issue URL with encoded title and body', () => {
    const url = buildShareUrl({ model: 'M', gpu: 'RTX 5090', tokPerSec: 42.7, date: '2026-12-19' });
    expect(url.startsWith('https://github.com/Nero-Dark/basalt-bench/issues/new?')).toBe(true);
    const q = new URL(url).searchParams;
    expect(q.get('title')).toBe('Benchmark: M — 42.7 tok/s');
    expect(q.get('body')).toBe(['Model: M', 'GPU: RTX 5090', 'Tokens per second: 42.7', 'Date: 2026-12-19'].join('\n'));
  });
});

describe('parseShareBody', () => {
  it('parses a contract-conform body into a row', () => {
    expect(parseShareBody(FIXTURE_BODY)).toEqual({
      model: 'Qwen4-35B-A3B',
      gpu: 'NVIDIA GeForce RTX 5090',
      engineVersion: '0.9.0',
      tokPerSec: 42.7,
      firstTokenMs: 310,
      hubVersion: '1.0.3',
      date: '2026-12-19',
    });
  });

  it('matches keys case-insensitively and tolerates stray whitespace', () => {
    const body = ['model: DeepSeek', '  tokens per second : 12.5 ', 'gpu: rtx 5090'].join('\n');
    expect(parseShareBody(body)).toMatchObject({ model: 'DeepSeek', tokPerSec: 12.5, gpu: 'rtx 5090' });
  });

  it('ignores unknown lines (issue templates add their own)', () => {
    const body = ['# Benchmark result', '', FIXTURE_BODY, '', 'Thank you for contributing!'].join('\n');
    expect(parseShareBody(body)).toMatchObject({ model: 'Qwen4-35B-A3B', tokPerSec: 42.7 });
  });

  it('accepts the optional Driver line without requiring it', () => {
    const body = `${FIXTURE_BODY}\nDriver: 581.42`;
    expect(parseShareBody(body)).toMatchObject({ model: 'Qwen4-35B-A3B' });
  });

  it('handles CRLF line endings', () => {
    expect(parseShareBody(FIXTURE_BODY.replace(/\n/g, '\r\n'))).toMatchObject({ tokPerSec: 42.7 });
  });

  it('returns null when Model or Tokens per second is missing or broken', () => {
    expect(parseShareBody('GPU: RTX 5090\nTokens per second: 42.7')).toBeNull(); // no model
    expect(parseShareBody('Model: M\nGPU: RTX 5090')).toBeNull(); // no speed
    expect(parseShareBody('Model: M\nTokens per second: fast')).toBeNull(); // not a number
    expect(parseShareBody('just some issue text')).toBeNull();
  });

  it('leaves missing optional fields empty / null', () => {
    const r = parseShareBody('Model: M\nTokens per second: 9.9');
    expect(r).toMatchObject({ model: 'M', tokPerSec: 9.9, gpu: '', engineVersion: '', hubVersion: '', date: '' });
    expect(r?.firstTokenMs).toBeNull();
  });
});

describe('parseIssues', () => {
  it('keeps contract-conform issues and skips PRs, empty and junk bodies', () => {
    const rows = parseIssues([
      issue(FIXTURE_BODY),
      issue(FIXTURE_BODY.replace('42.7', '88.1').replace('Qwen4-35B-A3B', 'Gemma 4')),
      issue(null),
      issue('this is a feature request, not a score'),
      issue(FIXTURE_BODY, { pull_request: { url: 'x' } }), // PRs ride along in the issues API
      null,
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.model)).toEqual(['Gemma 4', 'Qwen4-35B-A3B']); // sorted by tok/s desc
  });

  it('collapses exact duplicate submissions', () => {
    const rows = parseIssues([issue(FIXTURE_BODY), issue(FIXTURE_BODY)]);
    expect(rows).toHaveLength(1);
  });

  it('keeps identical numbers from different engine versions apart', () => {
    const rows = parseIssues([
      issue(FIXTURE_BODY),
      issue(FIXTURE_BODY.replace('Engine: 0.9.0', 'Engine: 0.8.0')),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.engineVersion).sort()).toEqual(['0.8.0', '0.9.0']);
  });

  it('sorts by tokens/sec desc, then newest date, then model', () => {
    const rows = parseIssues([
      issue('Model: A\nTokens per second: 10\nDate: 2026-01-01'),
      issue('Model: B\nTokens per second: 10\nDate: 2026-03-01'),
      issue('Model: C\nTokens per second: 50\nDate: 2025-01-01'),
      issue('Model: D\nTokens per second: 10\nDate: 2026-02-01'),
    ]);
    expect(rows.map((r) => r.model)).toEqual(['C', 'B', 'D', 'A']);
  });

  it('returns [] for non-array payloads', () => {
    expect(parseIssues(undefined)).toEqual([]);
    expect(parseIssues({ message: 'Not Found' })).toEqual([]);
  });
});

describe('topRows', () => {
  it('returns the best N rows regardless of input order', () => {
    const rows = Array.from({ length: 15 }, (_, i) => row({ model: `M${i}`, tokPerSec: i }));
    const top = topRows(rows, 10);
    expect(top).toHaveLength(10);
    expect(top[0].tokPerSec).toBe(14);
    expect(top[9].tokPerSec).toBe(5);
  });

  it('defaults to the top 10', () => {
    const rows = Array.from({ length: 30 }, (_, i) => row({ model: `M${i}`, tokPerSec: i }));
    expect(topRows(rows)).toHaveLength(10);
  });

  it('does not mutate the input', () => {
    const rows = [row({ model: 'A', tokPerSec: 1 }), row({ model: 'B', tokPerSec: 2 })];
    topRows(rows, 10);
    expect(rows.map((r) => r.model)).toEqual(['A', 'B']);
  });
});

describe('fetchLeaderboard (cached, one fetch per session)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetLeaderboardCache();
  });

  const jsonResponse = (data: unknown, init: { ok?: boolean; status?: number } = {}) => ({
    ok: init.ok ?? true,
    status: init.status ?? 200,
    json: async () => data,
  });

  it('fetches the public issues API once and caches the rows', async () => {
    const fetchMock = vi.fn(async () => jsonResponse([issue(FIXTURE_BODY)]));
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchLeaderboard();
    const second = await fetchLeaderboard();
    expect(first.ok).toBe(true); // guards against a swallowed mock error faking a pass
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first).toEqual({ ok: true, rows: expect.any(Array) });
    expect(second).toEqual(first);
    expect(String(fetchMock.mock.calls[0][0])).toContain('api.github.com/repos/Nero-Dark/basalt-bench/issues');
  });

  it('shares one in-flight request between concurrent callers', async () => {
    const fetchMock = vi.fn(async () => jsonResponse([issue(FIXTURE_BODY)]));
    vi.stubGlobal('fetch', fetchMock);

    const [a, b] = await Promise.all([fetchLeaderboard(), fetchLeaderboard()]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });

  it('maps a missing repository (404) to the notfound kind', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ message: 'Not Found' }, { ok: false, status: 404 })));
    expect(await fetchLeaderboard()).toEqual({ ok: false, kind: 'notfound' });
  });

  it('maps rate limits / server errors to the network kind with the status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({}, { ok: false, status: 403 })));
    expect(await fetchLeaderboard()).toEqual({ ok: false, kind: 'network', status: 403 });
  });

  it('maps transport failures and malformed payloads to the network kind', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline');
    }));
    expect(await fetchLeaderboard()).toEqual({ ok: false, kind: 'network' });

    resetLeaderboardCache();
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ message: 'leaked json' })));
    expect(await fetchLeaderboard()).toEqual({ ok: false, kind: 'network' });
  });

  it('does not cache failures — the error state can retry', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ message: 'Not Found' }, { ok: false, status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchLeaderboard()).ok).toBe(false);

    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse([issue(FIXTURE_BODY)])));
    const retry = await fetchLeaderboard();
    expect(fetchMock).toHaveBeenCalledTimes(1); // the failed call does not count as cached
    expect(retry.ok).toBe(true);
  });
});