import { describe, it, expect } from 'vitest';
import {
  packFit,
  rankPacks,
  bestPackFile,
  VRAM_USABLE_FRACTION,
  RAM_SPILL_FRACTION,
  type PackLike,
} from '../src/presets';

const GB = 1e9;
/** Machine memory in decimal GB — mirrors what gpuFit reports (VRAM summed
 *  across cards, system RAM), converted to bytes. */
const machine = (vramGb: number, ramGb: number) => ({ vramBytes: vramGb * GB, ramBytes: ramGb * GB });

const pack = (file: string, sizeGb: number, recommended?: boolean): PackLike => ({
  file,
  size: Math.round(sizeGb * GB),
  recommended,
});

describe('usable-fraction constants', () => {
  it('keeps the same VRAM/RAM shares as the fit badges and electron/lib/tuning.ts', () => {
    // 8% VRAM headroom (KV cache + arena + desktop), 75% of RAM for MoE spill.
    // electron/lib/tuning.ts mirrors these as VRAM_HEADROOM / RAM_SPILL_FACTOR.
    expect(VRAM_USABLE_FRACTION).toBe(0.92);
    expect(RAM_SPILL_FRACTION).toBe(0.75);
  });
});

describe('packFit (the shared tier math)', () => {
  it('dense pack within 92% of VRAM fits entirely in VRAM', () => {
    const usable = 24 * GB * VRAM_USABLE_FRACTION;
    expect(packFit(usable, 24 * GB, 32 * GB, false)!.tier).toBe('fits');
    // one byte over the line: a dense pack simply does not fit
    expect(packFit(usable + 1, 24 * GB, 32 * GB, false)!.tier).toBe('no');
  });

  it('MoE pack spills VRAM → RAM → NVMe', () => {
    const vram = 24 * GB;
    const ram = 32 * GB;
    const usable = vram * VRAM_USABLE_FRACTION; // 22.08 GB
    const ramLimit = ram * RAM_SPILL_FRACTION; // 24 GB
    // everything in VRAM
    expect(packFit(usable - 1 * GB, vram, ram, true)!.tier).toBe('fits');
    // VRAM + part of RAM, nothing on disk
    expect(packFit(usable + ramLimit / 2, vram, ram, true)!.tier).toBe('part');
    // past VRAM + RAM: the rest lives on NVMe
    const over = packFit(usable + ramLimit * 2, vram, ram, true)!;
    expect(over.tier).toBe('ssd');
    expect(over.nvme).toBeGreaterThan(0);
  });

  it('returns null without a pack size or without VRAM (graceful degradation)', () => {
    expect(packFit(-1, 24 * GB, 32 * GB, true)).toBeNull();
    expect(packFit(10 * GB, 0, 32 * GB, true)).toBeNull();
  });
});

describe('bestPackFile — the "Best for your machine" heuristic', () => {
  const vram24 = machine(24, 32);

  it('prefers a pack that fits entirely in VRAM over one that needs RAM', () => {
    // MoE model: 10 GB fits in 92% of 24 GB; 40 GB spills into RAM (32 GB).
    const packs = [pack('big.basalt', 40), pack('small.basalt', 10)];
    expect(bestPackFile(packs, vram24, true)).toBe('small.basalt');
  });

  it('prefers VRAM+RAM over NVMe spill', () => {
    // 45 GB: remainder 22.92 GB <= 75% of 32 GB RAM -> 'part';
    // 60 GB: remainder 37.92 GB > RAM -> 'ssd'.
    const packs = [pack('ssd.basalt', 60), pack('ram.basalt', 45)];
    expect(bestPackFile(packs, vram24, true)).toBe('ram.basalt');
  });

  it('still picks an NVMe-spill pack when nothing better exists (penalized, not excluded)', () => {
    const packs = [pack('spill.basalt', 80)];
    expect(bestPackFile(packs, vram24, true)).toBe('spill.basalt');
  });

  it('never badges a dense pack that does not fit in VRAM', () => {
    expect(bestPackFile([pack('dense.basalt', 30)], vram24, false)).toBeNull();
  });

  it('prefers the smaller download on ties within one tier', () => {
    // both fit entirely in VRAM -> smaller wins
    const packs = [pack('big.basalt', 15), pack('small.basalt', 10)];
    expect(bestPackFile(packs, vram24, false)).toBe('small.basalt');
    // both spill to RAM -> smaller wins
    const moe = [pack('big.basalt', 44), pack('small.basalt', 30)];
    expect(bestPackFile(moe, vram24, true)).toBe('small.basalt');
  });

  it('skips packs with an unknown size (-1)', () => {
    const unknown = { file: 'mystery.basalt', size: -1 };
    expect(bestPackFile([unknown], vram24, true)).toBeNull();
    // the unknown pack must not win the size tie-break either
    expect(bestPackFile([unknown, pack('known.basalt', 10)], vram24, true)).toBe('known.basalt');
  });

  it('degrades gracefully without machine data', () => {
    const packs = [pack('a.basalt', 10)];
    expect(bestPackFile(packs, null, true)).toBeNull(); // gpuFit failed
    expect(bestPackFile(packs, { vramBytes: 0, ramBytes: 32 * GB }, true)).toBeNull(); // no GPU
    expect(bestPackFile([], vram24, true)).toBeNull(); // no packs at all
  });
});

describe('rankPacks', () => {
  it('orders packs fits → part → ssd, smaller first inside a tier', () => {
    const packs = [pack('ssd1.basalt', 60), pack('part2.basalt', 44), pack('fits2.basalt', 15), pack('ssd2.basalt', 80), pack('fits1.basalt', 10), pack('part1.basalt', 30)];
    const ranked = rankPacks(packs, machine(24, 32), true).map((r) => r.pack.file);
    expect(ranked).toEqual(['fits1.basalt', 'fits2.basalt', 'part1.basalt', 'part2.basalt', 'ssd1.basalt', 'ssd2.basalt']);
  });

  it('drops packs it cannot evaluate (unknown size) and never mutates the input', () => {
    const packs = [pack('a.basalt', 10), { file: 'u.basalt', size: -1 }];
    const ranked = rankPacks(packs, machine(24, 32), false);
    expect(ranked.map((r) => r.pack.file)).toEqual(['a.basalt']);
    expect(packs).toHaveLength(2); // input untouched
  });

  it('returns an empty ranking without machine data', () => {
    expect(rankPacks([pack('a.basalt', 10)], null, false)).toEqual([]);
    expect(rankPacks([pack('a.basalt', 10)], { vramBytes: 0, ramBytes: 0 }, false)).toEqual([]);
  });
});