/**
 * Pure helpers for chat conversation export and the context-usage indicator.
 * No React, no Electron, no i18n runtime: the Markdown builder takes the page's
 * `t` function as a parameter so tests can stub it. Everything here is unit-
 * tested (tests/chat-export.test.ts, tests/chat-context.test.ts).
 */

/** Message shape the exporters need (ChatPage's ChatMessage is assignable). */
export interface ExportMessage {
  role: 'user' | 'assistant';
  content: string;
  /** data URLs of attached images (user messages only) */
  images?: string[];
  /** attached files (user messages only) — the export only shows their names */
  files?: { name: string; text?: string; truncated?: boolean }[];
}

/** Conversation shape the exporters need (ChatPage's Conversation is assignable). */
export interface ExportableConversation {
  id?: string;
  title: string;
  messages: ExportMessage[];
  updatedAt?: number;
  pinned?: boolean;
  systemPrompt?: string;
  summary?: string;
  summaryUpTo?: number;
}

/** Translation hook, same shape as i18n's `t`: (key, ...args) => string. */
export type TFunc = (key: string, ...args: (string | number)[]) => string;

/** Local YYYY-MM-DD (the export date is meant to be read by the user). */
function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Human-readable Markdown export: conversation title, export date, the
 * per-conversation system prompt (when set), then every message with a role
 * header. `now` is injectable for tests; defaults to the current time.
 */
export function buildConversationMarkdown(conv: ExportableConversation, t: TFunc, now: Date = new Date()): string {
  const lines: string[] = [`# ${conv.title}`, '', t('chat.exportedOn', localDate(now)), ''];
  const sys = conv.systemPrompt?.trim();
  if (sys) lines.push(`## ${t('chat.exportSysPrompt')}`, '', sys, '');
  for (const m of conv.messages) {
    lines.push(`**${m.role === 'user' ? t('chat.roleYou') : t('chat.roleModel')}:**`, '');
    if (m.images && m.images.length > 0) lines.push(`_${t('chat.exportImages', m.images.length)}_`, '');
    if (m.files && m.files.length > 0)
      lines.push(`_${t('chat.exportFiles', m.files.map((f) => f.name).join(', '))}_`, '');
    lines.push(m.content, '');
  }
  return lines.join('\n');
}

/** JSON export: the full stored conversation object, pretty-printed. */
export function buildConversationJson(conv: ExportableConversation): string {
  return JSON.stringify(conv, null, 2);
}

/**
 * Default file name: slugified title + extension. Letters of any script,
 * digits, spaces and hyphens survive; everything else is dropped, runs of
 * whitespace collapse to '-', the slug is capped at 40 chars and falls back
 * to 'chat' when nothing slugifiable remains.
 */
export function exportFileName(title: string, format: 'md' | 'json'): string {
  const safe =
    title
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 40)
      .replace(/^-+|-+$/g, '') || 'chat';
  return `${safe}.${format}`;
}

/** Save-dialog filters per export format. */
export function exportFilters(format: 'md' | 'json'): { name: string; extensions: string[] }[] {
  return format === 'json'
    ? [{ name: 'JSON', extensions: ['json'] }]
    : [{ name: 'Markdown', extensions: ['md'] }];
}

/**
 * Parse a human context size into a token count: '1M' → 1 000 000, '262K' →
 * 262 000, '131072' / 131072 pass through. SI multipliers (K = 10³, M = 10⁶,
 * G = 10⁹), case-insensitive, optional decimals ('1.5M'), surrounding/inner
 * spaces, underscores and commas ignored. Returns null for anything else —
 * callers must hide the indicator rather than guess.
 */
export function parseContextTokens(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  }
  if (typeof value !== 'string') return null;
  const m = /^(\d+(?:\.\d+)?)(k|m|g)?$/.exec(value.trim().toLowerCase().replace(/[\s,_]/g, ''));
  if (!m) return null;
  const mult = m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : m[2] === 'g' ? 1e9 : 1;
  const tokens = Math.round(parseFloat(m[1]) * mult);
  return tokens > 0 ? tokens : null;
}

/** Percent of the context used, capped at 100; null when the limit is unknown. */
export function contextUsagePercent(used: number, max: number): number | null {
  if (!(max > 0) || !(used >= 0)) return null;
  return Math.min(100, (used / max) * 100);
}

/** Token count with space-grouped thousands: 12345 → '12 345', 1e6 → '1 000 000'. */
export function fmtTokenCount(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Percent for display: one decimal when needed, no trailing '.0'. */
export function fmtPercent(pct: number): string {
  const r = Math.round(pct * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}