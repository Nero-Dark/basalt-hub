import { describe, it, expect } from 'vitest';
import { fmtTokens, addTokens, accumulateTokens, type TokenUsage } from '../src/components/chat/model';

describe('fmtTokens — compact token counts', () => {
  it('passes numbers below 1000 through unchanged', () => {
    expect(fmtTokens(0)).toBe('0');
    expect(fmtTokens(7)).toBe('7');
    expect(fmtTokens(999)).toBe('999');
  });

  it('abbreviates thousands with one decimal', () => {
    expect(fmtTokens(1000)).toBe('1.0K');
    expect(fmtTokens(1234)).toBe('1.2K');
    expect(fmtTokens(99_900)).toBe('99.9K');
  });

  it('abbreviates millions with one decimal', () => {
    expect(fmtTokens(1_000_000)).toBe('1.0M');
    expect(fmtTokens(1_500_000)).toBe('1.5M');
    expect(fmtTokens(12_345_678)).toBe('12.3M');
  });
});

describe('addTokens — pure accumulation', () => {
  it('sums prompt and completion separately', () => {
    const base: TokenUsage = { prompt: 100, completion: 40 };
    const delta: TokenUsage = { prompt: 150, completion: 80 };
    expect(addTokens(base, delta)).toEqual({ prompt: 250, completion: 120 });
  });

  it('never mutates the inputs and returns a new object', () => {
    const base: TokenUsage = { prompt: 10, completion: 20 };
    const delta: TokenUsage = { prompt: 1, completion: 2 };
    const out = addTokens(base, delta);
    expect(out).not.toBe(base);
    expect(out).not.toBe(delta);
    expect(base).toEqual({ prompt: 10, completion: 20 });
    expect(delta).toEqual({ prompt: 1, completion: 2 });
  });

  it('treats an undefined base as zero', () => {
    expect(addTokens(undefined, { prompt: 5, completion: 7 })).toEqual({ prompt: 5, completion: 7 });
  });
});

describe('accumulateTokens — the persistCurrent step', () => {
  it('keeps the stored usage when there is no pending delta', () => {
    const stored: TokenUsage = { prompt: 100, completion: 40 };
    expect(accumulateTokens(stored, null)).toEqual(stored);
    expect(accumulateTokens(stored, undefined)).toEqual(stored);
    expect(accumulateTokens(undefined, null)).toBeUndefined();
  });

  it('folds the pending delta into the stored usage without mutating it', () => {
    const stored: TokenUsage = { prompt: 100, completion: 40 };
    const delta: TokenUsage = { prompt: 150, completion: 80 };
    expect(accumulateTokens(stored, delta)).toEqual({ prompt: 250, completion: 120 });
    expect(stored).toEqual({ prompt: 100, completion: 40 });
  });

  it('starts from scratch when nothing was stored yet', () => {
    expect(accumulateTokens(undefined, { prompt: 12, completion: 34 })).toEqual({
      prompt: 12,
      completion: 34,
    });
  });

  it('simulation: three replies of one conversation, exactly as persistCurrent runs it', () => {
    // onChatDone stores the reply's delta; persistCurrent folds it into the
    // stored totals; a fresh stream resets the pending delta to null
    let stored: TokenUsage | undefined;
    let pending: TokenUsage | null = null;
    const replies = [
      { prompt: 100, completion: 50 },
      { prompt: 150, completion: 80 },
      { prompt: 200, completion: 12 },
    ];
    for (const reply of replies) {
      pending = reply; // onChatDone: store the delta (engine reported usage > 0)
      stored = accumulateTokens(stored, pending); // persistCurrent: consume it
      pending = null; // runCompletion: the next stream starts clean
    }
    expect(stored).toEqual({ prompt: 450, completion: 142 });
  });
});