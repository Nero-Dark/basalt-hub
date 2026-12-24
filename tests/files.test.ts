import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ipcMain } from 'electron';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { registerFilesIpc } from '../electron/lib/files';

vi.mock('electron', () => ({
  __esModule: true,
  ipcMain: { handle: vi.fn() },
}));

vi.mock('../electron/lib/store', () => ({
  loadSettings: vi.fn(() => ({ language: 'en' })),
}));

vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  getDocument: vi.fn(),
}));
vi.mock('pdfjs-dist/legacy/build/pdf.worker.mjs', () => ({}));

const im = vi.mocked(ipcMain.handle);
const gm = vi.mocked(getDocument);

function handler(channel: string): (...args: any[]) => any {
  const call = im.mock.calls.find((c) => c[0] === channel);
  if (!call) throw new Error(`no handler registered for ${channel}`);
  return call[1] as (...args: any[]) => any;
}

/** Build the ArrayBuffer payload the renderer sends. */
function bytes(...parts: (string | number[])[]): ArrayBuffer {
  const chunks = parts.map((p) => (typeof p === 'string' ? new TextEncoder().encode(p) : new Uint8Array(p)));
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out.buffer;
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46]; // %PDF

interface FakeItem {
  str?: string;
  width?: number;
  transform?: number[];
  hasEOL?: boolean;
}

/** Program the fake pdfjs: each entry is one page's text items. */
function fakePdf(pages: FakeItem[][]) {
  const doc = {
    numPages: pages.length,
    getPage: vi.fn(async (n: number) => ({
      getTextContent: async () => ({ items: pages[n - 1] ?? [] }),
      cleanup: vi.fn(),
    })),
  };
  gm.mockReturnValue({ promise: Promise.resolve(doc), destroy: vi.fn() } as never);
  return doc;
}

beforeEach(() => {
  im.mockReset();
  gm.mockReset();
  registerFilesIpc();
});

describe('files:read — plain text', () => {
  it('strips a UTF-8 BOM and returns the text', async () => {
    const res = await handler('files:read')({}, { name: 'note.txt', bytes: bytes('\uFEFFhello') });
    expect(res).toEqual({ ok: true, text: 'hello', truncated: false });
  });

  it('detects binary content by a NUL byte', async () => {
    const res = await handler('files:read')({}, { name: 'x.bin', bytes: bytes('a\u0000b') });
    expect(res).toEqual({ ok: false, error: 'This file is not plain text', code: 'binary' });
  });

  it('rejects empty/whitespace-only files', async () => {
    const res = await handler('files:read')({}, { name: 'x.txt', bytes: bytes('   \n ') });
    expect(res).toEqual({ ok: false, error: 'The file is empty', code: 'empty' });
  });

  it('truncates at 30000 chars and flags it', async () => {
    const res = await handler('files:read')({}, { name: 'x.txt', bytes: bytes('x'.repeat(30_001)) });
    expect(res.ok).toBe(true);
    expect(res.text).toHaveLength(30_000);
    expect(res.truncated).toBe(true);
  });

  it('does not truncate at exactly the limit', async () => {
    const res = await handler('files:read')({}, { name: 'x.txt', bytes: bytes('x'.repeat(30_000)) });
    expect(res.truncated).toBe(false);
  });
});

describe('files:read — PDF', () => {
  it('detects PDF by magic bytes even with a non-.pdf name', async () => {
    const doc = fakePdf([[{ str: 'magic' }]]);
    const res = await handler('files:read')({}, { name: 'weird.bin', bytes: bytes(PDF_MAGIC, 'junk') });
    expect(gm).toHaveBeenCalled();
    expect(doc.getPage).toHaveBeenCalledWith(1);
    expect(res.ok).toBe(true);
    expect(res.text).toContain('magic');
  });

  it('inserts a space between runs with a horizontal gap, none without', async () => {
    fakePdf([
      [
        { str: 'Hel', transform: [1, 0, 0, 1, 0, 0], width: 30 }, // ends at x=30
        { str: 'lo', transform: [1, 0, 0, 1, 35, 0], width: 20 }, // gap 5 -> space
        { str: '!', transform: [1, 0, 0, 1, 55, 0], width: 0 }, // gap 0 -> no space
        { str: 'A', transform: [1, 0, 0, 1, 0, 0], width: 10 },
        { str: 'B', transform: [1, 0, 0, 1, 10, 0], width: 10 }, // gap 0 -> no space
        { str: ' C', transform: [1, 0, 0, 1, 20, 0], width: 10 }, // gap>1 but run starts with space
      ],
    ]);
    const res = await handler('files:read')({}, { name: 'doc.pdf', bytes: bytes(PDF_MAGIC, 'x') });
    expect(res.ok).toBe(true);
    expect(res.text).toBe('Hel lo!AB C\n\n');
  });

  it('breaks lines at hasEOL items and resets gap tracking', async () => {
    fakePdf([
      [
        { str: 'first', transform: [1, 0, 0, 1, 0, 0], width: 5, hasEOL: true },
        { str: 'second' }, // prevEnd reset -> no gap space
      ],
    ]);
    const res = await handler('files:read')({}, { name: 'doc.pdf', bytes: bytes(PDF_MAGIC, 'x') });
    expect(res.text).toBe('first\nsecond\n\n');
  });

  it('joins pages with a blank line and skips items without str', async () => {
    fakePdf([
      [{ str: 'p1' }],
      [{ str: 'p2' }],
    ]);
    const res = await handler('files:read')({}, { name: 'doc.pdf', bytes: bytes(PDF_MAGIC, 'x') });
    expect(res.text).toBe('p1\n\np2\n\n');

    fakePdf([[{ str: 'A' }, { width: 5 }, { str: 'B' }]]);
    const res2 = await handler('files:read')({}, { name: 'doc.pdf', bytes: bytes(PDF_MAGIC, 'x') });
    expect(res2.text).toBe('AB\n\n');
  });

  it('a scanned PDF with no text is an error', async () => {
    fakePdf([[{ width: 10 }]]);
    const res = await handler('files:read')({}, { name: 'scan.pdf', bytes: bytes(PDF_MAGIC, 'x') });
    expect(res).toEqual({
      ok: false,
      error: 'No text found in this PDF — it looks like a scanned image',
      code: 'pdfNoText',
    });
  });

  it('reads at most 300 pages and flags truncation', async () => {
    const pages: FakeItem[][] = Array.from({ length: 400 }, () => [{ str: 'x' }]);
    const doc = fakePdf(pages);
    const res = await handler('files:read')({}, { name: 'big.pdf', bytes: bytes(PDF_MAGIC, 'x') });
    expect(doc.getPage).toHaveBeenCalledTimes(300);
    expect(res.truncated).toBe(true);
    expect(res.text.match(/x/g)).toHaveLength(300);
  });

  it('a failing PDF load is reported as a PDF read error', async () => {
    gm.mockReturnValue({ promise: Promise.reject(new Error('boom')), destroy: vi.fn() } as never);
    const res = await handler('files:read')({}, { name: 'bad.pdf', bytes: bytes(PDF_MAGIC, 'x') });
    expect(res).toEqual({ ok: false, error: 'Could not read the PDF: boom', code: 'pdfError' });
  });
});