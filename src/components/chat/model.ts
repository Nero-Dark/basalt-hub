/**
 * Shared chat data model + pure helpers, extracted from ChatPage so the
 * sidebar components and the unit tests can use them without pulling in
 * React, Electron or i18n. No side effects here.
 */

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  stats?: string;
  /** data URLs of attached images (user messages only) */
  images?: string[];
  /** text extracted from attached files (user messages only) */
  files?: { name: string; text: string; truncated?: boolean }[];
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
  pinned?: boolean;
  systemPrompt?: string;
  /** running summary of the messages before `summaryUpTo` (context compaction) */
  summary?: string;
  /** number of leading messages covered by `summary` */
  summaryUpTo?: number;
}

/** One streamed engine chunk from window.basalt.onChatChunk. */
export interface ChatChunk {
  kind: 'text' | 'reasoning';
  text: string;
}

export const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

export const sortByPinned = (list: Conversation[]) =>
  [...list].sort(
    (a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false) || b.updatedAt - a.updatedAt,
  );

/** Title + message-content search; blank query keeps everything. Always pinned-first. */
export const filterConversations = (list: Conversation[], query: string): Conversation[] => {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? list.filter(
        (c) => c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)),
      )
    : list;
  return sortByPinned(filtered);
};

/**
 * Pure updater for onChatChunk: appends the chunk to the trailing assistant
 * message (never creates one, never touches earlier messages). Copy-then-
 * modify — `prev` and its message objects are not mutated, so React state
 * stays immutable even when chunks arrive between renders.
 */
export function appendStreamChunk(prev: ChatMessage[], chunk: ChatChunk): ChatMessage[] {
  const next = [...prev];
  const last = next[next.length - 1];
  if (last && last.role === 'assistant') {
    next[next.length - 1] =
      chunk.kind === 'reasoning'
        ? { ...last, reasoning: (last.reasoning ?? '') + chunk.text }
        : { ...last, content: last.content + chunk.text };
  }
  return next;
}