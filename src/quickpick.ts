/**
 * "Pick it for me" heuristic for the Models tab: rank the WHOLE catalog
 * (model x pack) for one machine + use case + priority and hand back a single
 * suggestion, so a newcomer can press one button instead of comparing packs
 * by hand.
 *
 * PURE by contract: no React, no electron, no node — plain TypeScript only,
 * so vitest can unit-test it in the node environment (tests/quickpick.test.ts).
 * The pack-fit tier math is NOT re-implemented here: packFit / MachineMemory
 * come from src/presets.ts, the single source of truth for the 0.92 / 0.75
 * constants (same rule as that file's header states).
 */
import { packFit, type MachineMemory, type PackLike } from './presets';

/** A catalog model as quickpick sees it. Structural so both the real catalog
 *  shape and test fixtures fit. */
export interface QuickPickModel {
  id: string;
  name: string;
  /** Hugging Face repo; empty = manual conversion only, always skipped. */
  repo: string;
  vision: boolean;
  moe: boolean;
  packs: PackLike[];
}

export type QuickPickUseCase = 'chat' | 'coding' | 'vision' | 'batch';
export type QuickPickPriority = 'speed' | 'balance' | 'quality';

export interface QuickPickInput {
  models: QuickPickModel[];
  /** null or zero VRAM → no recommendation (graceful degradation, never a throw). */
  machine: MachineMemory | null;
  useCase: QuickPickUseCase;
  priority: QuickPickPriority;
  /** Pack file names already on disk. A within-tier tie-breaker bonus, never
   *  a filter and never enough to jump a fit tier. */
  downloadedFiles?: string[];
}

export interface QuickPickResult {
  modelId: string;
  modelName: string;
  packFile: string;
  /** Bytes of the pack that live in VRAM / RAM / NVMe (from packFit). */
  vram: number;
  ram: number;
  nvme: number;
  tier: 'fits' | 'part' | 'ssd';
  size: number;
}

/** Same ordering as the private TIER_RANK in presets.ts: everything in VRAM
 *  beats VRAM + RAM spill, which beats NVMe spill. 'no' never reaches here —
 *  packFit already excluded it. */
const TIER_RANK: Record<'fits' | 'part' | 'ssd', number> = { fits: 0, part: 1, ssd: 2 };

/** Larger than any realistic pack size in bytes (the biggest catalog pack is
 *  a few hundred GB), smaller than one tier step (1e12): the bonus reorders
 *  candidates inside a tier but can never promote a worse-fitting pack. */
const DOWNLOADED_BONUS = 1e11;

/** One tier step must dominate every size/bonus term combined. */
const TIER_STEP = 1e12;

/**
 * Rank every (model, pack) pair and return the best single suggestion, or
 * null when there is no defensible pick: no machine data, no catalog model
 * with a known-size pack that fits, or a vision request with no vision model
 * that fits. Deterministic: equal scores fall back to the model name.
 *
 * Scoring (lower is better):
 *  1. fit tier dominates — fits < part < ssd (packFit's verdict);
 *  2. priority decides within a tier:
 *     - speed   → the smaller pack (faster download, less disk, usually a
 *                 lighter model);
 *     - quality → the biggest pack that still lands in the same tier (size is
 *       a weak proxy for model capability, but within one tier it is the
 *       honest signal the catalog offers);
 *     - balance → biggest among 'fits', smallest among spill tiers;
 *  3. a pack already on disk gets a within-tier bonus — the user keeps what
 *     they downloaded when the rest is a wash.
 *
 * Use-case notes: 'vision' hard-filters to vision-capable models (a vision
 * request on a non-vision model is never the right answer); 'chat', 'coding'
 * and 'batch' differ only in engine settings (see electron/lib/tuning.ts),
 * not in which model fits, so they share the ranking above.
 */
export function quickPick(input: QuickPickInput): QuickPickResult | null {
  const { models, machine, useCase, priority, downloadedFiles } = input;
  if (!machine || machine.vramBytes <= 0) return null;
  const downloaded = new Set(downloadedFiles ?? []);

  let best: { score: number; result: QuickPickResult } | null = null;
  for (const m of models) {
    if (!m.repo) continue; // manual conversion only — nothing to download
    if (useCase === 'vision' && !m.vision) continue;
    for (const p of m.packs) {
      if (p.size <= 0) continue; // unknown size — not rankable
      const fit = packFit(p.size, machine.vramBytes, machine.ramBytes, m.moe);
      if (!fit || fit.tier === 'no') continue; // dense pack over the VRAM line cannot run
      const tierPart = TIER_RANK[fit.tier] * TIER_STEP;
      const sizePart =
        priority === 'speed'
          ? p.size
          : priority === 'quality'
            ? -p.size
            : fit.tier === 'fits'
              ? -p.size
              : p.size;
      const downloadedPart = downloaded.has(p.file) ? -DOWNLOADED_BONUS : 0;
      const score = tierPart + sizePart + downloadedPart;
      const result: QuickPickResult = {
        modelId: m.id,
        modelName: m.name,
        packFile: p.file,
        vram: fit.vram,
        ram: fit.ram,
        nvme: fit.nvme,
        tier: fit.tier,
        size: p.size,
      };
      if (!best || score < best.score || (score === best.score && m.name < best.result.modelName)) {
        best = { score, result };
      }
    }
  }
  return best ? best.result : null;
}