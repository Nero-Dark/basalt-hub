import http from 'node:http';
import net from 'node:net';
import { loadSettings } from './store';
import { tMainAll } from './i18n';

/**
 * LAN web chat — a phone-friendly chat page served by the hub itself.
 *
 * The http core (createWebchatServer / buildWebchatPage / pickWebchatPort) is
 * pure node:http: no electron import, so vitest's node environment can start
 * it against a mock engine. The lifecycle glue (startWebchat/stopWebchat/
 * syncWebchat) reads settings and embeds the page strings; server.ts drives
 * it from the LAN-exposure touchpoints and main.ts stops it on quit.
 *
 * Security posture:
 * - The hub never touches the API key. The page keeps it in its own
 *   localStorage and sends it as a Bearer header; the engine (running with
 *   --api-key-file while bound to 0.0.0.0) is the only key enforcer, and the
 *   proxy below forwards the Authorization header verbatim.
 * - Model output is untrusted: the page renders it with textContent only.
 */

/** i18n keys the chat page uses — embedded in the HTML for the client-side switcher. */
const WEBCHAT_I18N_KEYS = [
  'webchat.title',
  'webchat.keyHint',
  'webchat.keyPlaceholder',
  'webchat.keySave',
  'webchat.keyWrong',
  'webchat.settings',
  'webchat.keyChange',
  'webchat.keyForget',
  'webchat.model',
  'webchat.modelLoading',
  'webchat.modelNone',
  'webchat.modelError',
  'webchat.placeholder',
  'webchat.send',
  'webchat.stop',
  'webchat.clear',
  'webchat.thinking',
  'webchat.you',
  'webchat.bot',
  'webchat.errAuth',
  'webchat.errModel',
  'webchat.errNetwork',
  'webchat.errGeneric',
];

/** Collect the 4-language tuples of every page string from the main dictionary. */
export function webchatStrings(): Record<string, [string, string, string, string]> {
  const out: Record<string, [string, string, string, string]> = {};
  for (const k of WEBCHAT_I18N_KEYS) out[k] = tMainAll(k);
  return out;
}

export interface WebchatServerOptions {
  /** engine port /v1/* is proxied to */
  enginePort: number;
  /** live engine port — settings may change between proxy calls */
  getEnginePort?: () => number;
  /** page strings as [en, ru, es, zh] tuples, embedded as JSON in the HTML */
  strings: Record<string, [string, string, string, string]>;
}

export interface WebchatServer {
  /** the underlying node server (exposed for tests and lifecycle code) */
  server: http.Server;
  /** the port actually bound (0 until listen() resolves) */
  port: number;
  /** bind 0.0.0.0 on enginePort+1, falling back to +2…+10; resolves with the port */
  listen(): Promise<number>;
  /** stop accepting and drop open connections */
  close(): Promise<void>;
}

/** True when nothing is listening on the port yet (mirrors server.ts's pre-check). */
function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, '0.0.0.0');
  });
}

/** Try to listen on one candidate port; resolves false on EADDRINUSE & friends. */
function tryListenOn(server: http.Server, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const onError = () => {
      server.removeListener('listening', onListening);
      resolve(false);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve(true);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '0.0.0.0');
  });
}

function closeServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
    // a phone may keep a socket (or an SSE stream) open — force close so the
    // promise resolves promptly instead of waiting for the client to hang up
    server.closeAllConnections?.();
  });
}

/**
 * Pick the web chat port: enginePort+1 first, then +2…+10 (the engine itself
 * owns enginePort). Pre-checks each candidate like server.ts does, then
 * listens; a losing race on the real bind simply moves to the next candidate.
 * Resolves null when every candidate is busy.
 */
export async function pickWebchatPort(server: http.Server, enginePort: number): Promise<number | null> {
  const base = enginePort + 1;
  for (let delta = 1; delta <= 10; delta++) {
    const candidate = base + delta - 1;
    if (!(await isPortFree(candidate))) continue;
    if (await tryListenOn(server, candidate)) return candidate;
  }
  return null;
}

/** Hop-by-hop headers must not travel through the proxy (node re-frames the body). */
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'te', 'trailer', 'upgrade']);

/**
 * The chat page: one self-contained string, no external assets (the LAN may be
 * offline). Model output is rendered with textContent only — never innerHTML.
 */
export function buildWebchatPage(strings: Record<string, [string, string, string, string]>): string {
  // '<' and '>' are escaped so a string containing '</script>' or an HTML
  // comment cannot break out of the script tag (both are valid JSON escapes)
  const i18nJson = JSON.stringify(strings).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Basalt Chat</title>
<style>
:root{--accent:#FF7A3D;--bg:#0d1117;--panel:#161b22;--line:#2d333b;--text:#e6edf3;--muted:#8b949e}
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{background:var(--bg);color:var(--text);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;display:flex;flex-direction:column}
header{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line);flex-wrap:wrap}
.brand{font-weight:600;display:flex;align-items:center;gap:8px}
.mark{background:var(--accent);color:#111;border-radius:8px;width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;font-weight:700}
.spacer{flex:1}
.langs{display:flex;gap:4px;align-items:center}
.langs button{background:transparent;border:1px solid var(--line);color:var(--muted);border-radius:8px;padding:6px 9px;font-size:12.5px;cursor:pointer;min-height:32px}
.langs button.on{color:var(--accent);border-color:var(--accent)}
#gear{font-size:16px}
main{flex:1;display:flex;flex-direction:column;min-height:0;width:100%;max-width:820px;margin:0 auto;padding:0 12px}
.hidden{display:none!important}
.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px;margin:14px 0}
input,textarea,select,button{font:inherit;color:inherit}
input[type=password],textarea,select{background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:10px 12px;width:100%;min-height:44px}
textarea{resize:vertical;min-height:48px;max-height:35vh}
input:focus,textarea:focus,select:focus{outline:none;border-color:var(--accent)}
button{cursor:pointer;border-radius:10px;border:1px solid var(--line);background:var(--panel);padding:10px 16px;min-height:44px}
button.primary{background:var(--accent);border-color:var(--accent);color:#141414;font-weight:600}
.err{color:#f85149;font-size:13.5px;margin:8px 0 0;white-space:pre-wrap}
.errtext{color:#f85149}
.rowbar{display:flex;gap:8px;align-items:center;margin:10px 0;flex-wrap:wrap}
.rowbar select{flex:1;min-width:140px}
#msgs{flex:1;overflow-y:auto;padding:6px 2px;min-height:0}
.msg{margin:12px 0}
.who{font-size:12px;color:var(--muted);margin-bottom:4px}
.msg .body{border-radius:12px;padding:9px 13px}
.msg.user .body{background:var(--panel);border:1px solid var(--line)}
.para{white-space:pre-wrap;word-break:break-word}
.msg pre{background:#0a0e14;border:1px solid var(--line);border-radius:8px;padding:10px;overflow-x:auto;margin:8px 0}
.msg code{font-family:ui-monospace,Consolas,"Courier New",monospace;font-size:13px;white-space:pre}
details.reason{margin:0 0 8px}
details.reason summary{cursor:pointer;color:var(--muted);font-size:13px;min-height:24px}
.rtext{color:var(--muted);font-size:13.5px;border-left:2px solid var(--line);padding-left:10px;margin-top:6px;white-space:pre-wrap;word-break:break-word}
#composer{display:flex;gap:8px;padding:10px 0 calc(10px + env(safe-area-inset-bottom));align-items:flex-end}
#composer textarea{flex:1}
#sheet{position:fixed;left:0;right:0;bottom:0;background:var(--panel);border-top:1px solid var(--line);border-radius:14px 14px 0 0;padding:14px;display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
</style>
</head>
<body>
<header>
  <div class="brand"><span class="mark">B</span><span data-i18n="webchat.title">Basalt Chat</span></div>
  <span class="spacer"></span>
  <div class="langs">
    <button type="button" data-lang="en">EN</button>
    <button type="button" data-lang="ru">RU</button>
    <button type="button" data-lang="es">ES</button>
    <button type="button" data-lang="zh">&#20013;&#25991;</button>
    <button type="button" id="gear" data-i18n-title="webchat.settings">&#9881;</button>
  </div>
</header>
<main>
  <div id="setup" class="card hidden">
    <p id="keyHint" style="margin:0 0 10px;font-size:13.5px;line-height:1.5" data-i18n="webchat.keyHint"></p>
    <div class="rowbar">
      <input id="keyInput" type="password" autocomplete="off" data-i18n-ph="webchat.keyPlaceholder">
      <button type="button" id="keySave" class="primary" data-i18n="webchat.keySave"></button>
    </div>
    <p id="setupErr" class="err hidden"></p>
  </div>
  <div id="chat" class="hidden" style="display:flex;flex-direction:column;flex:1;min-height:0">
    <div class="rowbar">
      <select id="model" aria-label="model"></select>
      <button type="button" id="clear" data-i18n="webchat.clear"></button>
    </div>
    <div id="msgs"></div>
    <form id="composer">
      <textarea id="input" rows="2" data-i18n-ph="webchat.placeholder"></textarea>
      <button type="submit" id="send" class="primary" data-i18n="webchat.send"></button>
      <button type="button" id="stop" class="hidden" data-i18n="webchat.stop"></button>
    </form>
  </div>
</main>
<div id="sheet" class="hidden">
  <button type="button" id="changeKey" data-i18n="webchat.keyChange"></button>
  <button type="button" id="forgetKey" data-i18n="webchat.keyForget"></button>
</div>
<script>
window.__I18N__=${i18nJson};
</script>
<script>
(function(){
'use strict';
var I18N=window.__I18N__||{};
var LANGS=['en','ru','es','zh'];
function $(id){return document.getElementById(id);}
var LS={
  get:function(k,d){try{var v=localStorage.getItem(k);return v===null?d:v;}catch(e){return d;}},
  set:function(k,v){try{localStorage.setItem(k,v);}catch(e){}}
};
function detectLang(){
  var n=(navigator.language||'en').toLowerCase();
  if(n.indexOf('ru')===0)return 'ru';
  if(n.indexOf('es')===0)return 'es';
  if(n.indexOf('zh')===0)return 'zh';
  return 'en';
}
var lang=LS.get('bw-lang','')||detectLang();
if(LANGS.indexOf(lang)<0)lang='en';
function T(k,a){
  var e=I18N[k];
  if(!e)return k;
  var s=e[LANGS.indexOf(lang)];
  if(typeof s!=='string'||!s)s=e[0];
  if(a!==undefined)s=s.replace('{0}',String(a));
  return s;
}
function applyI18n(){
  document.documentElement.lang=lang;
  document.title=T('webchat.title');
  var els=document.querySelectorAll('[data-i18n]');
  for(var i=0;i<els.length;i++)els[i].textContent=T(els[i].getAttribute('data-i18n'));
  var phs=document.querySelectorAll('[data-i18n-ph]');
  for(i=0;i<phs.length;i++)phs[i].placeholder=T(phs[i].getAttribute('data-i18n-ph'));
  var tls=document.querySelectorAll('[data-i18n-title]');
  for(i=0;i<tls.length;i++)tls[i].title=T(tls[i].getAttribute('data-i18n-title'));
  var lbs=document.querySelectorAll('.langs button[data-lang]');
  for(i=0;i<lbs.length;i++)lbs[i].classList.toggle('on',lbs[i].getAttribute('data-lang')===lang);
}
function setLang(l){lang=l;LS.set('bw-lang',l);applyI18n();}
var apiKey=LS.get('bw-key','');
var history=[];
var streaming=false;
var stopCtrl=null;
function scrollDown(){var m=$('msgs');m.scrollTop=m.scrollHeight;}
function addBubble(role){
  var wrap=document.createElement('div');
  wrap.className='msg '+role;
  var who=document.createElement('div');
  who.className='who';
  who.textContent=role==='user'?T('webchat.you'):T('webchat.bot');
  var body=document.createElement('div');
  body.className='body';
  wrap.appendChild(who);wrap.appendChild(body);
  $('msgs').appendChild(wrap);
  scrollDown();
  return body;
}
/* model output is untrusted: textContent only, code fences become pre/code
   built through DOM APIs — never innerHTML */
function renderSafe(el,text){
  el.textContent='';
  var parts=String(text).split('\`\`\`');
  for(var i=0;i<parts.length;i++){
    var p=parts[i];
    if(!p)continue;
    if(i%2===1){
      var pre=document.createElement('pre');
      var code=document.createElement('code');
      var nl=p.indexOf('\\n');
      code.textContent=nl>=0?p.slice(nl+1):p;
      pre.appendChild(code);
      el.appendChild(pre);
    }else{
      var div=document.createElement('div');
      div.className='para';
      div.textContent=p;
      el.appendChild(div);
    }
  }
  scrollDown();
}
function assistantBubble(){
  var body=addBubble('assistant');
  var det=document.createElement('details');
  det.className='reason hidden';
  var sum=document.createElement('summary');
  sum.textContent=T('webchat.thinking');
  var rtext=document.createElement('div');
  rtext.className='rtext';
  det.appendChild(sum);det.appendChild(rtext);
  body.appendChild(det);
  var content=document.createElement('div');
  body.appendChild(content);
  return {body:body,det:det,rtext:rtext,content:content};
}
function addOpt(sel,text,value){
  var o=document.createElement('option');
  o.textContent=text;
  o.value=value;
  sel.appendChild(o);
}
function clearEl(el){while(el.firstChild)el.removeChild(el.firstChild);}
function loadModels(){
  var sel=$('model');
  clearEl(sel);
  addOpt(sel,T('webchat.modelLoading'),'');
  fetch('/v1/models',{headers:{Authorization:'Bearer '+apiKey}}).then(function(res){
    if(res.status===401||res.status===403){showSetup(T('webchat.errAuth'));return null;}
    if(!res.ok)throw new Error('HTTP '+res.status);
    return res.json();
  }).then(function(data){
    if(!data)return;
    var list=data.data||[];
    clearEl(sel);
    if(!list.length){addOpt(sel,T('webchat.modelNone'),'');return;}
    var saved=LS.get('bw-model','');
    for(var i=0;i<list.length;i++){
      var id=(list[i]&&list[i].id)||'';
      if(id)addOpt(sel,id,id);
    }
    if(saved)sel.value=saved;
    LS.set('bw-model',sel.value);
  }).catch(function(){
    clearEl(sel);
    addOpt(sel,T('webchat.modelError'),'');
  });
}
function showSetup(msg){
  $('setup').classList.remove('hidden');
  $('chat').classList.add('hidden');
  $('sheet').classList.add('hidden');
  var e=$('setupErr');
  e.textContent=msg||'';
  e.classList.toggle('hidden',!msg);
  $('keyInput').value='';
}
function showChat(){
  $('setup').classList.add('hidden');
  $('chat').classList.remove('hidden');
  loadModels();
}
function setStopUI(on){
  $('stop').classList.toggle('hidden',!on);
  $('send').classList.toggle('hidden',on);
}
function failBubble(b,err){
  var msg;
  if(err&&err.kind==='auth'){
    msg=T('webchat.errAuth');
    $('sheet').classList.remove('hidden');
  }else if(err&&err.kind==='model')msg=T('webchat.errModel');
  else if(err&&err.kind==='network')msg=T('webchat.errNetwork');
  else msg=T('webchat.errGeneric',(err&&err.status!==undefined)?err.status:((err&&err.message)||''));
  var d=document.createElement('div');
  d.className='errtext';
  d.textContent=msg;
  b.body.appendChild(d);
  scrollDown();
}
function send(){
  if(streaming)return;
  var text=$('input').value.trim();
  var model=$('model').value;
  if(!text||!model||!apiKey)return;
  history.push({role:'user',content:text});
  renderSafe(addBubble('user'),text);
  $('input').value='';
  var b=assistantBubble();
  var acc={text:'',reason:''};
  streaming=true;
  setStopUI(true);
  stopCtrl=new AbortController();
  fetch('/v1/chat/completions',{
    method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+apiKey,Accept:'text/event-stream'},
    body:JSON.stringify({model:model,messages:history,stream:true}),
    signal:stopCtrl.signal
  }).then(function(res){
    if(res.status===401||res.status===403)throw {kind:'auth',status:res.status};
    if(res.status===404)throw {kind:'model',status:404};
    if(!res.ok)throw {kind:'http',status:res.status};
    if(!res.body)throw {kind:'network'};
    var reader=res.body.getReader();
    var dec=new TextDecoder();
    var buf='';
    function pump(){
      return reader.read().then(function(r){
        if(r.done)return;
        buf+=dec.decode(r.value,{stream:true});
        var i;
        while((i=buf.indexOf('\\n'))>=0){
          var line=buf.slice(0,i).trim();
          buf=buf.slice(i+1);
          if(line.indexOf('data:')!==0)continue;
          var data=line.slice(5).trim();
          if(data==='[DONE]')continue;
          var chunk;
          try{chunk=JSON.parse(data);}catch(e){continue;}
          var ch=(chunk.choices&&chunk.choices[0])||null;
          var d=(ch&&ch.delta)||{};
          if(typeof d.content==='string'&&d.content){
            acc.text+=d.content;
            renderSafe(b.content,acc.text);
          }
          var rc=d.reasoning_content;
          var rr=d.reasoning;
          var rt=(typeof rc==='string')?rc:((rr&&typeof rr==='object'&&typeof rr.content==='string')?rr.content:null);
          if(rt){
            acc.reason+=rt;
            b.det.classList.remove('hidden');
            b.rtext.textContent=acc.reason;
            scrollDown();
          }
        }
        return pump();
      });
    }
    return pump();
  }).catch(function(err){
    if(!err||err.name!=='AbortError')failBubble(b,err);
  }).then(function(){
    streaming=false;
    setStopUI(false);
    stopCtrl=null;
    if(acc.text)history.push({role:'assistant',content:acc.text});
  });
}
$('keySave').addEventListener('click',function(){
  var v=$('keyInput').value.trim();
  if(!v)return;
  apiKey=v;
  LS.set('bw-key',v);
  history=[];
  clearEl($('msgs'));
  showChat();
});
$('gear').addEventListener('click',function(){$('sheet').classList.toggle('hidden');});
$('changeKey').addEventListener('click',function(){showSetup();});
$('forgetKey').addEventListener('click',function(){
  apiKey='';
  LS.set('bw-key','');
  history=[];
  clearEl($('msgs'));
  showSetup();
});
$('model').addEventListener('change',function(){LS.set('bw-model',$('model').value);});
$('clear').addEventListener('click',function(){
  history=[];
  clearEl($('msgs'));
});
$('stop').addEventListener('click',function(){if(stopCtrl)stopCtrl.abort();});
$('composer').addEventListener('submit',function(e){e.preventDefault();send();});
$('input').addEventListener('keydown',function(e){
  if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}
});
var langBtns=document.querySelectorAll('.langs button[data-lang]');
for(var li=0;li<langBtns.length;li++){
  langBtns[li].addEventListener('click',function(){setLang(this.getAttribute('data-lang'));});
}
applyI18n();
if(apiKey)showChat();else showSetup();
})();
</script>
</body>
</html>`;
}

/**
 * Create the web chat server. Routes:
 *   GET /        -> the chat page (self-contained HTML)
 *   GET /healthz -> { ok: true, webPort }
 *   /v1/*        -> proxied to http://127.0.0.1:<enginePort> (streaming, the
 *                   engine enforces the API key; the hub never sees/stores it)
 *   anything else -> 404
 */
export function createWebchatServer(opts: WebchatServerOptions): WebchatServer {
  const enginePortOf = opts.getEnginePort ?? (() => opts.enginePort);
  const page = buildWebchatPage(opts.strings);
  // the port actually bound — 0 until listen() resolves; /healthz reports it
  let boundPort = 0;

  const proxyRequestHeaders = (req: http.IncomingMessage): http.OutgoingHttpHeaders => {
    // forward only what the API needs; hop-by-hop headers stay out
    const headers: http.OutgoingHttpHeaders = {};
    for (const name of ['authorization', 'content-type', 'accept']) {
      const v = req.headers[name];
      if (typeof v === 'string') headers[name] = v;
    }
    return headers;
  };

  const server = http.createServer((req, res) => {
    const rawUrl = req.url ?? '/';
    const q = rawUrl.indexOf('?');
    const path = q >= 0 ? rawUrl.slice(0, q) : rawUrl;

    if (req.method === 'GET' && path === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(page);
      return;
    }
    if (req.method === 'GET' && path === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, webPort: boundPort }));
      return;
    }
    if (path.startsWith('/v1/')) {
      const upstream = http.request(
        { host: '127.0.0.1', port: enginePortOf(), path: rawUrl, method: req.method, headers: proxyRequestHeaders(req) },
        (upRes) => {
          const headers: http.OutgoingHttpHeaders = { ...upRes.headers };
          for (const h of HOP_BY_HOP) delete headers[h];
          res.writeHead(upRes.statusCode ?? 502, headers);
          // pipe, never buffer: SSE tokens must reach the phone as they arrive
          upRes.pipe(res);
        },
      );
      upstream.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        }
        res.end(JSON.stringify({ error: { message: 'engine unreachable', type: 'webchat_proxy_error' } }));
      });
      // client hung up mid-request — do not leave the upstream dangling
      res.on('close', () => upstream.destroy());
      req.pipe(upstream);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'not found' }));
  });

  const handle: WebchatServer = {
    server,
    port: 0,
    async listen() {
      const port = await pickWebchatPort(server, enginePortOf());
      if (port === null) throw new Error('webchat: no free port near ' + enginePortOf());
      boundPort = port;
      handle.port = port;
      return port;
    },
    close() {
      return closeServer(server);
    },
  };
  return handle;
}

// ---------------------------------------------------------------------------
// lifecycle glue — the pure core above never touches settings or electron
// ---------------------------------------------------------------------------

let live: WebchatServer | null = null;
let guardTimer: NodeJS.Timeout | null = null;

/** Current sidecar state for the server:status payload (LanCard shows it). */
export function getWebchatInfo(): { running: boolean; port: number | null } {
  return { running: live !== null, port: live ? live.port : null };
}

/** The engine port to proxy to right now — settings may change between starts. */
function currentEnginePort(): number {
  return loadSettings().port;
}

/**
 * Safety net: lanExpose can be toggled off while the engine is stopped, and no
 * IPC fires in that path (the renderer only saves settings). While the sidecar
 * runs, re-check the setting every few seconds; the timer is unref'd so it can
 * never keep the app — or a vitest run — alive.
 */
function startGuard(): void {
  stopGuard();
  guardTimer = setInterval(() => {
    try {
      if (!loadSettings().lanExpose) void stopWebchat();
    } catch {
      /* settings unreadable — leave the server alone */
    }
  }, 5000);
  guardTimer.unref?.();
}

function stopGuard(): void {
  if (guardTimer) {
    clearInterval(guardTimer);
    guardTimer = null;
  }
}

/** Bring the sidecar up when LAN exposure is on. Returns the bound port or null. */
export async function startWebchat(): Promise<number | null> {
  if (live) return live.port;
  const s = loadSettings();
  if (!s.lanExpose) return null;
  const handle = createWebchatServer({
    enginePort: s.port,
    getEnginePort: currentEnginePort,
    strings: webchatStrings(),
  });
  try {
    const port = await handle.listen();
    live = handle;
    startGuard();
    return port;
  } catch {
    // every candidate port busy — the LAN card simply shows the chat as stopped
    try {
      await handle.close();
    } catch {
      /* ignore */
    }
    return null;
  }
}

/** Stop the sidecar (LAN exposure off, or app quit). */
export async function stopWebchat(): Promise<void> {
  stopGuard();
  const h = live;
  live = null;
  if (h) await h.close();
}

/** Idempotent: bring the sidecar in line with the lanExpose setting. */
export async function syncWebchat(): Promise<void> {
  const s = loadSettings();
  if (s.lanExpose) await startWebchat();
  else await stopWebchat();
}