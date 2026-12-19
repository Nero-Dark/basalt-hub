import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import type { Settings, ServerStatus, ServerMetrics } from '../App';
import { buildShareUrl, fetchLeaderboard, topRows, type LeaderboardRow } from '../leaderboard';
import TuningWizard from './TuningWizard';

/** Result of window.basalt.gpuFit() — total VRAM per GPU + system RAM, MiB. */
interface GpuFitInfo {
  ok: boolean;
  vramMiBs: number[];
  ramMiBs: number;
}

/** Classify a server failure into something a non-technical user can act on. */
type ErrorKind = 'port' | 'gpu' | 'model' | 'generic';

/** Result of the engine benchmark (electron/lib/bench.ts). */
interface BenchResult {
  ok: boolean;
  tokPerSec?: number;
  firstTokenMs?: number;
  tokens?: number;
  runs?: number;
  durationSec?: number;
  gpuName?: string;
  gpuTempMin?: number;
  gpuTempAvg?: number;
  gpuTempMax?: number;
  gpuPowerMax?: number;
  throttleSamples?: number;
  cancelled?: boolean;
  error?: string;
}

/** Live progress event of a running benchmark (electron/lib/bench.ts). */
interface BenchProgress {
  elapsedMs: number;
  runsDone: number;
  lastTokPerSec?: number;
  gpuTemp?: number;
  gpuUtil?: number;
}

/** State snapshot returned by benchStatus() when the tab re-mounts. */
interface BenchStatusSnapshot {
  running: boolean;
  progress: BenchProgress | null;
  result: BenchResult | null;
}

/** Cell style for the leaderboard table — the app has no global table classes. */
const lbTd = {
  padding: '5px 10px 5px 0',
  borderBottom: '1px solid var(--border-soft)',
  color: 'var(--text-2)',
};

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
  const [logSaved, setLogSaved] = useState('');
  const [lanRestarting, setLanRestarting] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [benchRunning, setBenchRunning] = useState(false);
  const [benchResult, setBenchResult] = useState<BenchResult | null>(null);
  const [benchDuration, setBenchDuration] = useState(120);
  const [benchProgress, setBenchProgress] = useState<BenchProgress | null>(null);
  // anonymous leaderboard: opt-in sharing + the top-scores table (src/leaderboard.ts)
  const [lbState, setLbState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [lbRows, setLbRows] = useState<LeaderboardRow[]>([]);
  const [lbError, setLbError] = useState<'notfound' | 'network'>('network');
  const logRef = useRef<HTMLDivElement>(null);
  const [ffStatus, setFfStatus] = useState<{ ok: boolean; where: string | null } | null>(null);
  const [ffState, setFfState] = useState<'idle' | 'installing' | 'done' | 'error'>('idle');
  const [ffDetail, setFfDetail] = useState<{ text?: string; percent?: number; error?: string }>({});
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

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [logs]);

  useEffect(() => {
    const off = window.basalt.onBenchProgress((p) => setBenchProgress(p));
    return () => off();
  }, []);

  // The test runs in the main process and this tab is unmounted on every page
  // switch — re-attach to its state on mount so neither a running test nor a
  // finished result is lost, and catch the finish event if it lands while away.
  useEffect(() => {
    let alive = true;
    window.basalt
      .benchStatus()
      .then((st) => {
        if (!alive) return;
        const s = st as BenchStatusSnapshot;
        if (s.running) {
          setBenchRunning(true);
          if (s.progress) setBenchProgress(s.progress);
        } else if (s.result) {
          setBenchResult(s.result as BenchResult);
        }
      })
      .catch(() => {
        /* status is best-effort; a fresh run still works */
      });
    const off = window.basalt.onBenchDone((r) => {
      setBenchRunning(false);
      setBenchProgress(null);
      setBenchResult(r as unknown as BenchResult);
    });
    return () => {
      alive = false;
      off();
    };
  }, []);

  useEffect(() => {
    window.basalt.ffmpegStatus().then((s) => setFfStatus(s as { ok: boolean; where: string | null }));
    const off = window.basalt.onFfmpegProgress((p) => {
      if (p.stage === 'download' || p.stage === 'extract' || p.stage === 'copy') {
        setFfState('installing');
        setFfDetail({ text: p.detail, percent: p.percent });
      }
      if (p.stage === 'done') {
        setFfState('done');
        setFfDetail({ text: p.detail });
        window.basalt.ffmpegStatus().then((s) => setFfStatus(s as { ok: boolean; where: string | null }));
      }
      if (p.stage === 'error') {
        setFfState('error');
        setFfDetail({ error: p.detail });
      }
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
    await new Promise((r) => setTimeout(r, 700));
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

  const copyUrl = async (url: string) => {
    await window.basalt.copyText(url);
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl((c) => (c === url ? null : c)), 1500);
  };

  const runBench = async () => {
    setBenchRunning(true);
    setBenchResult(null);
    setBenchProgress(null);
    try {
      setBenchResult((await window.basalt.benchRun(benchDuration)) as BenchResult);
    } finally {
      setBenchRunning(false);
      setBenchProgress(null);
    }
  };

  const cancelBench = () => {
    window.basalt.benchCancel();
  };

  const toggleLeaderboardOptIn = async () => {
    await window.basalt.saveSettings({ leaderboardOptIn: !settings.leaderboardOptIn });
    onSettingsChanged();
  };

  // sharing is opt-in and anonymous: open a prefilled GitHub issue in the
  // browser. The leaderboard repo may not exist yet, so this is best-effort
  // and never fatal — a 404 page on GitHub is the worst that can happen.
  const shareToLeaderboard = () => {
    if (!benchResult?.ok) return;
    const url = buildShareUrl({
      model: settings.activatedModels[0]?.alias ?? '',
      gpu: benchResult.gpuName,
      tokPerSec: benchResult.tokPerSec,
      firstTokenMs: benchResult.firstTokenMs,
      hubVersion: window.basalt.appVersion,
    });
    window.basalt.openExternal(url).catch(() => {});
  };

  const showLeaderboard = async () => {
    setLbState('loading');
    const res = await fetchLeaderboard();
    if (res.ok) {
      setLbRows(res.rows);
      setLbState('ready');
    } else {
      setLbError(res.kind);
      setLbState('error');
    }
  };

  const running = serverStatus.state !== 'stopped' && serverStatus.state !== 'error';
  // watchdog exhaustion gets its own card: the generic classifier cannot see it in the text
  const errKind = serverStatus.gaveUp ? 'crash' : classifyError(serverStatus.detail, logs);

  // firewall helper command for the LAN card: one copy-paste rule per platform
  const isWindows = /Windows/i.test(navigator.userAgent);
  const fwCommand = isWindows
    ? `netsh advfirewall firewall add rule name="Basalt Hub" dir=in action=allow protocol=TCP localport=${settings.port} profile=private`
    : `sudo ufw allow ${settings.port}/tcp`;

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

      <div className="card">
        <h3 style={{ margin: 0 }}>{t('server.benchTitle')}</h3>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, margin: '8px 0 12px' }}>
          {t('server.benchDesc')}
        </p>
        <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 4 }}>
            {([30, 120, 300] as const).map((d) => (
              <button
                key={d}
                className={'btn small' + (benchDuration === d ? ' primary' : '')}
                onClick={() => setBenchDuration(d)}
                disabled={benchRunning}
              >
                {d === 30 ? t('server.benchDur30s') : d === 120 ? t('server.benchDur2m') : t('server.benchDur5m')}
              </button>
            ))}
          </div>
          <span className="spacer" />
          {benchRunning ? (
            <button className="btn small" onClick={cancelBench}>
              {t('server.benchCancel')}
            </button>
          ) : (
            <button className="btn primary small" onClick={runBench}>
              {t('server.benchRun')}
            </button>
          )}
        </div>
        {benchRunning && (
          <div className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>
            {benchProgress
              ? t(
                  'server.benchProgress',
                  benchProgress.runsDone,
                  Math.round(benchProgress.elapsedMs / 1000),
                  benchProgress.gpuTemp ?? '—',
                  benchProgress.lastTokPerSec ? benchProgress.lastTokPerSec.toFixed(0) : '—',
                )
              : t('server.benchRunning')}
          </div>
        )}
        {benchResult && !benchResult.ok && (
          benchResult.cancelled ? (
            <div className="muted" style={{ marginTop: 10 }}>
              {t('server.benchCancelled')}
            </div>
          ) : (
            <div className="badge red" style={{ marginTop: 10 }}>
              {benchResult.error}
            </div>
          )
        )}
        {benchResult?.ok && (
          <>
            <div className="row" style={{ gap: 26, marginTop: 14, alignItems: 'flex-start' }}>
              <div>
                <div style={{ font: '600 26px/1.1 var(--font-mono)', color: 'var(--accent)' }}>
                  {benchResult.tokPerSec?.toFixed(1)}
                  <span className="muted" style={{ font: '400 13px/1 var(--font-mono)', marginLeft: 6 }}>
                    tok/s
                  </span>
                </div>
                <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>{t('server.benchSpeed')}</div>
              </div>
              <div>
                <div style={{ font: '600 26px/1.1 var(--font-mono)', color: 'var(--accent)' }}>
                  {benchResult.firstTokenMs}
                  <span className="muted" style={{ font: '400 13px/1 var(--font-mono)', marginLeft: 6 }}>
                    ms
                  </span>
                </div>
                <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>{t('server.benchFirstToken')}</div>
              </div>
              <div>
                <div style={{ font: '600 20px/1.1 var(--font-mono)', color: 'var(--accent)' }}>
                  {benchResult.gpuTempMin ?? '—'} / {benchResult.gpuTempAvg ?? '—'} / {benchResult.gpuTempMax ?? '—'}
                  <span className="muted" style={{ font: '400 13px/1 var(--font-mono)', marginLeft: 6 }}>
                    °C
                  </span>
                </div>
                <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>{t('server.benchTemp')}</div>
              </div>
            </div>
            <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
              {t('server.benchDetail', benchResult.tokens ?? 0, benchResult.runs ?? 0, benchResult.durationSec ?? 0)}
            </div>
            {(benchResult.gpuName || benchResult.gpuPowerMax) && (
              <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
                {t('server.benchHw', benchResult.gpuName ?? '—', benchResult.gpuPowerMax ?? '—')}
              </div>
            )}
            {(benchResult.throttleSamples ?? 0) > 0 ? (
              <div className="badge red" style={{ marginTop: 10 }}>
                {t('server.benchThrottled', benchResult.throttleSamples ?? 0)}
              </div>
            ) : (benchResult.gpuTempMax ?? 0) >= 85 ? (
              <div className="badge yellow" style={{ marginTop: 10 }}>
                {t('server.benchHot', benchResult.gpuTempMax ?? 0)}
              </div>
            ) : null}
          </>
        )}

        {/* anonymous leaderboard: opt-in sharing + top scores (src/leaderboard.ts) */}
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-soft)' }}>
          <label className="row" style={{ gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={!!settings.leaderboardOptIn}
              onChange={toggleLeaderboardOptIn}
              style={{ accentColor: 'var(--accent)' }}
            />
            {t('leaderboard.shareToggle')}
          </label>
          {settings.leaderboardOptIn && (
            <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.5, margin: '6px 0 0' }}>
              {t('leaderboard.shareNote')}
            </p>
          )}
          <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            {settings.leaderboardOptIn && benchResult?.ok && (
              <button className="btn small" onClick={shareToLeaderboard}>
                {t('leaderboard.shareBtn')}
              </button>
            )}
            <button className="btn small" onClick={showLeaderboard} disabled={lbState === 'loading'}>
              {lbState === 'loading' ? t('leaderboard.loading') : t('leaderboard.viewBtn')}
            </button>
          </div>
          {lbState === 'error' && (
            <div className="badge red" style={{ marginTop: 10 }}>
              {lbError === 'notfound' ? t('leaderboard.errorMissing') : t('leaderboard.errorNetwork')}
            </div>
          )}
          {lbState === 'ready' &&
            (lbRows.length === 0 ? (
              <div className="muted" style={{ marginTop: 10 }}>
                {t('leaderboard.empty')}
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12, fontSize: 12.5 }}>
                <thead>
                  <tr>
                    {['#', t('leaderboard.colModel'), t('leaderboard.colGpu'), 'tok/s', t('leaderboard.colTtft'), t('leaderboard.colDate')].map(
                      (h) => (
                        <th
                          key={h}
                          style={{
                            textAlign: 'left',
                            fontWeight: 600,
                            color: 'var(--text-dim)',
                            padding: '4px 10px 6px 0',
                            borderBottom: '1px solid var(--border)',
                          }}
                        >
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {topRows(lbRows, 10).map((r, i) => (
                    <tr key={`${r.model}|${r.gpu}|${i}`}>
                      <td style={lbTd}>{i + 1}</td>
                      <td style={lbTd}>{r.model}</td>
                      <td style={lbTd}>{r.gpu || '—'}</td>
                      <td style={{ ...lbTd, color: 'var(--accent)', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                        {r.tokPerSec.toFixed(1)}
                      </td>
                      <td style={lbTd}>{r.firstTokenMs ?? '—'}</td>
                      <td style={lbTd}>{r.date || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
        </div>
      </div>

      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>{t('server.lanTitle')}</h3>
          <span className="spacer" />
          <label className="row" style={{ gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.lanExpose}
              onChange={toggleLan}
              style={{ accentColor: 'var(--accent)' }}
            />
            {t('server.lanToggle')}
          </label>
        </div>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, margin: '8px 0 0' }}>
          {t('server.lanDesc')}
        </p>
        {settings.lanExpose && settings.lanApiKey && (
          <div style={{ marginTop: 12 }}>
            <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>
              {t('server.lanKeyHint')}
            </div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <code className="url-code">{showKey ? settings.lanApiKey : '•'.repeat(24)}</code>
              <button className="btn small" onClick={() => setShowKey((v) => !v)}>
                {showKey ? t('server.lanKeyHide') : t('server.lanKeyShow')}
              </button>
              <button className="btn small" onClick={() => copyUrl(settings.lanApiKey)}>
                {copiedUrl === settings.lanApiKey ? '✓' : t('integrations.copy')}
              </button>
              <button className="btn small" onClick={regenerateKey}>
                {t('server.lanKeyNew')}
              </button>
            </div>
            <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, margin: '8px 0 0' }}>
              {t('server.lanKeyNote')}
            </p>
          </div>
        )}
        {settings.lanExpose && lanRestarting && (
          <div className="badge yellow" style={{ marginTop: 10 }}>
            {t('server.lanRestarting')}
          </div>
        )}
        {settings.lanExpose && !lanRestarting && serverStatus.state === 'ready' && (serverStatus.lanUrls?.length ?? 0) > 0 && (
          <div style={{ marginTop: 10 }}>
            <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>
              {t('server.lanUrlsHint')}
            </div>
            {(serverStatus.lanUrls ?? []).map((u) => (
              <div className="row" key={u} style={{ gap: 8, marginTop: 6 }}>
                <code className="url-code">{u}</code>
                <button className="btn small" onClick={() => copyUrl(u)}>
                  {copiedUrl === u ? '✓' : t('integrations.copy')}
                </button>
              </div>
            ))}
          </div>
        )}
        {settings.lanExpose && !lanRestarting && serverStatus.state !== 'stopped' && serverStatus.state !== 'error' && serverStatus.state !== 'ready' && (
          <div className="muted" style={{ marginTop: 10, fontSize: 13 }}>
            {t('server.lanNeedReady')}
          </div>
        )}
        {settings.lanExpose && (
          <details style={{ marginTop: 12 }}>
            <summary className="muted" style={{ fontSize: 13, cursor: 'pointer' }}>
              {t('server.lanFirewallHint')}
            </summary>
            <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, margin: '8px 0 6px' }}>
              {t('server.lanFirewallDesc')}
            </p>
            <div className="row" style={{ gap: 8 }}>
              <code className="url-code" style={{ flex: 1, overflowX: 'auto', whiteSpace: 'nowrap' }}>
                {fwCommand}
              </code>
              <button className="btn small" onClick={() => copyUrl(fwCommand)}>
                {copiedUrl === fwCommand ? '✓' : t('integrations.copy')}
              </button>
            </div>
          </details>
        )}
      </div>

      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>{t('server.ffmpegTitle')}</h3>
          {ffStatus && (
            <span className={`badge ${ffStatus.ok ? 'green' : 'yellow'}`}>
              {ffStatus.ok ? t('server.ffmpegFound', ffStatus.where ?? '') : t('server.ffmpegMissing')}
            </span>
          )}
        </div>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, margin: '8px 0 10px' }}>
          {t('server.ffmpegDesc')}
        </p>
        {ffState === 'installing' && (
          <>
            <div className="muted" style={{ fontSize: 13 }}>
              {ffDetail.text || t('server.ffmpegInstalling')}
              {typeof ffDetail.percent === 'number' && ` — ${ffDetail.percent}%`}
            </div>
            {typeof ffDetail.percent === 'number' && (
              <div className="progress">
                <div className="progress-fill" style={{ width: `${ffDetail.percent}%` }} />
              </div>
            )}
          </>
        )}
        {ffState === 'done' && (
          <div className="badge green">{t('server.ffmpegDone')}</div>
        )}
        {ffState === 'error' && (
          <div className="badge red">{t('server.ffmpegFailed', ffDetail.error ?? '')}</div>
        )}
        {ffState === 'idle' && ffStatus && !ffStatus.ok && (
          <button className="btn primary small" onClick={async () => {
            setFfState('installing');
            setFfDetail({});
            const res = (await window.basalt.installFfmpeg()) as { ok: boolean; error?: string };
            if (!res.ok) {
              setFfState('error');
              setFfDetail({ error: res.error });
            }
          }}>
            {t('server.ffmpegInstall')}
          </button>
        )}
      </div>

      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>{t('server.log')}</h3>
          <span className="spacer" />
          <button
            className="btn small"
            disabled={logs.length === 0}
            onClick={async () => {
              const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
              const res = (await window.basalt.saveFile({
                title: t('server.saveLog'),
                defaultName: `basalt-server-${stamp}.log`,
                content: logs.map((l) => (l.endsWith('\n') ? l : l + '\n')).join(''),
                filters: [{ name: 'Log', extensions: ['log', 'txt'] }],
              })) as { ok: boolean; path?: string };
              if (res.ok && res.path) {
                setLogSaved(res.path);
                setTimeout(() => setLogSaved(''), 3000);
              }
            }}
          >
            {t('server.saveLog')}
          </button>
          <button className="btn small" onClick={() => setLogs([])}>
            {t('server.clear')}
          </button>
        </div>
        {logSaved && (
          <div className="badge green" style={{ marginTop: 8 }}>
            {t('chat.exported', logSaved)}
          </div>
        )}
        <div className="console" ref={logRef} style={{ marginTop: 10, maxHeight: 380 }}>
          {logs.length === 0
            ? t('server.logEmpty')
            : logs.map((l) => (l.endsWith('\n') ? l : l + '\n')).join('')}
        </div>
      </div>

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
