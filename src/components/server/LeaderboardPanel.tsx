import { useState } from 'react';
import { useT } from '../../i18n';
import { fetchLeaderboard, topRows, type LeaderboardRow } from '../../leaderboard';

/** Cell style for the leaderboard table — the app has no global table classes. */
const lbTd = {
  padding: '5px 10px 5px 0',
  borderBottom: '1px solid var(--border-soft)',
  color: 'var(--text-2)',
};

/** Anonymous leaderboard section of the bench card: opt-in sharing toggle +
 *  the top-scores table (src/leaderboard.ts). Owns the whole load state
 *  machine — the page never sees it. */
export default function LeaderboardPanel({
  optIn,
  onToggleOptIn,
  canShare,
  onShare,
}: {
  /** settings.leaderboardOptIn — the share toggle's checked state */
  optIn: boolean;
  onToggleOptIn: () => void;
  /** a successful bench result exists to share */
  canShare: boolean;
  onShare: () => void;
}) {
  const t = useT();
  const [lbState, setLbState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [lbRows, setLbRows] = useState<LeaderboardRow[]>([]);
  const [lbError, setLbError] = useState<'notfound' | 'network'>('network');

  const showLeaderboard = async () => {
    setLbState('loading');
    const res = await fetchLeaderboard();
    if (res.ok) {
      setLbRows(res.rows);
      setLbState('ready');
    } else {
      setLbError(res.kind);
      setLbState('error');
    }
  };

  return (
    <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-soft)' }}>
      <label className="row" style={{ gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
        <input type="checkbox" checked={optIn} onChange={onToggleOptIn} style={{ accentColor: 'var(--accent)' }} />
        {t('leaderboard.shareToggle')}
      </label>
      {optIn && (
        <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.5, margin: '6px 0 0' }}>
          {t('leaderboard.shareNote')}
        </p>
      )}
      <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        {optIn && canShare && (
          <button className="btn small" onClick={onShare}>
            {t('leaderboard.shareBtn')}
          </button>
        )}
        <button className="btn small" onClick={showLeaderboard} disabled={lbState === 'loading'}>
          {lbState === 'loading' ? t('leaderboard.loading') : t('leaderboard.viewBtn')}
        </button>
      </div>
      {lbState === 'error' && (
        <div className="badge red" style={{ marginTop: 10 }}>
          {lbError === 'notfound' ? t('leaderboard.errorMissing') : t('leaderboard.errorNetwork')}
        </div>
      )}
      {lbState === 'ready' &&
        (lbRows.length === 0 ? (
          <div className="muted" style={{ marginTop: 10 }}>
            {t('leaderboard.empty')}
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12, fontSize: 12.5 }}>
            <thead>
              <tr>
                {['#', t('leaderboard.colModel'), t('leaderboard.colGpu'), t('leaderboard.colEngine'), 'tok/s', t('leaderboard.colTtft'), t('leaderboard.colDate')].map(
                  (h) => (
                    <th
                      key={h}
                      style={{
                        textAlign: 'left',
                        fontWeight: 600,
                        color: 'var(--text-dim)',
                        padding: '4px 10px 6px 0',
                        borderBottom: '1px solid var(--border)',
                      }}
                    >
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {topRows(lbRows, 10).map((r, i) => (
                <tr key={`${r.model}|${r.gpu}|${i}`}>
                  <td style={lbTd}>{i + 1}</td>
                  <td style={lbTd}>{r.model}</td>
                  <td style={lbTd}>{r.gpu || '—'}</td>
                  <td style={lbTd}>{r.engineVersion || '—'}</td>
                  <td style={{ ...lbTd, color: 'var(--accent)', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                    {r.tokPerSec.toFixed(1)}
                  </td>
                  <td style={lbTd}>{r.firstTokenMs ?? '—'}</td>
                  <td style={lbTd}>{r.date || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
    </div>
  );
}
