import { useEffect, useRef, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { useT } from '../i18n';
import type { Settings, ServerStatus } from '../App';

marked.setOptions({ gfm: true, breaks: true });

/** Model output is untrusted HTML source: parse markdown, then sanitize before inject. */
function renderMarkdown(text: string): string {
  return DOMPurify.sanitize(marked.parse(text, { async: false }) as string);
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  stats?: string;
  /** data URLs of attached images (user messages only) */
  images?: string[];
}

interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
}

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

export default function ChatPage({
  settings,
  serverStatus,
  goSetup,
}: {
  settings: Settings;
  serverStatus: ServerStatus;
  goSetup: () => void;
}) {
  const t = useT();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const [showParams, setShowParams] = useState(false);
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(2048);
  const [effort, setEffort] = useState('none');
  const [images, setImages] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const streamingRef = useRef(false);

  messagesRef.current = messages;
  streamingRef.current = streaming;

  useEffect(() => {
    window.basalt.listConversations().then((list) => {
      const convs = list as Conversation[];
      setConversations(convs);
      if (convs.length > 0) openConversation(convs[0]);
    });

    const offChunk = window.basalt.onChatChunk((c) => {
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last && last.role === 'assistant') {
          if (c.kind === 'reasoning') {
            last.reasoning = (last.reasoning ?? '') + c.text;
          } else {
            last.content += c.text;
          }
          next[next.length - 1] = { ...last };
        }
        return next;
      });
    });
    const offDone = window.basalt.onChatDone((info) => {
      setStreaming(false);
      const stats =
        info.tokensPerSec !== undefined ? t('chat.stats', info.totalTokens ?? '?', info.tokensPerSec) : undefined;
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last && last.role === 'assistant' && stats) {
          next[next.length - 1] = { ...last, stats };
        }
        persistCurrent(next);
        return next;
      });
    });
    const offErr = window.basalt.onChatError((err) => {
      setStreaming(false);
      setError(err);
      persistCurrent(messagesRef.current);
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
        const r = res as { ok: boolean; models: { id: string }[] };
        if (r.ok && r.models.length > 0) {
          setModels(r.models.map((m) => m.id));
          setModel((prev) => (prev && r.models.some((m) => m.id === prev) ? prev : r.models[0].id));
        }
      });
    }
  }, [serverStatus.state]);

  useEffect(() => {
    if (models.length > 0 && !model) setModel(models[0]);
  }, [models, model]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  const persistCurrent = async (msgs: ChatMessage[], convId?: string) => {
    const id = convId ?? currentId;
    if (!id || msgs.length === 0) return;
    const title = msgs.find((m) => m.role === 'user')?.content.slice(0, 48) || '…';
    const conv: Conversation = { id, title, messages: msgs, updatedAt: Date.now() };
    await window.basalt.saveConversation(conv as never);
    setConversations((prev) => {
      const others = prev.filter((c) => c.id !== id);
      return [conv, ...others];
    });
  };

  const openConversation = (c: Conversation) => {
    setCurrentId(c.id);
    setMessages(c.messages);
    setError('');
  };

  const newConversation = () => {
    const id = uid();
    setCurrentId(id);
    setMessages([]);
    setInput('');
    setImages([]);
    setError('');
  };

  const deleteConversation = async (id: string) => {
    await window.basalt.deleteConversation(id);
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (currentId === id) {
      setCurrentId(null);
      setMessages([]);
    }
  };

  const send = async () => {
    const text = input.trim();
    if ((!text && images.length === 0) || streaming) return;
    if (!model) {
      setError(t('chat.noModelError'));
      return;
    }
    setError('');
    let id = currentId;
    if (!id) {
      id = uid();
      setCurrentId(id);
    }
    const userMsg: ChatMessage = images.length > 0 ? { role: 'user', content: text, images } : { role: 'user', content: text };
    const history: ChatMessage[] = [...messagesRef.current, userMsg];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setInput('');
    setImages([]);
    setStreaming(true);

    const apiMessages = history
      .filter((m) => m.content.trim().length > 0 || (m.images && m.images.length > 0))
      .map((m) => {
        if (m.role === 'user' && m.images && m.images.length > 0) {
          // OpenAI vision format: text + image_url parts (data URLs)
          const parts: unknown[] = [];
          if (m.content.trim()) parts.push({ type: 'text', text: m.content });
          for (const url of m.images) parts.push({ type: 'image_url', image_url: { url } });
          return { role: m.role, content: parts };
        }
        return { role: m.role, content: m.content };
      });

    const res = (await window.basalt.chatSend({
      model,
      messages: apiMessages,
      maxTokens,
      temperature,
      reasoningEffort: effort !== 'none' ? effort : undefined,
    })) as { ok: boolean; error?: string };
    if (!res.ok) {
      setStreaming(false);
      setError(res.error ?? 'Error');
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

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const serverReady = serverStatus.state === 'ready';
  const fallbackAliases = settings.activatedModels.map((m) => m.alias);
  const modelOptions = models.length > 0 ? models : fallbackAliases;

  return (
    <div className="chat-layout">
      <div className="chat-sidebar">
        <button className="btn primary" onClick={newConversation} style={{ width: '100%' }}>
          {t('chat.newChat')}
        </button>
        <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {conversations.map((c) => (
            <div key={c.id} className={`conv-item ${currentId === c.id ? 'active' : ''}`} onClick={() => openConversation(c)}>
              <span className="title">{c.title}</span>
              <button
                className="conv-del"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteConversation(c.id);
                }}
              >
                ✕
              </button>
            </div>
          ))}
          {conversations.length === 0 && <div className="muted" style={{ padding: 12, fontSize: 13 }}>{t('chat.noConvs')}</div>}
        </div>
      </div>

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
          <span className="spacer" />
          <button className="btn small" onClick={() => setShowParams((v) => !v)}>
            {t('chat.params')} {showParams ? '▲' : '▼'}
          </button>
        </div>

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
                {[512, 1024, 2048, 4096, 8192].map((n) => (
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
          {messages.map((m, i) => (
            <div key={i} style={{ display: 'contents' }}>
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
              {m.content && (
                <div className={`msg ${m.role === 'user' ? 'user' : 'assistant'}`}>
                  {m.role === 'assistant' ? (
                    <div className="markdown-body" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.content) }} />
                  ) : (
                    m.content
                  )}
                  {m.stats && <div className="msg-meta">{m.stats}</div>}
                </div>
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
            const files = Array.from(e.dataTransfer?.files ?? []).filter((f) => f.type.startsWith('image/'));
            if (files.length > 0) {
              e.preventDefault();
              addImageFiles(files);
            }
          }}
        >
          {images.length > 0 && (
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
            </div>
          )}
          <div className="row" style={{ gap: 8, width: '100%' }}>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                for (const f of files) {
                  const reader = new FileReader();
                  reader.onload = () => setImages((prev) => [...prev, String(reader.result)]);
                  reader.readAsDataURL(f);
                }
              }}
            />
            <button
              className="btn small"
              title={t('chat.attachTitle')}
              disabled={streaming}
              onClick={() => fileRef.current?.click()}
            >
              📎
            </button>
            <textarea
              className="input"
              style={{ flex: 1 }}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              onPaste={(e) => {
                const items = Array.from(e.clipboardData?.items ?? []);
                const files = items.filter((it) => it.type.startsWith('image/')).map((it) => it.getAsFile()).filter(Boolean) as File[];
                if (files.length === 0) return;
                e.preventDefault();
                addImageFiles(files);
              }}
              placeholder={serverReady ? t('chat.placeholder') : t('chat.placeholderNoServer')}
              disabled={streaming}
            />
            {streaming ? (
              <button className="btn danger" onClick={stop}>
                {t('chat.stop')}
              </button>
            ) : (
              <button className="btn primary" onClick={send} disabled={!input.trim() && images.length === 0}>
                ➤
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
