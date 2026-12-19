import { useCallback, useEffect, useState } from 'react';

import SetupPage from './pages/SetupPage';
import ModelsPage from './pages/ModelsPage';
import ChatPage from './pages/ChatPage';
import ServerPage from './pages/ServerPage';
import SettingsPage from './pages/SettingsPage';
import HelpPage from './pages/HelpPage';
import IntegrationsPage from './pages/IntegrationsPage';
import ConsolePage from './pages/ConsolePage';
import { I18nProvider, useI18n, LANGS, LANG_LABELS, type Lang } from './i18n';
import { whatsNewMarkdown } from './changelog';
import { renderReleaseNotes } from './markdown';

export type PageId = 'setup' | 'models' | 'chat' | 'server' | 'console' | 'integrations' | 'settings' | 'help';

export interface PromptPreset {
  id: string;
  name: string;
  text: string;
}

export interface Settings {
  engineDir: string;
  modelsDir: string;
  port: number;
  /** engine --max-running: how many requests run at once (1..64) */
  maxRunning: number;
  language: Lang;
  /** saved system-prompt presets managed on the chat page */
  prompts: PromptPreset[];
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
  /** listen on 0.0.0.0 so other devices on the local network can reach the server */
  lanExpose: boolean;
  /** API key required by /v1/* while LAN exposure is on ('' = not generated yet) */
  lanApiKey: string;
  /** app version whose "what's new" release notes were already shown ('' = never) */
  lastSeenVersion: string;
  /** opt in to sharing anonymous benchmark scores on the public leaderboard (default off).
   *  Persisted via saveSettings — needs `leaderboardOptIn` in electron/lib/store.ts
   *  (AppSettings + defaults) and in store-ipc.ts WRITABLE_FIELDS to survive restarts. */
  leaderboardOptIn?: boolean;
}

export interface ServerStatus {
  state: 'stopped' | 'starting' | 'loading' | 'ready' | 'error';
  detail: string;
  port: number;
  /** the watchdog ran out of restart attempts — show the crash UI, not a generic error */
  gaveUp?: boolean;
  crashCount?: number;
  /** http://<lan-ip>:<port> addresses while LAN exposure is on */
  lanUrls?: string[];
  /** the engine really listens on 0.0.0.0 right now (LAN on AND key file written;
   *  false when LAN exposure was downgraded to loopback-only) */
  lanBound?: boolean;
}

/** Live engine metrics sampled from the Basalt /metrics endpoint. */
export interface ServerMetrics {
  tok_s?: number;
  gpu_util?: number;
  vram_used?: number;
  vram_total?: number;
  gpu_temp?: number;
  /** MoE experts currently cached in system RAM, MiB (0 = everything fits VRAM) */
  ram_experts_mib?: number;
  /** free VRAM in MiB — engine usage ≈ total VRAM minus this */
  vram_free_mib?: number;
  /** KV cache quantization reported by the engine ('int8' / 'fp16') */
  kv?: string;
  /** engine spill info as reported, null when nothing spilled */
  spill?: unknown;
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
    if (!confirm(t('update.confirmInstall'))) return;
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

const RELEASES_API = 'https://api.github.com/repos/Nero-Dark/basalt-hub/releases/latest';

/**
 * Shown once after the app itself was updated. Prefers the bundled localized
 * notes for the exact running version (instant, correct language, works
 * offline); only versions without a bundled entry fall back to fetching the
 * latest GitHub release of basalt-hub. Never blocks the user — when the
 * fetch fails (offline / rate-limited) the version is marked as seen and the
 * modal is skipped; the parent keeps a session flag so it never nags.
 */
function WhatsNewModal({
  appVersion,
  lastSeenVersion,
  onDismiss,
}: {
  appVersion: string;
  lastSeenVersion: string;
  onDismiss: () => void;
}) {
  const { t, lang } = useI18n();
  const [release, setRelease] = useState<{ tag: string; body: string } | null>(null);

  // bundled notes: cumulative when versions were skipped between lastSeen and
  // the running one, bare entry otherwise; recomputed on every language switch
  const bundled = whatsNewMarkdown(appVersion, lastSeenVersion, lang);

  useEffect(() => {
    if (bundled) return; // nothing to fetch, the notes are already here
    let alive = true;
    fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`GitHub API: HTTP ${r.status}`))))
      .then((rel: { tag_name?: string; body?: string }) => {
        if (alive) setRelease({ tag: rel.tag_name ?? '', body: rel.body ?? '' });
      })
      .catch(() => {
        if (!alive) return;
        // offline or rate-limited: mark the version as seen so the user is never blocked
        window.basalt.saveSettings({ lastSeenVersion: appVersion });
        onDismiss();
      });
    return () => {
      alive = false;
    };
  }, [appVersion, onDismiss, bundled]);

  const gotIt = () => {
    window.basalt.saveSettings({ lastSeenVersion: appVersion });
    onDismiss();
  };

  return (
    <div className="modal-overlay">
      <div className="modal-card">
        <h2 className="modal-title">
          {t('whatsnew.title')}
          <span className="badge blue">{release?.tag ?? `v${appVersion}`}</span>
        </h2>
        <div className="modal-body markdown-body">
          {bundled ? (
            <div dangerouslySetInnerHTML={{ __html: renderReleaseNotes(bundled) }} />
          ) : release ? (
            <div dangerouslySetInnerHTML={{ __html: renderReleaseNotes(release.body) }} />
          ) : (
            <div className="muted">{t('whatsnew.loading')}</div>
          )}
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn primary" onClick={gotIt}>
            {t('whatsnew.gotIt')}
          </button>
        </div>
      </div>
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
  const [settings, setSettings] = useState<Settings | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerStatus>({ state: 'stopped', detail: '', port: 8080 });
  // engine installed + Python env ready + a suitable GPU → the Setup wizard is no longer needed
  const [setupDone, setSetupDone] = useState(false);
  // session flag: the "what's new" modal appears at most once per app start
  const [whatsNewDone, setWhatsNewDone] = useState(false);
  const dismissWhatsNew = useCallback(() => setWhatsNewDone(true), []);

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
    const off1 = window.basalt.onServerStatus((s: { state?: string; detail?: string; gaveUp?: boolean; crashCount?: number; port?: number; lanUrls?: string[]; lanBound?: boolean }) =>
      setServerStatus((prev) => ({
        ...prev,
        state: (s.state as ServerStatus['state']) ?? prev.state,
        detail: s.detail ?? prev.detail,
        gaveUp: s.gaveUp ?? prev.gaveUp,
        crashCount: s.crashCount ?? prev.crashCount,
        port: s.port ?? prev.port,
        lanUrls: s.lanUrls ?? prev.lanUrls,
        lanBound: s.lanBound ?? prev.lanBound,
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
                {metrics.vram_used !== undefined ? `${(metrics.vram_used / 1e9).toFixed(1)}/${(metrics.vram_total !== undefined ? (metrics.vram_total / 1e9).toFixed(1) : '?')}` : '—'} GB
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
        {page === 'setup' && (
          <SetupPage
            settings={settings}
            onSettingsChanged={onSettingsChanged}
            goModels={() => setPage('models')}
            goHelp={() => setPage('help')}
          />
        )}
        {page === 'models' && (
          <ModelsPage settings={settings} onSettingsChanged={onSettingsChanged} goSetup={() => setPage('setup')} />
        )}
        {page === 'chat' && (
          <ChatPage settings={settings} serverStatus={serverStatus} goSetup={() => setPage('setup')} />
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
        {page === 'settings' && <SettingsPage settings={settings} onSettingsChanged={onSettingsChanged} />}
        {page === 'help' && <HelpPage />}
      </main>
      {!whatsNewDone &&
        window.basalt?.appVersion &&
        settings.lastSeenVersion !== window.basalt.appVersion && (
          <WhatsNewModal
            appVersion={window.basalt.appVersion}
            lastSeenVersion={settings.lastSeenVersion}
            onDismiss={dismissWhatsNew}
          />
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
