import { useEffect, useRef, useState } from 'react';
import type { Settings, ServerStatus } from '../App';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  stats?: string;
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
  const scrollRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const streamingRef = useRef(false);

  messagesRef.current = messages;
  streamingRef.current = streaming;

  // load conversations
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
        info.tokensPerSec !== undefined ? `${info.totalTokens ?? '?'} токенов · ~${info.tokensPerSec} ток/с` : undefined;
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
  }, []);

  // refresh model list when server becomes ready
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
    const title = msgs.find((m) => m.role === 'user')?.content.slice(0, 48) || 'Без названия';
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
    if (!text || streaming) return;
    if (!model) {
      setError('Сервер не запущен или модели нет в списке. Откройте вкладку «Сервер» и запустите сервер.');
      return;
    }
    setError('');
    let id = currentId;
    if (!id) {
      id = uid();
      setCurrentId(id);
    }
    const history: ChatMessage[] = [...messagesRef.current, { role: 'user', content: text }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setInput('');
    setStreaming(true);

    const apiMessages = history
      .filter((m) => m.content.trim().length > 0)
      .map((m) => ({ role: m.role, content: m.content }));

    const res = (await window.basalt.chatSend({
      model,
      messages: apiMessages,
      maxTokens,
      temperature,
      reasoningEffort: effort !== 'none' ? effort : undefined,
    })) as { ok: boolean; error?: string };
    if (!res.ok) {
      setStreaming(false);
      setError(res.error ?? 'Не удалось отправить запрос');
    }
  };

  const stop = () => window.basalt.chatStop();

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
          + Новый чат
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
          {conversations.length === 0 && <div className="muted" style={{ padding: 12, fontSize: 13 }}>Диалогов пока нет</div>}
        </div>
      </div>

      <div className="chat-main">
        <div className="chat-topbar">
          <select className="select" value={model} onChange={(e) => setModel(e.target.value)} disabled={streaming}>
            {modelOptions.length === 0 && <option value="">— модель не выбрана —</option>}
            {modelOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          {!serverReady && (
            <span className="badge yellow">
              сервер не готов — <a href="#" onClick={(e) => { e.preventDefault(); goSetup(); }}>установка</a>
            </span>
          )}
          <span className="spacer" />
          <button className="btn small" onClick={() => setShowParams((v) => !v)}>
            Параметры {showParams ? '▲' : '▼'}
          </button>
        </div>

        {showParams && (
          <div className="row" style={{ padding: '10px 26px', borderBottom: '1px solid var(--border)', gap: 18, fontSize: 13 }}>
            <label className="row" style={{ gap: 8 }}>
              Temperature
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
              Макс. токенов
              <select className="select" value={maxTokens} onChange={(e) => setMaxTokens(parseInt(e.target.value, 10))}>
                {[512, 1024, 2048, 4096, 8192].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            <label className="row" style={{ gap: 8 }}>
              Размышление
              <select className="select" value={effort} onChange={(e) => setEffort(e.target.value)}>
                <option value="none">выключено</option>
                <option value="low">низкое</option>
                <option value="medium">среднее</option>
                <option value="high">высокое</option>
              </select>
            </label>
          </div>
        )}

        <div className="chat-messages" ref={scrollRef}>
          {messages.length === 0 && !streaming && (
            <div className="muted" style={{ margin: 'auto', textAlign: 'center', maxWidth: 420 }}>
              <div style={{ fontSize: 40, marginBottom: 10 }}>💬</div>
              Напишите сообщение — ответ появится здесь. Все вычисления идут на вашем компьютере.
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} style={{ display: 'contents' }}>
              {m.reasoning && (
                <details className="reasoning-box">
                  <summary>💭 Размышление ({m.reasoning.length} симв.)</summary>
                  <div style={{ marginTop: 6 }}>{m.reasoning}</div>
                </details>
              )}
              {m.content && (
                <div className={`msg ${m.role === 'user' ? 'user' : 'assistant'}`}>
                  {m.content}
                  {m.stats && <div className="msg-meta">{m.stats}</div>}
                </div>
              )}
            </div>
          ))}
          {streaming && messages.length > 0 && !messages[messages.length - 1].content && (
            <div className="msg assistant muted">Печатает…</div>
          )}
          {error && <div className="badge red" style={{ alignSelf: 'center' }}>⚠ {error}</div>}
        </div>

        <div className="chat-composer">
          <textarea
            className="input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={serverReady ? 'Напишите сообщение… (Enter — отправить, Shift+Enter — новая строка)' : 'Сначала запустите сервер'}
            disabled={streaming}
          />
          {streaming ? (
            <button className="btn danger" onClick={stop}>
              ⬛ Стоп
            </button>
          ) : (
            <button className="btn primary" onClick={send} disabled={!input.trim()}>
              ➤
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
