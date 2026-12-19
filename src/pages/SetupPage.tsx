import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import type { Settings } from '../App';
import ProgressBar from '../components/ProgressBar';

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

interface EngineUpdate {
  installed: boolean;
  version: string | null;
  latest: string | null;
  updateAvailable: boolean;
}

type InstallStage = 'idle' | 'running' | 'done' | 'error' | 'cancelled';

/** Mirror of CheckFix in electron/lib/checks.ts — ids of the repair actions
 *  the readiness checks attach to failing lines. */
type CheckFix = 'engine' | 'env' | 'ffmpeg' | 'driver' | 'cuda';
interface CheckLine {
  icon: 'ok' | 'warn' | 'fail';
  text: string;
  fix?: CheckFix;
}

const STEP_COUNT = 4;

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
  const [checks, setChecks] = useState<{ ok: boolean; lines: CheckLine[] } | null>(null);
  const [checking, setChecking] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [fixError, setFixError] = useState<string | null>(null);
  const [engineUpdate, setEngineUpdate] = useState<EngineUpdate | null>(null);
  // wizard step
  const [step, setStep] = useState(0);
  const [stepTouched, setStepTouched] = useState(false);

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
    window.basalt.checkEngineUpdate().then((u) => setEngineUpdate(u as EngineUpdate));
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

  /** Shared install/reinstall flow: reset stage + logs, run installEngine,
   *  refresh. The FIRST install additionally clears the stale progress banner
   *  and — only on success — notifies the app and re-checks for engine
   *  updates; a reinstall just refreshes whatever the result was. */
  const runEngineInstall = async (firstInstall: boolean) => {
    setStage('running');
    setLogs([]);
    if (firstInstall) setProgress(null);
    const res = (await window.basalt.installEngine()) as { ok: boolean; error?: string };
    if (firstInstall && !res.ok) return;
    await refresh();
    if (firstInstall) {
      onSettingsChanged();
      window.basalt.checkEngineUpdate().then((u) => setEngineUpdate(u as EngineUpdate));
    }
  };

  const install = async () => {
    await runEngineInstall(true);
  };

  const cancel = () => window.basalt.cancelEngineInstall();

  const runChecks = async () => {
    setChecking(true);
    setChecks(null);
    const res = (await window.basalt.runChecks()) as { ok: boolean; lines: CheckLine[] };
    setChecks(res);
    setChecking(false);
  };

  /** Repair wrapper: busy flag, error capture, then re-run the readiness
   *  checks so the fixed lines turn green. */
  const runRepair = async (repair: () => Promise<{ ok: boolean; error?: string }>) => {
    setRepairing(true);
    setFixError(null);
    const res = await repair();
    setRepairing(false);
    if (!res.ok && res.error) setFixError(res.error);
    await runChecks();
  };

  // one-click repairs behind the fix buttons on failing check lines
  const repairEnv = () => runRepair(() => window.basalt.repairEnv() as Promise<{ ok: boolean; error?: string }>);
  const fixFfmpeg = () => runRepair(() => window.basalt.installFfmpeg() as Promise<{ ok: boolean; error?: string }>);

  const pickDir = async (target: 'engineDir' | 'modelsDir') => {
    const dir = await window.basalt.pickFolder();
    if (!dir) return;
    await window.basalt.saveSettings({ [target]: dir });
    onSettingsChanged();
    if (target === 'engineDir') await refresh();
  };

  // wizard completion flags
  const sysDone = gpu?.ok === true;
  const engineDone = !!status?.installed && status.hasVenv;
  const readyDone = checks?.ok === true;
  const doneFlags = [sysDone, engineDone, readyDone, false];

  // auto-advance the wizard to the first unfinished step until the user navigates manually
  useEffect(() => {
    if (stepTouched) return;
    const firstUnfinished = doneFlags.findIndex((d) => !d);
    if (firstUnfinished >= 0) setStep(firstUnfinished);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gpu, status, checks, stepTouched]);

  const stepLabels = [t('setup.wstep1'), t('setup.wstep2'), t('setup.wstep3'), t('setup.wstep4')];

  const goto = (i: number) => {
    setStepTouched(true);
    setStep(Math.max(0, Math.min(STEP_COUNT - 1, i)));
  };

  // fix button for a failing readiness line: runs the matching in-app repair,
  // or opens the right download page for things the app cannot install itself
  const fixButton = (fix: CheckFix) => {
    const label =
      fix === 'engine'
        ? t('setup.fixInstall')
        : fix === 'env'
          ? t('setup.fixEnv')
          : fix === 'ffmpeg'
            ? t('setup.fixFfmpeg')
            : fix === 'driver'
              ? t('setup.fixDriver')
              : t('setup.fixCuda');
    const onClick = () => {
      if (fix === 'engine') {
        goto(1);
        void install();
      } else if (fix === 'env') {
        void repairEnv();
      } else if (fix === 'ffmpeg') {
        void fixFfmpeg();
      } else if (fix === 'driver') {
        void window.basalt.openExternal('https://www.nvidia.com/drivers/');
      } else {
        void window.basalt.openExternal('https://developer.nvidia.com/cuda-downloads');
      }
    };
    return (
      <button className="btn small" style={{ marginLeft: 'auto', flexShrink: 0 }} onClick={onClick} disabled={repairing}>
        {label}
      </button>
    );
  };

  return (
    <div>
      <h1 className="page-title">{t('setup.title')}</h1>
      <p className="page-sub">{t('setup.sub')}</p>

      {/* step indicator */}
      <div className="steps">
        {stepLabels.map((label, i) => (
          <button
            key={i}
            className={`step-item ${step === i ? 'active' : ''} ${doneFlags[i] ? 'done' : ''}`}
            onClick={() => goto(i)}
          >
            <span className="step-num">{doneFlags[i] ? '✓' : i + 1}</span>
            {label}
          </button>
        ))}
      </div>

      {step === 0 && (
        <>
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
          </div>

          <div className="card">
            <h3>{t('setup.foldersTitle')}</h3>
            <p className="muted" style={{ fontSize: 13.5, margin: '0 0 12px' }}>
              {t('setup.foldersDesc')}
            </p>
            <div className="field">
              <label>{t('settings.engineDir')}</label>
              <div className="row" style={{ gap: 8 }}>
                <input className="input" style={{ flex: 1 }} value={settings.engineDir} readOnly />
                <button className="btn small" onClick={() => pickDir('engineDir')}>
                  {t('setup.change')}
                </button>
              </div>
            </div>
            <div className="field">
              <label>{t('settings.modelsDir')}</label>
              <div className="row" style={{ gap: 8 }}>
                <input className="input" style={{ flex: 1 }} value={settings.modelsDir} readOnly />
                <button className="btn small" onClick={() => pickDir('modelsDir')}>
                  {t('setup.change')}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {step === 1 && (
        <div className="card">
          <h3>{t('setup.engine')}</h3>
          {engineUpdate?.updateAvailable && (
            <div className="badge yellow" style={{ marginBottom: 12 }}>
              {t('setup.engineUpdateAvail', engineUpdate.latest ?? '?', engineUpdate.version ?? '?')}
            </div>
          )}
          {stage === 'running' ? (
            <>
              <div>
                {progress?.detail || progress?.stage || t('setup.running')}
                {typeof progress?.percent === 'number' && ` — ${progress.percent}%`}
              </div>
              {typeof progress?.percent === 'number' && <ProgressBar percent={progress.percent} />}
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
                <button
                  className={`btn ${engineUpdate?.updateAvailable ? 'primary' : ''}`}
                  onClick={() => {
                    setStepTouched(true);
                    setStep(2);
                  }}
                >
                  {t('setup.next')}
                </button>
                <button className="btn" onClick={() => window.basalt.openPath(status.dir)}>
                  {t('setup.openFolder')}
                </button>
                <button className="btn" onClick={() => void runEngineInstall(false)}>
                  {engineUpdate?.updateAvailable ? t('setup.engineUpdateBtn') : t('setup.reinstall')}
                </button>
              </div>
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
                  {engineUpdate?.updateAvailable ? t('setup.engineUpdateBtn') : t('setup.installBtn')}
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
      )}

      {step === 2 && (
        <div className="card">
          <h3>{t('setup.doctor')}</h3>
          <p className="muted" style={{ fontSize: 13.5, margin: '0 0 12px' }}>
            {t('setup.stepReadyDesc')}
          </p>
          <div className="row">
            <button className="btn primary" onClick={runChecks} disabled={checking || !status?.installed}>
              {checking ? t('setup.checkRunning') : t('setup.doctor')}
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
                  {l.fix && l.icon !== 'ok' && fixButton(l.fix)}
                </div>
              ))}
              {repairing && (
                <div className="row" style={{ marginTop: 10, gap: 10 }}>
                  <span className="muted">{progress?.detail || t('setup.repairRunning')}</span>
                  <button className="btn small danger" onClick={() => window.basalt.cancelEngineInstall()}>
                    {t('setup.cancelInstall')}
                  </button>
                </div>
              )}
              {fixError && (
                <div className="badge red" style={{ marginTop: 10 }}>
                  {fixError}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {step === 3 && (
        <div className="card">
          <h3>{t('setup.whatNext')}</h3>
          <p className="muted" style={{ fontSize: 13.5, margin: '0 0 12px' }}>
            {t('setup.stepModelDesc')}
          </p>
          <ol className="muted" style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8, fontSize: 14 }}>
            <li>{t('setup.step1')}</li>
            <li>{t('setup.step2')}</li>
            <li>{t('setup.step3')}</li>
            <li>{t('setup.step4')}</li>
          </ol>
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn primary" onClick={goModels}>
              {t('setup.goModelsBtn')}
            </button>
            <button className="btn small" onClick={goHelp}>
              {t('setup.helpLink')}
            </button>
          </div>
        </div>
      )}

      {/* wizard navigation */}
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn" disabled={step === 0} onClick={() => goto(step - 1)}>
          {t('setup.back')}
        </button>
        <span className="spacer" />
        {step < STEP_COUNT - 1 && (
          <button className="btn primary" onClick={() => goto(step + 1)}>
            {t('setup.nextStep')}
          </button>
        )}
      </div>
    </div>
  );
}