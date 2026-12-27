import { describe, it, expect } from 'vitest';
import {
  tokenize,
  chunkText,
  searchChunks,
  formatHitsForPrompt,
  type DocChunk,
} from '../electron/lib/documents-search';

const chunk = (file: string, index: number, text: string): DocChunk => ({ file, index, text });

/** 48 three-char words (a01..a48) joined with spaces — 191 chars per group. */
const words = (prefix: string) =>
  Array.from({ length: 48 }, (_, i) => `${prefix}${String(i + 1).padStart(2, '0')}`).join(' ');

describe('tokenize', () => {
  it('lowercases words and drops english stopwords + single characters', () => {
    expect(tokenize('The Quick BROWN fox and the dog')).toEqual(['quick', 'brown', 'fox', 'dog']);
    expect(tokenize('a b cd')).toEqual(['cd']);
  });

  it('drops russian stopwords', () => {
    expect(tokenize('это тест и проверка модели')).toEqual(['тест', 'проверка', 'модели']);
  });

  it('splits CJK runs into character bigrams', () => {
    expect(tokenize('我们测试模型')).toEqual(['我们', '们测', '测试', '试模', '模型']);
  });

  it('handles mixed scripts in one run sequence (gpt-4o модель)', () => {
    expect(tokenize('gpt-4o модель')).toEqual(['gpt', '4o', 'модель']);
  });

  it('empty input yields no tokens', () => {
    expect(tokenize('')).toEqual([]);
    expect(tokenize('!!! ??? ...')).toEqual([]);
  });
});

describe('chunkText', () => {
  it('empty text yields no chunks', () => {
    expect(chunkText('')).toEqual([]);
    expect(chunkText('   \n\n  ')).toEqual([]);
  });

  it('a short document stays one chunk, trimmed', () => {
    expect(chunkText('  hello world  ')).toEqual(['hello world']);
  });

  it('packs paragraphs greedily and carries a word-aligned overlap', () => {
    // 48 three-char words + 47 spaces = 191 chars per paragraph; maxChars 200
    // forces one paragraph per chunk and a seeded overlap from the previous tail
    const p1 = words('a');
    const p2 = words('b');
    const p3 = words('c');
    const chunks = chunkText(`${p1}\n\n${p2}\n\n${p3}`, { maxChars: 200, overlapChars: 50 });
    expect(chunks.length).toBe(3);
    expect(chunks[0]).toBe(p1);
    // chunk 2 starts with the tail of chunk 1 (seed) and ends with p2
    expect(chunks[1]).toContain('a48');
    expect(chunks[1]).toContain('b48');
    expect(chunks[1].indexOf('a48')).toBeLessThan(chunks[1].indexOf('b01'));
    // chunk 3 carries p2's tail and then p3
    expect(chunks[2]).toContain('b48');
    expect(chunks[2]).toContain('c01');
    // overlap never explodes the chunk size beyond maxChars + overlap slack
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(200 + 50 + 4);
  });

  it('hard-splits an oversized paragraph at word boundaries', () => {
    const para = Array.from({ length: 800 }, (_, i) => `token${i}`).join(' '); // ~5600 chars
    const chunks = chunkText(para, { maxChars: 1200, overlapChars: 0 });
    expect(chunks.length).toBeGreaterThanOrEqual(4);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(1200 + 4);
      expect(c).not.toMatch(/\s+$/);
    }
    // every token survives the split somewhere
    const all = chunks.join(' ');
    expect(all).toContain('token0');
    expect(all).toContain('token799');
  });

  it('overlap=0 means no carried tail', () => {
    const chunks = chunkText(`${words('a')}\n\n${words('b')}`, { maxChars: 200, overlapChars: 0 });
    expect(chunks.length).toBe(2);
    expect(chunks[1].startsWith('b01')).toBe(true);
  });
});

describe('searchChunks', () => {

  it('finds the chunk that actually contains the query terms', () => {
    const chunks = [
      chunk('a.txt', 0, 'intro about general stuff'),
      chunk('a.txt', 1, 'the quantum transformer architecture details'),
      chunk('b.txt', 0, 'cooking recipes pasta'),
    ];
    const hits = searchChunks('quantum transformer architecture', chunks);
    expect(hits.length).toBe(1);
    expect(hits[0].file).toBe('a.txt');
    expect(hits[0].index).toBe(1);
    expect(hits[0].score).toBeGreaterThan(0);
  });

  it('coverage decides: a chunk matching every query word beats a partial one', () => {
    const chunks = [
      chunk('x.txt', 0, 'quantum transformer bananas smoothie'),
      chunk('x.txt', 1, 'quantum transformer reactor core'),
    ];
    const hits = searchChunks('quantum transformer bananas', chunks);
    expect(hits[0].index).toBe(0);
    expect(hits[1].index).toBe(1);
    expect(hits[0].score).toBeGreaterThan(hits[1].score);
  });

  it('term frequency saturates: a 10x chunk is barely ahead of a 3x chunk', () => {
    const chunks = [
      chunk('s.txt', 0, 'kilo kilo kilo'),
      chunk('s.txt', 1, Array.from({ length: 10 }, () => 'kilo').join(' ')),
    ];
    const hits = searchChunks('kilo', chunks);
    expect(hits.length).toBe(2);
    // BM25 saturation + length normalization: repeating the word 10 times
    // buys only a few percent over 3 times, never a multiples-of-3 leap
    const [top, rest] = hits; // sorted by score, descending
    expect(top.score).toBeGreaterThan(0);
    expect(rest.score).toBeGreaterThan(0);
    expect(top.score / rest.score).toBeLessThan(1.15);
  });

  it('rare terms dominate common ones (idf)', () => {
    const chunks = [
      chunk('c.txt', 0, 'internet connectivity basics'),
      chunk('c.txt', 1, 'router firmware update'),
      chunk('c.txt', 2, 'internet speed tests'),
      chunk('c.txt', 3, 'internet security basics'),
    ];
    const hits = searchChunks('router internet', chunks);
    // 'router' appears in one chunk of four, 'internet' in three — the chunk
    // with the rare term must outrank the common-term-only chunks
    expect(hits[0].index).toBe(1);
    expect(hits.length).toBe(4);
  });

  it('respects topK and sorts by score descending', () => {
    const chunks = [1, 2, 3, 4, 5].map((i) => chunk('n.txt', i, `alpha beta gamma word${i} extra filler text here`));
    const hits = searchChunks('alpha beta gamma', chunks, 2);
    expect(hits.length).toBe(2);
    expect(hits[0].score).toBeGreaterThanOrEqual(hits[1].score);
  });

  it('ties break by file name then chunk index (stable across input order)', () => {
    const text = 'kilo delta echo foxtrot';
    const hits = searchChunks('kilo', [chunk('b.txt', 0, text), chunk('a.txt', 0, text)]);
    expect(hits.map((h) => h.file)).toEqual(['a.txt', 'b.txt']);
  });

  it('degrades gracefully: empty query, no chunks, no matches', () => {
    expect(searchChunks('', [chunk('a.txt', 0, 'text')])).toEqual([]);
    expect(searchChunks('kilo', [])).toEqual([]);
    expect(searchChunks('zebra', [chunk('a.txt', 0, 'kilo watt')])).toEqual([]);
  });

  it('never mutates the input', () => {
    const chunks = [chunk('a.txt', 0, 'kilo watt'), chunk('b.txt', 0, 'echo mike')];
    const before = JSON.stringify(chunks);
    searchChunks('kilo', chunks);
    expect(JSON.stringify(chunks)).toBe(before);
  });
});

describe('formatHitsForPrompt', () => {
  it('renders [file (chunk N)] markers and clips long hits', () => {
    const hits = searchChunks('kilo', [chunk('doc.txt', 2, 'kilo ' + 'x'.repeat(2000))], 1);
    const out = formatHitsForPrompt(hits, 100);
    expect(out.startsWith('[doc.txt (chunk 2)]\n')).toBe(true);
    expect(out.length).toBeLessThan(200);
    expect(out.endsWith('…')).toBe(true);
  });

  it('empty hit list yields an empty string', () => {
    expect(formatHitsForPrompt([])).toBe('');
  });
});