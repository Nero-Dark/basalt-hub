import { useCallback, useEffect, useState } from 'react';
import SetupPage from './pages/SetupPage';
import ModelsPage from './pages/ModelsPage';
import ChatPage from './pages/ChatPage';
import ServerPage from './pages/ServerPage';
import SettingsPage from './pages/SettingsPage';
import HelpPage from './pages/HelpPage';

export type PageId = 'setup' | 'models' | 'chat' | 'server' | 'settings' | 'help';

export interface Settings {
  engineDir: string;
  modelsDir: string;
  port: number;
  language: 'ru' | 'en';
  defaultServerAutostart: boolean;
  activatedModels: {
    alias: string;
    file: string;
    repo: string;
    kv: 'int8' | 'fp16';
    maxContext: number;
  }[];
}

export interface ServerStatus {
  state: 'stopped' | 'starting' | 'loading' | 'ready' | 'error';
  detail: string;
  port: number;
}

const NAV: { id: PageId; label: string; icon: string }[] = [
  { id: 'setup', label: 'Установка', icon: '🧩' },
  { id: 'models', label: 'Модели', icon: '📦' },
  { id: 'chat', label: 'Чат', icon: '💬' },
  { id: 'server', label: 'Сервер', icon: '🖥️' },
  { id: 'settings', label: 'Настройки', icon: '⚙️' },
  { id: 'help', label: 'Помощь', icon: '❓' },
];

const STATE_LABEL: Record<ServerStatus['state'], string> = {
  stopped: 'Остановлен',
  starting: 'Запускается…',
  loading: 'Загрузка модели…',
  ready: 'Готов',
  error: 'Ошибка',
};

export default function App() {
  const [page, setPage] = useState<PageId>('setup');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerStatus>({ state: 'stopped', detail: '', port: 8080 });

  const refreshSettings = useCallback(async () => {
    const s = (await window.basalt.getSettings()) as Settings;
    setSettings(s);
    return s;
  }, []);

  useEffect(() => {
    refreshSettings();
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
  }, [refreshSettings]);

  if (!settings) {
    return <div className="boot">Загрузка…</div>;
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">B</div>
          <div>
            <div className="brand-name">Basalt Hub</div>
            <div className="brand-sub">локальный ИИ</div>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((n) => (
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
        <div className="sidebar-footer">
          <div className={`server-dot state-${serverStatus.state}`} />
          <div className="server-label">
            {STATE_LABEL[serverStatus.state]}
            {serverStatus.state === 'ready' && <span className="muted"> :{serverStatus.port}</span>}
          </div>
        </div>
      </aside>
      <main className="content">
        {page === 'setup' && <SetupPage settings={settings} onSettingsChanged={refreshSettings} goModels={() => setPage('models')} goHelp={() => setPage('help')} />}
        {page === 'models' && <ModelsPage settings={settings} onSettingsChanged={refreshSettings} goSetup={() => setPage('setup')} />}
        {page === 'chat' && <ChatPage settings={settings} serverStatus={serverStatus} goSetup={() => setPage('setup')} />}
        {page === 'server' && <ServerPage settings={settings} serverStatus={serverStatus} onSettingsChanged={refreshSettings} />}
        {page === 'settings' && <SettingsPage settings={settings} onSettingsChanged={refreshSettings} />}
        {page === 'help' && <HelpPage />}
      </main>
    </div>
  );
}
