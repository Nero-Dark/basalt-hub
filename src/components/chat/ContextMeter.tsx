import { useT } from '../../i18n';
import { fmtPercent, fmtTokenCount } from '../../chatExport';

interface ContextMeterProps {
  /** engine-reported prompt tokens of the last request; null = unknown */
  used: number | null;
  /** the model's context limit in tokens */
  max: number;
  /** usage percent; null when either value is unknown */
  pct: number | null;
}

/**
 * Context-usage indicator in the chat topbar. Strictly truthful: renders
 * nothing until the engine has reported real prompt tokens — no estimates.
 */
export default function ContextMeter({ used, max, pct }: ContextMeterProps) {
  const t = useT();
  if (used === null || pct === null) return null;
  return (
    <span
      className={`ctx-meter ${pct >= 90 ? 'crit' : pct >= 80 ? 'warn' : ''}`}
      title={t('chat.ctxUsageHint')}
    >
      <span className="ctx-bar">
        <span
          className={`ctx-fill ${pct >= 90 ? 'red' : pct >= 80 ? 'yellow' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </span>
      {t('chat.ctxUsedExact', fmtTokenCount(used), fmtTokenCount(max), fmtPercent(pct))}
    </span>
  );
}