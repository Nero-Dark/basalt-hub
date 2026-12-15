import { useEffect, useRef, useState } from 'react';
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
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [gpu, setGpu] = useState<GpuInfo | null>(null);
  const [stage, setStage] = useState<InstallStage>('idle');
  const [progress, setProgress] = useState<{ stage: string; detail?: string; percent?: number } | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [showLogs, setShowLogs] = useState(false);
  const logEnd = useRef<HTMLDivElement>(null);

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

  const runDoctor = async () => {
    setShowLogs(true);
    setLogs([]);
    const res = (await window.basalt.runDoctor()) as { ok: boolean; output: string };
    setLogs((prev) => [...prev, res.output]);
  };

  return (
    <div>
      <h1 className="page-title">Установка</h1>
      <p className="page-sub">Проверьте систему и установите движок Basalt. Всё скачается автоматически.</p>

      <div className="card">
        <h3>Проверка системы</h3>
        {gpu === null ? (
          <div className="muted">Проверяю видеокарту…</div>
        ) : gpu.ok ? (
          gpu.gpus.map((g, i) => {
            const parts = g.split(',').map((p) => p.trim());
            return (
              <div className="check-row" key={i}>
                <span className="check-icon">✅</span>
                <span>
                  {parts[0]}
                  {parts[1] && <span className="muted"> · драйвер {parts[1]}</span>}
                  {parts[2] && <span className="muted"> · {parts[2]}</span>}
                </span>
              </div>
            );
          })
        ) : (
          <div className="check-row">
            <span className="check-icon">⚠️</span>
            <div>
              <div>Видеокарта NVIDIA не найдена или nvidia-smi недоступен.</div>
              <div className="muted" style={{ fontSize: 13 }}>
                Basalt работает на GPU NVIDIA Blackwell (RTX 50-й серии). Драйвер должен быть R580 или новее.
              </div>
            </div>
          </div>
        )}
        <div className="check-row">
          <span className="check-icon">{status?.installed ? '✅' : '⬜'}</span>
          <span>
            Движок Basalt:{' '}
            {status?.installed
              ? `установлен${status.version ? ` (v${status.version})` : ''}`
              : 'не установлен'}
          </span>
        </div>
        {status?.installed && (
          <>
            <div className="check-row">
              <span className="check-icon">{status.hasVenv ? '✅' : '⬜'}</span>
              <span>Python-окружение: {status.hasVenv ? 'готово' : 'не создано (нужен uv sync)'}</span>
            </div>
            <div className="check-row">
              <span className="check-icon">{status.uvPath ? '✅' : '⬜'}</span>
              <span>uv: {status.uvPath ? 'найден' : 'не найден'}</span>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <h3>Движок Basalt</h3>
        {stage === 'running' ? (
          <>
            <div>
              {progress?.detail || progress?.stage || 'Идёт установка…'}
              {typeof progress?.percent === 'number' && ` — ${progress.percent}%`}
            </div>
            {typeof progress?.percent === 'number' && (
              <div className="progress">
                <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
              </div>
            )}
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn small" onClick={() => setShowLogs((v) => !v)}>
                {showLogs ? 'Скрыть журнал' : 'Показать журнал'}
              </button>
              <button className="btn small danger" onClick={cancel}>
                Отменить
              </button>
            </div>
          </>
        ) : status?.installed ? (
          <>
            <div className="muted" style={{ marginBottom: 12 }}>
              Папка: {status.dir}
            </div>
            <div className="row">
              <button className="btn primary" onClick={runDoctor}>
                🔍 Проверить готовность (doctor)
              </button>
              <button className="btn" onClick={() => window.basalt.openPath(status.dir)}>
                Открыть папку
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
                Переустановить / обновить
              </button>
              <button className="btn" onClick={goModels}>
                Далее: выбрать модель →
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="muted" style={{ marginTop: 0 }}>
              Скачается последний релиз с GitHub (~80 MB), распакуется в папку приложения, затем создаётся
              Python-окружение. Это займёт несколько минут.
            </p>
            {stage === 'done' && (
              <div className="badge green" style={{ marginBottom: 10 }}>
                Установлено успешно
              </div>
            )}
            {stage === 'error' && (
              <div className="badge red" style={{ marginBottom: 10 }}>
                Ошибка: {progress?.detail}
              </div>
            )}
            <div className="row">
              <button className="btn primary" onClick={install}>
                ⬇ Установить Basalt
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
        <h3>Что дальше</h3>
        <ol className="muted" style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8, fontSize: 14 }}>
          <li>Установите движок (кнопка выше).</li>
          <li>Откройте «Модели», скачайте одну из них — проще всего начать с Qwen4-35B-A3B.</li>
          <li>Включите модель для сервера и запустите сервер.</li>
          <li>Общайтесь в «Чате» — всё локально, данные никуда не уходят.</li>
        </ol>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn small" onClick={goHelp}>
            ❓ Подробная инструкция — вкладка «Помощь»
          </button>
        </div>
      </div>
    </div>
  );
}
