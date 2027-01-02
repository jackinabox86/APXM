import { DAYS_KEPT } from '../../core/agent-load';
import type { MaxNotice } from '../../core/cargo-roles';
import { Card } from './Panel';
import { MaterialTile } from './MaterialTile';
import { btnPrimary, btnSecondary } from './button';

interface MaxNoticeDialogProps {
  ticker: string;
  notice: MaxNotice;
  stock: number;
  /** The row's amount now, which can be changed here. */
  value: number;
  /** The most the row can take. */
  cap: number;
  onChange: (raw: string) => void;
  onClose: () => void;
}

const format = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });

function noticeText(ticker: string, { amount, usedPerDay, isNetUser }: MaxNotice): string {
  if (usedPerDay === 0) {
    return `This base also uses ${ticker}, but has no order queued to show how much, so nothing was kept back.`;
  }
  return (
    `This base also uses ${ticker}, ${format(usedPerDay)} a day. ` +
    `MAX was set to ${format(amount)} to leave ${DAYS_KEPT} days' worth.` +
    (isNetUser ? ' It does not make more than it uses, so what you take is not replaced.' : '')
  );
}

/**
 * Says that MAX did not simply take everything, and lets the amount be changed.
 * Fixed to the detail sheet, whose transform contains it, so it stays put
 * however far the list is scrolled.
 */
export function MaxNoticeDialog({
  ticker,
  notice,
  stock,
  value,
  cap,
  onChange,
  onClose,
}: MaxNoticeDialogProps) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-4">
      <button type="button" aria-label="Dismiss" onClick={onClose} className="absolute inset-0 bg-black/60" />
      <div role="dialog" aria-label={`${ticker} amount`} className="relative w-full max-w-sm">
        <Card className="space-y-3 p-4">
          <p className="text-sm text-apxm-text">{noticeText(ticker, notice)}</p>
          <div className="flex items-center gap-3">
            <MaterialTile ticker={ticker} size="sm" />
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={cap}
              value={value || ''}
              placeholder="0"
              onChange={(e) => onChange(e.target.value)}
              className="min-h-touch w-24 border border-apxm-accent bg-apxm-bg px-2 text-right font-mono tabular-nums text-apxm-text"
              aria-label={`${ticker} amount`}
            />
            <span className="font-mono text-xs text-apxm-text/70">of {stock.toLocaleString()}</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className={`${btnSecondary} min-h-touch flex-1 px-3 disabled:opacity-30 disabled:shadow-none`}
              disabled={value >= cap}
              onClick={() => onChange(String(cap))}
            >
              Take {cap.toLocaleString()}
            </button>
            <button type="button" className={`${btnPrimary} min-h-touch flex-1 px-3`} onClick={onClose}>
              OK
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}
