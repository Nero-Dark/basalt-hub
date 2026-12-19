import { describe, it, expect } from 'vitest';
import {
  buildConversationJson,
  buildConversationMarkdown,
  exportFileName,
  exportFilters,
  type ExportableConversation,
  type TFunc,
} from '../src/chatExport';

/** Stub translator: a recognizable marker per key, with its args appended. */
const t: TFunc = (key, ...args) => (args.length ? `${key}(${args.join('|')})` : key);

const conv: ExportableConversation = {
  id: 'c1',
  title: 'Hello world',
  updatedAt: 1734600000000,
  pinned: false,
  systemPrompt: 'You are a terse pirate.',
  messages: [
    { role: 'user', content: 'Ahoy!' },
    { role: 'assistant', content: 'Arr.' },
  ],
};

describe('buildConversationMarkdown', () => {
  it('starts with the title and the export date', () => {
    const md = buildConversationMarkdown(conv, t, new Date(2026, 11, 19, 12, 0, 0));
    expect(md.startsWith('# Hello world\n')).toBe(true);
    expect(md).toContain('chat.exportedOn(2026-12-19)');
  });

  it('includes the per-conversation system prompt when set', () => {
    const md = buildConversationMarkdown(conv, t, new Date(2026, 11, 19));
    expect(md).toContain('## chat.exportSysPrompt');
    expect(md).toContain('You are a terse pirate.');
  });

  it('omits the system prompt section when absent or blank', () => {
    expect(buildConversationMarkdown({ ...conv, systemPrompt: undefined }, t)).not.toContain(
      'chat.exportSysPrompt',
    );
    expect(buildConversationMarkdown({ ...conv, systemPrompt: '   ' }, t)).not.toContain(
      'chat.exportSysPrompt',
    );
  });

  it('renders every message with a role header, in order', () => {
    const md = buildConversationMarkdown(conv, t);
    const youIdx = md.indexOf('**chat.roleYou:**');
    const modelIdx = md.indexOf('**chat.roleModel:**');
    expect(youIdx).toBeGreaterThanOrEqual(0);
    expect(modelIdx).toBeGreaterThan(youIdx);
    expect(md.indexOf('Ahoy!')).toBeGreaterThan(youIdx);
    expect(md.indexOf('Arr.')).toBeGreaterThan(modelIdx);
  });

  it('notes attached images and files by count / name', () => {
    const withAtt: ExportableConversation = {
      ...conv,
      messages: [
        {
          role: 'user',
          content: 'see',
          images: ['data:image/png;base64,AAA', 'data:image/png;base64,BBB'],
          files: [{ name: 'notes.txt', text: 'hi' }],
        },
      ],
    };
    const md = buildConversationMarkdown(withAtt, t);
    expect(md).toContain('chat.exportImages(2)');
    expect(md).toContain('chat.exportFiles(notes.txt)');
  });

  it('keeps multi-line message content intact', () => {
    const md = buildConversationMarkdown(
      { ...conv, messages: [{ role: 'assistant', content: 'line1\nline2\n\nline4' }] },
      t,
    );
    expect(md).toContain('line1\nline2\n\nline4');
  });
});

describe('buildConversationJson', () => {
  it('exports the full stored conversation object, pretty-printed', () => {
    const json = buildConversationJson(conv);
    expect(JSON.parse(json)).toEqual(conv);
    expect(json).toContain('\n  "title": "Hello world"');
  });

  it('keeps compaction and pinning fields', () => {
    const c: ExportableConversation = { ...conv, summary: 'old stuff', summaryUpTo: 3, pinned: true };
    const parsed = JSON.parse(buildConversationJson(c));
    expect(parsed.summary).toBe('old stuff');
    expect(parsed.summaryUpTo).toBe(3);
    expect(parsed.pinned).toBe(true);
  });
});

describe('exportFileName', () => {
  it('slugifies the title', () => {
    expect(exportFileName('My First Chat!', 'md')).toBe('My-First-Chat.md');
  });

  it('collapses whitespace and strips unsupported punctuation', () => {
    expect(exportFileName('  hello   world  ??  ', 'json')).toBe('hello-world.json');
  });

  it('caps the slug at 40 characters', () => {
    expect(exportFileName('a'.repeat(60), 'md')).toBe(`${'a'.repeat(40)}.md`);
  });

  it('falls back to "chat" when nothing slugifiable remains', () => {
    expect(exportFileName('!!!', 'md')).toBe('chat.md');
    expect(exportFileName('', 'json')).toBe('chat.json');
    expect(exportFileName('— —', 'md')).toBe('chat.md');
  });

  it('keeps letters of non-latin scripts', () => {
    expect(exportFileName('Привет мир', 'md')).toBe('Привет-мир.md');
    expect(exportFileName('你好 世界', 'md')).toBe('你好-世界.md');
  });
});

describe('exportFilters', () => {
  it('offers the matching extension per format', () => {
    expect(exportFilters('md')).toEqual([{ name: 'Markdown', extensions: ['md'] }]);
    expect(exportFilters('json')).toEqual([{ name: 'JSON', extensions: ['json'] }]);
  });
});