import { useState } from 'react';
import type { Settings } from '../App';

export default function SettingsPage({
  settings,
  onSettingsChanged,
}: {
  settings: Settings;
  onSettingsChanged: () => void;
}) {
  const [port, setPort] = useState(String(settings.port));
  const [engineDir, setEngineDir] = useState(settings.engineDir);
  const [modelsDir, setModelsDir] = useState(settings.modelsDir);
  const [saved, setSaved] = useState(false);

  const pick = async (target: 'engine' | 'models') => {
    const dir = await window.basalt.pickFolder();
    if (!dir) return;
    if (target === 'engine') setEngineDir(dir);
    else setModelsDir(dir);
  };

  const save = async () => {
    const portNum = parseInt(port, 10);
    if (!portNum || portNum < 1 || portNum > 65535) {
      alert('Некорректный порт');
      return;
    }
    await window.basalt.saveSettings({ port: portNum, engineDir, modelsDir });
    onSettingsChanged();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div>
      <h1 className="page-title">Настройки</h1>
      <p className="page-sub">Папки, порт и поведение приложения.</p>

      <div className="settings-grid">
        <div className="card">
          <h3>Папки</h3>
          <div className="field">
            <label>Папка движка Basalt (исполняемый файл, конфиг, Python-окружение)</label>
            <div className="row">
              <input className="input" style={{ flex: 1 }} value={engineDir} onChange={(e) => setEngineDir(e.target.value)} />
              <button className="btn small" onClick={() => pick('engine')}>
                …
              </button>
              <button className="btn small" onClick={() => window.basalt.openPath(engineDir)}>
                📂
              </button>
            </div>
          </div>
          <div className="field">
            <label>Папка моделей (файлы .basalt, десятки гигабайт — выбирайте диск с запасом места)</label>
            <div className="row">
              <input className="input" style={{ flex: 1 }} value={modelsDir} onChange={(e) => setModelsDir(e.target.value)} />
              <button className="btn small" onClick={() => pick('models')}>
                …
              </button>
              <button className="btn small" onClick={() => window.basalt.openPath(modelsDir)}>
                📂
              </button>
            </div>
          </div>
        </div>

        <div className="card">
          <h3>Сервер</h3>
          <div className="field">
            <label>Порт (http://127.0.0.1:ПОРТ)</label>
            <input className="input" style={{ width: 120 }} value={port} onChange={(e) => setPort(e.target.value)} />
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            Если сервер уже запущен, измените порт, затем перезапустите сервер на вкладке «Сервер».
          </p>
        </div>

        <div className="card">
          <div className="row">
            <button className="btn primary" onClick={save}>
              Сохранить
            </button>
            {saved && <span className="badge green">Сохранено</span>}
          </div>
        </div>

        <div className="card">
          <h3>О приложении</h3>
          <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.6, margin: 0 }}>
            <b>Basalt Hub</b> — независимая оболочка для движка локального вывода{' '}
            <a
              href="https://github.com/jesdga95/basalt"
              onClick={(e) => {
                e.preventDefault();
                window.basalt.openExternal('https://github.com/jesdga95/basalt');
              }}
            >
              Basalt
            </a>{' '}
            (MIT). Приложение не аффилировано с авторами движка; название используется для описания
            совместимости. Движок и модели скачиваются с официальных источников (GitHub, Hugging Face) и
            подпадают под их лицензии.
            <br />
            Движок требует видеокарту NVIDIA Blackwell (RTX 50-й серии) и драйвер R580+.
            Всё общение идёт напрямую с вашим компьютером.
          </p>
        </div>
      </div>
    </div>
  );
}
