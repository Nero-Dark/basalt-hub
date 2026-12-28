import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n, useT } from '../i18n';
import type { Settings } from '../App';
import {
  packFit,
  bestPackFile,
  pickPresetPack,
  SCENARIO_PRESETS,
  type PackFit,
  type MachineMemory,
  type ScenarioPreset,
} from '../presets';
import { quickPick, type QuickPickResult } from '../quickpick';
import { type KvMode, type KvFormats, FALLBACK_KV, kvFormatsFor, preferredKv, clampKv } from '../kv';
import ProgressBar from '../components/ProgressBar';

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
  /** Content identity from the HF API (lfs.sha256, falling back to blobId);
   *  recorded on activation so models:checkUpdates can spot repo-side
   *  updates. Absent on curated (offline) packs. */
  oid?: string;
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
  kvFormats?: KvFormats;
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

/** View-model of one scenario preset card, resolved against the loaded
 *  catalog and the machine state. 'missing' = the preset's model id drifted
 *  out of the catalog; 'noPacks' = the model exists but has nothing
 *  downloadable (manual-only model). Both disable the card with a note
 *  instead of breaking the page. */
type PresetView =
  | { kind: 'missing'; preset: ScenarioPreset }
  | { kind: 'noPacks'; preset: ScenarioPreset }
  | {
      kind: 'action';
      preset: ScenarioPreset;
      model: CatalogModel;
      packFile: string;
      /** 'ready' = downloaded + activated; 'downloading' = transfer running;
       *  'downloaded' = on disk, not activated yet; 'idle' = not on disk. */
      phase: 'idle' | 'downloading' | 'downloaded' | 'ready';
      dl?: DownloadState;
    };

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

/** Default alias for a model id: filesystem-safe characters, max 16 chars.
 *  Used by the enable modal draft and by preset activation. */
function aliasFor(id: string): string {
  return id.replace(/[^a-z0-9-]/gi, '').slice(0, 16) || 'model';
}

/** One activatedModels entry handed to persistActivation. */
interface ActivationEntry {
  alias: string;
  file: string;
  repo: string;
  kv: KvMode;
  maxContext: number;
  vision: 'off' | 'dynamic' | 'gpu0' | 'cpu';
  /** Content identity of the file as fetched — lets models:checkUpdates spot
   *  repo-side updates later. Omitted when the pack data carries no signal
   *  (e.g. the curated offline catalog); the main process baselines those
   *  lazily on the first check. */
  sourceOid?: string;
  sourceSize?: number;
}

interface GpuFitInfo {
  ok: boolean;
  vramMiBs: number[];
  ramMiBs: number;
}

// --- "set it up for me" quick setup ----------------------------------------
// Local mirrors of the main-process tuning types (electron/lib/tuning.ts) —
// the renderer talks to the main process only through window.basalt, same
// convention as TuningWizard.
type QsUseCase = 'chat' | 'coding' | 'vision' | 'batch';
type QsPriority = 'speed' | 'balance' | 'quality';
type QsWarning =
  | { code: 'vramTight'; packMiB: number }
  | { code: 'ramSpill'; packMiB: number }
  | { code: 'packTooBig'; packMiB: number }
  | { code: 'contextCapped'; requested: number; capped: number };
interface QsTuning {
  kv: 'int8' | 'fp16';
  maxContext: number;
  maxRunning: number;
  vision: 'off' | 'dynamic';
  warnings: QsWarning[];
}

/** 262144 -> "256K", 8192 -> "8K" — same formatter TuningWizard uses. */
function fmtCtxK(n: number): string {
  return n >= 1024 ? `${Math.round(n / 1024)}K` : String(n);
}

// The pack-fit tier math (packFit / PackFit) and the "best pack for this
// machine" ranking live in src/presets.ts so the fit badges, the ★ badge and
// the scenario presets all share ONE implementation.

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
  const [kvDraft, setKvDraft] = useState<KvMode>('int8');
  const [ctxDraft, setCtxDraft] = useState(8192);
  const [visionDraft, setVisionDraft] = useState<'off' | 'dynamic' | 'gpu0' | 'cpu'>('off');
  const [formError, setFormError] = useState('');
  const [ffmpegNote, setFfmpegNote] = useState('');
  const [gpuFit, setGpuFit] = useState<GpuFitInfo | null>(null);
  // pack files the update check flagged as updated on Hugging Face (amber
  // badge + re-download button on their rows)
  const [updatedFiles, setUpdatedFiles] = useState<Set<string>>(new Set());
  // KV options for the activation modal: the model's own supported list from
  // the catalog when it has one, the generic fallback three otherwise
  const kvModal = activateFor ? kvFormatsFor(activateFor) : FALLBACK_KV;
  const kvModalKnown = activateFor?.kvFormats;

  // --- "set it up for me" quick setup ------------------------------------
  const [qsUseCase, setQsUseCase] = useState<QsUseCase>('chat');
  const [qsPriority, setQsPriority] = useState<QsPriority>('balance');
  const [qsSearched, setQsSearched] = useState(false);
  const [qsResult, setQsResult] = useState<QuickPickResult | null>(null);
  const [qsTuning, setQsTuning] = useState<QsTuning | null>(null);
  // set when Apply starts a download; the effect below activates the model
  // the moment the file lands on disk (fresh closure → current settings)
  const qsAutoRef = useRef<{ model: CatalogModel; packFile: string } | null>(null);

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

  /** Ask the main process whether any activated pack was updated on HF.
   *  force=true after a download completes — it bypasses the ~1 h cache so
   *  the fresh state (and the signal the download flow just recorded) is
   *  visible. Failures are silent: no badges rather than errors. */
  const refreshUpdates = async (force = false) => {
    try {
      const res = (await window.basalt.checkModelUpdates(force)) as { file: string; updated: boolean }[];
      setUpdatedFiles(new Set(res.filter((r) => r.updated).map((r) => r.file)));
    } catch {
      /* offline or IPC error — keep the previous badges */
    }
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
    refreshUpdates();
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
      if (p.done) {
        refreshDownloaded();
        refreshUpdates(true);
      }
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
  // machine memory for the fit badges and the ★ "best for your machine"
  // ranking; packFit itself guards vram <= 0, so a failed gpuFit simply
  // produces no recommendation (graceful degradation)
  const machine: MachineMemory = { vramBytes, ramBytes };

  /** Shared pack download: pack-size lookup + downloadModel + the error
   *  capture into the per-file download state. Used by the model cards and
   *  the preset cards alike. */
  const startPackDownload = (model: CatalogModel, packFile: string) => {
    const packs = model.packsLive ?? model.packs;
    const size = packs.find((p) => p.file === packFile)?.size ?? -1;
    window.basalt.downloadModel({ repo: model.repo, file: packFile, size }).catch((e) => {
      setDownloads((prev) => ({ ...prev, [packFile]: { received: 0, total: 0, speed: 0, error: String(e) } }));
    });
  };

  const startDownload = (m: CatalogModel) => {
    const file = selectedPack[m.id];
    if (!file || !m.repo) return;
    startPackDownload(m, file);
  };

  /** Re-download of an updated pack. The download flow refuses a file that is
   *  already on disk, so the old file is deleted first (the same deleteModel
   *  the card's Delete button uses), then the card's own download flow runs.
   *  When the download completes the main process re-records the new signal
   *  and the forced update check clears the badge. If the delete fails (e.g.
   *  the server still has the file open) the error lands in the download
   *  state, exactly like a failed download. */
  const startRedownload = async (m: CatalogModel, packFile: string) => {
    if (!confirm(t('models.redownloadConfirm', packFile))) return;
    setSelectedPack((prev) => ({ ...prev, [m.id]: packFile }));
    try {
      await window.basalt.deleteModel({ path: `${settings.modelsDir}/${packFile}` });
    } catch (e) {
      setDownloads((prev) => ({ ...prev, [packFile]: { received: 0, total: 0, speed: 0, error: String(e) } }));
      return;
    }
    refreshDownloaded();
    startPackDownload(m, packFile);
  };

  const openActivate = (m: CatalogModel) => {
    setActivateFor(m);
    setFormError('');
    setFfmpegNote('');
    setAliasDraft(aliasFor(m.id));
    setKvDraft(preferredKv(kvFormatsFor(m)));
    setCtxDraft(8192);
    setVisionDraft('off');
  };

  /** Shared activation flow: replace the entry for the same pack file in
   *  activatedModels, persist, notify the app. `afterSave` runs between the
   *  settings write and the FFmpeg check (the enable modal closes there).
   *  Video needs FFmpeg — start its download right away when vision was just
   *  enabled. */
  const persistActivation = async (entry: ActivationEntry, afterSave?: () => void) => {
    const next = settings.activatedModels.filter((m) => m.file !== entry.file);
    next.push(entry);
    await window.basalt.saveSettings({ activatedModels: next });
    onSettingsChanged();
    afterSave?.();
    if (entry.vision !== 'off') {
      const st = (await window.basalt.ffmpegStatus()) as { ok: boolean };
      if (!st.ok) {
        setFfmpegNote(t('models.ffmpegStarting'));
        window.basalt.installFfmpeg();
      }
    }
  };

  const doActivate = async () => {
    if (!activateFor) return;
    const file = selectedPack[activateFor.id];
    if (!aliasDraft.trim()) {
      setFormError(t('models.aliasError'));
      return;
    }
    // record the fetched file's content identity so models:checkUpdates can
    // spot repo-side updates later (omitted when the pack carries no signal —
    // the main process baselines those lazily on the first check)
    const pack = (activateFor.packsLive ?? activateFor.packs).find((p) => p.file === file);
    await persistActivation(
      {
        alias: aliasDraft.trim(),
        file,
        repo: activateFor.repo,
        kv: clampKv(kvFormatsFor(activateFor), kvDraft),
        maxContext: ctxDraft,
        vision: visionDraft,
        sourceOid: pack?.oid,
        sourceSize: pack && pack.size > 0 ? pack.size : undefined,
      },
      () => setActivateFor(null),
    );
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

  // --- "set it up for me" quick setup ----------------------------------------

  /** Rank the whole catalog for the current machine + answers, show the one
   *  best pick, then fetch its tuning suggestion (kv/context/vision/
   *  maxRunning). Graceful degradation: no GPU info → no pick, never a throw. */
  const runQuickPick = async (useCase: QsUseCase, priority: QsPriority) => {
    const res = quickPick({
      models: catalog ?? [],
      machine,
      useCase,
      priority,
      downloadedFiles: [...downloaded],
    });
    setQsResult(res);
    setQsSearched(true);
    if (!res || !gpuFit?.ok) {
      setQsTuning(null);
      return;
    }
    const model = catalog?.find((m) => m.id === res.modelId);
    if (!model) {
      setQsTuning(null);
      return;
    }
    const pack = (model.packsLive ?? model.packs).find((p) => p.file === res.packFile);
    try {
      const s = (await window.basalt.tuningSuggest({
        hardware: { vramMiBs: gpuFit.vramMiBs, ramMiBs: gpuFit.ramMiBs },
        useCase,
        priority,
        packBytes: pack && pack.size > 0 ? pack.size : undefined,
        modelSupportsVision: model.vision,
        moe: model.moe,
      })) as QsTuning;
      setQsTuning(s);
    } catch {
      setQsTuning(null);
    }
  };

  /** The selectors stay live: changing an answer while a pick is shown
   *  re-runs the ranking right away. */
  const changeQsUseCase = (uc: QsUseCase) => {
    setQsUseCase(uc);
    if (qsResult) void runQuickPick(uc, qsPriority);
  };
  const changeQsPriority = (p: QsPriority) => {
    setQsPriority(p);
    if (qsResult) void runQuickPick(qsUseCase, p);
  };

  /** Persist the quick-setup activation: the model entry with the suggested
   *  params plus maxRunning when the batch use case raises it — both in ONE
   *  saveSettings call. Mirrors persistActivation's FFmpeg fetch for vision. */
  const quickSaveEntry = async (model: CatalogModel, packFile: string, tuning: QsTuning) => {
    const pack = (model.packsLive ?? model.packs).find((p) => p.file === packFile);
    const entry: ActivationEntry = {
      alias: aliasFor(model.id),
      file: packFile,
      repo: model.repo,
      kv: clampKv(kvFormatsFor(model), tuning.kv),
      maxContext: tuning.maxContext,
      // suggestTuning only proposes dynamic vision for a vision-capable model
      // under the vision use case; keep that guard explicit here too
      vision: tuning.vision === 'dynamic' && model.vision ? 'dynamic' : 'off',
      sourceOid: pack?.oid,
      sourceSize: pack && pack.size > 0 ? pack.size : undefined,
    };
    const next = settings.activatedModels.filter((m) => m.file !== entry.file);
    next.push(entry);
    const patch: Record<string, unknown> = { activatedModels: next };
    if (tuning.maxRunning !== settings.maxRunning) patch.maxRunning = tuning.maxRunning;
    await window.basalt.saveSettings(patch);
    onSettingsChanged();
    if (entry.vision !== 'off') {
      const st = (await window.basalt.ffmpegStatus()) as { ok: boolean };
      if (!st.ok) {
        setFfmpegNote(t('models.ffmpegStarting'));
        window.basalt.installFfmpeg();
      }
    }
  };

  /** Apply the quick-setup pick: activate right away when the pack is already
   *  on disk; otherwise make sure the transfer runs and let the effect below
   *  activate it the moment the file lands. */
  const applyQuickSetup = (model: CatalogModel, packFile: string) => {
    if (!qsTuning) return;
    setSelectedPack((prev) => ({ ...prev, [model.id]: packFile }));
    if (downloaded.has(packFile)) {
      void quickSaveEntry(model, packFile, qsTuning);
      return;
    }
    qsAutoRef.current = { model, packFile };
    if (!downloads[packFile]) startPackDownload(model, packFile);
    document.getElementById(`model-card-${model.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // When the quick-setup pack finishes downloading, activate it with the same
  // params the card suggested. The effect runs in the render that sees the
  // fresh `downloaded` state, so quickSaveEntry closes over current settings.
  // Changing the answers (qsResult) cancels a pending auto-activation — the
  // user moved on.
  useEffect(() => {
    const target = qsAutoRef.current;
    if (!target) return;
    if (qsResult && qsResult.packFile !== target.packFile) {
      qsAutoRef.current = null;
      return;
    }
    if (!qsTuning || !downloaded.has(target.packFile)) return;
    qsAutoRef.current = null;
    void quickSaveEntry(target.model, target.packFile, qsTuning);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [downloaded, qsResult, qsTuning]);

  const qsWarningText = (w: QsWarning) => {
    if (w.code === 'contextCapped') return t('tuning.warn.contextCapped', fmtCtxK(w.requested), fmtCtxK(w.capped));
    const gb = (w.packMiB / 1024).toFixed(1);
    if (w.code === 'packTooBig') return t('tuning.warn.packTooBig', gb);
    if (w.code === 'ramSpill') return t('tuning.warn.ramSpill', gb);
    return t('tuning.warn.vramTight', gb);
  };

  /** View model of the quick-setup pick — same phase logic as presetView, so
   *  the card's button/progress states behave exactly like a preset card. */
  const qsView = (() => {
    if (!qsResult) return null;
    const model = catalog?.find((m) => m.id === qsResult.modelId) ?? null;
    if (!model) return null;
    const packs = model.packsLive ?? model.packs;
    const pack = packs.find((p) => p.file === qsResult.packFile);
    const dl = downloads[qsResult.packFile];
    const phase: 'ready' | 'downloading' | 'downloaded' | 'idle' = activated.has(qsResult.packFile)
      ? 'ready'
      : dl && !dl.error
        ? 'downloading'
        : downloaded.has(qsResult.packFile)
          ? 'downloaded'
          : 'idle';
    return { model, packFile: qsResult.packFile, pack, dl, phase };
  })();

  // --- scenario presets -----------------------------------------------------

  /** Preset click while the pack is missing: select the preset's pack on the
   *  model card (so the existing progress UI shows there) and start the
   *  download through the existing downloadModel flow, then scroll to the
   *  card. Mirrors startDownload, but with an explicit pack file. */
  const startPresetDownload = (model: CatalogModel, packFile: string) => {
    setSelectedPack((prev) => ({ ...prev, [model.id]: packFile }));
    startPackDownload(model, packFile);
    document.getElementById(`model-card-${model.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /** Preset click while the pack is downloaded but not activated: activate
   *  through the existing activatedModels mechanism (settings.saveSettings)
   *  with the same defaults the enable modal offers (int8 KV, 8K context);
   *  a vision-centric preset enables dynamic vision when the model supports
   *  it. FFmpeg is fetched when vision turns on, exactly like doActivate. */
  const activatePreset = async (preset: ScenarioPreset, model: CatalogModel, packFile: string) => {
    const vision: 'off' | 'dynamic' = preset.vision === 'dynamic' && model.vision ? 'dynamic' : 'off';
    // record the fetched file's content identity (see doActivate)
    const pack = (model.packsLive ?? model.packs).find((p) => p.file === packFile);
    await persistActivation({
      alias: aliasFor(model.id),
      file: packFile,
      repo: model.repo,
      kv: 'int8',
      maxContext: 8192,
      vision,
      sourceOid: pack?.oid,
      sourceSize: pack && pack.size > 0 ? pack.size : undefined,
    });
  };

  /** Resolve one preset against the loaded catalog + machine state. Catalog
   *  drift (model renamed/removed) or a manual-only model disables the card
   *  with an explanatory note; the pack comes from the preset's preference
   *  (best-pack heuristic or 'smallest', with a recommended-pack fallback). */
  const presetView = (preset: ScenarioPreset): PresetView => {
    const model = catalog?.find((m) => m.id === preset.modelId) ?? null;
    if (!model) return { kind: 'missing', preset };
    const packs = model.packsLive ?? model.packs;
    if (!model.repo || packs.length === 0) return { kind: 'noPacks', preset };
    const packFile = pickPresetPack({ packs, moe: model.moe }, machine, preset.packPref);
    if (!packFile) return { kind: 'noPacks', preset };
    const dl = downloads[packFile];
    const state: 'idle' | 'downloading' | 'downloaded' | 'ready' = activated.has(packFile)
      ? 'ready'
      : dl && !dl.error
        ? 'downloading'
        : downloaded.has(packFile)
          ? 'downloaded'
          : 'idle';
    return { kind: 'action', preset, model, packFile, phase: state, dl };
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

      <section className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 4px' }}>{t('quickpick.title')}</h3>
        <p className="muted" style={{ fontSize: 13, margin: '0 0 10px' }}>
          {t('quickpick.sub')}
        </p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          {(['chat', 'coding', 'vision', 'batch'] as const).map((uc) => (
            <button
              key={uc}
              className={`btn small${qsUseCase === uc ? ' primary' : ''}`}
              onClick={() => changeQsUseCase(uc)}
            >
              {t(`tuning.useCase.${uc}`)}
            </button>
          ))}
          <span className="spacer" />
          {(['speed', 'balance', 'quality'] as const).map((p) => (
            <button
              key={p}
              className={`btn small${qsPriority === p ? ' primary' : ''}`}
              onClick={() => changeQsPriority(p)}
            >
              {t(`tuning.priority.${p}`)}
            </button>
          ))}
        </div>

        {!qsSearched && (
          <>
            <button
              className="btn primary"
              disabled={!gpuFit?.ok}
              onClick={() => void runQuickPick(qsUseCase, qsPriority)}
            >
              {t('quickpick.run')}
            </button>
            {!gpuFit?.ok && (
              <div className="badge yellow" style={{ marginTop: 10 }}>
                {t('quickpick.noGpu')}
              </div>
            )}
          </>
        )}

        {qsSearched && !qsView && <div className="badge yellow">{t('quickpick.noPick')}</div>}

        {qsView && (
          <div>
            <div style={{ fontSize: 14.5, marginBottom: 4 }}>
              <b>{qsView.model.name}</b>
              <span className="muted" style={{ marginLeft: 8 }}>
                {qsView.packFile} · {fmtBytes(qsView.pack && qsView.pack.size > 0 ? qsView.pack.size : 0)}
              </span>
            </div>
            {qsResult && (
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                <span className="badge green">
                  {qsResult.tier === 'fits'
                    ? t('quickpick.tierFits')
                    : qsResult.tier === 'part'
                      ? t('quickpick.tierPart')
                      : t('quickpick.tierSsd')}
                </span>
                <span className="muted" style={{ fontSize: 12 }}>
                  {fitBreakdown(qsResult)}
                </span>
              </div>
            )}
            {qsTuning && (
              <div className="muted" style={{ fontSize: 13, lineHeight: 1.7, marginBottom: 8 }}>
                <div>
                  {t('models.kvLabel')}: {qsTuning.kv} · {t('models.ctxLabel')}: {fmtCtxK(qsTuning.maxContext)} ·{' '}
                  {t('models.visionLabel')}: {qsTuning.vision}
                </div>
                {qsTuning.maxRunning !== settings.maxRunning && (
                  <div>{t('tuning.maxRunning', settings.maxRunning, qsTuning.maxRunning)}</div>
                )}
              </div>
            )}
            {qsTuning?.warnings.map((w, wi) => (
              <div key={wi} className="badge yellow" style={{ marginBottom: 6 }}>
                {qsWarningText(w)}
              </div>
            ))}
            {qsView.phase === 'ready' && <span className="badge green">✓ {t('quickpick.ready')}</span>}
            {qsView.phase === 'downloading' && qsView.dl && (
              <div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {t('quickpick.downloading')}
                  {qsView.dl.total > 0
                    ? ` — ${fmtBytes(qsView.dl.received)} / ${fmtBytes(qsView.dl.total)}`
                    : ''}
                </div>
                <ProgressBar received={qsView.dl.received} total={qsView.dl.total} />
              </div>
            )}
            {(qsView.phase === 'downloaded' || qsView.phase === 'idle') && (
              <button className="btn primary small" onClick={() => applyQuickSetup(qsView.model, qsView.packFile)}>
                {qsView.phase === 'downloaded' ? t('quickpick.activate') : t('quickpick.apply')}
              </button>
            )}
          </div>
        )}
      </section>

      <section style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: 17, fontWeight: 650, letterSpacing: '-0.015em', margin: '0 0 2px' }}>
          {t('presets.title')}
        </h2>
        <p className="muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
          {t('presets.sub')}
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 12 }}>
          {SCENARIO_PRESETS.map((preset) => {
            const view = presetView(preset);
            const note =
              view.kind === 'missing' ? t('presets.modelMissing') : view.kind === 'noPacks' ? t('presets.noPacks') : '';
            return (
              <div className="card" key={preset.id} style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <h3>{t(view.preset.nameKey)}</h3>
                <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.45 }}>
                  {t(view.preset.descKey)}
                </div>
                {view.kind === 'action' && (
                  <div className="muted" style={{ fontSize: 12 }}>
                    → {view.model.name}
                  </div>
                )}
                {note && (
                  <div className="muted" style={{ fontSize: 12, lineHeight: 1.45 }}>
                    ⚠ {note}
                  </div>
                )}
                <div style={{ marginTop: 'auto' }}>
                  {view.kind === 'action' && view.phase === 'ready' && (
                    <span className="badge green">✓ {t('presets.ready')}</span>
                  )}
                  {view.kind === 'action' && view.phase === 'downloading' && view.dl && (
                    <div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {t('presets.downloading')}
                        {view.dl.total > 0 ? ` — ${fmtBytes(view.dl.received)} / ${fmtBytes(view.dl.total)}` : ''}
                      </div>
                      <ProgressBar received={view.dl.received} total={view.dl.total} />
                    </div>
                  )}
                  {view.kind !== 'action' && (
                    <button className="btn small" disabled>
                      {t('presets.download')}
                    </button>
                  )}
                  {view.kind === 'action' && view.phase === 'downloaded' && (
                    <button
                      className="btn primary small"
                      onClick={() => activatePreset(view.preset, view.model, view.packFile)}
                    >
                      {t('presets.activate')}
                    </button>
                  )}
                  {view.kind === 'action' && view.phase === 'idle' && (
                    <button className="btn primary small" onClick={() => startPresetDownload(view.model, view.packFile)}>
                      {t('presets.download')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="model-grid">
        {catalog.map((m) => {
          const packs = m.packsLive ?? m.packs;
          const selFile = selectedPack[m.id];
          const isDownloaded = selFile ? downloaded.has(selFile) : false;
          const dl = selFile ? downloads[selFile] : undefined;
          const act = selFile ? activated.get(selFile) : undefined;
          // the single pack to badge "Best for your machine" — ranked by the
          // shared heuristic in src/presets.ts; null without gpuFit data or
          // when nothing fits (no badge, page renders as before)
          const bestFile = bestPackFile(packs, machine, m.moe);

          return (
            <div className="model-card" key={m.id} id={`model-card-${m.id}`}>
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
                      // amber "update available" badge + re-download button:
                      // only for an ACTIVATED pack the update check flagged
                      const rowAct = activated.get(p.file);
                      const isUpdated = !!rowAct && updatedFiles.has(p.file);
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
                          {bestFile === p.file && (
                            <span
                              className="badge"
                              style={{
                                background: 'var(--accent)',
                                borderColor: 'var(--accent)',
                                color: '#160a04',
                                fontWeight: 600,
                              }}
                            >
                              {t('models.bestForMachine')}
                            </span>
                          )}
                          {downloaded.has(p.file) && <span className="badge green">{t('models.downloaded')}</span>}
                          {p.recommended && !downloaded.has(p.file) && (
                            <span className="badge blue">{t('models.recommended')}</span>
                          )}
                          {isUpdated && (
                            <span className="badge yellow" title={t('models.updateHint')}>
                              ⬆ {t('models.updateAvailable')}
                            </span>
                          )}
                          {isUpdated && (
                            <button className="btn small" onClick={() => startRedownload(m, p.file)}>
                              {t('models.redownload')}
                            </button>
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
                      <ProgressBar received={dl.received} total={dl.total} />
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
              <select className="select" value={kvDraft} onChange={(e) => setKvDraft(e.target.value as KvMode)}>
                {kvModalKnown ? (
                  kvModal.supported.map((f) => (
                    <option key={f} value={f}>
                      {f}
                      {f === kvModal.default
                        ? ` (${t('models.kvDefault')})`
                        : kvModal.experimental?.includes(f)
                          ? ` (${t('models.kvExperimental')})`
                          : ''}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="int8">{t('models.kvInt8')}</option>
                    <option value="fp8">{t('models.kvFp8')}</option>
                    <option value="fp16">{t('models.kvFp16')}</option>
                  </>
                )}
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
