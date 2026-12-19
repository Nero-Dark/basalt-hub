import { describe, it, expect } from 'vitest';
import {
  contextUsagePercent,
  fmtPercent,
  fmtTokenCount,
  parseContextTokens,
} from '../src/chatExport';

describe('parseContextTokens', () => {
  it('parses the catalog\'s human labels with SI multipliers', () => {
    expect(parseContextTokens('1M')).toBe(1_000_000);
    expect(parseContextTokens('262K')).toBe(262_000);
    expect(parseContextTokens('1G')).toBe(1_000_000_000);
  });

  it('is case-insensitive and tolerates spaces, underscores and commas', () => {
    expect(parseContextTokens('128k')).toBe(128_000);
    expect(parseContextTokens(' 262K ')).toBe(262_000);
    expect(parseContextTokens('1_000_000')).toBe(1_000_000);
  });

  it('accepts decimal multipliers', () => {
    expect(parseContextTokens('1.5M')).toBe(1_500_000);
    expect(parseContextTokens('0.5M')).toBe(500_000);
  });

  it('passes plain token counts through (string or number)', () => {
    expect(parseContextTokens('131072')).toBe(131_072);
    expect(parseContextTokens('8192')).toBe(8192);
    expect(parseContextTokens(8192)).toBe(8192);
  });

  it('returns null for anything unusable — callers must hide, never guess', () => {
    expect(parseContextTokens('0')).toBeNull();
    expect(parseContextTokens('-1')).toBeNull();
    expect(parseContextTokens('')).toBeNull();
    expect(parseContextTokens('abc')).toBeNull();
    expect(parseContextTokens('1MK')).toBeNull();
    expect(parseContextTokens('10 tokens')).toBeNull();
    expect(parseContextTokens(0)).toBeNull();
    expect(parseContextTokens(-5)).toBeNull();
    expect(parseContextTokens(NaN)).toBeNull();
    expect(parseContextTokens(Infinity)).toBeNull();
    expect(parseContextTokens(undefined)).toBeNull();
    expect(parseContextTokens(null)).toBeNull();
    expect(parseContextTokens({})).toBeNull();
  });
});

describe('fmtTokenCount', () => {
  it('groups thousands with spaces', () => {
    expect(fmtTokenCount(0)).toBe('0');
    expect(fmtTokenCount(999)).toBe('999');
    expect(fmtTokenCount(1000)).toBe('1 000');
    expect(fmtTokenCount(12345)).toBe('12 345');
    expect(fmtTokenCount(262000)).toBe('262 000');
    expect(fmtTokenCount(1000000)).toBe('1 000 000');
  });
});

describe('fmtPercent', () => {
  it('shows one decimal only when needed', () => {
    expect(fmtPercent(1.2345)).toBe('1.2');
    expect(fmtPercent(45.678)).toBe('45.7');
    expect(fmtPercent(92)).toBe('92');
    expect(fmtPercent(100)).toBe('100');
    expect(fmtPercent(0)).toBe('0');
  });
});

describe('contextUsagePercent', () => {
  it('computes the used share of the limit', () => {
    expect(contextUsagePercent(12345, 1_000_000)).toBeCloseTo(1.2345, 6);
    expect(contextUsagePercent(500, 1000)).toBe(50);
    expect(contextUsagePercent(0, 1000)).toBe(0);
  });

  it('caps at 100 and returns null for an unknown limit', () => {
    expect(contextUsagePercent(2000, 1000)).toBe(100);
    expect(contextUsagePercent(5, 0)).toBeNull();
    expect(contextUsagePercent(5, -1)).toBeNull();
  });
});