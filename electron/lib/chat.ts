import { ipcMain, Notification, type BrowserWindow } from 'electron';
import { loadSettings, engineAuthHeaders } from './store';
import { ssePayloads, reasoningText } from './http';
import { emit } from './emit';
import { tMain } from './i18n';

let activeAbort: AbortController | null = null;
let chatActive = false;

/** Aggregate an SSE completion stream into plain text; nothing is emitted to the UI. */
async function collectStream(res: Response): Promise<string> {
  let text = '';
  for await (const json of ssePayloads(res)) {
    const delta = json.choices?.[0]?.delta;
    if (typeof delta?.content === 'string') text += delta.content;
  }
  return text;
}

/**
 * One-shot non-streaming completion against the engine. Used for conversation
 * titles and for context-compaction summaries — small side requests the user
 * never sees stream into the chat.
 */
export async function completionOnce(req: {
  model: string;
  messages: { role: string; content: unknown }[];
  maxTokens?: number;
  temperature?: number;
}): Promise<{ ok: boolean; text?: string; error?: string }> {
  try {
    const s = loadSettings();
    const res = await fetch(`http://127.0.0.1:${s.port}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...engineAuthHeaders() },
      body: JSON.stringify({
        model: req.model,
        messages: req.messages,
        stream: true,
        ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
        ...(typeof req.temperature === 'number' ? { temperature: req.temperature } : {}),
      }),
      signal: AbortSignal.timeout(120000),
    });
    const text = await collectStream(res);
    if (!text.trim()) return { ok: false, error: 'empty completion' };
    return { ok: true, text };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export function registerChatIpc(getWin: () => BrowserWindow | null) {
  ipcMain.handle('chat:stop', () => {
    activeAbort?.abort();
    activeAbort = null;
    return true;
  });

  // "Reply finished" system notification. The renderer decides WHEN to fire it
  // (the reply completed while the chat was not on screen: another tab active,
  // window minimized or unfocused) and sends the localized text; a click
  // restores the window and jumps back to the chat tab.
  ipcMain.handle('chat:notifyDone', (_e, req: { title: string; body: string }) => {
    const title = typeof req?.title === 'string' ? req.title : '';
    const body = typeof req?.body === 'string' ? req.body : '';
    try {
      const n = new Notification({ title, body });
      n.on('click', () => {
        const w = getWin();
        if (!w || w.isDestroyed()) return;
        if (w.isMinimized()) w.restore();
        w.focus();
        w.webContents.send('app:navigate', 'chat');
      });
      n.show();
    } catch {
      /* no notification daemon (e.g. headless Linux) */
    }
    return true;
  });

  ipcMain.handle(
    'chat:send',
    async (
      _e,
      req: {
        model: string;
        /** string for plain text, parts array for vision messages */
        messages: { role: string; content: unknown }[];
        maxTokens?: number;
        temperature?: number;
        reasoningEffort?: string;
      },
    ) => {
      if (chatActive) return { ok: false, error: tMain('chat.busy') };
      const s = loadSettings();
      const abort = new AbortController();
      activeAbort = abort;
      chatActive = true;

      const body: Record<string, unknown> = {
        model: req.model,
        messages: req.messages,
        stream: true,
      };
      if (req.maxTokens) body.max_tokens = req.maxTokens;
      if (typeof req.temperature === 'number') body.temperature = req.temperature;
      if (req.reasoningEffort) body.reasoning_effort = req.reasoningEffort;

      // run in background; results arrive via events
      (async () => {
        const t0 = Date.now();
        let firstTokenAt = 0;
        let totalChars = 0;
        // the engine reports real token usage on the final stream chunk (when present)
        let promptTokens: number | undefined;
        let completionTokens: number | undefined;
        try {
          const res = await fetch(`http://127.0.0.1:${s.port}/v1/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...engineAuthHeaders() },
            body: JSON.stringify(body),
            signal: abort.signal,
          });

          for await (const json of ssePayloads(res, 300)) {
            try {
              // usage rides along on the last chunk (alongside the final delta)
              const usage = json.usage;
              if (usage && typeof usage.prompt_tokens === 'number') promptTokens = usage.prompt_tokens;
              if (usage && typeof usage.completion_tokens === 'number') completionTokens = usage.completion_tokens;
              const delta = json.choices?.[0]?.delta;
              if (!delta) continue;
              if (typeof delta.content === 'string' && delta.content.length > 0) {
                if (!firstTokenAt) firstTokenAt = Date.now();
                totalChars += delta.content.length;
                emit(getWin, 'chat:chunk', { kind: 'text', text: delta.content });
              }
              const rText = reasoningText(delta);
              if (rText) {
                if (!firstTokenAt) firstTokenAt = Date.now();
                emit(getWin, 'chat:chunk', { kind: 'reasoning', text: rText });
              }
            } catch {
              /* a bad chunk must not kill the stream */
            }
          }

          const elapsed = (Date.now() - t0) / 1000;
          const genTime = firstTokenAt ? (Date.now() - firstTokenAt) / 1000 : elapsed;
          // rough estimate: ~4 chars per token for mixed ru/en text
          const estTokens = Math.round(totalChars / 4);
          emit(getWin, 'chat:done', {
            tokensPerSec: genTime > 0 ? Math.round(estTokens / genTime) : undefined,
            totalTokens: estTokens,
            promptTokens,
            completionTokens,
          });
        } catch (err) {
          const name = (err as Error).name;
          if (name === 'AbortError') {
            // stopped on purpose (the Stop button) — the renderer skips the
            // "reply ready" notification for a stopped stream
            emit(getWin, 'chat:done', { stopped: true });
          } else {
            emit(getWin, 'chat:error', (err as Error).message || String(err));
          }
        } finally {
          chatActive = false;
          activeAbort = null;
        }
      })();

      return { ok: true };
    },
  );

  // one-shot non-streaming completions for side requests: conversation titles
  // and context-compaction summaries. Chunks are aggregated here and never
  // emitted to the chat UI.
  ipcMain.handle(
    'chat:complete',
    async (_e, req: { model: string; messages: { role: string; content: unknown }[]; maxTokens?: number; temperature?: number }) =>
      completionOnce(req),
  );

  ipcMain.handle(
    'chat:title',
    async (_e, req: { model: string; userText: string; replyText: string }): Promise<{ ok: boolean; title?: string; error?: string }> => {
      const res = await completionOnce({
        model: req.model,
        maxTokens: 32,
        temperature: 0.3,
        messages: [
          { role: 'system', content: tMain('chat.titleSystem') },
          {
            role: 'user',
            content: tMain('chat.titleUser', req.userText.slice(0, 400), req.replyText.slice(0, 400)),
          },
        ],
      });
      if (!res.ok || !res.text) return { ok: false, error: res.error ?? 'empty title' };

      // tidy the raw model output into a title
      const title = res.text
        .replace(/^[\s"«»“”'`]+|[\s"«»“”'`.,;:]+$/g, '')
        .replace(/\s+/g, ' ')
        .slice(0, 60)
        .trim();
      if (!title) return { ok: false, error: 'empty title' };
      return { ok: true, title };
    },
  );
}
