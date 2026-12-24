/**
 * Pure document chunking + keyword search for the "chat with your documents"
 * feature (phase 1: no embeddings, no external services — everything runs
 * locally on plain TypeScript).
 *
 * PURE by contract: no electron, no node:fs, no network — plain TypeScript
 * only, so vitest can unit-test it in the node environment
 * (tests/documents-search.test.ts) and electron/lib/documents.ts can import
 * it without pulling in the electron runtime.
 */

/** A chunk as stored in the index. */
export interface DocChunk {
  /** file path relative to the indexed folder (slash separators on every OS) */
  file: string;
  /** zero-based chunk position inside the file */
  index: number;
  text: string;
}

/** A search result: the chunk plus its relevance score. */
export interface DocHit extends DocChunk {
  score: number;
}

// --------------------------------------------------------------------------
// tokenization
// --------------------------------------------------------------------------

/** Small stopword sets for the four app languages — just the most frequent
 *  function words; a wrong stopword costs far less than a query drowned in
 *  "the" and "и". Phase 1 keeps them deliberately short. */
const STOPWORDS = new Set<string>([
  // en
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'than', 'that', 'this',
  'these', 'those', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'of',
  'in', 'on', 'at', 'to', 'for', 'with', 'from', 'by', 'about', 'into', 'over',
  'under', 'between', 'out', 'off', 'again', 'once', 'here', 'there', 'when',
  'where', 'why', 'how', 'all', 'any', 'both', 'each', 'few', 'more', 'most',
  'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so',
  'too', 'very', 'can', 'will', 'just', 'should', 'now', 'what', 'which', 'who',
  // ru
  'и', 'в', 'во', 'не', 'что', 'он', 'на', 'я', 'с', 'со', 'как', 'а', 'то',
  'от', 'по', 'за', 'это', 'меня', 'нет', 'из', 'или', 'если', 'уже', 'свой',
  'ваш', 'мы', 'вы', 'она', 'оно', 'они', 'вас', 'для', 'при', 'над', 'под',
  'без', 'до', 'после', 'все', 'тебя', 'ему', 'ей', 'им', 'есть', 'был',
  'была', 'было', 'были', 'будет', 'но', 'да', 'же', 'бы', 'там', 'тут',
  'где', 'когда', 'почему', 'тоже', 'только', 'себя', 'один', 'ну', 'как',
  'какой', 'ничего', 'вот', 'быть', 'можно', 'нельзя',
  // es
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'o', 'en', 'de',
  'que', 'es', 'son', 'para', 'con', 'sin', 'por', 'sobre', 'entre', 'cuando',
  'donde', 'como', 'mas', 'menos', 'muy', 'tambien', 'solo', 'se', 'su', 'sus',
  'le', 'les', 'lo', 'nos', 'este', 'esta', 'esto', 'esa', 'eso', 'cual',
  'quien', 'porque', 'aunque', 'hasta', 'desde', 'según', 'contra', 'mí', 'ti',
]);

/** CJK ideographs + kana + hangul: scripts without whitespace word breaks. */
const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
/** Any run of letters/digits — the unit a language's tokenizer works on. */
const RUN_RE = /[\p{L}\p{N}]+/gu;

/**
 * Lowercase word tokenization for index + query:
 *  - latin/cyrillic runs → the lowercased word, stopwords and single
 *    characters dropped;
 *  - CJK runs → character bigrams (no word segmentation in phase 1; bigrams
 *    are the classic cheap compromise and match how users type short zh
 *    queries); a lone CJK character stays as itself.
 * Deterministic, allocation-light, no locale dependencies.
 */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const run of text.matchAll(RUN_RE)) {
    const s = run[0];
    // split the run into alternating CJK / non-CJK segments
    let buf = '';
    let bufCjk: boolean | null = null;
    const flush = () => {
      if (!buf || bufCjk === null) return;
      if (bufCjk) {
        if (buf.length === 1) out.push(buf);
        else for (let i = 0; i + 1 < buf.length; i++) out.push(buf.slice(i, i + 2));
      } else {
        const lower = buf.toLowerCase();
        if (lower.length >= 2 && !STOPWORDS.has(lower)) out.push(lower);
      }
      buf = '';
    };
    for (const ch of s) {
      const isCjk = CJK_RE.test(ch);
      if (bufCjk !== null && isCjk !== bufCjk) flush();
      bufCjk = isCjk;
      buf += ch;
    }
    flush();
  }
  return out;
}

// --------------------------------------------------------------------------
// chunking
// --------------------------------------------------------------------------

export interface ChunkOptions {
  /** target maximum chunk size in characters (default 1200 ≈ 300 tokens) */
  maxChars?: number;
  /** how many characters of the previous chunk repeat at the start of the
   *  next one so a sentence split across the boundary stays searchable
   *  (default 200, clamped to half of maxChars) */
  overlapChars?: number;
}

/**
 * Split a document text into searchable chunks: paragraph-aware greedy
 * packing up to maxChars, oversized paragraphs hard-split at the last space
 * before the limit, and a word-aligned overlap carried from the previous
 * chunk. Pure and deterministic — the same input always yields the same
 * chunks, which is what makes the persisted index stable across rebuilds.
 */
export function chunkText(text: string, opts: ChunkOptions = {}): string[] {
  const maxChars = Math.max(200, opts.maxChars ?? 1200);
  const overlap = Math.min(Math.max(0, opts.overlapChars ?? 200), Math.floor(maxChars / 2));

  // paragraphs, then oversized ones sliced at word boundaries
  const pieces: string[] = [];
  for (const para of text.split(/\n\s*\n/)) {
    const p = para.trim();
    if (!p) continue;
    if (p.length <= maxChars) {
      pieces.push(p);
      continue;
    }
    let rest = p;
    while (rest.length > maxChars) {
      let cut = rest.lastIndexOf(' ', maxChars);
      if (cut < maxChars * 0.5) cut = maxChars; // no space nearby: hard cut
      pieces.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trimStart();
    }
    if (rest) pieces.push(rest);
  }

  // greedily pack pieces into chunks; seed each new chunk with the previous
  // tail (word-aligned) so boundary sentences stay intact
  const chunks: string[] = [];
  let cur = '';
  for (const piece of pieces) {
    if (cur && cur.length + piece.length + 2 > maxChars) {
      chunks.push(cur.trim());
      let seed = '';
      if (overlap > 0) {
        const tail = cur.slice(-overlap);
        const space = tail.indexOf(' ');
        seed = space >= 0 ? tail.slice(space + 1) : tail;
      }
      cur = seed ? `${seed}\n\n${piece}` : piece;
    } else {
      cur = cur ? `${cur}\n\n${piece}` : piece;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}

// --------------------------------------------------------------------------
// search
// --------------------------------------------------------------------------

/**
 * Keyword search over the chunk index. Score of a chunk:
 *  - each distinct query token found in the chunk contributes its term
 *    frequency, saturated at 3 (a token repeated 30 times is not 10x more
 *    relevant than one repeated 3 times);
 *  - the sum is multiplied by coverage — the share of distinct query tokens
 *    the chunk actually contains — so a chunk matching every query word
 *    beats one matching a single frequent word.
 * Chunks with zero overlap score nothing and are dropped. Ties break by
 * file name then chunk index, so results are stable across runs.
 */
export function searchChunks(query: string, chunks: DocChunk[], topK = 5): DocHit[] {
  const qTokens = tokenize(query);
  if (qTokens.length === 0 || chunks.length === 0) return [];
  const unique = [...new Set(qTokens)];

  const scored: DocHit[] = [];
  for (const c of chunks) {
    const cTokens = tokenize(c.text);
    if (cTokens.length === 0) continue;
    const counts = new Map<string, number>();
    for (const t of cTokens) counts.set(t, (counts.get(t) ?? 0) + 1);
    let sum = 0;
    let present = 0;
    for (const t of unique) {
      const n = counts.get(t);
      if (n) {
        sum += Math.min(n, 3);
        present++;
      }
    }
    if (present === 0) continue;
    const coverage = present / unique.length;
    scored.push({ ...c, score: sum * (0.5 + 0.5 * coverage) });
  }
  scored.sort(
    (a, b) => b.score - a.score || (a.file < b.file ? -1 : a.file > b.file ? 1 : a.index - b.index),
  );
  return scored.slice(0, topK);
}

/**
 * Render hits as the context block injected into the chat prompt: each hit
 * under a `[file] (chunk N)` marker, clipped to maxCharsPerHit. The prompt
 * template that wraps this lives with the chat page — this helper only
 * produces the deterministic, testable part.
 */
export function formatHitsForPrompt(hits: DocHit[], maxCharsPerHit = 1200): string {
  return hits
    .map((h) => {
      const text = h.text.length > maxCharsPerHit ? `${h.text.slice(0, maxCharsPerHit)}…` : h.text;
      return `[${h.file} (chunk ${h.index})]\n${text}`;
    })
    .join('\n\n');
}