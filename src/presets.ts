/**
 * Scenario presets for the Models tab + the shared "best pack for this
 * machine" heuristic.
 *
 * This module is PURE by contract: no React, no electron, no node — plain
 * TypeScript only, so vitest can unit-test it in the node environment
 * (tests/best-pack.test.ts, tests/presets.test.ts).
 *
 * The pack-fit tier math lives here (moved from src/pages/ModelsPage.tsx) so
 * that the per-pack fit badges and the "Best for your machine" ranking share
 * ONE implementation — never fork the 0.92 / 0.75 constants. electron/lib/
 * tuning.ts mirrors the same values (VRAM_HEADROOM / RAM_SPILL_FACTOR) for
 * its engine-settings suggestions.
 */

/** A catalog pack as it arrives from window.basalt.listCatalog (packs or
 *  packsLive): file name, byte size (-1 when unknown) and the curated flags.
 *  Structural so both shapes fit. */
export interface PackLike {
  file: string;
  size: number;
  recommended?: boolean;
}

export type PackFitTier = 'fits' | 'part' | 'ssd' | 'no';

export interface PackFit {
  tier: PackFitTier;
  /** Bytes of the pack that live in VRAM, in RAM and on NVMe. */
  vram: number;
  ram: number;
  nvme: number;
}

/** Share of VRAM treated as usable for weights — the 8% headroom covers the
 *  KV cache, the arena and the desktop. Same value as VRAM_HEADROOM in
 *  electron/lib/tuning.ts. */
export const VRAM_USABLE_FRACTION = 0.92;

/** Share of system RAM a MoE pack may spill into — leaves room for the OS.
 *  Same value as RAM_SPILL_FACTOR in electron/lib/tuning.ts. */
export const RAM_SPILL_FRACTION = 0.75;

/**
 * Placement of one pack on this machine: how many bytes go to VRAM, how many
 * to RAM and how many stay on NVMe. The engine tiers MoE experts VRAM → RAM →
 * SSD (it works, but slower the further from VRAM); a dense pack must fit in
 * VRAM, so anything over the line is simply too big.
 */
export function packFit(size: number, vramBytes: number, ramBytes: number, moe: boolean): PackFit | null {
  if (size <= 0 || vramBytes <= 0) return null;
  const usable = vramBytes * VRAM_USABLE_FRACTION;
  const vram = Math.min(size, usable);
  if (!moe) {
    return size <= usable ? { tier: 'fits', vram: size, ram: 0, nvme: 0 } : { tier: 'no', vram, ram: 0, nvme: 0 };
  }
  const rest = size - vram;
  const ram = Math.min(rest, ramBytes * RAM_SPILL_FRACTION);
  const nvme = rest - ram;
  const tier: PackFitTier = rest <= 0 ? 'fits' : nvme > 0 ? 'ssd' : 'part';
  return { tier, vram, ram, nvme };
}

/** Machine memory for the heuristic: total VRAM across GPUs + system RAM, in
 *  bytes (the gpu:fit IPC reports both in MiB). */
export interface MachineMemory {
  vramBytes: number;
  ramBytes: number;
}

/** Tier ordering: everything in VRAM is best, then VRAM + RAM (MoE experts
 *  spilled to RAM), then NVMe spill (works, slowest), then packs that do not
 *  fit at all. */
const TIER_RANK: Record<PackFitTier, number> = { fits: 0, part: 1, ssd: 2, no: 3 };

export interface RankedPack<T> {
  pack: T;
  fit: PackFit;
}

/**
 * Rank packs best-first for this machine.
 *
 * Heuristic (mirrored by tests/best-pack.test.ts):
 *  1. a pack that fits entirely in usable VRAM ('fits') wins;
 *  2. next, a pack that fits VRAM + usable RAM ('part' — MoE spill to RAM);
 *  3. NVMe spill ('ssd') is penalized but can still win when nothing better
 *     exists — the engine runs it, just slower;
 *  4. within one tier, the smaller download size wins (faster download, less
 *     disk).
 *
 * Packs that fit nowhere ('no' — a dense pack over the VRAM line cannot run
 * at all) and packs with an unknown size (-1) are excluded from the ranking.
 *
 * Returns a new array; the input is never mutated. Without machine data (no
 * GPU / gpuFit failed) the result is empty — callers must treat that as "no
 * recommendation", never as a crash.
 */
export function rankPacks<T extends PackLike>(packs: T[], machine: MachineMemory | null, moe: boolean): RankedPack<T>[] {
  if (!machine || machine.vramBytes <= 0) return [];
  const ranked: RankedPack<T>[] = [];
  for (const pack of packs) {
    const fit = packFit(pack.size, machine.vramBytes, machine.ramBytes, moe);
    if (fit) ranked.push({ pack, fit });
  }
  ranked.sort((a, b) => TIER_RANK[a.fit.tier] - TIER_RANK[b.fit.tier] || a.pack.size - b.pack.size);
  return ranked;
}

/**
 * The single pack to badge "Best for your machine", or null when there is no
 * defensible pick: no machine data (gpuFit failed / no GPU), no packs, no
 * pack with a known size, or nothing better than 'no' (dense pack over the
 * VRAM line). Returns null — never throws — so the page degrades gracefully.
 */
export function bestPackFile(packs: PackLike[], machine: MachineMemory | null, moe: boolean): string | null {
  const best = rankPacks(packs, machine, moe)[0];
  return best && best.fit.tier !== 'no' ? best.pack.file : null;
}

/** Pack preference for a scenario:
 *  - 'best': the machine heuristic above;
 *  - 'smallest': the smallest pack with a known size — a lighter, faster
 *    model for quick interactive use. */
export type PackPreference = 'best' | 'smallest';

export interface ScenarioPreset {
  id: string;
  /** i18n key of the localized name (the emoji is embedded in the translation,
   *  same convention as tuning.useCase.*). */
  nameKey: string;
  /** i18n key of the one-line description. */
  descKey: string;
  /** Target catalog model id (electron/lib/catalog.ts). Resolved against the
   *  loaded catalog at runtime; if the id drifts away the card is disabled
   *  with an explanatory note instead of breaking the UI. */
  modelId: string;
  packPref: PackPreference;
  /** Vision mode to turn on when activating, if the target model supports
   *  vision (only meaningful for vision-centric scenarios). */
  vision?: 'dynamic';
}

/**
 * Scenario presets shown near the top of the Models tab. The model ids are
 * the real catalog ids from electron/lib/catalog.ts; tests/presets.test.ts
 * verifies they still resolve. Rationale per preset:
 *
 * - coding → Qwen3.8-27B: dense model the catalog describes as "strong at
 *   reasoning and code"; its ~20 GB NVFP4 pack fits entirely in 24 GB VRAM.
 * - vision → Qwen4-35B-A3B: the flagship MoE with vision + video and 1M
 *   context; experts spill to RAM so it runs on 12–16 GB cards too.
 * - chat → Inkling 2 Mini: the catalog's "lightweight … fast and efficient"
 *   model, single ~18 GB pack — the quick interactive pick.
 * - roleplay → Gemma 4: multilingual conversational family with 262K context
 *   in three sizes (12B / 26B-A4B / 31B), so the best-pack heuristic can pick
 *   whichever size the machine can actually hold.
 */
export const SCENARIO_PRESETS: ScenarioPreset[] = [
  { id: 'coding', nameKey: 'presets.coding.name', descKey: 'presets.coding.desc', modelId: 'qwen38-27b', packPref: 'best' },
  {
    id: 'vision',
    nameKey: 'presets.vision.name',
    descKey: 'presets.vision.desc',
    modelId: 'qwen4-35b-a3b',
    packPref: 'best',
    vision: 'dynamic',
  },
  { id: 'chat', nameKey: 'presets.chat.name', descKey: 'presets.chat.desc', modelId: 'inkling2-mini', packPref: 'smallest' },
  { id: 'roleplay', nameKey: 'presets.roleplay.name', descKey: 'presets.roleplay.desc', modelId: 'gemma4', packPref: 'best' },
];

/**
 * Pick the pack a preset should act on.
 * 'smallest' → the smallest pack with a known size (a lighter/faster model).
 * Otherwise the machine heuristic. When neither yields a pick (gpuFit failed,
 * nothing fits, sizes unknown) fall back to the catalog's recommended pack
 * (or the first one) — the same default the model cards use — so a preset
 * degrades gracefully instead of going dead. null only for a model with no
 * packs at all.
 */
export function pickPresetPack(
  model: { packs: PackLike[]; moe: boolean },
  machine: MachineMemory | null,
  pref: PackPreference,
): string | null {
  if (pref === 'smallest') {
    let best: PackLike | null = null;
    for (const p of model.packs) {
      if (p.size > 0 && (!best || p.size < best.size)) best = p;
    }
    if (best) return best.file;
  }
  const best = bestPackFile(model.packs, machine, model.moe);
  if (best) return best;
  const rec = model.packs.find((p) => p.recommended) ?? model.packs[0];
  return rec?.file ?? null;
}