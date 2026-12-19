import { describe, it, expect } from 'vitest';
import { SCENARIO_PRESETS, pickPresetPack, bestPackFile, type PackLike } from '../src/presets';
import { CATALOG } from '../electron/lib/catalog';

const GB = 1e9;
const machine = (vramGb: number, ramGb: number) => ({ vramBytes: vramGb * GB, ramBytes: ramGb * GB });

/** A realistic machine for the smoke checks: 24 GB VRAM + 32 GB RAM. */
const typical = machine(24, 32);

describe('SCENARIO_PRESETS — the list matches the real catalog', () => {
  it('targets real catalog model ids (catalog-drift guard)', () => {
    for (const preset of SCENARIO_PRESETS) {
      const model = CATALOG.find((m) => m.id === preset.modelId);
      expect(model, `preset ${preset.id} -> ${preset.modelId}`).toBeDefined();
    }
  });

  it('targets downloadable models: a repo and at least one pack with a known size', () => {
    for (const preset of SCENARIO_PRESETS) {
      const model = CATALOG.find((m) => m.id === preset.modelId)!;
      expect(model.repo, preset.id).not.toBe('');
      expect(model.packs.some((p) => p.size > 0), preset.id).toBe(true);
    }
  });

  it('the vision preset actually targets a vision + video model', () => {
    const vision = SCENARIO_PRESETS.find((p) => p.id === 'vision')!;
    const model = CATALOG.find((m) => m.id === vision.modelId)!;
    expect(model.vision).toBe(true);
    expect(model.video).toBe(true);
    expect(vision.vision).toBe('dynamic');
  });

  it('has unique ids and conventional i18n keys', () => {
    const ids = new Set<string>();
    for (const preset of SCENARIO_PRESETS) {
      expect(ids.has(preset.id), preset.id).toBe(false);
      ids.add(preset.id);
      expect(preset.nameKey).toBe(`presets.${preset.id}.name`);
      expect(preset.descKey).toBe(`presets.${preset.id}.desc`);
      expect(['best', 'smallest']).toContain(preset.packPref);
    }
  });

  it('every preset resolves to a pack on a typical machine', () => {
    for (const preset of SCENARIO_PRESETS) {
      const model = CATALOG.find((m) => m.id === preset.modelId)!;
      const file = pickPresetPack({ packs: model.packs, moe: model.moe }, typical, preset.packPref);
      expect(file, preset.id).toBeTruthy();
      const pack = model.packs.find((p) => p.file === file);
      expect(pack, preset.id).toBeDefined();
      // the heuristic must never pick a pack the machine cannot run at all
      if (preset.packPref === 'best' && pack!.size > 0) {
        expect(bestPackFile(model.packs, typical, model.moe)).toBe(file);
      }
    }
  });
});

describe('pickPresetPack', () => {
  // 'recommended' deliberately points at the BIGGER pack so a heuristic pick
  // can be told apart from the recommended-pack fallback.
  const packs: PackLike[] = [
    { file: 'big.basalt', size: 40 * GB, recommended: true },
    { file: 'small.basalt', size: 10 * GB },
  ];
  const moeModel = { packs, moe: true };

  it("'best' uses the machine heuristic", () => {
    // 10 GB fits entirely in 92% of 24 GB VRAM; 40 GB spills to RAM.
    expect(pickPresetPack(moeModel, typical, 'best')).toBe('small.basalt');
  });

  it("'best' falls back to the recommended pack without machine data", () => {
    expect(pickPresetPack(moeModel, null, 'best')).toBe('big.basalt');
  });

  it("'best' falls back to the recommended pack when nothing fits", () => {
    // 8 GB VRAM: both dense packs are over the VRAM line ('no' — a dense pack
    // cannot run at all), so the heuristic gives up and the recommended pack
    // stands in. (MoE packs always rank — even an NVMe spill beats 'no'.)
    const dense: PackLike[] = [
      { file: 'huge.basalt', size: 40 * GB },
      { file: 'rec.basalt', size: 15 * GB, recommended: true },
    ];
    expect(pickPresetPack({ packs: dense, moe: false }, machine(8, 4), 'best')).toBe('rec.basalt');
  });

  it("'smallest' picks the smallest pack with a known size, ignoring 'recommended'", () => {
    const mixed: PackLike[] = [
      { file: 'mid.basalt', size: 20 * GB, recommended: true },
      { file: 'tiny.basalt', size: 5 * GB },
      { file: 'huge.basalt', size: 90 * GB },
    ];
    expect(pickPresetPack({ packs: mixed, moe: false }, null, 'smallest')).toBe('tiny.basalt');
  });

  it("'smallest' falls back to the recommended pack when all sizes are unknown", () => {
    const unknown: PackLike[] = [
      { file: 'a.basalt', size: -1 },
      { file: 'b.basalt', size: -1, recommended: true },
    ];
    expect(pickPresetPack({ packs: unknown, moe: false }, null, 'smallest')).toBe('b.basalt');
  });

  it('returns null for a model with no packs at all (manual-only model)', () => {
    expect(pickPresetPack({ packs: [], moe: false }, typical, 'best')).toBeNull();
  });

  it('the fast-chat preset lands on the Inkling 2 Mini pack', () => {
    const chat = SCENARIO_PRESETS.find((p) => p.id === 'chat')!;
    const model = CATALOG.find((m) => m.id === chat.modelId)!;
    expect(pickPresetPack({ packs: model.packs, moe: model.moe }, typical, chat.packPref)).toBe(
      'Inkling-2-Mini-NVFP4-MX8.basalt',
    );
  });
});