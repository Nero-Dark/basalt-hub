import { useCallback, useEffect, useState } from 'react';
import SetupPage from './pages/SetupPage';
import ModelsPage from './pages/ModelsPage';
import ChatPage from './pages/ChatPage';
import ServerPage from './pages/ServerPage';
import SettingsPage from './pages/SettingsPage';
import HelpPage from './pages/HelpPage';
import IntegrationsPage from './pages/IntegrationsPage';
import { I18nProvider, useI18n, type Lang } from './i18n';

export type PageId = 'setup' | 'models' | 'chat' | 'server' | 'integrations' | 'settings' | 'help';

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
}

export interface ServerStatus {
  state: 'stopped' | 'starting' | 'loading' | 'ready' | 'error';
  detail: string;
  port: number;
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
          <ServerPage settings={settings} serverStatus={serverStatus} onSettingsChanged={refreshSettings} />
        )}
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
