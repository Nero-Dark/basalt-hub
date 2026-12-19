import { useEffect, useState } from 'react';
import { useT } from '../i18n';

/** App self-update release info, as returned by the `updater:check` IPC. */
export interface UpdateInfo {
  current: string;
  latest: string;
  available: boolean;
  url: string;
  downloadable: boolean;
}

/** The one state machine behind both the global UpdateBanner and the Settings update card. */
export type UpdateState = 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'done' | 'error';

export interface UseAppUpdaterOptions {
  /** run a cached (non-forced) check on mount and follow `updater:available` push events (global banner) */
  autoCheck?: boolean;
  /** flip to 'ready' once progress hits 100% instead of waiting for downloadUpdate() to resolve */
  readyOnProgress?: boolean;
}

export interface CheckOutcome {
  ok: boolean;
  info?: UpdateInfo;
  /** raw error text from the main process (undefined on success) */
  error?: string;
}

export interface ActionOutcome {
  ok: boolean;
  error?: string;
}

export interface AppUpdater {
  state: UpdateState;
  /** latest known release info — null until a check or push event supplies it */
  info: UpdateInfo | null;
  /** true only when the last check confirmed the running version is the newest */
  ok: boolean;
  percent: number;
  /** raw error text of the last failed updater IPC call ('' when none) */
  error: string;
  /** manual check (settings card); force=true bypasses the main-process cache */
  check: (force?: boolean) => Promise<CheckOutcome>;
  /** download the update; resolves null (having opened the releases page) when there is no in-app asset */
  startDownload: () => Promise<ActionOutcome | null>;
  /** confirm + install; resolves null when the user dismisses the confirm dialog */
  install: () => Promise<ActionOutcome | null>;
}

export function useAppUpdater(options: UseAppUpdaterOptions = {}): AppUpdater {
  const { autoCheck = false, readyOnProgress = false } = options;
  const t = useT();
  const [state, setState] = useState<UpdateState>('idle');
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [ok, setOk] = useState(false);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    const offP = window.basalt.onUpdateProgress((p) => {
      if (typeof p.percent === 'number') {
        setPercent(p.percent);
        if (readyOnProgress && p.percent >= 100) setState('ready');
      }
    });
    if (!autoCheck) return offP;
    // active check on mount (cached in main process) — the IPC event alone can race the renderer startup
    window.basalt
      .checkUpdate()
      .then((r) => {
        const res = r as { ok: boolean; info?: UpdateInfo };
        if (res.ok && res.info?.available) setInfo(res.info);
      })
      .catch(() => {});
    const off = window.basalt.onUpdateAvailable((i) => setInfo(i as UpdateInfo));
    return () => {
      off();
      offP();
    };
  }, [autoCheck, readyOnProgress]);

  const check = async (force?: boolean): Promise<CheckOutcome> => {
    setState('checking');
    setError('');
    setOk(false);
    const res = (await window.basalt.checkUpdate(force)) as {
      ok: boolean;
      info?: UpdateInfo;
      error?: string;
    };
    if (!res.ok || !res.info) {
      setState('error');
      setError(res.error ?? '');
      return { ok: false, error: res.error };
    }
    setInfo(res.info);
    if (res.info.available && res.info.downloadable) {
      // in-app flow: show the download button instead of opening the releases page
      setState('available');
    } else if (res.info.available) {
      setState('done');
      window.basalt.openExternal(res.info.url);
    } else {
      setState('done');
      setOk(true);
    }
    return { ok: true, info: res.info };
  };

  const startDownload = async (): Promise<ActionOutcome | null> => {
    if (!info?.downloadable) {
      // no in-app asset — send the user to the releases page instead
      if (info) window.basalt.openExternal(info.url);
      return null;
    }
    setState('downloading');
    setPercent(0);
    setError('');
    const res = (await window.basalt.downloadUpdate()) as { ok: boolean; error?: string };
    if (!res.ok) {
      setState('error');
      setError(res.error ?? '');
    } else {
      setState('ready');
    }
    return res;
  };

  const install = async (): Promise<ActionOutcome | null> => {
    if (!confirm(t('update.confirmInstall'))) return null;
    const res = (await window.basalt.installUpdate()) as { ok: boolean; error?: string };
    if (!res.ok) {
      setState('error');
      setError(res.error ?? '');
    }
    // on success the app quits itself — nothing else to do
    return res;
  };

  return { state, info, ok, percent, error, check, startDownload, install };
}