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

/** Engine-reported token usage: prompt (input) + completion (output). */
export interface TokenUsage {
  prompt: number;
  completion: number;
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
  /** cumulative engine-reported token usage across all replies in this conversation */
  tokens?: TokenUsage;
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

/**
 * One-line preview of a reply for the system notification: collapse all
 * whitespace runs, trim, and cut to `limit` characters with an ellipsis.
 * Blank input gives '' — the caller then falls back to a generic body.
 */
export function replyPreview(text: string, limit = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > limit ? `${flat.slice(0, limit).trimEnd()}…` : flat;
}

/**
 * Compact token count for badges and list rows: 999 -> '999', 1234 -> '1.2K',
 * 1_500_000 -> '1.5M' (one decimal, K/M suffixes).
 */
export function fmtTokens(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(n);
}

/**
 * Sum a delta into a base usage. Always returns a NEW object — neither
 * `base` nor `delta` is mutated; an undefined base counts as zero.
 */
export function addTokens(base: TokenUsage | undefined, delta: TokenUsage): TokenUsage {
  return {
    prompt: (base?.prompt ?? 0) + delta.prompt,
    completion: (base?.completion ?? 0) + delta.completion,
  };
}

/**
 * The persistCurrent accumulation step, extracted as a pure function so it
 * can be unit-tested without React: fold the engine-reported delta of the
 * finished reply into the usage already stored on the conversation. No
 * pending delta (null/undefined) -> keep `existing` untouched.
 */
export function accumulateTokens(
  existing: TokenUsage | undefined,
  delta: TokenUsage | null | undefined,
): TokenUsage | undefined {
  if (!delta) return existing;
  return addTokens(existing, delta);
}