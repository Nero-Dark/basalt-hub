import { useEffect, useMemo, useState } from 'react';
import { useI18n, useT } from '../i18n';
import type { Settings } from '../App';

/** Catalog strings carry English as the canonical value plus optional
 *  per-language overrides (descriptionI18n & friends in catalog.ts). */
type LocAlt = Partial<Record<'ru' | 'es' | 'zh', string>>;
function locText(base: string, alt: LocAlt | undefined, lang: string): string {
  if (!alt || lang === 'en') return base;
  return alt[lang as 'ru' | 'es' | 'zh'] ?? base;
}

interface Pack {
  file: string;
  size: number;
  label?: string;
  recommended?: boolean;
}

interface CatalogModel {
  id: string;
  name: string;
  repo: string;
  hfUrl: string;
  docsUrl: string;
  context: string;
  contextI18n?: LocAlt;
  vision: boolean;
  video: boolean;
  moe: boolean;
  description: string;
  descriptionI18n?: LocAlt;
  packs: Pack[];
  packsLive?: Pack[];
  manualNote?: string;
  manualNoteI18n?: LocAlt;
}

interface DownloadState {
  received: number;
  total: number;
  speed: number;
  done?: boolean;
  error?: string;
}

function fmtBytes(n: number): string {
  if (n < 0) return '—';
  const gb = n / 1e9;
  if (gb >= 100) return `${Math.round(gb)} GB`;
  return `${gb.toFixed(1)} GB`;
}

function fmtSpeed(bps: number): string {
  if (bps <= 0) return '';
  return `${(bps / 1e6).toFixed(1)} MB/s`;
}

interface GpuFitInfo {
  ok: boolean;
  vramMiBs: number[];
  ramMiBs: number;
}

type PackFitTier = 'fits' | 'part' | 'ssd' | 'no';

interface PackFit {
  tier: PackFitTier;
  /** Bytes of the pack that live in VRAM, in RAM and on NVMe. */
  vram: number;
  ram: number;
  nvme: number;
}

/**
 * Placement of one pack on this machine: how many bytes go to VRAM, how many
 * to RAM and how many stay on NVMe. The engine tiers MoE experts VRAM → RAM →
 * SSD (it works, but slower the further from VRAM); a dense pack must fit in
 * VRAM, so anything over the line is simply too big. The 8% VRAM headroom
 * covers the KV cache, the arena and the desktop; the RAM share leaves room
 * for the OS.
 */
function packFit(size: number, vramBytes: number, ramBytes: number, moe: boolean): PackFit | null {
  if (size <= 0 || vramBytes <= 0) return null;
  const usable = vramBytes * 0.92;
  const vram = Math.min(size, usable);
  if (!moe) {
    return size <= usable ? { tier: 'fits', vram: size, ram: 0, nvme: 0 } : { tier: 'no', vram, ram: 0, nvme: 0 };
  }
  const rest = size - vram;
  const ram = Math.min(rest, ramBytes * 0.75);
  const nvme = rest - ram;
  const tier: PackFitTier = rest <= 0 ? 'fits' : nvme > 0 ? 'ssd' : 'part';
  return { tier, vram, ram, nvme };
}

/** Compact "VRAM 15.7 + RAM 18.7 GB" breakdown for the fit badge. The tier
 *  names are technical terms, so the badge needs no localization. */
function fitBreakdown(f: PackFit): string {
  const gb = (n: number) => {
    const v = n / 1e9;
    return v >= 100 ? String(Math.round(v)) : v.toFixed(1);
  };
  const parts = [`VRAM ${gb(f.vram)}`];
  if (f.ram > 0) parts.push(`RAM ${gb(f.ram)}`);
  if (f.nvme > 0) parts.push(`NVMe ${gb(f.nvme)}`);
  return `${parts.join(' + ')} GB`;
}

export default function ModelsPage({
  settings,
  onSettingsChanged,
}: {
  settings: Settings;
  onSettingsChanged: () => void;
  goSetup: () => void;
}) {
  const t = useT();
  const { lang } = useI18n();
  const [catalog, setCatalog] = useState<CatalogModel[] | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [selectedPack, setSelectedPack] = useState<Record<string, string>>({});
  const [downloads, setDownloads] = useState<Record<string, DownloadState>>({});
  const [downloaded, setDownloaded] = useState<Set<string>>(new Set());
  const [activateFor, setActivateFor] = useState<CatalogModel | null>(null);
  const [aliasDraft, setAliasDraft] = useState('');
  const [kvDraft, setKvDraft] = useState<'int8' | 'fp16'>('int8');
  const [ctxDraft, setCtxDraft] = useState(8192);
  const [visionDraft, setVisionDraft] = useState<'off' | 'dynamic' | 'gpu0' | 'cpu'>('off');
  const [formError, setFormError] = useState('');
  const [ffmpegNote, setFfmpegNote] = useState('');
  const [gpuFit, setGpuFit] = useState<GpuFitInfo | null>(null);

  const eta = (received: number, total: number, speed: number): string => {
    if (total <= 0 || speed <= 0) return '';
    const left = (total - received) / speed;
    if (left < 60) return t('models.etaSec', Math.round(left));
    if (left < 3600) return t('models.etaMin', Math.round(left / 60));
    return t('models.etaHour', (left / 3600).toFixed(1));
  };

  const refreshDownloaded = async () => {
    const files = (await window.basalt.listDownloaded()) as { name: string }[];
    setDownloaded(new Set(files.map((f) => f.name)));
  };

  useEffect(() => {
    window.basalt
      .listCatalog()
      .then((c) => {
        setCatalog(c as CatalogModel[]);
        const sel: Record<string, string> = {};
        for (const m of c as CatalogModel[]) {
          const packs = m.packsLive ?? m.packs;
          const rec = packs.find((p) => p.recommended) ?? packs[0];
          if (rec) sel[m.id] = rec.file;
        }
        setSelectedPack(sel);
      })
      .catch((e) => setCatalogError(String(e)));
    refreshDownloaded();
    const off = window.basalt.onDownloadProgress((p) => {
      setDownloads((prev) => {
        const next = { ...prev };
        if (p.done) {
          delete next[p.id];
        } else if (p.error === 'cancelled') {
          delete next[p.id];
        } else if (p.error) {
          next[p.id] = { received: 0, total: 0, speed: 0, error: p.error };
        } else {
          next[p.id] = { received: p.received, total: p.total, speed: p.speed };
        }
        return next;
      });
      if (p.done) refreshDownloaded();
    });
    return () => off();
  }, []);

  const activated = useMemo(() => new Map(settings.activatedModels.map((m) => [m.file, m])), [settings.activatedModels]);

  // memory facts for the per-pack fit hints (VRAM from nvidia-smi, RAM from the OS)
  useEffect(() => {
    window.basalt
      .gpuFit()
      .then((g) => setGpuFit(g as GpuFitInfo))
      .catch(() => {});
  }, []);

  const vramBytes = gpuFit?.ok ? gpuFit.vramMiBs.reduce((a, b) => a + b, 0) * 1048576 : 0;
  const ramBytes = gpuFit ? gpuFit.ramMiBs * 1048576 : 0;

  const startDownload = (m: CatalogModel) => {
    const file = selectedPack[m.id];
    if (!file || !m.repo) return;
    const packs = m.packsLive ?? m.packs;
    const size = packs.find((p) => p.file === file)?.size ?? -1;
    window.basalt.downloadModel({ repo: m.repo, file, size }).catch((e) => {
      setDownloads((prev) => ({ ...prev, [file]: { received: 0, total: 0, speed: 0, error: String(e) } }));
    });
  };

  const openActivate = (m: CatalogModel) => {
    setActivateFor(m);
    setFormError('');
    setFfmpegNote('');
    setAliasDraft(m.id.replace(/[^a-z0-9-]/gi, '').slice(0, 16) || 'model');
    setKvDraft('int8');
    setCtxDraft(8192);
    setVisionDraft('off');
  };

  const doActivate = async () => {
    if (!activateFor) return;
    const file = selectedPack[activateFor.id];
    if (!aliasDraft.trim()) {
      setFormError(t('models.aliasError'));
      return;
    }
    const next = settings.activatedModels.filter((m) => m.file !== file);
    next.push({ alias: aliasDraft.trim(), file, repo: activateFor.repo, kv: kvDraft, maxContext: ctxDraft, vision: visionDraft });
    await window.basalt.saveSettings({ activatedModels: next });
    onSettingsChanged();
    setActivateFor(null);
    // video needs FFmpeg — start its download right away when vision was just enabled
    if (visionDraft !== 'off') {
      const st = (await window.basalt.ffmpegStatus()) as { ok: boolean };
      if (!st.ok) {
        setFfmpegNote(t('models.ffmpegStarting'));
        window.basalt.installFfmpeg();
      }
    }
  };

  const deactivate = async (file: string) => {
    const next = settings.activatedModels.filter((m) => m.file !== file);
    await window.basalt.saveSettings({ activatedModels: next });
    onSettingsChanged();
  };

  const removeFile = async (file: string) => {
    if (!confirm(t('models.confirmDelete', file))) return;
    await window.basalt.deleteModel({ path: `${settings.modelsDir}/${file}` });
    deactivate(file);
    refreshDownloaded();
  };

  const ctxOption = (n: number, key?: 'models.ctxLittle' | 'models.ctxMuch') =>
    key ? t(key, n.toLocaleString('en-US').replace(/,/g, ' ')) : n.toLocaleString('en-US').replace(/,/g, ' ');

  if (catalogError) {
    return (
      <div>
        <h1 className="page-title">{t('models.title')}</h1>
        <div className="card">
          <div className="badge red">{t('models.catalogError')}</div>
          <p className="muted">
            {catalogError}. {t('models.catalogErrorHint')}
          </p>
        </div>
      </div>
    );
  }

  if (!catalog) {
    return (
      <div>
        <h1 className="page-title">{t('models.title')}</h1>
        <p className="muted">{t('models.loadingCatalog')}</p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="page-title">{t('models.title')}</h1>
      <p className="page-sub">{t('models.sub')}</p>

      {gpuFit?.ok && gpuFit.vramMiBs.length > 0 && (
        <p className="muted" style={{ fontSize: 13, marginTop: -8, marginBottom: 14 }}>
          {t('models.memLine', Math.round(vramBytes / 1073741824), Math.round(ramBytes / 1073741824))}
        </p>
      )}

      {ffmpegNote && (
        <div className="badge yellow" style={{ marginBottom: 14 }}>
          {ffmpegNote}
        </div>
      )}

      <div className="model-grid">
        {catalog.map((m) => {
          const packs = m.packsLive ?? m.packs;
          const selFile = selectedPack[m.id];
          const isDownloaded = selFile ? downloaded.has(selFile) : false;
          const dl = selFile ? downloads[selFile] : undefined;
          const act = selFile ? activated.get(selFile) : undefined;

          return (
            <div className="model-card" key={m.id}>
              <div className="row">
                <h3>{m.name}</h3>
                <span className="spacer" />
                {act && <span className="badge green">{t('models.inServer', act.alias)}</span>}
              </div>
              <div className="row" style={{ gap: 6 }}>
                <span className="badge blue">{t('models.context', locText(m.context, m.contextI18n, lang))}</span>
                {m.vision && <span className="badge">{t('models.images')}</span>}
                {m.video && <span className="badge">{t('models.video')}</span>}
                {m.moe && <span className="badge">MoE</span>}
                <span className="spacer" />
                <a
                  href={m.hfUrl}
                  onClick={(e) => {
                    e.preventDefault();
                    window.basalt.openExternal(m.hfUrl);
                  }}
                  className="muted"
                  style={{ fontSize: 12 }}
                >
                  Hugging Face ↗
                </a>
              </div>
              <div className="model-desc">{locText(m.description, m.descriptionI18n, lang)}</div>

              {m.manualNote ? (
                <div className="badge yellow">⚠ {locText(m.manualNote, m.manualNoteI18n, lang)}</div>
              ) : (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {packs.map((p) => {
                      const fit = packFit(p.size, vramBytes, ramBytes, m.moe);
                      return (
                        <label className={`pack-row ${selFile === p.file ? 'selected' : ''}`} key={p.file}>
                          <input
                            type="radio"
                            name={`pack-${m.id}`}
                            checked={selFile === p.file}
                            onChange={() => setSelectedPack((prev) => ({ ...prev, [m.id]: p.file }))}
                          />
                          <span style={{ flex: 1 }}>{p.file}</span>
                          <span className="muted">{p.label ?? fmtBytes(p.size)}</span>
                          {fit && (
                            <span
                              className={`badge ${
                                fit.tier === 'fits' ? 'green' : fit.tier === 'part' ? 'yellow' : 'red'
                              }`}
                              title={t('models.fitTitle')}
                            >
                              {fit.tier === 'no' ? t('models.fitNo') : fitBreakdown(fit)}
                            </span>
                          )}
                          {downloaded.has(p.file) && <span className="badge green">{t('models.downloaded')}</span>}
                          {p.recommended && !downloaded.has(p.file) && (
                            <span className="badge blue">{t('models.recommended')}</span>
                          )}
                        </label>
                      );
                    })}
                  </div>

                  {dl && !dl.error && (
                    <div>
                      <div className="row" style={{ fontSize: 13 }}>
                        <span>
                          {fmtBytes(dl.received)}
                          {dl.total > 0 ? ` / ${fmtBytes(dl.total)}` : ''}
                        </span>
                        <span className="spacer" />
                        {fmtSpeed(dl.speed)} {eta(dl.received, dl.total, dl.speed)}
                      </div>
                      <div className="progress">
                        <div
                          className="progress-fill"
                          style={{ width: dl.total > 0 ? `${Math.round((dl.received / dl.total) * 100)}%` : '30%' }}
                        />
                      </div>
                      <button className="btn small danger" onClick={() => window.basalt.cancelDownload(selFile)}>
                        {t('models.cancel')}
                      </button>
                    </div>
                  )}

                  {dl?.error && (
                    <div className="badge red">
                      {t('models.downloadError', dl.error === 'cancelled' ? t('models.cancelled') : dl.error)}
                    </div>
                  )}

                  <div className="row">
                    {!isDownloaded && !dl && (
                      <button className="btn primary small" onClick={() => startDownload(m)}>
                        {t('models.download', fmtBytes(packs.find((p) => p.file === selFile)?.size ?? -1))}
                      </button>
                    )}
                    {isDownloaded && !act && (
                      <button className="btn primary small" onClick={() => openActivate(m)}>
                        {t('models.enable')}
                      </button>
                    )}
                    {isDownloaded && act && (
                      <button className="btn small danger" onClick={() => deactivate(act.file)}>
                        {t('models.disable')}
                      </button>
                    )}
                    {isDownloaded && (
                      <button className="btn small danger" onClick={() => removeFile(selFile)}>
                        {t('models.deleteFile')}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {activateFor && (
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
          onClick={() => setActivateFor(null)}
        >
          <div className="card" style={{ width: 460, margin: 0 }} onClick={(e) => e.stopPropagation()}>
            <h3>{t('models.modalTitle', activateFor.name)}</h3>
            <div className="field">
              <label>{t('models.aliasLabel')}</label>
              <input className="input" value={aliasDraft} onChange={(e) => setAliasDraft(e.target.value)} />
            </div>
            <div className="field">
              <label>{t('models.kvLabel')}</label>
              <select className="select" value={kvDraft} onChange={(e) => setKvDraft(e.target.value as 'int8' | 'fp16')}>
                <option value="int8">{t('models.kvInt8')}</option>
                <option value="fp16">{t('models.kvFp16')}</option>
              </select>
            </div>
            <div className="field">
              <label>{t('models.ctxLabel')}</label>
              <select className="select" value={ctxDraft} onChange={(e) => setCtxDraft(parseInt(e.target.value, 10))}>
                <option value={8192}>{ctxOption(8192, 'models.ctxLittle')}</option>
                <option value={16384}>{ctxOption(16384)}</option>
                <option value={32768}>{ctxOption(32768)}</option>
                <option value={65536}>{ctxOption(65536)}</option>
                <option value={131072}>{ctxOption(131072)}</option>
                <option value={262144}>{ctxOption(262144, 'models.ctxMuch')}</option>
              </select>
            </div>
            <div className="field">
              <label>{t('models.visionLabel')}</label>
              <select
                className="select"
                value={visionDraft}
                disabled={!activateFor.vision}
                onChange={(e) => setVisionDraft(e.target.value as 'off' | 'dynamic' | 'gpu0' | 'cpu')}
              >
                <option value="off">{t('models.visionOff')}</option>
                <option value="dynamic">{t('models.visionDynamic')}</option>
                <option value="gpu0">{t('models.visionGpu')}</option>
                <option value="cpu">{t('models.visionCpu')}</option>
              </select>
              <span className="muted" style={{ fontSize: 12, lineHeight: 1.45 }}>
                {activateFor.vision ? t('models.visionHint') : t('models.visionNoSupport')}
              </span>
            </div>
            {formError && <div className="badge red">{formError}</div>}
            <div className="row" style={{ marginTop: 12 }}>
              <span className="spacer" />
              <button className="btn" onClick={() => setActivateFor(null)}>
                {t('models.cancel')}
              </button>
              <button className="btn primary" onClick={doActivate}>
                {t('models.enableBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
