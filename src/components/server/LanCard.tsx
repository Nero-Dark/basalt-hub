import { useState } from 'react';
import { useT } from '../../i18n';
import type { ServerStatus } from '../../App';

/** LAN-exposure card of the Server tab: the share toggle, the API key rows,
 *  the live LAN URLs and the firewall helper command. Owns its copy-button
 *  and key-visibility state — nothing outside the card needs it. */
export default function LanCard({
  lanExpose,
  lanApiKey,
  port,
  serverState,
  lanUrls,
  webchat,
  lanRestarting,
  onToggleLan,
  onRegenerateKey,
}: {
  /** settings.lanExpose */
  lanExpose: boolean;
  /** settings.lanApiKey ('' = not generated yet) */
  lanApiKey: string;
  /** settings.port — shown in the bind address and the firewall command */
  port: number;
  /** serverStatus.state */
  serverState: ServerStatus['state'];
  /** serverStatus.lanUrls */
  lanUrls?: string[];
  /** serverStatus.webchat — the hub-served chat page sidecar (webchat feature) */
  webchat?: { running: boolean; port: number | null };
  /** a LAN-triggered engine restart is in flight */
  lanRestarting: boolean;
  onToggleLan: () => void;
  onRegenerateKey: () => void;
}) {
  const t = useT();
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);

  const copyUrl = async (url: string) => {
    await window.basalt.copyText(url);
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl((c) => (c === url ? null : c)), 1500);
  };

  // firewall helper command for the LAN card: one copy-paste rule per platform
  const isWindows = /Windows/i.test(navigator.userAgent);
  const fwCommand = isWindows
    ? `netsh advfirewall firewall add rule name="Basalt Hub" dir=in action=allow protocol=TCP localport=${port} profile=private`
    : `sudo ufw allow ${port}/tcp`;

  // the web chat page listens on its own port — same LAN IPs as the engine
  // URLs above (webchat feature); captured as a const so the narrowing below
  // survives into the map callback
  const webchatPort = webchat?.running ? webchat.port : null;
  const webchatUrls =
    webchatPort !== null && webchatPort !== undefined
      ? (lanUrls ?? []).map((u) => u.replace(/:\d+$/, `:${webchatPort}`))
      : [];

  return (
    <div className="card">
      <div className="row">
        <h3 style={{ margin: 0 }}>{t('server.lanTitle')}</h3>
        <span className="spacer" />
        <label className="row" style={{ gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
          <input type="checkbox" checked={lanExpose} onChange={onToggleLan} style={{ accentColor: 'var(--accent)' }} />
          {t('server.lanToggle')}
        </label>
      </div>
      <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, margin: '8px 0 0' }}>
        {t('server.lanDesc')}
      </p>
      {lanExpose && lanApiKey && (
        <div style={{ marginTop: 12 }}>
          <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>
            {t('server.lanKeyHint')}
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <code className="url-code">{showKey ? lanApiKey : '•'.repeat(24)}</code>
            <button className="btn small" onClick={() => setShowKey((v) => !v)}>
              {showKey ? t('server.lanKeyHide') : t('server.lanKeyShow')}
            </button>
            <button className="btn small" onClick={() => copyUrl(lanApiKey)}>
              {copiedUrl === lanApiKey ? '✓' : t('integrations.copy')}
            </button>
            <button className="btn small" onClick={onRegenerateKey}>
              {t('server.lanKeyNew')}
            </button>
          </div>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, margin: '8px 0 0' }}>
            {t('server.lanKeyNote')}
          </p>
        </div>
      )}
      {lanExpose && lanRestarting && (
        <div className="badge yellow" style={{ marginTop: 10 }}>
          {t('server.lanRestarting')}
        </div>
      )}
      {lanExpose && !lanRestarting && serverState === 'ready' && (lanUrls?.length ?? 0) > 0 && (
        <div style={{ marginTop: 10 }}>
          <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>
            {t('server.lanUrlsHint')}
          </div>
          {(lanUrls ?? []).map((u) => (
            <div className="row" key={u} style={{ gap: 8, marginTop: 6 }}>
              <code className="url-code">{u}</code>
              <button className="btn small" onClick={() => copyUrl(u)}>
                {copiedUrl === u ? '✓' : t('integrations.copy')}
              </button>
            </div>
          ))}
        </div>
      )}
      {lanExpose && (
        <div style={{ marginTop: 12 }}>
          <div className="row" style={{ gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 14 }}>{t('server.webchatTitle')}</h3>
            <span className={`badge ${webchat?.running ? 'green' : ''}`}>
              {webchat?.running ? t('server.webchatRunning') : t('server.webchatStopped')}
            </span>
          </div>
          {webchatUrls.length > 0 ? (
            <>
              <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, margin: '6px 0 0' }}>
                {t('server.webchatUrlsHint')}
              </p>
              {webchatUrls.map((u) => (
                <div className="row" key={u} style={{ gap: 8, marginTop: 6 }}>
                  <code className="url-code">{u}</code>
                  <button className="btn small" onClick={() => copyUrl(u)}>
                    {copiedUrl === u ? '✓' : t('integrations.copy')}
                  </button>
                </div>
              ))}
            </>
          ) : (
            <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, margin: '6px 0 0' }}>
              {t('server.webchatStoppedHint')}
            </p>
          )}
        </div>
      )}
      {lanExpose && !lanRestarting && serverState !== 'stopped' && serverState !== 'error' && serverState !== 'ready' && (
        <div className="muted" style={{ marginTop: 10, fontSize: 13 }}>
          {t('server.lanNeedReady')}
        </div>
      )}
      {lanExpose && (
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
  );
}
