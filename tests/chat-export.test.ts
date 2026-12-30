import { describe, it, expect } from 'vitest';
import {
  buildConversationJson,
  buildConversationMarkdown,
  exportFileName,
  exportFilters,
  type ExportableConversation,
  type TFunc,
} from '../src/chatExport';
import {
  appendStreamChunk,
  filterConversations,
  sortByPinned,
  replyPreview,
  type ChatMessage,
  type Conversation,
} from '../src/components/chat/model';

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

// --- pure helpers extracted from ChatPage into src/components/chat/model.ts ---

describe('appendStreamChunk', () => {
  it('appends text to the trailing assistant message', () => {
    const prev: ChatMessage[] = [
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'Hel' },
    ];
    const next = appendStreamChunk(prev, { kind: 'text', text: 'lo' });
    expect(next).toHaveLength(2);
    expect(next[1].content).toBe('Hello');
  });

  it('is pure — never mutates prev or its message objects', () => {
    const prev: ChatMessage[] = [{ role: 'assistant', content: 'a', reasoning: 'r' }];
    const snapshot = JSON.parse(JSON.stringify(prev));
    const next = appendStreamChunk(prev, { kind: 'text', text: 'b' });
    expect(prev).toEqual(snapshot);
    expect(next).not.toBe(prev);
    expect(next[0]).not.toBe(prev[0]);
  });

  it('accumulates reasoning chunks separately from content', () => {
    let msgs: ChatMessage[] = [{ role: 'assistant', content: '' }];
    msgs = appendStreamChunk(msgs, { kind: 'reasoning', text: 'th' });
    msgs = appendStreamChunk(msgs, { kind: 'reasoning', text: 'ink' });
    msgs = appendStreamChunk(msgs, { kind: 'text', text: '!' });
    expect(msgs[0].reasoning).toBe('think');
    expect(msgs[0].content).toBe('!');
  });

  it('ignores chunks when there is no trailing assistant message', () => {
    const prev: ChatMessage[] = [{ role: 'user', content: 'hi' }];
    expect(appendStreamChunk(prev, { kind: 'text', text: 'x' })).toEqual(prev);
    expect(appendStreamChunk([], { kind: 'reasoning', text: 'x' })).toEqual([]);
  });

  it('does not touch earlier messages', () => {
    const prev: ChatMessage[] = [
      { role: 'user', content: 'q1' },
      { role: 'assistant', content: 'a1' },
      { role: 'user', content: 'q2' },
      { role: 'assistant', content: 'a2' },
    ];
    const next = appendStreamChunk(prev, { kind: 'text', text: '!' });
    expect(next.slice(0, 3)).toEqual(prev.slice(0, 3));
    expect(next[3].content).toBe('a2!');
  });
});

describe('replyPreview (system-notification body)', () => {
  it('collapses whitespace runs and trims the edges', () => {
    expect(replyPreview('  Раз\n\n  ответ\tтекст  ')).toBe('Раз ответ текст');
  });

  it('passes short replies through untouched', () => {
    expect(replyPreview('Короткий ответ')).toBe('Короткий ответ');
  });

  it('cuts long replies at the limit and adds an ellipsis', () => {
    const out = replyPreview('x'.repeat(200), 100);
    expect(out).toHaveLength(101);
    expect(out.endsWith('…')).toBe(true);
    expect(out.slice(0, 100)).toBe('x'.repeat(100));
  });

  it('trims trailing whitespace introduced by the cut', () => {
    expect(replyPreview(`${'y'.repeat(99)} zzz`, 100)).toBe(`${'y'.repeat(99)}…`);
  });

  it('returns an empty string for blank input (the caller falls back)', () => {
    expect(replyPreview('')).toBe('');
    expect(replyPreview('  \n\t ')).toBe('');
  });
});

describe('sortByPinned', () => {
  const conv = (id: string, over: Partial<Conversation> = {}): Conversation => ({
    id,
    title: id,
    updatedAt: 100,
    messages: [],
    ...over,
  });

  it('puts pinned conversations first, newest first within each group', () => {
    const list = [
      conv('a', { updatedAt: 300 }),
      conv('b', { updatedAt: 200, pinned: true }),
      conv('c', { updatedAt: 100 }),
      conv('d', { updatedAt: 400, pinned: true }),
    ];
    expect(sortByPinned(list).map((c) => c.id)).toEqual(['d', 'b', 'a', 'c']);
  });

  it('does not mutate the input list', () => {
    const list = [conv('a'), conv('b', { pinned: true })];
    sortByPinned(list);
    expect(list.map((c) => c.id)).toEqual(['a', 'b']);
  });
});

describe('filterConversations', () => {
  const conv = (id: string, msgTexts: string[], over: Partial<Conversation> = {}): Conversation => ({
    id,
    title: id,
    updatedAt: 100,
    messages: msgTexts.map((text) => ({ role: 'user' as const, content: text })),
    ...over,
  });

  it('matches titles and message content, case-insensitively', () => {
    const list = [conv('Alpha', ['hello world']), conv('Beta', ['goodbye']), conv('Gamma', ['say HELLO'])];
    expect(filterConversations(list, 'hello').map((c) => c.id)).toEqual(['Alpha', 'Gamma']);
    expect(filterConversations(list, 'BETA').map((c) => c.id)).toEqual(['Beta']);
  });

  it('keeps everything (pinned-first) for a blank query', () => {
    const list = [conv('a', [], { updatedAt: 10 }), conv('b', [], { pinned: true })];
    expect(filterConversations(list, '   ').map((c) => c.id)).toEqual(['b', 'a']);
  });

  it('returns an empty list when nothing matches', () => {
    expect(filterConversations([conv('a', ['x'])], 'zzz')).toEqual([]);
  });

  it('does not mutate the input list', () => {
    const list = [conv('a', []), conv('b', [], { pinned: true })];
    filterConversations(list, '');
    expect(list.map((c) => c.id)).toEqual(['a', 'b']);
  });
});