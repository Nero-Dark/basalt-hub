import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import { fmtTokens, type Conversation } from './model';

interface ConversationSidebarProps {
  /** already filtered + sorted conversation list */
  convs: Conversation[];
  query: string;
  onQueryChange: (q: string) => void;
  currentId: string | null;
  onNew: () => void;
  /** the page guards this against running streams — see ChatPage.openConversation */
  onOpen: (c: Conversation) => void;
  onPin: (id: string) => void;
  onRename: (c: Conversation) => void;
  onDelete: (id: string) => void;
  onExport: (conv: Conversation, format: 'md' | 'json') => void;
}

/**
 * Conversation list sidebar: new-chat button, search box, rows with
 * pin/rename/export/delete actions. Owns only the export-menu open state —
 * everything else is driven by the page through props.
 */
export default function ConversationSidebar({
  convs,
  query,
  onQueryChange,
  currentId,
  onNew,
  onOpen,
  onPin,
  onRename,
  onDelete,
  onExport,
}: ConversationSidebarProps) {
  const t = useT();
  // which conversation's export menu (the ⬇ button in its list row) is open
  const [exportMenuId, setExportMenuId] = useState<string | null>(null);

  // the per-conversation export menu closes on any click outside it
  useEffect(() => {
    if (!exportMenuId) return;
    const onDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el?.closest('.conv-export-menu') && !el?.closest('.conv-export-btn')) setExportMenuId(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [exportMenuId]);

  return (
    <div className="chat-sidebar">
      <button className="btn primary" onClick={onNew} style={{ width: '100%' }}>
        {t('chat.newChat')}
      </button>
      <input
        className="input conv-search"
        placeholder={t('chat.searchConvs')}
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
      />
      <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
        {convs.map((c) => (
          <div
            key={c.id}
            className={`conv-item ${currentId === c.id ? 'active' : ''} ${c.pinned ? 'pinned' : ''}`}
            style={{ position: 'relative' }}
            onClick={() => onOpen(c)}
          >
            <span className="title">
              {c.pinned && <span className="conv-pin">📌</span>}
              {c.title}
            </span>
            {c.tokens && c.tokens.prompt + c.tokens.completion > 0 && (
              <span
                style={{ fontSize: 11, color: 'var(--text-dim)', flexShrink: 0 }}
                title={t(
                  'chat.tokensHint',
                  c.tokens.prompt + c.tokens.completion,
                  c.tokens.prompt,
                  c.tokens.completion,
                )}
              >
                {fmtTokens(c.tokens.prompt + c.tokens.completion)} {t('chat.tokShort')}
              </span>
            )}
            <span className="conv-actions">
              <button
                className="conv-btn"
                title={c.pinned ? t('chat.unpin') : t('chat.pin')}
                onClick={(e) => {
                  e.stopPropagation();
                  onPin(c.id);
                }}
              >
                {c.pinned ? '📌' : '📎'}
              </button>
              <button
                className="conv-btn"
                title={t('chat.rename')}
                onClick={(e) => {
                  e.stopPropagation();
                  onRename(c);
                }}
              >
                ✎
              </button>
              <button
                className="conv-btn conv-export-btn"
                title={t('chat.exportTitle')}
                style={exportMenuId === c.id ? { opacity: 1 } : undefined}
                onClick={(e) => {
                  e.stopPropagation();
                  setExportMenuId((cur) => (cur === c.id ? null : c.id));
                }}
              >
                ⬇
              </button>
              {exportMenuId === c.id && (
                <div
                  className="conv-export-menu"
                  style={{
                    position: 'absolute',
                    top: '100%',
                    right: 8,
                    marginTop: 4,
                    zIndex: 30,
                    minWidth: 170,
                    padding: 4,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                    background: 'var(--bg-panel2)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    boxShadow: '0 6px 18px rgba(0,0,0,.45)',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    className="msg-act"
                    style={{ border: 'none', background: 'none', textAlign: 'left', padding: '5px 10px' }}
                    onClick={() => {
                      setExportMenuId(null);
                      onExport(c, 'md');
                    }}
                  >
                    ⬇ {t('chat.exportMd')}
                  </button>
                  <button
                    className="msg-act"
                    style={{ border: 'none', background: 'none', textAlign: 'left', padding: '5px 10px' }}
                    onClick={() => {
                      setExportMenuId(null);
                      onExport(c, 'json');
                    }}
                  >
                    ⬇ {t('chat.exportJson')}
                  </button>
                </div>
              )}
              <button
                className="conv-del"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(c.id);
                }}
              >
                ✕
              </button>
            </span>
          </div>
        ))}
        {convs.length === 0 && (
          <div className="muted" style={{ padding: 12, fontSize: 13 }}>
            {query.trim() ? t('chat.noSearchResults') : t('chat.noConvs')}
          </div>
        )}
      </div>
    </div>
  );
}