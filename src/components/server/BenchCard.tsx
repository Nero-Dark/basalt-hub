import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import type { Settings } from '../../App';
import { buildShareUrl } from '../../leaderboard';
import StatBlock from '../StatBlock';
import LeaderboardPanel from './LeaderboardPanel';

/** Result of the engine benchmark (electron/lib/bench.ts). */
interface BenchResult {
  ok: boolean;
  tokPerSec?: number;
  firstTokenMs?: number;
  tokens?: number;
  runs?: number;
  durationSec?: number;
  gpuName?: string;
  engineVersion?: string;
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

/** One persisted run from the bench history (electron/lib/bench-history.ts). */
interface BenchHistoryEntry {
  at: string;
  model: string;
  gpuName?: string;
  engineVersion?: string;
  tokPerSec: number;
  firstTokenMs?: number;
  durationSec?: number;
}

/** How many recent runs the card shows. */
const HISTORY_SHOWN = 5;

/** Date formatting locale per app language. */
const DATE_LOCALES: Record<string, string> = { en: 'en-US', ru: 'ru-RU', es: 'es-ES', zh: 'zh-CN' };

/** Bench card of the Server tab: duration picker, run/cancel, live progress,
 *  the result stats and the anonymous leaderboard panel. Owns the whole
 *  benchmark state machine — the test runs in the main process and this tab
 *  is unmounted on every page switch, so the state re-attaches on mount. */
export default function BenchCard({
  settings,
  onSettingsChanged,
}: {
  settings: Settings;
  onSettingsChanged: () => void;
}) {
  const t = useT();
  const [benchRunning, setBenchRunning] = useState(false);
  const [benchResult, setBenchResult] = useState<BenchResult | null>(null);
  const [benchDuration, setBenchDuration] = useState(120);
  const [benchProgress, setBenchProgress] = useState<BenchProgress | null>(null);
  const [history, setHistory] = useState<BenchHistoryEntry[]>([]);

  // recent runs persist in the main process (bench-history.json) — pull the
  // list on mount and after every finished test
  const refreshHistory = () => {
    window.basalt
      .benchHistory()
      .then((h) => setHistory(Array.isArray(h) ? (h as BenchHistoryEntry[]) : []))
      .catch(() => {});
  };
  useEffect(refreshHistory, []);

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
      refreshHistory();
    });
    return () => {
      alive = false;
      off();
    };
  }, []);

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

  const clearHistoryClicked = async () => {
    await window.basalt.clearBenchHistory();
    setHistory([]);
  };

  // newest first; the delta of each row compares it with the row below (the
  // run before it in time), taken from the full list so the 5th row still
  // has something to compare against
  const newestFirst = [...history].reverse();
  const fmtDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(DATE_LOCALES[settings.language] ?? 'en-US', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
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
      engineVersion: benchResult.engineVersion,
      tokPerSec: benchResult.tokPerSec,
      firstTokenMs: benchResult.firstTokenMs,
      hubVersion: window.basalt.appVersion,
    });
    window.basalt.openExternal(url).catch(() => {});
  };

  return (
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
            <StatBlock value={benchResult.tokPerSec?.toFixed(1)} unit="tok/s" caption={t('server.benchSpeed')} />
            <StatBlock value={benchResult.firstTokenMs} unit="ms" caption={t('server.benchFirstToken')} />
            <StatBlock
              value={`${benchResult.gpuTempMin ?? '—'} / ${benchResult.gpuTempAvg ?? '—'} / ${benchResult.gpuTempMax ?? '—'}`}
              unit="°C"
              caption={t('server.benchTemp')}
              valueSize={20}
            />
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

      {/* recent runs: date · model · tok/s · delta vs the run before it */}
      {history.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div className="row" style={{ alignItems: 'center' }}>
            <span className="muted" style={{ fontSize: 12.5, textTransform: 'uppercase', letterSpacing: 0.4 }}>
              {t('server.benchHistory')}
            </span>
            <span className="spacer" />
            <button className="btn small" style={{ padding: '2px 8px', fontSize: 12 }} onClick={clearHistoryClicked}>
              {t('server.benchHistoryClear')}
            </button>
          </div>
          <div style={{ marginTop: 4 }}>
            {newestFirst.slice(0, HISTORY_SHOWN).map((e, i) => {
              const prev = newestFirst[i + 1];
              const delta =
                prev && prev.tokPerSec > 0 ? ((e.tokPerSec - prev.tokPerSec) / prev.tokPerSec) * 100 : null;
              return (
                <div
                  key={`${e.at}-${i}`}
                  className="row"
                  style={{
                    gap: 8,
                    padding: '5px 0',
                    borderBottom: i < HISTORY_SHOWN - 1 ? '1px solid rgba(127,127,127,0.18)' : 'none',
                    fontSize: 13,
                    alignItems: 'center',
                  }}
                >
                  <span className="muted" style={{ minWidth: 96, whiteSpace: 'nowrap' }}>{fmtDate(e.at)}</span>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {e.model || '—'}
                  </span>
                  <span style={{ whiteSpace: 'nowrap' }}>
                    <b>{e.tokPerSec.toFixed(1)}</b> <span className="muted">tok/s</span>
                  </span>
                  {delta !== null && (
                    <span
                      className={`badge ${delta >= 0 ? 'green' : 'red'}`}
                      style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}
                    >
                      {delta >= 0 ? '▲' : '▼'} {t('server.benchDelta', Math.abs(delta).toFixed(1))}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* anonymous leaderboard: opt-in sharing + top scores (src/leaderboard.ts) */}
      <LeaderboardPanel
        optIn={!!settings.leaderboardOptIn}
        onToggleOptIn={toggleLeaderboardOptIn}
        canShare={!!benchResult?.ok}
        onShare={shareToLeaderboard}
      />
    </div>
  );
}
