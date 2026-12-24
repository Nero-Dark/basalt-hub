import { describe, it, expect } from 'vitest';
import { resolveTheme, THEME_KEY } from '../src/theme';

describe('resolveTheme', () => {
  it('maps the exact stored value "light" to the light theme', () => {
    expect(resolveTheme('light')).toBe('light');
  });

  it('maps the exact stored value "dark" to the dark theme', () => {
    expect(resolveTheme('dark')).toBe('dark');
  });

  it('falls back to dark when nothing is stored', () => {
    expect(resolveTheme(null)).toBe('dark');
    expect(resolveTheme(undefined)).toBe('dark');
    expect(resolveTheme('')).toBe('dark');
  });

  it('falls back to dark for garbage or near-miss values', () => {
    expect(resolveTheme('LIGHT')).toBe('dark');
    expect(resolveTheme('Light')).toBe('dark');
    expect(resolveTheme(' light ')).toBe('dark');
    expect(resolveTheme('neon')).toBe('dark');
    expect(resolveTheme('{"theme":"light"}')).toBe('dark');
    expect(resolveTheme('0')).toBe('dark');
  });
});

describe('THEME_KEY', () => {
  it('is the agreed localStorage key', () => {
    expect(THEME_KEY).toBe('basalt-theme');
  });
});
