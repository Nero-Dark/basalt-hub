import { ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { getDataDir } from './store';

export interface StoredConversation {
  id: string;
  title: string;
  messages: unknown[];
  updatedAt: number;
  /** pinned conversations sort to the top of the list */
  pinned?: boolean;
  /** per-conversation system prompt */
  systemPrompt?: string;
  /** cumulative engine-reported token usage; old files without it need no migration */
  tokens?: { prompt: number; completion: number };
}

function convFile(): string {
  return path.join(getDataDir(), 'conversations.json');
}

function load(): StoredConversation[] {
  try {
    const data = JSON.parse(fs.readFileSync(convFile(), 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function save(list: StoredConversation[]) {
  fs.mkdirSync(path.dirname(convFile()), { recursive: true });
  fs.writeFileSync(convFile(), JSON.stringify(list), 'utf8');
}

export function registerConversationsIpc() {
  ipcMain.handle('conv:list', () =>
    load().sort(
      (a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false) || b.updatedAt - a.updatedAt,
    ),
  );

  ipcMain.handle('conv:save', (_e, c: StoredConversation) => {
    const list = load();
    const i = list.findIndex((x) => x.id === c.id);
    if (i >= 0) list[i] = c;
    else list.push(c);
    save(list);
    return true;
  });

  ipcMain.handle('conv:delete', (_e, id: string) => {
    save(load().filter((x) => x.id !== id));
    return true;
  });
}
