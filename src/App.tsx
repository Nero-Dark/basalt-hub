import { lazy, Suspense, useCallback, useEffect, useState } from 'react';

// Pages load on demand: each becomes its own chunk, so the startup bundle
// stays small and the heaviest deps (highlight.js, marked) only ship with the
// page that imports them.
const SetupPage = lazy(() => import('./pages/SetupPage'));
const ModelsPage = lazy(() => import('./pages/ModelsPage'));
const ChatPage = lazy(() => import('./pages/ChatPage'));
const ServerPage = lazy(() => import('./pages/ServerPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const HelpPage = lazy(() => import('./pages/HelpPage'));
const IntegrationsPage = lazy(() => import('./pages/IntegrationsPage'));
const ConsolePage = lazy(() => import('./pages/ConsolePage'));
// the only startup-path importer of the markdown stack — see WhatsNewModal.tsx
const WhatsNewModal = lazy(() => import('./components/WhatsNewModal'));
import { I18nProvider, useI18n, LANGS, LANG_LABELS } from './i18n';
import brandIcon from '../build/icon-ui.png';
import { resolveTheme, THEME_KEY, type Theme } from './theme';
import { useAppUpdater } from './hooks/useAppUpdater';
import type { PageId, Settings, ServerMetrics, ServerStatus } from './types';

// re-exported so pages can keep importing the shared contracts from '../App'
export type { PageId, PromptPreset, Settings, ServerMetrics, ServerStatus } from './types';

function UpdateBanner() {
  const { t } = useI18n();
  const updater = useAppUpdater({ autoCheck: true, readyOnProgress: true });
  const [dismissed, setDismissed] = useState<string | null>(() => localStorage.getItem('update-dismissed'));
  const info = updater.info;

  if (!info || !info.available || dismissed === info.latest) return null;

  return (
    <div className="update-banner">
      <div style={{ flex: 1 }}>
        <b>{t('update.title')}</b> — {t('update.desc', info.latest, `v${info.current}`)}
        {updater.state === 'downloading' && <div className="muted" style={{ fontSize: 13 }}>{t('update.downloading', updater.percent)}</div>}
        {updater.state === 'error' && <div className="badge red" style={{ marginTop: 6 }}>{t('update.failed', updater.error)}</div>}
      </div>
      {updater.state === 'idle' && (
        <button className="btn primary small" onClick={updater.startDownload}>
          {t('update.button')}
        </button>
      )}
      {updater.state === 'ready' && (
        <button className="btn primary small" onClick={updater.install}>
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

interface EngineUpdate {
  installed: boolean;
  version: string | null;
  latest: string | null;
  updateAvailable: boolean;
}

/** Shown on every page while the installed Basalt engine has a newer release on GitHub.
 *  The action reuses the engine install flow of the Setup wizard (engine:install IPC). */
function EngineUpdateBanner() {
  const { t } = useI18n();
  const [info, setInfo] = useState<EngineUpdate | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [stage, setStage] = useState<'idle' | 'running' | 'error'>('idle');
  const [prog, setProg] = useState<{ stage: string; detail?: string; percent?: number } | null>(null);
  const [error, setError] = useState('');

  const check = useCallback(() => {
    window.basalt
      .checkEngineUpdate()
      .then((u) => setInfo(u as EngineUpdate))
      .catch(() => {});
  }, []);

  useEffect(() => {
    // once per app start — the main process caches the GitHub check for an hour
    check();
    const off = window.basalt.onEngineProgress((p) => {
      setProg(p);
      if (p.stage === 'done') {
        setStage('idle');
        setInfo(null); // the update is in — confirm with a fresh check
        check();
      } else if (p.stage === 'error') {
        setStage('error');
        setError(p.detail ?? '');
      } else if (p.stage === 'cancelled') {
        setStage('idle');
      }
    });
    return off;
  }, [check]);

  if (!info?.updateAvailable || !info.latest || !info.version || dismissed) return null;

  const startUpdate = async () => {
    setStage('running');
    setError('');
    setProg(null);
    try {
      const res = (await window.basalt.installEngine()) as { ok: boolean; cancelled?: boolean; error?: string };
      // the outcome normally arrives through the engine:progress events above
      if (!res.ok && !res.cancelled) {
        setStage('error');
        setError(res.error ?? '');
      }
    } catch {
      setStage('error');
    }
  };

  return (
    <div className="update-banner">
      <div style={{ flex: 1 }}>
        <b>🧩 {t('engineUpdate.avail', info.latest, info.version)}</b>
        {stage === 'running' && (
          <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
            {prog?.detail || prog?.stage || t('engineUpdate.updating')}
            {typeof prog?.percent === 'number' && ` — ${prog.percent}%`}
          </div>
        )}
        {stage === 'error' && (
          <div className="badge red" style={{ marginTop: 6 }}>{t('engineUpdate.failed', error)}</div>
        )}
      </div>
      {stage === 'running' ? (
        <button className="btn small danger" onClick={() => window.basalt.cancelEngineInstall()}>
          {t('engineUpdate.cancel')}
        </button>
      ) : (
        <>
          <button className="btn primary small" onClick={startUpdate}>
            {stage === 'error' ? t('engineUpdate.retry') : t('engineUpdate.btn')}
          </button>
          <button className="btn small" onClick={() => setDismissed(true)}>
            {t('engineUpdate.later')}
          </button>
        </>
      )}
    </div>
  );
}

/** Shown on every page while the engine is down after repeated crashes. */
function CrashBanner({ status, onGoServer }: { status: ServerStatus; onGoServer: () => void }) {
  const { t } = useI18n();
  if (!status.gaveUp || status.state !== 'error') return null;
  const restart = async () => {
    await window.basalt.startServer();
  };
  return (
    <div className="crash-banner">
      <div style={{ flex: 1 }}>
        <b>💥 {t('crash.banner', status.crashCount ?? 3)}</b>
        <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{t('crash.bannerDesc')}</div>
      </div>
      <button className="btn primary small" onClick={restart}>
        {t('crash.restart')}
      </button>
      <button className="btn small" onClick={onGoServer}>
        {t('crash.viewLogs')}
      </button>
    </div>
  );
}

function AppInner() {
  const { t, lang, setLang, syncLang } = useI18n();
  const [page, setPage] = useState<PageId>('setup');
  // Chat stays mounted after the first visit and is hidden (display:none)
  // while another tab is active. Unmounting it on tab switch used to drop
  // the open conversation, the unsent input and the listeners for the
  // streaming reply: the request and the answer vanished from the view while
  // the engine kept generating, and the exchange was never persisted.
  const [chatVisited, setChatVisited] = useState(false);
  useEffect(() => {
    if (page === 'chat') setChatVisited(true);
  }, [page]);
  // renderer-only theme preference (localStorage, not electron settings)
  const [theme, setTheme] = useState<Theme>(() => resolveTheme(localStorage.getItem(THEME_KEY)));
  const changeTheme = useCallback((next: Theme) => {
    setTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* storage unavailable (private mode etc.) — the theme just won't persist */
    }
  }, []);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerStatus>({ state: 'stopped', detail: '', port: 8080 });
  // engine installed + Python env ready + a suitable GPU → the Setup wizard is no longer needed
  const [setupDone, setSetupDone] = useState(false);
  // session flag: the "what's new" modal appears at most once per app start
  const [whatsNewDone, setWhatsNewDone] = useState(false);
  const dismissWhatsNew = useCallback(() => setWhatsNewDone(true), []);

  // apply the theme to the document element on mount and whenever it changes
  // (styles.css keys the light palette off html[data-theme='light'])
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // clicking the "reply finished" system notification: the main process
  // restored the window and asks the renderer to switch to the chat tab
  useEffect(() => {
    const off = window.basalt.onNavigate((p: string) => {
      if (p === 'chat') setPage('chat');
    });
    return off;
  }, []);

  const refreshSettings = useCallback(async () => {
    const s = (await window.basalt.getSettings()) as Settings;
    setSettings(s);
    return s;
  }, []);

  const evalSetup = useCallback(async (): Promise<boolean> => {
    try {
      const [st, gpu] = (await Promise.all([window.basalt.getEngineStatus(), window.basalt.checkGpu()])) as [
        { installed: boolean; hasVenv: boolean },
        { ok: boolean },
      ];
      const done = st.installed && st.hasVenv && gpu.ok;
      setSetupDone(done);
      return done;
    } catch {
      setSetupDone(false);
      return false;
    }
  }, []);

  // settings changed somewhere → engine state may have changed too (install finished etc.)
  const onSettingsChanged = useCallback(() => {
    refreshSettings();
    evalSetup();
  }, [refreshSettings, evalSetup]);

  // live engine metrics in the sidebar, sampled while the server is ready
  const [metrics, setMetrics] = useState<ServerMetrics | null>(null);
  useEffect(() => {
    if (serverStatus.state !== 'ready') {
      setMetrics(null);
      return;
    }
    let alive = true;
    const tick = async () => {
      try {
        const m = (await window.basalt.getServerMetrics()) as ServerMetrics | null;
        if (alive) setMetrics(m);
      } catch {
        /* sampling is best-effort */
      }
    };
    tick();
    const id = setInterval(tick, 6000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [serverStatus.state]);

  useEffect(() => {
    refreshSettings().then((s) => syncLang(s.language));
    // first launch with everything ready → land on the models page instead of the wizard
    evalSetup().then((done) => {
      if (done) setPage((p) => (p === 'setup' ? 'models' : p));
    });
    window.basalt.getServerStatus().then((s) => setServerStatus(s as ServerStatus));
    const off1 = window.basalt.onServerStatus((s: { state?: string; detail?: string; gaveUp?: boolean; crashCount?: number; port?: number; lanUrls?: string[]; lanBound?: boolean; webchat?: { running: boolean; port: number | null } }) =>
      setServerStatus((prev) => ({
        ...prev,
        state: (s.state as ServerStatus['state']) ?? prev.state,
        detail: s.detail ?? prev.detail,
        gaveUp: s.gaveUp ?? prev.gaveUp,
        crashCount: s.crashCount ?? prev.crashCount,
        port: s.port ?? prev.port,
        lanUrls: s.lanUrls ?? prev.lanUrls,
        lanBound: s.lanBound ?? prev.lanBound,
        webchat: s.webchat ?? prev.webchat,
      })),
    );
    window.basalt.maybeAutostart();
    return () => {
      off1();
    };
  }, [refreshSettings, syncLang, evalSetup]);

  if (!settings) {
    return <div className="boot">{t('app.loading')}</div>;
  }

  const nav: { id: PageId; label: string; icon: string }[] = [
    // the setup wizard disappears once the engine is installed and the system is suitable
    ...(setupDone
      ? []
      : [{ id: 'setup' as PageId, label: t('nav.setup'), icon: '🧩' }]),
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
          <img className="brand-mark" src={brandIcon} alt="" />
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
          {LANGS.map((l) => (
            <button
              key={l}
              className={`lang-btn ${lang === l ? 'active' : ''}`}
              onClick={() => setLang(l)}
            >
              {LANG_LABELS[l]}
            </button>
          ))}
        </div>
        <div className="sidebar-footer">
          <div className={`server-dot state-${serverStatus.state}`} />
          <div className="server-label">
            {stateLabel[serverStatus.state]}
            {serverStatus.state === 'ready' && <span className="muted"> :{serverStatus.port}</span>}
          </div>
          {metrics && (
            <div className="side-metrics" title={t('metrics.hint')}>
              <div>
                ⚡ {typeof metrics.tok_s === 'number' ? metrics.tok_s.toFixed(1) : '—'} tok/s ·{' '}
                {/* /metrics reports VRAM in bytes (hardware.gpus[].mem_used) — convert to GiB via 1024³ */}
                {metrics.vram_used !== undefined ? `${(metrics.vram_used / 1024 ** 3).toFixed(1)}/${(metrics.vram_total !== undefined ? (metrics.vram_total / 1024 ** 3).toFixed(1) : '?')}` : '—'} GiB
              </div>
              <div>
                GPU {metrics.gpu_util ?? '—'}% · {metrics.gpu_temp ?? '—'}°C
              </div>
            </div>
          )}
        </div>
      </aside>
      <main className="content">
        <UpdateBanner />
        <EngineUpdateBanner />
        <CrashBanner status={serverStatus} onGoServer={() => setPage('server')} />
        <Suspense fallback={<div className="boot">{t('app.loading')}</div>}>
          {page === 'setup' && (
            <SetupPage
              settings={settings}
              onSettingsChanged={onSettingsChanged}
              goModels={() => setPage('models')}
              goHelp={() => setPage('help')}
            />
          )}
          {page === 'models' && (
            <ModelsPage settings={settings} onSettingsChanged={onSettingsChanged} />
          )}
          {/* Chat stays mounted after the first visit: display:contents keeps
              it laid out exactly like a direct child of the page container
              while it is the active page; display:none hides it WITHOUT
              unmounting, so the conversation, the stream listeners and the
              unsent input all survive tab switches */}
          {chatVisited && (
            <div style={{ display: page === 'chat' ? 'contents' : 'none' }}>
              <ChatPage
                settings={settings}
                serverStatus={serverStatus}
                goSetup={() => setPage('setup')}
                active={page === 'chat'}
              />
            </div>
          )}
          {page === 'server' && (
            <ServerPage
              settings={settings}
              serverStatus={serverStatus}
              metrics={metrics}
              onSettingsChanged={onSettingsChanged}
              goSettings={() => setPage('settings')}
              goModels={() => setPage('models')}
              goSetup={() => setPage('setup')}
            />
          )}
          {page === 'console' && (
            <ConsolePage
              serverStatus={serverStatus}
              goServer={() => setPage('server')}
              lanApiKey={settings && settings.lanExpose ? settings.lanApiKey : ''}
            />
          )}
          {page === 'integrations' && <IntegrationsPage settings={settings} serverStatus={serverStatus} />}
          {page === 'settings' && (
            <SettingsPage
              settings={settings}
              onSettingsChanged={onSettingsChanged}
              theme={theme}
              onThemeChange={changeTheme}
            />
          )}
          {page === 'help' && <HelpPage />}
        </Suspense>
      </main>
      {!whatsNewDone &&
        window.basalt?.appVersion &&
        settings.lastSeenVersion !== window.basalt.appVersion && (
          <Suspense fallback={null}>
            <WhatsNewModal
              appVersion={window.basalt.appVersion}
              lastSeenVersion={settings.lastSeenVersion}
              onDismiss={dismissWhatsNew}
            />
          </Suspense>
        )}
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
