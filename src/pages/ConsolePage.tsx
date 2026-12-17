import { useState } from 'react';
import { useT } from '../i18n';
import type { ServerStatus } from '../App';

export default function ConsolePage({
  serverStatus,
  goServer,
  lanApiKey,
}: {
  serverStatus: ServerStatus;
  goServer: () => void;
  /** LAN API key while LAN sharing is on ('' otherwise) — auto-filled into the console */
  lanApiKey: string;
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

  const base = `http://127.0.0.1:${serverStatus.port}/`;
  // With LAN sharing on, the engine requires the API key on /v1/* even from
  // localhost and the console shows a key prompt. The key belongs to this app,
  // so it travels in the URL fragment: the webview preload seeds it into the
  // console's sessionStorage before the engine's own scripts run. A fragment
  // is never sent to the server, so the key stays out of request logs.
  const src = lanApiKey ? `${base}#apikey=${encodeURIComponent(lanApiKey)}` : base;
  return (
    <div className="console-page">
      <div className="console-bar">
        <span className="muted" style={{ fontSize: 12.5 }}>
          {base}
        </span>
        {lanApiKey && (
          <span className="muted" style={{ fontSize: 12 }}>
            🔑 {t('console.keyAuto')}
          </span>
        )}
        <span className="spacer" />
        <button className="btn small" title={t('console.reload')} onClick={() => setReloadKey((k) => k + 1)}>
          🔄
        </button>
        {/* open the clean URL externally — the key fragment must not leak into browser history */}
        <button className="btn small" title={t('console.openExternal')} onClick={() => window.basalt.openExternal(base)}>
          ↗
        </button>
      </div>
      <webview
        key={`${serverStatus.port}-${reloadKey}-${lanApiKey}`}
        className="console-frame"
        src={src}
        preload={window.basalt.consolePreloadPath || undefined}
      />
    </div>
  );
}