import { describe, it, expect } from 'vitest';
import { CONTEXT_TIERS, suggestTuning } from '../electron/lib/tuning';
import type { TuningHardware, TuningInput } from '../electron/lib/tuning';

const MIB = 1048576;

function hw(vramMiBs: number[], ramMiBs = 32768): TuningHardware {
  return { vramMiBs, ramMiBs };
}

describe('CONTEXT_TIERS', () => {
  it('are the six ascending engine tiers', () => {
    expect([...CONTEXT_TIERS]).toEqual([8192, 16384, 32768, 65536, 131072, 262144]);
  });
});

describe('rule 1 — kv precision', () => {
  it('defaults to int8 without a pack size, for every priority', () => {
    for (const priority of ['speed', 'balance', 'quality'] as const) {
      const s = suggestTuning({ hardware: hw([16384]), useCase: 'chat', priority });
      expect(s.kv, priority).toBe('int8');
    }
  });

  it('upgrades to fp16 only when all four conditions hold (quality + pack + pack <= 60% VRAM + not MoE)', () => {
    // 3 GB VRAM: 0.6 * 3072 = 1843.2 MiB, pack 1800 MiB fits under it.
    const s = suggestTuning({
      hardware: hw([3072], 8192),
      useCase: 'chat',
      priority: 'quality',
      packBytes: 1800 * MIB,
    });
    expect(s.kv).toBe('fp16');
  });

  it('stays int8 when the priority alone fails (balance/speed)', () => {
    for (const priority of ['speed', 'balance'] as const) {
      const s = suggestTuning({
        hardware: hw([3072], 8192),
        useCase: 'chat',
        priority,
        packBytes: 1800 * MIB,
      });
      expect(s.kv, priority).toBe('int8');
    }
  });

  it('stays int8 when the pack size alone is unknown', () => {
    const s = suggestTuning({ hardware: hw([3072], 8192), useCase: 'chat', priority: 'quality' });
    expect(s.kv).toBe('int8');
  });

  it('stays int8 when the pack alone exceeds 60% of VRAM', () => {
    // 16 GB VRAM: 0.6 * 16384 = 9830.4 MiB; pack 10000 MiB is over the line.
    const s = suggestTuning({
      hardware: hw([16384]),
      useCase: 'chat',
      priority: 'quality',
      packBytes: 10000 * MIB,
    });
    expect(s.kv).toBe('int8');
  });

  it('never upgrades for MoE, even when every other condition is ideal', () => {
    const s = suggestTuning({
      hardware: hw([3072], 8192),
      useCase: 'chat',
      priority: 'quality',
      packBytes: 1800 * MIB,
      moe: true,
    });
    expect(s.kv).toBe('int8');
  });
});

describe('rule 2 — vision', () => {
  it('is dynamic only for a vision-capable model under the vision use case', () => {
    const s = suggestTuning({
      hardware: hw([16384]),
      useCase: 'vision',
      priority: 'balance',
      modelSupportsVision: true,
    });
    expect(s.vision).toBe('dynamic');
  });

  it('is off for a vision-capable model under other use cases', () => {
    for (const useCase of ['chat', 'coding', 'batch'] as const) {
      const s = suggestTuning({
        hardware: hw([16384]),
        useCase,
        priority: 'balance',
        modelSupportsVision: true,
      });
      expect(s.vision, useCase).toBe('off');
    }
  });

  it('is off for a non-vision model even under the vision use case', () => {
    const s = suggestTuning({
      hardware: hw([16384]),
      useCase: 'vision',
      priority: 'balance',
      modelSupportsVision: false,
    });
    expect(s.vision).toBe('off');
  });

  it('is off when vision support is unknown', () => {
    const s = suggestTuning({ hardware: hw([16384]), useCase: 'vision', priority: 'balance' });
    expect(s.vision).toBe('off');
  });
});

describe('rule 3 — maxRunning', () => {
  it('batch parallelism follows the total-VRAM tiers', () => {
    const cases: [number[], number][] = [
      [[8192], 1], // < 16 GiB
      [[16384], 2], // >= 16 GiB
      [[24576], 4], // >= 24 GiB
      [[40960], 8], // >= 32 GiB
      [[81920], 8], // 80 GB still lands on the top tier
    ];
    for (const [vramMiBs, expected] of cases) {
      const s = suggestTuning({ hardware: hw(vramMiBs), useCase: 'batch', priority: 'balance' });
      expect(s.maxRunning, vramMiBs.join('+')).toBe(expected);
    }
  });

  it('non-batch use cases stay single-turn even on 80 GB', () => {
    for (const useCase of ['chat', 'coding', 'vision'] as const) {
      const s = suggestTuning({ hardware: hw([81920]), useCase, priority: 'balance' });
      expect(s.maxRunning, useCase).toBe(1);
    }
  });

  it('two cards raise the cap to at least 2', () => {
    // Two 8 GB cards sum to 16384 → tier cap 2 anyway.
    const s1 = suggestTuning({ hardware: hw([8192, 8192]), useCase: 'batch', priority: 'balance' });
    expect(s1.maxRunning).toBe(2);
    // Two 6 GB cards sum to only 12288 (< 16384 → tier cap would be 1);
    // the multi-card floor lifts it to 2.
    const s2 = suggestTuning({ hardware: hw([6144, 6144]), useCase: 'batch', priority: 'balance' });
    expect(s2.maxRunning).toBe(2);
  });

  it('handles real nvidia-smi totals that fall slightly under the nominal GiB', () => {
    // nvidia-smi reports memory.total a bit below the nominal size (e.g. an
    // RTX 5070 Ti shows 16303 MiB, not 16384) — the tier boundaries carry a
    // 512 MiB shortfall so real cards still land in their class.
    const cases: [number[], number][] = [
      [[16303], 2], // RTX 5070 Ti (16 GiB class)
      [[16303, 16303], 8], // 2× 16 GiB class sums past the 32 GiB boundary
      [[24564], 4], // 24 GiB class reported just under nominal
      [[8119], 1], // 8 GiB class stays single-turn
      [[15871], 1], // one MiB below the 16 GiB-class boundary
      [[15872], 2], // exactly at the boundary
    ];
    for (const [vramMiBs, expected] of cases) {
      const s = suggestTuning({ hardware: hw(vramMiBs), useCase: 'batch', priority: 'balance' });
      expect(s.maxRunning, vramMiBs.join('+')).toBe(expected);
    }
  });
});

describe('rule 4 — maxContext', () => {
  it('passes the requested tier through when no pack size is known', () => {
    const cases: [number | undefined, number][] = [
      [undefined, 262144], // no clamp → top tier
      [262144, 262144],
      [100000, 65536], // largest tier <= 100000
      [32768, 32768],
      [16384, 16384],
      [8192, 8192],
      [8191, 8192], // below the smallest tier → engine minimum anyway
      [4096, 8192],
      [1, 8192],
    ];
    for (const [modelMaxContext, expected] of cases) {
      const s = suggestTuning({
        hardware: hw([16384]),
        useCase: 'chat',
        priority: 'balance',
        modelMaxContext,
      });
      expect(s.maxContext, String(modelMaxContext)).toBe(expected);
      expect(s.warnings, String(modelMaxContext)).toEqual([]);
    }
  });

  it('gives the top tier to a fitting pack with big headroom', () => {
    // 24 GB VRAM: usable = 0.92 * 24576 = 22609.92 MiB. Pack 8192 MiB fits
    // with room to spare: budget = 22609.92 - 8192 - 700 = 13717.92 MiB
    // ≈ 13.6M int8 cells — far beyond the 262144 tier.
    const s = suggestTuning({
      hardware: hw([24576]),
      useCase: 'chat',
      priority: 'balance',
      packBytes: 8192 * MIB,
    });
    expect(s).toEqual({
      kv: 'int8',
      maxContext: 262144,
      maxRunning: 1,
      vision: 'off',
      warnings: [],
    });
  });

  it('caps the tier and warns with exact numbers on a tight KV budget', () => {
    // 16 GB VRAM: usable = 0.92 * 16384 = 15073.28 MiB. Pack 14200 MiB fits
    // but leaves budget = 15073.28 - 14200 - 700 = 173.28 MiB
    // → floor(173.28 * 1048576 / 1056) = 172061 cells
    // → largest tier <= 172061 is 131072 < requested 262144.
    const s = suggestTuning({
      hardware: hw([16384], 16384),
      useCase: 'chat',
      priority: 'balance',
      packBytes: 14200 * MIB,
    });
    expect(s.maxContext).toBe(131072);
    expect(s.warnings).toEqual([{ code: 'contextCapped', requested: 262144, capped: 131072 }]);
  });

  it('keeps a KV budget of usable − reserve for a spilled MoE pack', () => {
    // 1 GB VRAM, MoE, pack 1200 MiB: usable = 0.92 * 1024 = 942.08 MiB,
    // pack is over it but within spill (942.08 + 0.75 * 4096 = 4014.08).
    // Experts live in RAM, so KV budget = usable − reserve = 942.08 − 700
    // = 242.08 MiB → floor(242.08 * 1048576 / 1056) = 240378 cells
    // → tier 131072. (If the budget had been 0, we would get 8192.)
    const s = suggestTuning({
      hardware: hw([1024], 4096),
      useCase: 'chat',
      priority: 'balance',
      packBytes: 1200 * MIB,
      moe: true,
    });
    expect(s.maxContext).toBe(131072);
    expect(s.warnings).toEqual([
      { code: 'ramSpill', packMiB: 1200 },
      { code: 'contextCapped', requested: 262144, capped: 131072 },
    ]);
  });

  it('drops to the engine minimum when a dense pack does not fit (budget 0)', () => {
    // 8 GB VRAM: usable = 0.92 * 8192 = 7536.64 MiB. Dense pack 9000 MiB is
    // over it → budget 0 → no tier fits → 8192, and contextCapped since the
    // model would allow 262144.
    const s = suggestTuning({
      hardware: hw([8192], 16384),
      useCase: 'chat',
      priority: 'balance',
      packBytes: 9000 * MIB,
    });
    expect(s.maxContext).toBe(8192);
    expect(s.warnings).toEqual([
      { code: 'vramTight', packMiB: 9000 },
      { code: 'contextCapped', requested: 262144, capped: 8192 },
    ]);
  });

  it('halves the cell budget with fp16 KV, capping context tighter than int8', () => {
    // 3 GB VRAM, pack 1800 MiB (<= 0.6 * 3072 = 1843.2): budget = 2826.24 −
    // 1800 − 700 = 326.24 MiB. fp16 (2112 B/cell) → 161973 cells → tier
    // 131072; int8 (1056 B/cell) → 323946 cells → tier 262144.
    const base: TuningInput = {
      hardware: hw([3072], 8192),
      useCase: 'chat',
      packBytes: 1800 * MIB,
    };
    const quality = suggestTuning({ ...base, priority: 'quality' });
    expect(quality.kv).toBe('fp16');
    expect(quality.maxContext).toBe(131072);
    expect(quality.warnings).toEqual([{ code: 'contextCapped', requested: 262144, capped: 131072 }]);

    const balance = suggestTuning({ ...base, priority: 'balance' });
    expect(balance.kv).toBe('int8');
    expect(balance.maxContext).toBe(262144);
    expect(balance.warnings).toEqual([]);
  });

  it('clamps to modelMaxContext even with plenty of headroom', () => {
    // 80 GB VRAM, 8 GiB pack: budget is enormous, but the model declares 16384.
    const s = suggestTuning({
      hardware: hw([81920]),
      useCase: 'chat',
      priority: 'balance',
      packBytes: 8192 * MIB,
      modelMaxContext: 16384,
    });
    expect(s.maxContext).toBe(16384);
    expect(s.warnings).toEqual([]);
  });

  it('lets the model clamp suppress contextCapped on a tight budget', () => {
    // Same tight setup as above (172061 cells available), but the model
    // declares 16384: min(cells, requested) = 16384 → capped == requested.
    const s = suggestTuning({
      hardware: hw([16384], 16384),
      useCase: 'chat',
      priority: 'balance',
      packBytes: 14200 * MIB,
      modelMaxContext: 16384,
    });
    expect(s.maxContext).toBe(16384);
    expect(s.warnings).toEqual([]);
  });
});

describe('rule 5 — pack-fit warnings', () => {
  // Boundary hardware: 25600 MiB VRAM → 0.92 * 25600 = 23552 MiB exactly
  // (fp-exact), RAM 16384 → spill limit = 23552 + 0.75 * 16384 = 35840 MiB
  // exactly. modelMaxContext 8192 keeps requested == engine minimum so
  // contextCapped never fires and the pack warnings stand alone.
  const edgeHw = hw([25600], 16384);
  const edgeBase = { hardware: edgeHw, useCase: 'chat' as const, priority: 'balance' as const, modelMaxContext: 8192 };

  it('treats a pack exactly at 92% VRAM as fitting — no warning', () => {
    const s = suggestTuning({ ...edgeBase, packBytes: 23552 * MIB }); // 24696061952 bytes
    expect(s.warnings).toEqual([]);
  });

  it('warns vramTight for a dense pack one byte over 92% VRAM', () => {
    const s = suggestTuning({ ...edgeBase, packBytes: 23552 * MIB + 1 }); // 24696061953 bytes
    expect(s.warnings).toEqual([{ code: 'vramTight', packMiB: 23552 }]); // rounded
  });

  it('warns ramSpill (not packTooBig) for a MoE pack at exactly the spill limit, vramTight for dense', () => {
    const atLimit = 35840 * MIB; // 37580963840 bytes = 23552 + 12288
    const moe = suggestTuning({ ...edgeBase, packBytes: atLimit, moe: true });
    expect(moe.warnings).toEqual([{ code: 'ramSpill', packMiB: 35840 }]);
    const dense = suggestTuning({ ...edgeBase, packBytes: atLimit });
    expect(dense.warnings).toEqual([{ code: 'vramTight', packMiB: 35840 }]);
  });

  it('warns packTooBig one byte over the spill limit', () => {
    const s = suggestTuning({ ...edgeBase, packBytes: 35840 * MIB + 1, moe: true });
    expect(s.warnings).toEqual([{ code: 'packTooBig', packMiB: 35840 }]);
  });

  it('rounds packMiB in warnings to integers', () => {
    // 8 GB VRAM → usable 7536.64 MiB; both packs are over it (vramTight).
    const down = suggestTuning({
      hardware: hw([8192], 16384),
      useCase: 'chat',
      priority: 'balance',
      packBytes: 9000.25 * MIB, // 9437446144 bytes
    });
    expect(down.warnings[0]).toEqual({ code: 'vramTight', packMiB: 9000 });
    const up = suggestTuning({
      hardware: hw([8192], 16384),
      useCase: 'chat',
      priority: 'balance',
      packBytes: 9000.75 * MIB, // 9437970432 bytes
    });
    expect(up.warnings[0]).toEqual({ code: 'vramTight', packMiB: 9001 });
  });

  it('orders warnings: pack-fit first, contextCapped last', () => {
    // 8 GB VRAM, 16 GB RAM: spill = 7536.64 + 12288 = 19824.64 MiB.
    // Dense pack 20000 MiB is over it → packTooBig; budget 0 → contextCapped.
    const s = suggestTuning({
      hardware: hw([8192], 16384),
      useCase: 'chat',
      priority: 'balance',
      packBytes: 20000 * MIB, // 20971520000 bytes
    });
    expect(s.warnings).toEqual([
      { code: 'packTooBig', packMiB: 20000 },
      { code: 'contextCapped', requested: 262144, capped: 8192 },
    ]);
  });

  it('keeps the no-GPU spill boundary exact (0.75 * 32768 = 24576)', () => {
    const base = {
      hardware: hw([], 32768),
      useCase: 'chat' as const,
      priority: 'balance' as const,
      modelMaxContext: 8192,
    };
    const at = suggestTuning({ ...base, packBytes: 24576 * MIB, moe: true }); // 25769803776 bytes
    expect(at.warnings).toEqual([{ code: 'ramSpill', packMiB: 24576 }]);
    const over = suggestTuning({ ...base, packBytes: 24576 * MIB + 1, moe: true });
    expect(over.warnings).toEqual([{ code: 'packTooBig', packMiB: 24576 }]);
    const denseAt = suggestTuning({ ...base, packBytes: 24576 * MIB });
    expect(denseAt.warnings).toEqual([{ code: 'vramTight', packMiB: 24576 }]);
  });
});

describe('no GPU detected (empty vramMiBs)', () => {
  it('falls back sanely for a dense pack: vramTight + 8192 context', () => {
    // totalVram 0 → usable 0; pack 8000 MiB is over it but within
    // spill (0.75 * 16384 = 12288). Dense budget 0 → context 8192.
    const s = suggestTuning({
      hardware: hw([], 16384),
      useCase: 'chat',
      priority: 'balance',
      packBytes: 8000 * MIB, // 8388608000 bytes
    });
    expect(s).toEqual({
      kv: 'int8',
      maxContext: 8192,
      maxRunning: 1,
      vision: 'off',
      warnings: [
        { code: 'vramTight', packMiB: 8000 },
        { code: 'contextCapped', requested: 262144, capped: 8192 },
      ],
    });
  });

  it('spills a MoE pack to RAM and keeps batch parallelism at 1', () => {
    const s = suggestTuning({
      hardware: hw([], 16384),
      useCase: 'batch',
      priority: 'balance',
      packBytes: 8000 * MIB,
      moe: true,
    });
    // No cards → hardware cap 1 even for batch; MoE budget = 0 − 700 <= 0 → 8192.
    expect(s.maxRunning).toBe(1);
    expect(s.maxContext).toBe(8192);
    expect(s.warnings).toEqual([
      { code: 'ramSpill', packMiB: 8000 },
      { code: 'contextCapped', requested: 262144, capped: 8192 },
    ]);
  });

  it('does not throw and suggests the requested tier without a pack', () => {
    const s = suggestTuning({
      hardware: hw([], 16384),
      useCase: 'chat',
      priority: 'balance',
      modelMaxContext: 32768,
    });
    expect(s.maxContext).toBe(32768);
    expect(s.warnings).toEqual([]);
  });

  it('warns packTooBig once the pack exceeds 75% of system RAM', () => {
    // 0.75 * 16384 = 12288 MiB; pack 13000 MiB fits nowhere.
    const s = suggestTuning({
      hardware: hw([], 16384),
      useCase: 'chat',
      priority: 'balance',
      packBytes: 13000 * MIB, // 13631488000 bytes
    });
    expect(s.warnings).toEqual([
      { code: 'packTooBig', packMiB: 13000 },
      { code: 'contextCapped', requested: 262144, capped: 8192 },
    ]);
  });
});

describe('purity', () => {
  it('does not mutate its input', () => {
    const input: TuningInput = {
      hardware: { vramMiBs: [16384, 8192], ramMiBs: 32768 },
      useCase: 'batch',
      priority: 'quality',
      packBytes: 14200 * MIB,
      modelMaxContext: 32768,
      modelSupportsVision: true,
      moe: true,
    };
    const before = structuredClone(input);
    suggestTuning(input);
    expect(input).toEqual(before);
  });

  it('is deterministic and returns fresh objects on every call', () => {
    const input: TuningInput = {
      hardware: hw([16384], 16384),
      useCase: 'chat',
      priority: 'balance',
      packBytes: 14200 * MIB,
    };
    const a = suggestTuning(input);
    const b = suggestTuning(input);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    expect(a.warnings).not.toBe(b.warnings);
  });
});

describe('output invariants', () => {
  it('always returns tiers, running counts and warning codes from the allowed sets', () => {
    const samples: TuningInput[] = [
      { hardware: hw([]), useCase: 'chat', priority: 'balance' },
      { hardware: hw([8192]), useCase: 'batch', priority: 'speed', packBytes: 9000 * MIB },
      { hardware: hw([16384, 16384]), useCase: 'coding', priority: 'quality', packBytes: 14200 * MIB },
      {
        hardware: hw([24576], 16384),
        useCase: 'vision',
        priority: 'quality',
        packBytes: 8192 * MIB,
        modelSupportsVision: true,
        modelMaxContext: 32768,
      },
      { hardware: hw([3072], 8192), useCase: 'chat', priority: 'quality', packBytes: 1800 * MIB, moe: true },
      { hardware: hw([81920], 65536), useCase: 'batch', priority: 'balance', modelMaxContext: 10000 },
      {
        hardware: hw([1024], 4096),
        useCase: 'chat',
        priority: 'balance',
        packBytes: 1200 * MIB,
        moe: true,
        modelMaxContext: 65536,
      },
      { hardware: hw([16384]), useCase: 'chat', priority: 'quality', packBytes: 20000 * MIB },
    ];
    for (const input of samples) {
      const s = suggestTuning(input);
      const label = `${input.useCase}/${input.priority}/${input.hardware.vramMiBs.join('+')}`;
      expect((CONTEXT_TIERS as readonly number[]).includes(s.maxContext), label).toBe(true);
      expect(s.maxRunning, label).toBeGreaterThanOrEqual(1);
      expect(s.maxRunning, label).toBeLessThanOrEqual(64);
      expect(['int8', 'fp16']).toContain(s.kv);
      expect(['off', 'dynamic']).toContain(s.vision);
      // At most one pack-fit warning, and contextCapped (if any) comes last.
      const packFit = s.warnings.filter((w) => w.code !== 'contextCapped');
      expect(packFit.length, label).toBeLessThanOrEqual(1);
      if (s.warnings.some((w) => w.code === 'contextCapped')) {
        expect(s.warnings[s.warnings.length - 1].code, label).toBe('contextCapped');
      }
      for (const w of s.warnings) {
        expect(['vramTight', 'ramSpill', 'packTooBig', 'contextCapped']).toContain(w.code);
      }
    }
  });
});