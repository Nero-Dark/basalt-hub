import { ipcMain, Notification, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { CATALOG, type CatalogModel, type CatalogPack } from './catalog';
import { buildAutoModels, fetchUpstreamModels } from './catalog-sync';
import { loadSettings, saveSettings, type ActivatedModel } from './store';
import { downloadFile, AbortError } from './http';
import { emit } from './emit';
import { tMain } from './i18n';
import { signalFromSibling, comparePackUpdate } from './model-updates';

interface ActiveDownload {
  id: string;
  repo: string;
  file: string;
  dest: string;
  abort: AbortController;
}

const active = new Map<string, ActiveDownload>();

/** A live pack as reported by the HF API — the curated CatalogPack plus the
 *  content identity used by the update checker (`models:checkUpdates`). */
export interface LivePack extends CatalogPack {
  /** sha256 of the file content (lfs.sha256), falling back to the git
   *  blobId; undefined when the API exposes neither. */
  oid?: string;
}

/** Result of one `models:checkUpdates` run, per activated model. */
export interface ModelUpdateInfo {
  alias: string;
  file: string;
  updated: boolean;
  currentSize?: number;
}

// update-check cache — mirrors the engine update check in engine.ts: results
// live for an hour so page remounts do not hammer the HF API. Invalidated by
// a forced check (force=true, sent after a download completes).
const MODEL_UPDATE_CACHE_MS = 3600_000; // 1 hour
let modelUpdateCache: { results: ModelUpdateInfo[]; checkedAt: number } | null = null;

async function fetchRepoPacks(repo: string): Promise<LivePack[]> {
  const res = await fetch(`https://huggingface.co/api/models/${repo}?blobs=true`, {
    headers: { 'User-Agent': 'basalt-hub' },
  });
  if (!res.ok) throw new Error(`Hugging Face API: HTTP ${res.status}`);
  // unvalidated network JSON: read the known shape defensively
  const data: unknown = await res.json();
  const siblings: unknown[] =
    data !== null && typeof data === 'object' && Array.isArray((data as { siblings?: unknown }).siblings)
      ? ((data as { siblings: unknown[] }).siblings)
      : [];
  const files: LivePack[] = [];
  for (const entry of siblings) {
    if (entry === null || typeof entry !== 'object') continue;
    const s = entry as { rfilename?: unknown };
    if (typeof s.rfilename !== 'string' || !s.rfilename.endsWith('.basalt')) continue;
    // signal parsing (lfs.sha256 / lfs.oid / blobId / size) lives in the pure
    // module so the update checker is unit-testable without electron
    const sig = signalFromSibling(entry);
    files.push(sig.hash !== undefined ? { file: s.rfilename, size: sig.size, oid: sig.hash } : { file: s.rfilename, size: sig.size });
  }
  files.sort((a, b) => a.size - b.size);
  return files;
}

function humanSize(n: number): string {
  if (n < 0) return '—';
  const gb = n / 1e9;
  if (gb >= 100) return `${Math.round(gb)} GB`;
  return `${gb.toFixed(1)} GB`;
}

export function registerModelsIpc(getWin: () => BrowserWindow | null) {
  ipcMain.handle('models:catalog', async (): Promise<(CatalogModel & { packsLive?: CatalogPack[] })[]> => {
    // enrich curated catalog with live HF data (sizes refresh, new packs appear)
    // and append models the upstream docs feed knows but the curated list does not
    const auto = buildAutoModels(await fetchUpstreamModels(), CATALOG);
    const out: (CatalogModel & { packsLive?: CatalogPack[] })[] = [];
    for (const m of [...CATALOG, ...auto]) {
      if (!m.repo) {
        out.push(m);
        continue;
      }
      try {
        const live = await fetchRepoPacks(m.repo);
        const curated = new Map(m.packs.map((p) => [p.file, p]));
        const packsLive = live.map((p) => ({
          ...p,
          label: curated.get(p.file)?.label ?? humanSize(p.size),
          recommended: curated.get(p.file)?.recommended ?? false,
        }));
        out.push({ ...m, packsLive });
      } catch {
        out.push(m); // offline: fall back to curated
      }
    }
    return out;
  });

  ipcMain.handle('models:repo-packs', (_e, repo: string) => fetchRepoPacks(repo));

  // --- model pack update checking ------------------------------------------
  // Compares the signal recorded for each activated model against the current
  // Hugging Face state and offers a re-download when the repo author updated
  // the file. Cached for ~1 hour (MODEL_UPDATE_CACHE_MS, mirrors the engine
  // update check); force=true bypasses the cache — sent after a download
  // completes so the fresh state (and the recording above) is visible.
  ipcMain.handle('models:checkUpdates', async (_e, force?: boolean): Promise<ModelUpdateInfo[]> => {
    if (!force && modelUpdateCache && Date.now() - modelUpdateCache.checkedAt < MODEL_UPDATE_CACHE_MS) {
      return modelUpdateCache.results;
    }
    const s = loadSettings();
    const results: ModelUpdateInfo[] = [];
    // Legacy entries (activated before this feature existed) carry no recorded
    // signal — rather than reporting a false "updated", the current signal is
    // recorded lazily here so future updates ARE detected. Trade-off: an
    // update that landed between the download and this first check is not
    // reported (documented in the ActivatedModel.sourceOid comment).
    let baselined: ActivatedModel[] | null = null;
    for (const m of s.activatedModels) {
      if (!m.repo || !m.file) continue;
      let live: LivePack[];
      try {
        live = await fetchRepoPacks(m.repo);
      } catch {
        continue; // offline or the repo is gone — no verdict for this model
      }
      const current = live.find((p) => p.file === m.file);
      if (!current) continue; // file no longer in the repo — nothing to offer
      const hasRecord =
        (typeof m.sourceOid === 'string' && m.sourceOid !== '') ||
        (typeof m.sourceSize === 'number' && m.sourceSize > 0);
      if (!hasRecord) {
        if (current.oid !== undefined || current.size > 0) {
          if (!baselined) baselined = [...s.activatedModels];
          const idx = baselined.findIndex((e) => e === m);
          if (idx >= 0) {
            baselined[idx] = {
              ...m,
              ...(current.oid !== undefined ? { sourceOid: current.oid } : {}),
              ...(current.size > 0 ? { sourceSize: current.size } : {}),
            };
          }
        }
        continue; // silently skip — no false "updated" reports
      }
      const verdict = comparePackUpdate(m, { hash: current.oid, size: current.size });
      results.push({
        alias: m.alias,
        file: m.file,
        updated: verdict === 'updated',
        currentSize: current.size > 0 ? current.size : undefined,
      });
    }
    if (baselined) saveSettings({ activatedModels: baselined });
    modelUpdateCache = { results, checkedAt: Date.now() };
    const updatedFiles = results.filter((r) => r.updated).map((r) => r.file);
    if (updatedFiles.length > 0) {
      // system notification — mirrors the download notification; wrapped in
      // try/catch because headless Linux has no notification daemon. Fires on
      // fresh checks only (the cached path returns early), so it never spams.
      try {
        new Notification({
          title: tMain('notify.modelUpdateTitle'),
          body: tMain('notify.modelUpdateBody', updatedFiles.join(', ')),
        }).show();
      } catch {
        /* no notification daemon (e.g. headless Linux) */
      }
    }
    return results;
  });

  ipcMain.handle('models:downloaded', () => {
    const s = loadSettings();
    const dir = s.modelsDir;
    const files: { name: string; size: number; partial: boolean; percent: number }[] = [];
    try {
      for (const e of fs.readdirSync(dir)) {
        if (e.endsWith('.basalt')) {
          const st = fs.statSync(path.join(dir, e));
          files.push({ name: e, size: st.size, partial: false, percent: 100 });
        } else if (e.endsWith('.basalt.part')) {
          const name = e.slice(0, -'.part'.length);
          const st = fs.statSync(path.join(dir, e));
          files.push({ name, size: st.size, partial: true, percent: 0 });
        }
      }
    } catch {
      /* dir may not exist */
    }
    return files;
  });

  ipcMain.handle(
    'models:download',
    async (
      _e,
      req: { repo: string; file: string; destDir?: string; size?: number },
    ): Promise<{ id: string }> => {
      const win = getWin();
      const s = loadSettings();
      const destDir = req.destDir || s.modelsDir;
      // containment: the file name comes from the renderer and must not escape
      // the destination folder (same rule models:delete enforces)
      const dest = path.resolve(destDir, req.file);
      if (!dest.startsWith(path.resolve(destDir))) throw new Error(tMain('models.pathOutside'));

      if (active.has(req.file)) throw new Error(tMain('models.alreadyDownloading'));
      if (fs.existsSync(dest)) throw new Error(tMain('models.alreadyDownloaded'));

      // fail early when the disk cannot hold the model — these files are huge
      if (typeof req.size === 'number' && req.size > 0) {
        let spaceError: Error | null = null;
        try {
          fs.mkdirSync(destDir, { recursive: true });
          const st = fs.statfsSync(destDir);
          const free = Number(st.bavail) * Number(st.bsize);
          const margin = 200e6; // headroom for the .part file and the filesystem
          if (free < req.size + margin) {
            spaceError = new Error(
              tMain('models.diskSpaceError', (req.size / 1e9).toFixed(1), (free / 1e9).toFixed(1), destDir),
            );
          }
        } catch {
          // statfs unsupported here — skip the check rather than block the download
        }
        if (spaceError) throw spaceError;
      }

      const url = `https://huggingface.co/${req.repo}/resolve/main/${encodeURIComponent(req.file)}`;
      const abort = new AbortController();
      const id = req.file;
      active.set(id, { id, repo: req.repo, file: req.file, dest, abort });

      // fire and forget; progress via events
      (async () => {
        try {
          let expected = typeof req.size === 'number' && req.size > 0 ? req.size : 0;
          await downloadFile(
            url,
            dest,
            (p) => {
              if (p.total > 0) expected = p.total;
              emit(win, 'download:progress', { id, received: p.received, total: p.total, speed: p.speed });
            },
            abort.signal,
          );
          // integrity check: a truncated transfer would leave a broken multi-GB model
          if (expected > 0) {
            const actual = fs.statSync(dest).size;
            if (actual !== expected) {
              fs.rmSync(dest, { force: true });
              throw new Error(
                tMain('models.sizeMismatch', (actual / 1e6).toFixed(0), (expected / 1e6).toFixed(0)),
              );
            }
          }
          // Record the content identity of the file just fetched so the update
          // checker (models:checkUpdates) can compare against it later. Best
          // effort: offline, or a repo that no longer lists the file, simply
          // leaves the entry as-is. Only record when the current size matches
          // what was just downloaded — if the repo was updated mid-transfer the
          // file on disk is the OLD one and must not be baselined to the new
          // oid (the checker will then flag it and offer a re-download).
          try {
            const live = await fetchRepoPacks(req.repo);
            const cur = live.find((p) => p.file === req.file);
            if (cur && (expected <= 0 || cur.size === expected)) {
              const st = loadSettings();
              let changed = false;
              const nextActivated = st.activatedModels.map((m) => {
                if (m.file !== req.file || (cur.oid === undefined && cur.size <= 0)) return m;
                changed = true;
                return {
                  ...m,
                  ...(cur.oid !== undefined ? { sourceOid: cur.oid } : {}),
                  ...(cur.size > 0 ? { sourceSize: cur.size } : {}),
                };
              });
              if (changed) saveSettings({ activatedModels: nextActivated });
            }
          } catch {
            /* best effort — the download itself succeeded */
          }
          emit(win, 'download:progress', { id, received: -1, total: -1, speed: 0, done: true });
          // system notification — downloads take a long time, users may be away
          try {
            new Notification({
              title: tMain('notify.downloadTitle'),
              body: tMain('notify.downloadBody', req.file),
            }).show();
          } catch {
            /* no notification daemon (e.g. headless Linux) */
          }
        } catch (err) {
          if ((err as Error).name === 'AbortError') {
            emit(win, 'download:progress', { id, received: 0, total: 0, speed: 0, error: 'cancelled' });
          } else {
            emit(win, 'download:progress', { id, received: 0, total: 0, speed: 0, error: (err as Error).message });
          }
        } finally {
          active.delete(id);
        }
      })();

      return { id };
    },
  );

  ipcMain.handle('models:cancel-download', (_e, id: string) => {
    active.get(id)?.abort.abort();
    return true;
  });

  ipcMain.handle('models:delete', (_e, req: { path: string }) => {
    const s = loadSettings();
    const full = path.resolve(req.path);
    if (!full.startsWith(path.resolve(s.modelsDir))) throw new Error(tMain('models.deleteOutside'));
    fs.rmSync(full, { force: true });
    const part = full + '.part';
    if (fs.existsSync(part)) fs.rmSync(part, { force: true });
    return true;
  });
}
