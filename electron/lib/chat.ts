import { ipcMain, Notification, type BrowserWindow } from 'electron';
import { loadSettings, engineAuthHeaders } from './store';
import { tMain } from './i18n';

let activeAbort: AbortController | null = null;
let chatActive = false;

function emit(getWin: () => BrowserWindow | null, channel: string, payload: unknown) {
  const win = getWin();
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

/** Aggregate an SSE completion stream into plain text; nothing is emitted to the UI. */
async function collectStream(res: Response): Promise<string> {
  if (!res.ok || !res.body) {
    let detail = `HTTP ${res.status}`;
    try {
      const t = await res.text();
      detail += ': ' + t.slice(0, 200);
    } catch { /* ignore */ }
    throw new Error(detail);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      try {
        const json = JSON.parse(data);
        const delta = json.choices?.[0]?.delta;
        if (typeof delta?.content === 'string') text += delta.content;
      } catch {
        /* partial json */
      }
    }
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
        try {
          const res = await fetch(`http://127.0.0.1:${s.port}/v1/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...engineAuthHeaders() },
            body: JSON.stringify(body),
            signal: abort.signal,
          });
          if (!res.ok || !res.body) {
            let detail = `HTTP ${res.status}`;
            try {
              const t = await res.text();
              detail += ': ' + t.slice(0, 300);
            } catch { /* ignore */ }
            throw new Error(detail);
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = '';
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            let idx;
            while ((idx = buf.indexOf('\n')) >= 0) {
              const line = buf.slice(0, idx).trim();
              buf = buf.slice(idx + 1);
              if (!line.startsWith('data:')) continue;
              const data = line.slice(5).trim();
              if (data === '[DONE]') continue;
              try {
                const json = JSON.parse(data);
                // usage rides along on the last chunk (alongside the final delta)
                const usage = json.usage as { prompt_tokens?: unknown } | undefined;
                if (usage && typeof usage.prompt_tokens === 'number') promptTokens = usage.prompt_tokens;
                const delta = json.choices?.[0]?.delta;
                if (!delta) continue;
                if (typeof delta.content === 'string' && delta.content.length > 0) {
                  if (!firstTokenAt) firstTokenAt = Date.now();
                  totalChars += delta.content.length;
                  emit(getWin, 'chat:chunk', { kind: 'text', text: delta.content });
                }
                const reasoning = delta.reasoning_content ?? delta.reasoning;
                const rText =
                  typeof reasoning === 'string' ? reasoning : typeof reasoning?.content === 'string' ? reasoning.content : null;
                if (rText) {
                  if (!firstTokenAt) firstTokenAt = Date.now();
                  emit(getWin, 'chat:chunk', { kind: 'reasoning', text: rText });
                }
              } catch {
                /* partial json */
              }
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
          });
          // long answers deserve a ping when the user has switched away
          const win = getWin();
          if (elapsed >= 10 && win && !win.isDestroyed() && !win.isFocused()) {
            try {
              new Notification({ title: tMain('notify.genTitle'), body: tMain('notify.genBody') }).show();
            } catch {
              /* no notification daemon (e.g. headless Linux) */
            }
          }
        } catch (err) {
          const name = (err as Error).name;
          if (name === 'AbortError') {
            emit(getWin, 'chat:done', {});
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
