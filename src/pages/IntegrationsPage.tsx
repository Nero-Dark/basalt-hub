import { useState } from 'react';
import { useT } from '../i18n';
import type { Settings, ServerStatus } from '../App';

export default function IntegrationsPage({
  settings,
  serverStatus,
}: {
  settings: Settings;
  serverStatus: ServerStatus;
}) {
  const t = useT();
  const [copied, setCopied] = useState<string | null>(null);
  const [applyResult, setApplyResult] = useState<{ ok: boolean; text: string } | null>(null);

  const baseUrl = `http://127.0.0.1:${settings.port}/v1`;
  const aliases = settings.activatedModels.map((m) => m.alias);
  const modelList = aliases.length > 0 ? aliases : ['qwen4'];
  // with LAN sharing the engine requires a real API key on /v1/* (localhost included)
  const apiKey = settings.lanExpose && settings.lanApiKey ? settings.lanApiKey : 'basalt';

  const copy = async (key: string, text: string) => {
    await window.basalt.copyText(text);
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
  };

  const opencodeConfig = JSON.stringify(
    {
      $schema: 'https://opencode.ai/config.json',
      provider: {
        basalt: {
          npm: '@ai-sdk/openai-compatible',
          name: 'Basalt (local)',
          options: { baseURL: baseUrl, apiKey },
          models: Object.fromEntries(modelList.map((a) => [a, { name: `${a} (Basalt local)` }])),
        },
      },
    },
    null,
    2,
  );

  const continueConfig = JSON.stringify(
    {
      models: modelList.map((a) => ({
        title: `${a} (Basalt local)`,
        provider: 'openai',
        model: a,
        apiBase: baseUrl,
        apiKey,
      })),
    },
    null,
    2,
  );

  const applyOpencode = async () => {
    setApplyResult(null);
    const res = (await window.basalt.applyOpencode()) as { ok: boolean; path?: string; error?: string };
    setApplyResult(
      res.ok
        ? { ok: true, text: t('integrations.applyOk', res.path ?? '') }
        : { ok: false, text: res.error ?? 'Error' },
    );
  };

  const serverReady = serverStatus.state === 'ready';

  return (
    <div>
      <h1 className="page-title">{t('integrations.title')}</h1>
      <p className="page-sub">{t('integrations.sub')}</p>

      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>{t('integrations.server')}</h3>
          <span className={`badge ${serverReady ? 'green' : 'yellow'}`}>
            {serverReady ? t('status.ready') : t('status.stopped')}
          </span>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <code className="url-code">{baseUrl}</code>
          <button className="btn small" onClick={() => copy('base', baseUrl)}>
            {copied === 'base' ? '✓' : t('integrations.copy')}
          </button>
        </div>
        <div className="muted" style={{ marginTop: 8, fontSize: 13 }}>
          {t('integrations.modelsList', modelList.join(', '))}
        </div>
        {settings.lanExpose && serverReady && (serverStatus.lanUrls?.length ?? 0) > 0 && (
          <div style={{ marginTop: 10 }}>
            <div className="muted" style={{ fontSize: 13 }}>{t('integrations.lanNote')}</div>
            {(serverStatus.lanUrls ?? []).map((u) => (
              <div className="row" key={u} style={{ gap: 8, marginTop: 6 }}>
                <code className="url-code">{u}/v1</code>
                <button className="btn small" onClick={() => copy(`lan-${u}`, `${u}/v1`)}>
                  {copied === `lan-${u}` ? '✓' : t('integrations.copy')}
                </button>
              </div>
            ))}
          </div>
        )}
        {!serverReady && (
          <div className="badge yellow" style={{ marginTop: 10 }}>
            {t('integrations.needServer')}
          </div>
        )}
        {aliases.length === 0 && (
          <div className="badge yellow" style={{ marginTop: 10 }}>
            {t('integrations.noModels')}
          </div>
        )}
      </div>

      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>opencode</h3>
          <span className="spacer" />
          <button className="btn primary small" onClick={applyOpencode}>
            {t('integrations.apply')}
          </button>
          <button
            className="btn small"
            onClick={async () => {
              const p = (await window.basalt.opencodePath()) as string;
              window.basalt.openPath(p);
            }}
          >
            {t('integrations.openConfig')}
          </button>
        </div>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>
          {t('integrations.opencodeDesc')}
        </p>
        {applyResult && (
          <div className={`badge ${applyResult.ok ? 'green' : 'red'}`} style={{ marginTop: 8 }}>
            {applyResult.text}
          </div>
        )}
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn small" onClick={() => copy('opencode', opencodeConfig)}>
            {copied === 'opencode' ? '✓' : t('integrations.copy')}
          </button>
        </div>
        <pre className="console" style={{ marginTop: 10, maxHeight: 260 }}>{opencodeConfig}</pre>
        <div className="muted" style={{ marginTop: 8, fontSize: 13 }}>
          {t('integrations.opencodeUsage', modelList.map((a) => `basalt/${a}`).join(', '))}
        </div>
      </div>

      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>Continue (VS Code / JetBrains)</h3>
          <span className="spacer" />
          <button className="btn small" onClick={() => copy('continue', continueConfig)}>
            {copied === 'continue' ? '✓' : t('integrations.copy')}
          </button>
        </div>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>
          {t('integrations.continueDesc')}
        </p>
        <pre className="console" style={{ marginTop: 10, maxHeight: 220 }}>{continueConfig}</pre>
      </div>

      <div className="card">
        <h3>{t('integrations.others')}</h3>
        <p style={{ fontSize: 14, margin: '6px 0 4px' }}>
          <b>Cline / Roo Code (VS Code)</b>
        </p>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, margin: '0 0 12px' }}>
          {t('integrations.clineDesc', baseUrl, modelList[0])}
        </p>
        <p style={{ fontSize: 14, margin: '6px 0 4px' }}>
          <b>SillyTavern</b>
        </p>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, margin: '0 0 12px' }}>
          {t('integrations.sillyDesc', baseUrl)}
        </p>
        <p style={{ fontSize: 14, margin: '6px 0 4px' }}>
          <b>Open WebUI / любой OpenAI-совместимый клиент</b>
        </p>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, margin: 0 }}>
          {t('integrations.genericDesc', baseUrl)}
        </p>
      </div>
    </div>
  );
}
