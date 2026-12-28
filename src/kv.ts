/** KV cache format helpers shared by the Models page and the tuning wizard.
 *
 *  The Basalt engine accepts a fixed set of formats (fp16, fp8, int8, nvfp4,
 *  k8v4, k8v5, f32) but each model architecture only takes some of them — the
 *  engine refuses another model's values by name. The catalog carries the
 *  per-model list in `kvFormats` (curated entries: the engine's own declaration;
 *  feed-added models: the docs' `recommend.kv`). When a model has no known
 *  list — an unknown model, or one that takes no `--kv` flag at all — the
 *  selector falls back to the generic three. */

export type KvMode = 'fp16' | 'fp8' | 'int8' | 'nvfp4' | 'k8v4' | 'k8v5' | 'f32';

export interface KvFormats {
  supported: string[];
  default?: string;
  experimental?: string[];
}

export const FALLBACK_KV: KvFormats = { supported: ['int8', 'fp8', 'fp16'] };

export function kvFormatsFor(m: { kvFormats?: KvFormats } | null | undefined): KvFormats {
  return m?.kvFormats ?? FALLBACK_KV;
}

/** The preselected value: int8 when the model takes it (the hub's memory-
 *  saving recommendation), else the engine's default, else the first
 *  supported format. */
export function preferredKv(f: KvFormats): KvMode {
  if (f.supported.includes('int8')) return 'int8';
  if (f.default && f.supported.includes(f.default)) return f.default as KvMode;
  return (f.supported[0] as KvMode | undefined) ?? 'int8';
}

/** Keep a picked format inside the model's supported list. */
export function clampKv(f: KvFormats, kv: string): KvMode {
  return f.supported.includes(kv) ? (kv as KvMode) : preferredKv(f);
}
