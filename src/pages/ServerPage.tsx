import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import type { Settings, ServerStatus } from '../App';

export default function ServerPage({
  settings,
  serverStatus,
  onSettingsChanged,
}: {
  settings: Settings;
  serverStatus: ServerStatus;
  onSettingsChanged: () => void;
}) {
  const t = useT();
  const [logs, setLogs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  const badgeFor: Record<ServerStatus['state'], { cls: string; key: string }> = {
    stopped: { cls: '', key: 'status.stopped' },
    starting: { cls: 'yellow', key: 'status.starting' },
    loading: { cls: 'yellow', key: 'status.loading' },
    ready: { cls: 'green', key: 'status.ready' },
    error: { cls: 'red', key: 'status.error' },
  };
  const badge = badgeFor[serverStatus.state];

  useEffect(() => {
    window.basalt.getServerLogs().then((l) => setLogs(l as string[]));
    const off = window.basalt.onServerLog((line) => {
      setLogs((prev) => {
        const next = [...prev, line];
        return next.length > 600 ? next.slice(next.length - 600) : next;
      });
    });
    return () => off();
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [logs]);

  const start = async () => {
    setBusy(true);
    const res = (await window.basalt.startServer()) as { ok: boolean; error?: string };
    setBusy(false);
    if (!res.ok && res.error) alert(res.error);
  };

  const stop = async () => {
    setBusy(true);
    await window.basalt.stopServer();
    setBusy(false);
  };

  const toggleAutostart = async () => {
    await window.basalt.saveSettings({ defaultServerAutostart: !settings.defaultServerAutostart });
    onSettingsChanged();
  };

  const running = serverStatus.state !== 'stopped' && serverStatus.state !== 'error';

  return (
    <div>
      <h1 className="page-title">{t('server.title')}</h1>
      <p className="page-sub">{t('server.sub')}</p>

      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>{t('server.state')}</h3>
          <span className={`badge ${badge.cls}`}>{t(badge.key)}</span>
          <span className="spacer" />
          <span className="muted">:{settings.port}</span>
        </div>
        {serverStatus.detail && <div className="muted" style={{ marginTop: 6, fontSize: 13 }}>{serverStatus.detail}</div>}

        <div className="row" style={{ marginTop: 14 }}>
          {!running ? (
            <button className="btn primary" onClick={start} disabled={busy}>
              {t('server.start')}
            </button>
          ) : (
            <button className="btn danger" onClick={stop} disabled={busy}>
              {t('server.stop')}
            </button>
          )}
          {serverStatus.state === 'ready' && (
            <button className="btn" onClick={() => window.basalt.openExternal(`http://127.0.0.1:${settings.port}/`)}>
              {t('server.openConsole')}
            </button>
          )}
          <label className="row" style={{ gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.defaultServerAutostart}
              onChange={toggleAutostart}
              style={{ accentColor: 'var(--accent)' }}
            />
            {t('server.autostart')}
          </label>
        </div>

        {settings.activatedModels.length === 0 && (
          <div className="badge yellow" style={{ marginTop: 12 }}>
            {t('server.noModels')}
          </div>
        )}
        {settings.activatedModels.length > 0 && (
          <div className="muted" style={{ marginTop: 10, fontSize: 13 }}>
            {t(
              'server.inConfig',
              settings.activatedModels
                .map((m) => `${m.alias} (${m.file}, ${t('models.context', m.maxContext)})`)
                .join(' · '),
            )}
          </div>
        )}
      </div>

      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>{t('server.log')}</h3>
          <span className="spacer" />
          <button className="btn small" onClick={() => setLogs([])}>
            {t('server.clear')}
          </button>
        </div>
        <div className="console" ref={logRef} style={{ marginTop: 10, maxHeight: 380 }}>
          {logs.length === 0
            ? t('server.logEmpty')
            : logs.map((l) => (l.endsWith('\n') ? l : l + '\n')).join('')}
        </div>
      </div>
    </div>
  );
}
