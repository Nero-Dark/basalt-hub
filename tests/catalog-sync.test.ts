import { describe, it, expect } from 'vitest';
import {
  normalizeId,
  repoFromPackUrl,
  humanContext,
  parseUpstreamModels,
  buildAutoModels,
} from '../electron/lib/catalog-sync';
import type { CatalogModel } from '../electron/lib/catalog';

const UPSTREAM = [
  {
    id: 'Mistral-5-Nano',
    name: 'Mistral-5-Nano',
    type: 'moe',
    maxContext: 1048576,
    input: ['text', 'image'],
    pack: 'https://huggingface.co/jesdga/Mistral-5-Nano-Basalt',
    packs: ['Mistral-5-Nano-Preview-MXFP4.basalt'],
    guide: 'mistral5.md',
  },
  {
    id: 'Gemma-4-12B',
    name: 'Gemma-4-12B',
    type: 'dense',
    maxContext: 262144,
    input: ['text'],
    pack: 'https://huggingface.co/jesdga/Gemma-4-Basalt',
    packs: ['Gemma-4-12B-it-F8.basalt'],
    guide: 'gemma4.md',
  },
  {
    id: 'DeepSeek-V4.1-Flash',
    name: 'DeepSeek V4.1 Flash',
    type: 'moe',
    maxContext: 1048576,
    input: ['text', 'image'],
    pack: 'https://huggingface.co/jesdga/DeepSeek-V4.1-Flash-1214-Basalt',
    packs: ['DeepSeek-V4.1-Flash-1214-UD-IQ1_M.basalt'],
    guide: 'deepseek41.md',
  },
  {
    id: 'ERNIE-5.5-Flash',
    name: 'ERNIE-5.5-Flash',
    type: 'moe',
    maxContext: 1048576,
    input: ['text'],
    pack: 'https://huggingface.co/florian862-art/ERNIE-5.5-Flash-Preview-Basalt',
    packs: ['ERNIE-5.5-Flash-Preview-MXFP4.basalt'],
    guide: 'ernie55.md',
  },
  {
    id: 'Hy4.1-flash',
    name: 'Hy4.1-flash',
    type: 'moe',
    maxContext: 1048576,
    input: ['text', 'image'],
    pack: 'https://huggingface.co/jesdga/Hy4.1-flash-Basalt',
    packs: ['Hy4.1-flash-NVFP4.basalt'],
    guide: 'hy41-flash.md',
  },
];

const CURATED: CatalogModel[] = [
  {
    id: 'gemma4',
    name: 'Gemma 4',
    repo: 'jesdga/Gemma-4-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Gemma-4-Basalt',
    docsUrl: '',
    context: '262K',
    vision: true,
    video: false,
    moe: false,
    description: 'curated',
    packs: [],
  },
  {
    id: 'deepseek-v41-flash',
    name: 'DeepSeek-V4.1-Flash',
    repo: 'jesdga/DeepSeek-V4.1-Flash-1017-Basalt',
    hfUrl: '',
    docsUrl: '',
    context: '1M',
    vision: true,
    video: false,
    moe: true,
    description: 'curated',
    packs: [],
  },
  {
    id: 'ernie55-flash',
    name: 'ERNIE-5.5-Flash',
    repo: 'florian862-art/ERNIE-5.5-Flash-Preview-Basalt',
    hfUrl: '',
    docsUrl: '',
    context: '1M',
    vision: false,
    video: false,
    moe: false,
    description: 'curated',
    packs: [],
  },
  {
    id: 'hy4-flash',
    name: 'Hy4-flash',
    repo: 'jesdga/Hy4-flash-Basalt',
    hfUrl: '',
    docsUrl: '',
    context: '1M',
    vision: true,
    video: false,
    moe: false,
    description: 'curated',
    packs: [],
  },
];

describe('normalizeId', () => {
  it('collapses id drift between curated and upstream spellings', () => {
    expect(normalizeId('ERNIE-5.5-Flash')).toBe('ernie55flash');
    expect(normalizeId('ernie55-flash')).toBe('ernie55flash');
    expect(normalizeId('Qwen3.8-27B')).toBe('qwen3827b');
    expect(normalizeId('qwen38-27b')).toBe('qwen3827b');
  });
});

describe('repoFromPackUrl', () => {
  it('extracts owner/repo', () => {
    expect(repoFromPackUrl('https://huggingface.co/jesdga/Mistral-5-Nano-Basalt')).toBe(
      'jesdga/Mistral-5-Nano-Basalt',
    );
  });
  it('returns empty for anything else', () => {
    expect(repoFromPackUrl('https://example.com/x/y')).toBe('');
    expect(repoFromPackUrl('')).toBe('');
  });
});

describe('humanContext', () => {
  it('formats token counts the way the catalog spells them', () => {
    expect(humanContext(1048576)).toBe('1M');
    expect(humanContext(262144)).toBe('262K');
    expect(humanContext(131072)).toBe('131K');
    expect(humanContext(512)).toBe('512');
  });
});

describe('parseUpstreamModels', () => {
  it('keeps well-formed entries only', () => {
    const parsed = parseUpstreamModels(UPSTREAM);
    expect(parsed.length).toBe(5);
    expect(parsed[0].guide).toBe('mistral5.md');
  });
  it('rejects non-arrays and junk', () => {
    expect(parseUpstreamModels(null)).toEqual([]);
    expect(parseUpstreamModels('nope')).toEqual([]);
    expect(parseUpstreamModels([{ id: 'x' }, 42, null])).toEqual([]);
  });
  it('unwraps the { models: [...] } envelope the feed uses', () => {
    expect(parseUpstreamModels({ models: UPSTREAM }).length).toBe(5);
    expect(parseUpstreamModels({ models: 'nope' })).toEqual([]);
  });
  it('defaults missing optional fields', () => {
    const [one] = parseUpstreamModels([
      {
        id: 'a',
        name: 'A',
        pack: 'https://huggingface.co/o/r',
      },
    ]);
    expect(one.type).toBe('dense');
    expect(one.input).toEqual([]);
    expect(one.packs).toEqual([]);
    expect(one.guide).toBeUndefined();
  });
});

describe('buildAutoModels', () => {
  const auto = buildAutoModels(parseUpstreamModels(UPSTREAM), CURATED);

  it('adds only models the curated list does not know', () => {
    // gemma matched by repo, deepseek/ernie by normalized id, hy4-flash by id
    expect(auto.map((m) => m.id)).toEqual(['mistral-5-nano', 'hy41-flash']);
  });

  it('builds complete entries with generated metadata', () => {
    const m = auto[0];
    expect(m.name).toBe('Mistral-5-Nano');
    expect(m.repo).toBe('jesdga/Mistral-5-Nano-Basalt');
    expect(m.hfUrl).toBe('https://huggingface.co/jesdga/Mistral-5-Nano-Basalt');
    expect(m.docsUrl).toBe('https://github.com/jesdga95/basalt/blob/main/docs/models/mistral5.md');
    expect(m.context).toBe('1M');
    expect(m.moe).toBe(true);
    expect(m.vision).toBe(true);
    expect(m.video).toBe(false);
    expect(m.description).toContain('MoE model, 1M context, text + image input');
    expect(m.packs).toEqual([{ file: 'Mistral-5-Nano-Preview-MXFP4.basalt', size: -1, recommended: true }]);
  });

  it('maps video input to the video flag', () => {
    const withVideo = parseUpstreamModels([
      {
        ...UPSTREAM[0],
        id: 'Muse-X',
        input: ['text', 'video'],
      },
    ]);
    const [m] = buildAutoModels(withVideo, []);
    expect(m.vision).toBe(false);
    expect(m.video).toBe(true);
  });
});

describe('recommend.kv', () => {
  it('parses the recommended formats and drops unknown ones', () => {
    const [one] = parseUpstreamModels([
      {
        id: 'a',
        name: 'A',
        pack: 'https://huggingface.co/o/r',
        recommend: { kv: ['fp8', 'q4_0', 42, 'nvfp4'] },
      },
    ]);
    expect(one.recommendKv).toEqual(['fp8', 'nvfp4']);
  });

  it('leaves recommendKv undefined when absent, empty or malformed', () => {
    const [one] = parseUpstreamModels([{ id: 'a', name: 'A', pack: 'https://huggingface.co/o/r' }]);
    expect(one.recommendKv).toBeUndefined();
    const [two] = parseUpstreamModels([{ id: 'b', name: 'B', pack: 'https://huggingface.co/o/r', recommend: { kv: [] } }]);
    expect(two.recommendKv).toBeUndefined();
    const [three] = parseUpstreamModels([{ id: 'c', name: 'C', pack: 'https://huggingface.co/o/r', recommend: 'nope' }]);
    expect(three.recommendKv).toBeUndefined();
  });

  it('gives auto models a kvFormats list from the feed recommendation', () => {
    const parsed = parseUpstreamModels([
      {
        id: 'Muse-Glimmer-1.5-30B',
        name: 'Muse Glimmer 1.5',
        type: 'dense',
        pack: 'https://huggingface.co/jesdga/Muse-Glimmer-1.5-Basalt',
        packs: ['Muse-Glimmer-1.5-30B-NVFP4.basalt'],
        recommend: { kv: ['int8', 'fp8'] },
      },
    ]);
    const [m] = buildAutoModels(parsed, []);
    expect(m.kvFormats).toEqual({ supported: ['int8', 'fp8'] });
  });

  it('auto models without a recommendation carry no kvFormats', () => {
    const parsed = parseUpstreamModels([{ id: 'x', name: 'X', pack: 'https://huggingface.co/o/r' }]);
    const [m] = buildAutoModels(parsed, []);
    expect(m.kvFormats).toBeUndefined();
  });
});