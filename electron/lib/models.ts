import { ipcMain, Notification, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { CATALOG, type CatalogModel, type CatalogPack } from './catalog';
import { loadSettings } from './store';
import { downloadFile, AbortError } from './http';
import { emit } from './emit';
import { tMain } from './i18n';

interface ActiveDownload {
  id: string;
  repo: string;
  file: string;
  dest: string;
  abort: AbortController;
}

const active = new Map<string, ActiveDownload>();

async function fetchRepoPacks(repo: string): Promise<CatalogPack[]> {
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
  const files: { file: string; size: number }[] = [];
  for (const entry of siblings) {
    if (entry === null || typeof entry !== 'object') continue;
    const s = entry as { rfilename?: unknown; size?: unknown };
    if (typeof s.rfilename !== 'string' || !s.rfilename.endsWith('.basalt')) continue;
    files.push({ file: s.rfilename, size: typeof s.size === 'number' ? s.size : -1 });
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
    const out: (CatalogModel & { packsLive?: CatalogPack[] })[] = [];
    for (const m of CATALOG) {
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
