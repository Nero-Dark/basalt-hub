import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import ProgressBar from '../ProgressBar';

/** FFmpeg card of the Server tab: presence badge, one-click install and the
 *  install progress. Owns its whole status state machine — the IPC events
 *  only ever feed this card. */
export default function FfmpegCard() {
  const t = useT();
  const [ffStatus, setFfStatus] = useState<{ ok: boolean; where: string | null } | null>(null);
  const [ffState, setFfState] = useState<'idle' | 'installing' | 'done' | 'error'>('idle');
  const [ffDetail, setFfDetail] = useState<{ text?: string; percent?: number; error?: string }>({});

  useEffect(() => {
    window.basalt.ffmpegStatus().then((s) => setFfStatus(s as { ok: boolean; where: string | null }));
    const off = window.basalt.onFfmpegProgress((p) => {
      if (p.stage === 'download' || p.stage === 'extract' || p.stage === 'copy') {
        setFfState('installing');
        setFfDetail({ text: p.detail, percent: p.percent });
      }
      if (p.stage === 'done') {
        setFfState('done');
        setFfDetail({ text: p.detail });
        window.basalt.ffmpegStatus().then((s) => setFfStatus(s as { ok: boolean; where: string | null }));
      }
      if (p.stage === 'error') {
        setFfState('error');
        setFfDetail({ error: p.detail });
      }
    });
    return () => off();
  }, []);

  return (
    <div className="card">
      <div className="row">
        <h3 style={{ margin: 0 }}>{t('server.ffmpegTitle')}</h3>
        {ffStatus && (
          <span className={`badge ${ffStatus.ok ? 'green' : 'yellow'}`}>
            {ffStatus.ok ? t('server.ffmpegFound', ffStatus.where ?? '') : t('server.ffmpegMissing')}
          </span>
        )}
      </div>
      <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, margin: '8px 0 10px' }}>
        {t('server.ffmpegDesc')}
      </p>
      {ffState === 'installing' && (
        <>
          <div className="muted" style={{ fontSize: 13 }}>
            {ffDetail.text || t('server.ffmpegInstalling')}
            {typeof ffDetail.percent === 'number' && ` — ${ffDetail.percent}%`}
          </div>
          {typeof ffDetail.percent === 'number' && <ProgressBar percent={ffDetail.percent} />}
        </>
      )}
      {ffState === 'done' && <div className="badge green">{t('server.ffmpegDone')}</div>}
      {ffState === 'error' && (
        <div className="badge red">{t('server.ffmpegFailed', ffDetail.error ?? '')}</div>
      )}
      {ffState === 'idle' && ffStatus && !ffStatus.ok && (
        <button
          className="btn primary small"
          onClick={async () => {
            setFfState('installing');
            setFfDetail({});
            const res = (await window.basalt.installFfmpeg()) as { ok: boolean; error?: string };
            if (!res.ok) {
              setFfState('error');
              setFfDetail({ error: res.error });
            }
          }}
        >
          {t('server.ffmpegInstall')}
        </button>
      )}
    </div>
  );
}
