import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { whatsNewMarkdown } from '../changelog';
import { renderReleaseNotes } from '../markdown';

const RELEASES_API = 'https://api.github.com/repos/Nero-Dark/basalt-hub/releases/latest';

/**
 * Shown once after the app itself was updated. Prefers the bundled localized
 * notes for the exact running version (instant, correct language, works
 * offline); only versions without a bundled entry fall back to fetching the
 * latest GitHub release of basalt-hub. Never blocks the user — when the
 * fetch fails (offline / rate-limited) the version is marked as seen and the
 * modal is skipped; the parent keeps a session flag so it never nags.
 *
 * Lives in its own lazy-loaded module: it is the only startup-path importer
 * of marked/dompurify, so the whole markdown stack stays out of the initial
 * bundle and only ships when the modal actually appears.
 */
export default function WhatsNewModal({
  appVersion,
  lastSeenVersion,
  onDismiss,
}: {
  appVersion: string;
  lastSeenVersion: string;
  onDismiss: () => void;
}) {
  const { t, lang } = useI18n();
  const [release, setRelease] = useState<{ tag: string; body: string } | null>(null);

  // bundled notes: cumulative when versions were skipped between lastSeen and
  // the running one, bare entry otherwise; recomputed on every language switch
  const bundled = whatsNewMarkdown(appVersion, lastSeenVersion, lang);

  useEffect(() => {
    if (bundled) return; // nothing to fetch, the notes are already here
    let alive = true;
    fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`GitHub API: HTTP ${r.status}`))))
      .then((rel: { tag_name?: string; body?: string }) => {
        if (alive) setRelease({ tag: rel.tag_name ?? '', body: rel.body ?? '' });
      })
      .catch(() => {
        if (!alive) return;
        // offline or rate-limited: mark the version as seen so the user is never blocked
        window.basalt.saveSettings({ lastSeenVersion: appVersion });
        onDismiss();
      });
    return () => {
      alive = false;
    };
  }, [appVersion, onDismiss, bundled]);

  const gotIt = () => {
    window.basalt.saveSettings({ lastSeenVersion: appVersion });
    onDismiss();
  };

  return (
    <div className="modal-overlay">
      <div className="modal-card">
        <h2 className="modal-title">
          {t('whatsnew.title')}
          <span className="badge blue">{release?.tag ?? `v${appVersion}`}</span>
        </h2>
        <div className="modal-body markdown-body">
          {bundled ? (
            <div dangerouslySetInnerHTML={{ __html: renderReleaseNotes(bundled) }} />
          ) : release ? (
            <div dangerouslySetInnerHTML={{ __html: renderReleaseNotes(release.body) }} />
          ) : (
            <div className="muted">{t('whatsnew.loading')}</div>
          )}
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn primary" onClick={gotIt}>
            {t('whatsnew.gotIt')}
          </button>
        </div>
      </div>
    </div>
  );
}