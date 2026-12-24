/**
 * "Chat with your documents" — phase 1 (main-process half).
 *
 * Indexes a user-picked folder of text documents into chunks (pure logic in
 * ./documents-search), persists the index next to conversations.json, and
 * answers keyword searches. No embeddings, no network, no new dependencies:
 * everything runs locally on plain TypeScript.
 *
 * Text extraction is shared with the chat attachment flow via
 * ./files extractFileText (.pdf through the headless pdfjs legacy build,
 * .txt/.md as UTF-8). The renderer picks the folder with the existing
 * 'app:pick-folder' dialog, so this module never touches electron's dialog API.
 */
import { ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { getDataDir } from './store';
import { extractFileText, type FileExtractCode } from './files';
import { chunkText, searchChunks, type DocChunk, type DocHit } from './documents-search';

// --------------------------------------------------------------------------
// index shape + persistence
// --------------------------------------------------------------------------

export interface DocsIndex {
  /** absolute path of the indexed folder */
  folder: string;
  /** epoch ms of the last successful index run */
  indexedAt: number;
  /** number of source files that produced chunks */
  files: number;
  chunks: DocChunk[];
}

/** Summary handed to the renderer (the chunk array stays in the main process). */
export interface DocsIndexStatus {
  folder: string;
  indexedAt: number;
  files: number;
  chunkCount: number;
}

/** Why one file produced no chunks. Codes, not strings: the renderer maps
 *  them to its own i18n (same languages as everything user-visible). */
export type DocsSkipCode = FileExtractCode | 'limit';

export interface DocsSkip {
  file: string;
  code: DocsSkipCode;
}

export interface DocsIndexResult {
  ok: boolean;
  /** 'indexFailed' — the folder could not be walked at all (permissions etc.) */
  error?: 'indexFailed';
  folder?: string;
  files?: number;
  chunkCount?: number;
  skipped?: DocsSkip[];
  /** the folder held more indexable files than the cap; only the first
   *  MAX_FILES (sorted) were indexed */
  limited?: boolean;
}

// --------------------------------------------------------------------------
// constants + pure helpers
// --------------------------------------------------------------------------

/** Document types phase 1 can read. Everything else is skipped silently
 *  (not even reported) — the folder is the user's, the list is ours. */
const INDEXABLE_EXTS = new Set(['.txt', '.md', '.markdown', '.pdf']);

/** Hard cap so one huge folder cannot produce an unbounded index. */
const MAX_FILES = 500;

/** Directories never descended into, even when they hold indexable files. */
const SKIP_DIRS = new Set(['node_modules', '.git', '__pycache__', 'venv', '.venv', 'dist', 'build']);

/** Case-insensitive extension check; the only pure decision of the walk.
 *  Dotfiles are never indexable (".txt" is a hidden file with no extension,
 *  matching the hidden-directory skip in the walk). */
export function isIndexableFileName(name: string): boolean {
  if (name.startsWith('.')) return false;
  const dot = name.lastIndexOf('.');
  if (dot < 0) return false;
  return INDEXABLE_EXTS.has(name.slice(dot).toLowerCase());
}

function indexFile(): string {
  return path.join(getDataDir(), 'docs-index.json');
}

function loadIndex(): DocsIndex | null {
  try {
    const data = JSON.parse(fs.readFileSync(indexFile(), 'utf8'));
    if (data && typeof data.folder === 'string' && Array.isArray(data.chunks)) return data as DocsIndex;
    return null;
  } catch {
    return null;
  }
}

function saveIndex(idx: DocsIndex) {
  fs.mkdirSync(path.dirname(indexFile()), { recursive: true });
  fs.writeFileSync(indexFile(), JSON.stringify(idx), 'utf8');
}

/** Relative path with slash separators on every OS — the stable identity of
 *  a chunk's source file inside the index. */
function relFile(folder: string, abs: string): string {
  return path.relative(folder, abs).split(path.sep).join('/');
}

/** Deterministic recursive file list: sorted dirs, sorted files, hidden and
 *  known-noise directories skipped. Pure fs walking, no side effects. */
function walkFiles(folder: string): string[] {
  const out: string[] = [];
  const visit = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return; // unreadable subdirectory — skip it, never fail the whole run
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!e.name.startsWith('.') && !SKIP_DIRS.has(e.name)) visit(abs);
      } else if (e.isFile() && isIndexableFileName(e.name)) {
        out.push(abs);
      }
    }
  };
  visit(folder);
  return out;
}

// --------------------------------------------------------------------------
// IPC
// --------------------------------------------------------------------------

export function registerDocumentsIpc() {
  /** Index a folder: walk → extract → chunk → persist. Returns a summary;
   *  the chunks themselves never leave the main process. */
  ipcMain.handle('docs:indexFolder', async (_e, req: { folder: string }): Promise<DocsIndexResult> => {
    const folder = req?.folder;
    if (!folder) return { ok: false, error: 'indexFailed' };
    // a missing or non-directory path is a hard failure, distinct from
    // "folder walked fine but held no readable documents"
    try {
      if (!fs.statSync(folder).isDirectory()) return { ok: false, error: 'indexFailed' };
    } catch {
      return { ok: false, error: 'indexFailed' };
    }
    let files: string[];
    try {
      files = walkFiles(folder);
    } catch {
      return { ok: false, error: 'indexFailed' };
    }
    const limited = files.length > MAX_FILES;
    if (limited) files = files.slice(0, MAX_FILES);

    const chunks: DocChunk[] = [];
    const skipped: DocsSkip[] = [];
    let indexedFiles = 0;
    for (const abs of files) {
      const file = relFile(folder, abs);
      try {
        const bytes = new Uint8Array(fs.readFileSync(abs));
        const r = await extractFileText(file, bytes);
        if (!r.ok || !r.text || !r.text.trim()) {
          skipped.push({ file, code: r.code ?? 'readError' });
          continue;
        }
        const pieces = chunkText(r.text);
        pieces.forEach((text, index) => chunks.push({ file, index, text }));
        indexedFiles++;
      } catch {
        skipped.push({ file, code: 'readError' });
      }
    }

    const idx: DocsIndex = { folder, indexedAt: Date.now(), files: indexedFiles, chunks };
    if (indexedFiles > 0) saveIndex(idx);
    else {
      // nothing readable: drop any stale index so status/search stay honest
      try {
        fs.rmSync(indexFile(), { force: true });
      } catch {
        /* best effort */
      }
    }
    return {
      ok: indexedFiles > 0,
      folder,
      files: indexedFiles,
      chunkCount: chunks.length,
      skipped,
      limited,
    };
  });

  /** Summary of the current index, or null when nothing is indexed. */
  ipcMain.handle('docs:status', (): DocsIndexStatus | null => {
    const idx = loadIndex();
    if (!idx) return null;
    return { folder: idx.folder, indexedAt: idx.indexedAt, files: idx.files, chunkCount: idx.chunks.length };
  });

  /** Keyword search over the persisted index. No index → no hits. */
  ipcMain.handle('docs:search', (_e, req: { query: string; topK?: number }): DocHit[] => {
    const idx = loadIndex();
    if (!idx || !req?.query) return [];
    return searchChunks(req.query, idx.chunks, req.topK ?? 5);
  });

  /** Drop the index (the folder itself is untouched). */
  ipcMain.handle('docs:clear', () => {
    try {
      fs.rmSync(indexFile(), { force: true });
      return true;
    } catch {
      return false;
    }
  });
}