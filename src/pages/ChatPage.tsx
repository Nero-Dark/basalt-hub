import { useEffect, useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import go from 'highlight.js/lib/languages/go';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import php from 'highlight.js/lib/languages/php';
import python from 'highlight.js/lib/languages/python';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import 'highlight.js/styles/github-dark.css';

// highlight.js core + the languages LLM answers actually use: the full
// package ships ~190 grammars and weighs a megabyte minified, while the chat
// tab only needs the handful below. Languages outside this list degrade to
// plain text — highlightElement never throws on an unknown grammar.
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('c', c);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('csharp', csharp);
hljs.registerLanguage('css', css);
hljs.registerLanguage('diff', diff);
hljs.registerLanguage('dockerfile', dockerfile);
hljs.registerLanguage('go', go);
hljs.registerLanguage('ini', ini);
hljs.registerLanguage('java', java);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('php', php);
hljs.registerLanguage('python', python);
hljs.registerLanguage('ruby', ruby);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('yaml', yaml);
import { useT } from '../i18n';
import type { Settings, ServerStatus, PromptPreset } from '../App';
import { renderReleaseNotes } from '../markdown';
import {
  appendStreamChunk,
  filterConversations,
  sortByPinned,
  uid,
  accumulateTokens,
  fmtTokens,
  replyPreview,
  type ChatMessage,
  type Conversation,
  type TokenUsage,
} from '../components/chat/model';
import ConversationSidebar from '../components/chat/ConversationSidebar';
import ContextMeter from '../components/chat/ContextMeter';
import PromptsPanel, { type PresetForm } from '../components/chat/PromptsPanel';
import {
  buildConversationJson,
  buildConversationMarkdown,
  contextUsagePercent,
  exportFileName,
  exportFilters,
  parseContextTokens,
} from '../chatExport';

// file attachments: how many, how big, which extensions
const MAX_DOCS = 3;
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const DOC_EXTS = ['txt', 'md', 'csv', 'json', 'log', 'pdf'];
const fileExt = (name: string) => (name.split('.').pop() ?? '').toLowerCase();
const fmtSize = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

// RAG (phase 1): "chat with your documents" — local keyword search over a
// user-picked folder. Local mirrors of the main-process shapes
// (electron/lib/documents.ts); the renderer talks to it only through window.basalt.
// NB: the `docs` state above is the CHAT ATTACHMENT list — unrelated to this.
interface RagStatus {
  folder: string;
  indexedAt: number;
  files: number;
  chunkCount: number;
}
interface RagIndexResult {
  ok: boolean;
  error?: string;
  folder?: string;
  files?: number;
  chunkCount?: number;
  limited?: boolean;
}
interface RagHit {
  file: string;
  index: number;
  text: string;
  score: number;
}

/**
 * Markdown view with syntax highlighting (highlight.js) and a copy button on
 * every code block. Highlighting runs only once the message is complete —
 * re-highlighting on every streamed chunk would jank long answers.
 */
function MarkdownView({ text, highlight }: { text: string; highlight: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // model output is untrusted HTML source: parse markdown, then sanitize before inject
  const html = useMemo(() => renderReleaseNotes(text), [text]);

  useEffect(() => {
    if (!highlight) return;
    const root = ref.current;
    if (!root) return;
    root.querySelectorAll<HTMLPreElement>('pre').forEach((pre) => {
      const code = pre.querySelector('code');
      if (!code) return;
      if (!code.classList.contains('hljs')) hljs.highlightElement(code);
      if (pre.querySelector('.code-copy')) return;
      const btn = document.createElement('button');
      btn.className = 'code-copy';
      btn.type = 'button';
      btn.title = 'Copy';
      btn.textContent = '⧉';
      btn.addEventListener('click', () => {
        window.basalt.copyText(code.textContent ?? '');
        btn.textContent = '✓';
        setTimeout(() => {
          btn.textContent = '⧉';
        }, 1200);
      });
      pre.appendChild(btn);
    });
  }, [html, highlight]);

  return <div className="markdown-body" ref={ref} dangerouslySetInnerHTML={{ __html: html }} />;
}

export default function ChatPage({
  settings,
  serverStatus,
  goSetup,
  active,
}: {
  settings: Settings;
  serverStatus: ServerStatus;
  goSetup: () => void;
  /** Whether the chat tab is the currently visible page (App knows the active
   *  tab; this page stays mounted while hidden). Drives the "reply finished"
   *  system notification: a reply completing while another tab is active (or
   *  the window unfocused) pings the user instead of passing silently. */
  active: boolean;
}) {
  const t = useT();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [models, setModels] = useState<{ id: string; contextLength?: number }[]>([]);
  // catalog models — the last-resort context source (their 'context' label,
  // e.g. '1M'); fetched lazily only when neither the engine nor the settings
  // give a context limit for the selected model
  const [catalog, setCatalog] = useState<{ id: string; name: string; repo?: string; context?: string }[] | null>(null);
  const catalogTriedRef = useRef(false);
  const [model, setModel] = useState('');
  const [showParams, setShowParams] = useState(false);
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(32768);
  const [effort, setEffort] = useState('none');
  const [images, setImages] = useState<string[]>([]);
  const [docs, setDocs] = useState<{ name: string; size: number; text: string; truncated: boolean }[]>([]);
  const [docsBusy, setDocsBusy] = useState(false);
  const [fileErr, setFileErr] = useState('');
  // conversation list helpers
  const [query, setQuery] = useState('');
  const [customTitles, setCustomTitles] = useState<Set<string>>(new Set());
  const [exportMsg, setExportMsg] = useState('');
  // a conversation switch attempted while a reply streams (counter — each
  // attempt restarts the fade-out timer); the switch itself is blocked
  const [switchBlocked, setSwitchBlocked] = useState(0);
  // transient note about context compaction (green = done, red = failed)
  const [compactNote, setCompactNote] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);
  // editing / regenerating
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  // message copy feedback (index of the message whose button shows ✓)
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  // windowed rendering: long conversations render only the tail for speed
  const [visibleCount, setVisibleCount] = useState(60);
  // system prompt
  const [showPrompt, setShowPrompt] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [presetSel, setPresetSel] = useState('');
  // RAG: documents panel state (see the Rag* types above)
  const [showDocs, setShowDocs] = useState(false);
  const [ragStatus, setRagStatus] = useState<RagStatus | null>(null);
  const [ragOn, setRagOn] = useState(false);
  const [ragBusy, setRagBusy] = useState(false);
  const [ragNote, setRagNote] = useState('');
  // saved prompt presets (persisted in app settings) + which one is active
  const [prompts, setPrompts] = useState<PromptPreset[]>(settings.prompts ?? []);
  const [activePresetId, setActivePresetId] = useState(() => localStorage.getItem('chat-active-preset') ?? '');
  const [showPrompts, setShowPrompts] = useState(false);
  // add/edit form for a preset; id null = creating a new one
  const [presetForm, setPresetForm] = useState<PresetForm | null>(null);
  // engine-reported prompt token counts per conversation (context meter), latest known wins
  const [convUsage, setConvUsage] = useState<Record<string, number>>({});
  // token usage of the reply that just finished, waiting for persistCurrent to
  // fold it into the conversation totals. persistCurrent reads it but never
  // clears it — StrictMode double-invokes the setState updater that calls
  // persistCurrent, and the delta must survive both runs; the ref is reset
  // when the next stream starts instead (see runCompletion).
  const tokensDeltaRef = useRef<TokenUsage | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const streamingRef = useRef(false);
  const currentIdRef = useRef<string | null>(null);
  // is the chat tab the visible page right now? (the once-registered event
  // handlers read this when a reply finishes, to decide about the notification)
  const activeRef = useRef(active);
  // text of the current reply accumulated from the stream chunks — the system
  // notification previews it; reset whenever a new stream starts
  const replyTextRef = useRef('');
  // event handlers registered once must always reach the LATEST persist logic
  // (a plain closure would keep the mount-time state: currentId, prompt, pins…)
  const persistRef = useRef<(msgs: ChatMessage[], convId?: string) => Promise<void>>(async () => {});
  // smart conversation titles: never retitle the same conversation twice
  const titledRef = useRef<Set<string>>(new Set());
  const maybeTitleRef = useRef<(msgs: ChatMessage[]) => void>(() => {});
  // context compaction: event handlers reach the latest logic through refs,
  // and a guard keeps summaries from overlapping each other
  const compactRef = useRef<(promptTokens: number) => void>(() => {});
  const compactingRef = useRef(false);
  // async file reading appends one chip at a time; keep a mirror to count against
  const docsRef = useRef<{ name: string; size: number; text: string; truncated: boolean }[]>([]);

  // state mirrors for the once-registered event handlers — assigned in
  // effects, never during render (StrictMode double-invokes renders)
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    streamingRef.current = streaming;
  }, [streaming]);
  useEffect(() => {
    currentIdRef.current = currentId;
  }, [currentId]);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  useEffect(() => {
    docsRef.current = docs;
  }, [docs]);

  // RAG: restore the indexed-folder status on mount; an existing index means
  // the user opted in before, so document search stays on
  useEffect(() => {
    window.basalt
      .docsStatus()
      .then((s) => {
        if (s) {
          setRagStatus(s as RagStatus);
          setRagOn(true);
        }
      })
      .catch(() => {});
  }, []);

  // attachment errors explain themselves for a few seconds, then fade out
  useEffect(() => {
    if (!fileErr) return;
    const id = setTimeout(() => setFileErr(''), 6000);
    return () => clearTimeout(id);
  }, [fileErr]);

  // the compaction note fades out the same way
  useEffect(() => {
    if (!compactNote) return;
    const id = setTimeout(() => setCompactNote(null), 6000);
    return () => clearTimeout(id);
  }, [compactNote]);

  // the export confirmation fades out the same way (timer cleaned up on
  // unmount — a bare setTimeout could setState after the page is gone)
  useEffect(() => {
    if (!exportMsg) return;
    const id = setTimeout(() => setExportMsg(''), 3000);
    return () => clearTimeout(id);
  }, [exportMsg]);

  // a switch attempt blocked by a running stream explains itself for a moment
  useEffect(() => {
    if (!switchBlocked) return;
    const id = setTimeout(() => setSwitchBlocked(0), 2500);
    return () => clearTimeout(id);
  }, [switchBlocked]);

  // message-copy feedback fades out on its own
  useEffect(() => {
    if (copiedIdx === null) return;
    const id = setTimeout(() => setCopiedIdx(null), 1200);
    return () => clearTimeout(id);
  }, [copiedIdx]);

  // the active preset survives conversation/model switches (and tab switches) — remember it
  useEffect(() => {
    if (activePresetId) localStorage.setItem('chat-active-preset', activePresetId);
    else localStorage.removeItem('chat-active-preset');
  }, [activePresetId]);

  // the settings prop can be stale (this page has no onSettingsChanged callback):
  // re-read the preset list from the main process on mount
  useEffect(() => {
    let alive = true;
    window.basalt.getSettings().then((s) => {
      if (alive) setPrompts(((s as Settings).prompts ?? []));
    });
    return () => {
      alive = false;
    };
  }, []);

  const savePrompts = (next: PromptPreset[]) => {
    setPrompts(next);
    void window.basalt.saveSettings({ prompts: next });
  };

  const savePresetForm = () => {
    if (!presetForm) return;
    const name = presetForm.name.trim();
    const text = presetForm.text.trim();
    if (!name || !text) return;
    if (presetForm.id) {
      savePrompts(prompts.map((p) => (p.id === presetForm.id ? { ...p, name, text } : p)));
    } else {
      savePrompts([...prompts, { id: uid(), name, text }]);
    }
    setPresetForm(null);
  };

  const deletePreset = (id: string) => {
    savePrompts(prompts.filter((p) => p.id !== id));
    if (activePresetId === id) setActivePresetId('');
    setPresetForm((f) => (f && f.id === id ? null : f));
  };

  const presetText = (key: string): string => {
    if (key === 'coder') return t('chat.presetCoder');
    if (key === 'translator') return t('chat.presetTranslator');
    if (key === 'eli5') return t('chat.presetEli5');
    return '';
  };

  useEffect(() => {
    window.basalt.listConversations().then((list) => {
      const convs = sortByPinned(list as Conversation[]);
      setConversations(convs);
      // Auto-open a conversation only when none is open yet. This effect also
      // re-runs on a language switch (t changes identity) and the page now
      // stays mounted across tab switches — re-opening the first conversation
      // there would yank the user out of the one they are in, dropping the
      // unsaved exchange with it.
      if (convs.length > 0 && !currentIdRef.current) openConversation(convs[0]);
    });

    const offChunk = window.basalt.onChatChunk((c) => {
      // pure copy-then-modify updater (see model.ts) — never mutates `prev`
      if (c.kind === 'text') replyTextRef.current += c.text;
      setMessages((prev) => appendStreamChunk(prev, c));
    });
    const offDone = window.basalt.onChatDone((info) => {
      setStreaming(false);
      // remember the engine's real usage for this conversation — persistCurrent
      // (called right below) folds the pending delta into the stored totals
      const pt = typeof info.promptTokens === 'number' && info.promptTokens > 0 ? info.promptTokens : 0;
      const ct = typeof info.completionTokens === 'number' && info.completionTokens > 0 ? info.completionTokens : 0;
      if (pt > 0 || ct > 0) tokensDeltaRef.current = { prompt: pt, completion: ct };
      // remember the engine's own prompt-token count for this conversation (context meter)
      if (typeof info.promptTokens === 'number' && info.promptTokens > 0) {
        const id = currentIdRef.current;
        if (id) setConvUsage((prev) => ({ ...prev, [id]: info.promptTokens as number }));
        // the engine's real token count is also the compaction trigger
        compactRef.current(info.promptTokens);
      }
      const stats =
        info.tokensPerSec !== undefined ? t('chat.stats', info.totalTokens ?? '?', info.tokensPerSec) : undefined;
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last && last.role === 'assistant' && stats) {
          next[next.length - 1] = { ...last, stats };
        }
        persistRef.current(next);
        maybeTitleRef.current(next);
        return next;
      });
      // the user is not looking at the chat (another tab is active, or the
      // window is minimized/unfocused): let a system notification deliver the
      // finished reply. A deliberate stop (the Stop button) never pings.
      if (!info.stopped && (!activeRef.current || !document.hasFocus())) {
        void window.basalt.chatNotifyDone({
          title: t('chat.notifyTitle'),
          body: replyPreview(replyTextRef.current) || t('chat.notifyBody'),
        });
      }
    });
    const offErr = window.basalt.onChatError((err) => {
      setStreaming(false);
      setError(err);
      persistRef.current(messagesRef.current);
    });
    return () => {
      offChunk();
      offDone();
      offErr();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  useEffect(() => {
    if (serverStatus.state === 'ready') {
      window.basalt.listServerModels().then((res) => {
        const r = res as { ok: boolean; models: { id: string; contextLength?: number }[] };
        if (r.ok && r.models.length > 0) {
          setModels(r.models);
          setModel((prev) => (prev && r.models.some((m) => m.id === prev) ? prev : r.models[0].id));
        }
      });
    }
  }, [serverStatus.state]);

  useEffect(() => {
    if (models.length > 0 && !model) setModel(models[0].id);
  }, [models, model]);

  // lazy catalog fetch for the context indicator: only when the selected model
  // has no context limit from the engine's model list nor from the settings
  useEffect(() => {
    if (catalog || catalogTriedRef.current || !model) return;
    const sm = models.find((m) => m.id === model);
    const am = settings.activatedModels.find((a) => a.alias === model);
    if ((sm?.contextLength ?? 0) > 0 || (am?.maxContext ?? 0) > 0) return;
    catalogTriedRef.current = true;
    let alive = true;
    window.basalt
      .listCatalog()
      .then((res) => {
        if (alive) setCatalog((res as { id: string; name: string; repo?: string; context?: string }[]) ?? null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [catalog, models, settings.activatedModels, model]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  const persistCurrent = async (msgs: ChatMessage[], convId?: string) => {
    const id = convId ?? currentId;
    if (!id || msgs.length === 0) return;
    const existing = conversations.find((c) => c.id === id);
    // fold the engine-reported usage of the finished reply into the totals
    // (read-only consume — the ref is cleared when the next stream starts)
    const tokens = accumulateTokens(existing?.tokens, tokensDeltaRef.current);
    const autoTitle = msgs.find((m) => m.role === 'user')?.content.slice(0, 48) || '…';
    const conv: Conversation = {
      id,
      title: (customTitles.has(id) || titledRef.current.has(id)) && existing ? existing.title : autoTitle,
      messages: msgs,
      updatedAt: Date.now(),
      pinned: existing?.pinned ?? false,
      systemPrompt: systemPrompt.trim() || undefined,
      // compaction state lives on the conversation and survives every persist
      summary: existing?.summary,
      summaryUpTo: existing?.summaryUpTo,
      // engine-reported token usage, accumulated across every reply
      tokens,
    };
    await window.basalt.saveConversation(conv as never);
    setConversations((prev) => {
      // compaction may have written summary fields while this save was in
      // flight — keep the freshest values instead of the stale snapshot
      const cur = prev.find((c) => c.id === id);
      const merged: Conversation = {
        ...conv,
        summary: cur?.summary ?? conv.summary,
        summaryUpTo: cur?.summaryUpTo ?? conv.summaryUpTo,
        // unlike summary, only this function writes tokens and conv.tokens
        // already includes the pending delta — the freshest state value is
        // merely the fallback for when this persist had nothing new
        tokens: conv.tokens ?? cur?.tokens,
      };
      return sortByPinned([merged, ...prev.filter((c) => c.id !== id)]);
    });
  };

  // after the FIRST exchange completes, ask the model for a short conversation title
  const maybeTitle = (msgs: ChatMessage[]) => {
    const id = currentId;
    if (!id || !model || customTitles.has(id) || titledRef.current.has(id)) return;
    if (msgs.length !== 2) return;
    const [u, a] = msgs;
    if (u.role !== 'user' || a.role !== 'assistant' || !a.content.trim()) return;
    titledRef.current.add(id);
    window.basalt
      .generateTitle({ model, userText: u.content, replyText: a.content })
      .then((r) => {
        const res = r as { ok: boolean; title?: string };
        if (!res.ok || !res.title) return;
        setConversations((prev) => {
          const updated = prev.map((c) => (c.id === id ? { ...c, title: res.title! } : c));
          const target = updated.find((c) => c.id === id);
          if (target) window.basalt.saveConversation(target as never);
          return sortByPinned(updated);
        });
      })
      .catch(() => {});
  };

  /**
   * Context compaction. When the engine reports the prompt has grown past ~75%
   * of the model's context limit, fold the older messages into a short summary:
   * the full history stays in the chat view and on disk, but only the summary
   * plus a recent tail (user-aligned, under ~35% of the context) go to the
   * engine on the next turns.
   */
  const compact = (promptTokens: number) => {
    const id = currentId;
    if (!id || !model || compactingRef.current) return;
    const sm = models.find((m) => m.id === model);
    const max =
      sm?.contextLength ?? settings.activatedModels.find((a) => a.alias === model)?.maxContext ?? 0;
    if (max <= 0 || promptTokens < max * 0.75) return;
    const msgs = messagesRef.current;
    const conv = conversations.find((c) => c.id === id);
    const upTo = conv?.summaryUpTo ?? 0;
    if (msgs.length - upTo < 4) return; // too few unfolded messages to be worth it

    // keep a recent tail under ~35% of the context (≈4 chars per token);
    // the tail must start at a user message so request/reply pairs stay intact
    const budget = max * 0.35 * 4;
    let chars = 0;
    let tailStart = -1;
    for (let i = msgs.length - 1; i >= upTo; i--) {
      const m = msgs[i];
      chars += m.content.length + (m.files?.reduce((a, f) => a + f.text.length, 0) ?? 0);
      if (m.role === 'user') {
        tailStart = i;
        if (chars > budget) break;
      }
    }
    if (tailStart <= upTo || tailStart - upTo < 2) return; // nothing sensible to fold

    // transcript of the messages being folded; attachments are clipped so the
    // summary request itself stays small
    const clip = (m: ChatMessage) => {
      const fileText = m.files?.map((f) => `[${f.name}]\n${f.text.slice(0, 2000)}`).join('\n') ?? '';
      return `${m.content.slice(0, 4000)}${fileText ? `\n${fileText}` : ''}`.trim();
    };
    let transcript = msgs
      .slice(upTo, tailStart)
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${clip(m)}`)
      .join('\n\n');
    if (conv?.summary) transcript = `${t('chat.compactPrev')}\n${conv.summary}\n\n${transcript}`;

    compactingRef.current = true;
    window.basalt
      .chatComplete({
        model,
        messages: [
          { role: 'system', content: t('chat.compactSystem') },
          { role: 'user', content: t('chat.compactUser', transcript) },
        ],
        maxTokens: 768,
        temperature: 0.3,
      })
      .then((r) => {
        const res = r as { ok: boolean; text?: string; error?: string };
        if (!res.ok || !res.text?.trim()) throw new Error(res.error ?? 'empty summary');
        const summary = res.text.trim();
        setConversations((prev) => {
          const updated = prev.map((c) => (c.id === id ? { ...c, summary, summaryUpTo: tailStart } : c));
          const target = updated.find((c) => c.id === id);
          if (target) window.basalt.saveConversation(target as never);
          return updated;
        });
        setCompactNote({ text: t('chat.compacted', tailStart - upTo), kind: 'ok' });
      })
      .catch(() => {
        setCompactNote({ text: t('chat.compactFailed'), kind: 'err' });
      })
      .finally(() => {
        compactingRef.current = false;
      });
  };

  // event handlers registered once must reach the LATEST persist/title/compact
  // logic: re-point the refs after every commit — never during render, so a
  // double-invoked render cannot corrupt them
  useEffect(() => {
    persistRef.current = persistCurrent;
    maybeTitleRef.current = maybeTitle;
    compactRef.current = compact;
  });

  const openConversation = (c: Conversation) => {
    // switching mid-stream would let the running reply's chunks land in the
    // NEW conversation and persist under its id — block until it finishes
    if (streamingRef.current) {
      setSwitchBlocked((n) => n + 1);
      return;
    }
    setCurrentId(c.id);
    setMessages(c.messages);
    setSystemPrompt(c.systemPrompt ?? '');
    setPresetSel('');
    setEditingIdx(null);
    setVisibleCount(60);
    setError('');
  };

  const newConversation = () => {
    // same race as openConversation: a running stream belongs to this conversation
    if (streamingRef.current) {
      setSwitchBlocked((n) => n + 1);
      return;
    }
    const id = uid();
    setCurrentId(id);
    setMessages([]);
    setInput('');
    setImages([]);
    setDocs([]);
    setSystemPrompt('');
    setPresetSel('');
    setEditingIdx(null);
    setError('');
  };

  const deleteConversation = async (id: string) => {
    // same race as switching: the running stream belongs to this conversation
    if (id === currentIdRef.current && streamingRef.current) {
      setSwitchBlocked((n) => n + 1);
      return;
    }
    await window.basalt.deleteConversation(id);
    setConversations((prev) => prev.filter((c) => c.id !== id));
    setConvUsage((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    if (currentId === id) {
      setCurrentId(null);
      setMessages([]);
    }
  };

  const togglePin = (id: string) => {
    setConversations((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c));
      const target = next.find((c) => c.id === id);
      if (target) window.basalt.saveConversation(target as never);
      return sortByPinned(next);
    });
  };

  const renameConversation = (c: Conversation) => {
    const next = window.prompt(t('chat.renamePrompt'), c.title);
    if (!next || !next.trim()) return;
    setCustomTitles((prev) => new Set(prev).add(c.id));
    setConversations((prev) => {
      const updated = prev.map((x) => (x.id === c.id ? { ...x, title: next.trim() } : x));
      const target = updated.find((x) => x.id === c.id);
      if (target) window.basalt.saveConversation(target as never);
      return sortByPinned(updated);
    });
  };

  const buildApiMessages = (history: ChatMessage[], ragContext?: string) => {
    // when this conversation has a compaction summary, send only the recent
    // tail (the summary covers everything before it); the full history never
    // leaves the machine, it just stops being re-sent to the engine
    const conv = conversations.find((c) => c.id === currentIdRef.current);
    const sumUpTo = conv?.summaryUpTo ?? 0;
    const sumText = conv?.summary;
    const useSummary = !!sumText && sumUpTo > 0 && history.length > sumUpTo;
    const tail = useSummary ? history.slice(sumUpTo) : history;
    const list: { role: string; content: unknown }[] = tail
      .filter(
        (m) =>
          m.content.trim().length > 0 ||
          (m.images && m.images.length > 0) ||
          (m.files && m.files.length > 0),
      )
      .map((m) => {
        // attached files travel as delimited text blocks inside the user message
        const blocks =
          m.role === 'user' && m.files && m.files.length > 0
            ? m.files.map((f) => `[${t('chat.fileBlockNote', f.name)}]\n---\n${f.text}\n---`).join('\n\n')
            : '';
        if (m.role === 'user' && m.images && m.images.length > 0) {
          // OpenAI vision format: text + file text + image_url parts (data URLs)
          const parts: unknown[] = [];
          if (m.content.trim()) parts.push({ type: 'text', text: m.content });
          if (blocks) parts.push({ type: 'text', text: blocks });
          for (const url of m.images) parts.push({ type: 'image_url', image_url: { url } });
          return { role: m.role, content: parts };
        }
        if (blocks) {
          return { role: m.role, content: m.content.trim() ? `${m.content}\n\n${blocks}` : blocks };
        }
        return { role: m.role, content: m.content };
      });
    // an active saved preset takes precedence over the per-conversation prompt;
    // it is sent to the engine only — never stored in the conversation nor rendered
    const activePreset = prompts.find((p) => p.id === activePresetId);
    const sysText = activePreset ? activePreset.text.trim() : systemPrompt.trim();
    const sysParts = [sysText];
    if (useSummary) sysParts.push(t('chat.summaryBlock', sumText as string));
    // RAG: document excerpts for this reply ride in the same system message
    if (ragContext) sysParts.push(ragContext);
    const sysFull = sysParts.filter(Boolean).join('\n\n');
    if (sysFull) list.unshift({ role: 'system', content: sysFull });
    return list;
  };

  /** Send the given history (ending with a user message) and stream the answer. */
  // --- RAG actions -----------------------------------------------------------

  /** Pick a folder, index it, and turn document search on. Failures land in
   *  ragNote (localized) instead of throwing. */
  const ragPickFolder = async () => {
    const folder = (await window.basalt.pickFolder()) as string | null;
    if (!folder) return;
    setRagBusy(true);
    setRagNote('');
    try {
      const r = (await window.basalt.docsIndexFolder(folder)) as RagIndexResult;
      if (r.ok) {
        setRagStatus({
          folder: r.folder ?? folder,
          indexedAt: Date.now(),
          files: r.files ?? 0,
          chunkCount: r.chunkCount ?? 0,
        });
        setRagOn(true);
        if (r.limited) setRagNote(t('chat.docsLimit', r.files ?? 0));
      } else {
        setRagStatus(null);
        setRagOn(false);
        setRagNote(r.error === 'indexFailed' ? t('chat.docsErr') : t('chat.docsEmpty'));
      }
    } catch {
      setRagNote(t('chat.docsErr'));
    } finally {
      setRagBusy(false);
    }
  };

  const ragClear = async () => {
    await window.basalt.docsClear();
    setRagStatus(null);
    setRagOn(false);
    setRagNote('');
  };

  const runCompletion = async (history: ChatMessage[]) => {
    if (!model) {
      setError(t('chat.noModelError'));
      return;
    }
    setError('');
    // a fresh stream starts with no pending token delta (the previous reply's
    // was already consumed by persistCurrent — see tokensDeltaRef above)
    tokensDeltaRef.current = null;
    // the notification preview collects this stream's text from scratch
    replyTextRef.current = '';
    let id = currentId;
    if (!id) {
      id = uid();
      setCurrentId(id);
    }
    setMessages([...history, { role: 'assistant', content: '' }]);
    setStreaming(true);

    // RAG phase 1: keyword-search the indexed documents with the latest user
    // message and inject the hits into the system prompt as citable context.
    // A failed search must never block the reply.
    let ragContext = '';
    if (ragOn && ragStatus) {
      let q = '';
      for (let i = history.length - 1; i >= 0; i--) {
        if (history[i].role === 'user') {
          q = history[i].content.trim();
          break;
        }
      }
      if (q) {
        try {
          const hits = (await window.basalt.docsSearch(q, 5)) as RagHit[];
          if (hits.length > 0) {
            ragContext = [
              t('chat.ragInstruction'),
              '',
              hits
                .map((h) =>
                  `[${h.file} (chunk ${h.index})]\n${h.text.length > 1200 ? `${h.text.slice(0, 1200)}…` : h.text}`,
                )
                .join('\n\n'),
            ].join('\n');
          }
        } catch {
          /* offline index or IPC hiccup — answer without the context */
        }
      }
    }

    const res = (await window.basalt.chatSend({
      model,
      messages: buildApiMessages(history, ragContext) as never,
      maxTokens,
      temperature,
      reasoningEffort: effort !== 'none' ? effort : undefined,
    })) as { ok: boolean; error?: string };
    if (!res.ok) {
      setStreaming(false);
      setError(res.error ?? 'Error');
    }
  };

  const send = () => {
    const text = input.trim();
    if ((!text && images.length === 0 && docs.length === 0) || streaming || docsBusy) return;
    const userMsg: ChatMessage = {
      role: 'user',
      content: text,
      ...(images.length > 0 ? { images } : {}),
      ...(docs.length > 0
        ? { files: docs.map((d) => ({ name: d.name, text: d.text, truncated: d.truncated })) }
        : {}),
    };
    setInput('');
    setImages([]);
    setDocs([]);
    runCompletion([...messagesRef.current, userMsg]);
  };

  const regenerate = () => {
    let idx = -1;
    for (let i = messagesRef.current.length - 1; i >= 0; i--) {
      if (messagesRef.current[i].role === 'user') {
        idx = i;
        break;
      }
    }
    if (idx < 0 || streamingRef.current) return;
    runCompletion(messagesRef.current.slice(0, idx + 1));
  };

  const saveEdit = (i: number) => {
    const text = editText.trim();
    if (!text || streaming) return;
    setEditingIdx(null);
    const history = messagesRef.current.slice(0, i);
    history[i] = { ...messagesRef.current[i], content: text, stats: undefined };
    runCompletion(history);
  };

  /** Export any conversation (not just the open one) via the native save dialog. */
  const exportConversation = async (conv: Conversation, format: 'md' | 'json') => {
    if (conv.messages.length === 0) return;
    const content = format === 'json' ? buildConversationJson(conv) : buildConversationMarkdown(conv, t);
    const res = (await window.basalt.saveFile({
      title: t('chat.exportTitle'),
      defaultName: exportFileName(conv.title, format),
      content,
      filters: exportFilters(format),
    })) as { ok: boolean; path?: string; canceled?: boolean; error?: string };
    if (res.ok && res.path) {
      // the fade-out timer lives in an effect (cleaned up on unmount)
      setExportMsg(t('chat.exported', res.path));
    }
  };

  const stop = () => window.basalt.chatStop();

  const addImageFiles = (files: File[]) => {
    for (const f of files) {
      const reader = new FileReader();
      reader.onload = () => setImages((prev) => [...prev, String(reader.result)]);
      reader.readAsDataURL(f);
    }
  };

  /** Read text files (and PDFs, via the main process) into attachment chips. */
  const addDocFiles = async (files: File[]) => {
    setDocsBusy(true);
    let cur = docsRef.current;
    for (const f of files) {
      if (cur.length >= MAX_DOCS) {
        setFileErr(t('chat.fileTooMany'));
        break;
      }
      if (f.size > MAX_FILE_BYTES) {
        setFileErr(t('chat.fileTooBig', f.name));
        continue;
      }
      try {
        const bytes = await f.arrayBuffer();
        const res = (await window.basalt.readFile({ name: f.name, bytes })) as {
          ok: boolean;
          text?: string;
          truncated?: boolean;
          error?: string;
        };
        if (!res.ok || res.text === undefined) {
          setFileErr(res.error ?? t('chat.fileUnsupported', f.name));
          continue;
        }
        cur = [...cur, { name: f.name, size: f.size, text: res.text, truncated: !!res.truncated }];
        setDocs(cur);
      } catch (e) {
        setFileErr(String(e instanceof Error ? e.message : e));
      }
    }
    setDocsBusy(false);
  };

  /** Send dropped/picked/pasted files to the right handler; explain what cannot be attached. */
  const routeFiles = (files: File[]) => {
    const imgs: File[] = [];
    const docsIn: File[] = [];
    for (const f of files) {
      if (f.type.startsWith('image/')) imgs.push(f);
      else if (
        f.type === 'application/pdf' ||
        f.type.startsWith('text/') ||
        DOC_EXTS.includes(fileExt(f.name))
      )
        docsIn.push(f);
      else setFileErr(t('chat.fileUnsupported', f.name));
    }
    if (imgs.length > 0) addImageFiles(imgs);
    if (docsIn.length > 0) void addDocFiles(docsIn);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const serverReady = serverStatus.state === 'ready';
  const modelOptions = models.length > 0 ? models.map((m) => m.id) : settings.activatedModels.map((m) => m.alias);

  // context usage against the model's limit — strictly truthful: the engine's
  // own prompt_tokens for the last request (never an estimate), against the
  // limit the engine reported, else the configured max context, else the
  // catalog's parsed context label ('1M' etc.). Missing data → hidden meter.
  const ctx = useMemo(() => {
    const sm = models.find((m) => m.id === model);
    const am = settings.activatedModels.find((a) => a.alias === model);
    const fromCatalog = model
      ? parseContextTokens(
          catalog?.find(
            (c) =>
              (!!am?.repo && c.repo === am.repo) ||
              c.id.toLowerCase() === model.toLowerCase() ||
              c.name.toLowerCase() === model.toLowerCase(),
          )?.context,
        )
      : null;
    const max = [sm?.contextLength, am?.maxContext, fromCatalog].find((v): v is number => typeof v === 'number' && v > 0) ?? 0;
    const used = currentId ? convUsage[currentId] : undefined;
    const known = typeof used === 'number' && used > 0;
    return { used: known ? used : null, max, pct: known ? contextUsagePercent(used, max) : null };
  }, [models, model, settings.activatedModels, catalog, convUsage, currentId]);

  const filteredConvs = useMemo(() => filterConversations(conversations, query), [conversations, query]);

  // windowed rendering: only the tail of a long conversation is mounted
  const startIdx = Math.max(0, messages.length - visibleCount);
  const visibleMessages = messages.slice(startIdx).map((m, j) => ({ m, i: startIdx + j }));

  // compaction state of the open conversation, for the "summarized" divider
  const curConv = conversations.find((c) => c.id === currentId);
  const sumDividerIdx = curConv?.summary && curConv.summaryUpTo ? curConv.summaryUpTo : 0;
  // engine-reported token usage of the open conversation, for the topbar badge
  const curTokens = curConv?.tokens;
  const curTokenTotal = curTokens ? curTokens.prompt + curTokens.completion : 0;

  return (
    <div className="chat-layout">
      <ConversationSidebar
        convs={filteredConvs}
        query={query}
        onQueryChange={setQuery}
        currentId={currentId}
        onNew={newConversation}
        onOpen={openConversation}
        onPin={togglePin}
        onRename={renameConversation}
        onDelete={deleteConversation}
        onExport={(c, fmt) => {
          void exportConversation(c, fmt);
        }}
      />

      <div className="chat-main">
        <div className="chat-topbar">
          <select className="select" value={model} onChange={(e) => setModel(e.target.value)} disabled={streaming}>
            {modelOptions.length === 0 && <option value="">{t('chat.noModel')}</option>}
            {modelOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          {!serverReady && (
            <span className="badge yellow">
              {t('chat.serverNotReady')} —{' '}
              <a href="#" onClick={(e) => { e.preventDefault(); goSetup(); }}>
                {t('chat.setup')}
              </a>
            </span>
          )}
          <ContextMeter used={ctx.used} max={ctx.max} pct={ctx.pct} />
          {curTokens && curTokenTotal > 0 && (
            <span
              className="badge"
              title={t('chat.tokensHint', curTokenTotal, curTokens.prompt, curTokens.completion)}
            >
              {fmtTokens(curTokenTotal)} {t('chat.tokShort')}
            </span>
          )}
          <span className="spacer" />
          {exportMsg && <span className="badge green" style={{ fontSize: 12 }}>{exportMsg}</span>}
          {switchBlocked > 0 && (
            <span className="badge yellow" style={{ fontSize: 12 }}>
              {t('chat.busyWait')}
            </span>
          )}
          {compactNote && (
            <span
              className={`badge ${compactNote.kind === 'ok' ? 'green' : 'red'}`}
              style={{ fontSize: 12 }}
              title={t('chat.compactHint')}
            >
              {compactNote.text}
            </span>
          )}
          <button className="btn small" title={t('chat.promptTitle')} onClick={() => setShowPrompt((v) => !v)}>
            🎭 {t('chat.promptBtn')}
            {systemPrompt.trim() && !showPrompt && <span className="prompt-dot" />}
          </button>
          <button className="btn small" title={t('chat.docsTitle')} onClick={() => setShowDocs((v) => !v)}>
            📄 {t('chat.docsBtn')}
            {ragOn && ragStatus && !showDocs && <span className="prompt-dot" />}
          </button>
          <button className="btn small" onClick={() => setShowParams((v) => !v)}>
            {t('chat.params')} {showParams ? '▲' : '▼'}
          </button>
        </div>

        {showPrompt && (
          <div className="prompt-panel">
            <div className="row" style={{ gap: 10, marginBottom: 8 }}>
              <b style={{ fontSize: 13 }}>{t('chat.promptTitle')}</b>
              <span className="spacer" />
              <select
                className="select"
                style={{ width: 220 }}
                value={presetSel}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'custom') return; // keep the hand-written text
                  setPresetSel(v);
                  setSystemPrompt(presetText(v));
                }}
              >
                <option value="">{t('chat.presetNone')}</option>
                <option value="coder">{t('chat.presetCoderShort')}</option>
                <option value="translator">{t('chat.presetTranslatorShort')}</option>
                <option value="eli5">{t('chat.presetEli5Short')}</option>
                {presetSel === 'custom' && (
                  <option value="custom">{t('chat.presetCustom')}</option>
                )}
              </select>
            </div>
            <textarea
              className="input"
              style={{ width: '100%', minHeight: 72, resize: 'vertical' }}
              value={systemPrompt}
              placeholder={t('chat.promptPlaceholder')}
              onChange={(e) => {
                setSystemPrompt(e.target.value);
                setPresetSel('custom');
              }}
            />
          </div>
        )}

        {showDocs && (
          <div className="prompt-panel">
            <div className="row" style={{ gap: 10, marginBottom: 8 }}>
              <b style={{ fontSize: 13 }}>{t('chat.docsPanel')}</b>
              <span className="spacer" />
              <button className="btn small" onClick={() => void ragPickFolder()} disabled={ragBusy}>
                {ragBusy ? t('chat.docsIndexing') : t('chat.docsPick')}
              </button>
            </div>
            {ragStatus ? (
              <>
                <div className="muted" style={{ fontSize: 12.5, marginBottom: 8 }}>
                  {ragStatus.folder} — {t('chat.docsIndexed', ragStatus.files, ragStatus.chunkCount)}
                </div>
                <label className="check-row" style={{ fontSize: 13 }}>
                  <input type="checkbox" checked={ragOn} onChange={(e) => setRagOn(e.target.checked)} />
                  {t('chat.docsSearchToggle')}
                </label>
                <div className="row" style={{ gap: 8, marginTop: 8 }}>
                  <button className="btn small" onClick={() => void ragPickFolder()} disabled={ragBusy}>
                    {t('chat.docsReindex')}
                  </button>
                  <button className="btn small" onClick={() => void ragClear()}>
                    {t('chat.docsClear')}
                  </button>
                </div>
              </>
            ) : (
              <div className="muted" style={{ fontSize: 12.5 }}>
                {t('chat.docsHint')}
              </div>
            )}
            {ragNote && (
              <div className="badge yellow" style={{ marginTop: 8 }}>
                {ragNote}
              </div>
            )}
          </div>
        )}

        {showParams && (
          <div className="row" style={{ padding: '10px 26px', borderBottom: '1px solid var(--border)', gap: 18, fontSize: 13 }}>
            <label className="row" style={{ gap: 8 }}>
              {t('chat.temperature')}
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={temperature}
                onChange={(e) => setTemperature(parseFloat(e.target.value))}
              />
              <span className="muted">{temperature.toFixed(2)}</span>
            </label>
            <label className="row" style={{ gap: 8 }}>
              {t('chat.maxTokens')}
              <select className="select" value={maxTokens} onChange={(e) => setMaxTokens(parseInt(e.target.value, 10))}>
                {[512, 1024, 2048, 4096, 8192, 16384, 32768].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            <label className="row" style={{ gap: 8 }}>
              {t('chat.reasoning')}
              <select className="select" value={effort} onChange={(e) => setEffort(e.target.value)}>
                <option value="none">{t('chat.reasonOff')}</option>
                <option value="low">{t('chat.reasonLow')}</option>
                <option value="medium">{t('chat.reasonMedium')}</option>
                <option value="high">{t('chat.reasonHigh')}</option>
              </select>
            </label>
          </div>
        )}

        <div className="chat-messages" ref={scrollRef}>
          {messages.length === 0 && !streaming && (
            <div className="muted" style={{ margin: 'auto', textAlign: 'center', maxWidth: 420 }}>
              <div style={{ fontSize: 40, marginBottom: 10 }}>💬</div>
              {t('chat.empty')}
            </div>
          )}
          {startIdx > 0 && (
            <button
              className="btn small"
              style={{ alignSelf: 'center', flexShrink: 0 }}
              onClick={() => setVisibleCount((c) => c + 60)}
            >
              {t('chat.showOlder', startIdx)}
            </button>
          )}
          {visibleMessages.map(({ m, i }) => (
            <div key={i} style={{ display: 'contents' }}>
              {/* the divider only exists when a compaction summary actually
                  covers leading messages — sumDividerIdx 0 means "none" */}
              {sumDividerIdx > 0 && i === sumDividerIdx && (
                <div className="compact-divider" title={t('chat.compactHint')}>
                  {t('chat.compactDivider')}
                </div>
              )}
              {m.reasoning && (
                <details className="reasoning-box">
                  <summary>{t('chat.thinking', m.reasoning.length)}</summary>
                  <div style={{ marginTop: 6 }}>{m.reasoning}</div>
                </details>
              )}
              {m.role === 'user' && m.images && m.images.length > 0 && (
                <div className={`msg user chat-images`}>
                  {m.images.map((url, j) => (
                    <img key={j} src={url} alt="" className="chat-image-thumb" />
                  ))}
                </div>
              )}
              {m.role === 'user' && m.files && m.files.length > 0 && (
                <div className="msg user chat-files">
                  {m.files.map((f, j) => (
                    <span
                      key={j}
                      className="chat-file-chip"
                      title={`${t('chat.fileChars', f.text.length)}${f.truncated ? ' · ' + t('chat.fileTrimmed') : ''}`}
                    >
                      📄 {f.name}
                    </span>
                  ))}
                </div>
              )}
              {editingIdx === i ? (
                <div className="msg user editing">
                  <textarea
                    className="input"
                    style={{ width: '100%', minHeight: 60, resize: 'vertical' }}
                    value={editText}
                    autoFocus
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        saveEdit(i);
                      }
                      if (e.key === 'Escape') setEditingIdx(null);
                    }}
                  />
                  <div className="row" style={{ gap: 8, marginTop: 8 }}>
                    <button className="btn primary small" onClick={() => saveEdit(i)}>
                      {t('chat.saveEdit')}
                    </button>
                    <button className="btn small" onClick={() => setEditingIdx(null)}>
                      {t('chat.cancelEdit')}
                    </button>
                  </div>
                </div>
              ) : (
                m.content && (
                  <div className={`msg ${m.role === 'user' ? 'user' : 'assistant'}`}>
                    {m.role === 'assistant' ? (
                      <MarkdownView text={m.content} highlight={!(streaming && i === messages.length - 1)} />
                    ) : (
                      m.content
                    )}
                    {m.stats && <div className="msg-meta">{m.stats}</div>}
                    {!streaming && (
                      <div className="msg-actions">
                        <button
                          className="msg-act"
                          title={t('chat.copyTitle')}
                          onClick={() => {
                            window.basalt.copyText(m.content);
                            // the fade-out timer lives in an effect (cleaned up on unmount)
                            setCopiedIdx(i);
                          }}
                        >
                          {copiedIdx === i ? `✓ ${t('chat.copied')}` : `⧉ ${t('chat.copy')}`}
                        </button>
                        {m.role === 'user' && (
                          <button
                            className="msg-act"
                            title={t('chat.editTitle')}
                            onClick={() => {
                              setEditingIdx(i);
                              setEditText(m.content);
                            }}
                          >
                            ✎ {t('chat.edit')}
                          </button>
                        )}
                        {m.role === 'assistant' && i === messages.length - 1 && (
                          <button className="msg-act" title={t('chat.regenerateTitle')} onClick={regenerate}>
                            ↻ {t('chat.regenerate')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          ))}
          {streaming && messages.length > 0 && !messages[messages.length - 1].content && (
            <div className="msg assistant muted">{t('chat.typing')}</div>
          )}
          {error && <div className="badge red" style={{ alignSelf: 'center' }}>⚠ {error}</div>}
        </div>

        <div
          className="chat-composer"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const files = Array.from(e.dataTransfer?.files ?? []);
            if (files.length === 0) return;
            e.preventDefault();
            routeFiles(files);
          }}
        >
          {showPrompts && (
            <PromptsPanel
              prompts={prompts}
              activePresetId={activePresetId}
              systemPromptActive={systemPrompt.trim().length > 0}
              form={presetForm}
              onFormChange={setPresetForm}
              onClose={() => setShowPrompts(false)}
              onToggleActive={(id) => setActivePresetId((cur) => (cur === id ? '' : id))}
              onDelete={deletePreset}
              onSave={savePresetForm}
            />
          )}
          {docsBusy && (
            <div className="muted" style={{ fontSize: 12 }}>{t('chat.fileReading')}</div>
          )}
          {fileErr && (
            <div className="badge red" style={{ fontSize: 12, alignSelf: 'flex-start' }}>⚠ {fileErr}</div>
          )}
          {(images.length > 0 || docs.length > 0) && (
            <div className="chat-attach-row">
              {images.map((url, i) => (
                <span className="chat-attach-item" key={i}>
                  <img src={url} alt="" />
                  <button
                    className="chat-attach-remove"
                    title={t('chat.attachRemove')}
                    onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
                  >
                    ✕
                  </button>
                </span>
              ))}
              {docs.map((d, i) => (
                <span
                  className="chat-attach-item chat-doc-chip"
                  key={`d${i}`}
                  title={`${t('chat.fileChars', d.text.length)}${d.truncated ? ' · ' + t('chat.fileTrimmed') : ''}`}
                >
                  📄 {d.name} <span className="muted">({fmtSize(d.size)})</span>
                  <button
                    className="chat-attach-remove"
                    title={t('chat.attachRemove')}
                    onClick={() => setDocs((prev) => prev.filter((_, j) => j !== i))}
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="row" style={{ gap: 8, width: '100%' }}>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,.pdf,.txt,.md,.csv,.json,.log,text/*"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                routeFiles(files);
              }}
            />
            <button
              className="btn small"
              title={t('chat.attachTitle')}
              disabled={streaming || docsBusy}
              onClick={() => fileRef.current?.click()}
            >
              📎
            </button>
            <button
              className={`btn small prompts-btn ${activePresetId ? 'on' : ''}`}
              title={t('chat.promptsBtnTitle')}
              onClick={() => {
                setShowPrompts((v) => !v);
                setPresetForm(null);
              }}
            >
              📋
              {activePresetId && <span className="prompt-dot" />}
            </button>
            <textarea
              className="input"
              style={{ flex: 1 }}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              onPaste={(e) => {
                const items = Array.from(e.clipboardData?.items ?? []);
                const files = items.filter((it) => it.kind === 'file').map((it) => it.getAsFile()).filter(Boolean) as File[];
                if (files.length === 0) return;
                e.preventDefault();
                routeFiles(files);
              }}
              placeholder={serverReady ? t('chat.placeholder') : t('chat.placeholderNoServer')}
              disabled={streaming}
            />
            {streaming ? (
              <button className="btn danger" onClick={stop}>
                {t('chat.stop')}
              </button>
            ) : (
              <button
                className="btn primary"
                onClick={send}
                disabled={!input.trim() && images.length === 0 && docs.length === 0}
              >
                ➤
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}