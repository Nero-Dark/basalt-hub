/** Slim determinate progress bar — the .progress / .progress-fill pair from
 *  styles.css, shared by the model/preset download rows, the FFmpeg card and
 *  the engine installer.
 *
 *  Two input modes:
 *   - `percent` (0–100): an explicit fill percentage (engine/FFmpeg events);
 *   - `received` + `total` (bytes): the fill is the rounded percentage; when
 *     the total is unknown (absent or <= 0) the fill falls back to
 *     `fallbackWidth` — the app's indeterminate hint. */
export default function ProgressBar({
  percent,
  received,
  total,
  fallbackWidth = '30%',
}: {
  /** Explicit 0–100 fill percentage. */
  percent?: number;
  /** Bytes transferred so far (download progress). */
  received?: number;
  /** Expected total bytes; <= 0 (or absent) means "size unknown". */
  total?: number;
  /** Fill width while the total is unknown. */
  fallbackWidth?: string;
}) {
  const width =
    typeof percent === 'number'
      ? `${percent}%`
      : total !== undefined && total > 0
        ? `${Math.round(((received ?? 0) / total) * 100)}%`
        : fallbackWidth;
  return (
    <div className="progress">
      <div className="progress-fill" style={{ width }} />
    </div>
  );
}
