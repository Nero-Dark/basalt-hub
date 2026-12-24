import { ipcMain } from 'electron';
import { tMain } from './i18n';

// how much text one attachment may contribute to a message (~30k chars ≈ 7k tokens)
const MAX_CHARS = 30_000;
const MAX_PDF_PAGES = 300;

interface PdfPageLike {
  getTextContent(): Promise<{ items: { str?: string }[] }>;
  cleanup(): void;
}
interface PdfDocLike {
  numPages: number;
  getPage(n: number): Promise<PdfPageLike>;
  destroy(): Promise<void>;
}
interface PdfjsLike {
  getDocument(src: Record<string, unknown>): { promise: Promise<PdfDocLike>; destroy(): Promise<void> };
}

let pdfjsPromise: Promise<PdfjsLike> | null = null;

/**
 * pdfjs-dist ships ESM only; the legacy build runs headless in Node — no
 * worker process and no canvas, text extraction alone does not need either.
 *
 * Two traps this function walks around:
 * 1. tsc compiles the dynamic imports below into require(), which resolves
 *    inside asar archives; a native ESM import() of asar paths is not safe
 *    in the packaged app.
 * 2. pdfjs would otherwise dynamic-import its worker file at first use
 *    (the same unsafe path). Preloading the worker handler onto globalThis
 *    makes pdfjs pick it up and skip the workerSrc import entirely.
 */
function loadPdfjs(): Promise<PdfjsLike> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      // @ts-ignore — ESM-only package, no CommonJS types for these entries
      const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as PdfjsLike;
      // @ts-ignore
      const worker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
      (globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

function looksLikePdf(bytes: Uint8Array): boolean {
  // %PDF header
  return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

interface PdfTextItem {
  str?: string;
  width?: number;
  transform?: number[];
  hasEOL?: boolean;
}

/**
 * Reassemble text-run items into readable text: line breaks where pdf.js marks
 * end-of-line, and a space when items on the same line have a real horizontal
 * gap (Word/LaTeX PDFs split words into positioned runs without space chars).
 */
function itemsToText(items: PdfTextItem[]): string {
  let text = '';
  let prevEnd = -1;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const t = it.transform;
    if (t && prevEnd >= 0 && !it.hasEOL) {
      const gap = t[4] - prevEnd;
      if (gap > 1 && !text.endsWith(' ') && !it.str.startsWith(' ')) text += ' ';
    }
    text += it.str;
    if (t) prevEnd = t[4] + (it.width ?? 0);
    if (it.hasEOL) {
      text += '\n';
      prevEnd = -1;
    }
  }
  return text;
}

async function extractPdfText(bytes: Uint8Array): Promise<{ text: string; truncated: boolean }> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: bytes, verbosity: 0, isEvalSupported: false });
  const doc = await task.promise;
  let text = '';
  let truncated = false;
  const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
  if (doc.numPages > MAX_PDF_PAGES) truncated = true;
  try {
    for (let p = 1; p <= pages; p++) {
      const page = await doc.getPage(p);
      const tc = (await page.getTextContent()) as { items: PdfTextItem[] };
      text += itemsToText(tc.items) + '\n\n';
      page.cleanup();
      // a runaway document should not freeze the main process for minutes
      if (text.length > MAX_CHARS * 2) {
        truncated = true;
        break;
      }
    }
  } finally {
    // v6 dropped PDFDocumentProxy.destroy — the loading task owns teardown now
    await task.destroy();
  }
  if (text.length > MAX_CHARS) {
    text = text.slice(0, MAX_CHARS);
    truncated = true;
  }
  return { text, truncated };
}

/** Machine-readable failure code, so callers that localize themselves (the
 *  documents indexer) can map the reason to their own i18n instead of
 *  receiving an already-translated string. */
export type FileExtractCode = 'pdfNoText' | 'binary' | 'empty' | 'pdfError' | 'readError';

export interface FileExtractResult {
  ok: boolean;
  text?: string;
  truncated?: boolean;
  /** localized message — only meaningful when ok is false */
  error?: string;
  code?: FileExtractCode;
}

/**
 * Extract readable text from one file's bytes: PDFs go through pdfjs (headless
 * legacy build), everything else is decoded as UTF-8. Shared by the chat
 * attachment flow ('files:read') and the documents indexer.
 */
export async function extractFileText(name: string, bytes: Uint8Array): Promise<FileExtractResult> {
  const isPdf = looksLikePdf(bytes) || name.toLowerCase().endsWith('.pdf');
  try {
    if (isPdf) {
      const r = await extractPdfText(bytes);
      if (!r.text.trim()) return { ok: false, error: tMain('files.pdfNoText'), code: 'pdfNoText' };
      return { ok: true, text: r.text, truncated: r.truncated };
    }
    let text = new TextDecoder('utf-8').decode(bytes);
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // strip BOM
    if (text.includes('\u0000')) return { ok: false, error: tMain('files.binary'), code: 'binary' };
    if (!text.trim()) return { ok: false, error: tMain('files.empty'), code: 'empty' };
    let truncated = false;
    if (text.length > MAX_CHARS) {
      text = text.slice(0, MAX_CHARS);
      truncated = true;
    }
    return { ok: true, text, truncated };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: isPdf ? tMain('files.pdfError', msg) : tMain('files.readError', msg),
      code: isPdf ? 'pdfError' : 'readError',
    };
  }
}

export function registerFilesIpc() {
  ipcMain.handle('files:read', async (_e, req: { name: string; bytes: ArrayBuffer }) =>
    extractFileText(req.name, new Uint8Array(req.bytes)),
  );
}
