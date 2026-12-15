import { useState } from 'react';
import { useT } from '../i18n';
import type { ServerStatus } from '../App';

export default function ConsolePage({
  serverStatus,
  goServer,
}: {
  serverStatus: ServerStatus;
  goServer: () => void;
}) {
  const t = useT();
  const [reloadKey, setReloadKey] = useState(0);
  const ready = serverStatus.state === 'ready';

  if (!ready) {
    return (
      <div>
        <h1 className="page-title">{t('nav.console')}</h1>
        <div className="card">
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            {t('console.notReady')}
          </p>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn primary" onClick={goServer}>
              {t('console.goServer')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const src = `http://127.0.0.1:${serverStatus.port}/`;
  return (
    <div className="console-page">
      <div className="console-bar">
        <span className="muted" style={{ fontSize: 12.5 }}>
          {src}
        </span>
        <span className="spacer" />
        <button className="btn small" title={t('console.reload')} onClick={() => setReloadKey((k) => k + 1)}>
          🔄
        </button>
        <button className="btn small" title={t('console.openExternal')} onClick={() => window.basalt.openExternal(src)}>
          ↗
        </button>
      </div>
      <iframe
        key={`${serverStatus.port}-${reloadKey}`}
        className="console-frame"
        src={src}
        title="Basalt console"
      />
    </div>
  );
}