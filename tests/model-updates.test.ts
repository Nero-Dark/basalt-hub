import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import { signalFromSibling, comparePackUpdate } from '../electron/lib/model-updates';

// --- module mocks (stable identities via vi.hoisted so vi.resetModules()
// re-imports of electron/lib/models keep referencing the same fns) -----------

const h = vi.hoisted(() => ({
  notifications: [] as { title?: string; body?: string }[],
  ipcHandle: vi.fn(),
  fsMock: {
    readdirSync: vi.fn(),
    statSync: vi.fn(),
    existsSync: vi.fn(),
    mkdirSync: vi.fn(),
    statfsSync: vi.fn(),
    rmSync: vi.fn(),
  },
  storeMock: {
    loadSettings: vi.fn(),
    saveSettings: vi.fn(),
    getDataDir: vi.fn(),
    engineAuthHeaders: vi.fn(),
  },
  httpMock: {
    downloadFile: vi.fn(),
    AbortError: class extends Error {
      constructor() {
        super('aborted');
        this.name = 'AbortError';
      }
    },
  },
}));

vi.mock('electron', () => {
  return {
    __esModule: true,
    ipcMain: { handle: h.ipcHandle },
    Notification: class {
      constructor(opts: { title?: string; body?: string }) {
        h.notifications.push(opts);
      }
      show() {}
    },
  };
});

vi.mock('../electron/lib/store', () => h.storeMock);

vi.mock('../electron/lib/http', () => h.httpMock);

vi.mock('node:fs', () => {
  return { __esModule: true, default: h.fsMock, ...h.fsMock };
});

const fm = h.fsMock;
const sm = h.storeMock.loadSettings;
const ssm = h.storeMock.saveSettings;
const dm = h.httpMock.downloadFile;
const im = h.ipcHandle;

function handler(channel: string): (...args: any[]) => any {
  const call = im.mock.calls.find((c) => c[0] === channel);
  if (!call) throw new Error(`no handler registered for ${channel}`);
  return call[1] as (...args: any[]) => any;
}

let fetchMock: ReturnType<typeof vi.fn>;

function jsonResponse(data: unknown): Response {
  return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
}

/** One LFS sibling shaped exactly like the HF ?blobs=true response. */
function lfsSibling(file: string, sha256: string, size: number) {
  return { rfilename: file, size, blobId: 'blob-' + sha256, lfs: { sha256, size, pointerSize: 136 } };
}

/** Let fire-and-forget background promises settle. */
const flush = () => new Promise((r) => setImmediate(r));

function settings(overrides: Record<string, unknown> = {}) {
  sm.mockReturnValue({
    modelsDir: path.resolve(path.sep, 'models'),
    language: 'en',
    activatedModels: [],
    ...overrides,
  } as never);
}

/** models.ts caches settings + the update-check result at module level —
 *  reload the module fresh for every test so no state leaks between cases. */
async function freshModels() {
  vi.resetModules();
  return await import('../electron/lib/models');
}

beforeEach(async () => {
  h.notifications.length = 0;
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  im.mockReset();
  fm.readdirSync.mockReset();
  fm.statSync.mockReset();
  fm.existsSync.mockReset();
  fm.mkdirSync.mockReset();
  fm.statfsSync.mockReset();
  fm.rmSync.mockReset();
  dm.mockReset();
  sm.mockReset();
  ssm.mockReset();
  await freshModels().then((m) => m.registerModelsIpc(() => null));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// --- pure comparator + sibling parsing --------------------------------------

describe('signalFromSibling', () => {
  it('prefers lfs.sha256 (the current HF field) over blobId', () => {
    const sig = signalFromSibling({ rfilename: 'A.basalt', size: 100, blobId: 'b1', lfs: { sha256: 's1', size: 100 } });
    expect(sig).toEqual({ hash: 's1', size: 100 });
  });

  it('accepts the older lfs.oid field name', () => {
    const sig = signalFromSibling({ rfilename: 'A.basalt', size: 100, blobId: 'b1', lfs: { oid: 'old-api' } });
    expect(sig.hash).toBe('old-api');
  });

  it('falls back to blobId for non-LFS files', () => {
    const sig = signalFromSibling({ rfilename: 'A.basalt', size: 7, blobId: 'b7' });
    expect(sig).toEqual({ hash: 'b7', size: 7 });
  });

  it('reports size -1 and no hash when nothing is exposed', () => {
    expect(signalFromSibling({ rfilename: 'A.basalt' })).toEqual({ size: -1 });
    // non-string / non-finite values are ignored
    expect(signalFromSibling({ rfilename: 'A.basalt', size: '100', blobId: 42, lfs: { sha256: 7 } })).toEqual({ size: -1 });
  });

  it('survives garbage entries', () => {
    for (const bad of [null, undefined, 42, 'str', [], true]) {
      expect(signalFromSibling(bad)).toEqual({ size: -1 });
    }
  });
});

describe('comparePackUpdate', () => {
  it('reports updated when the content hash changed', () => {
    expect(comparePackUpdate({ sourceOid: 'aaa', sourceSize: 100 }, { hash: 'bbb', size: 100 })).toBe('updated');
  });

  it('reports same when the content hash matches', () => {
    expect(comparePackUpdate({ sourceOid: 'aaa', sourceSize: 100 }, { hash: 'aaa', size: 100 })).toBe('same');
  });

  it('lets the hash win over a differing size', () => {
    // same hash, size "changed" in the API payload — content identity rules
    expect(comparePackUpdate({ sourceOid: 'aaa', sourceSize: 100 }, { hash: 'aaa', size: 999 })).toBe('same');
  });

  it('skips entries with no recorded signal (legacy activations)', () => {
    expect(comparePackUpdate({}, { hash: 'bbb', size: 100 })).toBe('unknown');
    expect(comparePackUpdate({ sourceSize: 0 }, { hash: 'bbb', size: 100 })).toBe('unknown');
    expect(comparePackUpdate({ sourceSize: -1 }, { size: 100 })).toBe('unknown');
  });

  it('falls back to size when one side has no hash', () => {
    // recorded hash, current file lost its LFS metadata -> size comparison
    expect(comparePackUpdate({ sourceOid: 'aaa', sourceSize: 100 }, { size: 200 })).toBe('updated');
    expect(comparePackUpdate({ sourceOid: 'aaa', sourceSize: 100 }, { size: 100 })).toBe('same');
    // recorded size only, current file has a hash but no recorded counterpart
    expect(comparePackUpdate({ sourceSize: 100 }, { hash: 'x', size: 200 })).toBe('updated');
    expect(comparePackUpdate({ sourceSize: 100 }, { hash: 'x', size: 100 })).toBe('same');
  });

  it('returns unknown when the fallback signals are missing too', () => {
    expect(comparePackUpdate({ sourceOid: 'aaa' }, { size: -1 })).toBe('unknown');
    expect(comparePackUpdate({ sourceSize: 100 }, {})).toBe('unknown');
  });
});

// --- models:checkUpdates handler ---------------------------------------------

describe('models:checkUpdates', () => {
  it('reports an update when the recorded oid differs from the repo one', async () => {
    settings({
      activatedModels: [{ alias: 'q', file: 'Q.basalt', repo: 'r/repo', kv: 'int8', maxContext: 1024, sourceOid: 'old', sourceSize: 100 }],
    });
    fetchMock.mockImplementation(async () => jsonResponse({ siblings: [lfsSibling('Q.basalt', 'new', 500)] }));

    const res = await handler('models:checkUpdates')({}, undefined);
    expect(res).toEqual([{ alias: 'q', file: 'Q.basalt', updated: true, currentSize: 500 }]);
    // a system notification fired with the updated file name
    expect(h.notifications).toHaveLength(1);
    expect(h.notifications[0].body).toContain('Q.basalt');
  });

  it('reports no update when the oid matches, and does not notify', async () => {
    settings({
      activatedModels: [{ alias: 'q', file: 'Q.basalt', repo: 'r/repo', kv: 'int8', maxContext: 1024, sourceOid: 'same', sourceSize: 100 }],
    });
    fetchMock.mockImplementation(async () => jsonResponse({ siblings: [lfsSibling('Q.basalt', 'same', 100)] }));

    const res = await handler('models:checkUpdates')({}, undefined);
    expect(res).toEqual([{ alias: 'q', file: 'Q.basalt', updated: false, currentSize: 100 }]);
    expect(h.notifications).toHaveLength(0);
  });

  it('falls back to the size-only path when neither side exposes a hash', async () => {
    settings({
      activatedModels: [{ alias: 'q', file: 'Q.basalt', repo: 'r/repo', kv: 'int8', maxContext: 1024, sourceSize: 100 }],
    });
    // no lfs, no blobId — size is all the API exposes
    fetchMock.mockImplementation(async () => jsonResponse({ siblings: [{ rfilename: 'Q.basalt', size: 200 }] }));

    const res = await handler('models:checkUpdates')({}, undefined);
    expect(res[0].updated).toBe(true);
    expect(res[0].currentSize).toBe(200);
  });

  it('skips legacy entries silently and baselines them lazily', async () => {
    settings({
      activatedModels: [{ alias: 'q', file: 'Q.basalt', repo: 'r/repo', kv: 'int8', maxContext: 1024 }],
    });
    fetchMock.mockImplementation(async () => jsonResponse({ siblings: [lfsSibling('Q.basalt', 'new', 500)] }));

    const res = await handler('models:checkUpdates')({}, undefined);
    expect(res).toEqual([]); // no false "updated" reports
    expect(h.notifications).toHaveLength(0);
    // the current signal was recorded so FUTURE updates are detected
    expect(ssm).toHaveBeenCalledTimes(1);
    const saved = ssm.mock.calls[0][0].activatedModels;
    expect(saved[0].sourceOid).toBe('new');
    expect(saved[0].sourceSize).toBe(500);
  });

  it('produces no verdict when the repo fetch fails (offline)', async () => {
    settings({
      activatedModels: [{ alias: 'q', file: 'Q.basalt', repo: 'r/repo', kv: 'int8', maxContext: 1024, sourceOid: 'old' }],
    });
    fetchMock.mockImplementation(async () => new Response('nope', { status: 404 }));

    const res = await handler('models:checkUpdates')({}, undefined);
    expect(res).toEqual([]);
    expect(ssm).not.toHaveBeenCalled();
  });

  it('caches the result for an hour and honors force', async () => {
    const T0 = Date.now();
    const nowSpy = vi.spyOn(Date, 'now');
    nowSpy.mockReturnValue(T0);
    settings({
      activatedModels: [{ alias: 'q', file: 'Q.basalt', repo: 'r/repo', kv: 'int8', maxContext: 1024, sourceOid: 'old', sourceSize: 100 }],
    });
    fetchMock.mockImplementation(async () => jsonResponse({ siblings: [lfsSibling('Q.basalt', 'new', 500)] }));
    const hnd = handler('models:checkUpdates');

    const r1 = await hnd({}, undefined);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(r1[0].updated).toBe(true);

    nowSpy.mockReturnValue(T0 + 60_000); // within the TTL
    const r2 = await hnd({}, undefined);
    expect(fetchMock).toHaveBeenCalledTimes(1); // cached
    expect(r2).toEqual(r1);

    nowSpy.mockReturnValue(T0 + 3_600_001); // TTL expired
    await hnd({}, undefined);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    nowSpy.mockReturnValue(T0 + 3_600_002); // fresh cache again — force bypasses it
    await hnd({}, true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('records the fetched file identity when a download completes', async () => {
    settings({
      activatedModels: [{ alias: 'q', file: 'Q.basalt', repo: 'r/repo', kv: 'int8', maxContext: 1024, sourceOid: 'old', sourceSize: 1000 }],
    });
    fm.existsSync.mockReturnValue(false);
    fm.statfsSync.mockReturnValue({ bavail: 2e6, bsize: 1e3 } as never); // ~2 GB free
    fm.statSync.mockReturnValue({ size: 1000 } as never);
    dm.mockResolvedValue(undefined as never);
    fetchMock.mockImplementation(async () => jsonResponse({ siblings: [lfsSibling('Q.basalt', 'fresh', 1000)] }));

    await handler('models:download')({}, { repo: 'r/repo', file: 'Q.basalt', size: 1000 });
    await flush();

    expect(ssm).toHaveBeenCalledTimes(1);
    const saved = ssm.mock.calls[0][0].activatedModels;
    expect(saved[0].sourceOid).toBe('fresh');
    expect(saved[0].sourceSize).toBe(1000);
  });

  it('does not re-record when the repo changed size mid-download', async () => {
    settings({
      activatedModels: [{ alias: 'q', file: 'Q.basalt', repo: 'r/repo', kv: 'int8', maxContext: 1024, sourceOid: 'old', sourceSize: 1000 }],
    });
    fm.existsSync.mockReturnValue(false);
    fm.statfsSync.mockReturnValue({ bavail: 2e6, bsize: 1e3 } as never);
    fm.statSync.mockReturnValue({ size: 1000 } as never); // what we downloaded
    dm.mockResolvedValue(undefined as never);
    // the repo now reports a DIFFERENT size — the file on disk is the old one
    fetchMock.mockImplementation(async () => jsonResponse({ siblings: [lfsSibling('Q.basalt', 'brand-new', 2000)] }));

    await handler('models:download')({}, { repo: 'r/repo', file: 'Q.basalt', size: 1000 });
    await flush();

    expect(ssm).not.toHaveBeenCalled(); // entry keeps the old signal -> flagged later
  });
});
