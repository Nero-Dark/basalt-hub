import { useState } from 'react';
import { useT } from '../i18n';

export default function HelpPage() {
  const t = useT();
  // diagnostic report: busy flag while collecting, transient success/fail badge
  const [diagBusy, setDiagBusy] = useState(false);
  const [diagBadge, setDiagBadge] = useState<'ok' | 'fail' | null>(null);

  const copyDiagReport = async () => {
    if (diagBusy) return;
    setDiagBusy(true);
    setDiagBadge(null);
    try {
      const text = (await window.basalt.diagReport()) as string;
      await window.basalt.copyText(text);
      setDiagBadge('ok');
    } catch {
      setDiagBadge('fail');
    } finally {
      setDiagBusy(false);
    }
    setTimeout(() => setDiagBadge((b) => (b === 'ok' || b === 'fail' ? null : b)), 3000);
  };

  const faq = (titleKey: string, textKey: string) => (
    <>
      <p style={{ fontSize: 14, marginBottom: 4 }}>
        <b>{t(titleKey)}</b>
      </p>
      <p
        className="muted"
        style={{ margin: '0 0 14px', fontSize: 13.5, lineHeight: 1.6 }}
        dangerouslySetInnerHTML={{ __html: t(textKey) }}
      />
    </>
  );

  const step = (titleKey: string, textKey: string, n: number) => (
    <div className="card">
      <h3>
        {t(titleKey)}
      </h3>
      <p
        className="muted"
        style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}
        dangerouslySetInnerHTML={{ __html: t(textKey) }}
      />
    </div>
  );

  return (
    <div>
      <h1 className="page-title">{t('help.title')}</h1>
      <p className="page-sub">{t('help.sub')}</p>

      {step('help.step1', 'help.step1Text', 1)}
      {step('help.step2', 'help.step2Text', 2)}
      {step('help.step3', 'help.step3Text', 3)}
      {step('help.step4', 'help.step4Text', 4)}

      <div className="card">
        <h3>{t('help.faq')}</h3>
        {faq('help.faq1', 'help.faq1Text')}
        {faq('help.faq2', 'help.faq2Text')}
        {faq('help.faq3', 'help.faq3Text')}
        {faq('help.faq4', 'help.faq4Text')}
        {faq('help.faqVision', 'help.faqVisionText')}
        <p style={{ fontSize: 14, marginBottom: 4 }}>
          <b>{t('help.faq5')}</b>
        </p>
        <p
          className="muted"
          style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}
          dangerouslySetInnerHTML={{ __html: t('help.faq5Text') }}
        />
      </div>

      <div className="card">
        <h3>{t('help.privacy')}</h3>
        <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}>
          {t('help.privacyText')}
        </p>
      </div>

      <div className="card">
        <h3>{t('help.diagTitle')}</h3>
        <p className="muted" style={{ margin: '0 0 12px', fontSize: 13.5, lineHeight: 1.6 }}>
          {t('help.diagDesc')}
        </p>
        <div className="row">
          <button className="btn" onClick={copyDiagReport} disabled={diagBusy}>
            {t('help.diagCopy')}
          </button>
          {diagBadge && (
            <span className={`badge ${diagBadge === 'ok' ? 'green' : 'red'}`}>
              {t(diagBadge === 'ok' ? 'help.diagCopied' : 'help.diagFailed')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
