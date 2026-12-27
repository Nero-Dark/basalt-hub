import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';
import * as fsNs from 'node:fs';
import {
  appendHistory,
  readHistory,
  clearHistory,
  trimHistory,
  HISTORY_MAX,
  type BenchHistoryEntry,
} from '../electron/lib/bench-history';

vi.mock('electron', () => ({
  __esModule: true,
  app: {
    getPath: vi.fn((key: string) => (key === 'userData' ? path.join(path.sep, 'userdata') : '')),
  },
}));

// in-memory filesystem shared by every fs call of the module under test
vi.mock('node:fs', () => {
  const mem = new Map<string, string>();
  const fsMock = {
    readFileSync: vi.fn((p: string) => {
      if (!mem.has(p)) throw new Error(`ENOENT: ${p}`);
      return mem.get(p)!;
    }),
    writeFileSync: vi.fn((p: string, data: string) => {
      mem.set(p, String(data));
    }),
    mkdirSync: vi.fn(),
    rmSync: vi.fn((p: string) => {
      mem.delete(p);
    }),
    chmodSync: vi.fn(),
  };
  return { __esModule: true, default: fsMock, ...fsMock, __mem: mem };
});

const mem = (fsNs as unknown as { __mem: Map<string, string> }).__mem;
const HISTORY_FILE = path.join(path.sep, 'userdata', 'bench-history.json');

const entry = (i: number): BenchHistoryEntry => ({
  at: new Date(1700000000000 + i * 1000).toISOString(),
  model: 'qwen4',
  tokPerSec: 40 + i,
});

beforeEach(() => {
  mem.clear();
});

describe('bench-history', () => {
  it('appends entries and reads them back in order', () => {
    appendHistory(entry(0));
    appendHistory(entry(1));
    const list = readHistory();
    expect(list.length).toBe(2);
    expect(list[0].model).toBe('qwen4');
    expect(list[1].tokPerSec).toBe(41);
  });

  it('trims to HISTORY_MAX keeping the newest', () => {
    for (let i = 0; i < HISTORY_MAX + 5; i++) appendHistory(entry(i));
    const list = readHistory();
    expect(list.length).toBe(HISTORY_MAX);
    expect(list[list.length - 1].tokPerSec).toBe(40 + HISTORY_MAX + 4);
  });

  it('trimHistory keeps the tail of the list', () => {
    const list = [1, 2, 3, 4, 5].map((i) => ({ ...entry(i), tokPerSec: i }));
    const trimmed = trimHistory(list, 3);
    expect(trimmed.map((e) => e.tokPerSec)).toEqual([3, 4, 5]);
    expect(trimHistory(list, 10)).toHaveLength(5);
  });

  it('a missing or corrupt file reads as empty history', () => {
    expect(readHistory()).toEqual([]); // no file at all
    mem.set(HISTORY_FILE, '{not json');
    expect(readHistory()).toEqual([]);
    mem.set(HISTORY_FILE, '{"not":"an array"}');
    expect(readHistory()).toEqual([]);
  });

  it('drops malformed entries instead of casting them', () => {
    mem.set(
      HISTORY_FILE,
      JSON.stringify([
        { at: '2026-01-01T00:00:00.000Z', model: 'ok', tokPerSec: 10 },
        { at: '2026-01-01T00:00:00.000Z' }, // no model / tokPerSec
        { at: 123, model: 'x', tokPerSec: 5 }, // wrong type
        { at: '2026-01-01T00:00:00.000Z', model: 'x', tokPerSec: 0 }, // non-positive
        null,
      ]),
    );
    const list = readHistory();
    expect(list.length).toBe(1);
    expect(list[0].model).toBe('ok');
  });

  it('clearHistory removes the file', () => {
    appendHistory(entry(0));
    expect(readHistory().length).toBe(1);
    clearHistory();
    expect(mem.has(HISTORY_FILE)).toBe(false);
    expect(readHistory()).toEqual([]);
  });

  it('a failed write never throws — history is best effort', () => {
    const w = vi.mocked(fsNs.writeFileSync);
    w.mockImplementationOnce(() => {
      throw new Error('EACCES');
    });
    expect(() => appendHistory(entry(0))).not.toThrow();
    // the in-memory list is still returned even though the write failed
    expect(appendHistory(entry(1)).length).toBeGreaterThanOrEqual(1);
  });
});
