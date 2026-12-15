import { useEffect, useRef, useState } from 'react';
import type { Settings, ServerStatus } from '../App';

const STATE_BADGE: Record<ServerStatus['state'], { cls: string; text: string }> = {
  stopped: { cls: '', text: 'Остановлен' },
  starting: { cls: 'yellow', text: 'Запускается…' },
  loading: { cls: 'yellow', text: 'Загрузка модели…' },
  ready: { cls: 'green', text: 'Готов к работе' },
  error: { cls: 'red', text: 'Ошибка' },
};

export default function ServerPage({
  settings,
  serverStatus,
  onSettingsChanged,
}: {
  settings: Settings;
  serverStatus: ServerStatus;
  onSettingsChanged: () => void;
}) {
  const [logs, setLogs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const badge = STATE_BADGE[serverStatus.state];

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
      <h1 className="page-title">Сервер</h1>
      <p className="page-sub">Basalt запускает локальный сервер с OpenAI-совместимым API на вашем компьютере.</p>

      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>Состояние</h3>
          <span className={`badge ${badge.cls}`}>{badge.text}</span>
          <span className="spacer" />
          <span className="muted">порт :{settings.port}</span>
        </div>
        {serverStatus.detail && <div className="muted" style={{ marginTop: 6, fontSize: 13 }}>{serverStatus.detail}</div>}

        <div className="row" style={{ marginTop: 14 }}>
          {!running ? (
            <button className="btn primary" onClick={start} disabled={busy}>
              ▶ Запустить сервер
            </button>
          ) : (
            <button className="btn danger" onClick={stop} disabled={busy}>
              ⬛ Остановить
            </button>
          )}
          {serverStatus.state === 'ready' && (
            <button className="btn" onClick={() => window.basalt.openExternal(`http://127.0.0.1:${settings.port}/`)}>
              🌐 Открыть веб-консоль Basalt
            </button>
          )}
          <label className="row" style={{ gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.defaultServerAutostart}
              onChange={toggleAutostart}
              style={{ accentColor: 'var(--accent)' }}
            />
            Запускать сервер при открытии приложения
          </label>
        </div>

        {settings.activatedModels.length === 0 && (
          <div className="badge yellow" style={{ marginTop: 12 }}>
            Ни одна модель не включена в сервер — откройте вкладку «Модели» и включите хотя бы одну.
          </div>
        )}
        {settings.activatedModels.length > 0 && (
          <div className="muted" style={{ marginTop: 10, fontSize: 13 }}>
            В конфиге: {settings.activatedModels.map((m) => `${m.alias} (${m.file}, контекст ${m.maxContext})`).join(' · ')}
          </div>
        )}
      </div>

      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>Журнал сервера</h3>
          <span className="spacer" />
          <button className="btn small" onClick={() => setLogs([])}>
            Очистить
          </button>
        </div>
        <div className="console" ref={logRef} style={{ marginTop: 10, maxHeight: 380 }}>
          {logs.length === 0
            ? 'Журнал пуст. Запустите сервер — здесь появятся логи загрузки модели.'
            : logs.map((l) => (l.endsWith('\n') ? l : l + '\n')).join('')}
        </div>
      </div>
    </div>
  );
}
