import type { ReactNode } from 'react';

/** One big-number stat of the bench result row: value + unit + caption.
 *  `valueSize` is the value font size in px — the temperature row renders a
 *  touch smaller than the single-number rows (26 default, 20 for temps). */
export default function StatBlock({
  value,
  unit,
  caption,
  valueSize = 26,
}: {
  value: ReactNode;
  unit: string;
  caption: ReactNode;
  valueSize?: number;
}) {
  return (
    <div>
      <div style={{ font: `600 ${valueSize}px/1.1 var(--font-mono)`, color: 'var(--accent)' }}>
        {value}
        <span className="muted" style={{ font: '400 13px/1 var(--font-mono)', marginLeft: 6 }}>
          {unit}
        </span>
      </div>
      <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
        {caption}
      </div>
    </div>
  );
}
