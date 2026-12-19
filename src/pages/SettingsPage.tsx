import { useEffect, useState } from 'react';
import { useT, useI18n, LANGS, LANG_FULL_LABELS } from '../i18n';
import { allChangelogMarkdown } from '../changelog';
import { renderReleaseNotes } from '../markdown';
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
  const [maxRunning, setMaxRunning] = useState(String(settings.maxRunning ?? 1));
  const [engineDir, setEngineDir] = useState(settings.engineDir);
  const [modelsDir, setModelsDir] = useState(settings.modelsDir);
  const [saved, setSaved] = useState(false);
  const [updateState, setUpdateState] = useState<
    'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'done' | 'error'
  >('idle');
  const [updateMsg, setUpdateMsg] = useState('');
  const [updateOk, setUpdateOk] = useState(false);
  const [updatePercent, setUpdatePercent] = useState(0);
  const [openAtLogin, setOpenAtLogin] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);

  useEffect(() => {
    window.basalt.getLoginItem().then((v) => setOpenAtLogin(Boolean(v)));
  }, []);

  const toggleLoginItem = async () => {
    const next = await window.basalt.setLoginItem(!openAtLogin);
    setOpenAtLogin(Boolean(next));
  };

  // server autostart lives in settings (moved from the Server page)
  const toggleServerAutostart = async () => {
    await window.basalt.saveSettings({ defaultServerAutostart: !settings.defaultServerAutostart });
    onSettingsChanged();
  };

  const toggleMinimizeTray = async () => {
    const next = await window.basalt.setMinimizeTray(!settings.minimizeToTray);
    onSettingsChanged();
    // settings.minimizeToTray follows via onSettingsChanged -> refreshSettings
    void next;
  };

  useEffect(() => {
    const off = window.basalt.onUpdateProgress((p) => {
      if (typeof p.percent === 'number') setUpdatePercent(p.percent);
    });
    return off;
  }, []);

  const checkUpdates = async () => {
    setUpdateState('checking');
    setUpdateMsg('');
    const res = (await window.basalt.checkUpdate(true)) as {
      ok: boolean;
      info?: { current: string; latest: string; available: boolean; url: string; downloadable: boolean };
      error?: string;
    };
    if (!res.ok || !res.info) {
      setUpdateState('error');
      setUpdateOk(false);
      setUpdateMsg(t('update.checkFailed', res.error ?? '?'));
      return;
    }
    if (res.info.available) {
      setUpdateOk(false);
      if (res.info.downloadable) {
        // in-app flow: show the download button instead of opening the releases page
        setUpdateState('available');
        setUpdateMsg(t('update.newer', res.info.latest));
      } else {
        setUpdateState('done');
        setUpdateMsg(t('update.newer', res.info.latest));
        window.basalt.openExternal(res.info.url);
      }
    } else {
      setUpdateState('done');
      setUpdateOk(true);
      setUpdateMsg(t('update.upToDate', res.info.current));
    }
  };

  const downloadUpdate = async () => {
    setUpdateState('downloading');
    setUpdatePercent(0);
    setUpdateMsg('');
    const res = (await window.basalt.downloadUpdate()) as { ok: boolean; error?: string };
    if (!res.ok) {
      setUpdateState('error');
      setUpdateOk(false);
      setUpdateMsg(t('update.failed', res.error ?? ''));
    } else {
      setUpdateState('ready');
    }
  };

  const installUpdate = async () => {
    if (!confirm(t('update.confirmInstall'))) return;
    const res = (await window.basalt.installUpdate()) as { ok: boolean; error?: string };
    if (!res.ok) {
      setUpdateState('error');
      setUpdateOk(false);
      setUpdateMsg(t('update.failed', res.error ?? ''));
    }
    // on success the app quits itself — nothing else to do here
  };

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
    const maxRunningNum = parseInt(maxRunning, 10);
    if (!maxRunningNum || maxRunningNum < 1 || maxRunningNum > 64) {
      alert(t('settings.maxRunningError'));
      return;
    }
    await window.basalt.saveSettings({ port: portNum, maxRunning: maxRunningNum, engineDir, modelsDir });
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
            {LANGS.map((l) => (
              <button
                key={l}
                className={`btn ${lang === l ? 'primary' : ''}`}
                onClick={() => {
                  setLang(l);
                  onSettingsChanged();
                }}
              >
                {LANG_FULL_LABELS[l]}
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
          <div className="field" style={{ marginTop: 12 }}>
            <label>{t('settings.maxRunning')}</label>
            <input
              className="input"
              style={{ width: 120 }}
              value={maxRunning}
              onChange={(e) => setMaxRunning(e.target.value)}
            />
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            {t('settings.maxRunningNote')}
          </p>
        </div>

        <div className="card">
          <h3>{t('settings.behaviour')}</h3>
          <label className="row" style={{ gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.defaultServerAutostart}
              onChange={toggleServerAutostart}
              style={{ accentColor: 'var(--accent)' }}
            />
            {t('settings.autostartServer')}
          </label>
          <label className="row" style={{ gap: 8, fontSize: 13.5, cursor: 'pointer', marginTop: 10 }}>
            <input
              type="checkbox"
              checked={settings.minimizeToTray}
              onChange={toggleMinimizeTray}
              style={{ accentColor: 'var(--accent)' }}
            />
            {t('settings.minimizeTray')}
          </label>
          {settings.minimizeToTray && (
            <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>
              {t('settings.trayHint')}
            </p>
          )}
          <label className="row" style={{ gap: 8, fontSize: 13.5, cursor: 'pointer', marginTop: 10 }}>
            <input
              type="checkbox"
              checked={openAtLogin}
              onChange={toggleLoginItem}
              style={{ accentColor: 'var(--accent)' }}
            />
            {t('settings.autostartApp')}
          </label>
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
            style={{ fontSize: 13.5, lineHeight: 1.6, margin: '0 0 12px' }}
            dangerouslySetInnerHTML={{ __html: t('settings.aboutText') }}
          />
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <button
              className="btn small"
              disabled={updateState === 'checking' || updateState === 'downloading'}
              onClick={checkUpdates}
            >
              {updateState === 'checking' ? t('update.checking') : t('update.check')}
            </button>
            <button className="btn small" onClick={() => setShowChangelog(true)}>
              {t('settings.changelogBtn')}
            </button>
            {updateState === 'available' && (
              <button className="btn primary small" onClick={downloadUpdate}>
                {t('update.button')}
              </button>
            )}
            {updateState === 'downloading' && (
              <span className="badge yellow">{t('update.downloading', updatePercent)}</span>
            )}
            {updateState === 'ready' && (
              <button className="btn primary small" onClick={installUpdate}>
                {t('update.install')}
              </button>
            )}
            {updateState === 'done' && (
              <span className={`badge ${updateOk ? 'green' : 'yellow'}`}>{updateMsg}</span>
            )}
            {updateState === 'error' && <span className="badge red">{updateMsg}</span>}
          </div>
          {updateState === 'available' && (
            <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 0' }}>
              {t('update.flowHint')}
            </p>
          )}
        </div>
      </div>

      {showChangelog && (
        <div className="modal-overlay" onClick={() => setShowChangelog(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 className="modal-title">{t('settings.changelogTitle')}</h2>
            <div className="modal-body markdown-body">
              <div dangerouslySetInnerHTML={{ __html: renderReleaseNotes(allChangelogMarkdown(lang)) }} />
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn primary" onClick={() => setShowChangelog(false)}>
                {t('whatsnew.gotIt')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
