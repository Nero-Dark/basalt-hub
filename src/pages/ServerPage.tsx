import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import type { Settings, ServerStatus, ServerMetrics } from '../App';
import TuningWizard from './TuningWizard';
import BenchCard from '../components/server/BenchCard';
import LanCard from '../components/server/LanCard';
import FfmpegCard from '../components/server/FfmpegCard';
import LogCard from '../components/server/LogCard';

/** Result of window.basalt.gpuFit() — total VRAM per GPU + system RAM, MiB. */
interface GpuFitInfo {
  ok: boolean;
  vramMiBs: number[];
  ramMiBs: number;
}

/** Classify a server failure into something a non-technical user can act on. */
type ErrorKind = 'port' | 'gpu' | 'model' | 'generic';

function classifyError(detail: string, logs: string[]): ErrorKind {
  const text = `${detail}\n${logs.slice(-40).join('\n')}`.toLowerCase();
  if (/eaddrinuse|address already in use|only one usage of each socket|port .*in use|bind/.test(text)) return 'port';
  if (/cuda|cublas|gpu|driver|blackwell|sm_12|vulkan|no kernel image/.test(text)) return 'gpu';
  if (/\.basalt|model file|model .*not found|no such file.*model|weight/.test(text)) return 'model';
  return 'generic';
}

export default function ServerPage({
  settings,
  serverStatus,
  metrics,
  onSettingsChanged,
  goSettings,
  goModels,
  goSetup,
}: {
  settings: Settings;
  serverStatus: ServerStatus;
  metrics: ServerMetrics | null;
  onSettingsChanged: () => void;
  goSettings: () => void;
  goModels: () => void;
  goSetup: () => void;
}) {
  const t = useT();
  const [logs, setLogs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState('');
  const [lanRestarting, setLanRestarting] = useState(false);
  const [gpuFit, setGpuFit] = useState<GpuFitInfo | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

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

  // total VRAM for the "Memory layout" card — fetched once (nvidia-smi is slow)
  useEffect(() => {
    window.basalt
      .gpuFit()
      .then((g) => setGpuFit(g as GpuFitInfo))
      .catch(() => {});
  }, []);

  const start = async () => {
    setBusy(true);
    setStartError('');
    const res = (await window.basalt.startServer()) as { ok: boolean; error?: string };
    setBusy(false);
    if (!res.ok && res.error) setStartError(t('server.startFailed', res.error));
  };

  const stop = async () => {
    setBusy(true);
    await window.basalt.stopServer();
    setBusy(false);
  };

  // the bind address (and the API key) are decided at spawn time, so a running
  // engine must restart for a LAN-exposure change to take effect
  const restartEngine = async () => {
    if (serverStatus.state === 'stopped' || serverStatus.state === 'error') return;
    setLanRestarting(true);
    await window.basalt.stopServer();
    // wait until the engine really exited before spawning the new one —
    // poll getServerStatus with a timeout fallback so a stuck stop cannot
    // hang the restart forever (after the timeout we start anyway)
    const deadline = Date.now() + 5000;
    for (;;) {
      const st = (await window.basalt.getServerStatus()) as ServerStatus;
      if (st.state === 'stopped' || st.state === 'error') break;
      if (Date.now() >= deadline) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    await window.basalt.startServer();
    setLanRestarting(false);
  };

  const toggleLan = async () => {
    const next = !settings.lanExpose;
    await window.basalt.saveSettings({ lanExpose: next });
    // generate the key right away so the card shows it without waiting for a start
    if (next) await window.basalt.lanKey();
    onSettingsChanged();
    await restartEngine();
  };

  const regenerateKey = async () => {
    await window.basalt.saveSettings({ lanApiKey: '' });
    await window.basalt.lanKey();
    onSettingsChanged();
    await restartEngine();
  };

  const running = serverStatus.state !== 'stopped' && serverStatus.state !== 'error';
  // watchdog exhaustion gets its own card: the generic classifier cannot see it in the text
  const errKind = serverStatus.gaveUp ? 'crash' : classifyError(serverStatus.detail, logs);

  // "Memory layout" numbers — the engine reports MiB, we show GiB
  const fmtGiB = (mib: number) => `${(mib / 1024).toFixed(1)} GiB`;
  const vramTotalMiB = gpuFit?.ok ? gpuFit.vramMiBs.reduce((a, b) => a + b, 0) : 0;
  const vramUsedMiB =
    vramTotalMiB > 0 && typeof metrics?.vram_free_mib === 'number'
      ? Math.max(0, vramTotalMiB - metrics.vram_free_mib)
      : null;
  const spillText =
    metrics?.spill == null
      ? ''
      : typeof metrics.spill === 'string'
        ? metrics.spill
        : JSON.stringify(metrics.spill);
  // the card only makes sense when the engine actually reported memory-layout fields
  const hasMemLayout =
    serverStatus.state === 'ready' &&
    metrics != null &&
    (metrics.ram_experts_mib !== undefined || metrics.vram_free_mib !== undefined || metrics.kv !== undefined);

  return (
    <div>
      <h1 className="page-title">{t('server.title')}</h1>
      <p className="page-sub">{t('server.sub')}</p>

      {serverStatus.state === 'error' && (
        <div className="card error-card">
          <h3>
            {errKind === 'crash' && <>💥 {t('server.errCrash', serverStatus.crashCount ?? 3)}</>}
            {errKind === 'port' && <>🔌 {t('server.errPortBusy')}</>}
            {errKind === 'gpu' && <>🎮 {t('server.errGpu')}</>}
            {errKind === 'model' && <>📦 {t('server.errModel')}</>}
            {errKind === 'generic' && <>⚠️ {t('server.errGeneric')}</>}
          </h3>
          <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.55, margin: '6px 0 10px' }}>
            {errKind === 'crash' && t('server.errCrashDesc')}
            {errKind === 'port' && t('server.errPortBusyDesc', settings.port)}
            {errKind === 'gpu' && t('server.errGpuDesc')}
            {errKind === 'model' && t('server.errModelDesc')}
            {errKind === 'generic' && t('server.errGenericDesc')}
          </p>
          {serverStatus.detail && (
            <div className="console" style={{ maxHeight: 110, marginBottom: 10, fontSize: 12 }}>
              {serverStatus.detail}
            </div>
          )}
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {errKind === 'crash' && (
              <button className="btn primary small" onClick={start} disabled={busy}>
                {t('server.start')}
              </button>
            )}
            {errKind === 'port' && (
              <button className="btn primary small" onClick={goSettings}>
                {t('server.goSettings')}
              </button>
            )}
            {errKind === 'gpu' && (
              <>
                <button className="btn primary small" onClick={goSetup}>
                  {t('server.goSetup')}
                </button>
                <button
                  className="btn small"
                  onClick={() => window.basalt.openExternal('https://www.nvidia.com/drivers')}
                >
                  {t('server.nvidiaDrivers')}
                </button>
              </>
            )}
            {errKind === 'model' && (
              <button className="btn primary small" onClick={goModels}>
                {t('server.goModels')}
              </button>
            )}
            <button
              className="btn small"
              onClick={() => window.basalt.copyText(`${serverStatus.detail}\n${logs.slice(-30).join('\n')}`)}
            >
              {t('server.copyError')}
            </button>
          </div>
        </div>
      )}

      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>{t('server.state')}</h3>
          <span className={`badge ${badge.cls}`}>{t(badge.key)}</span>
          <span className="spacer" />
          <span className="muted">
            {running
              ? serverStatus.lanBound
                ? `0.0.0.0:${settings.port}`
                : `127.0.0.1:${settings.port}`
              : `:${settings.port}`}
          </span>
          {running && serverStatus.lanBound && (
            <span className="badge yellow" title={t('server.lanSharedHint')}>
              {t('server.lanShared')}
            </span>
          )}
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
          <button className="btn" onClick={() => setWizardOpen(true)}>
            {t('server.tuneBtn')}
          </button>
        </div>

        {startError && (
          <div className="badge red" style={{ marginTop: 10 }}>
            {startError}
          </div>
        )}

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
                .map(
                  (m) =>
                    `${m.alias} (${m.file}, ${t('models.context', m.maxContext)}${
                      m.vision && m.vision !== 'off' ? ', vision' : ''
                    })`,
                )
                .join(' · '),
            )}
          </div>
        )}
      </div>

      {hasMemLayout && metrics && (
        <div className="card">
          <div className="row">
            <h3 style={{ margin: 0 }}>{t('server.memTitle')}</h3>
            <span className="spacer" />
            {typeof metrics.ram_experts_mib === 'number' &&
              (metrics.ram_experts_mib === 0 ? (
                <span className="badge green">{t('server.memVerdictFull')}</span>
              ) : (
                <span className="badge yellow">
                  {t('server.memVerdictPartial', (metrics.ram_experts_mib / 1024).toFixed(1))}
                </span>
              ))}
          </div>
          <div style={{ marginTop: 10, fontSize: 13.5, lineHeight: 1.9 }}>
            <div>
              <span className="muted">{t('server.memVram')}: </span>
              {vramUsedMiB !== null ? `${fmtGiB(vramUsedMiB)} / ${fmtGiB(vramTotalMiB)}` : '—'}
            </div>
            <div>
              <span className="muted">{t('server.memRam')}: </span>
              {typeof metrics.ram_experts_mib === 'number' ? fmtGiB(metrics.ram_experts_mib) : '—'}
            </div>
            <div>
              <span className="muted">{t('server.memKv')}: </span>
              {metrics.kv ?? '—'}
            </div>
          </div>
          {metrics.spill != null && (
            <div className="badge red" style={{ marginTop: 10 }}>
              {t('server.memSpill', spillText)}
            </div>
          )}
        </div>
      )}

      <BenchCard settings={settings} onSettingsChanged={onSettingsChanged} />

      <LanCard
        lanExpose={settings.lanExpose}
        lanApiKey={settings.lanApiKey}
        port={settings.port}
        serverState={serverStatus.state}
        lanUrls={serverStatus.lanUrls}
        webchat={serverStatus.webchat}
        lanRestarting={lanRestarting}
        onToggleLan={toggleLan}
        onRegenerateKey={regenerateKey}
      />

      <FfmpegCard />

      <LogCard logs={logs} onClear={() => setLogs([])} />

      {wizardOpen && (
        <TuningWizard
          settings={settings}
          gpuFit={gpuFit}
          onClose={() => setWizardOpen(false)}
          onApply={async () => {
            onSettingsChanged();
            await restartEngine();
          }}
        />
      )}
    </div>
  );
}
