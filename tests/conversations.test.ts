import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import { ipcMain } from 'electron';
import { getDataDir } from '../electron/lib/store';
import { registerConversationsIpc } from '../electron/lib/conversations';

vi.mock('electron', () => ({
  __esModule: true,
  ipcMain: { handle: vi.fn() },
}));

vi.mock('../electron/lib/store', () => ({
  getDataDir: vi.fn(() => path.join(path.sep, 'userdata')),
}));

vi.mock('node:fs', () => {
  const fsMock = { readFileSync: vi.fn(), writeFileSync: vi.fn(), mkdirSync: vi.fn() };
  return { __esModule: true, default: fsMock, ...fsMock };
});

const fm = vi.mocked(fs);
const im = vi.mocked(ipcMain.handle);

function handler(channel: string): (...args: any[]) => any {
  const call = im.mock.calls.find((c) => c[0] === channel);
  if (!call) throw new Error(`no handler registered for ${channel}`);
  return call[1] as (...args: any[]) => any;
}

const CONV_FILE = path.join(path.sep, 'userdata', 'conversations.json');

beforeEach(() => {
  im.mockReset();
  fm.readFileSync.mockReset();
  fm.writeFileSync.mockReset();
  fm.mkdirSync.mockReset();
  registerConversationsIpc();
});

function savedList(): unknown[] {
  const call = fm.writeFileSync.mock.calls.at(-1);
  expect(call).toBeDefined();
  expect(call![0]).toBe(CONV_FILE);
  return JSON.parse(String(call![1]));
}

describe('conv:list', () => {
  it('sorts pinned conversations first, then by most recently updated', () => {
    fm.readFileSync.mockReturnValue(
      JSON.stringify([
        { id: 'a', title: 'A', messages: [], updatedAt: 100 },
        { id: 'b', title: 'B', messages: [], updatedAt: 50, pinned: true },
        { id: 'c', title: 'C', messages: [], updatedAt: 200 },
        { id: 'd', title: 'D', messages: [], updatedAt: 300, pinned: true },
      ]),
    );
    const list = handler('conv:list')();
    expect(list.map((x: any) => x.id)).toEqual(['d', 'b', 'c', 'a']);
  });

  it('treats a missing or corrupt file as an empty list', () => {
    fm.readFileSync.mockImplementation(() => {
      throw new Error('ENOENT');
    });
    expect(handler('conv:list')()).toEqual([]);
    fm.readFileSync.mockReturnValue('{not json');
    expect(handler('conv:list')()).toEqual([]);
  });

  it('treats a valid-JSON non-array file as an empty list', () => {
    fm.readFileSync.mockReturnValue(JSON.stringify({ not: 'an array' }));
    expect(handler('conv:list')()).toEqual([]);
    fm.readFileSync.mockReturnValue('42');
    expect(handler('conv:list')()).toEqual([]);
    fm.readFileSync.mockReturnValue('null');
    expect(handler('conv:list')()).toEqual([]);
  });
});

describe('conv:save', () => {
  it('appends a new conversation', () => {
    fm.readFileSync.mockReturnValue(JSON.stringify([{ id: 'x', title: 'X', messages: [], updatedAt: 1 }]));
    handler('conv:save')({}, { id: 'y', title: 'Y', messages: [], updatedAt: 2 });
    expect(savedList()).toEqual([
      { id: 'x', title: 'X', messages: [], updatedAt: 1 },
      { id: 'y', title: 'Y', messages: [], updatedAt: 2 },
    ]);
  });

  it('replaces an existing conversation in place (same id)', () => {
    fm.readFileSync.mockReturnValue(
      JSON.stringify([
        { id: 'x', title: 'X', messages: [], updatedAt: 1 },
        { id: 'y', title: 'Y', messages: [], updatedAt: 2 },
      ]),
    );
    handler('conv:save')({}, { id: 'x', title: 'X2', messages: [1], updatedAt: 3 });
    const list = savedList();
    expect(list).toHaveLength(2);
    expect(list[0]).toEqual({ id: 'x', title: 'X2', messages: [1], updatedAt: 3 });
  });

  it('creates the data dir before writing', () => {
    fm.readFileSync.mockReturnValue('[]');
    handler('conv:save')({}, { id: 'z', title: 'Z', messages: [], updatedAt: 1 });
    expect(fm.mkdirSync).toHaveBeenCalledWith(path.dirname(CONV_FILE), { recursive: true });
  });
});

describe('conv:delete', () => {
  it('removes the conversation with the given id', () => {
    fm.readFileSync.mockReturnValue(
      JSON.stringify([
        { id: 'x', title: 'X', messages: [], updatedAt: 1 },
        { id: 'y', title: 'Y', messages: [], updatedAt: 2 },
      ]),
    );
    expect(handler('conv:delete')({}, 'x')).toBe(true);
    expect(savedList()).toEqual([{ id: 'y', title: 'Y', messages: [], updatedAt: 2 }]);
  });
});