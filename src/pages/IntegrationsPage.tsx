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

  // first activated model — the value shown in the editor cards
  const model = aliases[0] ?? '';
  const firstContext = settings.activatedModels[0]?.maxContext;
  // engine API key: exists only while LAN sharing is on (generated on server start)
  const engineKey = settings.lanExpose ? settings.lanApiKey : '';
  const maskedKey = engineKey ? `${engineKey.slice(0, 4)}••••${engineKey.slice(-4)}` : '';

  const copy = async (key: string, text: string) => {
    await window.basalt.copyText(text);
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
  };

  /** Numbered setup steps, same look as the setup page. */
  const steps = (items: string[]) => (
    <ol className="muted" style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.7, fontSize: 13.5 }}>
      {items.map((s, i) => (
        <li key={i}>{s}</li>
      ))}
    </ol>
  );

  /** Label + monospace value + copy button. */
  const valueRow = (rowKey: string, label: string, value: string) => (
    <div className="row" style={{ gap: 8, marginTop: 6 }}>
      <span className="muted" style={{ minWidth: 64, fontSize: 13 }}>{label}</span>
      <code className="url-code">{value}</code>
      <button className="btn small" onClick={() => copy(rowKey, value)}>
        {copied === rowKey ? '✓' : t('integrations.copy')}
      </button>
    </div>
  );

  /** Engine API key row: masked value — the real key is copied only on click. */
  const keyRow = (rowKey: string) => (
    <div className="row" style={{ gap: 8, marginTop: 6 }}>
      <span className="muted" style={{ minWidth: 64, fontSize: 13 }}>{t('integrations.apiKey')}</span>
      {engineKey ? (
        <>
          <code className="url-code">{maskedKey}</code>
          <button className="btn small" onClick={() => copy(rowKey, engineKey)}>
            {copied === rowKey ? t('integrations.copied') : t('integrations.copyKey')}
          </button>
        </>
      ) : (
        <span className="muted" style={{ fontSize: 13 }}>
          {settings.lanExpose ? t('integrations.keyPending') : t('integrations.keyNotNeeded')}
        </span>
      )}
    </div>
  );

  // current opencode V2 schema: providers.<id> with package/settings/headers/models
  const opencodeConfig = JSON.stringify(
    {
      $schema: 'https://opencode.ai/config.json',
      providers: {
        basalt: {
          package: '@ai-sdk/openai-compatible',
          name: 'Basalt (local)',
          settings: { baseURL: baseUrl },
          headers: { Authorization: `Bearer ${apiKey}` },
          models: Object.fromEntries(modelList.map((a) => [a, { name: `${a} (Basalt local)` }])),
        },
      },
    },
    null,
    2,
  );

  // Continue config — current config.yaml format (docs.continue.dev/reference)
  const continueYaml = model
    ? [
        'name: Basalt (local)',
        'version: 1.0.0',
        'schema: v1',
        'models:',
        `  - name: "${model} (Basalt local)"`,
        '    provider: openai',
        `    model: "${model}"`,
        `    apiBase: "${baseUrl}"`,
        `    apiKey: "${apiKey}"`,
        '    roles:',
        '      - chat',
        '      - edit',
        ...(firstContext ? ['    defaultCompletionOptions:', `      contextLength: ${firstContext}`] : []),
      ].join('\n')
    : '';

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
        {keyRow('server-key')}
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
        <h3>Cline</h3>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>{t('integrations.cline.desc')}</p>
        {steps([t('integrations.cline.step1'), t('integrations.cline.step2'), t('integrations.cline.step3')])}
        {model ? (
          <>
            <div className="muted" style={{ fontSize: 13, marginTop: 12 }}>{t('integrations.endpoint')}</div>
            {valueRow('cline-base', t('integrations.baseUrl'), baseUrl)}
            {keyRow('cline-key')}
            {valueRow('cline-model', t('integrations.modelId'), model)}
          </>
        ) : (
          <div className="badge yellow" style={{ marginTop: 10 }}>{t('integrations.noModels')}</div>
        )}
        <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>{t('integrations.cline.roo')}</p>
      </div>

      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>Continue (VS Code / JetBrains)</h3>
          <span className="spacer" />
          {model && (
            <button className="btn small" onClick={() => copy('continue', continueYaml)}>
              {copied === 'continue' ? '✓' : t('integrations.copyConfig')}
            </button>
          )}
        </div>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>{t('integrations.continue.desc')}</p>
        {steps([t('integrations.continue.step1'), t('integrations.continue.step2'), t('integrations.continue.step3')])}
        <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>{t('integrations.continue.merge')}</p>
        {model ? (
          <pre className="console" style={{ marginTop: 10, maxHeight: 260 }}>{continueYaml}</pre>
        ) : (
          <div className="badge yellow" style={{ marginTop: 10 }}>{t('integrations.noModels')}</div>
        )}
      </div>

      <div className="card">
        <h3>Cursor</h3>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>{t('integrations.cursor.desc')}</p>
        {steps([t('integrations.cursor.step1'), t('integrations.cursor.step2'), t('integrations.cursor.step3')])}
        {model ? (
          <>
            <div className="muted" style={{ fontSize: 13, marginTop: 12 }}>{t('integrations.endpoint')}</div>
            {valueRow('cursor-base', t('integrations.baseUrl'), baseUrl)}
            {keyRow('cursor-key')}
            {valueRow('cursor-model', t('integrations.model'), model)}
          </>
        ) : (
          <div className="badge yellow" style={{ marginTop: 10 }}>{t('integrations.noModels')}</div>
        )}
        <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>{t('integrations.cursor.note')}</p>
      </div>

      <div className="card">
        <h3>{t('integrations.others')}</h3>
        <p style={{ fontSize: 14, margin: '0 0 4px' }}>
          <b>SillyTavern</b>
        </p>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, margin: '0 0 12px' }}>
          {t('integrations.sillyDesc', baseUrl)}
        </p>
        <p style={{ fontSize: 14, margin: '6px 0 4px' }}>
          <b>{t('integrations.othersWebui')}</b>
        </p>
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, margin: 0 }}>
          {t('integrations.genericDesc', baseUrl)}
        </p>
        {keyRow('others-key')}
      </div>
    </div>
  );
}
