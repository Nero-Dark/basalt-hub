/**
 * Pure tuning rules for the future "tuning wizard": hardware facts + use case +
 * priority in, suggested engine settings out.
 *
 * This module is PURE by contract: no electron, no node:fs / node:child_process,
 * no network — plain TypeScript only. It lives in electron/lib so
 * tsconfig.electron.json type-checks it, and it must never import electron.
 * Deterministic: no Date, no randomness, no mutation of the input.
 */

export interface TuningHardware {
  /** Per-GPU-card VRAM in MiB (from nvidia-smi); may be empty (no GPU). */
  vramMiBs: number[];
  /** System RAM in MiB. */
  ramMiBs: number;
}

export type TuningUseCase = 'chat' | 'coding' | 'vision' | 'batch';
export type TuningPriority = 'speed' | 'balance' | 'quality';

export interface TuningInput {
  hardware: TuningHardware;
  useCase: TuningUseCase;
  priority: TuningPriority;
  /** Downloaded model pack size in bytes. */
  packBytes?: number;
  /** Context the model declares (hard clamp). */
  modelMaxContext?: number;
  modelSupportsVision?: boolean;
  /** MoE model: experts may spill to RAM. */
  moe?: boolean;
}

export type TuningWarning =
  | { code: 'vramTight'; packMiB: number }
  | { code: 'ramSpill'; packMiB: number }
  | { code: 'packTooBig'; packMiB: number }
  | { code: 'contextCapped'; requested: number; capped: number };

export interface TuningSuggestion {
  kv: 'int8' | 'fp16';
  /** Always one of CONTEXT_TIERS. */
  maxContext: number;
  /** Parallel slots, 1..64. */
  maxRunning: number;
  vision: 'off' | 'dynamic';
  warnings: TuningWarning[];
}

/** Context sizes the wizard may suggest, ascending. 8192 is the engine minimum
 *  we offer — even a model declaring less gets it. */
export const CONTEXT_TIERS = [8192, 16384, 32768, 65536, 131072, 262144] as const;

const MIB = 1048576;

/** Share of VRAM treated as usable for weights — the same headroom factor as
 *  the app's packFit heuristic in src/pages/ModelsPage.tsx (the 8% covers the
 *  KV cache, the arena and the desktop). */
const VRAM_HEADROOM = 0.92;

/** Share of system RAM a MoE pack may spill into — same packFit heuristic:
 *  a MoE pack "partly fits" when size <= 92% VRAM + 75% RAM. */
const RAM_SPILL_FACTOR = 0.75;

/** VRAM kept free for KV cache/slots: engine docs put the per-model
 *  vram-reserve floor at ~544-700 MiB on Windows. */
const KV_RESERVE_MIB = 700;

/** KV bytes per context cell — per-model estimates (typical GQA models;
 *  documented figures for Qwen4-35B-A3B): int8 halves the fp16 footprint. */
const KV_BYTES_PER_CELL_INT8 = 1056;
const KV_BYTES_PER_CELL_FP16 = 2112;

const MIN_CONTEXT = CONTEXT_TIERS[0]; // 8192 — the engine minimum we offer
const MAX_RUNNING_LIMIT = 64;

/** Tier boundaries for the parallel-slot cap. nvidia-smi reports total VRAM
 *  slightly BELOW the nominal GiB (a 16 GiB card reports 16303 MiB, not
 *  16384), so each boundary subtracts a 512 MiB shortfall — otherwise no real
 *  16 GiB card would ever reach the "16 GiB class" tier. */
const TIER_16_MIB = 16384 - 512; // 15872
const TIER_24_MIB = 24576 - 512; // 24064
const TIER_32_MIB = 32768 - 512; // 32256

/** Parallel-slot cap from TOTAL VRAM (multi-card sums up): < 16 GiB → 1,
 *  >= 16 GiB → 2, >= 24 GiB → 4, >= 32 GiB → 8. Two or more cards always get
 *  at least 2. Hard-clamped to 1..64. */
function hardwareRunningCap(vramMiBs: number[]): number {
  const total = vramMiBs.reduce((sum, mib) => sum + mib, 0);
  let cap = 1;
  if (total >= TIER_32_MIB) cap = 8;
  else if (total >= TIER_24_MIB) cap = 4;
  else if (total >= TIER_16_MIB) cap = 2;
  if (vramMiBs.length >= 2 && cap < 2) cap = 2; // multi-card floor
  return Math.min(MAX_RUNNING_LIMIT, Math.max(1, cap));
}

/** The wizard brain: pure, deterministic, never mutates `input`. */
export function suggestTuning(input: TuningInput): TuningSuggestion {
  const { hardware, useCase, priority } = input;
  const moe = input.moe === true;
  const totalVramMiB = hardware.vramMiBs.reduce((sum, mib) => sum + mib, 0);
  const packMiB = input.packBytes !== undefined ? input.packBytes / MIB : undefined;
  const warnings: TuningWarning[] = [];

  // Rule 1 — KV precision: int8 by default (engine docs recommend int8 for
  // Qwen4 — it halves KV VRAM). Upgrade to fp16 only when ALL hold: quality
  // priority, known pack size, pack <= 60% of total VRAM (real headroom),
  // not MoE. Quality users with headroom get the best KV precision.
  const fp16Allowed =
    priority === 'quality' &&
    packMiB !== undefined &&
    packMiB <= 0.6 * totalVramMiB &&
    !moe;
  const kv: 'int8' | 'fp16' = fp16Allowed ? 'fp16' : 'int8';

  // Rule 2 — vision: 'dynamic' only for a vision-capable model under the
  // vision use case; anything else stays off.
  const vision: 'off' | 'dynamic' =
    input.modelSupportsVision === true && useCase === 'vision' ? 'dynamic' : 'off';

  // Rule 3 — parallelism: only batch workloads raise maxRunning above 1;
  // chat/coding/vision UX is effectively single-turn.
  const maxRunning = useCase === 'batch' ? hardwareRunningCap(hardware.vramMiBs) : 1;

  // Rule 5 — pack-fit warnings (only when a pack size is known). Computed
  // before the context so the warning order is guaranteed:
  // packTooBig/ramSpill/vramTight first, then contextCapped.
  if (packMiB !== undefined) {
    const usableMiB = VRAM_HEADROOM * totalVramMiB;
    const spillLimitMiB = usableMiB + RAM_SPILL_FACTOR * hardware.ramMiBs;
    const roundedPackMiB = Math.round(packMiB);
    if (packMiB > spillLimitMiB) {
      // Fits nowhere — not even spilled across VRAM + RAM.
      warnings.push({ code: 'packTooBig', packMiB: roundedPackMiB });
    } else if (packMiB > usableMiB) {
      // Over VRAM: a dense pack simply does not fit (vramTight); a MoE pack
      // still works by spilling experts to RAM — slower (ramSpill).
      warnings.push(
        moe
          ? { code: 'ramSpill', packMiB: roundedPackMiB }
          : { code: 'vramTight', packMiB: roundedPackMiB },
      );
    }
  }

  // Rule 4 — context: hard-clamp to what the model declares, then shrink to
  // what the KV budget allows.
  const modelMax = input.modelMaxContext ?? Infinity;
  const allowed = CONTEXT_TIERS.filter((tier) => tier <= modelMax);
  // Model declaring less than the smallest tier → use the smallest tier
  // anyway; that is the engine minimum we offer.
  const requested = allowed.length > 0 ? Math.max(...allowed) : MIN_CONTEXT;

  let maxContext = requested;
  if (packMiB !== undefined) {
    // Without a pack size no KV estimate is possible: requested stands.
    const usableMiB = VRAM_HEADROOM * totalVramMiB;
    let kvBudgetMiB: number;
    if (packMiB <= usableMiB) {
      // Pack fits in VRAM: what is left after pack + reserve can hold KV.
      kvBudgetMiB = usableMiB - packMiB - KV_RESERVE_MIB;
    } else if (moe) {
      // Experts live in RAM, so the KV cache still gets the VRAM share.
      kvBudgetMiB = usableMiB - KV_RESERVE_MIB;
    } else {
      // Dense pack does not fit: no room for KV at all.
      kvBudgetMiB = 0;
    }

    const kvBytesPerCell = kv === 'fp16' ? KV_BYTES_PER_CELL_FP16 : KV_BYTES_PER_CELL_INT8;
    const maxCells = Math.floor((kvBudgetMiB * MIB) / kvBytesPerCell);
    const limit = Math.min(maxCells, requested);
    // Largest tier the KV budget can hold. Degenerate budgets (<= 0 MiB, or
    // too small for even one cell) leave no tier under the limit — fall back
    // to the engine minimum (8192), which is also the guard's intent.
    let capped: number = MIN_CONTEXT;
    for (const tier of CONTEXT_TIERS) {
      if (tier > limit) break;
      capped = tier;
    }
    maxContext = capped;
    if (capped < requested) {
      warnings.push({ code: 'contextCapped', requested, capped });
    }
  }

  return { kv, maxContext, maxRunning, vision, warnings };
}