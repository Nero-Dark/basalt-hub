import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import type { Settings } from '../App';
import { type KvFormats, preferredKv } from '../kv';

// Local mirrors of the main-process types (electron/lib/tuning.ts, catalog.ts) —
// the renderer talks to the main process only through window.basalt.
interface TuningHardware {
  vramMiBs: number[];
  ramMiBs: number;
}
type TuningUseCase = 'chat' | 'coding' | 'vision' | 'batch';
type TuningPriority = 'speed' | 'balance' | 'quality';
type TuningWarning =
  | { code: 'vramTight'; packMiB: number }
  | { code: 'ramSpill'; packMiB: number }
  | { code: 'packTooBig'; packMiB: number }
  | { code: 'contextCapped'; requested: number; capped: number };
interface TuningSuggestion {
  kv: 'int8' | 'fp16';
  maxContext: number;
  maxRunning: number;
  vision: 'off' | 'dynamic';
  warnings: TuningWarning[];
}
interface CatalogPack {
  file: string;
  size: number; // bytes, -1 if unknown
}
interface CatalogModel {
  repo: string;
  vision: boolean;
  moe: boolean;
  packs: CatalogPack[];
  kvFormats?: KvFormats;
}

/** 262144 -> "256K", 8192 -> "8K" */
function fmtCtx(n: number): string {
  return n >= 1024 ? `${Math.round(n / 1024)}K` : String(n);
}

export default function TuningWizard({
  settings,
  gpuFit,
  onClose,
  onApply,
}: {
  settings: Settings;
  gpuFit: { ok: boolean; vramMiBs: number[]; ramMiBs: number } | null;
  onClose: () => void;
  onApply: () => Promise<void> | void;
}) {
  const t = useT();
  const [useCase, setUseCase] = useState<TuningUseCase>('chat');
  const [priority, setPriority] = useState<TuningPriority>('balance');
  const [catalog, setCatalog] = useState<CatalogModel[]>([]);
  const [hw, setHw] = useState<TuningHardware | null>(
    gpuFit?.ok ? { vramMiBs: gpuFit.vramMiBs, ramMiBs: gpuFit.ramMiBs } : null,
  );
  const [suggestions, setSuggestions] = useState<(TuningSuggestion | null)[]>([]);
  const [maxRunningSugg, setMaxRunningSugg] = useState(1);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    window.basalt.listCatalog().then((c) => setCatalog((c as CatalogModel[]) ?? []));
    if (!gpuFit?.ok) {
      window.basalt
        .gpuFit()
        .then((g) => {
          const info = g as { ok: boolean; vramMiBs: number[]; ramMiBs: number };
          if (info.ok) setHw({ vramMiBs: info.vramMiBs, ramMiBs: info.ramMiBs });
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // recompute the suggestions whenever a question, the hardware or the catalog changes
  useEffect(() => {
    if (!hw) return;
    let cancelled = false;
    (async () => {
      // maxRunning depends only on hardware + use case — ask once, model-independent
      const mr = (await window.basalt.tuningSuggest({
        hardware: hw,
        useCase,
        priority,
      })) as TuningSuggestion;
      if (cancelled) return;
      setMaxRunningSugg(mr.maxRunning);

      const byRepo = new Map(catalog.map((c) => [c.repo, c]));
      const next: (TuningSuggestion | null)[] = [];
      for (const m of settings.activatedModels) {
        const entry = byRepo.get(m.repo);
        const pack = entry?.packs.find((p) => p.file === m.file);
        const s = (await window.basalt.tuningSuggest({
          hardware: hw,
          useCase,
          priority,
          packBytes: pack && pack.size > 0 ? pack.size : undefined,
          modelSupportsVision: entry?.vision,
          moe: entry?.moe,
        })) as TuningSuggestion;
        next.push(s);
      }
      if (!cancelled) setSuggestions(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [hw, useCase, priority, catalog, settings.activatedModels]);

  const models = settings.activatedModels;
  const vramTotal = hw ? hw.vramMiBs.reduce((a, b) => a + b, 0) : 0;
  // MiB → GiB with one decimal — the same formatter the Server tab's memory
  // card uses (unified unit label; binary conversion, not 1e9)
  const giB = (mib: number) => `${(mib / 1024).toFixed(1)} GiB`;

  const warningText = (w: TuningWarning) => {
    if (w.code === 'contextCapped') return t('tuning.warn.contextCapped', fmtCtx(w.requested), fmtCtx(w.capped));
    const gb = (w.packMiB / 1024).toFixed(1);
    if (w.code === 'packTooBig') return t('tuning.warn.packTooBig', gb);
    if (w.code === 'ramSpill') return t('tuning.warn.ramSpill', gb);
    return t('tuning.warn.vramTight', gb);
  };

  /** "current → suggested", or just the value when nothing changes */
  const change = (cur: string | number, sug: string | number) =>
    String(cur) === String(sug) ? String(cur) : `${cur} → ${sug}`;

  /** The wizard's math only covers int8/fp16. When the model's catalog entry
   *  says it takes neither, keep the current format if it is supported, else
   *  fall back to the model's own default — the engine refuses foreign --kv
   *  values at load. */
  const byRepo = new Map(catalog.map((c) => [c.repo, c]));
  const effectiveKv = (m: Settings['activatedModels'][number], sug: TuningSuggestion | null | undefined): string => {
    if (!sug) return String(m.kv);
    const kf = byRepo.get(m.repo)?.kvFormats;
    if (!kf) return sug.kv;
    if (kf.supported.includes(sug.kv)) return sug.kv;
    if (kf.supported.includes(m.kv)) return m.kv;
    return preferredKv(kf);
  };

  const apply = async () => {
    setApplying(true);
    const nextModels = models.map((m, i) => {
      const s = suggestions[i];
      if (!s) return m;
      return {
        ...m,
        kv: effectiveKv(m, s) as Settings['activatedModels'][number]['kv'],
        maxContext: s.maxContext,
        // the wizard only upgrades vision (vision use case on a vision-capable
        // model); it never silently disables a mode the user picked explicitly
        vision: s.vision === 'dynamic' ? ('dynamic' as const) : m.vision ?? 'off',
      };
    });
    await window.basalt.saveSettings({ maxRunning: maxRunningSugg, activatedModels: nextModels });
    await onApply();
    setApplying(false);
    onClose();
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 50,
      }}
      onClick={onClose}
    >
      <div className="card" style={{ width: 580, margin: 0, maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <h3>{t('tuning.title')}</h3>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, margin: '0 0 10px' }}>
          {t('tuning.sub')}
        </p>

        <div className="muted" style={{ fontSize: 13, marginBottom: 12 }}>
          {hw ? t('tuning.hardware', giB(vramTotal), giB(hw.ramMiBs)) : t('tuning.detecting')}
        </div>

        <div className="field">
          <label>{t('tuning.useCaseLabel')}</label>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {(['chat', 'coding', 'vision', 'batch'] as const).map((uc) => (
              <button
                key={uc}
                className={`btn small${useCase === uc ? ' primary' : ''}`}
                onClick={() => setUseCase(uc)}
              >
                {t(`tuning.useCase.${uc}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label>{t('tuning.priorityLabel')}</label>
          <div className="row" style={{ gap: 8 }}>
            {(['speed', 'balance', 'quality'] as const).map((p) => (
              <button
                key={p}
                className={`btn small${priority === p ? ' primary' : ''}`}
                onClick={() => setPriority(p)}
              >
                {t(`tuning.priority.${p}`)}
              </button>
            ))}
          </div>
        </div>

        {models.length === 0 ? (
          <div className="badge yellow" style={{ marginTop: 4 }}>
            {t('tuning.noModels')}
          </div>
        ) : (
          <>
            <div className="check-row">
              <span style={{ flex: 1 }}>{t('tuning.maxRunning', settings.maxRunning, maxRunningSugg)}</span>
            </div>
            {models.map((m, i) => {
              const s = suggestions[i];
              return (
                <div key={m.alias} style={{ borderBottom: '1px solid var(--border-soft)', padding: '9px 0' }}>
                  <div style={{ fontSize: 14 }}>
                    <b>{m.alias}</b>
                  </div>
                  {s ? (
                    <div className="muted" style={{ fontSize: 13, marginTop: 4, lineHeight: 1.7 }}>
                      <div>
                        {t('models.kvLabel')}: {change(m.kv, effectiveKv(m, s))}
                      </div>
                      <div>
                        {t('models.ctxLabel')}: {change(fmtCtx(m.maxContext), fmtCtx(s.maxContext))}
                      </div>
                      <div>
                        {t('models.visionLabel')}: {change(m.vision ?? 'off', s.vision === 'dynamic' ? 'dynamic' : m.vision ?? 'off')}
                      </div>
                    </div>
                  ) : (
                    <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                      {t('tuning.computing')}
                    </div>
                  )}
                  {s?.warnings.map((w, wi) => (
                    <div key={wi} className="badge yellow" style={{ marginTop: 6 }}>
                      {warningText(w)}
                    </div>
                  ))}
                </div>
              );
            })}
          </>
        )}

        <p className="muted" style={{ fontSize: 12.5, margin: '10px 0 0' }}>
          {t('tuning.restartNote')}
        </p>
        <div className="row" style={{ marginTop: 12 }}>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            {t('models.cancel')}
          </button>
          <button className="btn primary" onClick={apply} disabled={applying || !hw || models.length === 0}>
            {applying ? t('tuning.applying') : t('tuning.apply')}
          </button>
        </div>
      </div>
    </div>
  );
}