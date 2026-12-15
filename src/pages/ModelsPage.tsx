import { useEffect, useMemo, useState } from 'react';
import type { Settings } from '../App';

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
  vision: boolean;
  video: boolean;
  moe: boolean;
  description: string;
  packs: Pack[];
  packsLive?: Pack[];
  manualNote?: string;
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

function fmtEta(received: number, total: number, speed: number): string {
  if (total <= 0 || speed <= 0) return '';
  const left = (total - received) / speed;
  if (left < 60) return `осталось ~${Math.round(left)} с`;
  if (left < 3600) return `осталось ~${Math.round(left / 60)} мин`;
  return `осталось ~${(left / 3600).toFixed(1)} ч`;
}

export default function ModelsPage({
  settings,
  onSettingsChanged,
  goSetup,
}: {
  settings: Settings;
  onSettingsChanged: () => void;
  goSetup: () => void;
}) {
  const [catalog, setCatalog] = useState<CatalogModel[] | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [selectedPack, setSelectedPack] = useState<Record<string, string>>({});
  const [downloads, setDownloads] = useState<Record<string, DownloadState>>({});
  const [downloaded, setDownloaded] = useState<Set<string>>(new Set());
  const [activateFor, setActivateFor] = useState<CatalogModel | null>(null);
  const [aliasDraft, setAliasDraft] = useState('');
  const [kvDraft, setKvDraft] = useState<'int8' | 'fp16'>('int8');
  const [ctxDraft, setCtxDraft] = useState(8192);
  const [formError, setFormError] = useState('');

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

  const startDownload = (m: CatalogModel) => {
    const file = selectedPack[m.id];
    if (!file || !m.repo) return;
    window.basalt.downloadModel({ repo: m.repo, file }).catch((e) => {
      setDownloads((prev) => ({ ...prev, [file]: { received: 0, total: 0, speed: 0, error: String(e) } }));
    });
  };

  const openActivate = (m: CatalogModel) => {
    const file = selectedPack[m.id];
    setActivateFor(m);
    setFormError('');
    setAliasDraft(m.id.replace(/[^a-z0-9-]/gi, '').slice(0, 16) || 'model');
    setKvDraft('int8');
    setCtxDraft(8192);
    void file;
  };

  const doActivate = async () => {
    if (!activateFor) return;
    const file = selectedPack[activateFor.id];
    if (!aliasDraft.trim()) {
      setFormError('Введите имя (алиас) модели');
      return;
    }
    const next = settings.activatedModels.filter((m) => m.file !== file);
    next.push({ alias: aliasDraft.trim(), file, repo: activateFor.repo, kv: kvDraft, maxContext: ctxDraft });
    await window.basalt.saveSettings({ activatedModels: next });
    onSettingsChanged();
    setActivateFor(null);
  };

  const deactivate = async (file: string) => {
    const next = settings.activatedModels.filter((m) => m.file !== file);
    await window.basalt.saveSettings({ activatedModels: next });
    onSettingsChanged();
  };

  const removeFile = async (file: string) => {
    if (!confirm(`Удалить файл ${file} с диска?`)) return;
    await window.basalt.deleteModel({ path: `${settings.modelsDir}/${file}` });
    deactivate(file);
    refreshDownloaded();
  };

  if (catalogError) {
    return (
      <div>
        <h1 className="page-title">Модели</h1>
        <div className="card">
          <div className="badge red">Не удалось загрузить каталог</div>
          <p className="muted">{catalogError}. Проверьте подключение к интернету и обновите страницу.</p>
        </div>
      </div>
    );
  }

  if (!catalog) {
    return (
      <div>
        <h1 className="page-title">Модели</h1>
        <p className="muted">Загружаю каталог с Hugging Face…</p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="page-title">Модели</h1>
      <p className="page-sub">
        Выберите модель и упаковку, скачайте и включите в сервер. MoE-модели могут работать и с нехваткой VRAM —
        лишние эксперты уходят в оперативную память.
      </p>

      <div className="model-grid">
        {catalog.map((m) => {
          const packs = m.packsLive ?? m.packs;
          const selFile = selectedPack[m.id];
          const isDownloaded = selFile ? downloaded.has(selFile) : false;
          const dl = selFile ? downloads[selFile] : undefined;
          const act = selFile ? activated.get(selFile) : undefined;
          const anyDownloaded = m.packs.some((p) => downloaded.has(p.file));

          return (
            <div className="model-card" key={m.id}>
              <div className="row">
                <h3>{m.name}</h3>
                <span className="spacer" />
                {act && <span className="badge green">в сервере: {act.alias}</span>}
              </div>
              <div className="row" style={{ gap: 6 }}>
                <span className="badge blue">контекст {m.context}</span>
                {m.vision && <span className="badge">🖼 картинки</span>}
                {m.video && <span className="badge">🎬 видео</span>}
                {m.moe && <span className="badge">MoE</span>}
                <span className="spacer" />
                <a href={m.hfUrl} onClick={(e) => { e.preventDefault(); window.basalt.openExternal(m.hfUrl); }} className="muted" style={{ fontSize: 12 }}>
                  Hugging Face ↗
                </a>
              </div>
              <div className="model-desc">{m.description}</div>

              {m.manualNote ? (
                <div className="badge yellow">⚠ {m.manualNote}</div>
              ) : (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {packs.map((p) => (
                      <label className={`pack-row ${selFile === p.file ? 'selected' : ''}`} key={p.file}>
                        <input
                          type="radio"
                          name={`pack-${m.id}`}
                          checked={selFile === p.file}
                          onChange={() => setSelectedPack((prev) => ({ ...prev, [m.id]: p.file }))}
                        />
                        <span style={{ flex: 1 }}>{p.file}</span>
                        <span className="muted">{p.label ?? fmtBytes(p.size)}</span>
                        {downloaded.has(p.file) && <span className="badge green">скачана</span>}
                        {p.recommended && !downloaded.has(p.file) && <span className="badge blue">рекомендуем</span>}
                      </label>
                    ))}
                  </div>

                  {dl && !dl.error && (
                    <div>
                      <div className="row" style={{ fontSize: 13 }}>
                        <span>{fmtBytes(dl.received)}{dl.total > 0 ? ` / ${fmtBytes(dl.total)}` : ''}</span>
                        <span className="spacer" />
                        {fmtSpeed(dl.speed)} {fmtEta(dl.received, dl.total, dl.speed)}
                      </div>
                      <div className="progress">
                        <div
                          className="progress-fill"
                          style={{ width: dl.total > 0 ? `${Math.round((dl.received / dl.total) * 100)}%` : '30%' }}
                        />
                      </div>
                      <button className="btn small danger" onClick={() => window.basalt.cancelDownload(selFile)}>
                        Отменить
                      </button>
                    </div>
                  )}

                  {dl?.error && (
                    <div className="badge red">
                      Ошибка скачивания: {dl.error === 'cancelled' ? 'отменено' : dl.error}
                    </div>
                  )}

                  <div className="row">
                    {!isDownloaded && !dl && (
                      <button className="btn primary small" onClick={() => startDownload(m)}>
                        ⬇ Скачать ({fmtBytes(packs.find((p) => p.file === selFile)?.size ?? -1)})
                      </button>
                    )}
                    {isDownloaded && !act && (
                      <button className="btn primary small" onClick={() => openActivate(m)}>
                        ▶ Включить в сервер
                      </button>
                    )}
                    {isDownloaded && act && (
                      <button className="btn small danger" onClick={() => deactivate(act.file)}>
                        Выключить из сервера
                      </button>
                    )}
                    {isDownloaded && (
                      <button className="btn small danger" onClick={() => removeFile(selFile)}>
                        🗑 Удалить файл
                      </button>
                    )}
                    {!anyDownloaded && m.repo === '' && null}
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
            <h3>Включить {activateFor.name} в сервер</h3>
            <div className="field">
              <label>Имя модели (алиас) — по нему она будет видна в чате</label>
              <input className="input" value={aliasDraft} onChange={(e) => setAliasDraft(e.target.value)} />
            </div>
            <div className="field">
              <label>KV-кэш (сжатие контекста)</label>
              <select className="select" value={kvDraft} onChange={(e) => setKvDraft(e.target.value as 'int8' | 'fp16')}>
                <option value="int8">int8 — экономит память (рекомендуется)</option>
                <option value="fp16">fp16 — максимальное качество</option>
              </select>
            </div>
            <div className="field">
              <label>Максимальный контекст (токенов)</label>
              <select className="select" value={ctxDraft} onChange={(e) => setCtxDraft(parseInt(e.target.value, 10))}>
                <option value={8192}>8 192 — мало памяти</option>
                <option value={16384}>16 384</option>
                <option value={32768}>32 768</option>
                <option value={65536}>65 536</option>
                <option value={131072}>131 072</option>
                <option value={262144}>262 144 — много памяти</option>
              </select>
            </div>
            {formError && <div className="badge red">{formError}</div>}
            <div className="row" style={{ marginTop: 12 }}>
              <span className="spacer" />
              <button className="btn" onClick={() => setActivateFor(null)}>
                Отмена
              </button>
              <button className="btn primary" onClick={doActivate}>
                Включить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
