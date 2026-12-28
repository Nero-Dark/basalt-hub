import { describe, it, expect } from 'vitest';
import { FALLBACK_KV, kvFormatsFor, preferredKv, clampKv } from '../src/kv';

describe('kv helpers', () => {
  it('falls back to the generic three for a model without a known list', () => {
    expect(kvFormatsFor(null)).toEqual(FALLBACK_KV);
    expect(kvFormatsFor({})).toEqual(FALLBACK_KV);
    expect(kvFormatsFor({ kvFormats: { supported: ['fp8', 'fp16'] } })).toEqual({ supported: ['fp8', 'fp16'] });
  });

  it('preselects int8 when the model takes it', () => {
    expect(preferredKv({ supported: ['fp16', 'int8', 'nvfp4'] })).toBe('int8');
    expect(preferredKv(FALLBACK_KV)).toBe('int8');
  });

  it('falls back to the engine default, then the first supported format', () => {
    // DeepSeek: no int8 — the engine default fp8 wins
    expect(preferredKv({ supported: ['fp8', 'fp16'], default: 'fp8' })).toBe('fp8');
    // no default recorded — first supported
    expect(preferredKv({ supported: ['fp8', 'fp16'] })).toBe('fp8');
    // default that is not in supported is ignored
    expect(preferredKv({ supported: ['fp16', 'fp8'], default: 'int8' })).toBe('fp16');
  });

  it('clamps a picked format into the supported list', () => {
    const deepseek = { supported: ['fp8', 'fp16'], default: 'fp8' };
    expect(clampKv(deepseek, 'fp16')).toBe('fp16');
    // int8 (the generic default) is foreign here — the model's own default wins
    expect(clampKv(deepseek, 'int8')).toBe('fp8');
    expect(clampKv(FALLBACK_KV, 'int8')).toBe('int8');
    expect(clampKv({ supported: ['f32'] }, 'int8')).toBe('f32');
  });
});
