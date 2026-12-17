/**
 * Preload for the embedded Basalt console (a <webview> guest page).
 *
 * It runs inside the engine's page before any of its scripts. When Basalt Hub
 * has LAN exposure on, the engine requires the API key on /v1/* even from
 * localhost, and the console shows a key prompt. Basalt Hub generates that key
 * itself, so instead of making the user copy-paste it, the page URL carries it
 * as a fragment (#apikey=...) — fragments are never sent to the server, so the
 * key stays out of request logs. This script seeds the fragment into the
 * sessionStorage entry the console reads at startup ("basalt.key", see the
 * engine's web/app.js) and then scrubs the fragment from the URL so the key
 * does not linger in the page's hash.
 *
 * Pure DOM/Web API only — no node or electron imports, so it works in any
 * sandboxed world the guest runs the preload in.
 */
(() => {
  try {
    const g = globalThis as unknown as {
      location: { hash: string; pathname: string; search: string };
      sessionStorage: { setItem(key: string, value: string): void };
      history: { replaceState(data: unknown, unusedTitle: string, url: string): void };
    };
    const m = /(^#|[#&])apikey=([A-Za-z0-9_-]+)/.exec(g.location.hash);
    if (!m) return;
    g.sessionStorage.setItem('basalt.key', m[2]);
    g.history.replaceState(null, '', g.location.pathname + g.location.search);
  } catch {
    /* storage blocked (private mode etc.) — the console falls back to its key prompt */
  }
})();