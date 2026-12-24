import { describe, it, expect, vi, afterAll } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

// webchat.ts pulls in the electron-side glue (./store, ./i18n). Both are mocked
// so the pure http core imports cleanly in vitest's node environment — the
// factory itself never touches electron.
vi.mock('../electron/lib/store', () => ({
  loadSettings: vi.fn(() => ({ port: 0, lanExpose: false })),
  saveSettings: vi.fn(),
  getDataDir: vi.fn(),
  engineAuthHeaders: vi.fn(),
}));
vi.mock('../electron/lib/i18n', () => ({
  tMain: vi.fn((k: string) => k),
  tMainAll: vi.fn((k: string) => [k, k, k, k] as [string, string, string, string]),
}));

import { createWebchatServer, buildWebchatPage, type WebchatServer } from '../electron/lib/webchat';

const TEST_STRINGS: Record<string, [string, string, string, string]> = {
  'webchat.title': ['Basalt Chat', 'Чат Basalt', 'Chat de Basalt', 'Basalt 聊天'],
  'webchat.send': ['Send', 'Отправить', 'Enviar', '发送'],
};

/** Everything the servers under test opened — closed together in afterAll. */
const cleanup: Array<() => Promise<void>> = [];

function listenOn(server: http.Server, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, host, () => resolve((server.address() as AddressInfo).port));
  });
}

/** A server that grabs one port on 0.0.0.0 so the fallback logic must skip it. */
async function occupyPort(): Promise<number> {
  const srv = http.createServer();
  cleanup.push(() => new Promise((r) => srv.close(() => r())));
  return listenOn(srv, '0.0.0.0');
}

interface EngineLog {
  method: string | undefined;
  url: string | undefined;
  auth: string | string[] | undefined;
  contentType: string | string[] | undefined;
  bodies: string[];
}

/**
 * Tiny mock engine: answers /v1/models with a fake list, streams a fake SSE
 * chat completion in timed pieces (so buffering would be visible), and records
 * every request for assertions.
 */
async function startMockEngine(): Promise<{ port: number; log: EngineLog[] }> {
  const log: EngineLog[] = [];
  const server = http.createServer((req, res) => {
    const entry: EngineLog = {
      method: req.method,
      url: req.url,
      auth: req.headers.authorization,
      contentType: req.headers['content-type'],
      bodies: [],
    };
    log.push(entry);
    const url = (req.url ?? '').split('?')[0];
    if (url === '/v1/models' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'mock-model' }] }));
      return;
    }
    if (url === '/v1/chat/completions' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        entry.bodies.push(body);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        const events = [
          'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n',
          'data: {"choices":[{"delta":{"reasoning_content":"hm"}}]}\n\n',
          'data: [DONE]\n\n',
        ];
        let i = 0;
        const t = setInterval(() => {
          if (i < events.length) res.write(events[i++]);
          else {
            clearInterval(t);
            res.end();
          }
        }, 40);
      });
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found' }));
  });
  cleanup.push(() => new Promise((r) => server.close(() => r())));
  const port = await listenOn(server, '127.0.0.1');
  return { port, log };
}

async function startWebchat(enginePort: number): Promise<WebchatServer> {
  const wc = createWebchatServer({ enginePort, strings: TEST_STRINGS });
  cleanup.push(() => wc.close());
  await wc.listen();
  return wc;
}

afterAll(async () => {
  for (const close of cleanup) await close();
});

describe('webchat page', () => {
  it('GET / serves the self-contained HTML page', async () => {
    const { port } = await startMockEngine();
    const wc = await startWebchat(port);
    const res = await fetch(`http://127.0.0.1:${wc.port}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    // page markers: doctype, phone viewport, embedded i18n JSON, chat mount
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('name="viewport"');
    expect(html).toContain('window.__I18N__=');
    expect(html).toContain('webchat.title');
    expect(html).toContain('id="msgs"');
    // no external assets — the LAN may be offline
    expect(html).not.toContain('https://cdn');
    expect(html).not.toContain('src="http');
  });

  it('GET /healthz reports ok and the bound web port', async () => {
    const { port } = await startMockEngine();
    const wc = await startWebchat(port);
    const res = await fetch(`http://127.0.0.1:${wc.port}/healthz`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, webPort: wc.port });
  });

  it('embeds page strings with </script> safely escaped', () => {
    const html = buildWebchatPage({ x: ['a</script>Q', '', '', ''] });
    expect(html).not.toContain('a</script>Q');
    // '<' and '>' travel as JSON unicode escapes — the literal tag cannot appear
    expect(html).toContain('a\\u003c/script\\u003eQ');
  });
});

describe('webchat proxy', () => {
  it('forwards /v1/models to the engine with the Authorization header intact', async () => {
    const { port, log } = await startMockEngine();
    const wc = await startWebchat(port);
    const res = await fetch(`http://127.0.0.1:${wc.port}/v1/models`, {
      headers: { Authorization: 'Bearer secret-key' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [{ id: 'mock-model' }] });
    expect(log).toHaveLength(1);
    expect(log[0].method).toBe('GET');
    expect(log[0].url).toBe('/v1/models');
    expect(log[0].auth).toBe('Bearer secret-key');
  });

  it('forwards the POST body, Content-Type and query string', async () => {
    const { port, log } = await startMockEngine();
    const wc = await startWebchat(port);
    const res = await fetch(`http://127.0.0.1:${wc.port}/v1/chat/completions?x=1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer k' },
      body: JSON.stringify({ model: 'mock-model', messages: [], stream: true }),
    });
    expect(res.status).toBe(200);
    expect(log[0].url).toBe('/v1/chat/completions?x=1');
    expect(log[0].contentType).toBe('application/json');
    expect(log[0].auth).toBe('Bearer k');
    expect(JSON.parse(log[0].bodies[0])).toEqual({ model: 'mock-model', messages: [], stream: true });
  });

  it('streams the SSE response through (pipe, not buffer)', async () => {
    const { port } = await startMockEngine();
    const wc = await startWebchat(port);
    const res = await fetch(`http://127.0.0.1:${wc.port}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer k' },
      body: JSON.stringify({ model: 'mock-model', messages: [], stream: true }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    // the mock engine writes the events 40 ms apart — a buffering proxy would
    // deliver them all at once at the end, so separate reads prove streaming
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let chunks = 0;
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks += 1;
      text += dec.decode(value, { stream: true });
    }
    expect(chunks).toBeGreaterThanOrEqual(2);
    expect(text).toContain('"content":"Hel"');
    expect(text).toContain('"content":"lo"');
    expect(text).toContain('"reasoning_content":"hm"');
    expect(text).toContain('data: [DONE]');
  });

  it('answers 502 when the engine is not listening', async () => {
    // a port we know is closed: bind, read the OS-assigned number, release it
    const tmp = http.createServer();
    const deadPort = await listenOn(tmp, '127.0.0.1');
    await new Promise((r) => tmp.close(() => r()));
    const wc = await startWebchat(deadPort);
    const res = await fetch(`http://127.0.0.1:${wc.port}/v1/models`);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: { message: 'engine unreachable', type: 'webchat_proxy_error' } });
  });
});

describe('webchat routing and ports', () => {
  it('404s everything outside /, /healthz and /v1/*', async () => {
    const { port } = await startMockEngine();
    const wc = await startWebchat(port);
    const base = `http://127.0.0.1:${wc.port}`;
    expect((await fetch(`${base}/nope`)).status).toBe(404);
    expect((await fetch(`${base}/health`)).status).toBe(404);
    expect((await fetch(`${base}/`, { method: 'POST' })).status).toBe(404);
    expect((await fetch(`${base}/v1x/models`)).status).toBe(404);
  });

  it('binds enginePort+1 normally and skips a busy one', async () => {
    // enginePort+1 taken → the web chat must fall through to enginePort+2
    const busy = await occupyPort();
    const wc = createWebchatServer({ enginePort: busy - 1, strings: TEST_STRINGS });
    cleanup.push(() => wc.close());
    const port = await wc.listen();
    expect(port).toBe(busy + 1);
    const res = await fetch(`http://127.0.0.1:${port}/healthz`);
    expect(res.status).toBe(200);
  });
});

describe('webchat page markdown renderer', () => {
  // minimal DOM shim: the page renderer only uses createElement /
  // createTextNode / appendChild / textContent plus a few plain properties
  interface FakeNode {
    tagName: string;
    children: FakeNode[];
    href?: string;
    target?: string;
    rel?: string;
    className?: string;
    _text: string;
    textContent: string;
    appendChild(child: FakeNode): FakeNode;
    setAttribute(name: string, value: string): void;
  }

  function makeEl(tag: string): FakeNode {
    const node: any = {
      tagName: tag,
      children: [] as FakeNode[],
      _text: '',
      appendChild(child: FakeNode) {
        node.children.push(child);
        return child;
      },
      setAttribute(name: string, value: string) {
        node[name] = value;
      },
    };
    Object.defineProperty(node, 'textContent', {
      get: () => node._text,
      set: (v: string) => {
        node._text = v;
        node.children = [];
      },
    });
    return node as FakeNode;
  }

  function makeDoc() {
    return {
      createElement: (tag: string) => makeEl(tag),
      createTextNode: (text: string) => {
        const n = makeEl('#text');
        n._text = text;
        return n;
      },
    };
  }

  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function toHtml(node: FakeNode): string {
    if (node.tagName === '#text') return esc(node._text);
    let out = `<${node.tagName}`;
    const props: [string, string | undefined][] = [
      ['href', node.href],
      ['target', node.target],
      ['rel', node.rel],
      ['class', node.className],
    ];
    for (const [k, v] of props) if (v) out += ` ${k}="${v}"`;
    out += '>';
    if (node.children.length) return out + node.children.map(toHtml).join('') + `</${node.tagName}>`;
    return out + esc(node._text) + `</${node.tagName}>`;
  }

  function pageScripts(): string[] {
    const html = buildWebchatPage({ x: ['', '', '', ''] });
    const scripts: string[] = [];
    const re = /<script>([\s\S]*?)<\/script>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) scripts.push(m[1]);
    return scripts;
  }

  // slice the pure renderer functions out of the generated page script and
  // run them against the shim — no DOM needed, same code the phone executes
  function loadRenderer() {
    const scripts = pageScripts();
    const main = scripts[scripts.length - 1];
    const start = main.indexOf('function mdItalic');
    const end = main.indexOf('function assistantBubble');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const factory = new Function(
      'document',
      'scrollDown',
      `${main.slice(start, end)}\nreturn { mdBlocks, renderSafe };`,
    );
    return factory(makeDoc(), () => {});
  }

  it('embeds only syntactically valid inline scripts', () => {
    const scripts = pageScripts();
    expect(scripts.length).toBe(2);
    for (const src of scripts) {
      expect(() => new Function(src)).not.toThrow();
    }
  });

  it('renders the markdown basics as DOM elements', () => {
    const { mdBlocks } = loadRenderer();
    const root = makeEl('div');
    mdBlocks(
      root,
      '## Head\n\n**bold** and `code` and *em*\n\n- one\n- two\n\n1. first\n2. second\n\n> quoted\n\n---\n\n| a | b |\n| --- | --- |\n| 1 | 2 |',
    );
    const html = toHtml(root);
    expect(html).toContain('<h2>Head</h2>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<code class="ic">code</code>');
    expect(html).toContain('<em>em</em>');
    expect(html).toContain('<ul><li>one</li><li>two</li></ul>');
    expect(html).toContain('<ol><li>first</li><li>second</li></ol>');
    expect(html).toContain('<blockquote><div><p>quoted</p></div></blockquote>');
    expect(html).toContain('<hr></hr>');
    expect(html).toContain(
      '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
    );
  });

  it('links only safe schemes and never injects HTML', () => {
    const { mdBlocks, renderSafe } = loadRenderer();
    const root = makeEl('div');
    mdBlocks(root, '[ok](https://example.com) [bad](javascript:alert(1)) <img src=x onerror=alert(1)>');
    const html = toHtml(root);
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
    const root2 = makeEl('div');
    renderSafe(root2, 'before\n```js\nconst x = 1;\n```\nafter');
    const html2 = toHtml(root2);
    expect(html2).toContain('<pre><code>const x = 1;</code></pre>');
    expect(html2).not.toContain('<b>');
  });
});