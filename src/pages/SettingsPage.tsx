import { useState } from 'react';
import { useT, useI18n, type Lang } from '../i18n';
import type { Settings } from '../App';

export default function SettingsPage({
  settings,
  onSettingsChanged,
}: {
  settings: Settings;
  onSettingsChanged: () => void;
}) {
  const t = useT();
  const { lang, setLang } = useI18n();
  const [port, setPort] = useState(String(settings.port));
  const [engineDir, setEngineDir] = useState(settings.engineDir);
  const [modelsDir, setModelsDir] = useState(settings.modelsDir);
  const [saved, setSaved] = useState(false);

  const pick = async (target: 'engine' | 'models') => {
    const dir = await window.basalt.pickFolder();
    if (!dir) return;
    if (target === 'engine') setEngineDir(dir);
    else setModelsDir(dir);
  };

  const save = async () => {
    const portNum = parseInt(port, 10);
    if (!portNum || portNum < 1 || portNum > 65535) {
      alert(t('settings.portError'));
      return;
    }
    await window.basalt.saveSettings({ port: portNum, engineDir, modelsDir });
    onSettingsChanged();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div>
      <h1 className="page-title">{t('settings.title')}</h1>
      <p className="page-sub">{t('settings.sub')}</p>

      <div className="settings-grid">
        <div className="card">
          <h3>{t('settings.folders')}</h3>
          <div className="field">
            <label>{t('settings.engineDir')}</label>
            <div className="row">
              <input className="input" style={{ flex: 1 }} value={engineDir} onChange={(e) => setEngineDir(e.target.value)} />
              <button className="btn small" onClick={() => pick('engine')}>
                …
              </button>
              <button className="btn small" onClick={() => window.basalt.openPath(engineDir)}>
                📂
              </button>
            </div>
          </div>
          <div className="field">
            <label>{t('settings.modelsDir')}</label>
            <div className="row">
              <input className="input" style={{ flex: 1 }} value={modelsDir} onChange={(e) => setModelsDir(e.target.value)} />
              <button className="btn small" onClick={() => pick('models')}>
                …
              </button>
              <button className="btn small" onClick={() => window.basalt.openPath(modelsDir)}>
                📂
              </button>
            </div>
          </div>
        </div>

        <div className="card">
          <h3>{t('lang.label')}</h3>
          <div className="row">
            {(['en', 'ru'] as Lang[]).map((l) => (
              <button
                key={l}
                className={`btn ${lang === l ? 'primary' : ''}`}
                onClick={() => {
                  setLang(l);
                  onSettingsChanged();
                }}
              >
                {l === 'en' ? 'English' : 'Русский'}
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <h3>{t('settings.serverSection')}</h3>
          <div className="field">
            <label>{t('settings.port')}</label>
            <input className="input" style={{ width: 120 }} value={port} onChange={(e) => setPort(e.target.value)} />
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            {t('settings.portNote')}
          </p>
        </div>

        <div className="card">
          <div className="row">
            <button className="btn primary" onClick={save}>
              {t('settings.save')}
            </button>
            {saved && <span className="badge green">{t('settings.saved')}</span>}
          </div>
        </div>

        <div className="card">
          <h3>{t('settings.about')}</h3>
          <p
            className="muted"
            style={{ fontSize: 13.5, lineHeight: 1.6, margin: 0 }}
            dangerouslySetInnerHTML={{ __html: t('settings.aboutText') }}
          />
        </div>
      </div>
    </div>
  );
}
