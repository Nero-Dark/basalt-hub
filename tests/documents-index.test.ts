import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { ipcMain } from 'electron';
import { getDataDir } from '../electron/lib/store';
import { registerDocumentsIpc, isIndexableFileName } from '../electron/lib/documents';

vi.mock('electron', () => ({
  __esModule: true,
  ipcMain: { handle: vi.fn() },
}));

// real temp dir for the index file; loadSettings only feeds tMain's language
let dataDir = '';
vi.mock('../electron/lib/store', () => ({
  getDataDir: () => dataDir,
  loadSettings: () => ({ language: 'en' }),
}));

const im = vi.mocked(ipcMain.handle);

function handler(channel: string): (...args: any[]) => any {
  const call = im.mock.calls.find((c) => c[0] === channel);
  if (!call) throw new Error(`no handler registered for ${channel}`);
  return call[1] as (...args: any[]) => any;
}

let root = '';

beforeEach(() => {
  im.mockReset();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'basalt-docs-'));
  dataDir = path.join(root, 'userdata');
  registerDocumentsIpc();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const write = (rel: string, content: string) => {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  return abs;
};

describe('isIndexableFileName', () => {
  it('accepts txt/md/markdown/pdf case-insensitively', () => {
    for (const n of ['a.txt', 'b.MD', 'c.markdown', 'D.PdF', 'notes.txt']) {
      expect(isIndexableFileName(n), n).toBe(true);
    }
  });
  it('rejects everything else, including dotfiles and extension-less names', () => {
    for (const n of ['a.pdf.exe', 'image.png', 'archive.zip', 'README', '.txt', 'x.ts', 'y.json']) {
      expect(isIndexableFileName(n), n).toBe(false);
    }
  });
});

describe('docs:indexFolder', () => {
  it('indexes txt and md files recursively, chunking long text', async () => {
    write('docs/a.txt', 'quantum transformer architecture\n\nattention is all you need');
    write('docs/sub/b.md', '# notes\n\n'.repeat(1));
    write('docs/sub/deep/c.txt', 'x'.repeat(3000)); // forces >1 chunk at 1200 chars
    write('docs/ignore.png', 'not a document');
    write('docs/.hidden/d.txt', 'hidden files are skipped');
    write('docs/node_modules/e.txt', 'noise dirs are skipped');

    const r = await handler('docs:indexFolder')({}, { folder: path.join(root, 'docs') });
    expect(r.ok).toBe(true);
    expect(r.files).toBe(3);
    // a.txt -> 1 chunk, b.md -> 1 chunk, c.txt (3000 chars) -> 3 chunks
    expect(r.chunkCount).toBe(5);
    expect(r.limited).toBe(false);
    expect(r.skipped).toEqual([]);

    // status reflects the persisted index without shipping chunks
    const status = handler('docs:status')();
    expect(status).toMatchObject({ files: 3, chunkCount: 5, folder: path.join(root, 'docs') });
  });

  it('uses slash-separated relative paths as chunk file identity', async () => {
    write('docs/sub/deep/c.txt', 'deep content');
    await handler('docs:indexFolder')({}, { folder: path.join(root, 'docs') });
    const hits = handler('docs:search')({}, { query: 'deep content' });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].file).toBe('sub/deep/c.txt');
  });

  it('reports unreadable/binary files as skipped with a code, never fails the run', async () => {
    write('docs/good.txt', 'readable content here');
    const binAbs = path.join(root, 'docs', 'bad.txt');
    fs.writeFileSync(binAbs, Buffer.from([0x61, 0x00, 0x62])); // contains NUL → binary
    const emptyAbs = path.join(root, 'docs', 'empty.txt');
    fs.writeFileSync(emptyAbs, '   \n  ', 'utf8');

    const r = await handler('docs:indexFolder')({}, { folder: path.join(root, 'docs') });
    expect(r.ok).toBe(true);
    expect(r.files).toBe(1);
    const codes = r.skipped!.map((s) => s.code).sort();
    expect(codes).toEqual(['binary', 'empty']);
  });

  it('drops a stale index when nothing readable is found', async () => {
    write('docs/first.txt', 'initial content');
    await handler('docs:indexFolder')({}, { folder: path.join(root, 'docs') });
    expect(handler('docs:status')()).not.toBeNull();

    fs.rmSync(path.join(root, 'docs'), { recursive: true, force: true });
    write('docs/only-binary.bin', 'x'); // not indexable at all
    const r = await handler('docs:indexFolder')({}, { folder: path.join(root, 'docs') });
    expect(r.ok).toBe(false);
    expect(handler('docs:status')()).toBeNull();
  });

  it('fails cleanly on a missing folder', async () => {
    const r = await handler('docs:indexFolder')({}, { folder: path.join(root, 'no-such-dir') });
    expect(r).toEqual({ ok: false, error: 'indexFailed' });
  });
});

describe('docs:search', () => {
  it('returns ranked hits from the persisted index', async () => {
    write('docs/a.txt', 'the reactor core temperature sensor array');
    write('docs/b.txt', 'cooking pasta with tomato sauce');
    await handler('docs:indexFolder')({}, { folder: path.join(root, 'docs') });

    const hits = handler('docs:search')({}, { query: 'reactor temperature sensor', topK: 3 });
    expect(hits.length).toBe(1);
    expect(hits[0].file).toBe('a.txt');
    expect(hits[0].score).toBeGreaterThan(0);
  });

  it('no index → empty result, never throws', () => {
    expect(handler('docs:search')({}, { query: 'anything' })).toEqual([]);
  });

  it('empty query → empty result', async () => {
    write('docs/a.txt', 'some content');
    await handler('docs:indexFolder')({}, { folder: path.join(root, 'docs') });
    expect(handler('docs:search')({}, { query: '   ' })).toEqual([]);
  });
});

describe('docs:clear', () => {
  it('removes the index so status returns null', async () => {
    write('docs/a.txt', 'content');
    await handler('docs:indexFolder')({}, { folder: path.join(root, 'docs') });
    expect(handler('docs:status')()).not.toBeNull();
    expect(handler('docs:clear')()).toBe(true);
    expect(handler('docs:status')()).toBeNull();
  });
});