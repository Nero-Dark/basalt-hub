import { useT } from '../../i18n';
import type { PromptPreset } from '../../types';

/** add/edit form for a preset; id null = creating a new one */
export interface PresetForm {
  id: string | null;
  name: string;
  text: string;
}

interface PromptsPanelProps {
  prompts: PromptPreset[];
  activePresetId: string;
  /** the per-conversation system prompt has text — an active preset overrides it */
  systemPromptActive: boolean;
  form: PresetForm | null;
  onFormChange: (form: PresetForm | null) => void;
  onClose: () => void;
  onToggleActive: (id: string) => void;
  onDelete: (id: string) => void;
  onSave: () => void;
}

/**
 * Saved-prompts manager in the composer: list of presets with activate /
 * edit / delete actions plus the add-edit form. All state lives in the page;
 * the panel is a controlled view.
 */
export default function PromptsPanel({
  prompts,
  activePresetId,
  systemPromptActive,
  form,
  onFormChange,
  onClose,
  onToggleActive,
  onDelete,
  onSave,
}: PromptsPanelProps) {
  const t = useT();
  return (
    <div className="prompts-panel">
      <div className="row" style={{ gap: 8 }}>
        <b style={{ fontSize: 13 }}>{t('chat.promptsTitle')}</b>
        <span className="spacer" />
        {!form && (
          <button
            className="btn small"
            onClick={() => onFormChange({ id: null, name: '', text: '' })}
          >
            {t('chat.promptsAdd')}
          </button>
        )}
        <button
          className="conv-btn"
          title={t('chat.promptsClose')}
          onClick={onClose}
        >
          ✕
        </button>
      </div>
      {activePresetId && systemPromptActive && (
        <div className="muted" style={{ fontSize: 12 }}>{t('chat.promptsOverride')}</div>
      )}
      {prompts.length === 0 && !form && (
        <div className="muted" style={{ fontSize: 12.5, padding: '4px 0' }}>
          {t('chat.promptsEmpty')}
        </div>
      )}
      {prompts.map((p) => (
        <div key={p.id} className={`prompt-item ${activePresetId === p.id ? 'active' : ''}`}>
          <span
            className="prompt-item-name"
            title={t('chat.promptsActivate')}
            onClick={() => onToggleActive(p.id)}
          >
            {p.name}
            {activePresetId === p.id && <span className="prompt-item-badge">✓</span>}
          </span>
          <button
            className="conv-btn"
            title={t('chat.edit')}
            onClick={() => onFormChange({ id: p.id, name: p.name, text: p.text })}
          >
            ✎
          </button>
          <button
            className="conv-del"
            title={t('chat.promptsDelete')}
            onClick={() => onDelete(p.id)}
          >
            ✕
          </button>
        </div>
      ))}
      {form && (
        <div className="prompt-form">
          <input
            className="input"
            placeholder={t('chat.promptsNamePh')}
            value={form.name}
            onChange={(e) => onFormChange({ ...form, name: e.target.value })}
          />
          <textarea
            className="input"
            style={{ width: '100%', minHeight: 64, resize: 'vertical' }}
            placeholder={t('chat.promptsTextPh')}
            value={form.text}
            onChange={(e) => onFormChange({ ...form, text: e.target.value })}
          />
          <div className="row" style={{ gap: 8 }}>
            <button
              className="btn primary small"
              disabled={!form.name.trim() || !form.text.trim()}
              onClick={onSave}
            >
              {t('chat.promptsSave')}
            </button>
            <button className="btn small" onClick={() => onFormChange(null)}>
              {t('chat.cancelEdit')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}