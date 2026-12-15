import { useCallback, useEffect, useState } from 'react';
import SetupPage from './pages/SetupPage';
import ModelsPage from './pages/ModelsPage';
import ChatPage from './pages/ChatPage';
import ServerPage from './pages/ServerPage';
import SettingsPage from './pages/SettingsPage';
import HelpPage from './pages/HelpPage';
import IntegrationsPage from './pages/IntegrationsPage';
import ConsolePage from './pages/ConsolePage';
import { I18nProvider, useI18n, type Lang } from './i18n';

export type PageId = 'setup' | 'models' | 'chat' | 'server' | 'console' | 'integrations' | 'settings' | 'help';

export interface Settings {
  engineDir: string;
  modelsDir: string;
  port: number;
  language: Lang;
  defaultServerAutostart: boolean;
  activatedModels: {
    alias: string;
    file: string;
    repo: string;
    kv: 'int8' | 'fp16';
    maxContext: number;
    vision?: 'off' | 'dynamic' | 'gpu0' | 'cpu';
  }[];
  /** closing the window hides the app into the system tray instead of quitting */
  minimizeToTray: boolean;
}

export interface ServerStatus {
  state: 'stopped' | 'starting' | 'loading' | 'ready' | 'error';
  detail: string;
  port: number;
}

interface UpdateInfo {
  current: string;
  latest: string;
  available: boolean;
  url: string;
  downloadable: boolean;
}

function UpdateBanner() {
  const { t } = useI18n();
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(() => localStorage.getItem('update-dismissed'));
  const [state, setState] = useState<'idle' | 'downloading' | 'ready' | 'error'>('idle');
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    // active check on mount (cached in main process) — the IPC event alone can race the renderer startup
    window.basalt
      .checkUpdate()
      .then((r) => {
        const res = r as { ok: boolean; info?: UpdateInfo };
        if (res.ok && res.info?.available) setInfo(res.info);
      })
      .catch(() => {});
    const off = window.basalt.onUpdateAvailable((i) => setInfo(i as UpdateInfo));
    const offP = window.basalt.onUpdateProgress((p) => {
      if (typeof p.percent === 'number') {
        setPercent(p.percent);
        if (p.percent >= 100) setState('ready');
      }
    });
    return () => {
      off();
      offP();
    };
  }, []);

  if (!info || !info.available || dismissed === info.latest) return null;

  const startDownload = async () => {
    if (!info.downloadable) {
      window.basalt.openExternal(info.url);
      return;
    }
    setState('downloading');
    setError('');
    const res = (await window.basalt.downloadUpdate()) as { ok: boolean; error?: string };
    if (!res.ok) {
      setState('error');
      setError(res.error ?? '');
    } else {
      setState('ready');
    }
  };

  const install = async () => {
    const res = (await window.basalt.installUpdate()) as { ok: boolean; error?: string };
    if (!res.ok) {
      setState('error');
      setError(res.error ?? '');
    }
  };

  return (
    <div className="update-banner">
      <div style={{ flex: 1 }}>
        <b>{t('update.title')}</b> — {t('update.desc', info.latest, `v${info.current}`)}
        {state === 'downloading' && <div className="muted" style={{ fontSize: 13 }}>{t('update.downloading', percent)}</div>}
        {state === 'error' && <div className="badge red" style={{ marginTop: 6 }}>{t('update.failed', error)}</div>}
      </div>
      {state === 'idle' && (
        <button className="btn primary small" onClick={startDownload}>
          {t('update.button')}
        </button>
      )}
      {state === 'ready' && (
        <button className="btn primary small" onClick={install}>
          {t('update.install')}
        </button>
      )}
      <button
        className="btn small"
        onClick={() => {
          localStorage.setItem('update-dismissed', info.latest);
          setDismissed(info.latest);
        }}
      >
        {t('update.later')}
      </button>
    </div>
  );
}

function AppInner() {
  const { t, lang, setLang, syncLang } = useI18n();
  const [page, setPage] = useState<PageId>('setup');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerStatus>({ state: 'stopped', detail: '', port: 8080 });

  const refreshSettings = useCallback(async () => {
    const s = (await window.basalt.getSettings()) as Settings;
    setSettings(s);
    return s;
  }, []);

  useEffect(() => {
    refreshSettings().then((s) => syncLang(s.language));
    window.basalt.getServerStatus().then((s) => setServerStatus(s as ServerStatus));
    const off1 = window.basalt.onServerStatus((s: { state?: string; detail?: string }) =>
      setServerStatus((prev) => ({
        ...prev,
        state: (s.state as ServerStatus['state']) ?? prev.state,
        detail: s.detail ?? prev.detail,
      })),
    );
    window.basalt.maybeAutostart();
    return () => {
      off1();
    };
  }, [refreshSettings, syncLang]);

  if (!settings) {
    return <div className="boot">{t('app.loading')}</div>;
  }

  const nav: { id: PageId; label: string; icon: string }[] = [
    { id: 'setup', label: t('nav.setup'), icon: '🧩' },
    { id: 'models', label: t('nav.models'), icon: '📦' },
    { id: 'chat', label: t('nav.chat'), icon: '💬' },
    { id: 'server', label: t('nav.server'), icon: '🖥️' },
    // the embedded console is only useful while the server is up (starting/loading/ready)
    ...(serverStatus.state === 'stopped' || serverStatus.state === 'error'
      ? []
      : [{ id: 'console' as PageId, label: t('nav.console'), icon: '🌐' }]),
    { id: 'integrations', label: t('nav.integrations'), icon: '🔌' },
    { id: 'settings', label: t('nav.settings'), icon: '⚙️' },
    { id: 'help', label: t('nav.help'), icon: '❓' },
  ];

  const stateLabel: Record<ServerStatus['state'], string> = {
    stopped: t('status.stopped'),
    starting: t('status.starting'),
    loading: t('status.loading'),
    ready: t('status.ready'),
    error: t('status.error'),
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">B</div>
          <div>
            <div className="brand-name">Basalt Hub</div>
            <div className="brand-sub">{t('brand.sub')}</div>
          </div>
        </div>
        <nav className="nav">
          {nav.map((n) => (
            <button
              key={n.id}
              className={`nav-item ${page === n.id ? 'active' : ''}`}
              onClick={() => setPage(n.id)}
            >
              <span className="nav-icon">{n.icon}</span>
              {n.label}
            </button>
          ))}
        </nav>
        <div className="lang-switch">
          {(['en', 'ru'] as Lang[]).map((l) => (
            <button
              key={l}
              className={`lang-btn ${lang === l ? 'active' : ''}`}
              onClick={() => setLang(l)}
            >
              {l.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="sidebar-footer">
          <div className={`server-dot state-${serverStatus.state}`} />
          <div className="server-label">
            {stateLabel[serverStatus.state]}
            {serverStatus.state === 'ready' && <span className="muted"> :{serverStatus.port}</span>}
          </div>
        </div>
      </aside>
      <main className="content">
        <UpdateBanner />
        {page === 'setup' && (
          <SetupPage
            settings={settings}
            onSettingsChanged={refreshSettings}
            goModels={() => setPage('models')}
            goHelp={() => setPage('help')}
          />
        )}
        {page === 'models' && (
          <ModelsPage settings={settings} onSettingsChanged={refreshSettings} goSetup={() => setPage('setup')} />
        )}
        {page === 'chat' && (
          <ChatPage settings={settings} serverStatus={serverStatus} goSetup={() => setPage('setup')} />
        )}
        {page === 'server' && (
          <ServerPage
            settings={settings}
            serverStatus={serverStatus}
            goSettings={() => setPage('settings')}
            goModels={() => setPage('models')}
            goSetup={() => setPage('setup')}
          />
        )}
        {page === 'console' && <ConsolePage serverStatus={serverStatus} goServer={() => setPage('server')} />}
        {page === 'integrations' && <IntegrationsPage settings={settings} serverStatus={serverStatus} />}
        {page === 'settings' && <SettingsPage settings={settings} onSettingsChanged={refreshSettings} />}
        {page === 'help' && <HelpPage />}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <AppInner />
    </I18nProvider>
  );
}
