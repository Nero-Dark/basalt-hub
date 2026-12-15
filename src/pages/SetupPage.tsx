import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import type { Settings } from '../App';

interface EngineStatus {
  installed: boolean;
  version: string | null;
  dir: string;
  binPath: string | null;
  hasVenv: boolean;
  uvPath: string | null;
  installing: boolean;
}

interface GpuInfo {
  ok: boolean;
  gpus: string[];
  raw?: string;
}

type InstallStage = 'idle' | 'running' | 'done' | 'error' | 'cancelled';

export default function SetupPage({
  settings,
  onSettingsChanged,
  goModels,
  goHelp,
}: {
  settings: Settings;
  onSettingsChanged: () => void;
  goModels: () => void;
  goHelp: () => void;
}) {
  const t = useT();
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [gpu, setGpu] = useState<GpuInfo | null>(null);
  const [stage, setStage] = useState<InstallStage>('idle');
  const [progress, setProgress] = useState<{ stage: string; detail?: string; percent?: number } | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [showLogs, setShowLogs] = useState(false);
  const logEnd = useRef<HTMLDivElement>(null);
  const [checks, setChecks] = useState<{ ok: boolean; lines: { icon: 'ok' | 'warn' | 'fail'; text: string }[] } | null>(null);
  const [checking, setChecking] = useState(false);

  const refresh = async () => {
    const s = (await window.basalt.getEngineStatus()) as EngineStatus;
    setStatus(s);
    if (s.installing) {
      setStage('running');
    }
  };

  useEffect(() => {
    refresh();
    window.basalt.checkGpu().then((g) => setGpu(g as GpuInfo));
    const offP = window.basalt.onEngineProgress((p) => {
      setProgress(p);
      if (p.stage === 'done') setStage('done');
      if (p.stage === 'error') setStage('error');
      if (p.stage === 'cancelled') setStage('cancelled');
    });
    const offL = window.basalt.onEngineLog((line) => {
      setLogs((prev) => {
        const next = [...prev, line];
        return next.length > 400 ? next.slice(next.length - 400) : next;
      });
    });
    return () => {
      offP();
      offL();
    };
  }, []);

  useEffect(() => {
    logEnd.current?.scrollIntoView();
  }, [logs]);

  const install = async () => {
    setStage('running');
    setLogs([]);
    setProgress(null);
    const res = (await window.basalt.installEngine()) as { ok: boolean; error?: string };
    if (res.ok) {
      await refresh();
      onSettingsChanged();
    }
  };

  const cancel = () => window.basalt.cancelEngineInstall();

  const runChecks = async () => {
    setChecking(true);
    setChecks(null);
    const res = (await window.basalt.runChecks()) as { ok: boolean; lines: { icon: 'ok' | 'warn' | 'fail'; text: string }[] };
    setChecks(res);
    setChecking(false);
  };

  return (
    <div>
      <h1 className="page-title">{t('setup.title')}</h1>
      <p className="page-sub">{t('setup.sub')}</p>

      <div className="card">
        <h3>{t('setup.system')}</h3>
        {gpu === null ? (
          <div className="muted">{t('setup.checkingGpu')}</div>
        ) : gpu.ok ? (
          gpu.gpus.map((g, i) => {
            const parts = g.split(',').map((p) => p.trim());
            return (
              <div className="check-row" key={i}>
                <span className="check-icon">✅</span>
                <span>
                  {t('setup.gpuRow')}: {parts[0]}
                  {parts[1] && <span className="muted"> · {t('setup.driver')} {parts[1]}</span>}
                  {parts[2] && <span className="muted"> · {parts[2]}</span>}
                </span>
              </div>
            );
          })
        ) : (
          <div className="check-row">
            <span className="check-icon">⚠️</span>
            <div>
              <div>{t('setup.noGpu')}</div>
              <div className="muted" style={{ fontSize: 13 }}>
                {t('setup.noGpuDetail')}
              </div>
            </div>
          </div>
        )}
        <div className="check-row">
          <span className="check-icon">{status?.installed ? '✅' : '⬜'}</span>
          <span>
            {t('setup.engine')}:{' '}
            {status?.installed
              ? `${t('setup.installed')}${status.version ? ` (v${status.version})` : ''}`
              : t('setup.notInstalled')}
          </span>
        </div>
        {status?.installed && (
          <>
            <div className="check-row">
              <span className="check-icon">{status.hasVenv ? '✅' : '⬜'}</span>
              <span>
                {t('setup.pyEnv')}: {status.hasVenv ? t('setup.ready') : t('setup.notCreated')}
              </span>
            </div>
            <div className="check-row">
              <span className="check-icon">{status.uvPath ? '✅' : '⬜'}</span>
              <span>
                {t('setup.uv')}: {status.uvPath ? t('setup.uvFound') : t('setup.uvMissing')}
              </span>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <h3>{t('setup.engine')}</h3>
        {stage === 'running' ? (
          <>
            <div>
              {progress?.detail || progress?.stage || t('setup.running')}
              {typeof progress?.percent === 'number' && ` — ${progress.percent}%`}
            </div>
            {typeof progress?.percent === 'number' && (
              <div className="progress">
                <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
              </div>
            )}
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn small" onClick={() => setShowLogs((v) => !v)}>
                {showLogs ? t('setup.hideLog') : t('setup.showLog')}
              </button>
              <button className="btn small danger" onClick={cancel}>
                {t('setup.cancelInstall')}
              </button>
            </div>
          </>
        ) : status?.installed ? (
          <>
            <div className="muted" style={{ marginBottom: 12 }}>
              {status.dir}
            </div>
            <div className="row">
              <button className="btn primary" onClick={runChecks} disabled={checking}>
                {checking ? t('setup.checkRunning') : t('setup.doctor')}
              </button>
              <button className="btn" onClick={() => window.basalt.openPath(status.dir)}>
                {t('setup.openFolder')}
              </button>
              <button
                className="btn"
                onClick={async () => {
                  setStage('running');
                  setLogs([]);
                  await window.basalt.installEngine();
                  await refresh();
                }}
              >
                {t('setup.reinstall')}
              </button>
              <button className="btn" onClick={goModels}>
                {t('setup.next')}
              </button>
            </div>
            {checks && (
              <>
                <div className={`badge ${checks.ok ? 'green' : 'red'}`} style={{ margin: '14px 0 6px' }}>
                  {checks.ok ? t('setup.checkOk') : t('setup.checkProblems')}
                </div>
                {checks.lines.map((l, i) => (
                  <div className="check-row" key={i}>
                    <span className="check-icon">{l.icon === 'ok' ? '✅' : l.icon === 'warn' ? '⚠️' : '❌'}</span>
                    <span>{l.text}</span>
                  </div>
                ))}
              </>
            )}
          </>
        ) : (
          <>
            <p className="muted" style={{ marginTop: 0 }}>
              {t('setup.installDesc')}
            </p>
            {stage === 'done' && (
              <div className="badge green" style={{ marginBottom: 10 }}>
                {t('setup.done')}
              </div>
            )}
            {stage === 'error' && (
              <div className="badge red" style={{ marginBottom: 10 }}>
                {t('setup.failed')}: {progress?.detail}
              </div>
            )}
            <div className="row">
              <button className="btn primary" onClick={install}>
                {t('setup.installBtn')}
              </button>
            </div>
          </>
        )}
        {showLogs && logs.length > 0 && (
          <div className="console" style={{ marginTop: 12 }}>
            {logs.map((l) => (l.endsWith('\n') ? l : l + '\n')).join('')}
            <div ref={logEnd} />
          </div>
        )}
      </div>

      <div className="card">
        <h3>{t('setup.whatNext')}</h3>
        <ol className="muted" style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8, fontSize: 14 }}>
          <li>{t('setup.step1')}</li>
          <li>{t('setup.step2')}</li>
          <li>{t('setup.step3')}</li>
          <li>{t('setup.step4')}</li>
        </ol>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn small" onClick={goHelp}>
            {t('setup.helpLink')}
          </button>
        </div>
      </div>
    </div>
  );
}
