import { describe, it, expect } from 'vitest';
import { quickPick, type QuickPickModel } from '../src/quickpick';
import { CATALOG } from '../electron/lib/catalog';

const GB = 1e9;
const machine = (vramGb: number, ramGb: number) => ({ vramBytes: vramGb * GB, ramBytes: ramGb * GB });
/** 24 GB VRAM + 32 GB RAM — the same realistic machine presets.test.ts uses. */
const typical = machine(24, 32);
/** 16 GB VRAM + 64 GB RAM — a mid-range gaming box (MoE spills to RAM). */
const midrange = machine(16, 64);

const model = (over: Partial<QuickPickModel> & Pick<QuickPickModel, 'id' | 'name' | 'packs'>): QuickPickModel => ({
  repo: 'org/model',
  vision: false,
  moe: false,
  ...over,
});

const dense = (id: string, gb: number, name = id) =>
  model({ id, name, packs: [{ file: `${id}-${gb}gb.basalt`, size: gb * GB }] });

describe('quickPick — ranking rules', () => {
  it('returns null without machine data (no GPU / gpuFit failed)', () => {
    const models = [dense('a', 8)];
    expect(quickPick({ models, machine: null, useCase: 'chat', priority: 'balance' })).toBeNull();
    expect(quickPick({ models, machine: machine(0, 32), useCase: 'chat', priority: 'balance' })).toBeNull();
  });

  it('skips manual-only models (empty repo) and packs with unknown size', () => {
    const models = [
      model({ id: 'manual', name: 'manual', repo: '', packs: [{ file: 'x.basalt', size: 5 * GB }] }),
      model({ id: 'unknown', name: 'unknown', packs: [{ file: 'y.basalt', size: -1 }] }),
      dense('real', 8),
    ];
    const r = quickPick({ models, machine: typical, useCase: 'chat', priority: 'speed' });
    expect(r?.modelId).toBe('real');
  });

  it('excludes a dense pack over the VRAM line and picks the MoE spill instead', () => {
    // 16 GB VRAM: dense 20 GB cannot run at all; MoE 30 GB spills into RAM.
    const models = [dense('dense', 20), model({ id: 'moe', name: 'moe', moe: true, packs: [{ file: 'm.basalt', size: 30 * GB }] })];
    const r = quickPick({ models, machine: midrange, useCase: 'chat', priority: 'balance' });
    expect(r?.modelId).toBe('moe');
    expect(r?.tier).toBe('part');
    expect(r!.vram).toBeCloseTo(16 * GB * 0.92);
    expect(r!.ram).toBeCloseTo((30 - 16 * 0.92) * GB);
  });

  it('the fit tier dominates the size terms (fits beats ssd even when smaller)', () => {
    // dense 14 GB fits in 16 GB VRAM; MoE 40 GB spills all the way to NVMe.
    const models = [
      model({ id: 'moe', name: 'moe', moe: true, packs: [{ file: 'm.basalt', size: 40 * GB }] }),
      dense('dense', 14),
    ];
    const r = quickPick({ models, machine: midrange, useCase: 'chat', priority: 'quality' });
    expect(r?.modelId).toBe('dense');
    expect(r?.tier).toBe('fits');
  });

  it('priority decides within a tier: speed → smallest, quality/balance → biggest (fits)', () => {
    const models = [dense('big', 12), dense('small', 8)];
    expect(quickPick({ models, machine: midrange, useCase: 'chat', priority: 'speed' })?.packFile).toContain('small');
    expect(quickPick({ models, machine: midrange, useCase: 'chat', priority: 'quality' })?.packFile).toContain('big');
    expect(quickPick({ models, machine: midrange, useCase: 'chat', priority: 'balance' })?.packFile).toContain('big');
  });

  it('balance prefers the smaller pack among spill tiers', () => {
    // both MoE packs spill to RAM on 16 GB VRAM; 20 GB is the lighter spill.
    const models = [
      model({ id: 'heavy', name: 'heavy', moe: true, packs: [{ file: 'h.basalt', size: 30 * GB }] }),
      model({ id: 'light', name: 'light', moe: true, packs: [{ file: 'l.basalt', size: 20 * GB }] }),
    ];
    expect(quickPick({ models, machine: midrange, useCase: 'chat', priority: 'balance' })?.modelId).toBe('light');
    expect(quickPick({ models, machine: midrange, useCase: 'chat', priority: 'speed' })?.modelId).toBe('light');
    expect(quickPick({ models, machine: midrange, useCase: 'chat', priority: 'quality' })?.modelId).toBe('heavy');
  });

  it('vision use case hard-filters to vision-capable models', () => {
    const models = [
      dense('text-only', 5),
      model({ id: 'vl', name: 'vl', vision: true, packs: [{ file: 'vl.basalt', size: 10 * GB }] }),
    ];
    const vision = quickPick({ models, machine: midrange, useCase: 'vision', priority: 'speed' });
    expect(vision?.modelId).toBe('vl');
    // without the vision requirement the smaller pack wins on speed
    const chat = quickPick({ models, machine: midrange, useCase: 'chat', priority: 'speed' });
    expect(chat?.modelId).toBe('text-only');
  });

  it('a downloaded pack wins within a tier but never jumps one', () => {
    const models = [dense('small', 8), dense('big', 12)];
    // speed would normally pick the 8 GB pack; the 12 GB one is already on disk
    const r = quickPick({ models, machine: midrange, useCase: 'chat', priority: 'speed', downloadedFiles: ['big-12gb.basalt'] });
    expect(r?.packFile).toContain('big');
    // tier still dominates: a downloaded 'fits' pack beats an undownloaded spill
    const cross = quickPick({
      models: [
        model({ id: 'moe', name: 'moe', moe: true, packs: [{ file: 'm.basalt', size: 30 * GB }] }),
        dense('fits', 12),
      ],
      machine: midrange,
      useCase: 'chat',
      priority: 'speed',
      downloadedFiles: ['m.basalt'],
    });
    expect(cross?.modelId).toBe('fits');
  });

  it('equal scores fall back to the model name (deterministic)', () => {
    const models = [dense('z', 8, 'zzz-model'), dense('a', 8, 'aaa-model')];
    const r = quickPick({ models, machine: midrange, useCase: 'chat', priority: 'speed' });
    expect(r?.modelName).toBe('aaa-model');
  });

  it('never mutates the input', () => {
    const input = {
      models: [dense('a', 8), model({ id: 'm', name: 'm', moe: true, packs: [{ file: 'm.basalt', size: 30 * GB }] })],
      machine: midrange,
      useCase: 'chat' as const,
      priority: 'balance' as const,
      downloadedFiles: ['a-8gb.basalt'],
    };
    const before = JSON.stringify(input);
    quickPick(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe('quickPick — smoke against the real catalog', () => {
  it('picks a downloadable, known-size pack on a typical machine', () => {
    const r = quickPick({ models: CATALOG, machine: typical, useCase: 'chat', priority: 'balance' });
    expect(r).not.toBeNull();
    const m = CATALOG.find((c) => c.id === r!.modelId)!;
    expect(m.repo).not.toBe('');
    const pack = m.packs.find((p) => p.file === r!.packFile);
    expect(pack).toBeDefined();
    expect(pack!.size).toBeGreaterThan(0);
    expect(['fits', 'part', 'ssd']).toContain(r!.tier);
  });

  it('a vision request only ever lands on a vision-capable catalog model', () => {
    const r = quickPick({ models: CATALOG, machine: typical, useCase: 'vision', priority: 'balance' });
    if (r) {
      const m = CATALOG.find((c) => c.id === r.modelId)!;
      expect(m.vision).toBe(true);
    }
  });
});