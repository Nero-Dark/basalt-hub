import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';

/** Server log card: the live console output, save-to-file and clear. The log
 *  lines themselves are owned by the page (the error card classifies and
 *  copies them too); this card owns only its scroll ref and the save badge. */
export default function LogCard({
  logs,
  onClear,
}: {
  logs: string[];
  onClear: () => void;
}) {
  const t = useT();
  const [logSaved, setLogSaved] = useState('');
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [logs]);

  return (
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
        <button className="btn small" onClick={onClear}>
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
  );
}
