import type { CatalogModel, CatalogPack } from './catalog';
import { KNOWN_KV_FORMATS } from './catalog';

/**
 * Auto-sync of the model catalog with the upstream Basalt docs.
 *
 * The curated CATALOG in catalog.ts carries hand-written descriptions and
 * translations, but it goes stale whenever the engine team publishes a new
 * model. The Basalt docs ship a machine-readable `models.json` next to the
 * guides (id, type, context, inputs, HF pack URL, pack files). This module
 * merges that feed into the catalog at runtime: known models keep their
 * curated entries (matched by HF repo or by a normalized id), unknown ones
 * are appended with generated metadata. Offline, the feed is skipped and the
 * curated list is what the user sees.
 *
 * Pure logic (parse/match/build) lives here without electron imports so it is
 * unit-testable; the network fetch has a TTL cache and falls back to stale
 * results.
 */

/** One entry of docs/models/models.json, defensively parsed. */
export interface UpstreamModel {
  id: string;
  name: string;
  type: string; // 'moe' | 'dense' | ...
  maxContext: number;
  input: string[]; // 'text' | 'image' | 'video'
  pack: string; // Hugging Face repo URL
  packs: string[]; // pack file names
  guide?: string; // docs/models/<guide>.md
  /** The feed's `recommend.kv`: KV formats the docs recommend for this model.
   *  A subset of what the engine accepts — enough for the selector until the
   *  model gets a curated entry with the full list. */
  recommendKv?: string[];
}

const UPSTREAM_URL = 'https://raw.githubusercontent.com/jesdga95/basalt/main/docs/models/models.json';
const DOCS_BASE = 'https://github.com/jesdga95/basalt/blob/main/docs/models/';

/** 30 minutes — the Models tab remounts often, the feed changes rarely. */
const FEED_TTL_MS = 30 * 60_000;

/** Lowercase, alphanumerics only: 'ERNIE-5.5-Flash' and 'ernie55-flash'
 *  collapse to the same key, which is how curated entries are matched. */
export function normalizeId(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** 'https://huggingface.co/owner/repo' -> 'owner/repo'; '' when unparsable. */
export function repoFromPackUrl(url: string): string {
  const m = /^https?:\/\/huggingface\.co\/([^/]+\/[^/]+)/.exec(url.trim());
  return m ? m[1] : '';
}

/** Decimal spelling, matching the curated catalog ('262K' for 262144). */
export function humanContext(tokens: number): string {
  if (tokens >= 1e6) return `${Math.round(tokens / 1e6)}M`;
  if (tokens >= 1e3) return `${Math.round(tokens / 1e3)}K`;
  return String(tokens);
}

function slugId(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/\./g, '') // 'Hy4.1-flash' slugs to 'hy41-flash', not 'hy4-1-flash'
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'model'
  );
}

/** Unvalidated network JSON: keep only entries with the known shape.
 *  The feed is `{ "models": [...] }`; a bare array is accepted too. */
export function parseUpstreamModels(json: unknown): UpstreamModel[] {
  let arr: unknown = json;
  if (json !== null && typeof json === 'object' && !Array.isArray(json)) {
    arr = (json as { models?: unknown }).models;
  }
  if (!Array.isArray(arr)) return [];
  const out: UpstreamModel[] = [];
  for (const raw of arr) {
    if (raw === null || typeof raw !== 'object') continue;
    const e = raw as Record<string, unknown>;
    if (typeof e.id !== 'string' || typeof e.name !== 'string') continue;
    if (typeof e.pack !== 'string' || repoFromPackUrl(e.pack) === '') continue;
    const rec = (raw as Record<string, unknown>).recommend;
    const recKv =
      rec !== null && typeof rec === 'object' && Array.isArray((rec as { kv?: unknown }).kv)
        ? ((rec as { kv: unknown[] }).kv.filter((x): x is string => typeof x === 'string') as string[]).filter((x) =>
            (KNOWN_KV_FORMATS as readonly string[]).includes(x),
          )
        : undefined;
    out.push({
      id: e.id,
      name: e.name,
      pack: e.pack,
      type: typeof e.type === 'string' ? e.type : 'dense',
      maxContext: typeof e.maxContext === 'number' && e.maxContext > 0 ? e.maxContext : 0,
      input: Array.isArray(e.input) ? e.input.filter((x): x is string => typeof x === 'string') : [],
      packs: Array.isArray(e.packs) ? e.packs.filter((x): x is string => typeof x === 'string') : [],
      guide: typeof e.guide === 'string' ? e.guide : undefined,
      recommendKv: recKv && recKv.length > 0 ? recKv : undefined,
    });
  }
  return out;
}

/**
 * Catalog entries for upstream models the curated list does not know yet.
 * Match rules: same HF repo (covers e.g. the three Gemma variants living in
 * one curated entry) or same normalized id (covers id drift like
 * 'ERNIE-5.5-Flash' vs 'ernie55-flash').
 */
export function buildAutoModels(upstream: UpstreamModel[], curated: CatalogModel[]): CatalogModel[] {
  const known = new Set<string>();
  for (const c of curated) {
    if (c.repo) known.add('repo:' + c.repo.toLowerCase());
    known.add('id:' + normalizeId(c.id));
  }
  const out: CatalogModel[] = [];
  for (const u of upstream) {
    const repo = repoFromPackUrl(u.pack);
    if (known.has('repo:' + repo.toLowerCase()) || known.has('id:' + normalizeId(u.id))) continue;
    const ctx = u.maxContext > 0 ? humanContext(u.maxContext) : 'per pack';
    const kind = u.type === 'moe' ? 'MoE' : 'dense';
    const inputs = u.input.length > 0 ? u.input.join(' + ') : 'text';
    const packs: CatalogPack[] = u.packs.map((file, i) => ({
      file,
      size: -1, // refreshed from the HF API by the caller; -1 until then
      recommended: i === 0,
    }));
    out.push({
      id: slugId(u.id),
      name: u.name,
      repo,
      hfUrl: u.pack,
      docsUrl: u.guide ? DOCS_BASE + u.guide : DOCS_BASE,
      context: ctx,
      vision: u.input.includes('image'),
      video: u.input.includes('video'),
      moe: u.type === 'moe',
      description: `${u.name} in Basalt format: ${kind} model, ${ctx} context, ${inputs} input.`,
      packs,
      kvFormats: u.recommendKv ? { supported: u.recommendKv } : undefined,
    });
  }
  return out;
}

let feedCache: { models: UpstreamModel[]; at: number } | null = null;

/** Fetch the feed with a TTL cache; on failure serve stale results, else []. */
export async function fetchUpstreamModels(): Promise<UpstreamModel[]> {
  if (feedCache && Date.now() - feedCache.at < FEED_TTL_MS) return feedCache.models;
  try {
    const res = await fetch(UPSTREAM_URL, {
      headers: { 'User-Agent': 'basalt-hub' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Basalt docs feed: HTTP ${res.status}`);
    const models = parseUpstreamModels(await res.json());
    feedCache = { models, at: Date.now() };
    return models;
  } catch {
    return feedCache?.models ?? [];
  }
}